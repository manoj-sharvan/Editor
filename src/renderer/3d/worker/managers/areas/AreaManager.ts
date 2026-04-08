/**
 * AreaManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Renders floor and ceiling slabs with correct per-face materials, textures,
 * and one-sided visibility — matching the behaviour of coohome / Planner 5D.
 *
 * ── Visibility rules ─────────────────────────────────────────────────────────
 *  Floor:
 *   • TOP face only: normal = (0,+1,0), FrontSide → GPU culls bottom view
 *   • Bottom face:   never generated — no geometry = zero GPU cost
 *   • Side edges:    white #f5f5f5, no texture
 *   • Camera rule:   hidden when camera dips below floor plane (y < -0.3 m)
 *
 *  Ceiling:
 *   • BOTTOM face only: normal = (0,−1,0), FrontSide → GPU culls top view
 *   • Top face:          never generated
 *   • Side edges:        white #f5f5f5, no texture
 *   • Camera rule:       hidden when camera is above the ceiling slab top
 *
 * ── Material strategy ────────────────────────────────────────────────────────
 *   mesh.material = [primaryMat, sideMat]
 *   BufferGeometry group 0 → primary face  → primaryMat (textured)
 *   BufferGeometry group 1 → side edges    → sideMat    (white, no texture)
 *   sideMat is a module-level singleton shared across all areas.
 *
 * ── Texture loading ───────────────────────────────────────────────────────────
 *   Async via WorkerTextureCache (worker-safe: fetch + createImageBitmap).
 *   Starts with a solid-color placeholder; swaps in the texture when ready.
 *   Default floor gets a stone-paving pattern drawn via OffscreenCanvas.
 *
 * ── Triangulation ────────────────────────────────────────────────────────────
 *   Fan-triangulation — correct for convex room polygons.
 *   (Ear-clipping for concave rooms is a noted future upgrade.)
 */

import * as THREE from 'three';
import type { WireArea, WireEntityUpdate } from '../../protocol';
import { sc } from '../common/Utils';
import { workerTextureCache } from '../common/WorkerTextureCache';

// ── Material config (mirrors AreaMaterialConfig from Area.ts) ─────────────────

interface MatCfg {
    color?: string;
    mapUrl?: string | null;
    repeat?: [number, number];
    rotation?: number;
    flipY?: boolean;
    roughness?: number;
    metalness?: number;
    opacity?: number;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const FLOOR_DEFAULT_COLOR = '#c8b89a';
const CEIL_DEFAULT_COLOR = '#f2f0ed';
const SIDE_COLOR = '#f5f5f5';

// Shared white side material — one instance, never disposed (zero overhead)
const _sideMat = new THREE.MeshStandardMaterial({
    color: SIDE_COLOR,
    roughness: 0.95,
    metalness: 0.0,
    side: THREE.DoubleSide,
});

// ── Runtime entry per area ────────────────────────────────────────────────────

interface AreaEntry {
    floor: THREE.Mesh | null;
    ceil: THREE.Mesh | null;
    data: WireArea;          // authoritative snapshot for visibility / rebuild
    ceilBottomY: number;            // world-space Y of ceiling bottom face (metres)
    floorThickness: number;            // metres
    ceilThickness: number;            // metres
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function _parseColor(c?: string): string {
    if (!c) return SIDE_COLOR;
    if (/^[0-9A-Fa-f]{6}$/.test(c)) return `#${c}`;
    return c;
}

/** Transient solid-color material — replaced asynchronously with the texture. */
function _colorMat(cfg: MatCfg, isCeil: boolean): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color: _parseColor(cfg?.color) || (isCeil ? CEIL_DEFAULT_COLOR : FLOOR_DEFAULT_COLOR),
        roughness: cfg?.roughness ?? 0.88,
        metalness: cfg?.metalness ?? 0.0,
        opacity: cfg?.opacity ?? 1,
        transparent: (cfg?.opacity ?? 1) < 1,
        side: THREE.FrontSide,
    });
}

// ── Geometry builder ──────────────────────────────────────────────────────────

/**
 * Build a slab geometry with two material groups:
 *   Group 0 → primary face (floor-top OR ceiling-bottom)  → receives texture
 *   Group 1 → side edges (perimeter vertical quads)        → always white
 *
 * isFloor = true  → face at y=thickness, normal (0,+1,0)
 * isFloor = false → face at y=0,         normal (0,-1,0)
 *
 * UV on the primary face = world-XZ normalised to [0,1] inside the bounding
 * box. The THREE.Texture.repeat property then tiles the texture the desired
 * number of times across the room at no extra shader cost.
 *
 * Side-edge UVs are a simple 0-to-1 strip (thickness × edge-length).
 */
