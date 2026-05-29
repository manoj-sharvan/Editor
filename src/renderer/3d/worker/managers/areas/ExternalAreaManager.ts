/**
 * ExternalAreaManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Renders external areas (balconies, patios, etc).
 * Single top-facing floor slab with thickness. Top has material/texture.
 * Sides and bottom are white or omitted. Visible only from the top.
 */

import * as THREE from 'three';
import type { WireArea, WireEntityUpdate, WirePavingConfig } from '../../protocol';
import { sc, addGlobalEdges } from '../common/Utils';
import { workerTextureCache } from '../common/WorkerTextureCache';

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

const DEFAULT_COLOR = '#c8b89a';
const SIDE_COLOR = '#f5f5f5';

const _sideMat = new THREE.MeshStandardMaterial({
    color: SIDE_COLOR,
    roughness: 0.95,
    metalness: 0.0,
    side: THREE.FrontSide, // FrontSide means you can't see the inside of the walls if you glitch below
});

interface ExtAreaEntry {
    mesh: THREE.Mesh | null;
    data: WireArea;
    thickness: number; // metres
}

function _parseColor(c?: string): string {
    if (!c) return SIDE_COLOR;
    if (/^[0-9A-Fa-f]{6}$/.test(c)) return `#${c}`;
    return c;
}

function _colorMat(cfg: MatCfg): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color: _parseColor(cfg?.color) || DEFAULT_COLOR,
        roughness: cfg?.roughness ?? 0.88,
        metalness: cfg?.metalness ?? 0.0,
        opacity: cfg?.opacity ?? 1,
        transparent: (cfg?.opacity ?? 1) < 1,
        side: THREE.FrontSide, // Visible only from top
    });
}

function _buildExtSlabGeo(perimeter: number[], thickness: number, yOffset: number): THREE.BufferGeometry {
    const n = perimeter.length / 2;
    const xs: number[] = new Array(n);
    const zs: number[] = new Array(n);
    for (let i = 0; i < n; i++) {
        xs[i] = sc(perimeter[i * 2]);
        // Note: 2D uses Y for depth, 3D uses Z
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

    // Group 0: Top face
    const faceVtxStart = 0;
    const contour = [];
    for (let i = 0; i < n; i++) {
        verts.push(xs[i], yOffset + thickness, zs[i]);
        norms.push(0, 1, 0); // pointing up
        uvs.push(xs[i] - xMin, zs[i] - zMin);
        contour.push(new THREE.Vector2(xs[i], zs[i]));
    }

    const faceIdxStart = 0;
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const face of faces) {
        let a = face[0], b = face[1], c = face[2];
        const v1x = xs[b] - xs[a], v1z = zs[b] - zs[a];
        const v2x = xs[c] - xs[a], v2z = zs[c] - zs[a];
        const realNormY = v1z * v2x - v1x * v2z; 
        if (realNormY < 0) { // Needs CCW winding for +Y normal
            b = face[2];
            c = face[1];
        }
        idx.push(faceVtxStart + a, faceVtxStart + b, faceVtxStart + c);
    }
    const faceIdxCount = idx.length - faceIdxStart;

    // Group 1: Side edges
    const sideIdxStart = idx.length;
    let vi = n;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const x0 = xs[i], z0 = zs[i];
        const x1 = xs[j], z1 = zs[j];
        const dx = x1 - x0, dz = z1 - z0;
        const len = Math.sqrt(dx * dx + dz * dz) || 1;
        const nx_ = dz / len, nz_ = -dx / len;

        const s = vi;
        verts.push(
            x0, yOffset, z0,
            x1, yOffset, z1,
            x1, yOffset + thickness, z1,
            x0, yOffset + thickness, z0,
        );
        norms.push(nx_, 0, nz_, nx_, 0, nz_, nx_, 0, nz_, nx_, 0, nz_);
        uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
        idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
        vi += 4;
    }
    const sideIdxCount = idx.length - sideIdxStart;

    // We do NOT add a bottom face because user requested "from bottom hide, like floor"
    // With FrontSide and no bottom quads, looking up from underneath sees completely through it.

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(norms), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    geo.addGroup(faceIdxStart, faceIdxCount, 0); 
    geo.addGroup(sideIdxStart, sideIdxCount, 1);
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
}

