import * as THREE from 'three';
import { workerAssetCache } from '../common/WorkerAssetCache';
import { applyItemMaterialOverrides, buildSafeGLBMaterialSlot } from '../common/MaterialUtils';
import { sc, addGlobalEdges } from '../common/Utils';
import type { WireItem, WireEntityUpdate } from '../../protocol';
import { InstanceGroupManager } from './InstanceGroupManager';
import {
    computeGroupKey,
    computeMaterialHash,
    type InstanceRecord,
    type InstanceMode,
} from './InstanceRecord';

const LOD_PROXY_DIST = 12;
const LOD_HIDE_DIST = 45;

/**
 * If a GLB template's total vertex count exceeds this, the asset is too
 * complex to benefit from instancing (the LOD proxy/hide system in the
 * UNIQUE path saves far more GPU than batching saves on CPU).
 * Typical furniture: 5k–50k verts. Simple props: <2k verts.
 */
const INSTANCED_VERTEX_THRESHOLD = 8_000;

/**
 * Complex asset threshold: LOD0 (full geometry) is shown only at very
 * short range (≤3m) to avoid flooding the GPU with draw calls.
 */
const COMPLEX_VERTEX_THRESHOLD = 50_000;

/**
 * Ultra-complex threshold: LOD0 is SKIPPED entirely (never rendered).
 * Only the proxy box is shown. Assets at this level (vehicles, hero props)
 * have so many triangles that rendering them at any distance causes a freeze.
 * 300k verts ≈ ~600k triangles — well above real-time interactive budget.
 */
const ULTRA_COMPLEX_VERTEX_THRESHOLD = 300_000;

// Pre-allocated reusables — NEVER reassigned, only mutated in-place.
// Avoids GC pressure in _buildMatrix which is called every frame during drags.
const _tempBox = new THREE.Box3();
const _tempSize = new THREE.Vector3();
const _tempCenter = new THREE.Vector3();

const _tempQuat = new THREE.Quaternion();
const _tempEuler = new THREE.Euler();
const _tempScale = new THREE.Vector3();
// _buildMatrix-specific temps (separate from above to avoid aliasing)
const _matLocalOff = new THREE.Vector3();
const _matFinalPos = new THREE.Vector3();
const _matResult = new THREE.Matrix4();
// updateLOD temp — avoids allocation in the per-frame camera-distance loop
const _camPos = new THREE.Vector3();
const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

export class ItemManager {
    // ── Legacy public surface kept for render.worker.ts compatibility ──────
    /**
     * Returns UNIQUE (standalone LOD) items only.
     * PERF: Returns the live mirror map — O(1), zero allocations.
     * Called every frame in render.worker.ts for gizmo drag + raycast.
     */
    getItems(): Map<string, THREE.LOD> { return this._uniqueItems; }
    hasItem(id: string): boolean { return this._records.has(id); }

    // ── Private state ──────────────────────────────────────────────────────
    private _records = new Map<string, InstanceRecord>();
    /** Mirror of records with mode===UNIQUE — O(1) lookup, kept in sync manually. */
    private _uniqueItems = new Map<string, THREE.LOD>();
    private _igm: InstanceGroupManager;
    private _hoverItemId: string | null = null;
    private _selectItemId: string | null = null;
    private _hoverBoxHelper = new THREE.BoxHelper(new THREE.Object3D(), 0x6dff6d);
    private _selectBoxHelper = new THREE.BoxHelper(new THREE.Object3D(), 0x00cc44);
    private _selectBoxHelpers = new Map<string, THREE.BoxHelper>();
    private readonly scene: THREE.Scene;

    /**
     * Cached raw bounding-box per asset URL.
     * Populated the first time a GLB is loaded for instancing.
     * Used by _buildMatrix to compute dimension-aware scale + center-offset,
     * exactly mirroring what _attachLODLevels does for the UNIQUE path.
     */
    private _rawBboxCache = new Map<string, {
        size: THREE.Vector3;
        center: THREE.Vector3;
        minY: number;
    }>();

    /**
     * Tracks which asset URLs are too complex (> INSTANCED_VERTEX_THRESHOLD verts)
     * to benefit from instancing. These always use the UNIQUE+LOD path.
     * Populated once per asset URL on first load attempt.
     */
    private _assetComplexCache = new Map<string, boolean>();

    private _tempProxyGeometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    private _tempProxyMesh = new THREE.Mesh(this._tempProxyGeometry);

    private _updateProxyMesh(lod: THREE.LOD, data: WireItem): void {
        const sc_ = (mm: number) => mm / 1000;
        const w = Math.max(sc_(data.itemWidth), 0.001);
        const h = Math.max(sc_(data.itemHeight), 0.001);
        const d = Math.max(sc_(data.itemDepth), 0.001);

        this._tempProxyMesh.position.copy(lod.position);
        this._tempProxyMesh.rotation.copy(lod.rotation);
        this._tempProxyMesh.scale.set(w * lod.scale.x, h * lod.scale.y, d * lod.scale.z);
        this._tempProxyMesh.updateMatrixWorld(true);
    }

