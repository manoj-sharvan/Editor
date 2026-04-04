import * as THREE from 'three';
import { workerAssetCache } from '../common/WorkerAssetCache';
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

    addItem(data: WireItem): void {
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
        lod.position.set(data.position[0], data.position[1], data.position[2]);
        lod.rotation.set(data.rotation[0], data.rotation[1], data.rotation[2]);
        lod.scale.set(data.scale[0], data.scale[1], data.scale[2]);
        lod.userData = { ...data };
        lod.add(placeholder);

        this.scene.add(lod);
        this.items.set(data.id, lod);

        workerAssetCache.load(data.glbUrl).then((model: THREE.Object3D) => {
            if (this.items.get(data.id) !== lod) return;
            lod.remove(placeholder);
            phGeo.dispose();
            phMat.dispose();
            this._attachLODLevels(lod, model, data);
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

        const sx = size.x > 0.0001 ? tW / size.x : 1;
        const sy = size.y > 0.0001 ? tH / size.y : 1;
        const sz = size.z > 0.0001 ? tD / size.z : 1;

        model.scale.set(sx, sy, sz);
        model.position.set(-center.x * sx, -bbox.min.y * sy, -center.z * sz);

        model.traverse(obj => {
            const m = obj as THREE.Mesh;
            if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
        });
        lod.addLevel(model, 0);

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

        if (ch.position) lod.position.set(ch.position[0], ch.position[1], ch.position[2]);
        if (ch.rotation) lod.rotation.set(ch.rotation[0], ch.rotation[1], ch.rotation[2]);
        if (ch.scale) lod.scale.set(ch.scale[0], ch.scale[1], ch.scale[2]);
        if (ch.visible !== undefined) lod.visible = ch.visible;
        Object.assign(lod.userData, ch);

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
    }

    removeItem(id: string): void {
        const lod = this.items.get(id);
        if (!lod) return;
        this.scene.remove(lod);
        lod.levels.forEach(({ object }) => this.disposeObject(object));
        this.items.delete(id);
    }

    dispose(): void {
        this.items.forEach(lod => {
            this.scene.remove(lod);
            lod.levels.forEach(({ object }) => this.disposeObject(object));
        });
        this.items.clear();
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

