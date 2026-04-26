import * as THREE from 'three';
import { workerAssetCache } from '../common/WorkerAssetCache';
import { applyItemMaterialOverrides  } from '../common/MaterialUtils';
import { sc, addGlobalEdges } from '../common/Utils';
import type { WireItem, WireEntityUpdate } from '../../protocol';

const LOD_PROXY_DIST = 12;  // metres — switch to proxy box when no LOD1
const LOD_HIDE_DIST = 45;   // metres — hide entirely beyond this distance

// Pre-allocated reusable helpers to avoid GC pressure in hot paths
const _tempBox = new THREE.Box3();
const _tempSize = new THREE.Vector3();
const _tempCenter = new THREE.Vector3();

export class ItemManager {
    private items = new Map<string, THREE.LOD>();
    private _hoverItemId: string | null = null;
    private _selectItemId: string | null = null;
    private _hoverBoxHelper = new THREE.BoxHelper(new THREE.Object3D(), 0x6dff6d);
    private _selectBoxHelper = new THREE.BoxHelper(new THREE.Object3D(), 0x00cc44);

    private readonly scene: THREE.Scene;

    constructor(scene: THREE.Scene) {
        this.scene = scene;
        [this._hoverBoxHelper, this._selectBoxHelper].forEach(bh => {
            bh.visible = false;
            const mat = bh.material as THREE.LineBasicMaterial;
            mat.depthTest = false;
            mat.transparent = true;
            mat.opacity = 0.8;
            bh.frustumCulled = false;
            bh.renderOrder = 999;
            this.scene.add(bh);
        });
    }

    getItems(): Map<string, THREE.LOD> {
        return this.items;
    }

    updateLOD(camera: THREE.Camera): void {
        // THREE.LOD.update() is cheap (just sets visibility flags based on distance)
        // but creating iterators has overhead — forEach is fine here
        this.items.forEach(lod => {
            if (lod.visible) lod.update(camera);
        });
    }

    setItemHover(itemId: string | null): void {
        this._hoverItemId = itemId;
        if (itemId && itemId !== this._selectItemId) {
            const lod = this.items.get(itemId);
            if (lod) {
                lod.updateMatrixWorld(true);
                this._hoverBoxHelper.setFromObject(lod);
                this._hoverBoxHelper.visible = true;
                return;
            }
        }
        this._hoverBoxHelper.visible = false;
    }

    setItemSelected(itemId: string | null): void {
        this._selectItemId = itemId;
        if (this._hoverItemId === itemId) {
            this._hoverBoxHelper.visible = false;
        }

        if (itemId) {
            const lod = this.items.get(itemId);
            if (lod) {
                lod.updateMatrixWorld(true);
                this._selectBoxHelper.setFromObject(lod);
                this._selectBoxHelper.visible = true;
                return;
            }
        }
        this._selectBoxHelper.visible = false;
    }

    getItemWorldPos(itemId: string): THREE.Vector3 | null {
        const lod = this.items.get(itemId);
        if (!lod) return null;
        return lod.position.clone();
    }

    setItemPosition(itemId: string, x: number, y: number, z: number): void {
        const lod = this.items.get(itemId);
        if (!lod) return;
        lod.position.set(x, y, z);
        if (this._selectItemId === itemId) this._selectBoxHelper.update();
        if (this._hoverItemId === itemId) this._hoverBoxHelper.update();
    }

    setItemRotationY(itemId: string, radY: number): void {
        const lod = this.items.get(itemId);
        if (!lod) return;
        lod.rotation.y = radY;
        if (this._selectItemId === itemId) this._selectBoxHelper.update();
        if (this._hoverItemId === itemId) this._hoverBoxHelper.update();
    }

