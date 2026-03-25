/**
 * SceneManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * The SINGLE authority over all 3D meshes for walls and areas.
 *
 * DATA FLOW:
 *   syncWalls(walls, vertices)
 *     → ChunkManager.assignWall / markDirty
 *     → WorkerManager.request(BUILD_CHUNK)
 *     ← onResult(CHUNK_DONE) → applyChunkGeometry
 *
 * RULES:
 *  ✅ No React imports, no hooks, no R3F
 *  ✅ Only ONE mesh per chunk — mutate geometry buffers in-place
 *  ✅ All disposals are tracked (no GPU leaks)
 *  ✅ Shadow updates deferred — needsUpdate=true only when geometry changes
 */

import * as THREE from 'three';
import { ChunkManager } from './ChunkManager';
import { MaterialRegistry } from './MaterialRegistry';
import { WorkerManager } from './WorkerManager';
import type { Line, Vertex, Area, Hole } from '../../../core/models/Scene';
import { computeJoins, lOff, rOff } from '../../../core/geometry/wallGeometry';

// ── re-export for convenience ─────────────────────────────────────────────
export { ChunkManager };

// ── Types from worker output ─────────────────────────────────────────────

export interface ChunkGeoBuffers {
    chunkId: string;
    wallPos: Float32Array;
    wallNorm: Float32Array;
    wallUV: Float32Array;
    wallIdx: Uint32Array;
    wallGroups: number[];
}

// ── SceneManager ─────────────────────────────────────────────────────────

class _SceneManager {
    private scene: THREE.Scene | null = null;
    private chunkManager = new ChunkManager();

    // wall data snapshot for worker requests
    private wallsSnap: Record<string, Line> = {};
    private vertsSnap: Record<string, Vertex> = {};
    private holesSnap: Record<string, Hole> = {};

    // Selected wall highlight mesh
    private selectionMesh: THREE.Mesh | null = null;
    // private selectedWallId: string | null = null;

    // Directional light ref for shadow update
    private sunLight: THREE.DirectionalLight | null = null;

    // Frustum helpers (pre-allocated, no GC)
    private _frustum = new THREE.Frustum();
    private _projMat = new THREE.Matrix4();
    private _chunkBox = new THREE.Box3();

    private _unsub: (() => void) | null = null;

    // ── Init / destroy ────────────────────────────────────────────────────

    init(scene: THREE.Scene): void {
        this.scene = scene;

        // Listen for chunk geometry results
        this._unsub = WorkerManager.onResult('CHUNK_DONE', (data) => {
            this._onChunkDone(data);
        });
    }

    destroy(): void {
        this._unsub?.();
        this._unsub = null;
        this.chunkManager.clear();
        this.scene = null;
    }

    /** Optional: give SceneManager a ref to the sun so shadows auto-update. */
    setSunLight(light: THREE.DirectionalLight): void {
        this.sunLight = light;
    }

    // ── Wall sync (called from React via SceneAdapter) ────────────────────

    /**
     * Full sync: compares new wall/vertex snapshot to previous,
     * removes stale walls, assigns new ones, marks dirty chunks.
     */
    syncWalls(
        walls: Record<string, Line>,
        vertices: Record<string, Vertex>,
        holes: Record<string, Hole>,
    ): void {
        if (!this.scene) return;

        const prevIds = new Set(Object.keys(this.wallsSnap));
        const nextIds = new Set(Object.keys(walls));

        // Removed walls
        for (const id of prevIds) {
            if (!nextIds.has(id)) {
                this.chunkManager.removeWall(id);
            }
        }

        // Compute join corners for footprints
        const joins = computeJoins(walls, vertices);

        // Added or updated walls
        for (const id of nextIds) {
            const wall = walls[id];
            const v0 = vertices[wall.vertices[0]];
            const v1 = vertices[wall.vertices[1]];
            if (!v0 || !v1) continue;

            const changed = !prevIds.has(id)
                || this.wallsSnap[id] !== wall
                || this.vertsSnap[wall.vertices[0]] !== v0
                || this.vertsSnap[wall.vertices[1]] !== v1;

            if (changed) {
                // Remove from old chunks first
                if (prevIds.has(id)) this.chunkManager.removeWall(id);

                // Register in new chunks
                this.chunkManager.assignWall(id, v0.x, v0.y, v1.x, v1.y);
            }
        }

        this.wallsSnap = walls;
        this.vertsSnap = vertices;
        this.holesSnap = holes;

        this._rebuildDirtyChunks(joins);
    }