function _buildSlabGeo(
    perimeter: number[],  // flat [x0,z0,x1,z1…] in mm
    thickness: number,    // metres
    isFloor: boolean,
): THREE.BufferGeometry {
    const n = perimeter.length / 2;
    const xs: number[] = new Array(n);
    const zs: number[] = new Array(n);
    for (let i = 0; i < n; i++) {
        xs[i] = sc(perimeter[i * 2]);
        zs[i] = sc(perimeter[i * 2 + 1]);
    }

    // Compute local bounding origin so texture perfectly anchors to the room corner
    let xMin = xs[0], zMin = zs[0];
    for (let i = 1; i < n; i++) {
        if (xs[i] < xMin) xMin = xs[i];
        if (zs[i] < zMin) zMin = zs[i];
    }

    const verts: number[] = [];
    const norms: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];

    // ── Group 0: Primary face ─────────────────────────────────────────────
    const faceY = isFloor ? thickness : 0;
    const normY = isFloor ? 1 : -1;

    const faceVtxStart = 0;
    const contour = [];
    for (let i = 0; i < n; i++) {
        verts.push(xs[i], faceY, zs[i]);
        norms.push(0, normY, 0);
        // Map UVs in physical scale but anchored to the room's local origin.
        // This ensures the paving / material starts cleanly at the corner exactly!
        uvs.push(
            xs[i] - xMin,
            zs[i] - zMin,
        );
        contour.push(new THREE.Vector2(xs[i], zs[i]));
    }

    const faceIdxStart = 0;
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const face of faces) {
        let a = face[0], b = face[1], c = face[2];

        // Ensure proper normal orientation depending on if it's floor or ceiling.
        // We calculate normalY from the 2D cross product.
        const v1x = xs[b] - xs[a], v1z = zs[b] - zs[a];
        const v2x = xs[c] - xs[a], v2z = zs[c] - zs[a];

        // Floor needs UP (+Y). Since our 2D Z goes positive "into screen/downwards",
        // the standard 2D cross product meaning is somewhat inverted relative to 3D right-hand rule.
        // Actually, cross product of v1 x v2: 
        // Y = v1.z * v2.x - v1.x * v2.z. 
        // We'll just define the normalY we want:
        const realNormY = v1z * v2x - v1x * v2z; // actual 3D cross product Y component

        // For floor (+1), we need realNormY > 0. For ceil (-1), we need realNormY < 0
        const needsSwap = isFloor ? (realNormY < 0) : (realNormY > 0);

        if (needsSwap) {
            b = face[2];
            c = face[1];
        }

        idx.push(faceVtxStart + a, faceVtxStart + b, faceVtxStart + c);
    }
    const faceIdxCount = idx.length - faceIdxStart;

    // ── Group 1: Side edges ───────────────────────────────────────────────
    const sideIdxStart = idx.length;
    let vi = n;   // next vertex slot

    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const x0 = xs[i], z0 = zs[i];
        const x1 = xs[j], z1 = zs[j];
        const dx = x1 - x0, dz = z1 - z0;
        const len = Math.sqrt(dx * dx + dz * dz) || 1;
        const nx_ = dz / len, nz_ = -dx / len;   // outward wall normal

        const s = vi;
        verts.push(
            x0, 0, z0,
            x1, 0, z1,
            x1, thickness, z1,
            x0, thickness, z0,
        );
        norms.push(
            nx_, 0, nz_,
            nx_, 0, nz_,
            nx_, 0, nz_,
            nx_, 0, nz_,
        );
        uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
        idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
        vi += 4;
    }
    const sideIdxCount = idx.length - sideIdxStart;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(norms), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    geo.addGroup(faceIdxStart, faceIdxCount, 0);   // primary face
    geo.addGroup(sideIdxStart, sideIdxCount, 1);   // side edges
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
}

// ── Async texture application ─────────────────────────────────────────────────

