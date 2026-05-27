/**
 * InstanceGroupManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Manages a collection of InstanceGroup objects, each owning one or more
 * THREE.InstancedMesh objects (one per geometry/material pair found in the GLB).
 *
 * ARCHITECTURE
 * ─────────────────────────────────────────────────────────────────────────────
 *   InstanceGroupManager
 *     └─ InstanceGroup  (keyed by groupKey = assetId::LOD::matHash)
 *          └─ GeometryLayer[]  (one per Mesh found inside the GLB template)
 *               └─ THREE.InstancedMesh  (capacity doubles on overflow)
 *
 * FREE-LIST SLOT MANAGEMENT
 *   Each GeometryLayer keeps an array of SlotState.  A free-list of released
 *   indices allows O(1) addInstance / removeInstance without rebuilding the mesh.
 *
 * RAYCASTING
 *   After a hit, use getInstanceIdBySlot(groupKey, slotIndex) to recover the
 *   AssetInstance id.  Each InstancedMesh carries userData.groupKey so the
 *   raycast handler knows which group to query.
 */

import * as THREE from 'three';
import { buildSafeGLBMaterial } from '../common/MaterialUtils';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Starting capacity for a new InstancedMesh (doubles on overflow). */
const INITIAL_CAPACITY = 16;

/**
 * Pre-allocated zero-scale matrix used in _grow() to blank out new slots.
 * Avoids `new THREE.Matrix4()` allocations inside the grow hot path.
 */
const _zeroMatrixGrow = new THREE.Matrix4().makeScale(0, 0, 0);


// ── Internal types ────────────────────────────────────────────────────────────

interface SlotState {
    instanceId: string | null; // null = free slot
}

interface GeometryLayer {
    /**
     * Cloned geometry with sub-mesh transforms baked in (vertices in template-root space).
     * Owned by this layer — must be disposed when the layer is destroyed.
     */
    geometry: THREE.BufferGeometry;
    /** Per-group material (cloned from template so we can mutate per-group). */
    material: THREE.Material | THREE.Material[];
    /** The GPU batch mesh. */
    instancedMesh: THREE.InstancedMesh;
    slots: SlotState[];
    freeList: number[];    // indices of inactive slots
    count: number;         // number of active (alive) instances
    capacity: number;      // current allocated capacity
    dirty: boolean;        // instanceMatrix needs GPU upload this frame
}

// ── InstanceGroup ─────────────────────────────────────────────────────────────

export class InstanceGroup {
    readonly key: string;
    private layers: GeometryLayer[] = [];
    private scene: THREE.Scene;

    /** Maps slotIndex → instanceId for O(1) raycast resolution. */
    private slotToId: Map<number, string> = new Map();

    constructor(key: string, scene: THREE.Scene) {
        this.key = key;
        this.scene = scene;
    }

    // ── Initialise from a GLB template ───────────────────────────────────────

