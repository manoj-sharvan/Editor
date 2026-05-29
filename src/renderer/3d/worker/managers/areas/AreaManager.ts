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
import type { WireArea, WireEntityUpdate, WireMatConfig as MatCfg, WirePavingConfig } from '../../protocol';
import { sc } from '../common/Utils';
import { applyTexture } from '../common/MaterialUtils';
import { workerTextureCache } from '../common/WorkerTextureCache';

// ── Constants ─────────────────────────────────────────────────────────────────

const FLOOR_DEFAULT_COLOR = '#c8b89a';
const CEIL_DEFAULT_COLOR = '#f2f0ed';
const SIDE_COLOR = '#f5f5f5';

// ── Runtime entry per area ────────────────────────────────────────────────────

interface AreaEntry {
    floor: THREE.Mesh | null;
    ceil: THREE.Mesh | null;
    customFloorMeshes: THREE.Mesh[];
    customCeilMeshes: THREE.Mesh[];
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
function _colorMat(cfg: MatCfg, isCeil: boolean, _showAllFloors: boolean = false): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color: _parseColor(cfg?.color) || (isCeil ? CEIL_DEFAULT_COLOR : FLOOR_DEFAULT_COLOR),
        roughness: cfg?.roughness ?? 0.88,
        metalness: cfg?.metalness ?? 0.0,
        opacity: cfg?.opacity ?? 1,
        transparent: (cfg?.opacity ?? 1) < 1,
        // DoubleSide: perimeter edge walls are vertical quads — from some camera angles
        // the outward normal faces away (back face) and gets culled with FrontSide.
        // DoubleSide ensures thickness edges are visible from all viewing directions.
        side: THREE.DoubleSide,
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
    holes?: number[][]    // array of hole perimeters [x0,z0...] in mm
): THREE.BufferGeometry {
    const xs: number[] = [];
    const zs: number[] = [];

    // 1. Add contour
    const n = perimeter.length / 2;
    for (let i = 0; i < n; i++) {
        xs.push(sc(perimeter[i * 2]));
        zs.push(sc(perimeter[i * 2 + 1]));
    }

    // 2. Add holes — ONLY those whose centroid falls inside this area's perimeter.
    //    Holes from other rooms (passed via SceneBridge) must be skipped or they
    //    generate floating shaft-wall geometry outside this slab.
    const holeShapes: THREE.Vector2[][] = [];
    let vertexCount = n;

    // Build a quick contour for point-in-polygon test (xs/zs already populated for contour)
    const perimContour = Array.from({ length: n }, (_, i) => new THREE.Vector2(xs[i], zs[i]));

    if (holes) {
        for (const h of holes) {
            const hn = h.length / 2;
            // Compute hole centroid in metres
            let hcx = 0, hcz = 0;
            for (let i = 0; i < h.length; i += 2) { hcx += sc(h[i]); hcz += sc(h[i + 1]); }
            hcx /= hn; hcz /= hn;
            // Skip holes from other rooms
            if (!_pointInPolygon(hcx, hcz, perimContour)) continue;

            const hContour: THREE.Vector2[] = [];
            for (let i = 0; i < hn; i++) {
                const hx = sc(h[i * 2]);
                const hz = sc(h[i * 2 + 1]);
                xs.push(hx);
                zs.push(hz);
                hContour.push(new THREE.Vector2(hx, hz));
            }
            holeShapes.push(hContour);
            vertexCount += hn;
        }
    }


    // Compute local bounding origin so texture perfectly anchors to the room corner
    let xMin = xs[0], zMin = zs[0];
    for (let i = 1; i < vertexCount; i++) {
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
        contour.push(new THREE.Vector2(xs[i], zs[i]));
    }

    for (let i = 0; i < vertexCount; i++) {
        verts.push(xs[i], faceY, zs[i]);
        norms.push(0, normY, 0);
        // Map UVs in physical scale but anchored to the room's local origin.
        uvs.push(xs[i] - xMin, zs[i] - zMin);
    }

    const faceIdxStart = 0;
    const faces = THREE.ShapeUtils.triangulateShape(contour, holeShapes);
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

    // Group 1: Perimeter edge walls + hole shaft walls (both driven by slab thickness)
    const sideIdxStart = idx.length;
    let vi = vertexCount;   // next vertex slot after face vertices

    // 1. Outer perimeter edges — show slab depth based on floor/ceil thickness
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const x0 = xs[i], z0 = zs[i];
        const x1 = xs[j], z1 = zs[j];
        const dx = x1 - x0, dz = z1 - z0;
        const len = Math.sqrt(dx * dx + dz * dz) || 1;
        const nx_ = dz / len, nz_ = -dx / len;   // outward wall normal

        const s = vi;
        verts.push(x0, 0, z0, x1, 0, z1, x1, thickness, z1, x0, thickness, z0);
        norms.push(nx_, 0, nz_, nx_, 0, nz_, nx_, 0, nz_, nx_, 0, nz_);
        uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
        idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
        vi += 4;
    }

    // 2. Hole shaft walls — iterate holeShapes (already filtered by centroid-in-polygon)
    for (const hContour of holeShapes) {
        const hn = hContour.length;
        for (let i = 0; i < hn; i++) {
            const j = (i + 1) % hn;
            const x0 = hContour[i].x, z0 = hContour[i].y;
            const x1 = hContour[j].x, z1 = hContour[j].y;
            const dx = x1 - x0, dz = z1 - z0;
            const len = Math.sqrt(dx * dx + dz * dz) || 1;
            const nx_ = -dz / len, nz_ = dx / len; // inward normal

            const s = vi;
            verts.push(x0, 0, z0, x1, 0, z1, x1, thickness, z1, x0, thickness, z0);
            norms.push(nx_, 0, nz_, nx_, 0, nz_, nx_, 0, nz_, nx_, 0, nz_);
            uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
            idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
            vi += 4;
        }
    }

    const sideIdxCount = idx.length - sideIdxStart;

    // Group 2 (ceiling only): Top face at Y=thickness — visible from above (Show All Floors).
    // Keeps Group 0 (bottom, Y=0) intact for inside-room view.
    let topIdxStart = 0, topIdxCount = 0;
    if (!isFloor) {
        topIdxStart = idx.length;
        const topBase = verts.length / 3; // vertex offset for top face copies

        // Duplicate the face vertices at Y=thickness with upward normals
        for (let i = 0; i < vertexCount; i++) {
            verts.push(xs[i], thickness, zs[i]);
            norms.push(0, 1, 0);
            uvs.push(xs[i] - xMin, zs[i] - zMin);
        }

        // Reuse same triangulation but flip winding for +Y normal (upward)
        for (const face of faces) {
            let a = face[0], b = face[1], c = face[2];
            const v1x = xs[b] - xs[a], v1z = zs[b] - zs[a];
            const v2x = xs[c] - xs[a], v2z = zs[c] - zs[a];
            const realNormY = v1z * v2x - v1x * v2z;
            // Swap to ensure +Y (upward) normal
            if (realNormY < 0) { b = face[2]; c = face[1]; }
            idx.push(topBase + a, topBase + b, topBase + c);
        }
        topIdxCount = idx.length - topIdxStart;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(norms), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    geo.addGroup(faceIdxStart, faceIdxCount, 0);   // primary face (floor-top or ceil-bottom)
    geo.addGroup(sideIdxStart, sideIdxCount, 1);   // side edges
    if (!isFloor && topIdxCount > 0) {
        geo.addGroup(topIdxStart, topIdxCount, 2); // ceiling top face (Group 2)
    }
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
}