    private _updateHelper(bh: THREE.BoxHelper, lod: THREE.LOD, data: WireItem): void {
        this._updateProxyMesh(lod, data);
        bh.setFromObject(this._tempProxyMesh);
    }

    constructor(scene: THREE.Scene) {
        this.scene = scene;
        this._igm = new InstanceGroupManager(scene);

        [this._hoverBoxHelper, this._selectBoxHelper].forEach(bh => {
            bh.visible = false;
            const mat = bh.material as THREE.LineBasicMaterial;
            mat.depthTest = false;
            mat.transparent = true;
            mat.opacity = 0.8;
            bh.frustumCulled = false;
            bh.renderOrder = 999;
            scene.add(bh);
        });
    }

    // ── Public helpers (render.worker.ts) ─────────────────────────────────

    getInstanceGroupManager(): InstanceGroupManager { return this._igm; }

    /**
     * Per-frame update:
     *   • UNIQUE items  → THREE.LOD.update() for geometry LOD switching
     *   • INSTANCED items → distance culling (zero-scale = invisible beyond LOD_HIDE_DIST)
     *
     * This gives INSTANCED items the same "disappear at distance" behaviour as
     * the hide-level in the UNIQUE LOD chain, preventing full-poly rendering of
     * all instances every frame regardless of camera proximity.
     */
    updateLOD(camera: THREE.Camera): void {
        camera.getWorldPosition(_camPos);

        this._records.forEach(rec => {
            // ── UNIQUE: delegate to THREE.LOD ───────────────────────────────
            if (rec.lodObject) {
                if (rec.lodObject.visible) {
                    rec.lodObject.update(camera);
                }

                // E. Progressive Loading with Frustum-Based Priority
                if (!rec.lodObject.userData._loaded) {
                    const d = rec.wireData;
                    const dx = _camPos.x - d.position[0];
                    const dz = _camPos.z - d.position[2];
                    const dist2 = dx * dx + dz * dz;
                    // Items in frustum (visible) get lower numbers (higher priority)
                    const priority = rec.lodObject.visible ? dist2 : dist2 + 100000;

                    if (d.glbUrl) {
                        const lod0Url = d.glbUrl.replace(/\.glb$/, '_LOD0.glb');
                        const lod1Url = d.glbUrl.replace(/\.glb$/, '_LOD1.glb');
                        workerAssetCache.setPriority(lod0Url, priority);
                        workerAssetCache.setPriority(lod1Url, priority);
                    }
                }
                return;
            }

            // ── INSTANCED: distance-cull beyond LOD_HIDE_DIST ───────────────
            if (rec.mode === 'INSTANCED' && rec.groupKey && rec.slotIndex >= 0) {
                const d = rec.wireData;
                const dx = _camPos.x - d.position[0];
                const dz = _camPos.z - d.position[2];
                const dist2 = dx * dx + dz * dz; // squared — no sqrt needed
                const hide2 = LOD_HIDE_DIST * LOD_HIDE_DIST;
                const shouldHide = dist2 > hide2;
                const wasHidden = (rec as any)._hidden === true;

                if (shouldHide !== wasHidden) {
                    const group = this._igm.getGroup(rec.groupKey);
                    if (group) {
                        group.updateMatrix(
                            rec.slotIndex,
                            shouldHide ? _zeroMatrix : this._buildMatrix(d),
                        );
                        (rec as any)._hidden = shouldHide;
                    }
                }
            }
        });
    }

    // ── Hover / select ────────────────────────────────────────────────────

    setItemHover(itemId: string | null): void {
        this._hoverItemId = itemId;
        if (itemId && itemId !== this._selectItemId) {
            const rec = this._records.get(itemId);
            const lod = rec?.lodObject;
            if (lod && rec) {
                lod.updateMatrixWorld(true);
                this._updateHelper(this._hoverBoxHelper, lod, rec.wireData);
                this._hoverBoxHelper.visible = true;
                return;
            }
        }
        this._hoverBoxHelper.visible = false;
    }

    setItemSelected(itemId: string | null): void {
        this.setItemsSelected(itemId ? [itemId] : []);
    }

    setItemsSelected(itemIds: string[]): void {
        const prevSelectedIds = Array.from(this._selectBoxHelpers.keys());

        // Clear old selection helpers
        this._selectBoxHelpers.forEach(bh => {
            this.scene.remove(bh);
            bh.dispose();
        });
        this._selectBoxHelpers.clear();

        // Demote previous selected items if not in new list
        prevSelectedIds.forEach(id => {
            if (!itemIds.includes(id)) {
                this._tryDemoteToInstanced(id);
            }
        });

        // Demote previous selected item if not in new list
        if (this._selectItemId && !itemIds.includes(this._selectItemId)) {
            this._tryDemoteToInstanced(this._selectItemId);
            this._selectItemId = null;
        }

        // Hide legacy helper
        this._selectBoxHelper.visible = false;

        // If list is empty, we are done
        if (itemIds.length === 0) {
            this._selectItemId = null;
            return;
        }

        // Promote all itemIds and create box helpers
        itemIds.forEach(id => {
            this._promoteToUnique(id);
            const rec = this._records.get(id);
            const lod = rec?.lodObject;
            if (lod && rec) {
                lod.updateMatrixWorld(true);
                this._updateProxyMesh(lod, rec.wireData);
                const bh = new THREE.BoxHelper(this._tempProxyMesh, 0x00cc44);
                const mat = bh.material as THREE.LineBasicMaterial;
                mat.depthTest = false;
                mat.transparent = true;
                mat.opacity = 0.8;
                bh.frustumCulled = false;
                bh.renderOrder = 999;
                this.scene.add(bh);
                this._selectBoxHelpers.set(id, bh);
                if (!this._selectItemId) {
                    this._selectItemId = id;
                }
            }
        });
    }

