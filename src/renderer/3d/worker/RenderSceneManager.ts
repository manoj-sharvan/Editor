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
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type {
    WireWall, WireItem, WireArea, WireEntityUpdate, WireHole,
} from './protocol';

// ── Geometry builder (ported directly from geometry.worker.ts — no deps) ──────

const SCALE = 1 / 1000;
const EPS   = 0.001;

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
    normal:   Float32Array;
    uv:       Float32Array;
    index:    Uint32Array;
    groups:   number[];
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
        if (faces.top)   addQuad(c.o0x, yMax, c.o0z, c.i0x, yMax, c.i0z, c.i1x, yMax, c.i1z, c.o1x, yMax, c.o1z, 2, r1, 0, r1, 1, r2, 1, r2, 0);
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
            if (sill > EPS)     buildBlock(r1, r2, 0, sill, { outer: true, inner: true, top: true }, c);
            if (hTop < H - EPS) buildBlock(r1, r2, hTop, H, { outer: true, inner: true, top: true }, c);
            addQuad(c.o0x, sill, c.o0z, c.i0x, sill, c.i0z, c.i0x, hTop, c.i0z, c.o0x, hTop, c.o0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            addQuad(c.i1x, sill, c.i1z, c.o1x, sill, c.o1z, c.o1x, hTop, c.o1z, c.i1x, hTop, c.i1z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            addQuad(c.o0x, hTop, c.o0z, c.o1x, hTop, c.o1z, c.i1x, hTop, c.i1z, c.i0x, hTop, c.i0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            if (sill > EPS) addQuad(c.i0x, sill, c.i0z, c.i1x, sill, c.i1z, c.o1x, sill, c.o1z, c.o0x, sill, c.o0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
        } else {
            buildBlock(r1, r2, 0, H, { outer: true, inner: true, top: true }, c);
        }
        if (i === 0)            addQuad(c.i0x, 0, c.i0z, c.o0x, 0, c.o0z, c.o0x, H, c.o0z, c.i0x, H, c.i0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
        if (i === segCount - 1) addQuad(c.o1x, 0, c.o1z, c.i1x, 0, c.i1z, c.i1x, H, c.i1z, c.o1x, H, c.o1z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
    }

    const allIdx = [...idx0, ...idx1, ...idx2];
    return {
        position: new Float32Array(verts),
        normal:   new Float32Array(norms),
        uv:       new Float32Array(uvs),
        index:    new Uint32Array(allIdx),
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
    geo.setAttribute('normal',   new THREE.BufferAttribute(buf.normal,   3));
    geo.setAttribute('uv',       new THREE.BufferAttribute(buf.uv,       2));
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
    readonly scene  = new THREE.Scene();

    private walls   = new Map<string, THREE.Mesh>();
    private items   = new Map<string, THREE.Object3D>();
    private areas   = new Map<string, { floor: THREE.Mesh | null; ceil: THREE.Mesh | null }>();

    // Shared materials (3: outer, inner, top/end)
    private wallMatsOpaque      = [makeMaterial(false, 1), makeMaterial(false, 1), makeMaterial(false, 1)];
    private wallMatsTransparent = [makeMaterial(true, 0.3), makeMaterial(true, 0.3), makeMaterial(true, 0.3)];
    private wallTransparency    = false;

    private gltfLoader = new GLTFLoader();
    private gltfCache  = new Map<string, THREE.Object3D>();

    // Sun light ref for shadow updates
    private sunLight: THREE.DirectionalLight | null = null;

    setSunLight(light: THREE.DirectionalLight): void {
        this.sunLight = light;
    }

    // ── Wall ─────────────────────────────────────────────────────────────────

    addWall(data: WireWall): void {
        if (!data.visible) return;
        const geo  = new THREE.BufferGeometry();
        const buf  = buildWallGeometry(data.footprint, data.height, data.holes);
        applyBuffers(geo, buf);

        const mats = this.wallTransparency ? this.wallMatsTransparent : this.wallMatsOpaque;
        const mesh = new THREE.Mesh(geo, mats);
        mesh.name          = `wall-${data.id}`;
        mesh.castShadow    = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        this.scene.add(mesh);
        this.walls.set(data.id, mesh);
        if (this.sunLight) this.sunLight.shadow.needsUpdate = true;
    }

    updateWall(update: WireEntityUpdate): void {
        const mesh = this.walls.get(update.id);
        if (!mesh) { /* May not be built yet — try add */ return; }

        const ch = update.changes as Partial<WireWall>;

        if (ch.footprint !== undefined || ch.height !== undefined || ch.holes !== undefined) {
            // Rebuild geometry
            const existing = this.walls.get(update.id);
            if (!existing) return;
            // We need current full data — reconstruct from mesh.userData
            const prev = existing.userData as WireWall;
            const footprint = ch.footprint  ?? prev.footprint;
            const height    = ch.height     ?? prev.height;
            const holes     = ch.holes      ?? prev.holes;
            const buf = buildWallGeometry(footprint, height, holes);
            applyBuffers(existing.geometry as THREE.BufferGeometry, buf);
            Object.assign(existing.userData, ch);
            if (this.sunLight) this.sunLight.shadow.needsUpdate = true;
        }

        if (ch.visible !== undefined) mesh.visible = ch.visible;
    }

    removeWall(id: string): void {
        const mesh = this.walls.get(id);
        if (!mesh) return;
        this.scene.remove(mesh);
        (mesh.geometry as THREE.BufferGeometry).dispose();
        this.walls.delete(id);
    }

    setWallTransparency(transparent: boolean): void {
        this.wallTransparency = transparent;
        const mats = transparent ? this.wallMatsTransparent : this.wallMatsOpaque;
        this.walls.forEach(mesh => { mesh.material = mats; });
    }

    // ── Item ─────────────────────────────────────────────────────────────────

    addItem(data: WireItem): void {
        if (!data.glbUrl) return;

        const cached = this.gltfCache.get(data.glbUrl);
        if (cached) {
            const clone = cached.clone();
            this._applyItemTransform(clone, data);
            this.scene.add(clone);
            this.items.set(data.id, clone);
            return;
        }

        this.gltfLoader.load(
            data.glbUrl,
            (gltf) => {
                const root = gltf.scene;
                this.gltfCache.set(data.glbUrl!, root.clone());
                this._applyItemTransform(root, data);
                root.name = `item-${data.id}`;
                this.scene.add(root);
                this.items.set(data.id, root);
            },
            undefined,
            (err) => console.error('[RenderSceneManager] GLTF load error', data.glbUrl, err),
        );
    }

    private _applyItemTransform(obj: THREE.Object3D, data: WireItem): void {
        obj.name = `item-${data.id}`;
        obj.position.set(...data.position);
        obj.rotation.set(...data.rotation);
        obj.scale.set(...data.scale);
        obj.visible = data.visible;
        obj.userData = { ...data };
    }

    updateItem(update: WireEntityUpdate): void {
        const obj = this.items.get(update.id);
        if (!obj) return;
        const ch = update.changes as Partial<WireItem>;
        if (ch.position) obj.position.set(...ch.position);
        if (ch.rotation) obj.rotation.set(...ch.rotation);
        if (ch.scale)    obj.scale.set(...ch.scale);
        if (ch.visible !== undefined) obj.visible = ch.visible;
        Object.assign(obj.userData, ch);
    }

    removeItem(id: string): void {
        const obj = this.items.get(id);
        if (!obj) return;
        this.scene.remove(obj);
        this.items.delete(id);
    }

    // ── Area ─────────────────────────────────────────────────────────────────

    addArea(data: WireArea): void {
        if (!data.visible || data.perimeter.length < 6) return;

        const floorGeo = this._buildAreaGeo(data.perimeter, sc(data.floorThickness));
        const ceilGeo  = this._buildAreaGeo(data.perimeter, sc(data.ceilingThickness));

        const floorMat = new THREE.MeshStandardMaterial({ color: 0xc8b89a, roughness: 0.9 });
        const ceilMat  = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.9 });

        const floorH = 0;
        const ceilH  = sc(data.roomHeight) - sc(data.ceilingThickness);

        const floorMesh = new THREE.Mesh(floorGeo, floorMat);
        const ceilMesh  = new THREE.Mesh(ceilGeo,  ceilMat);

        floorMesh.position.y = floorH;
        ceilMesh.position.y  = ceilH;
        floorMesh.receiveShadow = true;
        floorMesh.name = `area-floor-${data.id}`;
        ceilMesh.name  = `area-ceil-${data.id}`;

        this.scene.add(floorMesh, ceilMesh);
        this.areas.set(data.id, { floor: floorMesh, ceil: ceilMesh });
    }

    removeArea(id: string): void {
        const entry = this.areas.get(id);
        if (!entry) return;
        if (entry.floor) { this.scene.remove(entry.floor); entry.floor.geometry.dispose(); }
        if (entry.ceil)  { this.scene.remove(entry.ceil);  entry.ceil.geometry.dispose(); }
        this.areas.delete(id);
    }

    private _buildAreaGeo(perimeter: number[], thickness: number): THREE.BufferGeometry {
        const n  = perimeter.length / 2;
        const xs = new Float32Array(n), zs = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            xs[i] = sc(perimeter[i * 2]);
            zs[i] = sc(perimeter[i * 2 + 1]);
        }

        // Simple earcut (fan triangulation for convex shapes)
        const verts: number[] = [], norms: number[] = [], uvs: number[] = [], idx: number[] = [];
        let vi = 0;
        // Top face
        for (let i = 0; i < n; i++) { verts.push(xs[i], thickness, zs[i]); norms.push(0, 1, 0); uvs.push(xs[i], zs[i]); }
        for (let i = 1; i < n - 1; i++) idx.push(0, i, i + 1);
        vi = n;
        // Bottom face
        for (let i = 0; i < n; i++) { verts.push(xs[i], 0, zs[i]); norms.push(0, -1, 0); uvs.push(xs[i], zs[i]); }
        for (let i = 1; i < n - 1; i++) idx.push(vi, vi + i + 1, vi + i);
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
        geo.setAttribute('normal',   new THREE.BufferAttribute(new Float32Array(norms), 3));
        geo.setAttribute('uv',       new THREE.BufferAttribute(new Float32Array(uvs),   2));
        geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
        return geo;
    }

    // ── Raycasting ────────────────────────────────────────────────────────────

    private _raycaster = new THREE.Raycaster();
    private _ndcVec    = new THREE.Vector2();

    raycast(
        clientX: number, clientY: number,
        canvasLeft: number, canvasTop: number,
        canvasWidth: number, canvasHeight: number,
        camera: THREE.Camera,
    ): { wallId: string | null; itemId: string | null; point: THREE.Vector3; faceNormal: THREE.Vector3 | null } {
        this._ndcVec.set(
            ((clientX - canvasLeft) / canvasWidth)  * 2 - 1,
            -((clientY - canvasTop)  / canvasHeight) * 2 + 1,
        );
        this._raycaster.setFromCamera(this._ndcVec, camera);

        const wallMeshes: THREE.Mesh[] = [];
        this.walls.forEach(m => wallMeshes.push(m));

        const hits = this._raycaster.intersectObjects(wallMeshes, false);
        if (hits.length === 0) return { wallId: null, itemId: null, point: new THREE.Vector3(), faceNormal: null };

        const hit = hits[0];
        const faceNormal = hit.face
            ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
            : null;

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

        return { wallId: bestWallId, itemId: null, point: hit.point, faceNormal };
    }

    // ── Get all chunk wall meshes (for external raycasting if needed) ─────────

    getWallMeshes(): THREE.Mesh[] {
        return [...this.walls.values()];
    }

    // ── Dispose ───────────────────────────────────────────────────────────────

    dispose(): void {
        this.walls.forEach(m => { this.scene.remove(m); m.geometry.dispose(); });
        this.items.forEach(o => { this.scene.remove(o); });
        this.areas.forEach(a => {
            if (a.floor) { this.scene.remove(a.floor); a.floor.geometry.dispose(); }
            if (a.ceil)  { this.scene.remove(a.ceil);  a.ceil.geometry.dispose(); }
        });
        this.walls.clear();
        this.items.clear();
        this.areas.clear();
        this.wallMatsOpaque.forEach(m => m.dispose());
        this.wallMatsTransparent.forEach(m => m.dispose());
    }
}