    /** Set full 3-axis rotation (rx=pitch, ry=yaw, rz=roll) in radians.
     *  Used by gizmo X and Z axis rotation handles. */
    setItemRotation(itemId: string, rx: number, ry: number, rz: number): void {
        const lod = this.items.get(itemId);
        if (!lod) return;
        lod.rotation.set(rx, ry, rz);
        if (this._selectItemId === itemId) this._selectBoxHelper.update();
        if (this._hoverItemId === itemId) this._hoverBoxHelper.update();
    }

    addItem(data: WireItem): void {
        this.removeItem(data.id);
        if (!data.glbUrl || !data.visible) return;

        const sc_ = (mm: number) => mm / 1000;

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
        placeholder.position.set(0, H / 2, 0);
        placeholder.name = 'item-placeholder';

        const lod = new THREE.LOD();
        lod.name = `item-${data.id}`;
        lod.position.set(data.position[0], data.position[1] + sc(data.layerAltitude ?? 0), data.position[2]);
        lod.rotation.set(data.rotation[0], data.rotation[1], data.rotation[2]);
        lod.scale.set(data.scale[0], data.scale[1], data.scale[2]);
        lod.userData = { ...data };
        // ✅ Disable frustum culling on the LOD container itself — THREE.LOD's bounding
        // sphere is often empty until GLB loads, causing premature culling during the
        // placeholder phase and abrupt pop-in when cameras orbit near items.
        lod.frustumCulled = false;
        lod.add(placeholder);

        this.scene.add(lod);
        this.items.set(data.id, lod);

        // Synchronize highlight state if this item was already selected/hovered
        if (this._selectItemId === data.id) {
            lod.updateMatrixWorld(true);
            this._selectBoxHelper.setFromObject(lod);
            this._selectBoxHelper.visible = true;
            this._selectBoxHelper.update();
        }
        if (this._hoverItemId === data.id) {
            lod.updateMatrixWorld(true);
            this._hoverBoxHelper.setFromObject(lod);
            this._hoverBoxHelper.visible = true;
            this._hoverBoxHelper.update();
        }

        if (!data.glbUrl) return;

        const baseUrl = data.glbUrl;
        const lod0Url = baseUrl.replace(/\.glb$/, '_LOD0.glb');
        const lod1Url = baseUrl.replace(/\.glb$/, '_LOD1.glb');

        const loadLOD0 = workerAssetCache.load(lod0Url).catch(() => workerAssetCache.load(baseUrl));
        const loadLOD1 = workerAssetCache.load(lod1Url).catch(() => null);

        Promise.all([loadLOD0, loadLOD1]).then(([lod0, lod1]) => {
            if (this.items.get(data.id) !== lod) return;
            
            lod.remove(placeholder);
            phGeo.dispose();
            phMat.dispose();

            if (!lod0) return;

            this._attachLODLevels(lod, lod0, lod1, data);
            
            // Add global edges to the base detail level (LOD0)
            if (lod.levels.length > 0) {
               addGlobalEdges(lod.levels[0].object, false);
            }

            // Apply persisted material overrides to the VISIBLE clone (not the cache original)
            if (data.materials && Object.keys(data.materials).length > 0) {
                const glbRoot = lod.levels[0]?.object;
                if (glbRoot) applyItemMaterialOverrides(glbRoot, data.materials);
            }
        }).catch((err: any) => {
            console.error('[ItemManager] Item GLB failed:', data.glbUrl, err);
        });
    }