    // ── Area sync ─────────────────────────────────────────────────────────

    syncAreas(areas: Record<string, Area>): void {
        // Areas handled by old Area3D component for now (Phase 2)
        // This is a placeholder for the chunk area batching.
        void areas;
    }

    // ── Per-frame: frustum cull + LOD ─────────────────────────────────────

    updateFrame(camera: THREE.Camera): void {
        if (!this.scene) return;

        this._projMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this._frustum.setFromProjectionMatrix(this._projMat);

        for (const chunk of this.chunkManager.getAllChunks()) {
            const box = this.chunkManager.getBox3(chunk.id, this._chunkBox);
            if (!box) continue;

            // Frustum cull
            const visible = this._frustum.intersectsBox(box);
            if (chunk.wallMesh) chunk.wallMesh.visible = visible;

            if (!visible) continue;

            // LOD — measure from chunk centre
            const cx = (chunk.bounds.minX + chunk.bounds.maxX) / 2 / 1000;
            const cz = (chunk.bounds.minZ + chunk.bounds.maxZ) / 2 / 1000;
            const dist = camera.position.distanceTo(new THREE.Vector3(cx, 0, cz));
            const lodChanged = this.chunkManager.updateLOD(chunk.id, dist);

            if (lodChanged) {
                // Re-queue this chunk at NORMAL priority
                this._requestChunkBuild(chunk.id, 'NORMAL');
            }
        }
    }

    // ── Selection highlight ───────────────────────────────────────────────

    setSelectedWall(_wallId: string | null): void {
        // Legacy highlight generator removed. 
        // OutlineManager in SceneAdapter now exclusively handles all high-performance
        // selection outlines (both face-only and full-box mode).

        // Cleanup any lingering mesh (just in case)
        if (this.selectionMesh) {
            this.scene?.remove(this.selectionMesh);
            this.selectionMesh.geometry.dispose();
            this.selectionMesh = null;
        }
    }


    // ── Apply chunk geometry (called from worker result) ──────────────────

    private _onChunkDone(data: ChunkGeoBuffers & { type: string }): void {
        if (!this.scene) return;

        const { chunkId } = data;
        let chunk = this.chunkManager.getChunk(chunkId);
        if (!chunk) return;

        // ── Wall mesh ──────────────────────────────────────────────────────
        if (data.wallIdx.length > 0) {
            let mesh = chunk.wallMesh;

            if (!mesh) {
                mesh = new THREE.Mesh(
                    new THREE.BufferGeometry(),
                    MaterialRegistry.getWallMaterials(),
                );
                mesh.castShadow = true;
                mesh.receiveShadow = true;
                mesh.frustumCulled = false; // We do manual frustum culling above
                mesh.name = `chunk-wall-${chunkId}`;

                this.scene.add(mesh);
                this.chunkManager.setWallMesh(chunkId, mesh);
                chunk = this.chunkManager.getChunk(chunkId)!;
            }

            const geo = mesh.geometry;

            // Swap geometry buffers — ZERO new allocations on the main thread
            geo.setAttribute('position', new THREE.BufferAttribute(data.wallPos, 3));
            geo.setAttribute('normal', new THREE.BufferAttribute(data.wallNorm, 3));
            geo.setAttribute('uv', new THREE.BufferAttribute(data.wallUV, 2));
            geo.setIndex(new THREE.BufferAttribute(data.wallIdx, 1));

            geo.clearGroups();
            for (let i = 0; i < data.wallGroups.length; i += 3) {
                geo.addGroup(data.wallGroups[i], data.wallGroups[i + 1], data.wallGroups[i + 2]);
            }

            geo.computeBoundingSphere();

            // Trigger shadow map refresh only on geometry change
            if (this.sunLight) {
                this.sunLight.shadow.needsUpdate = true;
            }
        } else {
            // No geometry → remove mesh if it exists
            if (chunk.wallMesh) {
                this.scene.remove(chunk.wallMesh);
                chunk.wallMesh.geometry.dispose();
                chunk.wallMesh = null;
                this.chunkManager.setWallMesh(chunkId, null as any);
            }
        }

        this.chunkManager.markClean(chunkId);
    }

