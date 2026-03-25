/**
 * ChunkManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Divides the XZ world into a uniform grid of spatial chunks.
 *
 * Each chunk owns:
 *  • A set of wall IDs that fall inside it
 *  • A set of area IDs that fall inside it
 *  • A dirty flag so only changed chunks are rebuilt
 *  • The THREE.Mesh for its merged wall geometry
 *  • LOD level (0=high, 1=medium, 2=low)
 *
 * The chunk size is 8 000 mm (8 m). At that size a typical residential room
 * spans 1–2 chunks, so a single wall move only invalidates 1–2 chunk jobs.
 *
 * RULES:
 *  ✅ No geometry work here — only bookkeeping
 *  ✅ markDirty is the ONLY way to schedule a rebuild
 *  ✅ Works in mm (same coordinate space as scene data)
 */

import * as THREE from 'three';

// ── Constants ──────────────────────────────────────────────────────────────

export const CHUNK_SIZE_MM = 8_000; // 8 metres in mm

// LOD distance thresholds (in Three.js scene units = metres)
export const LOD_CLOSE_M  = 10;  // < 10 m → LOD 0  (full detail)
export const LOD_MID_M    = 30;  // < 30 m → LOD 1  (no holes)
// otherwise         → LOD 2  (simple planes)

// ── Types ─────────────────────────────────────────────────────────────────

export interface ChunkBounds {
    minX: number;  // mm
    maxX: number;
    minZ: number;
    maxZ: number;
}

export interface Chunk {
    id: string;           // "{cx}_{cz}"
    bounds: ChunkBounds;
    wallIds: Set<string>;
    areaIds: Set<string>;
    dirty: boolean;
    lodLevel: 0 | 1 | 2;
    /** Three.js mesh for merged wall geometry */
    wallMesh: THREE.Mesh | null;
    /** Three.js mesh for area (floor+ceiling) geometry — optional */
    areaMesh: THREE.Mesh | null;
}

// ── ChunkManager ──────────────────────────────────────────────────────────

export class ChunkManager {
    private chunks = new Map<string, Chunk>();

    /** mm X → chunk column index */
    private cx(x: number): number {
        return Math.floor(x / CHUNK_SIZE_MM);
    }
    /** mm Z (scene) → chunk row index — scene Y axis maps to world Z */
    private cz(z: number): number {
        return Math.floor(z / CHUNK_SIZE_MM);
    }

    chunkKey(x: number, z: number): string {
        return `${this.cx(x)}_${this.cz(z)}`;
    }

    private ensureChunk(key: string, cx: number, cz: number): Chunk {
        if (!this.chunks.has(key)) {
            this.chunks.set(key, {
                id: key,
                bounds: {
                    minX: cx * CHUNK_SIZE_MM,
                    maxX: (cx + 1) * CHUNK_SIZE_MM,
                    minZ: cz * CHUNK_SIZE_MM,
                    maxZ: (cz + 1) * CHUNK_SIZE_MM,
                },
                wallIds: new Set(),
                areaIds: new Set(),
                dirty: true,
                lodLevel: 0,
                wallMesh: null,
                areaMesh: null,
            });
        }
        return this.chunks.get(key)!;
    }

    // ── Wall assignment ──────────────────────────────────────────────────

    /**
     * Register a wall into whichever chunk(s) its centre falls in.
     * Returns the chunk key(s) the wall was placed in.
     *
     * A wall spans from (x0,z0) to (x1,z1) in mm scene coords.
     * We check both endpoints plus the midpoint to handle walls that cross
     * chunk boundaries.
     */
    assignWall(wallId: string, x0: number, z0: number, x1: number, z1: number): string[] {
        const midX = (x0 + x1) / 2;
        const midZ = (z0 + z1) / 2;

        // Use midpoint as primary chunk, but also register at both endpoints
        // so walls that straddle a boundary appear in both chunks.
        const keys = new Set<string>([
            this.chunkKey(midX, midZ),
            this.chunkKey(x0, z0),
            this.chunkKey(x1, z1),
        ]);

        for (const key of keys) {
            const [cxStr, czStr] = key.split('_');
            const chunk = this.ensureChunk(key, parseInt(cxStr), parseInt(czStr));
            chunk.wallIds.add(wallId);
        }

        return [...keys];
    }

