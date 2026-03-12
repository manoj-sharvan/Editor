import * as THREE from 'three';
import { Asset3D } from './Asset3D';
import type { Item } from '../models/Item';
import { resourceCache } from '../scene/ResourceCache';
import type { AssetLightMeta } from '../../renderer/3d/components/LightingManager';

const DEBUG = import.meta.env.DEV;

// ⚡ Module-level variables for Zero-GC render-loop calculations
const _projScreenMatrix = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _sphere = new THREE.Sphere();

export class Renderer3D {
    private scene: THREE.Scene;
    private assets: Map<string, Asset3D> = new Map();
    private onSelect?: (id: string | null) => void;
    private onAssetChange?: () => void;

    constructor(scene: THREE.Scene, onSelect?: (id: string | null) => void, onAssetChange?: () => void) {
        this.scene = scene;
        this.onSelect = onSelect;
        this.onAssetChange = onAssetChange;
    }

    public getAsset(id: string) {
        return this.assets.get(id);
    }

    public async addItem(item: Item) {
        if (this.assets.has(item.id)) return;

        const asset = new Asset3D(item);
        this.assets.set(item.id, asset);
        this.scene.add(asset.container);

        asset.container.userData = { id: item.id, type: 'asset' };

        try {
            const source = (item as any).asset_urls?.GLB_File_URL || item.assetId || 'chair_01';
            const model = await resourceCache.loadAsset(source);
            asset.setModel(model);
            if (this.onAssetChange) this.onAssetChange();
        } catch (error) {
            if (DEBUG) console.error(`Failed to load asset for item ${item.id}:`, error);
        }
    }

    public removeItem(id: string) {
        const asset = this.assets.get(id);
        if (asset) {
            this.scene.remove(asset.container);
            asset.destroy();
            this.assets.delete(id);
            if (this.onAssetChange) this.onAssetChange();
        }
    }

    public handleIntersection(intersect: THREE.Intersection) {
        let obj: THREE.Object3D | null = intersect.object;
        while (obj && !obj.userData.id) {
            obj = obj.parent;
        }

        if (obj && obj.userData.type === 'asset' && this.onSelect) {
            this.onSelect(obj.userData.id);
            return true;
        }
        return false;
    }

    public updateItem(id: string, item: Item) {
        const asset = this.assets.get(id);
        if (asset) {
            asset.item = item;
            asset.updateTransform();
            asset.applyMaterials();
        }
    }

    public sync(items: Item[]) {
        const currentIds = new Set(items.map(i => i.id));

        for (const id of this.assets.keys()) {
            if (!currentIds.has(id)) {
                this.removeItem(id);
            }
        }

        for (const item of items) {
            if (this.assets.has(item.id)) {
                this.updateItem(item.id, item);
            } else {
                this.addItem(item);
            }
        }
    }

    /**
     * ⚡ Frustum & Distance Culling (LOD)
     * Performs an ultra-fast math check to HIDE heavy poly assets if they are either:
     * 1. Further than maxDistance meters away
     * 2. Actually behind the camera or off-screen
     */
    public updateCulling(camera: THREE.Camera, maxDistanceSq: number, maxDistanceBehindSq: number, selectedId: string | null) {
        // Pre-calculate the camera's current viewing box (Frustum) handling FOV exactly
        _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projScreenMatrix);

        for (const [id, asset] of this.assets.entries()) {
            // Never hide the item the user is actively editing
            if (id === selectedId) {
                asset.container.visible = true;
                continue;
            }

            // 1. Math Check: Is it too far away?
            const distSq = camera.position.distanceToSquared(asset.container.position);
            if (distSq > maxDistanceSq) {
                asset.container.visible = false;
                continue; // Skip calculating Frustum if it's already far
            }

            // 2. Math Check: Is it actually in front of the camera or behind it?
            // Estimate a generous radius from item properties (so objects don't pop out when half-hidden)
            let radius = 1; // Default fallback radius (1 meter)
            if (asset.item?.properties) {
                const props = asset.item.properties;
                const w = (props.width?.length || 1000) / 1000;
                const h = (props.height?.length || 1000) / 1000;
                const d = (props.depth?.length || 1000) / 1000;
                radius = Math.max(w, h, d); // Add generous padding
            }

            _sphere.set(asset.container.position, radius);
            const inFrustum = _frustum.intersectsSphere(_sphere);

            if (inFrustum) {
                asset.container.visible = true;
            } else {
                // Not in frustum (behind camera). Keep visible if within the Behind-Camera Buffer
                asset.container.visible = distSq <= maxDistanceBehindSq;
            }
        }
    }

    /** Returns serializable light metadata (no THREE objects) */
    public getAllLightMetas(): AssetLightMeta[] {
        const _pos = new THREE.Vector3();
        const metas: AssetLightMeta[] = [];

        for (const [itemId, asset] of this.assets.entries()) {
            for (let i = 0; i < asset.lightPositions.length; i++) {
                const lp = asset.lightPositions[i];
                // Compute world position from container transform + local offset
                _pos.set(lp.x, lp.y, lp.z);
                asset.container.localToWorld(_pos);
                metas.push({ id: itemId, nodeIndex: i, x: _pos.x, y: _pos.y, z: _pos.z });
            }
        }
        return metas;
    }

    public destroy() {
        for (const id of this.assets.keys()) {
            this.removeItem(id);
        }
        this.assets.clear();
    }
}