    // ── World-space queries ───────────────────────────────────────────────

    getItemWorldPos(itemId: string): THREE.Vector3 | null {
        const rec = this._records.get(itemId);
        if (!rec) return null;
        if (rec.lodObject) return rec.lodObject.position.clone();

        // INSTANCED — reconstruct from wireData
        const d = rec.wireData;
        return new THREE.Vector3(
            d.position[0],
            d.position[1] + sc(d.layerAltitude ?? 0),
            d.position[2],
        );
    }

    setItemPosition(itemId: string, x: number, y: number, z: number): void {
        const rec = this._records.get(itemId);
        if (!rec) return;
        rec.wireData.position = [x, y, z];

        if (rec.lodObject) {
            rec.lodObject.position.set(x, y, z);
            if (this._selectItemId === itemId) this._updateHelper(this._selectBoxHelper, rec.lodObject, rec.wireData);
            if (this._hoverItemId === itemId) this._updateHelper(this._hoverBoxHelper, rec.lodObject, rec.wireData);
            const bh = this._selectBoxHelpers.get(itemId);
            if (bh) this._updateHelper(bh, rec.lodObject, rec.wireData);
        } else if (rec.groupKey && rec.slotIndex >= 0) {
            const mat = this._buildMatrix(rec.wireData);
            this._igm.getGroup(rec.groupKey)?.updateMatrix(rec.slotIndex, mat);
        }
    }

    setItemRotationY(itemId: string, radY: number): void {
        const rec = this._records.get(itemId);
        if (!rec) return;
        rec.wireData.rotation = [rec.wireData.rotation[0], radY, rec.wireData.rotation[2]];

        if (rec.lodObject) {
            rec.lodObject.rotation.y = radY;
            if (this._selectItemId === itemId) this._updateHelper(this._selectBoxHelper, rec.lodObject, rec.wireData);
            if (this._hoverItemId === itemId) this._updateHelper(this._hoverBoxHelper, rec.lodObject, rec.wireData);
            const bh = this._selectBoxHelpers.get(itemId);
            if (bh) this._updateHelper(bh, rec.lodObject, rec.wireData);
        } else if (rec.groupKey && rec.slotIndex >= 0) {
            const mat = this._buildMatrix(rec.wireData);
            this._igm.getGroup(rec.groupKey)?.updateMatrix(rec.slotIndex, mat);
        }
    }

    setItemRotation(itemId: string, rx: number, ry: number, rz: number): void {
        const rec = this._records.get(itemId);
        if (!rec) return;
        rec.wireData.rotation = [rx, ry, rz];

        if (rec.lodObject) {
            rec.lodObject.rotation.set(rx, ry, rz);
            if (this._selectItemId === itemId) this._updateHelper(this._selectBoxHelper, rec.lodObject, rec.wireData);
            if (this._hoverItemId === itemId) this._updateHelper(this._hoverBoxHelper, rec.lodObject, rec.wireData);
            const bh = this._selectBoxHelpers.get(itemId);
            if (bh) this._updateHelper(bh, rec.lodObject, rec.wireData);
        } else if (rec.groupKey && rec.slotIndex >= 0) {
            const mat = this._buildMatrix(rec.wireData);
            this._igm.getGroup(rec.groupKey)?.updateMatrix(rec.slotIndex, mat);
        }
    }

    // ── Add / Update / Remove ─────────────────────────────────────────────

    addItem(data: WireItem): void {
        this.removeItem(data.id);
        if (!data.glbUrl || !data.visible) return;

        const matHash = computeMaterialHash(data.materials);
        const mode: InstanceMode = this._requiresUnique(data, matHash) ? 'UNIQUE' : 'INSTANCED';

        const rec: InstanceRecord = {
            id: data.id,
            assetId: data.glbUrl,
            wireData: { ...data },
            mode,
            groupKey: null,
            slotIndex: -1,
            lodObject: null,
            matrixDirty: true,
            materialDirty: !!(data.materials && Object.keys(data.materials).length > 0),
        };
        this._records.set(data.id, rec);

        if (mode === 'UNIQUE') {
            this._spawnUnique(rec);
        } else {
            this._spawnInstanced(rec, matHash);
        }
    }