/** Ray-casting point-in-polygon test in 2D (XZ plane, Vector2 used as x,z) */
function _pointInPolygon(px: number, pz: number, poly: THREE.Vector2[]): boolean {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x, zi = poly[i].y;
        const xj = poly[j].x, zj = poly[j].y;
        if (((zi > pz) !== (zj > pz)) && (px < (xj - xi) * (pz - zi) / (zj - zi) + xi)) {
            inside = !inside;
        }
    }
    return inside;
}

/** Build a flat face geometry without side edges, for custom shapes */
function _buildFlatGeo(
    perimeter: number[],
    faceY: number,
    normY: number,
    holes?: number[][]
): THREE.BufferGeometry {
    const n = perimeter.length / 2;
    const xs: number[] = new Array(n);
    const zs: number[] = new Array(n);
    for (let i = 0; i < n; i++) {
        xs[i] = sc(perimeter[i * 2]);
        zs[i] = sc(perimeter[i * 2 + 1]);
    }

    let xMin = xs[0], zMin = zs[0];
    for (let i = 1; i < n; i++) {
        if (xs[i] < xMin) xMin = xs[i];
        if (zs[i] < zMin) zMin = zs[i];
    }

    const verts: number[] = [];
    const norms: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];

    // Build contour and push vertices in order
    const contour: THREE.Vector2[] = [];
    for (let i = 0; i < n; i++) {
        verts.push(xs[i], faceY, zs[i]);
        norms.push(0, normY, 0);
        uvs.push(xs[i] - xMin, zs[i] - zMin);
        contour.push(new THREE.Vector2(xs[i], zs[i]));
    }

    // Hole vertices pushed AFTER contour so indices are sequential
    // CRITICAL: Only include holes whose centroid is INSIDE this shape's contour.
    // Holes outside the contour cause triangulateShape to produce degenerate "star" geometry.
    const holeShapes: THREE.Vector2[][] = [];
    if (holes) {
        for (const h of holes) {
            const hn = h.length / 2;
            let hcx = 0, hcz = 0;
            for (let i = 0; i < h.length; i += 2) { hcx += sc(h[i]); hcz += sc(h[i + 1]); }
            hcx /= hn; hcz /= hn;
            if (!_pointInPolygon(hcx, hcz, contour)) continue; // skip holes outside this shape

            const hContour: THREE.Vector2[] = [];
            for (let i = 0; i < h.length; i += 2) {
                const hx = sc(h[i]);
                const hz = sc(h[i + 1]);
                hContour.push(new THREE.Vector2(hx, hz));
                verts.push(hx, faceY, hz);
                norms.push(0, normY, 0);
                uvs.push(hx - xMin, hz - zMin);
            }
            holeShapes.push(hContour);
        }
    }

    const faces = THREE.ShapeUtils.triangulateShape(contour, holeShapes);
    for (const face of faces) {
        let a = face[0], b = face[1], c = face[2];
        // Winding check using verts[] directly — works for both contour and hole indices
        const ax = verts[a * 3], az = verts[a * 3 + 2];
        const bx = verts[b * 3], bz = verts[b * 3 + 2];
        const cx = verts[c * 3], cz = verts[c * 3 + 2];
        const realNormY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        const needsSwap = normY > 0 ? (realNormY < 0) : (realNormY > 0);
        if (needsSwap) { const tmp = b; b = c; c = tmp; }
        idx.push(a, b, c);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(norms), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    geo.addGroup(0, idx.length, 0);
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
}

