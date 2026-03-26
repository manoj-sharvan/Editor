/**
 * OutlineManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * GPU-efficient hover + selection outline system.
 *
 * DESIGN PRINCIPLES (zero-overhead):
 * • Only TWO LineSegments objects ever exist in the scene (hover + selected).
 *   They are never destroyed — just repositioned and shown/hidden.
 * • All math uses pre-allocated THREE objects (no GC).
 * • For walls: only the HOVERED FACE edges are shown (not the whole box).
 *   Face is determined by intersection normal.
 * • For assets/doors/areas: full bounding-box edges shown.
 * • depthTest = false + slight renderOrder ensures lines draw on top.
 * • Mousemove is throttled to 50ms intervals via performance.now() — no RAF.
 */

import * as THREE from 'three';

// ── Colors ───────────────────────────────────────────────────────────────────
const COLOR_HOVER = 0x66ffcc;  // light mint green
const COLOR_SELECTED = 0x00e676;  // vivid green

// ── Constants ────────────────────────────────────────────────────────────────
const LINE_WIDTH = 1; // WebGL doesn't support linewidth > 1 on most GPUs

// ── Unit box edge indices for LineSegments (12 edges × 2 vertices each) ─────
// BoxGeometry corners at ±0.5 on each axis (matched to scale later)
//   7──────6
//  /|     /|     Y
// 4──────5 |     |  Z
// | 3────|─2     | /
// |/     |/      |/
// 0──────1        ────X
const BOX_INDICES = new Uint16Array([
    0, 1, 1, 2, 2, 3, 3, 0, // bottom
    4, 5, 5, 6, 6, 7, 7, 4, // top
    0, 4, 1, 5, 2, 6, 3, 7, // verticals
]);

const BOX_VERTS = new Float32Array([
    -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, 0.5, // bottom
    -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5, // top
]);

// Face quad for a single rectangular face (4 edges)
//   3────2
//   |    |
//   0────1
const FACE_VERTS = new Float32Array(4 * 3); // 4 corners × xyz
const FACE_INDICES = new Uint16Array([0, 1, 1, 2, 2, 3, 3, 0]);

// ── Pre-allocated math helpers ────────────────────────────────────────────────
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _ctr = new THREE.Vector3();

// ── Helper: create a LineSegments mesh ───────────────────────────────────────
function makeLineSegments(
    verts: Float32Array,
    indices: Uint16Array,
    color: number,
): THREE.LineSegments {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts.slice(), 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));

    const mat = new THREE.LineBasicMaterial({
        color,
        linewidth: LINE_WIDTH,
        depthTest: false,       // always draw on top
        transparent: true,
        opacity: 0.92,
        toneMapped: false,
    });

    const ls = new THREE.LineSegments(geo, mat);
    ls.renderOrder = 999;
    ls.raycast = () => { /* noop — outlines never participate in raycasting */ };
    ls.visible = false;
    ls.name = 'outline';
    return ls;
}

// ── OutlineManager ────────────────────────────────────────────────────────────

export class OutlineManager {
    private scene: THREE.Scene | null = null;
    private _hover: THREE.LineSegments;
    private _sel: THREE.LineSegments;

    // Separate geometry buffers (hover vs selected)
    private _hoverBoxGeo: THREE.BufferGeometry;
    private _selBoxGeo: THREE.BufferGeometry;
    private _hoverFaceGeo: THREE.BufferGeometry;
    private _selFaceGeo: THREE.BufferGeometry;

    private _currentHoverId: string | null = null;
    private _currentSelId: string | null = null;

    constructor() {
        // Box outlines (assets / areas)
        this._hoverBoxGeo = new THREE.BufferGeometry();
        this._hoverBoxGeo.setAttribute('position', new THREE.BufferAttribute(BOX_VERTS.slice(), 3));
        this._hoverBoxGeo.setIndex(new THREE.BufferAttribute(BOX_INDICES, 1));

        this._selBoxGeo = new THREE.BufferGeometry();
        this._selBoxGeo.setAttribute('position', new THREE.BufferAttribute(BOX_VERTS.slice(), 3));
        this._selBoxGeo.setIndex(new THREE.BufferAttribute(BOX_INDICES, 1));

        // Face outlines (walls)
        this._hoverFaceGeo = new THREE.BufferGeometry();
        this._hoverFaceGeo.setAttribute('position', new THREE.BufferAttribute(FACE_VERTS.slice(), 3));
        this._hoverFaceGeo.setIndex(new THREE.BufferAttribute(FACE_INDICES, 1));

        this._selFaceGeo = new THREE.BufferGeometry();
        this._selFaceGeo.setAttribute('position', new THREE.BufferAttribute(FACE_VERTS.slice(), 3));
        this._selFaceGeo.setIndex(new THREE.BufferAttribute(FACE_INDICES, 1));

        this._hover = makeLineSegments(BOX_VERTS, BOX_INDICES, COLOR_HOVER);
        this._sel = makeLineSegments(BOX_VERTS, BOX_INDICES, COLOR_SELECTED);
    }

