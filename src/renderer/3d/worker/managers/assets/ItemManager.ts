import * as THREE from 'three';
import { workerAssetCache } from '../common/WorkerAssetCache';
import { applyItemMaterialOverrides  } from '../common/MaterialUtils';
import { sc, addGlobalEdges } from '../common/Utils';
import type { WireItem, WireEntityUpdate } from '../../protocol';

const LOD_PROXY_DIST = 12;  // metres
const LOD_HIDE_DIST = 45;   // metres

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
        this.items.forEach(lod => lod.update(camera));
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

        workerAssetCache.load(data.glbUrl).then((model: THREE.Object3D) => {
            if (this.items.get(data.id) !== lod) return;
            lod.remove(placeholder);
            phGeo.dispose();
            phMat.dispose();
            this._attachLODLevels(lod, model, data);
            
            // Add global edges to the base detail level
            if (lod.levels.length > 0) {
               addGlobalEdges(lod.levels[0].object , false);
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

    private _attachLODLevels(lod: THREE.LOD, model: THREE.Object3D, data: WireItem): void {
        const sc_ = (mm: number) => mm / 1000;

        const tW = Math.max(sc_(data.itemWidth), 0.001);
        const tD = Math.max(sc_(data.itemDepth), 0.001);
        const tH = Math.max(sc_(data.itemHeight), 0.001);

        model.scale.set(1, 1, 1);
        model.position.set(0, 0, 0);
        model.updateMatrixWorld(true);

        const bbox = new THREE.Box3().setFromObject(model);
        if (bbox.isEmpty()) bbox.setFromObject(model);

        const size = new THREE.Vector3(); bbox.getSize(size);
        const center = new THREE.Vector3(); bbox.getCenter(center);

        model.userData.rawSize = size.clone();
        model.userData.rawCenter = center.clone();
        model.userData.rawMinY = bbox.min.y;

        // ── Deep-clone model + materials per-instance ──────────────────────
        // WorkerAssetCache returns the SAME Object3D for the same URL.
        // If we add it directly, all items with the same GLB share material
        // instances — a material change on item A immediately corrupts item B.
        // We clone the hierarchy and clone every material so each LOD level
        // owns independent material instances.
        const cloned = model.clone(true);     // clone geometry refs (shared is fine)
        cloned.userData = { ...model.userData }; // preserve rawSize / rawCenter

        // Recompute bbox on clone (clone resets transforms)
        cloned.scale.set(1, 1, 1);
        cloned.position.set(0, 0, 0);
        cloned.updateMatrixWorld(true);

        // Use the already-computed bbox/size from the original
        cloned.traverse(obj => {
            const m = obj as THREE.Mesh;
            if (!m.isMesh) return;
            // Clone material(s) so this instance owns them exclusively
            if (Array.isArray(m.material)) {
                m.material = m.material.map((mat: THREE.Material) => mat.clone());
            } else if (m.material) {
                m.material = (m.material as THREE.Material).clone();
            }
            m.castShadow = true;
            m.receiveShadow = true;
        });

        const sx = size.x > 0.0001 ? tW / size.x : 1;
        const sy = size.y > 0.0001 ? tH / size.y : 1;
        const sz = size.z > 0.0001 ? tD / size.z : 1;

        cloned.scale.set(sx, sy, sz);
        cloned.position.set(-center.x * sx, -bbox.min.y * sy, -center.z * sz);
        cloned.userData.rawSize = size.clone();
        cloned.userData.rawCenter = center.clone();
        cloned.userData.rawMinY = bbox.min.y;

        lod.addLevel(cloned, 0);

        const proxyGeo = new THREE.BoxGeometry(tW, tH, tD);
        const proxyMat = new THREE.MeshStandardMaterial({ color: 0xc8b89a, roughness: 0.9 });
        const proxy = new THREE.Mesh(proxyGeo, proxyMat);
        proxy.position.set(0, tH / 2, 0);
        lod.addLevel(proxy, LOD_PROXY_DIST);

        lod.addLevel(new THREE.Object3D(), LOD_HIDE_DIST);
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
                }
            }

            if (lod.levels.length > 1) {
                const proxy = lod.levels[1].object as THREE.Mesh;
                if (proxy.geometry) proxy.geometry.dispose();
                proxy.geometry = new THREE.BoxGeometry(tW, tH, tD);
                proxy.position.set(0, tH / 2, 0);
            }

            // Also update hover/select box helpers if this item is currently selected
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
        this.disposeObject(lod);
        this.items.delete(id);
    }

    dispose(): void {
        this.items.forEach(lod => {
            this.scene.remove(lod);
            lod.levels.forEach(({ object }) => this.disposeObject(object));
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

