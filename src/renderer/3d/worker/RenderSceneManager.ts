/**
 * RenderSceneManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Worker-side scene authority. Lives entirely inside the render worker.
 * Owns all Three.js objects (walls, items, areas).
 *
 * RULES:
 *  ✅ No React, no hooks, no R3F
 *  ✅ Geometry building inline (ports geometry.worker.ts logic — no sub-worker needed)
 *  ✅ Material cache — reuse by config hash
 *  ✅ Geometry cache — reuse by wall-param hash
 *  ✅ Full dispose on remove (no GPU leaks)
 */

import * as THREE from 'three';
import { workerAssetCache } from './WorkerAssetCache';
import type {
    WireWall, WireItem, WireArea, WireEntityUpdate, WireHole,
} from './protocol';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

// ── LOD thresholds (metres from camera) ──────────────────────────────────────
// NEAR  (0 – LOD_PROXY_DIST):  full GLB + shadows
// MID   (LOD_PROXY_DIST – LOD_HIDE_DIST): lightweight box proxy (0 draw calls for complex geo)
// FAR   (> LOD_HIDE_DIST): invisible (completely culled)
const LOD_PROXY_DIST = 12;  // metres
const LOD_HIDE_DIST = 45;  // metres

import { getAreaMaterial, getLineMaterial } from '../../../core/engine/materialManager';

// ── Geometry builder (ported directly from geometry.worker.ts — no deps) ──────

const SCALE = 1 / 1000;
const EPS = 0.001;

function sc(v: number) { return v * SCALE; }

function normalInline(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
): [number, number, number] {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return [nx / len, ny / len, nz / len];
}

interface GeoBuffers {
    position: Float32Array;
    normal: Float32Array;
    uv: Float32Array;
    index: Uint32Array;
    groups: number[];
}

function emptyBuffers(): GeoBuffers {
    return { position: new Float32Array(0), normal: new Float32Array(0), uv: new Float32Array(0), index: new Uint32Array(0), groups: [] };
}

