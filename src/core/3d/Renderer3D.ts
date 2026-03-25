/**
 * Renderer3D.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Manages all 3D scene items with:
 *  • Proxy-first rendering (instant)
 *  • Priority stream queue (distance-based)
 *  • LOD swapping: proxy → low → high → downgrade on move-away
 *  • Frustum + distance culling every frame (~0 cost)
 *
 * FLOW PER ITEM:
 *  1. addItem()    → show proxy box instantly, register in LOD manager
 *  2. stream queue → fetch LOW GLB at priority 1–3 based on distance
 *  3. _onBuffer()  → parse → call asset.setLowModel()
 *  4. useFrame     → updateLOD(camera):
 *       if near AND high ready → asset.setHighModel()
 *       if far  AND high shown → asset.downgradeToLow()
 *  5. removeItem() → dispose + unregister
 *
 * RULES:
 *  ✅ No React, no hooks
 *  ✅ No allocations inside update loop (pre-allocated vectors)
 *  ✅ Global singletons (resourceCache, assetStreamQueue, assetLODManager)
 *    handle dedup + cache — Renderer3D only orchestrates
 */

import * as THREE from 'three';
import { Asset3D } from './Asset3D';
import type { Item } from '../models/Item';
import { resourceCache }   from '../scene/ResourceCache';
import { assetStreamQueue, type LoadPriority } from '../scene/AssetStreamQueue';
import { assetLODManager, LOD_NEAR_M } from '../scene/AssetLODManager';
import type { AssetLightMeta } from '../../renderer/3d/components/LightingManager';

const DEBUG = import.meta.env.DEV;

// ── Pre-allocated Zero-GC helpers ──────────────────────────────────────────
const _projMat  = new THREE.Matrix4();
const _frustum  = new THREE.Frustum();
const _sphere   = new THREE.Sphere();
const _itemPos  = new THREE.Vector3();

// Distance thresholds for culling (in metres)
const CULL_FAR_WALK  = 80;
const CULL_FAR_EDIT  = 200;
const CULL_BACK_WALK = 20;
const CULL_BACK_EDIT = 80;

export class Renderer3D {
    private scene:         THREE.Scene;
    private assets:        Map<string, Asset3D> = new Map();
    private onSelect?:     (id: string | null) => void;
    private onAssetChange?: () => void;

    // Cached LOW-res group per source URL for instant downgrade (no re-parse)
    private lowModelCache = new Map<string, THREE.Group>();

    constructor(
        scene:          THREE.Scene,
        onSelect?:      (id: string | null) => void,
        onAssetChange?: () => void,
    ) {
        this.scene         = scene;
        this.onSelect      = onSelect;
        this.onAssetChange = onAssetChange;

        // Wire stream queue → parse → apply
        assetStreamQueue.setup(
            (key, _url, buffer) => this._onBuffer(key, buffer),
            (key, url,  err)    => {
                if (DEBUG) console.error(`[Renderer3D] ❌ Stream failed for ${key}:`, url, err);
            },
        );
    }

    // ── Public API ─────────────────────────────────────────────────────────

    public getAsset(id: string): Asset3D | undefined {
        return this.assets.get(id);
    }

    /**
     * Add a new item — shows proxy instantly, queues GLB load.
     */
    public addItem(item: Item): void {
        if (this.assets.has(item.id)) return;

        const asset = new Asset3D(item);
        this.assets.set(item.id, asset);
        this.scene.add(asset.container);

        const source = (item as any).asset_urls?.GLB_File_URL || item.assetId || 'chair_01';

        // Register LOD state — for now single-URL assets use same URL for low+high
        // When you have CDN-split LODs, pass lowUrl/highUrl separately here.
        assetLODManager.register(item.id, source, source);

        // If already in memory cache → apply immediately, no queue
        const cached = resourceCache.cloneFromCache(source);
        if (cached) {
            asset.setLowModel(cached);
            assetLODManager.markLowLoaded(item.id);
            assetLODManager.markHighLoaded(item.id);
            assetStreamQueue.markDone(item.id);
            this.onAssetChange?.();
            return;
        }

        // Queue at NORMAL priority — updateLOD() will raise priority each frame
        assetStreamQueue.enqueue({ key: item.id, url: resourceCache.resolveUrl(source), priority: 3 });
    }