async function _applyTexture(mesh: THREE.Mesh, cfg: MatCfg, paving?: WirePavingConfig): Promise<void> {
    const url = cfg?.mapUrl ?? null;

    // Paving pattern takes priority when configured
    if (paving && paving.pattern && paving.pattern !== 'none') {
        const mats = mesh.material as THREE.MeshStandardMaterial[];
        if (!Array.isArray(mats)) return;
        
        const tileWmm = cfg?.repeat?.[0] || 1000;
        const tileHmm = cfg?.repeat?.[1] || 1000;
        
        const gapMm = paving.gapMm ?? 5;
        const gapColor = paving.gapColor ?? '#9b8f7e';
        const pavingTex = await workerTextureCache.createPavingTexture(paving.pattern, gapMm, gapColor, tileWmm, tileHmm, url);
        // repeat is set inside createPavingTexture based on tile size
        mats[0].map = pavingTex;
        mats[0].color.set(0xffffff);
        mats[0].needsUpdate = true;
        return;
    }

    if (!url) {
        const mats = mesh.material as THREE.MeshStandardMaterial[];
        if (!Array.isArray(mats)) return;
        const rx = 1 / (cfg?.repeat?.[0] || 1);
        const ry = 1 / (cfg?.repeat?.[1] || 1);
        const rotDeg = cfg?.rotation ?? 0;
        const rotRad = (rotDeg * Math.PI) / 180;
        const defaultPaving = workerTextureCache.createDefaultPaving();
        defaultPaving.repeat.set(rx, ry);
        defaultPaving.rotation = rotRad;
        mats[0].map = defaultPaving;
        mats[0].color.set(0xffffff);
        mats[0].needsUpdate = true;
        return;
    }

    try {
        const rx = 1 / (cfg?.repeat?.[0] || 1);
        const ry = 1 / (cfg?.repeat?.[1] || 1);
        const rotDeg = cfg?.rotation ?? 0;
        const rotRad = (rotDeg * Math.PI) / 180;
        const flipY = cfg?.flipY ?? false;

        const tex = await workerTextureCache.load(url, {
            repeatX: rx, repeatY: ry, rotation: rotRad, flipY,
        });

        if (!mesh.parent) return;
        const mats = mesh.material as THREE.MeshStandardMaterial[];
        if (Array.isArray(mats)) {
            mats[0].map = tex;
            mats[0].color.set(0xffffff);
            mats[0].needsUpdate = true;
        }
    } catch (err) {
        console.warn('[ExternalAreaManager] Texture load failed:', err);
    }
}

export class ExternalAreaManager {
    private areas = new Map<string, ExtAreaEntry>();
    private readonly scene: THREE.Scene;

    constructor(scene: THREE.Scene) {
        this.scene = scene;
    }

    getAreas(): Map<string, ExtAreaEntry> {
        return this.areas;
    }

    getMeshes(): THREE.Mesh[] {
        const meshes: THREE.Mesh[] = [];
        this.areas.forEach(entry => {
            if (entry.mesh) meshes.push(entry.mesh);
        });
        return meshes;
    }

    addArea(data: WireArea): void {
        if (!data.visible || data.perimeter.length < 6) return;

        const floorThk = sc(data.floorThickness);
        const yOffset = sc(data.roomHeight) + sc(data.layerAltitude ?? 0); // Represents base elevation altitude

        const floorCfg: MatCfg = data.floorMaterial ?? {};

        const geo = _buildExtSlabGeo(data.perimeter, floorThk, yOffset);

        // Create one material instance
        const mat = _colorMat(floorCfg);
        const matsArr = [mat, mat];
        
        const mesh = new THREE.Mesh(geo, matsArr);
        mesh.position.y = 0;
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.name = `external-area-${data.id}`;
        mesh.userData = { externalAreaId: data.id };
        mesh.frustumCulled = false;
        
        this.scene.add(mesh);
        this.areas.set(data.id, { mesh, data, thickness: floorThk });
        addGlobalEdges(mesh , true);
        
        _applyTexture(mesh, floorCfg, data.floorPaving).catch(() => {});
    }

    updateArea(update: WireEntityUpdate): void {
        const entry = this.areas.get(update.id);
        if (!entry) return;

        const ch = update.changes as Partial<WireArea>;
        const prev = entry.data;
        const merged: WireArea = { ...prev, ...ch };

        const needsRebuild =
            ch.perimeter !== undefined ||
            ch.floorThickness !== undefined ||
            ch.roomHeight !== undefined ||
            ch.visible !== undefined;

        if (needsRebuild) {
            this.removeArea(update.id);
            this.addArea(merged);
            return;
        }

        if (ch.floorMaterial !== undefined && entry.mesh) {
            const mats = entry.mesh.material as THREE.MeshStandardMaterial[];
            mats[0].dispose();
            const newMat = _colorMat(merged.floorMaterial ?? {});
            (mats as THREE.Material[])[0] = newMat;
            (mats as THREE.Material[])[1] = newMat;
            _applyTexture(entry.mesh, merged.floorMaterial ?? {}, merged.floorPaving).catch(() => {});
        }

        // Paving change requires material rebuild
        if (ch.floorPaving !== undefined && entry.mesh) {
            const mats = entry.mesh.material as THREE.MeshStandardMaterial[];
            mats[0].dispose();
            const newMat = _colorMat(merged.floorMaterial ?? {});
            (mats as THREE.Material[])[0] = newMat;
            (mats as THREE.Material[])[1] = newMat;
            _applyTexture(entry.mesh, merged.floorMaterial ?? {}, merged.floorPaving).catch(() => {});
        }
    }

    removeArea(id: string): void {
        const entry = this.areas.get(id);
        if (!entry) return;
        if (entry.mesh) {
            this.scene.remove(entry.mesh);
            entry.mesh.geometry.dispose();
            const mats = entry.mesh.material as THREE.Material[];
            if (Array.isArray(mats) && mats[0] !== _sideMat) mats[0].dispose();
        }
        this.areas.delete(id);
    }

    dispose(): void {
        this.areas.forEach((_, id) => this.removeArea(id));
        this.areas.clear();
    }
}