async function _applyTexture(mesh: THREE.Mesh, cfg: MatCfg, isCeil: boolean): Promise<void> {
    const url = cfg?.mapUrl ?? null;

    // Floors with no mapUrl get the default stone-paving pattern
    if (!url && !isCeil) {
        const mats = mesh.material as THREE.MeshStandardMaterial[];
        if (!Array.isArray(mats)) return;
        // In UI, cfg.repeat is the physical tile SIZE in meters.
        // For Three.js, repeat is repetitions per UV unit (which is 1 meter).
        // So we strictly invert it: 1 / size
        const rx = 1 / (cfg?.repeat?.[0] || 1);
        const ry = 1 / (cfg?.repeat?.[1] || 1);
        const rotDeg = cfg?.rotation ?? 0;
        const rotRad = (rotDeg * Math.PI) / 180;

        const paving = workerTextureCache.createDefaultPaving();
        paving.repeat.set(rx, ry);
        paving.rotation = rotRad;
        mats[0].map = paving;
        mats[0].color.set(0xffffff);
        mats[0].needsUpdate = true;
        return;
    }

    if (!url) return;   // ceiling with no mapUrl: keep solid color

    try {
        // Apply tile size inversion to custom maps too to match physical grid
        const rx = 1 / (cfg?.repeat?.[0] || 1);
        const ry = 1 / (cfg?.repeat?.[1] || 1);
        const rotDeg = cfg?.rotation ?? 0;
        const rotRad = (rotDeg * Math.PI) / 180;
        const flipY = cfg?.flipY ?? false;

        const tex = await workerTextureCache.load(url, {
            repeatX: rx,
            repeatY: ry,
            rotation: rotRad,
            flipY,
        });

        // Mesh may have been removed from the scene while we awaited
        if (!mesh.parent) return;

        const mats = mesh.material as THREE.MeshStandardMaterial[];
        if (!Array.isArray(mats)) return;

        mats[0].map = tex;
        mats[0].color.set(0xffffff);   // let the texture provide full color
        mats[0].needsUpdate = true;
    } catch (err) {
        console.warn('[AreaManager] Texture load failed:', err);
    }
}

// ── AreaManager ───────────────────────────────────────────────────────────────

export class AreaManager {
    private areas = new Map<string, AreaEntry>();

    private readonly scene: THREE.Scene;

    constructor(scene: THREE.Scene) {
        this.scene = scene;
    }

    // Exposed for RenderSceneManager (unused currently, kept for future raycasting)
    getAreas(): Map<string, AreaEntry> {
        return this.areas;
    }

    // ── Add ────────────────────────────────────────────────────────────────

    addArea(data: WireArea): void {
        if (!data.visible || data.perimeter.length < 6) return;

        const floorThk = sc(data.floorThickness);
        const ceilThk = sc(data.ceilingThickness);
        const roomH = sc(data.roomHeight);
        const ceilY = roomH - ceilThk;

        const floorCfg: MatCfg = data.floorMaterial ?? {};
        const ceilCfg: MatCfg = data.ceilMaterial ?? {};

        // ── Floor ─────────────────────────────────────────────────────────
        let floorMesh: THREE.Mesh | null = null;
        if (data.floorVisible !== false) {
            const geo = _buildSlabGeo(data.perimeter, floorThk, true);
            const mats: THREE.Material[] = [
                _colorMat(floorCfg, false),   // group 0 — primary top face
                _sideMat,                      // group 1 — side edges
            ];
            floorMesh = new THREE.Mesh(geo, mats);
            floorMesh.position.y = 0;
            floorMesh.receiveShadow = true;
            floorMesh.castShadow = false;
            floorMesh.name = `area-floor-${data.id}`;
            floorMesh.userData = { areaId: data.id, isFloor: true };
            floorMesh.frustumCulled = false;
            this.scene.add(floorMesh);
            // Async — swap colour placeholder for actual texture
            _applyTexture(floorMesh, floorCfg, false).catch(() => {/* logged inside */ });
        }

        // ── Ceiling ───────────────────────────────────────────────────────
        let ceilMesh: THREE.Mesh | null = null;
        if (data.ceilVisible !== false) {
            const geo = _buildSlabGeo(data.perimeter, ceilThk, false);
            const mats: THREE.Material[] = [
                _colorMat(ceilCfg, true),    // group 0 — primary bottom face
                _sideMat,                     // group 1 — side edges
            ];
            ceilMesh = new THREE.Mesh(geo, mats);
            ceilMesh.position.y = ceilY;
            ceilMesh.castShadow = true;
            ceilMesh.receiveShadow = true;
            // Force shadow casting from the culled top-down perspective to ensure rooms are perfectly shaded indoors
            (ceilMesh.material as THREE.Material[]).forEach(m => {
                 m.shadowSide = THREE.DoubleSide;
            });
            ceilMesh.name = `area-ceil-${data.id}`;
            ceilMesh.userData = { areaId: data.id, isFloor: false };
            ceilMesh.frustumCulled = false;
            this.scene.add(ceilMesh);
            _applyTexture(ceilMesh, ceilCfg, true).catch(() => {/* logged inside */ });
        }

        this.areas.set(data.id, {
            floor: floorMesh,
            ceil: ceilMesh,
            data,
            ceilBottomY: ceilY,
            floorThickness: floorThk,
            ceilThickness: ceilThk,
        });
    }

    // ── Update ─────────────────────────────────────────────────────────────