    /**
     * Remove an item — disposes meshes, unregisters from queue + LOD.
     */
    public removeItem(id: string): void {
        const asset = this.assets.get(id);
        if (!asset) return;

        this.scene.remove(asset.container);
        asset.destroy();
        this.assets.delete(id);
        assetLODManager.unregister(id);
        assetStreamQueue.cancel(id);
        this.onAssetChange?.();
    }

    /**
     * Sync items array — add missing, remove stale, update existing.
     */
    public sync(items: Item[]): void {
        const nextIds = new Set(items.map(i => i.id));

        for (const id of this.assets.keys()) {
            if (!nextIds.has(id)) this.removeItem(id);
        }
        for (const item of items) {
            if (this.assets.has(item.id)) {
                this.updateItem(item.id, item);
            } else {
                this.addItem(item);
            }
        }
    }

    public updateItem(id: string, item: Item): void {
        const asset = this.assets.get(id);
        if (!asset) return;
        asset.item = item;
        asset.updateTransform();
        asset.applyMaterials();
    }

    public handleIntersection(intersect: THREE.Intersection): boolean {
        let obj: THREE.Object3D | null = intersect.object;
        while (obj && !obj.userData.id) obj = obj.parent;
        if (obj?.userData.type === 'asset' && this.onSelect) {
            this.onSelect(obj.userData.id);
            return true;
        }
        return false;
    }

    // ── Per-frame updates ──────────────────────────────────────────────────

    /**
     * Called every frame inside useFrame.
     * Handles both:
     *  • Frustum + distance culling
     *  • LOD-based stream priority updates + model swaps
     *
     * @param mode  'WALK' or 'EDIT' — changes cull distances
     * @param selectedId  Never cull the selected item
     */
    public updateCulling(
        camera: THREE.Camera,
        _maxDistanceSq:       number,     // kept for backward compat — derived from mode
        _maxDistanceBehindSq: number,
        selectedId:          string | null,
        mode:                string = 'EDIT',
    ): void {
        _projMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projMat);

        const farM  = mode === 'WALK' ? CULL_FAR_WALK  : CULL_FAR_EDIT;
        const backM = mode === 'WALK' ? CULL_BACK_WALK : CULL_BACK_EDIT;