    updateItem(update: WireEntityUpdate): void {
        const rec = this._records.get(update.id);
        if (!rec) return;
        const ch = update.changes as Partial<WireItem>;

        // ── Material override change ──────────────────────────────────────
        if (ch.materials !== undefined) {
            Object.assign(rec.wireData, ch); // ← always update wireData first
            const matHash = computeMaterialHash(rec.wireData.materials);

            if (matHash !== 'default' && rec.mode === 'INSTANCED') {
                // Has overrides → must go UNIQUE
                this._promoteToUnique(update.id);
                // _spawnUnique.then() reads rec.wireData.materials, so overrides
                // will be applied automatically once the GLB finishes loading.
            } else if (matHash === 'default' && rec.mode === 'UNIQUE' && this._selectItemId !== update.id) {
                // Back to default and not selected → re-batch
                this._tryDemoteToInstanced(update.id);
            }

            // Apply overrides to the UNIQUE LOD ONLY if the GLB is already loaded
            // (levels[0] exists and is not a placeholder).
            // If the GLB is still loading, _spawnUnique.then() will apply from
            // rec.wireData.materials when it finishes.
            // Apply to ALL geometry LOD levels so it's visible at every camera distance.
            if (rec.mode === 'UNIQUE' && rec.lodObject && rec.lodObject.levels.length > 0) {
                const liveMats = rec.wireData.materials;
                if (liveMats && Object.keys(liveMats).length > 0) {
                    for (const level of rec.lodObject.levels) {
                        const obj = level.object;
                        if (!obj) continue;
                        let hasMesh = (obj as THREE.Mesh).isMesh;
                        if (!hasMesh) obj.traverse(c => { if ((c as THREE.Mesh).isMesh) hasMesh = true; });
                        if (!hasMesh) continue;
                        if ((obj as THREE.Mesh).isMesh &&
                            ((obj as THREE.Mesh).geometry as THREE.BoxGeometry)?.type === 'BoxGeometry') continue;
                        applyItemMaterialOverrides(obj, liveMats);
                    }
                }
            }
            // NOTE: no early return — fall through to apply transform/dim changes
        }

        // ── Visibility ────────────────────────────────────────────────────
        if (ch.visible !== undefined) {
            rec.wireData.visible = ch.visible;
            if (rec.lodObject) rec.lodObject.visible = ch.visible;
            // For INSTANCED we handle via zero-scale matrix — not currently needed
        }

        // ── Detect actual dimension change (compare values, not presence) ─
        const dimChanged =
            (ch.itemWidth !== undefined && ch.itemWidth !== rec.wireData.itemWidth) ||
            (ch.itemHeight !== undefined && ch.itemHeight !== rec.wireData.itemHeight) ||
            (ch.itemDepth !== undefined && ch.itemDepth !== rec.wireData.itemDepth);

        // ── Merge ALL changes into wireData FIRST so _buildMatrix / _resizeLOD
        //    always see the final, up-to-date state (prevents stale-dim bugs).
        Object.assign(rec.wireData, ch);

        // ── UNIQUE path: sync transform, optionally resize ────────────────
        if (rec.mode === 'UNIQUE' && rec.lodObject) {
            const lod = rec.lodObject;
            const d = rec.wireData;

            if (ch.position || ch.layerAltitude !== undefined)
                lod.position.set(d.position[0], d.position[1] + sc(d.layerAltitude ?? 0), d.position[2]);
            if (ch.rotation) lod.rotation.set(d.rotation[0], d.rotation[1], d.rotation[2]);
            if (ch.scale) lod.scale.set(d.scale[0], d.scale[1], d.scale[2]);

            if (dimChanged) {
                this._resizeLOD(lod, d);
            }

            // Keep lod.userData in sync with wireData so that re-opening
            // the material editor reads the latest saved overrides from
            // userData.materials (see render.worker.ts handleEnterMaterialEditor).
            if (ch.materials !== undefined) {
                lod.userData.materials = d.materials;
            }

            if (this._selectItemId === update.id) this._updateHelper(this._selectBoxHelper, lod, d);
            if (this._hoverItemId === update.id) this._updateHelper(this._hoverBoxHelper, lod, d);
            const bh = this._selectBoxHelpers.get(update.id);
            if (bh) this._updateHelper(bh, lod, d);
            return;
        }

        // ── INSTANCED path ────────────────────────────────────────────────
        if (rec.mode === 'INSTANCED') {
            if (dimChanged) {
                // Dimensions changed — old batch slot has wrong scale; respawn
                this._removeInstancedSlot(rec);
                this._spawnInstanced(rec, computeMaterialHash(rec.wireData.materials));
            } else if (rec.groupKey && rec.slotIndex >= 0) {
                // Position / rotation / altitude only — cheap matrix update
                const mat = this._buildMatrix(rec.wireData);
                this._igm.getGroup(rec.groupKey)?.updateMatrix(rec.slotIndex, mat);
            }
        }
    }