    private _attachLODLevels(lod: THREE.LOD, lod0: THREE.Object3D, lod1: THREE.Object3D | null, data: WireItem): void {
        const sc_ = (mm: number) => mm / 1000;

        const tW = Math.max(sc_(data.itemWidth), 0.001);
        const tD = Math.max(sc_(data.itemDepth), 0.001);
        const tH = Math.max(sc_(data.itemHeight), 0.001);

        lod0.scale.set(1, 1, 1);
        lod0.position.set(0, 0, 0);
        lod0.updateMatrixWorld(true);

        // Use pre-allocated helpers to avoid GC pressure when many items load simultaneously
        _tempBox.setFromObject(lod0);
        if (_tempBox.isEmpty()) _tempBox.expandByObject(lod0);

        _tempBox.getSize(_tempSize);
        _tempBox.getCenter(_tempCenter);
        const minY = _tempBox.min.y;

        // ✅ Store raw bbox on lod0 *before* cloning — used by updateItem for rescaling
        lod0.userData.rawSize = _tempSize.clone();
        lod0.userData.rawCenter = _tempCenter.clone();
        lod0.userData.rawMinY = minY;

        const sx = _tempSize.x > 0.0001 ? tW / _tempSize.x : 1;
        const sy = _tempSize.y > 0.0001 ? tH / _tempSize.y : 1;
        const sz = _tempSize.z > 0.0001 ? tD / _tempSize.z : 1;

        // ── LOD0: High Detail ──────────────────────────────────────────────
        const cloned0 = lod0.clone(true);
        cloned0.userData = { ...lod0.userData };
        cloned0.scale.set(sx, sy, sz);
        cloned0.position.set(-_tempCenter.x * sx, -minY * sy, -_tempCenter.z * sz);
        cloned0.frustumCulled = false;
        
        cloned0.traverse(obj => {
            const m = obj as THREE.Mesh;
            if (m.isMesh) {
                if (Array.isArray(m.material)) m.material = m.material.map(mat => mat.clone());
                else if (m.material) m.material = (m.material as THREE.Material).clone();
                m.castShadow = true; m.receiveShadow = true;
            }
        });
        lod.addLevel(cloned0, 0);

        // ── LOD1: Medium Detail (if available) ──────────────────────────────
        if (lod1) {
            const cloned1 = lod1.clone(true);
            cloned1.scale.set(sx, sy, sz);
            cloned1.position.set(-_tempCenter.x * sx, -minY * sy, -_tempCenter.z * sz);
            cloned1.frustumCulled = false;
            cloned1.traverse(obj => {
                const m = obj as THREE.Mesh;
                if (m.isMesh) {
                    // ✅ Also clone LOD1 materials to prevent shared material state
                    if (Array.isArray(m.material)) m.material = m.material.map(mat => mat.clone());
                    else if (m.material) m.material = (m.material as THREE.Material).clone();
                    m.castShadow = true; m.receiveShadow = true;
                }
            });
            lod.addLevel(cloned1, 8); // Switch to LOD1 at 8m
        }

        // ── Proxy: Cheap box fallback at distance ─────────────────────────
        const proxyGeo = new THREE.BoxGeometry(tW, tH, tD);
        const proxyMat = new THREE.MeshStandardMaterial({ color: 0xc8b89a, roughness: 0.9 });
        const proxy = new THREE.Mesh(proxyGeo, proxyMat);
        proxy.position.set(0, tH / 2, 0);
        proxy.castShadow = false; // proxies don't need to cast shadows
        proxy.receiveShadow = true;
        // ✅ Record level index of the proxy so updateItem can find it regardless of LOD1
        const proxyLevelDist = lod1 ? 24 : LOD_PROXY_DIST;
        lod.addLevel(proxy, proxyLevelDist);

        lod.addLevel(new THREE.Object3D(), LOD_HIDE_DIST);

        // ✅ Store how many levels precede the proxy (used by updateItem)
        lod.userData._proxyLevelIndex = lod.levels.length - 2; // proxy is second-to-last
    }