    /**
     * Walk the template, collect every Mesh, and build one GeometryLayer
     * (InstancedMesh) per mesh.  Call ONCE after the GLB is loaded.
     *
     * KEY: Each mesh's geometry is CLONED and its transform relative to the
     * template root is baked in via applyMatrix4().  This puts all geometry
     * in "template-root space" — the same coordinate space used when computing
     * the raw bounding-box in ItemManager._spawnInstanced().  Without this,
     * sub-mesh rotations/translations inside a GLB hierarchy are lost, causing
     * wrong orientation and wrong size for INSTANCED items.
     *
     * The template itself is never added to the scene — only the InstancedMeshes are.
     */
    initFromTemplate(template: THREE.Object3D): void {
        // Clean up any previous layers (re-init guard)
        this._disposeLayers();

        // Update the full hierarchy so every matrixWorld is current
        template.updateMatrixWorld(true);

        // Invert the template's own world matrix so we can express each
        // mesh's transform relative to the template root (not the world origin).
        const templateWorldInverse = new THREE.Matrix4()
            .copy(template.matrixWorld)
            .invert();

        const meshes: THREE.Mesh[] = [];
        template.traverse(child => {
            const m = child as THREE.Mesh;
            if (m.isMesh && m.geometry) meshes.push(m);
        });

        if (meshes.length === 0) {
            console.warn('[InstanceGroup] Template has no meshes:', this.key);
            return;
        }

        for (const mesh of meshes) {
            const capacity = INITIAL_CAPACITY;

            // ── Bake mesh-local → template-root transform into geometry ──────
            // meshRelMatrix = templateWorldInverse * meshWorldMatrix
            // This converts mesh vertices from mesh-local space to
            // template-root space, matching the space in which the bbox is
            // computed (and therefore the space _buildMatrix expects).
            const meshRelMatrix = new THREE.Matrix4()
                .multiplyMatrices(templateWorldInverse, mesh.matrixWorld);

            const bakedGeo = mesh.geometry.clone();
            // applyMatrix4 transforms positions by the matrix and normals
            // by the normal matrix (inverse transpose) — both are handled correctly.
            bakedGeo.applyMatrix4(meshRelMatrix);

            // ── Build a safe instancing material ────────────────────────────
            // NEVER clone GLB materials directly for InstancedMesh.
            // GLB assets often use MeshPhysicalMaterial or GLTF extension
            // ShaderMaterial variants whose uniform layouts differ from what
            // THREE.js expects for standard material uniform refresh paths
            // (e.g. refreshUniformsStandard/Physical accesses uniforms.normalMap,
            // uniforms.roughnessMap etc. and crashes with "setting 'value'" when
            // those keys are missing).
            // Instead, extract only the safe, standard-compatible visual properties
            // and build a fresh MeshStandardMaterial we fully control.
            const material = buildSafeGLBMaterial(mesh.material);

            const instancedMesh = new THREE.InstancedMesh(bakedGeo, material, capacity);
            instancedMesh.frustumCulled = false; // bounding sphere is often empty initially
            instancedMesh.castShadow = true;
            instancedMesh.receiveShadow = false;
            instancedMesh.count = 0; // start with 0 visible instances
            instancedMesh.userData.groupKey = this.key;
            instancedMesh.name = `instanced-${this.key}-${meshes.indexOf(mesh)}`;

            // Hide all instance slots by default (scale=0 matrix trick)
            const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
            for (let i = 0; i < capacity; i++) {
                instancedMesh.setMatrixAt(i, zeroMatrix);
            }
            instancedMesh.instanceMatrix.needsUpdate = true;

            this.scene.add(instancedMesh);

            const slots: SlotState[] = Array.from({ length: capacity }, () => ({ instanceId: null }));
            const freeList: number[] = Array.from({ length: capacity }, (_, i) => i);

            this.layers.push({
                geometry: bakedGeo,   // owned by this layer
                material,
                instancedMesh,
                slots,
                freeList,
                count: 0,
                capacity,
                dirty: false,
            });
        }
    }

    // ── Public API ────────────────────────────────────────────────────────────

    /**
     * Claim a slot for a new instance.
     * Returns the slot index assigned (same across all layers).
     */
    addInstance(instanceId: string, matrix: THREE.Matrix4): number {
        if (this.layers.length === 0) return -1;

        // All layers share the same slot index — take from layer 0's freeList
        const layer0 = this.layers[0];
        if (layer0.freeList.length === 0) {
            this._grow();
        }

        const slotIndex = layer0.freeList.pop()!;

        for (const layer of this.layers) {
            layer.slots[slotIndex] = { instanceId };
            layer.instancedMesh.setMatrixAt(slotIndex, matrix);
            layer.count++;
            layer.instancedMesh.count = Math.max(layer.instancedMesh.count, slotIndex + 1);
            layer.dirty = true;
        }

        this.slotToId.set(slotIndex, instanceId);
        return slotIndex;
    }

    /**
     * Release a slot (mark as inactive, push to free list).
     * The instance is hidden by writing a zero-scale matrix.
     */
    removeInstance(slotIndex: number): void {
        if (slotIndex < 0 || this.layers.length === 0) return;
        const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

        for (const layer of this.layers) {
            if (slotIndex >= layer.slots.length) continue;
            layer.slots[slotIndex] = { instanceId: null };
            layer.instancedMesh.setMatrixAt(slotIndex, zeroMatrix);
            layer.count = Math.max(0, layer.count - 1);
            layer.dirty = true;
        }

        // Return slot to free list only if all layers agree it's free
        if (!this.layers[0].freeList.includes(slotIndex)) {
            this.layers[0].freeList.push(slotIndex);
        }
        this.slotToId.delete(slotIndex);
    }