function buildWallGeometry(points: number[], height: number, holes: WireHole[]): GeoBuffers {
    if (points.length < 8) return emptyBuffers();
    const H = sc(height);
    const p0x = sc(points[0]), p0z = sc(points[1]);
    const p1x = sc(points[2]), p1z = sc(points[3]);
    const p2x = sc(points[4]), p2z = sc(points[5]);
    const p3x = sc(points[6]), p3z = sc(points[7]);

    const verts: number[] = [], norms: number[] = [], uvs: number[] = [];
    const idx0: number[] = [], idx1: number[] = [], idx2: number[] = [];
    let vi = 0;

    const addQuad = (
        v0x: number, v0y: number, v0z: number, v1x: number, v1y: number, v1z: number,
        v2x: number, v2y: number, v2z: number, v3x: number, v3y: number, v3z: number,
        group: 0 | 1 | 2,
        u0: number, _v0: number, u1: number, _v1: number, u2: number, _v2: number, u3: number, _v3: number,
    ) => {
        const s = vi;
        verts.push(v0x, v0y, v0z, v1x, v1y, v1z, v2x, v2y, v2z, v3x, v3y, v3z);
        const [nx, ny, nz] = normalInline(v0x, v0y, v0z, v1x, v1y, v1z, v3x, v3y, v3z);
        norms.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
        uvs.push(u0, _v0, u1, _v1, u2, _v2, u3, _v3);
        (group === 0 ? idx0 : group === 1 ? idx1 : idx2).push(s, s + 1, s + 2, s, s + 2, s + 3);
        vi += 4;
    };

    const cx0 = (p0x + p3x) / 2, cz0 = (p0z + p3z) / 2;
    const cx1 = (p1x + p2x) / 2, cz1 = (p1z + p2z) / 2;
    const cdx = cx1 - cx0, cdz = cz1 - cz0;
    const cLen = Math.sqrt(cdx * cdx + cdz * cdz);
    if (cLen < EPS) return emptyBuffers();
    const ux = cdx / cLen, uz = cdz / cLen;

    const raw: number[] = [0, cLen];
    for (const h of holes) {
        const center = sc(h.offset), hw = sc(h.width) / 2;
        const s = Math.max(0, center - hw), e = Math.min(cLen, center + hw);
        if (e - s > EPS) raw.push(s, e);
    }
    raw.sort((a, b) => a - b);
    const splits: number[] = [raw[0]];
    for (let i = 1; i < raw.length; i++) {
        if (raw[i] - splits[splits.length - 1] > EPS) splits.push(raw[i]);
    }

    const getProfile = (u: number) => {
        if (u <= EPS) return { ox: p0x, oz: p0z, ix: p3x, iz: p3z };
        if (u >= cLen - EPS) return { ox: p1x, oz: p1z, ix: p2x, iz: p2z };
        const mx = cx0 + ux * u, mz = cz0 + uz * u;
        const odx = p1x - p0x, odz = p1z - p0z;
        const dotO = odx * ux + odz * uz;
        let ox = mx, oz = mz;
        if (Math.abs(dotO) > 1e-6) { const t = ((mx - p0x) * ux + (mz - p0z) * uz) / dotO; ox = p0x + t * odx; oz = p0z + t * odz; }
        const idx2v = p2x - p3x, idz = p2z - p3z;
        const dotI = idx2v * ux + idz * uz;
        let ix = mx, iz = mz;
        if (Math.abs(dotI) > 1e-6) { const t = ((mx - p3x) * ux + (mz - p3z) * uz) / dotI; ix = p3x + t * idx2v; iz = p3z + t * idz; }
        return { ox, oz, ix, iz };
    };

    const buildBlock = (
        r1: number, r2: number, yMin: number, yMax: number,
        faces: { outer: boolean; inner: boolean; top: boolean },
        c: { o0x: number; o0z: number; o1x: number; o1z: number; i0x: number; i0z: number; i1x: number; i1z: number },
    ) => {
        const uv1 = yMin / H, uv2 = yMax / H;
        if (faces.outer) addQuad(c.o0x, yMin, c.o0z, c.o1x, yMin, c.o1z, c.o1x, yMax, c.o1z, c.o0x, yMax, c.o0z, 0, r1, uv1, r2, uv1, r2, uv2, r1, uv2);
        if (faces.inner) addQuad(c.i1x, yMin, c.i1z, c.i0x, yMin, c.i0z, c.i0x, yMax, c.i0z, c.i1x, yMax, c.i1z, 1, r2, uv1, r1, uv1, r1, uv2, r2, uv2);
        if (faces.top) addQuad(c.o0x, yMax, c.o0z, c.o1x, yMax, c.o1z, c.i1x, yMax, c.i1z, c.i0x, yMax, c.i0z, 2, r1, 0, r2, 0, r2, 1, r1, 1);
    };

    const segCount = splits.length - 1;
    for (let i = 0; i < segCount; i++) {
        const u1 = splits[i], u2 = splits[i + 1];
        if (u2 - u1 < EPS) continue;
        const r1 = u1 / cLen, r2 = u2 / cLen;
        const uMid = (u1 + u2) / 2;
        const pr1 = getProfile(u1), pr2 = getProfile(u2);
        const c = { o0x: pr1.ox, o0z: pr1.oz, o1x: pr2.ox, o1z: pr2.oz, i0x: pr1.ix, i0z: pr1.iz, i1x: pr2.ix, i1z: pr2.iz };

        const hole = holes.find(h => { const center = sc(h.offset); const hw = sc(h.width) / 2; return uMid >= center - hw && uMid <= center + hw; });
        if (hole) {
            const sill = sc(hole.altitude), hTop = sill + sc(hole.height);
            if (sill > EPS) buildBlock(r1, r2, 0, sill, { outer: true, inner: true, top: true }, c);
            if (hTop < H - EPS) buildBlock(r1, r2, hTop, H, { outer: true, inner: true, top: true }, c);
            addQuad(c.o0x, sill, c.o0z, c.i0x, sill, c.i0z, c.i0x, hTop, c.i0z, c.o0x, hTop, c.o0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            addQuad(c.i1x, sill, c.i1z, c.o1x, sill, c.o1z, c.o1x, hTop, c.o1z, c.i1x, hTop, c.i1z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            addQuad(c.o0x, hTop, c.o0z, c.o1x, hTop, c.o1z, c.i1x, hTop, c.i1z, c.i0x, hTop, c.i0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            if (sill > EPS) addQuad(c.i0x, sill, c.i0z, c.i1x, sill, c.i1z, c.o1x, sill, c.o1z, c.o0x, sill, c.o0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
        } else {
            buildBlock(r1, r2, 0, H, { outer: true, inner: true, top: true }, c);
        }
        if (i === 0) addQuad(c.i0x, 0, c.i0z, c.o0x, 0, c.o0z, c.o0x, H, c.o0z, c.i0x, H, c.i0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
        if (i === segCount - 1) addQuad(c.o1x, 0, c.o1z, c.i1x, 0, c.i1z, c.i1x, H, c.i1z, c.o1x, H, c.o1z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
    }

    const allIdx = [...idx0, ...idx1, ...idx2];
    return {
        position: new Float32Array(verts),
        normal: new Float32Array(norms),
        uv: new Float32Array(uvs),
        index: new Uint32Array(allIdx),
        groups: [
            0, idx0.length, 0,
            idx0.length, idx1.length, 1,
            idx0.length + idx1.length, idx2.length, 2,
        ],
    };
}

function applyBuffers(geo: THREE.BufferGeometry, buf: GeoBuffers): void {
    geo.dispose();
    geo.setAttribute('position', new THREE.BufferAttribute(buf.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(buf.normal, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(buf.uv, 2));
    geo.setIndex(new THREE.BufferAttribute(buf.index, 1));
    geo.clearGroups();
    for (let i = 0; i < buf.groups.length; i += 3) {
        geo.addGroup(buf.groups[i], buf.groups[i + 1], buf.groups[i + 2]);
    }
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
}

// ── Material factory ──────────────────────────────────────────────────────────

function makeMaterial(transparent: boolean, opacity: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color: 0xdde0e3,
        roughness: 0.85,
        metalness: 0.0,
        transparent,
        opacity,
        side: THREE.DoubleSide,
    });
}

// ── RenderSceneManager ────────────────────────────────────────────────────────

export class RenderSceneManager {
    readonly scene = new THREE.Scene();

    private walls = new Map<string, THREE.Mesh>();
    /** Per-wall list of spawned hole GLBs (doors / windows). */
    private wallHoleModels = new Map<string, THREE.Object3D[]>();
    private items = new Map<string, THREE.LOD>();
    private areas = new Map<string, { floor: THREE.Mesh | null; ceil: THREE.Mesh | null }>();

    // Shared materials (3: outer, inner, top/end)
    private wallMatsTransparent = [makeMaterial(true, 0.3), makeMaterial(true, 0.3), makeMaterial(true, 0.3)];
    private wallTransparency = false;

    // ── Highlight state ───────────────────────────────────────────────────────
    /** Per-face outline: key = `${wallId}:${faceGroup}` */
    private _outlines = new Map<string, LineSegments2>();
    /** Shared outline resolution (updated on resize) */
    private _outlineRes = new THREE.Vector2(1280, 720);
    private _hoverKey: string | null = null;
    private _selectKey: string | null = null;
    private _hoverHoleId: string | null = null;
    private _selectHoleId: string | null = null;

    private sunLight: THREE.DirectionalLight | null = null;

    // No constructor needed — workerAssetCache is a module-level singleton.

    setSunLight(light: THREE.DirectionalLight): void {
        this.sunLight = light;
    }

    // ── LOD update — call once per frame ─────────────────────────────────────
    /** Must be called every frame from the render loop so THREE.LOD switches levels. */
    updateLOD(camera: THREE.Camera): void {
        this.items.forEach(lod => lod.update(camera));
    }

    // ── Wall ─────────────────────────────────────────────────────────────────

    addWall(data: WireWall): void {
        if (!data.visible) return;
        const geo = new THREE.BufferGeometry();
        applyBuffers(geo, buildWallGeometry(data.footprint, data.height, data.holes));

        const innerMat = getLineMaterial(data.innerMaterial ?? { code: '', color: '#dde0e3', roughness: 0.85, metalness: 0.0 });
        const outerMat = getLineMaterial(data.outerMaterial ?? { code: '', color: '#dde0e3', roughness: 0.85, metalness: 0.0 });
        const capMat = getLineMaterial({ code: '', color: '#eef0f2', roughness: 0.85, metalness: 0.0 });

        const mats = this.wallTransparency ? this.wallMatsTransparent : [outerMat, innerMat, capMat];
        const mesh = new THREE.Mesh(geo, mats);
        mesh.name = `wall-${data.id}`;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        // Store full data so updateWall can reconstruct partial changes.
        mesh.userData = { ...data };

        this.scene.add(mesh);
        this.walls.set(data.id, mesh);
        if (this.sunLight) this.sunLight.shadow.needsUpdate = true;

        // Load door / window GLBs for each hole that has an asset URL.
        this._loadHoleModels(data.id, data.footprint, data.holes ?? []);
    }

    updateWall(update: WireEntityUpdate): void {
        const mesh = this.walls.get(update.id);
        if (!mesh) return;

        const ch = update.changes as Partial<WireWall>;
        const prev = mesh.userData as WireWall;

        if (ch.footprint !== undefined || ch.height !== undefined || ch.holes !== undefined) {
            const footprint = ch.footprint ?? prev.footprint;
            const height = ch.height ?? prev.height;
            const holes = ch.holes ?? prev.holes;
            applyBuffers(mesh.geometry as THREE.BufferGeometry, buildWallGeometry(footprint, height, holes));
            if (this.sunLight) this.sunLight.shadow.needsUpdate = true;
        }

        if (ch.visible !== undefined) mesh.visible = ch.visible;

        if (ch.innerMaterial !== undefined || ch.outerMaterial !== undefined) {
            const innerMat = getLineMaterial(ch.innerMaterial ?? prev.innerMaterial ?? { code: '', color: '#dde0e3', roughness: 0.85, metalness: 0.0 });
            const outerMat = getLineMaterial(ch.outerMaterial ?? prev.outerMaterial ?? { code: '', color: '#dde0e3', roughness: 0.85, metalness: 0.0 });
            const capMat = getLineMaterial({ code: '', color: '#eef0f2', roughness: 0.85, metalness: 0.0 });
            mesh.material = this.wallTransparency ? this.wallMatsTransparent : [outerMat, innerMat, capMat];
        }

        Object.assign(mesh.userData, ch);

        // Refresh hole GLBs whenever holes or footprint change.
        if (ch.holes !== undefined || ch.footprint !== undefined) {
            this._removeHoleModels(update.id);
            const footprint = (ch.footprint ?? prev.footprint) ?? [];
            const holes = (ch.holes ?? prev.holes) ?? [];
            this._loadHoleModels(update.id, footprint, holes);
        }
    }

    removeWall(id: string): void {
        this._removeHoleModels(id);
        const mesh = this.walls.get(id);
        if (!mesh) return;
        this.scene.remove(mesh);
        (mesh.geometry as THREE.BufferGeometry).dispose();
        this.walls.delete(id);
    }

    setWallTransparency(transparent: boolean): void {
        this.wallTransparency = transparent;
        this.walls.forEach((mesh) => {
            if (transparent) {
                mesh.material = this.wallMatsTransparent;
            } else {
                const data = mesh.userData as WireWall;
                const innerMat = getLineMaterial(data.innerMaterial ?? { code: '', color: '#dde0e3', roughness: 0.85, metalness: 0.0 });
                const outerMat = getLineMaterial(data.outerMaterial ?? { code: '', color: '#dde0e3', roughness: 0.85, metalness: 0.0 });
                const capMat = getLineMaterial({ code: '', color: '#eef0f2', roughness: 0.85, metalness: 0.0 });
                mesh.material = [outerMat, innerMat, capMat];
            }
        });
    }

    // ── Item ─────────────────────────────────────────────────────────────────

    addItem(data: WireItem): void {
        if (!data.glbUrl || !data.visible) return;

        const sc_ = (mm: number) => mm / 1000; // mm → metres

        // ── Fallback placeholder shown while GLB loads ──────────────────────
        // Sized exactly to the item's defined dimensions so it looks right
        // from frame 1 instead of showing a giant or tiny default box.
        const W = Math.max(sc_(data.itemWidth), 0.05);
        const D = Math.max(sc_(data.itemDepth), 0.05);
        const H = Math.max(sc_(data.itemHeight), 0.05);

        const phGeo = new THREE.BoxGeometry(W, H, D);
        const phMat = new THREE.MeshStandardMaterial({
            color: 0xc8c0b4,
            roughness: 0.85,
            transparent: true,
            opacity: 0.55,
        });
        const placeholder = new THREE.Mesh(phGeo, phMat);
        // Centre vertically (box origin is at its centre)
        placeholder.position.set(0, H / 2, 0);
        placeholder.name = 'item-placeholder';

        const lod = new THREE.LOD();
        lod.name = `item-${data.id}`;
        lod.position.set(...data.position);
        lod.rotation.set(...data.rotation);
        // Apply flip from scale; size scaling applied inside _attachLODLevels
        lod.scale.set(data.scale[0], data.scale[1], data.scale[2]);
        lod.userData = { ...data };
        lod.add(placeholder); // shown until GLB arrives
        this.scene.add(lod);
        this.items.set(data.id, lod);

        // Load GLB: memory → IDB → CDN, DRACO + texture downscale.
        workerAssetCache.load(data.glbUrl).then(model => {
            // Guard: item may have been removed while loading.
            if (this.items.get(data.id) !== lod) return;
            // Remove placeholder before attaching real model
            lod.remove(placeholder);
            phGeo.dispose();
            phMat.dispose();
            this._attachLODLevels(lod, model, data);
        }).catch(err => {
            console.error('[RenderSceneManager] Item GLB failed:', data.glbUrl, err);
        });
    }

    /**
     * Scale the loaded GLB to match the item's physical dimensions,
     * then attach it to the LOD along with a mid-distance proxy.
     *
     * Scaling mirrors HoleGLB3D.tsx:
     *   reset scale → measure bounding box → compute per-axis factor → apply.
     */
    private _attachLODLevels(
        lod: THREE.LOD,
        model: THREE.Object3D,
        data: WireItem,
    ): void {
        const sc_ = (mm: number) => mm / 1000;

        // Target dimensions in metres
        const tW = Math.max(sc_(data.itemWidth), 0.001);
        const tD = Math.max(sc_(data.itemDepth), 0.001);
        const tH = Math.max(sc_(data.itemHeight), 0.001);

        // Measure intrinsic GLB size at scale=1
        model.scale.set(1, 1, 1);
        model.position.set(0, 0, 0);
        model.updateMatrixWorld(true);

        const bbox = new THREE.Box3().setFromObject(model);
        if (bbox.isEmpty()) bbox.setFromObject(model);

        const size = new THREE.Vector3(); bbox.getSize(size);
        const center = new THREE.Vector3(); bbox.getCenter(center);

        // Per-axis scale factors (avoid division by zero)
        const sx = size.x > 0.0001 ? tW / size.x : 1;
        const sy = size.y > 0.0001 ? tH / size.y : 1;
        const sz = size.z > 0.0001 ? tD / size.z : 1;

        model.scale.set(sx, sy, sz);

        // Re-centre: shift model so bounding-box bottom is at y=0
        // (same as HoleGLB3D centring offset logic)
        model.position.set(
            -center.x * sx,
            -bbox.min.y * sy,  // lift so bottom sits on y=0
            -center.z * sz,
        );

        model.traverse(obj => {
            const m = obj as THREE.Mesh;
            if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
        });
        lod.addLevel(model, 0);

        // Mid-distance LOD proxy — now correctly sized
        const proxyGeo = new THREE.BoxGeometry(tW, tH, tD);
        const proxyMat = new THREE.MeshStandardMaterial({ color: 0xc8b89a, roughness: 0.9 });
        const proxy = new THREE.Mesh(proxyGeo, proxyMat);
        proxy.position.set(0, tH / 2, 0); // bottom at y=0
        lod.addLevel(proxy, LOD_PROXY_DIST);

        // Beyond LOD_HIDE_DIST: no draw calls
        lod.addLevel(new THREE.Object3D(), LOD_HIDE_DIST);
    }

    updateItem(update: WireEntityUpdate): void {
        const lod = this.items.get(update.id);
        if (!lod) return;
        const ch = update.changes as Partial<WireItem>;
        if (ch.position) lod.position.set(...ch.position);
        if (ch.rotation) lod.rotation.set(...ch.rotation);
        if (ch.scale) lod.scale.set(...ch.scale);
        if (ch.visible !== undefined) lod.visible = ch.visible;
        Object.assign(lod.userData, ch);
    }

    removeItem(id: string): void {
        const lod = this.items.get(id);
        if (!lod) return;
        this.scene.remove(lod);
        lod.levels.forEach(({ object }) => this._disposeObject(object));
        this.items.delete(id);
    }

    // ── Area ─────────────────────────────────────────────────────────────────

    addArea(data: WireArea): void {
        if (!data.visible || data.perimeter.length < 6) return;

        const floorGeo = this._buildAreaGeo(data.perimeter, sc(data.floorThickness));
        const ceilGeo = this._buildAreaGeo(data.perimeter, sc(data.ceilingThickness));

        const floorMat = getAreaMaterial(data.floorMaterial ?? { color: '#c8b89a', roughness: 0.9, metalness: 0 });
        const ceilMat = getAreaMaterial(data.ceilMaterial ?? { color: '#f0f0f0', roughness: 0.9, metalness: 0 });

        const floorH = 0;
        const ceilH = sc(data.roomHeight) - sc(data.ceilingThickness);

        const floorMesh = new THREE.Mesh(floorGeo, floorMat);
        const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);

        floorMesh.position.y = floorH;
        ceilMesh.position.y = ceilH;
        floorMesh.receiveShadow = true;

        floorMesh.visible = data.visible && data.floorVisible !== false;
        ceilMesh.visible = data.visible && data.ceilVisible !== false;
        floorMesh.name = `area-floor-${data.id}`;
        ceilMesh.name = `area-ceil-${data.id}`;
        // Store full wire data so updateArea can reconstruct partial updates.
        floorMesh.userData = { ...data };
        ceilMesh.userData = { ...data };

        this.scene.add(floorMesh, ceilMesh);
        this.areas.set(data.id, { floor: floorMesh, ceil: ceilMesh });
    }

    removeArea(id: string): void {
        const entry = this.areas.get(id);
        if (!entry) return;
        if (entry.floor) { this.scene.remove(entry.floor); entry.floor.geometry.dispose(); }
        if (entry.ceil) { this.scene.remove(entry.ceil); entry.ceil.geometry.dispose(); }
        this.areas.delete(id);
    }

    updateVisibility(camera: THREE.Camera): void {
        const camY = camera.position.y;
        this.areas.forEach(({ ceil }) => {
            if (ceil) {
                // Determine base visibility from user data
                const baseVisible = (ceil.userData as any).visible && (ceil.userData as any).ceilVisible !== false;
                if (!baseVisible) {
                    ceil.visible = false;
                } else {
                    // Hide ceiling completely if camera is viewing from above it (+100mm bleed = 0.1)
                    // This elegantly solves clockwise/counter-clockwise orientation ambiguities
                    ceil.visible = camY < ceil.position.y + 0.1;
                }
            }
        });
    }

    // ── Hole GLB helpers ──────────────────────────────────────────────────────

    private _loadHoleModels(wallId: string, footprint: number[], holes: WireHole[]): void {
        for (const hole of holes) {
            // Skip holes with no assigned GLB — the wall opening is still cut geometrically.
            if (!hole.glbUrl) continue;
            const url = hole.glbUrl; // capture non-null for closure
            const pose = this._computeHolePose(footprint, hole);

            workerAssetCache.load(url).then(model => {
                if (this.walls.has(wallId)) {
                    this._placeHoleModel(wallId, model, hole, pose);
                }
            }).catch(err => {
                console.error('[RenderSceneManager] Hole GLB failed:', url, err);
            });
        }
    }

    private _placeHoleModel(
        wallId: string,
        obj: THREE.Object3D,
        hole: WireHole,
        pose: { x: number; z: number; rotationY: number },
    ): void {
        const w = sc(hole.width);
        const h = sc(hole.height);
        const d = sc(hole.thickness);
        const alt = sc(hole.altitude);

        // ── Mirror HoleGLB3D.tsx exact scaling logic ───────────────────────────
        // Reset to neutral before measuring.
        obj.scale.set(1, 1, 1);
        obj.position.set(0, 0, 0);
        obj.updateMatrixWorld(true);

        const bbox = new THREE.Box3();
        obj.traverse(child => {
            if ((child as THREE.Mesh).isMesh) bbox.expandByObject(child);
        });
        if (bbox.isEmpty()) bbox.setFromObject(obj);

        const size = new THREE.Vector3(); bbox.getSize(size);
        const center = new THREE.Vector3(); bbox.getCenter(center);

        const scaleX = size.x > 0 ? w / size.x : 1;
        const scaleY = size.y > 0 ? h / size.y : 1;
        const scaleZ = size.z > 0 ? d / size.z : 1;

        const fx = hole.flipX ? -1 : 1;
        const fz = hole.flipZ ? -1 : 1;

        obj.scale.set(scaleX * fx, scaleY, scaleZ * fz);
        // Offset geometry center to origin (same as HoleGLB3D model.position offset)
        obj.position.set(-center.x * scaleX * fx, -center.y * scaleY, -center.z * scaleZ * fz);
        obj.updateMatrixWorld(true);
        // ── End mirror ────────────────────────────────────────────────────────

        // Create a group wrapper (=== the <group> in HoleGLB3D)
        const group = new THREE.Group();
        group.position.set(pose.x, alt + h / 2, pose.z);
        group.rotation.y = pose.rotationY;
        group.name = `hole-${hole.id}`;
        group.add(obj);

        group.traverse(c => {
            const m = c as THREE.Mesh;
            if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
        });

        this.scene.add(group);
        const list = this.wallHoleModels.get(wallId) ?? [];
        list.push(group);
        this.wallHoleModels.set(wallId, list);
    }

    private _removeHoleModels(wallId: string): void {
        const list = this.wallHoleModels.get(wallId);
        if (!list) return;
        for (const obj of list) { this.scene.remove(obj); this._disposeObject(obj); }
        this.wallHoleModels.delete(wallId);
    }

    /**
     * Compute the wall-centre X/Z position and Y-rotation for a hole.
     * `hole.offset` is in mm (the Hole store uses mm, not 0-1 ratio).
     * Footprint: [outerStart_x, outerStart_z, outerEnd_x, outerEnd_z,
     *             innerEnd_x, innerEnd_z, innerStart_x, innerStart_z] (mm)
     */
    private _computeHolePose(footprint: number[], hole: WireHole): { x: number; z: number; rotationY: number } {
        const cx0 = (sc(footprint[0]) + sc(footprint[6])) / 2;
        const cz0 = (sc(footprint[1]) + sc(footprint[7])) / 2;
        const cx1 = (sc(footprint[2]) + sc(footprint[4])) / 2;
        const cz1 = (sc(footprint[3]) + sc(footprint[5])) / 2;
        const dx = cx1 - cx0, dz = cz1 - cz0;
        const len = Math.sqrt(dx * dx + dz * dz) || 1;
        const ux = dx / len, uz = dz / len;
        const t = sc(hole.offset); // mm → metres along centre-line
        return {
            x: cx0 + ux * t,
            z: cz0 + uz * t,
            // Native Wall3D.tsx rotation: -Math.atan2(dz, dx)
            rotationY: -Math.atan2(uz, ux),
        };
    }

    /** Recursively dispose geometries and materials of any Object3D tree. */
    private _disposeObject(obj: THREE.Object3D): void {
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

    updateArea(update: WireEntityUpdate): void {
        const entry = this.areas.get(update.id);
        if (!entry) return;

        const ch = update.changes as Partial<WireArea>;
        const floorUserData = (entry.floor?.userData ?? {}) as WireArea;
        const visible = ch.visible ?? floorUserData.visible ?? true;
        const floorVisible = ch.floorVisible ?? floorUserData.floorVisible ?? true;
        const ceilVisible = ch.ceilVisible ?? floorUserData.ceilVisible ?? true;

        // Handle material updates independently from geometry rebuilds
        if (ch.floorMaterial !== undefined && entry.floor) {
            entry.floor.material = getAreaMaterial(ch.floorMaterial ?? { color: '#c8b89a', roughness: 0.9, metalness: 0 });
            if (!entry.floor.userData) entry.floor.userData = {};
            entry.floor.userData.floorMaterial = ch.floorMaterial;
        }
        if (ch.ceilMaterial !== undefined && entry.ceil) {
            entry.ceil.material = getAreaMaterial(ch.ceilMaterial ?? { color: '#f0f0f0', roughness: 0.9, metalness: 0 });
            if (!entry.ceil.userData) entry.ceil.userData = {};
            entry.ceil.userData.ceilMaterial = ch.ceilMaterial;
        }

        // Only rebuild geometry when the perimeter (or slab dimensions) changes.
        if (ch.perimeter === undefined &&
            ch.floorThickness === undefined &&
            ch.ceilingThickness === undefined &&
            ch.roomHeight === undefined) {

            if (ch.visible !== undefined) {
                if (entry.floor) entry.floor.visible = ch.visible && floorVisible;
                if (entry.ceil) entry.ceil.visible = ch.visible && ceilVisible;
            } else {
                if (ch.floorVisible !== undefined && entry.floor) {
                    entry.floor.visible = visible && ch.floorVisible;
                }
                if (ch.ceilVisible !== undefined && entry.ceil) {
                    entry.ceil.visible = visible && ch.ceilVisible;
                }
            }
            return;
        }

        // Reconstruct full data from stored userData + incoming changes.
        const perimeter = ch.perimeter ?? floorUserData.perimeter ?? [];
        const floorThickness = ch.floorThickness ?? floorUserData.floorThickness ?? 100;
        const ceilingThickness = ch.ceilingThickness ?? floorUserData.ceilingThickness ?? 200;
        const roomHeight = ch.roomHeight ?? floorUserData.roomHeight ?? 3000;

        if (perimeter.length < 6) return;

        // Dispose old geometry and rebuild in-place.
        if (entry.floor) {
            entry.floor.geometry.dispose();
            entry.floor.geometry = this._buildAreaGeo(perimeter, sc(floorThickness));
            entry.floor.material = getAreaMaterial(floorUserData.floorMaterial ?? { color: '#c8b89a', roughness: 0.9, metalness: 0 });
            entry.floor.visible = visible && floorVisible;
            entry.floor.userData = { ...floorUserData, ...ch };
        }
        if (entry.ceil) {
            const ceilH = sc(roomHeight) - sc(ceilingThickness);
            entry.ceil.geometry.dispose();
            entry.ceil.geometry = this._buildAreaGeo(perimeter, sc(ceilingThickness));
            entry.ceil.material = getAreaMaterial(floorUserData.ceilMaterial ?? { color: '#f0f0f0', roughness: 0.9, metalness: 0 });
            entry.ceil.position.y = ceilH;
            entry.ceil.visible = visible && ceilVisible;
            entry.ceil.userData = { ...floorUserData, ...ch };
        }
    }

    private _buildAreaGeo(perimeter: number[], thickness: number): THREE.BufferGeometry {
        const n = perimeter.length / 2;
        const xs = new Float32Array(n), zs = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            xs[i] = sc(perimeter[i * 2]);
            zs[i] = sc(perimeter[i * 2 + 1]);
        }

        // Simple earcut (fan triangulation for convex shapes)
        const verts: number[] = [], norms: number[] = [], uvs: number[] = [], idx: number[] = [];
        let vi = 0;

        // Top face (CCW winding for Front-Side camera view upward)
        for (let i = 0; i < n; i++) { verts.push(xs[i], thickness, zs[i]); norms.push(0, 1, 0); uvs.push(xs[i], zs[i]); }
        for (let i = 1; i < n - 1; i++) idx.push(0, i + 1, i);
        vi = n;

        const botStart = vi;
        // Bottom face (CW winding from top == CCW winding when viewed from below)
        for (let i = 0; i < n; i++) { verts.push(xs[i], 0, zs[i]); norms.push(0, -1, 0); uvs.push(xs[i], zs[i]); }
        for (let i = 1; i < n - 1; i++) idx.push(botStart, botStart + i, botStart + i + 1);
        vi += n;

        // Sides
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const x0 = xs[i], z0 = zs[i], x1 = xs[j], z1 = zs[j];
            const dx = x1 - x0, dz = z1 - z0, len = Math.sqrt(dx * dx + dz * dz) || 1;
            const nx_ = dz / len, nz_ = -dx / len;
            const s = vi;
            verts.push(x0, 0, z0, x1, 0, z1, x1, thickness, z1, x0, thickness, z0);
            norms.push(nx_, 0, nz_, nx_, 0, nz_, nx_, 0, nz_, nx_, 0, nz_);
            uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
            idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
            vi += 4;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(norms), 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
        geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
        return geo;
    }

    // ── Raycasting ────────────────────────────────────────────────────────────

    private _raycaster = new THREE.Raycaster();
    private _ndcVec = new THREE.Vector2();

    raycast(
        clientX: number, clientY: number,
        canvasLeft: number, canvasTop: number,
        canvasWidth: number, canvasHeight: number,
        camera: THREE.Camera,
    ): { wallId: string | null; itemId: string | null; point: THREE.Vector3; faceNormal: THREE.Vector3 | null; faceGroup: number | null; holeId: string | null } {
        this._ndcVec.set(
            ((clientX - canvasLeft) / canvasWidth) * 2 - 1,
            -((clientY - canvasTop) / canvasHeight) * 2 + 1,
        );
        this._raycaster.setFromCamera(this._ndcVec, camera);

        // ── Check hole GLBs first (they sit inside wall openings) ─────────────
        const holeObjects: THREE.Object3D[] = [];
        this.wallHoleModels.forEach(list => list.forEach(g => holeObjects.push(g)));
        const holeHits = this._raycaster.intersectObjects(holeObjects, true);
        if (holeHits.length > 0) {
            // Walk up to find the named group (hole-<id>)
            let obj: THREE.Object3D | null = holeHits[0].object;
            while (obj && !obj.name.startsWith('hole-')) obj = obj.parent;
            if (obj) {
                const holeId = obj.name.replace('hole-', '');
                return { wallId: null, itemId: null, point: holeHits[0].point, faceNormal: null, faceGroup: null, holeId };
            }
        }

        const wallMeshes: THREE.Mesh[] = [];
        this.walls.forEach(m => wallMeshes.push(m));

        const hits = this._raycaster.intersectObjects(wallMeshes, false);
        if (hits.length === 0) return { wallId: null, itemId: null, point: new THREE.Vector3(), faceNormal: null, faceGroup: null, holeId: null };

        const hit = hits[0];
        const faceNormal = hit.face
            ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
            : null;

        // Determine face group from material index: 0=outer, 1=inner, 2=top/end
        const faceGroup: number | null = hit.face ? (hit.face.materialIndex < 2 ? hit.face.materialIndex : null) : null;

        // Find best wall by 3D proximity to hit point
        let bestWallId: string | null = null;
        let bestDist = Infinity;
        this.walls.forEach((_, wallId) => {
            const mesh = this.walls.get(wallId)!;
            const data = mesh.userData as WireWall;
            if (!data.footprint || data.footprint.length < 8) return;
            const ax = sc(data.footprint[0]), az = sc(data.footprint[1]);
            const bx = sc(data.footprint[2]), bz = sc(data.footprint[3]);
            const wallH = sc(data.height);
            const ddx = bx - ax, ddz = bz - az;
            const lenSq = ddx * ddx + ddz * ddz;
            if (lenSq < 1e-8) return;
            const t = Math.max(0, Math.min(1, ((hit.point.x - ax) * ddx + (hit.point.z - az) * ddz) / lenSq));
            const cy = Math.max(0, Math.min(wallH, hit.point.y));
            const d3 = Math.sqrt((hit.point.x - (ax + t * ddx)) ** 2 + (hit.point.y - cy) ** 2 + (hit.point.z - (az + t * ddz)) ** 2);
            const wallT = sc(data.thickness ?? 200);
            const normDist = d3 / wallT;
            if (normDist < bestDist) { bestDist = normDist; bestWallId = wallId; }
        });

        return { wallId: bestWallId, itemId: null, point: hit.point, faceNormal, faceGroup, holeId: null };
    }

    // ── Get all chunk wall meshes (for external raycasting if needed) ─────────

    getWallMeshes(): THREE.Mesh[] {
        return [...this.walls.values()];
    }

    // ── Hover / Select highlight system ──────────────────────────────────────

    /**
     * Update the screen resolution used by LineMaterial so line thickness
     * stays consistent in CSS pixels regardless of canvas size.
     * Call once on init and again on every canvas resize.
     */
    updateOutlineResolution(width: number, height: number): void {
        this._outlineRes.set(width, height);
        this._outlines.forEach(ls => {
            (ls.material as LineMaterial).resolution.set(width, height);
        });
    }

    /** Set (or clear) the hovered face. faceGroup: 0=outer, 1=inner, null=none. */
    setHover(wallId: string | null, faceGroup: number | null, holeId: string | null): void {
        // Clear old hover
        if (this._hoverKey) {
            const ol = this._outlines.get(this._hoverKey);
            if (ol) ol.visible = false;
            this._hoverKey = null;
        }
        if (this._hoverHoleId) {
            this._applyHoleHighlight(this._hoverHoleId, false, false);
            this._hoverHoleId = null;
        }

        if (holeId) {
            this._hoverHoleId = holeId;
            this._applyHoleHighlight(holeId, true, false);
            return;
        }

        if (wallId === null || faceGroup === null) return;
        // Don't show hover outline if this face is already selected
        const selectKey = this._selectKey;
        const key = `${wallId}:${faceGroup}`;
        if (key === selectKey) return;

        const ol = this._getOrBuildOutline(wallId, faceGroup, false);
        if (ol) { ol.visible = true; this._hoverKey = key; }
    }

    /** Set (or clear) the selected face/hole. fullWall=true selects both faces. */
    setSelected(wallId: string | null, faceGroup: number | null, holeId: string | null, fullWall: boolean): void {
        // Clear old selection
        if (this._selectKey) {
            // might be compound key like `${wallId}:both`
            const [wid] = this._selectKey.split(':');
            [0, 1].forEach(fg => {
                const ol = this._outlines.get(`${wid}:${fg}`);
                if (ol) ol.visible = false;
            });
            this._selectKey = null;
        }
        if (this._selectHoleId) {
            this._applyHoleHighlight(this._selectHoleId, false, true);
            this._selectHoleId = null;
        }

        if (holeId) {
            this._selectHoleId = holeId;
            this._applyHoleHighlight(holeId, true, true);
            return;
        }

        if (wallId === null) return;

        if (fullWall) {
            // Select both outer and inner faces
            [0, 1].forEach(fg => {
                const ol = this._getOrBuildOutline(wallId, fg, true);
                if (ol) ol.visible = true;
            });
            this._selectKey = `${wallId}:both`;
        } else if (faceGroup !== null) {
            const ol = this._getOrBuildOutline(wallId, faceGroup, true);
            if (ol) { ol.visible = true; this._selectKey = `${wallId}:${faceGroup}`; }
        }

        // Hide hover outline if it clashes
        if (this._hoverKey) {
            const ol = this._outlines.get(this._hoverKey);
            if (ol) ol.visible = false;
            this._hoverKey = null;
        }
    }

    /** Clear ALL hover + selection highlights. */
    clearAllHighlights(): void {
        this.setHover(null, null, null);
        this.setSelected(null, null, null, false);
    }

    // ── Private: outline builder ──────────────────────────────────────────────

    private _getOrBuildOutline(wallId: string, faceGroup: number, isSelect: boolean): LineSegments2 | null {
        const key = `${wallId}:${faceGroup}`;
        if (this._outlines.has(key)) {
            const existing = this._outlines.get(key)!;
            // Swap material color (hover vs select)
            const mat = existing.material as LineMaterial;
            mat.color.set(isSelect ? 0x00cc44 : 0x6dff6d);
            return existing;
        }

        const mesh = this.walls.get(wallId);
        if (!mesh) return null;
        const geo = mesh.geometry as THREE.BufferGeometry;

        // Collect triangles in this face group
        const pos = geo.getAttribute('position') as THREE.BufferAttribute;
        const idx = geo.getIndex();
        if (!pos || !idx) return null;

        // Build edge segments from the face group's triangles
        const OFFSET = 0.003; // 3mm push-out to avoid Z-fighting
        const faceNormalMap = new Map<string, THREE.Vector3>(); // vertex key → accumulated normal
        const edgeMap = new Map<string, { count: number; coords: number[] }>();
        const edges: number[] = [];

        const groups = geo.groups.filter(g => g.materialIndex === faceGroup);
        const tempV = new THREE.Vector3();
        const tempN = new THREE.Vector3();
        
        const hashPtRound = (x: number, y: number, z: number) => `${Math.round(x*1000)},${Math.round(y*1000)},${Math.round(z*1000)}`;
        const hashPtKey = (x: number, y: number, z: number) => `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;

        for (const grp of groups) {
            for (let i = grp.start; i < grp.start + grp.count; i += 3) {
                const ia = idx.getX(i), ib = idx.getX(i + 1), ic = idx.getX(i + 2);

                const ax = pos.getX(ia), ay = pos.getY(ia), az = pos.getZ(ia);
                const bx = pos.getX(ib), by = pos.getY(ib), bz = pos.getZ(ib);
                const cx = pos.getX(ic), cy = pos.getY(ic), cz = pos.getZ(ic);

                // Face normal
                const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
                const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
                const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
                const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;

                const tri = [ia, ib, ic];
                for (let vi = 0; vi < 3; vi++) {
                    const vidx = tri[vi];
                    const px = pos.getX(vidx), py = pos.getY(vidx), pz = pos.getZ(vidx);
                    const vkey = hashPtKey(px, py, pz);
                    if (!faceNormalMap.has(vkey)) faceNormalMap.set(vkey, new THREE.Vector3());
                    faceNormalMap.get(vkey)!.add(tempN.set(nx / len, ny / len, nz / len));
                }

                // Track edges to find boundary lines (edges owned by exactly 1 triangle)
                for (let e = 0; e < 3; e++) {
                    const vi0 = tri[e], vi1 = tri[(e + 1) % 3];
                    const x0 = pos.getX(vi0), y0 = pos.getY(vi0), z0 = pos.getZ(vi0);
                    const x1 = pos.getX(vi1), y1 = pos.getY(vi1), z1 = pos.getZ(vi1);
                    
                    const h0 = hashPtRound(x0, y0, z0);
                    const h1 = hashPtRound(x1, y1, z1);
                    const ekey = h0 < h1 ? `${h0}|${h1}` : `${h1}|${h0}`;
                    
                    if (!edgeMap.has(ekey)) {
                        edgeMap.set(ekey, { count: 1, coords: [x0, y0, z0, x1, y1, z1] });
                    } else {
                        edgeMap.get(ekey)!.count++;
                    }
                }
            }
        }

        // Only emit boundary edges (count === 1)
        for (const [_, edge] of edgeMap) {
            if (edge.count === 1) {
                edges.push(...edge.coords);
            }
        }

        if (edges.length === 0) return null;

        // Push each vertex out along its accumulated vertex normal
        for (let i = 0; i < edges.length; i += 3) {
            const px = edges[i], py = edges[i + 1], pz = edges[i + 2];
            const vkey = hashPtKey(px, py, pz);
            const n = faceNormalMap.get(vkey);
            if (n) {
                tempV.copy(n).normalize();
                edges[i] += tempV.x * OFFSET;
                edges[i + 1] += tempV.y * OFFSET;
                edges[i + 2] += tempV.z * OFFSET;
            }
        }

        const lGeo = new LineSegmentsGeometry();
        lGeo.setPositions(edges);

        const mat = new LineMaterial({
            color: isSelect ? 0x00cc44 : 0x6dff6d,
            linewidth: 3,
            worldUnits: false,
        });
        mat.resolution.copy(this._outlineRes);

        const ls = new LineSegments2(lGeo, mat);
        ls.visible = false;
        ls.name = `outline-${key}`;
        ls.frustumCulled = false;
        this.scene.add(ls);
        this._outlines.set(key, ls);
        return ls;
    }

    /** Apply / remove emissive tint on a hole GLB to highlight it. */
    private _applyHoleHighlight(holeId: string, on: boolean, isSelect: boolean): void {
        this.wallHoleModels.forEach(list => {
            for (const group of list) {
                if (group.name !== `hole-${holeId}`) continue;
                group.traverse(child => {
                    const m = child as THREE.Mesh;
                    if (!m.isMesh) return;
                    const mats = Array.isArray(m.material) ? m.material : [m.material];
                    (mats as THREE.MeshStandardMaterial[]).forEach(mat => {
                        if (!mat || !('emissive' in mat)) return;
                        if (on) {
                            mat.emissive.setHex(isSelect ? 0x00aa33 : 0x44cc44);
                            mat.emissiveIntensity = isSelect ? 0.5 : 0.3;
                        } else {
                            mat.emissive.setHex(0x000000);
                            mat.emissiveIntensity = 0;
                        }
                    });
                });
            }
        });
    }

    // ── Dispose ───────────────────────────────────────────────────────────────

    dispose(): void {
        // Outlines
        this._outlines.forEach(ls => {
            this.scene.remove(ls);
            ls.geometry.dispose();
            (ls.material as LineMaterial).dispose();
        });
        this._outlines.clear();
        this.walls.forEach(m => { this.scene.remove(m); m.geometry.dispose(); });
        this.wallHoleModels.forEach((list) => list.forEach(obj => { this.scene.remove(obj); this._disposeObject(obj); }));
        this.items.forEach(lod => { this.scene.remove(lod); lod.levels.forEach(({ object }) => this._disposeObject(object)); });
        this.areas.forEach(a => {
            if (a.floor) { this.scene.remove(a.floor); a.floor.geometry.dispose(); }
            if (a.ceil) { this.scene.remove(a.ceil); a.ceil.geometry.dispose(); }
        });
        this.walls.clear();
        this.wallHoleModels.clear();
        this.items.clear();
        this.areas.clear();
        this.wallMatsTransparent.forEach(m => m.dispose());
        // Asset cache is a module singleton — just dereferences; worker will be terminated anyway.
    }
}
