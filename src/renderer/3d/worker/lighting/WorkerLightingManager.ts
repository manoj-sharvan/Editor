/**
 * WorkerLightingManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Refactored to use EditLighting and RealisticLighting systems.
 * Provides a clean separation between high-performance EDIT mode
 * and high-fidelity WALK/RENDER modes.
 */

import * as THREE from 'three';
import type { LightingUpdatePayload, InteractionMode3D } from '../protocol';
import { EditLighting } from './EditLighting';
import { RealisticLighting } from './RealisticLighting';

const MAX_ACTIVE_LIGHTS_WALK = 5;
const MAX_ACTIVE_LIGHTS_RENDER = 8;
const MAX_DIST_IN_VIEW = 80;
const BASE_INTENSITY = 8;

const _sunOffset = new THREE.Vector3(10, 20, 10);
const _frustum = new THREE.Frustum();
const _projMatrix = new THREE.Matrix4();
const _tempPos = new THREE.Vector3();

interface PointLightEntry { light: THREE.PointLight; dist: number; index: number }

export class WorkerLightingManager {
    private scene: THREE.Scene;
    private editLights: EditLighting;
    private realLights: RealisticLighting;

    private assetLights: THREE.PointLight[] = [];
    private distCache: PointLightEntry[] = [];

    private mode: InteractionMode3D = 'EDIT';
    private timeOfDay: 'day' | 'night' = 'day';

    constructor(scene: THREE.Scene) {
        this.scene = scene;
        this.editLights = new EditLighting(scene);
        this.realLights = new RealisticLighting(scene);
        this._updateModeVisibility();
    }

    update(p: LightingUpdatePayload): void {
        if (p.mode !== undefined && p.mode !== this.mode) {
            this.mode = p.mode;
            this._updateModeVisibility();
        }
        if (p.lightingMode !== undefined && p.lightingMode !== this.timeOfDay) {
            this.timeOfDay = p.lightingMode;
        }
        if (p.assetLightMetas !== undefined) {
            this._rebuildAssetLights(p.assetLightMetas);
        }
    }

    private _updateModeVisibility(): void {
        const isEdit = this.mode === 'EDIT';
        this.editLights.setVisible(isEdit);
        this.realLights.setVisible(!isEdit);
    }

    private _rebuildAssetLights(metas: { id: string; x: number; y: number; z: number }[]): void {
        const group = this.realLights.getAssetGroup();
        this.assetLights.forEach(l => { group.remove(l); l.dispose(); });
        this.assetLights = metas.map(m => {
            const pl = new THREE.PointLight(0xffeedd, 0, 15);
            pl.decay = 2;
            pl.position.set(m.x, m.y, m.z);
            pl.visible = false;
            group.add(pl);
            return pl;
        });
        this.distCache = this.assetLights.map((_, i) => ({ light: this.assetLights[i], dist: Infinity, index: i }));
    }

    tick(_delta: number, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer): void {
        const isEdit = this.mode === 'EDIT';

        if (isEdit) {
            renderer.toneMappingExposure = 1.0;
        } else {
            this.realLights.update(this.timeOfDay, renderer);
            const sun = this.realLights.getSun();
            if (sun.visible && sun.intensity > 0) {
                sun.position.copy(camera.position).add(_sunOffset);
                sun.target.position.copy(camera.position);
                sun.target.updateMatrixWorld();
            }
            this._cullAssetLights(camera);
        }
    }

    private _cullAssetLights(camera: THREE.PerspectiveCamera): void {
        const num = this.assetLights.length;
        if (num === 0) return;

        const limit = this.mode === 'RENDER' ? MAX_ACTIVE_LIGHTS_RENDER : MAX_ACTIVE_LIGHTS_WALK;
        
        _projMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projMatrix);

        for (let i = 0; i < num; i++) {
            const l = this.assetLights[i];
            l.getWorldPosition(_tempPos);
            const distSq = _tempPos.distanceToSquared(camera.position);
            const inView = _frustum.containsPoint(_tempPos);
            this.distCache[i].dist = inView ? distSq : distSq * 4;
            this.distCache[i].index = i;
        }

        const sortLimit = Math.min(num, limit + 4);
        for (let i = 0; i < sortLimit; i++) {
            let min = i;
            for (let j = i + 1; j < num; j++) {
                if (this.distCache[j].dist < this.distCache[min].dist) min = j;
            }
            if (min !== i) {
                const tmp = this.distCache[i];
                this.distCache[i] = this.distCache[min];
                this.distCache[min] = tmp;
            }
        }

        const isNight = this.timeOfDay === 'night';
        const globalScale = isNight ? 1.0 : 0.4;

        for (let i = 0; i < num; i++) {
            const entry = this.distCache[i];
            const light = entry.light;
            const dist = Math.sqrt(entry.dist);

            if (i < limit && dist < MAX_DIST_IN_VIEW) {
                light.visible = true;
                const decay = Math.max(0, 1 - (dist / MAX_DIST_IN_VIEW));
                light.intensity = BASE_INTENSITY * globalScale * Math.pow(decay, 2);
            } else {
                light.visible = false;
            }
        }
    }

    getSunLight(): THREE.DirectionalLight {
        return this.realLights.getSun();
    }

    dispose(): void {
        this.editLights.dispose(this.scene);
        this.realLights.dispose(this.scene);
        this.assetLights.forEach(l => l.dispose());
    }
}