    /**
     * Update only the matrix of an existing slot (called during gizmo drag).
     */
    updateMatrix(slotIndex: number, matrix: THREE.Matrix4): void {
        if (slotIndex < 0) return;
        for (const layer of this.layers) {
            if (slotIndex >= layer.slots.length) continue;
            layer.instancedMesh.setMatrixAt(slotIndex, matrix);
            layer.dirty = true;
        }
    }

    /**
     * Upload dirty instanceMatrix buffers to the GPU.
     * Called once per frame from InstanceGroupManager.flush().
     * PERF: computeBoundingSphere is intentionally omitted — all InstancedMeshes
     * have frustumCulled=false, so the bounding sphere is never tested.
     * Computing it every dirty frame is O(instanceCount) for no benefit.
     */
    flush(): void {
        for (const layer of this.layers) {
            if (layer.dirty) {
                layer.instancedMesh.instanceMatrix.needsUpdate = true;
                // MUST invalidate boundingSphere so Raycaster recomputes it
                // otherwise newly added instances outside the old bounds will fail raycast.
                layer.instancedMesh.boundingSphere = null;
                layer.dirty = false;
            }
        }
    }

    /** O(1) slot → instanceId lookup (used by raycast handler). */
    getInstanceIdBySlot(slotIndex: number): string | null {
        return this.slotToId.get(slotIndex) ?? null;
    }

    /** Return all InstancedMesh objects for raycasting. */
    getInstancedMeshes(): THREE.InstancedMesh[] {
        return this.layers.map(l => l.instancedMesh);
    }

    /** Total number of active (alive) instances across all layers. */
    get activeCount(): number {
        return this.layers[0]?.count ?? 0;
    }

    dispose(): void {
        this._disposeLayers();
        this.slotToId.clear();
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    private _grow(): void {
        const oldCapacity = this.layers[0]?.capacity ?? INITIAL_CAPACITY;
        const newCapacity = oldCapacity * 2;

        for (const layer of this.layers) {
            // Snapshot the old matrix data BEFORE touching the old mesh
            const oldArray = layer.instancedMesh.instanceMatrix.array;
            const oldCount = layer.instancedMesh.count;

            // Build a new InstancedMesh with doubled capacity.
            // We reuse layer.geometry and layer.material which are OWNED by this
            // layer — do NOT call oldMesh.dispose() as that would destroy the shared
            // geometry buffers and corrupt the WebGL renderer state.
            const newMesh = new THREE.InstancedMesh(layer.geometry, layer.material, newCapacity);
            newMesh.frustumCulled = false;
            newMesh.castShadow    = true;
            newMesh.receiveShadow = true;
            newMesh.userData.groupKey = this.key;
            newMesh.name  = layer.instancedMesh.name;
            newMesh.count = oldCount;

            // Copy existing matrices into the new (larger) buffer
            newMesh.instanceMatrix.array.set(oldArray);

            // Zero-out new slots using the shared zero matrix
            for (let i = oldCapacity; i < newCapacity; i++) {
                newMesh.setMatrixAt(i, _zeroMatrixGrow);
            }
            newMesh.instanceMatrix.needsUpdate = true;

            // Swap in scene: remove old (without dispose), add new
            this.scene.remove(layer.instancedMesh);
            // Signal old mesh to render nothing so it’s harmless if any reference lingers
            layer.instancedMesh.count = 0;
            this.scene.add(newMesh);
            layer.instancedMesh = newMesh;

            // Expand slot array
            for (let i = oldCapacity; i < newCapacity; i++) {
                layer.slots.push({ instanceId: null });
            }
            layer.capacity = newCapacity;
        }

        // Add new free indices (all layers share the same slot space)
        const layer0 = this.layers[0];
        for (let i = oldCapacity; i < newCapacity; i++) {
            layer0.freeList.push(i);
        }

        // Invalidate the flat mesh cache so getAllInstancedMeshes() returns
        // the new InstancedMesh objects (not the old replaced ones).
        // _meshCacheDirty lives on InstanceGroupManager; signal it via the
        // getter that is already wired to invalidation in getOrCreate/removeGroup.
        // We reach it through the scene userData we store on each mesh:
        // easiest is to mark it from InstanceGroupManager.flush() or directly.
        // Instead, we set a flag on the group itself and check in the manager.
        (this as any)._needsMeshCacheRebuild = true;
    }

    private _disposeLayers(): void {
        for (const layer of this.layers) {
            this.scene.remove(layer.instancedMesh);
            // Dispose the InstancedMesh (removes it from GPU)
            layer.instancedMesh.dispose();
            // Dispose the cloned+baked geometry we own
            layer.geometry.dispose();
            // Dispose cloned materials
            const mats = Array.isArray(layer.material) ? layer.material : [layer.material];
            mats.forEach(m => m.dispose());
        }
        this.layers = [];
    }
}

// ── InstanceGroupManager ──────────────────────────────────────────────────────

export class InstanceGroupManager {
    private groups = new Map<string, InstanceGroup>();
    private scene: THREE.Scene;