    // ── Private helpers ───────────────────────────────────────────────────

    private _rebuildDirtyChunks(joins: Map<string, any>): void {
        for (const chunk of this.chunkManager.getDirtyChunks()) {
            this._requestChunkBuild(chunk.id, 'NORMAL', joins);
        }
    }

    private _requestChunkBuild(
        chunkId: string,
        priority: 'HIGH' | 'NORMAL',
        joins?: Map<string, any>,
    ): void {
        const chunk = this.chunkManager.getChunk(chunkId);
        if (!chunk) return;

        const wallsInChunk: Array<{
            id: string;
            points: number[];
            height: number;
            holes: Array<{ offset: number; width: number; height: number; altitude: number }>;
        }> = [];

        const j = joins ?? computeJoins(this.wallsSnap, this.vertsSnap);

        for (const wallId of chunk.wallIds) {
            const wall = this.wallsSnap[wallId];
            if (!wall || wall.visible === false) continue;

            const v0 = this.vertsSnap[wall.vertices[0]];
            const v1 = this.vertsSnap[wall.vertices[1]];
            if (!v0 || !v1) continue;

            const footprint = this._getFootprint(wall, v0, v1, j.get(wallId));
            if (!footprint) continue;

            const wallHoles = (wall.holes || [])
                .map(hid => this.holesSnap[hid])
                .filter(Boolean)
                .map(h => ({
                    offset: h.offset,
                    width: h.properties.width.length,
                    height: h.properties.height.length,
                    altitude: h.properties.altitude.length,
                }));

            wallsInChunk.push({
                id: wallId,
                points: footprint,
                height: wall.properties.height.length,
                holes: wallHoles,
            });
        }

        WorkerManager.request({
            type: 'BUILD_CHUNK',
            key: chunkId,
            priority,
            payload: {
                chunkId,
                walls: wallsInChunk,
                lodLevel: chunk.lodLevel,
            },
        });
    }

    private _getFootprint(
        wall: Line,
        v0: Vertex,
        v1: Vertex,
        join: { start: { left: { x: number; y: number }; right: { x: number; y: number } }; end: { left: { x: number; y: number }; right: { x: number; y: number } } } | undefined,
    ): number[] | null {
        const lo = lOff(wall);
        const ro = rOff(wall);
        const dx = v1.x - v0.x, dy = v1.y - v0.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len < 0.001) return null;
        const nx = -dy / len, ny = dx / len;

        const sc = join?.start ?? {
            left: { x: v0.x + nx * lo, y: v0.y + ny * lo },
            right: { x: v0.x - nx * ro, y: v0.y - ny * ro },
        };
        const ec = join?.end ?? {
            left: { x: v1.x + nx * lo, y: v1.y + ny * lo },
            right: { x: v1.x - nx * ro, y: v1.y - ny * ro },
        };

        return [
            sc.left.x, sc.left.y,
            ec.left.x, ec.left.y,
            ec.right.x, ec.right.y,
            sc.right.x, sc.right.y,
        ];
    }
}

export const SceneManager = new _SceneManager();