    removeItem(id: string): void {
        const rec = this._records.get(id);
        if (!rec) return;

        if (rec.mode === 'UNIQUE' && rec.lodObject) {
            this.scene.remove(rec.lodObject);
            rec.lodObject.levels.forEach(({ object }) => this._disposeObj(object));
            rec.lodObject = null;
        } else {
            this._removeInstancedSlot(rec);
        }

        this._records.delete(id);
        this._uniqueItems.delete(id); // ← keep mirror in sync

        if (this._selectItemId === id) { this._selectItemId = null; this._selectBoxHelper.visible = false; }
        if (this._hoverItemId === id) { this._hoverItemId = null; this._hoverBoxHelper.visible = false; }
        const bh = this._selectBoxHelpers.get(id);
        if (bh) {
            this.scene.remove(bh);
            bh.dispose();
            this._selectBoxHelpers.delete(id);
        }
    }

    dispose(): void {
        this._records.forEach((_, id) => this.removeItem(id));
        this._records.clear();
        this._uniqueItems.clear(); // ← keep mirror in sync
        this._igm.dispose();
        this._hoverBoxHelper.visible = false;
        this._selectBoxHelper.visible = false;
        this._selectBoxHelpers.forEach(bh => {
            this.scene.remove(bh);
            bh.dispose();
        });
        this._selectBoxHelpers.clear();
    }

    // ── Mode switching ────────────────────────────────────────────────────

    private _promoteToUnique(id: string): void {
        const rec = this._records.get(id);
        if (!rec || rec.mode === 'UNIQUE') return;
        this._removeInstancedSlot(rec);
        rec.mode = 'UNIQUE';
        this._spawnUnique(rec);
    }

    private _tryDemoteToInstanced(id: string): void {
        const rec = this._records.get(id);
        if (!rec || rec.mode === 'INSTANCED') return;
        const matHash = computeMaterialHash(rec.wireData.materials);
        if (this._requiresUnique(rec.wireData, matHash)) return;

        // Skip demotion if asset was already classified as too complex for instancing
        if (rec.wireData.glbUrl && this._assetComplexCache.get(rec.wireData.glbUrl) === true) return;

        if (rec.lodObject) {
            this.scene.remove(rec.lodObject);
            rec.lodObject.levels.forEach(({ object }) => this._disposeObj(object));
            rec.lodObject = null;
            this._uniqueItems.delete(id); // ← keep mirror in sync
        }
        rec.mode = 'INSTANCED';
        this._spawnInstanced(rec, matHash);
    }

    private _requiresUnique(data: WireItem, matHash: string): boolean {
        if (matHash !== 'default') return true;
        if (this._selectItemId === data.id) return true;
        return false;
    }

    // ── Spawn helpers ─────────────────────────────────────────────────────

    private _spawnInstanced(rec: InstanceRecord, matHash: string): void {
        const key = computeGroupKey(rec.assetId, 0, matHash);

        workerAssetCache.load(rec.assetId)
            .then(template => {
                const current = this._records.get(rec.id);
                if (!current || current !== rec || rec.mode !== 'INSTANCED') return;

                // ── Vertex-count gate (once per asset URL) ───────────────────────
                // High-poly assets benefit more from the UNIQUE+LOD proxy/hide
                // system than from GPU instancing. Count total verts once and cache.
                if (!this._assetComplexCache.has(rec.assetId)) {
                    let totalVerts = 0;
                    template.traverse(child => {
                        const m = child as THREE.Mesh;
                        if (m.isMesh && m.geometry?.attributes?.position) {
                            totalVerts += m.geometry.attributes.position.count;
                        }
                    });
                    const isComplex = totalVerts > INSTANCED_VERTEX_THRESHOLD;
                    this._assetComplexCache.set(rec.assetId, isComplex);
                    if (isComplex) {
                        console.log(`[ItemManager] Asset too complex for instancing (${totalVerts} verts), using UNIQUE+LOD: ${rec.assetId}`);
                    }
                }

                // Fall back to UNIQUE+LOD for complex assets
                if (this._assetComplexCache.get(rec.assetId)) {
                    rec.mode = 'UNIQUE';
                    this._spawnUnique(rec);
                    return;
                }

                // ── Cache raw GLB bounding-box (once per asset URL) ──────────────
                if (!this._rawBboxCache.has(rec.assetId)) {
                    const bboxTemp = new THREE.Box3();
                    const sizeTemp = new THREE.Vector3();
                    const centerTemp = new THREE.Vector3();

                    template.scale.set(1, 1, 1);
                    template.position.set(0, 0, 0);
                    template.updateMatrixWorld(true);

                    bboxTemp.setFromObject(template);
                    if (bboxTemp.isEmpty()) bboxTemp.expandByObject(template);
                    bboxTemp.getSize(sizeTemp);
                    bboxTemp.getCenter(centerTemp);

                    this._rawBboxCache.set(rec.assetId, {
                        size: sizeTemp.clone(),
                        center: centerTemp.clone(),
                        minY: bboxTemp.min.y,
                    });
                }

                const group = this._igm.getOrCreate(key, template);
                const matrix = this._buildMatrix(rec.wireData);
                const slotIndex = group.addInstance(rec.id, matrix);

                rec.groupKey = key;
                rec.slotIndex = slotIndex;
                rec.matrixDirty = false;
            })
            .catch(err => {
                console.warn('[ItemManager] Instanced GLB load failed, falling back to UNIQUE:', rec.assetId, err);
                const current = this._records.get(rec.id);
                if (current === rec) { rec.mode = 'UNIQUE'; this._spawnUnique(rec); }
            });
    }