    /** Cached flat list of all InstancedMeshes. Rebuilt lazily when groups change. */
    private _meshCache: THREE.InstancedMesh[] = [];
    private _meshCacheDirty = false;

    constructor(scene: THREE.Scene) {
        this.scene = scene;
    }

    // ── Public API ────────────────────────────────────────────────────────────

    /**
     * Get or create an InstanceGroup for the given key.
     * When creating, initialises layers from the provided GLB template.
     */
    getOrCreate(key: string, template: THREE.Object3D): InstanceGroup {
        const existing = this.groups.get(key);
        if (existing) return existing;

        const group = new InstanceGroup(key, this.scene);
        group.initFromTemplate(template);
        this.groups.set(key, group);
        this._meshCacheDirty = true; // ← invalidate cached mesh list
        return group;
    }

    getGroup(key: string): InstanceGroup | undefined {
        return this.groups.get(key);
    }

    /**
     * Remove a group entirely (e.g. when all instances are gone and memory is tight).
     */
    removeGroup(key: string): void {
        const group = this.groups.get(key);
        if (group) {
            group.dispose();
            this.groups.delete(key);
            this._meshCacheDirty = true; // ← invalidate cached mesh list
        }
    }

    /**
     * O(1) lookup: groupKey + slotIndex → instanceId.
     * Called from RenderSceneManager.raycast() after an InstancedMesh hit.
     */
    getInstanceIdBySlot(groupKey: string, slotIndex: number): string | null {
        return this.groups.get(groupKey)?.getInstanceIdBySlot(slotIndex) ?? null;
    }

    /**
     * Returns every InstancedMesh in every group.
     * PERF: Result is cached and rebuilt only when groups are added/removed.
     * Called on every POINTER_MOVE for raycasting — must be allocation-free.
     */
    getAllInstancedMeshes(): THREE.InstancedMesh[] {
        if (this._meshCacheDirty) {
            this._meshCache = [];
            this.groups.forEach(g => this._meshCache.push(...g.getInstancedMeshes()));
            this._meshCacheDirty = false;
        }
        return this._meshCache;
    }

    /**
     * Upload dirty matrices to GPU.  Call once per render frame.
     * Also checks if any group grew its InstancedMesh capacity and invalidates
     * the flat mesh cache so getAllInstancedMeshes() returns fresh references.
     */
    flush(): void {
        this.groups.forEach(g => {
            g.flush();
            // _grow() sets this flag to signal the manager to rebuild the cache
            if ((g as any)._needsMeshCacheRebuild) {
                (g as any)._needsMeshCacheRebuild = false;
                this._meshCacheDirty = true;
            }
        });
    }

    /**
     * Attempt to remove an empty group to free GPU memory.
     * Only removes if it has zero active instances.
     */
    pruneEmpty(): void {
        const toRemove: string[] = [];
        this.groups.forEach((g, key) => {
            if (g.activeCount === 0) toRemove.push(key);
        });
        toRemove.forEach(key => this.removeGroup(key));
    }

    dispose(): void {
        this.groups.forEach(g => g.dispose());
        this.groups.clear();
        this._meshCache = [];
        this._meshCacheDirty = false;
    }
}