    /** Call once after scene is ready. */
    init(scene: THREE.Scene): void {
        if (this.scene === scene) return;
        this.scene = scene;
        scene.add(this._hover);
        scene.add(this._sel);
    }

    // ── Hover API ─────────────────────────────────────────────────────────────

    /** Show hover outline on a generic object (asset / area / door). */
    setHoverObject(obj: THREE.Object3D | null, id: string | null): void {
        this._currentHoverId = id;
        if (!obj || !id) { this._hover.visible = false; return; }
        // Skip if this id is already selected (don't double-outline)
        if (id === this._currentSelId) { this._hover.visible = false; return; }

        this._applyBoxOutline(this._hover, this._hoverBoxGeo, obj, COLOR_HOVER);
    }

    /** Show hover outline for a wall FACE (from intersection data). */
    setHoverWallFace(
        obj: THREE.Object3D | null,
        wallId: string | null,
        normal: THREE.Vector3 | null,
        _point: THREE.Vector3 | null,
    ): void {
        this._currentHoverId = wallId;
        if (!obj || !wallId || !normal || !_point) { this._hover.visible = false; return; }
        if (wallId === this._currentSelId) { this._hover.visible = false; return; }

        this._applyWallFaceOutline(this._hover, obj, normal, COLOR_HOVER);
    }

    clearHover(): void {
        this._currentHoverId = null;
        this._hover.visible = false;
    }

    // ── Selection API ──────────────────────────────────────────────────────────

    /** Show selection box on a generic object. */
    setSelectedObject(obj: THREE.Object3D | null, id: string | null): void {
        this._currentSelId = id;
        if (!obj || !id) { this._sel.visible = false; return; }
        this._applyBoxOutline(this._sel, this._selBoxGeo, obj, COLOR_SELECTED);
        // If hover was on the same id, hide it (selection takes priority)
        if (this._currentHoverId === id) this._hover.visible = false;
    }

    /** Show selection box around a wall (entire wall outline) — Ctrl+Click. */
    setSelectedWallObject(obj: THREE.Object3D | null, id: string | null): void {
        this._currentSelId = id;
        if (!obj || !id) { this._sel.visible = false; return; }
        this._applyBoxOutline(this._sel, this._selBoxGeo, obj, COLOR_SELECTED);
        if (this._currentHoverId === id) this._hover.visible = false;
    }

    /** Show face-only outline for a wall (single click) — same as hover but persistent. */
    setSelectedWallFace(
        obj: THREE.Object3D | null,
        id: string | null,
        normal: THREE.Vector3 | null,
    ): void {
        this._currentSelId = id;
        if (!obj || !id || !normal) { this._sel.visible = false; return; }
        // Reuse the private face outline helper but write into _sel + _selFaceGeo
        this._applyWallFaceOutlineToTarget(this._sel, this._selFaceGeo, obj, normal, COLOR_SELECTED);
        if (this._currentHoverId === id) this._hover.visible = false;
    }

    clearSelected(): void {
        this._currentSelId = null;
        this._sel.visible = false;
    }

    dispose(): void {
        this._hoverBoxGeo.dispose();
        this._selBoxGeo.dispose();
        this._hoverFaceGeo.dispose();
        this._selFaceGeo.dispose();
        (this._hover.material as THREE.Material).dispose();
        (this._sel.material as THREE.Material).dispose();
        this.scene?.remove(this._hover);
        this.scene?.remove(this._sel);
        this.scene = null;
    }

    // ── Private ───────────────────────────────────────────────────────────────