    private _spawnUnique(rec: InstanceRecord): void {
        const data = rec.wireData;
        const sc_ = (mm: number) => mm / 1000;

        const W = Math.max(sc_(data.itemWidth), 0.05);
        const D = Math.max(sc_(data.itemDepth), 0.05);
        const H = Math.max(sc_(data.itemHeight), 0.05);

        // Placeholder box while GLB loads
        const phGeo = new THREE.BoxGeometry(W, H, D);
        const phMat = new THREE.MeshStandardMaterial({ color: 0xc8c0b4, roughness: 0.85, transparent: true, opacity: 0.55 });
        const placeholder = new THREE.Mesh(phGeo, phMat);
        placeholder.position.set(0, H / 2, 0);
        placeholder.name = 'item-placeholder';

        const lod = new THREE.LOD();
        lod.name = `item-${data.id}`;
        lod.position.set(data.position[0], data.position[1] + sc(data.layerAltitude ?? 0), data.position[2]);
        lod.rotation.set(data.rotation[0], data.rotation[1], data.rotation[2]);
        lod.scale.set(data.scale[0], data.scale[1], data.scale[2]);
        lod.userData = { ...data };
        lod.frustumCulled = false;
        lod.add(placeholder);

        this.scene.add(lod);
        rec.lodObject = lod;
        this._uniqueItems.set(rec.id, lod); // ← keep mirror in sync

        // Sync highlight helpers if already selected/hovered
        if (this._selectItemId === data.id) {
            lod.updateMatrixWorld(true);
            this._updateHelper(this._selectBoxHelper, lod, data);
            this._selectBoxHelper.visible = true;
        }
        if (this._hoverItemId === data.id) {
            lod.updateMatrixWorld(true);
            this._updateHelper(this._hoverBoxHelper, lod, data);
            this._hoverBoxHelper.visible = true;
        }

        // Async GLB load
        // const lod0Url = data.glbUrl || "";
        const lod0Url = data.glbUrl!.replace(/\.glb$/, '_LOD0.glb');
        const lod1Url = data.glbUrl!.replace(/\.glb$/, '_LOD1.glb');

        const loadLOD0 = workerAssetCache.load(lod0Url).catch(() => null);
        const loadLOD1 = workerAssetCache.load(lod1Url).catch(() => null);

        Promise.all([loadLOD0, loadLOD1]).then(([lod0, lod1]) => {
            // Guard: record replaced while loading
            if (this._records.get(data.id) !== rec || rec.lodObject !== lod) return;

            lod.remove(placeholder);
            phGeo.dispose();
            phMat.dispose();

            if (!lod0) return;
            this._attachLODLevels(lod, lod0, lod1, data);
            lod.userData._loaded = true;

            const bh = this._selectBoxHelpers.get(data.id);
            if (bh) {
                lod.updateMatrixWorld(true);
                this._updateHelper(bh, lod, data);
            }

            if (lod.levels.length > 0) addGlobalEdges(lod.levels[0].object, false);

            // Apply to ALL geometry LOD levels (LOD0 + LOD1).
            // Guard: skip proxy/hide levels (BoxGeometry proxy has no mesh children).
            // Use a traverse-based check instead of obj.children.length so that
            // single-mesh roots (no intermediate Group) are not skipped.
            const liveMaterials = rec.wireData.materials;
            if (liveMaterials && Object.keys(liveMaterials).length > 0) {
                for (const level of lod.levels) {
                    const obj = level.object;
                    if (!obj) continue;
                    // Check if this level contains any real GLB mesh
                    let hasMesh = (obj as THREE.Mesh).isMesh;
                    if (!hasMesh) obj.traverse(c => { if ((c as THREE.Mesh).isMesh) hasMesh = true; });
                    // Skip proxy/hide levels that have no mesh at all
                    if (!hasMesh) continue;
                    // Skip plain proxy box (BoxGeometry, no named materials)
                    if ((obj as THREE.Mesh).isMesh &&
                        ((obj as THREE.Mesh).geometry as THREE.BoxGeometry)?.type === 'BoxGeometry') continue;
                    applyItemMaterialOverrides(obj, liveMaterials);
                }
            }
        }).catch(err => {
            console.error('[ItemManager] Item GLB failed:', data.glbUrl, err);
        });
    }

    private _removeInstancedSlot(rec: InstanceRecord): void {
        if (rec.groupKey && rec.slotIndex >= 0) {
            this._igm.getGroup(rec.groupKey)?.removeInstance(rec.slotIndex);
            rec.groupKey = null;
            rec.slotIndex = -1;
        }
    }