// ── Async texture application ─────────────────────────────────────────────────

async function _applyTexture(
    mesh: THREE.Mesh | null,
    cfg: MatCfg,
    isCeil: boolean,
    isCustomShape = false,
    paving?: WirePavingConfig,
): Promise<void> {
    if (!mesh) return;
    const url = cfg?.mapUrl ?? null;

    // ── Paving pattern on floors ──────────────────────────────────────────
    // If a paving pattern is configured (not 'none'), use the pattern-aware
    // procedural texture instead of the default or material texture.
    // repeatX / repeatY define the physical tile size — the pattern is drawn
    // at that size inside the 1 m canvas, so texture repeat stays 1,1.
    if (!isCeil && !isCustomShape && paving && paving.pattern && paving.pattern !== 'none') {
        const mats = mesh.material as THREE.MeshStandardMaterial[];
        if (!Array.isArray(mats)) return;

        const tileWmm = cfg?.repeatX || 1000;  // tile width in mm (default 1m, matching 2D)
        const tileHmm = cfg?.repeatY || 1000;  // tile height in mm (default 1m, matching 2D)

        const gapMm = paving.gapMm ?? 5;
        const gapColor = paving.gapColor ?? '#9b8f7e';
        const pavingTex = await workerTextureCache.createPavingTexture(paving.pattern, gapMm, gapColor, tileWmm, tileHmm, url);
        // repeat is set inside createPavingTexture based on tile size
        mats[0].map = pavingTex;
        mats[0].color.set(0xffffff);
        mats[0].needsUpdate = true;
        return;
    }

    // Floors with no mapUrl get the default stone-paving pattern (except custom shapes which can just be a color)
    if (!url && !isCeil && !isCustomShape) {
        const mats = mesh.material as THREE.MeshStandardMaterial[];
        if (!Array.isArray(mats)) return;

        // Convert mm scale to tiling frequency (repetitions per metre)
        const rx = 1000 / (cfg?.repeatX || 1000);
        const ry = 1000 / (cfg?.repeatY || 1000);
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

    await applyTexture(mesh, cfg, 0);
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
        const layerAlt = sc(data.layerAltitude ?? 0);

        // ── Floor ─────────────────────────────────────────────────────────
        let floorMesh: THREE.Mesh | null = null;
        if (data.floorVisible !== false) {
            const geo = _buildSlabGeo(data.perimeter, floorThk, true, data.floorHoles);
            const mat = _colorMat(floorCfg, false, data.showAllFloors);
            const mats: THREE.Material[] = [mat, mat]; // same material for face and hole shaft walls
            floorMesh = new THREE.Mesh(geo, mats);
            floorMesh.position.y = layerAlt;
            floorMesh.receiveShadow = true;
            floorMesh.castShadow = false;
            floorMesh.name = `area-floor-${data.id}`;
            floorMesh.userData = { areaId: data.id, isFloor: true };
            floorMesh.frustumCulled = false;
            this.scene.add(floorMesh);
            // Note: No addGlobalEdges on slab — EdgesGeometry on composite slab+hole geometry
            // generates unwanted outline boxes around each hole's vertical side walls.
            // Async — swap colour placeholder for actual texture
            _applyTexture(floorMesh, floorCfg, false, false, data.floorPaving).catch(() => {/* logged inside */ });
        }

        // ── Ceiling ───────────────────────────────────────────────────────
        let ceilMesh: THREE.Mesh | null = null;
        if (data.ceilVisible !== false) {
            const geo = _buildSlabGeo(data.perimeter, ceilThk, false, data.ceilHoles);
            const mat = _colorMat(ceilCfg, true, data.showAllFloors);
            // mats[0] = bottom face, mats[1] = side edges, mats[2] = top face (Group 2)
            const mats: THREE.Material[] = [mat, mat, mat];
            ceilMesh = new THREE.Mesh(geo, mats);
            ceilMesh.position.y = ceilY + layerAlt;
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
            // Note: No addGlobalEdges on slab — EdgesGeometry on composite slab+hole geometry
            // generates unwanted outline boxes around each hole's vertical side walls.
            _applyTexture(ceilMesh, ceilCfg, true).catch(() => {/* logged inside */ });
        }

        // ── Custom Floor Shapes ───────────────────────────────────────────
        const customFloorMeshes: THREE.Mesh[] = [];
        if (data.floorVisible !== false && data.customFloorShapes && data.customFloorShapes.length > 0) {
            let fIdx = 0;
            for (const shape of data.customFloorShapes) {
                const off = 0.002 + (fIdx * 0.001);
                const geo = _buildFlatGeo(shape.perimeter, floorThk + off, 1, data.floorHoles);
                const mat = _colorMat(shape.material ?? {}, false, data.showAllFloors);
                mat.polygonOffset = true;
                mat.polygonOffsetFactor = -1;
                mat.polygonOffsetUnits = -1;
                const mesh = new THREE.Mesh(geo, [mat]);
                mesh.position.y = layerAlt;
                mesh.receiveShadow = true;
                mesh.name = `area-floor-shape-${data.id}-${shape.id}`;
                mesh.userData = { areaId: data.id, shapeId: shape.id, isFloor: true, isCustomShape: true, noEdges: true };
                mesh.frustumCulled = false;
                this.scene.add(mesh);
                customFloorMeshes.push(mesh);
                _applyTexture(mesh, shape.material ?? {}, false, true).catch(() => { });
                fIdx++;
            }
        }

        // ── Custom Ceiling Shapes ─────────────────────────────────────────
        const customCeilMeshes: THREE.Mesh[] = [];
        if (data.ceilVisible !== false && data.customCeilShapes && data.customCeilShapes.length > 0) {
            let cIdx = 0;
            for (const shape of data.customCeilShapes) {
                const off = -0.002 - (cIdx * 0.001);
                const geo = _buildFlatGeo(shape.perimeter, off, -1, data.ceilHoles);
                const mat = _colorMat(shape.material ?? {}, true, data.showAllFloors);
                mat.polygonOffset = true;
                mat.polygonOffsetFactor = -1;
                mat.polygonOffsetUnits = -1;
                mat.shadowSide = THREE.DoubleSide;
                const mesh = new THREE.Mesh(geo, [mat]);
                mesh.position.y = ceilY + layerAlt;
                mesh.receiveShadow = true;
                mesh.castShadow = true;
                mesh.name = `area-ceil-shape-${data.id}-${shape.id}`;
                mesh.userData = { areaId: data.id, shapeId: shape.id, isFloor: false, isCustomShape: true, noEdges: true };
                mesh.frustumCulled = false;
                this.scene.add(mesh);
                customCeilMeshes.push(mesh);
                _applyTexture(mesh, shape.material ?? {}, true, true).catch(() => { });
                cIdx++;
            }
        }

        this.areas.set(data.id, {
            floor: floorMesh,
            ceil: ceilMesh,
            customFloorMeshes,
            customCeilMeshes,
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
            ch.ceilVisible !== undefined ||
            ch.customFloorShapes !== undefined ||
            ch.customCeilShapes !== undefined ||
            ch.floorHoles !== undefined ||
            ch.ceilHoles !== undefined ||
            ch.floorPaving !== undefined;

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
            (mats as THREE.Material[])[2] = newMat; // keep Group 2 (top face) in sync
            _applyTexture(entry.ceil, merged.ceilMaterial ?? {}, true).catch(() => { });
        }

        const layerAlt = sc(merged.layerAltitude ?? 0);
        if (entry.floor) entry.floor.position.y = layerAlt;
        if (entry.ceil) entry.ceil.position.y = entry.ceilBottomY + layerAlt;

        // Visibility toggle
        if (ch.visible !== undefined) {
            if (entry.floor) entry.floor.visible = visible && (merged.floorVisible !== false);
            if (entry.ceil) entry.ceil.visible = visible && (merged.ceilVisible !== false);
            for (const m of entry.customFloorMeshes) m.visible = visible && (merged.floorVisible !== false);
            for (const m of entry.customCeilMeshes) m.visible = visible && (merged.ceilVisible !== false);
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
            // Dispose both primary face mat (mats[0]) and hole shaft mat (mats[1]) — both are per-area instances now
            mats.forEach(m => m?.dispose());
        }
        for (const m of entry.customFloorMeshes) {
            this.scene.remove(m);
            m.geometry.dispose();
            const mats = m.material as THREE.Material[];
            if (mats[0]) mats[0].dispose();
        }
        if (entry.ceil) {
            this.scene.remove(entry.ceil);
            entry.ceil.geometry.dispose();
            const mats = entry.ceil.material as THREE.Material[];
            mats.forEach(m => m?.dispose());
        }
        for (const m of entry.customCeilMeshes) {
            this.scene.remove(m);
            m.geometry.dispose();
            const mats = m.material as THREE.Material[];
            if (mats[0]) mats[0].dispose();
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
            const { floor, ceil, customFloorMeshes, customCeilMeshes, data, ceilBottomY, ceilThickness } = entry;
            const baseVisible = data.visible !== false;
            const layerAlt = sc(data.layerAltitude ?? 0);
            const showAll = data.showAllFloors === true;

            if (floor) {
                // Floor faces up — hide when camera is below ground level, UNLESS showAllFloors is true
                const fv = baseVisible && data.floorVisible !== false && (showAll || camY > layerAlt - 0.3);
                floor.visible = fv;
                for (const m of customFloorMeshes) m.visible = fv;
            }

            if (ceil) {
                // Ceiling faces down — hide when camera is above the ceiling-top plane, UNLESS showAllFloors is true
                const ceilTopY = ceilBottomY + ceilThickness + layerAlt;
                const cv = baseVisible && data.ceilVisible !== false && (showAll || camY < ceilTopY + 0.1);
                ceil.visible = cv;
                for (const m of customCeilMeshes) m.visible = cv;
            }
        });
    }

    getMeshes(): THREE.Mesh[] {
        const meshes: THREE.Mesh[] = [];
        this.areas.forEach((entry) => {
            if (entry.floor && entry.floor.visible) meshes.push(entry.floor);
            for (const m of entry.customFloorMeshes) if (m.visible) meshes.push(m);
            if (entry.ceil && entry.ceil.visible) meshes.push(entry.ceil);
            for (const m of entry.customCeilMeshes) if (m.visible) meshes.push(m);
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
