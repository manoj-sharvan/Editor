import * as THREE from 'three';
import type { Item } from '../models/Item';
import { getSmartTexture } from '../engine/TextureManager';

const SCALE_FACTOR = 1000;
const sc = (v: number) => v / SCALE_FACTOR;

// ── Light keywords ──────────────────────────────────────────────────────────
const LIGHT_KEYWORDS = [
    '/lighting/', 'ceiling_lamps/',
    'light', 'lamp', 'bulb', 'chandelier', 'stalier',
    'pendant', 'sconce', 'lantern', 'spotlight',
    'downlight', 'candle', 'torch',
];

export class Asset3D {
    public container: THREE.Group;
    public item: Item;
    public lightPositions: { x: number; y: number; z: number }[] = [];

    private _lowModel:  THREE.Group | null = null;
    private _highModel: THREE.Group | null = null;
    private _proxy:     THREE.Mesh  | null = null;
    private baseSize = new THREE.Vector3(1, 1, 1);

    // ── Compat shims (used by Renderer3D / GizmoController) ─────────────────
    /** @deprecated use setLowModel */
    public get model(): THREE.Group | null { return this._highModel ?? this._lowModel; }
    /** @deprecated */
    public get placeholder(): THREE.Mesh | null { return this._proxy; }

    constructor(item: Item) {
        this.item = item;
        this.container = new THREE.Group();
        this.container.name = `Item_${item.id}`;
        this.container.userData = { id: item.id, type: 'asset' };

        this._showProxy();
        this.updateTransform();
    }

    // ── LOD API ──────────────────────────────────────────────────────────────

    /**
     * Replace proxy with the LOW-res GLB.
     * Forces container.visible = true — culling may have set it false
     * between addItem() and the async buffer arriving.
     */
    public setLowModel(model: THREE.Group): void {
        this._removeProxy();
        if (this._lowModel) this.container.remove(this._lowModel);

        this._lowModel = model;
        this._applyBaseSize(model);
        this._optimizeModel(model);
        this.container.add(model);

        // ✅ Always show immediately — culling might have hidden the container
        this.container.visible = true;
        // ✅ Always keep matrixAutoUpdate=true — required for TransformControls
        this.container.matrixAutoUpdate = true;

        this._detectLights(model);
        this.applyMaterials();
        this._syncScale();
        this.container.updateMatrixWorld(true);
    }

    /** Replace low-res GLB with the HIGH-res version. */
    public setHighModel(model: THREE.Group): void {
        if (this._lowModel) {
            this.container.remove(this._lowModel);
            this._lowModel = null;
        }
        this._removeProxy();
        if (this._highModel) this.container.remove(this._highModel);

        this._highModel = model;
        this._applyBaseSize(model);
        this._optimizeModel(model);
        this.container.add(model);

        this.container.visible = true;
        this.container.matrixAutoUpdate = true;

        this._detectLights(model);
        this.applyMaterials();
        this._syncScale();
        this.container.updateMatrixWorld(true);
    }

    /** Downgrade high → low (camera moved away). */
    public downgradeToLow(lowModel: THREE.Group): void {
        if (this._highModel) this.container.remove(this._highModel);
        this._lowModel = lowModel;
        this._applyBaseSize(lowModel);
        this.container.add(lowModel);
        this._syncScale();
        this.container.updateMatrixWorld(true);
    }

    /** @deprecated */
    public setModel(model: THREE.Group): void { this.setLowModel(model); }

    // ── Transform ────────────────────────────────────────────────────────────

    public updateTransform(): void {
        const props    = this.item.properties;
        const altitude = props?.altitude?.length ?? 0;
        this.container.position.set(
            sc(this.item.x ?? 0),
            sc(altitude),
            sc(this.item.y ?? 0),
        );
        this.container.rotation.y = -(this.item.rotation ?? 0);
        this.container.matrixAutoUpdate = true;
        this._syncScale();
        this.container.updateMatrixWorld(true);
    }

    private _syncScale(): void {
        const props  = this.item.properties;
        const width  = props?.width?.length  ?? 1000;
        const height = props?.height?.length ?? 1000;
        const depth  = props?.depth?.length  ?? 1000;
        const tW = sc(width), tH = sc(height), tD = sc(depth);

        const active = this._highModel ?? this._lowModel;
        if (active) {
            const sx = tW / (this.baseSize.x || 1);
            const sy = tH / (this.baseSize.y || 1);
            const sz = tD / (this.baseSize.z || 1);
            const fx = (this.item as any).flipX ? -1 : 1;
            const fz = (this.item as any).flipZ ? -1 : 1;
            active.scale.set(sx * fx, sy, sz * fz);
        } else if (this._proxy) {
            this._proxy.scale.set(tW, tH, tD);
            this._proxy.position.y = tH / 2;
        }
    }

    // ── Materials ─────────────────────────────────────────────────────────────