    // ── LOD helpers (unchanged from original) ─────────────────────────────

    private _attachLODLevels(
        lod: THREE.LOD,
        lod0: THREE.Object3D,
        lod1: THREE.Object3D | null,
        data: WireItem,
    ): void {
        const sc_ = (mm: number) => mm / 1000;
        const tW = Math.max(sc_(data.itemWidth), 0.001);
        const tD = Math.max(sc_(data.itemDepth), 0.001);
        const tH = Math.max(sc_(data.itemHeight), 0.001);

        lod0.scale.set(1, 1, 1);
        lod0.position.set(0, 0, 0);
        lod0.updateMatrixWorld(true);

        _tempBox.setFromObject(lod0);
        if (_tempBox.isEmpty()) _tempBox.expandByObject(lod0);
        _tempBox.getSize(_tempSize);
        _tempBox.getCenter(_tempCenter);
        const minY = _tempBox.min.y;

        lod0.userData.rawSize = _tempSize.clone();
        lod0.userData.rawCenter = _tempCenter.clone();
        lod0.userData.rawMinY = minY;

        const sx = _tempSize.x > 0.0001 ? tW / _tempSize.x : 1;
        const sy = _tempSize.y > 0.0001 ? tH / _tempSize.y : 1;
        const sz = _tempSize.z > 0.0001 ? tD / _tempSize.z : 1;

        // ── Count total vertices to determine LOD aggressiveness ─────────
        // Reuses the traversal we already need for material cloning below.
        // This prevents a 200-mesh, 1M-tri vehicle from freezing the renderer
        // when the camera gets close enough to trigger LOD0.
        let totalVerts = 0;
        lod0.traverse(obj => {
            const m = obj as THREE.Mesh;
            if (m.isMesh && m.geometry?.attributes?.position) {
                totalVerts += m.geometry.attributes.position.count;
            }
        });

        const isUltraComplex = totalVerts > ULTRA_COMPLEX_VERTEX_THRESHOLD;
        const isComplex = totalVerts > COMPLEX_VERTEX_THRESHOLD;

        if (isUltraComplex) {
            // Skip LOD0 entirely — never render full-poly geometry.
            // Ultra-complex assets (vehicles, hero props) freeze even modern GPUs
            // when rendered at full quality in an interactive editor.
            // The proxy box is the only renderable level.
            console.log(`[ItemManager] Ultra-complex asset (${totalVerts} verts, ${Math.round(totalVerts / 1000)}k) — skipping LOD0, proxy-only: ${data.glbUrl}`);
        } else {
            // ── LOD0 (full geometry) ────────────────────────────────
            const cloned0 = lod0.clone(true);
            cloned0.userData = { ...lod0.userData };
            cloned0.scale.set(sx, sy, sz);
            cloned0.position.set(-_tempCenter.x * sx, -minY * sy, -_tempCenter.z * sz);
            cloned0.frustumCulled = false;
            cloned0.traverse(obj => {
                const m = obj as THREE.Mesh;
                if (m.isMesh) {
                    // buildSafeGLBMaterialSlot preserves multi-material arrays —
                    // each slot keeps its own name so override lookup still matches.
                    m.material = buildSafeGLBMaterialSlot(m.material) as any;
                    m.castShadow = true; m.receiveShadow = false;
                }
            });
            // Complex assets: restrict LOD0 to very short range so the GPU
            // doesn’t hit 50k+ polys the moment the camera orbits close.
            const lod0Dist = isComplex ? 3 : 0;
            lod.addLevel(cloned0, lod0Dist);
        }

        // ── LOD1 ───────────────────────────────────────────────────
        if (lod1) {
            const cloned1 = lod1.clone(true);
            cloned1.scale.set(sx, sy, sz);
            cloned1.position.set(-_tempCenter.x * sx, -minY * sy, -_tempCenter.z * sz);
            cloned1.frustumCulled = false;
            cloned1.traverse(obj => {
                const m = obj as THREE.Mesh;
                if (m.isMesh) {
                    m.material = buildSafeGLBMaterialSlot(m.material) as any;
                    m.castShadow = true; m.receiveShadow = false;
                }
            });
            // For complex/ultra-complex assets, show LOD1 immediately (distance 0
            // if LOD0 was skipped, or right after the tight LOD0 range).
            const lod1Dist = isUltraComplex ? 0 : (isComplex ? 3 : 8);
            lod.addLevel(cloned1, lod1Dist);
        }

        // ── Proxy box ────────────────────────────────────────────────
        const proxyGeo = new THREE.BoxGeometry(tW, tH, tD);
        const proxyMat = new THREE.MeshStandardMaterial({ color: 0xc8b89a, roughness: 0.9 });
        const proxy = new THREE.Mesh(proxyGeo, proxyMat);
        proxy.position.set(0, tH / 2, 0);
        proxy.castShadow = false;
        proxy.receiveShadow = true;

        // Proxy kicks in sooner for complex assets so the GPU never stalls
        let proxyLevelDist: number;
        if (isUltraComplex) proxyLevelDist = lod1 ? 8 : 4;
        else if (isComplex) proxyLevelDist = lod1 ? 12 : 6;
        else proxyLevelDist = lod1 ? 24 : LOD_PROXY_DIST;

        lod.addLevel(proxy, proxyLevelDist);
        lod.addLevel(new THREE.Object3D(), LOD_HIDE_DIST);

        lod.userData._proxyLevelIndex = lod.levels.length - 2;
    }