    updateItem(update: WireEntityUpdate): void {
        const lod = this.items.get(update.id);
        if (!lod) return;
        const ch = update.changes as Partial<WireItem>;

        if (ch.position) lod.position.set(ch.position[0], ch.position[1] + sc(ch.layerAltitude ?? (lod.userData.layerAltitude as number ?? 0)), ch.position[2]);
        else if (ch.layerAltitude !== undefined) lod.position.y = (lod.userData.position as number[])[1] + sc(ch.layerAltitude);
        if (ch.rotation) lod.rotation.set(ch.rotation[0], ch.rotation[1], ch.rotation[2]);
        if (ch.scale) lod.scale.set(ch.scale[0], ch.scale[1], ch.scale[2]);
        if (ch.visible !== undefined) lod.visible = ch.visible;
        Object.assign(lod.userData, ch);

        // Apply material overrides when materials change
        if (ch.materials && lod.levels.length > 0) {
            const model = lod.levels[0].object;
            applyItemMaterialOverrides(model, ch.materials);
        }

        if (ch.itemWidth !== undefined || ch.itemHeight !== undefined || ch.itemDepth !== undefined) {
            const data = lod.userData as WireItem;
            const sc_ = (mm: number) => mm / 1000;
            const tW = Math.max(sc_(data.itemWidth), 0.001);
            const tD = Math.max(sc_(data.itemDepth), 0.001);
            const tH = Math.max(sc_(data.itemHeight), 0.001);

            // ✅ Rescale LOD0 (and LOD1 if present) using stored raw bbox data
            if (lod.levels.length > 0) {
                const model = lod.levels[0].object;
                const size = model.userData.rawSize as THREE.Vector3 | undefined;
                const center = model.userData.rawCenter as THREE.Vector3 | undefined;
                const minY = model.userData.rawMinY as number | undefined;

                if (size && center && minY !== undefined) {
                    const sx = size.x > 0.0001 ? tW / size.x : 1;
                    const sy = size.y > 0.0001 ? tH / size.y : 1;
                    const sz = size.z > 0.0001 ? tD / size.z : 1;

                    model.scale.set(sx, sy, sz);
                    model.position.set(-center.x * sx, -minY * sy, -center.z * sz);

                    // Also rescale LOD1 if it exists (same scale factors, shares bbox)
                    if (lod.levels.length > 1 && lod.userData._proxyLevelIndex > 1) {
                        const lod1model = lod.levels[1].object;
                        lod1model.scale.set(sx, sy, sz);
                        lod1model.position.set(-center.x * sx, -minY * sy, -center.z * sz);
                    }
                }
            }

            // ✅ Find proxy using stored index — not a hardcoded level[1] which breaks with LOD1
            const proxyIdx = lod.userData._proxyLevelIndex as number | undefined;
            if (proxyIdx !== undefined && lod.levels[proxyIdx]) {
                const proxy = lod.levels[proxyIdx].object as THREE.Mesh;
                if (proxy.geometry) proxy.geometry.dispose();
                proxy.geometry = new THREE.BoxGeometry(tW, tH, tD);
                proxy.position.set(0, tH / 2, 0);
            }

            if (this._selectItemId === update.id) this._selectBoxHelper.update();
            if (this._hoverItemId === update.id) this._hoverBoxHelper.update();
        }

        // Apply material overrides
        // if (ch.materials !== undefined && lod.levels.length > 0) {
        //     const glbRoot = lod.levels[0]?.object;
        //     if (glbRoot && ch.materials) {
        //         applyWireMaterialOverrides(glbRoot, ch.materials);
        //     }
        // }
        // NOTE: material overrides are already applied above via applyItemMaterialOverrides
        // at line ~255. The duplicate applyWireMaterialOverrides call here has been removed
        // to avoid redundant full-tree traversal on every material update.

    }

    removeItem(id: string): void {
        const lod = this.items.get(id);
        if (!lod) return;
        this.scene.remove(lod);
        // ✅ Dispose each LOD level explicitly (LOD container traverse misses child level objects)
        lod.levels.forEach(({ object }) => this.disposeObject(object));
        this.items.delete(id);
    }

    dispose(): void {
        this.items.forEach(lod => {
            this.scene.remove(lod);
            lod.levels.forEach(({ object }) => this.disposeObject(object));
            lod.levels.length = 0;
        });
        this.items.clear();
        this._hoverItemId = null;
        this._selectItemId = null;
        this._hoverBoxHelper.visible = false;
        this._selectBoxHelper.visible = false;
    }

    disposeObject(obj: THREE.Object3D): void {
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
}