    public applyMaterials(): void {
        const active = this._highModel ?? this._lowModel;
        if (!active) return;
        const materials = this.item.materials;
        if (!materials) return;

        active.traverse((child: THREE.Object3D) => {
            if (!(child as THREE.Mesh).isMesh) return;
            const mesh = child as THREE.Mesh;
            if (!mesh.material) return;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((mat, idx) => {
                const config = materials[mat.name] || materials[child.name];
                if (!config) return;
                const m = mat.clone() as THREE.MeshStandardMaterial;
                if (config.color && 'color' in m) m.color.set(config.color);
                const rx = config.repeat?.[0] ?? 1;
                const ry = config.repeat?.[1] ?? 1;
                if (config.mapUrl) { m.map = getSmartTexture(config.mapUrl, rx, ry); m.needsUpdate = true; }
                if (Array.isArray(mesh.material)) mesh.material[idx] = m;
                else mesh.material = m;
            });
        });
    }

    // ── Dispose ──────────────────────────────────────────────────────────────

    public destroy(): void {
        this._removeProxy();
        this._disposeGroup(this._lowModel);
        this._disposeGroup(this._highModel);
        this._lowModel = null;
        this._highModel = null;
        this.lightPositions = [];
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    private _showProxy(): void {
        if (this._proxy) return;
        // Opaque box — clearly visible before the real model loads
        const geo = new THREE.BoxGeometry(1, 1, 1);
        const mat = new THREE.MeshStandardMaterial({ color: 0x4488ff, roughness: 0.8 });
        this._proxy = new THREE.Mesh(geo, mat);
        this._proxy.name = 'proxy';
        this.container.add(this._proxy);
    }

    private _removeProxy(): void {
        if (!this._proxy) return;
        this.container.remove(this._proxy);
        (this._proxy.material as THREE.Material).dispose();
        this._proxy.geometry.dispose();
        this._proxy = null;
    }

    private _applyBaseSize(model: THREE.Group): void {
        const bbox = new THREE.Box3();
        model.traverse(c => { if ((c as THREE.Mesh).isMesh) bbox.expandByObject(c); });
        if (bbox.isEmpty()) bbox.setFromObject(model);
        bbox.getSize(this.baseSize);
        const center = new THREE.Vector3();
        bbox.getCenter(center);
        model.position.set(-center.x, -bbox.min.y, -center.z);
    }

    /**
     * Performance optimizations for loaded models.
     *
     * castShadow=false   — Skips shadow-map passes for furniture (big win).
     * frustumCulled=true — Enables per-mesh GPU culling.
     *
     * ⚠️  We do NOT set child.raycast = noop.
     * THREE.Group has no geometry, so raycaster intersections can ONLY come
     * from child meshes. handleIntersection() walks .parent chain to find
     * userData.id, so any child hit resolves correctly to the container.
     * Disabling child raycasting breaks click-to-select after model loads.
     */
    private _optimizeModel(model: THREE.Group): void {
        model.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.castShadow    = false;
            mesh.receiveShadow = true;
            mesh.frustumCulled = true;
        });
    }

    private _detectLights(model: THREE.Group): void {
        this.lightPositions = [];
        const search = [
            this.item.name ?? '', (this.item.asset_urls?.GLB_File_URL ?? ''),
            (this.item as any).asset_urls?.SVG_URL ?? '',
            this.item.assetId ?? '', this.item.type ?? '',
        ].join('|').toLowerCase();
        const isLamp = LIGHT_KEYWORDS.some(kw => search.includes(kw));

        if (import.meta.env.DEV) {
            console.log(`[Asset3D] "${this.item.name ?? this.item.id}" → ${isLamp ? '💡 LIGHT' : 'mesh'}`);
        }

        model.traverse((child) => {
            if ((child as any).isLight) {
                const pos = new THREE.Vector3();
                child.getWorldPosition(pos);
                this.container.worldToLocal(pos);
                this.lightPositions.push({ x: pos.x, y: pos.y, z: pos.z });
                return;
            }
            if (isLamp) {
                const nm = child.name.toLowerCase();
                if (nm.includes('emissive') || nm.includes('bulb') || nm.includes('glow') || nm.includes('light')) {
                    const pos = new THREE.Vector3();
                    child.getWorldPosition(pos);
                    this.container.worldToLocal(pos);
                    this.lightPositions.push({ x: pos.x, y: pos.y, z: pos.z });
                    return;
                }
                const mesh = child as THREE.Mesh;
                if (mesh.isMesh) {
                    const mat = mesh.material as THREE.MeshStandardMaterial;
                    if (mat?.emissive && mat.emissiveIntensity > 0.1) {
                        const pos = new THREE.Vector3();
                        child.getWorldPosition(pos);
                        this.container.worldToLocal(pos);
                        this.lightPositions.push({ x: pos.x, y: pos.y, z: pos.z });
                    }
                }
            }
        });

        if (isLamp && this.lightPositions.length === 0) {
            const center = new THREE.Vector3();
            new THREE.Box3().setFromObject(model).getCenter(center);
            this.container.worldToLocal(center);
            this.lightPositions.push({ x: center.x, y: center.y, z: center.z });
        }
    }

    private _disposeGroup(group: THREE.Group | null): void {
        if (!group) return;
        this.container.remove(group);
        group.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.geometry?.dispose();
            (Array.isArray(mesh.material) ? mesh.material : [mesh.material])
                .forEach(m => (m as THREE.Material)?.dispose());
        });
    }
}