    /** Remove a wall from all chunks that contain it. Returns affected chunk keys. */
    removeWall(wallId: string): string[] {
        const affected: string[] = [];
        for (const [key, chunk] of this.chunks) {
            if (chunk.wallIds.has(wallId)) {
                chunk.wallIds.delete(wallId);
                chunk.dirty = true;
                affected.push(key);
            }
        }
        return affected;
    }

    // ── Area assignment ──────────────────────────────────────────────────

    assignArea(areaId: string, centreX: number, centreZ: number): string {
        const key = this.chunkKey(centreX, centreZ);
        const [cxStr, czStr] = key.split('_');
        const chunk = this.ensureChunk(key, parseInt(cxStr), parseInt(czStr));
        chunk.areaIds.add(areaId);
        return key;
    }

    removeArea(areaId: string): string[] {
        const affected: string[] = [];
        for (const [key, chunk] of this.chunks) {
            if (chunk.areaIds.has(areaId)) {
                chunk.areaIds.delete(areaId);
                chunk.dirty = true;
                affected.push(key);
            }
        }
        return affected;
    }

    // ── Dirty marking ────────────────────────────────────────────────────

    markDirty(chunkKey: string): void {
        const chunk = this.chunks.get(chunkKey);
        if (chunk) chunk.dirty = true;
    }

    markWallDirty(wallId: string): void {
        for (const chunk of this.chunks.values()) {
            if (chunk.wallIds.has(wallId)) chunk.dirty = true;
        }
    }

    // ── Queries ──────────────────────────────────────────────────────────

    getDirtyChunks(): Chunk[] {
        return [...this.chunks.values()].filter(c => c.dirty);
    }

    getChunk(key: string): Chunk | undefined {
        return this.chunks.get(key);
    }

    getAllChunks(): Chunk[] {
        return [...this.chunks.values()];
    }

    /** Mark a chunk clean after its geometry has been applied. */
    markClean(chunkKey: string): void {
        const chunk = this.chunks.get(chunkKey);
        if (chunk) chunk.dirty = false;
    }

    // ── LOD ──────────────────────────────────────────────────────────────

    /**
     * Update LOD level for a chunk based on camera distance.
     * Returns true if LOD changed (caller should re-queue a build).
     * Distance is in Three.js metres.
     */
    updateLOD(chunkKey: string, distanceMetres: number): boolean {
        const chunk = this.chunks.get(chunkKey);
        if (!chunk) return false;

        const newLOD = distanceMetres < LOD_CLOSE_M ? 0
            : distanceMetres < LOD_MID_M ? 1
            : 2;

        if (newLOD !== chunk.lodLevel) {
            chunk.lodLevel = newLOD as 0 | 1 | 2;
            chunk.dirty = true;
            return true;
        }
        return false;
    }

    // ── Mesh storage ─────────────────────────────────────────────────────

    setWallMesh(chunkKey: string, mesh: THREE.Mesh): void {
        const chunk = this.chunks.get(chunkKey);
        if (chunk) chunk.wallMesh = mesh;
    }

    setAreaMesh(chunkKey: string, mesh: THREE.Mesh): void {
        const chunk = this.chunks.get(chunkKey);
        if (chunk) chunk.areaMesh = mesh;
    }

    // ── Frustum helpers ──────────────────────────────────────────────────

    /**
     * Build THREE.Box3 for frustum culling from a chunk's mm bounds.
     * Converts mm → metres (÷1000), uses full scene height [0, 8m].
     */
    getBox3(chunkKey: string, target = new THREE.Box3()): THREE.Box3 | null {
        const chunk = this.chunks.get(chunkKey);
        if (!chunk) return null;
        const s = 1 / 1000;
        target.min.set(chunk.bounds.minX * s, 0, chunk.bounds.minZ * s);
        target.max.set(chunk.bounds.maxX * s, 8, chunk.bounds.maxZ * s);
        return target;
    }

    // ── Full reset ───────────────────────────────────────────────────────

    clear(): void {
        this.chunks.clear();
    }
}