        for (const [id, asset] of this.assets) {
            // ── Selected item: always visible ──────────────────────────────
            if (id === selectedId) {
                asset.container.visible = true;
                // Still update stream priority so high LOD loads faster
                this._updateStreamPriority(id, asset, camera);
                continue;
            }

            // ── Distance check ─────────────────────────────────────────────
            _itemPos.copy(asset.container.position);
            const distSq = camera.position.distanceToSquared(_itemPos);

            if (distSq > farM * farM) {
                asset.container.visible = false;
                continue;
            }

            // ── Frustum check ──────────────────────────────────────────────
            let radius = 1;
            const props = asset.item?.properties;
            if (props) {
                radius = Math.max(
                    (props.width?.length  ?? 1000) / 1000,
                    (props.height?.length ?? 1000) / 1000,
                    (props.depth?.length  ?? 1000) / 1000,
                );
            }
            _sphere.set(_itemPos, radius);
            const inFrustum = _frustum.intersectsSphere(_sphere);

            if (inFrustum) {
                asset.container.visible = true;
                this._updateStreamPriority(id, asset, camera);
            } else {
                const distM = Math.sqrt(distSq);
                asset.container.visible = distM <= backM;
            }
        }
    }

    // ── Light metadata ─────────────────────────────────────────────────────

    public getAllLightMetas(): AssetLightMeta[] {
        const _pos  = new THREE.Vector3();
        const metas: AssetLightMeta[] = [];
        for (const [itemId, asset] of this.assets) {
            for (let i = 0; i < asset.lightPositions.length; i++) {
                const lp = asset.lightPositions[i];
                _pos.set(lp.x, lp.y, lp.z);
                asset.container.localToWorld(_pos);
                metas.push({ id: itemId, nodeIndex: i, x: _pos.x, y: _pos.y, z: _pos.z });
            }
        }
        return metas;
    }

    public destroy(): void {
        for (const id of this.assets.keys()) this.removeItem(id);
        this.assets.clear();
        this.lowModelCache.clear();
        assetStreamQueue.cancelAll();
    }

    // ── Private: stream priority + LOD swap ───────────────────────────────

    private _updateStreamPriority(id: string, asset: Asset3D, camera: THREE.Camera): void {
        const state = assetLODManager.getState(id);
        if (!state) return;

        const distM = camera.position.distanceTo(asset.container.position);
        const { low: lowPrio, high: highPrio } = assetLODManager.getPriorities(distM);

        // --- LOW LOD ---
        if (!state.lowLoaded) {
            const lowUrl  = assetLODManager.getLowUrl(id);
            if (lowUrl) {
                assetStreamQueue.enqueue({
                    key:      id,
                    url:      resourceCache.resolveUrl(lowUrl),
                    priority: lowPrio as LoadPriority,
                });
            }
        }

        // --- HIGH LOD: only queue if close and low already showing ---
        if (state.lowLoaded && !state.highLoaded && distM < LOD_NEAR_M) {
            const highUrl = assetLODManager.getHighUrl(id);
            if (highUrl && highUrl !== assetLODManager.getLowUrl(id)) {
                // Different high URL — this is a true split-LOD asset
                assetStreamQueue.enqueue({
                    key:      `${id}_high`,
                    url:      resourceCache.resolveUrl(highUrl),
                    priority: highPrio as LoadPriority,
                });
            }
        }

        // --- LOD swap decision ---
        const targetLOD = assetLODManager.computeTargetLOD(id, distM);
        const curLOD    = state.currentLOD;

        if (targetLOD === 2 && curLOD < 2 && state.highLoaded) {
            // Upgrade to high
            const highSrc = assetLODManager.getHighUrl(id)!;
            const high    = resourceCache.cloneFromCache(highSrc);
            if (high) {
                asset.setHighModel(high);
                assetLODManager.setCurrentLOD(id, 2);
                this.onAssetChange?.();
            }
        } else if (targetLOD < 2 && curLOD === 2 && state.lowLoaded) {
            // Downgrade to low (moved away from camera)
            const lowSrc = assetLODManager.getLowUrl(id)!;
            const low    = resourceCache.cloneFromCache(lowSrc);
            if (low) {
                asset.downgradeToLow(low);
                assetLODManager.setCurrentLOD(id, 1);
            }
        }
    }

    /**
     * Called by AssetStreamQueue when a buffer has been fetched.
     * Parse → cache → apply to asset.
     */
    private async _onBuffer(key: string, buffer: ArrayBuffer): Promise<void> {
        const isHigh  = key.endsWith('_high');
        const itemId  = isHigh ? key.slice(0, -5) : key;
        const asset   = this.assets.get(itemId);
        if (!asset) return;

        const state = assetLODManager.getState(itemId);
        if (!state) return;

        const source = isHigh
            ? assetLODManager.getHighUrl(itemId)
            : assetLODManager.getLowUrl(itemId);
        if (!source) return;

        try {
            const model = await resourceCache.parseFromBuffer(source, buffer);

            if (isHigh) {
                assetLODManager.markHighLoaded(itemId);
                // Always apply high-LOD when it arrives
                // The asset itself forces visible=true inside setHighModel
                asset.setHighModel(model);
                assetLODManager.setCurrentLOD(itemId, 2);
            } else {
                assetLODManager.markLowLoaded(itemId);
                // Cache a clone for LOD downgrade later
                this.lowModelCache.set(source, model.clone(true));
                // ✅ Always show immediately — asset.setLowModel forces visible=true
                asset.setLowModel(model);
                assetLODManager.setCurrentLOD(itemId, 1);
            }

            this.onAssetChange?.();
        } catch (err) {
            if (DEBUG) console.error(`[Renderer3D] Parse failed for ${source}:`, err);
        }
    }
}
