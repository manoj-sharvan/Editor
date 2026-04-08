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

const _frustum = new THREE.Frustum();
const _projMatrix = new THREE.Matrix4();
const _tempPos = new THREE.Vector3();
const _tempSunDir = new THREE.Vector3();

interface PointLightEntry { light: THREE.PointLight; dist: number; index: number }

export class WorkerLightingManager {
    private scene: THREE.Scene;
    private editLights: EditLighting;
    private realLights: RealisticLighting;

    private assetLights: THREE.PointLight[] = [];
    private distCache: PointLightEntry[] = [];

    private mode: InteractionMode3D = 'EDIT';
    private timeOfDay: 'day' | 'night' = 'day';
    
    private sunAzimuth = 225;
    private sunAltitude = 45;
    private nightLightOn = true;
    private assetLightIntensity = 1.0;
    private assetLightTemperature = 3000;
    private _tempColor = new THREE.Color();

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
        if (p.sunAzimuth !== undefined) this.sunAzimuth = p.sunAzimuth;
        if (p.sunAltitude !== undefined) this.sunAltitude = p.sunAltitude;
        if (p.nightLightOn !== undefined) this.nightLightOn = p.nightLightOn;
        if (p.assetLightIntensity !== undefined) this.assetLightIntensity = p.assetLightIntensity;
        if (p.assetLightTemperature !== undefined) this.assetLightTemperature = p.assetLightTemperature;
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
            this.realLights.update(this.timeOfDay, renderer, this.sunAzimuth, this.sunAltitude, this.nightLightOn);
            const sun = this.realLights.getSun();
            if (sun.visible && sun.intensity > 0) {
                // Calculate actual sun direction from spherical coordinates to ensure shadow matches UI settings
                const phi = THREE.MathUtils.degToRad(90 - this.sunAltitude);
                const theta = THREE.MathUtils.degToRad(this.sunAzimuth);
                _tempSunDir.setFromSphericalCoords(1, phi, theta);
                
                // Position sunlight 40 metres away from camera along the sun ray direction
                sun.position.copy(camera.position).addScaledVector(_tempSunDir, 40);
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

        // Correctly update distances using the light reference inside distCache (since distCache is sorted/shuffled)
        for (let i = 0; i < num; i++) {
            const entry = this.distCache[i];
            const l = entry.light;
            l.getWorldPosition(_tempPos);
            const distSq = _tempPos.distanceToSquared(camera.position);
            const inView = _frustum.containsPoint(_tempPos);
            entry.dist = inView ? distSq : distSq * 4;
            entry.index = i;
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
        // Day mode: completely off (0.0). Night mode: on if user enabled.
        const globalScale = isNight ? (this.nightLightOn ? this.assetLightIntensity : 0.0) : 0.0;

        // Calculate color from temperature (Kelvin)
        this._tempColor.set(this._kelvinToHex(this.assetLightTemperature));

        for (let i = 0; i < num; i++) {
            const entry = this.distCache[i];
            const light = entry.light;
            const dist = Math.sqrt(entry.dist);

            if (i < limit && dist < MAX_DIST_IN_VIEW && globalScale > 0) {
                light.visible = true;
                light.color.copy(this._tempColor);
                const decay = Math.max(0, 1 - (dist / MAX_DIST_IN_VIEW));
                light.intensity = BASE_INTENSITY * globalScale * Math.pow(decay, 2);
            } else {
                light.visible = false;
            }
        }
    }

    private _kelvinToHex(k: number): number {
        if (k <= 2000) return 0xffc58f;
        if (k <= 3000) return 0xffd6aa;
        if (k <= 4500) return 0xffe4ce;
        if (k <= 6000) return 0xfff3ef;
        return 0xc9e2ff;
    }

    getSunLight(): THREE.DirectionalLight {
        return this.realLights.getSun();
    }

    getRenderLightingData() {
        const illuminationLevel = Math.round(this.assetLightIntensity * 2.5);
        
        let colorMood = 'Neutral';
        if (this.assetLightTemperature <= 2000) colorMood = 'Warm';
        else if (this.assetLightTemperature <= 3000) colorMood = 'Soft';
        else if (this.assetLightTemperature <= 4500) colorMood = 'Neutral';
        else if (this.assetLightTemperature <= 6000) colorMood = 'Day';
        else colorMood = 'Cool';

        return {
            timeOfDay: this.timeOfDay,
            sunAzimuth: this.sunAzimuth,
            sunAltitude: this.sunAltitude,
            nightLightOn: this.nightLightOn,
            illuminationLevel,
            colorMood
        };
    }

    dispose(): void {
        this.editLights.dispose(this.scene);
        this.realLights.dispose(this.scene);
        this.assetLights.forEach(l => l.dispose());
    }
}