    /** Fit a box LineSegments around obj's bounding box (world space). */
    private _applyBoxOutline(
        ls: THREE.LineSegments,
        geo: THREE.BufferGeometry,
        obj: THREE.Object3D,
        color: number,
    ): void {
        // Compute world bbox
        _box.setFromObject(obj, true);
        if (_box.isEmpty()) { ls.visible = false; return; }

        _box.getSize(_size);
        _box.getCenter(_ctr);

        // Update the unit-box vertex positions to match the bbox
        const pos = geo.attributes.position as THREE.BufferAttribute;
        const vd = pos.array as Float32Array;
        for (let i = 0; i < 8; i++) {
            vd[i * 3] = _ctr.x + BOX_VERTS[i * 3] * _size.x;
            vd[i * 3 + 1] = _ctr.y + BOX_VERTS[i * 3 + 1] * _size.y;
            vd[i * 3 + 2] = _ctr.z + BOX_VERTS[i * 3 + 2] * _size.z;
        }
        pos.needsUpdate = true;
        geo.computeBoundingSphere();

        // Swap geometry if needed
        ls.geometry = geo;
        (ls.material as THREE.LineBasicMaterial).color.setHex(color);
        ls.position.set(0, 0, 0);
        ls.rotation.set(0, 0, 0);
        ls.scale.set(1, 1, 1);
        ls.visible = true;
    }

    /**
     * Apply a face-quad outline for HOVER — writes into _hoverFaceGeo.
     */
    private _applyWallFaceOutline(
        ls: THREE.LineSegments,
        obj: THREE.Object3D,
        normal: THREE.Vector3,
        color: number,
    ): void {
        this._applyWallFaceOutlineToTarget(ls, this._hoverFaceGeo, obj, normal, color);
    }

    /**
     * Core face outline logic — writes into a caller-supplied BufferGeometry.
     * Shared by hover (_hoverFaceGeo) and face-selection (_selFaceGeo).
     */
    private _applyWallFaceOutlineToTarget(
        ls: THREE.LineSegments,
        geo: THREE.BufferGeometry,
        obj: THREE.Object3D,
        normal: THREE.Vector3,
        color: number,
    ): void {
        _box.setFromObject(obj, true);
        if (_box.isEmpty()) { ls.visible = false; return; }

        _box.getSize(_size);

        const OFFSET = 0.005; // slight positive offset to avoid z-fighting

        const ax = Math.abs(normal.x);
        const ay = Math.abs(normal.y);
        const az = Math.abs(normal.z);

        const fv = FACE_VERTS.slice() as Float32Array;

        if (ay >= ax && ay >= az) {
            // TOP/BOTTOM face
            const y = normal.y > 0 ? _box.max.y + OFFSET : _box.min.y - OFFSET;
            fv[0] = _box.min.x; fv[1] = y; fv[2] = _box.min.z;
            fv[3] = _box.max.x; fv[4] = y; fv[5] = _box.min.z;
            fv[6] = _box.max.x; fv[7] = y; fv[8] = _box.max.z;
            fv[9] = _box.min.x; fv[10] = y; fv[11] = _box.max.z;
        } else if (ax >= az) {
            // SIDE face (X axis — short end caps)
            const x = normal.x > 0 ? _box.max.x + OFFSET : _box.min.x - OFFSET;
            fv[0] = x; fv[1] = _box.min.y; fv[2] = _box.min.z;
            fv[3] = x; fv[4] = _box.max.y; fv[5] = _box.min.z;
            fv[6] = x; fv[7] = _box.max.y; fv[8] = _box.max.z;
            fv[9] = x; fv[10] = _box.min.y; fv[11] = _box.max.z;
        } else {
            // FRONT/BACK face (Z axis — long face) — most common
            const z = normal.z > 0 ? _box.max.z + OFFSET : _box.min.z - OFFSET;
            fv[0] = _box.min.x; fv[1] = _box.min.y; fv[2] = z;
            fv[3] = _box.max.x; fv[4] = _box.min.y; fv[5] = z;
            fv[6] = _box.max.x; fv[7] = _box.max.y; fv[8] = z;
            fv[9] = _box.min.x; fv[10] = _box.max.y; fv[11] = z;
        }

        const pos = geo.attributes.position as THREE.BufferAttribute;
        (pos.array as Float32Array).set(fv);
        pos.needsUpdate = true;
        geo.computeBoundingSphere();

        ls.geometry = geo;
        (ls.material as THREE.LineBasicMaterial).color.setHex(color);
        ls.position.set(0, 0, 0);
        ls.rotation.set(0, 0, 0);
        ls.scale.set(1, 1, 1);
        ls.visible = true;
    }
}

export const outlineManager = new OutlineManager();