    private _resizeLOD(lod: THREE.LOD, data: WireItem): void {
        const sc_ = (mm: number) => mm / 1000;
        const tW = Math.max(sc_(data.itemWidth), 0.001);
        const tD = Math.max(sc_(data.itemDepth), 0.001);
        const tH = Math.max(sc_(data.itemHeight), 0.001);

        if (lod.levels.length > 0) {
            const model = lod.levels[0].object;
            const size = model.userData.rawSize as THREE.Vector3 | undefined;
            const center = model.userData.rawCenter as THREE.Vector3 | undefined;
            const minY = model.userData.rawMinY as number | undefined;

            if (size && center && minY !== undefined) {
                const sx = size.x > 0.0001 ? tW / size.x : 1;
                const sy = size.y > 0.0001 ? tH / size.y : 1;
                const sz = size.z > 0.0001 ? tD / size.z : 1;
                
                const proxyIdx = lod.userData._proxyLevelIndex as number | undefined;
                const endIdx = proxyIdx !== undefined ? proxyIdx : lod.levels.length - 2;

                // Apply to LOD0, LOD1, etc.
                for (let i = 0; i < endIdx; i++) {
                    const lvlModel = lod.levels[i].object;
                    lvlModel.scale.set(sx, sy, sz);
                    lvlModel.position.set(-center.x * sx, -minY * sy, -center.z * sz);
                }

                if (proxyIdx !== undefined && lod.levels[proxyIdx]) {
                    const proxy = lod.levels[proxyIdx].object as THREE.Mesh;
                    if (proxy.geometry) proxy.geometry.dispose();
                    proxy.geometry = new THREE.BoxGeometry(tW, tH, tD);
                    proxy.position.set(0, tH / 2, 0);
                }
            }
        }
    }

    // ── Matrix builder ────────────────────────────────────────────────────

    /**
     * Build the per-instance world matrix for an INSTANCED item.
     * PERF: Zero heap allocations — uses module-level pre-allocated temps.
     * Called at 60fps during gizmo drags for every INSTANCED item that moves.
     */
    private _buildMatrix(d: WireItem): THREE.Matrix4 {
        const sc_ = (mm: number) => mm / 1000;
        const tW = Math.max(sc_(d.itemWidth), 0.001);
        const tD = Math.max(sc_(d.itemDepth), 0.001);
        const tH = Math.max(sc_(d.itemHeight), 0.001);

        const bbox = d.glbUrl ? this._rawBboxCache.get(d.glbUrl) : undefined;

        // Dimension-derived scale (same formula as _attachLODLevels)
        const dimSx = bbox && bbox.size.x > 0.0001 ? tW / bbox.size.x : 1;
        const dimSy = bbox && bbox.size.y > 0.0001 ? tH / bbox.size.y : 1;
        const dimSz = bbox && bbox.size.z > 0.0001 ? tD / bbox.size.z : 1;

        // Center-offset in model-local space
        const flipX = d.scale[0]; // ±1
        const flipZ = d.scale[2]; // ±1
        const offX = bbox ? -bbox.center.x * dimSx * flipX : 0;
        const offY = bbox ? -bbox.minY * dimSy : 0;
        const offZ = bbox ? -bbox.center.z * dimSz * flipZ : 0;

        // World rotation — reuse module-level temps
        _tempEuler.set(d.rotation[0], d.rotation[1], d.rotation[2]);
        _tempQuat.setFromEuler(_tempEuler);

        // Rotate local offset into world space — zero allocation
        _matLocalOff.set(offX, offY, offZ);
        _matLocalOff.applyQuaternion(_tempQuat);

        _matFinalPos.set(
            d.position[0] + _matLocalOff.x,
            d.position[1] + sc(d.layerAltitude ?? 0) + _matLocalOff.y,
            d.position[2] + _matLocalOff.z,
        );

        _tempScale.set(dimSx * flipX, dimSy * d.scale[1], dimSz * flipZ);

        // compose() writes into _matResult in-place — zero allocation
        _matResult.compose(_matFinalPos, _tempQuat, _tempScale);
        return _matResult;
    }

    // ── Dispose helper ────────────────────────────────────────────────────

    private _disposeObj(obj: THREE.Object3D): void {
        obj.traverse(child => {
            const m = child as THREE.Mesh;
            if (m.isMesh) {
                m.geometry?.dispose();
                const mat = m.material;
                if (Array.isArray(mat)) mat.forEach(x => x.dispose());
                else mat?.dispose();
            }
        });
    }

    disposeObject(obj: THREE.Object3D): void { this._disposeObj(obj); }
}