    updateArea(update: WireEntityUpdate): void {
        const entry = this.areas.get(update.id);
        if (!entry) return;

        const ch = update.changes as Partial<WireArea>;
        const prev = entry.data;
        const merged: WireArea = { ...prev, ...ch };

        // If geometry-relevant fields changed, full rebuild is cheapest + safest
        const needsRebuild =
            ch.perimeter !== undefined ||
            ch.floorThickness !== undefined ||
            ch.ceilingThickness !== undefined ||
            ch.roomHeight !== undefined ||
            ch.floorVisible !== undefined ||
            ch.ceilVisible !== undefined;

        if (needsRebuild) {
            this.removeArea(update.id);
            this.addArea(merged);
            return;
        }

        const visible = merged.visible !== false;

        // Material update (geometry stays — only the texture/color swaps)
        if (ch.floorMaterial !== undefined && entry.floor) {
            const mats = entry.floor.material as THREE.MeshStandardMaterial[];
            mats[0].dispose();
            const newMat = _colorMat(merged.floorMaterial ?? {}, false);
            (mats as THREE.Material[])[0] = newMat;
            _applyTexture(entry.floor, merged.floorMaterial ?? {}, false).catch(() => { });
        }
        if (ch.ceilMaterial !== undefined && entry.ceil) {
            const mats = entry.ceil.material as THREE.MeshStandardMaterial[];
            mats[0].dispose();
            const newMat = _colorMat(merged.ceilMaterial ?? {}, true);
            (mats as THREE.Material[])[0] = newMat;
            _applyTexture(entry.ceil, merged.ceilMaterial ?? {}, true).catch(() => { });
        }

        // Visibility toggle
        if (ch.visible !== undefined) {
            if (entry.floor) entry.floor.visible = visible && (merged.floorVisible !== false);
            if (entry.ceil) entry.ceil.visible = visible && (merged.ceilVisible !== false);
        }

        entry.data = merged;
    }

    // ── Remove ─────────────────────────────────────────────────────────────

    removeArea(id: string): void {
        const entry = this.areas.get(id);
        if (!entry) return;

        if (entry.floor) {
            this.scene.remove(entry.floor);
            entry.floor.geometry.dispose();
            const mats = entry.floor.material as THREE.Material[];
            // mats[0] is a per-area instance; mats[1] is the shared _sideMat singleton
            if (mats[0] && mats[0] !== _sideMat) mats[0].dispose();
        }
        if (entry.ceil) {
            this.scene.remove(entry.ceil);
            entry.ceil.geometry.dispose();
            const mats = entry.ceil.material as THREE.Material[];
            if (mats[0] && mats[0] !== _sideMat) mats[0].dispose();
        }
        this.areas.delete(id);
    }

    // ── Per-frame camera-based visibility ──────────────────────────────────

    /**
     * Called once per frame from the render loop.
     *
     * Floor:
     *   Visible only when camera is above the floor (camY > –0.3 m).
     *   When camera ducks below the floor, the upward-facing surface is invisible
     *   anyway (FrontSide), but hiding the mesh also avoids side-edge clipping.
     *
     * Ceiling:
     *   Visible only when camera is below the ceiling top face.
     *   Allows the roof to "open up" when orbiting from above (like coohome).
     */
    updateVisibility(camera: THREE.Camera): void {
        const camY = camera.position.y;
        this.areas.forEach((entry) => {
            const { floor, ceil, data, ceilBottomY, ceilThickness } = entry;
            const baseVisible = data.visible !== false;

            if (floor) {
                // Floor faces up — hide when camera is below ground level
                floor.visible = baseVisible && data.floorVisible !== false && camY > -0.3;
            }

            if (ceil) {
                // Ceiling faces down — hide when camera is above the ceiling-top plane
                const ceilTopY = ceilBottomY + ceilThickness;
                ceil.visible = baseVisible && data.ceilVisible !== false && camY < ceilTopY + 0.1;
            }
        });
    }

    getMeshes(): THREE.Mesh[] {
        const meshes: THREE.Mesh[] = [];
        this.areas.forEach((entry) => {
            if (entry.floor && entry.floor.visible) meshes.push(entry.floor);
            if (entry.ceil && entry.ceil.visible) meshes.push(entry.ceil);
        });
        return meshes;
    }

    /** Returns the floor or ceiling mesh regardless of its current visibility. */
    getAreaMesh(areaId: string, isFloor: boolean): THREE.Mesh | null {
        const entry = this.areas.get(areaId);
        if (!entry) return null;
        return isFloor ? (entry.floor ?? null) : (entry.ceil ?? null);
    }

    // ── Dispose ────────────────────────────────────────────────────────────

    dispose(): void {
        // Take a copy of keys to avoid mutating the map while iterating
        const ids = [...this.areas.keys()];
        ids.forEach(id => this.removeArea(id));
        this.areas.clear();
        // _sideMat is module-level — its lifetime matches the worker; leave it.
    }
}
