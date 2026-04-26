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
import { applySoftShadows } from './SoftShadows';
import { HDRLighting } from './HDRLighting';
import { workerAssetCache } from '../managers/common/WorkerAssetCache';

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
    private hdr: HDRLighting;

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
    private envEnabled = false;
    private envBackground = false;
    private theme: 'light' | 'dark' = 'light';

    private fpsStats: number[] = [];
    private frameCount = 0;
    private perfStatus: 'high' | 'low' | 'init' = 'init';
    private shadowReady = false;
    private _isCompiling = false;

    constructor(scene: THREE.Scene) {
        this.scene = scene;
        this.editLights = new EditLighting(scene);
        this.realLights = new RealisticLighting(scene);
        this.hdr = new HDRLighting();
        this._updateModeVisibility();
    }

    update(p: LightingUpdatePayload): void {
        if (p.theme !== undefined && p.theme !== this.theme) {
            this.theme = p.theme;
            this._updateModeVisibility();
        }
        if (p.mode !== undefined && p.mode !== this.mode) {
            this.mode = p.mode;
            this._updateModeVisibility();
        }
        if (p.lightingMode !== undefined && p.lightingMode !== this.timeOfDay) {
            this.timeOfDay = p.lightingMode;
            const bgColor = this.timeOfDay === 'night' ? '#020408' : '#f0f0f0';
            this.hdr.setDefaultBackground(this.scene, bgColor);
        }
        if (p.sunAzimuth !== undefined) this.sunAzimuth = p.sunAzimuth;
        if (p.sunAltitude !== undefined) this.sunAltitude = p.sunAltitude;
        if (p.nightLightOn !== undefined) this.nightLightOn = p.nightLightOn;
        if (p.assetLightIntensity !== undefined) this.assetLightIntensity = p.assetLightIntensity;
        if (p.assetLightTemperature !== undefined) this.assetLightTemperature = p.assetLightTemperature;
        if (p.assetLightMetas !== undefined) {
            this._rebuildAssetLights(p.assetLightMetas);
        }

        if (p.envUrl !== undefined && p.envUrl !== '') {
            this.hdr.load(this.scene, (self as any).renderer, p.envUrl);
        }
        if (p.envEnabled !== undefined) {
            this.envEnabled = p.envEnabled;
            // Only apply immediately if not in EDIT mode
            if (this.mode !== 'EDIT') this.hdr.setEnabled(this.scene, this.envEnabled);
        }
        if (p.envBackground !== undefined) {
            this.envBackground = p.envBackground;
            // Only apply immediately if not in EDIT mode
            if (this.mode !== 'EDIT') this.hdr.setBackground(this.scene, this.envBackground);
        }
    }

    private _updateModeVisibility(): void {
        const isEdit = this.mode === 'EDIT';
        this.editLights.setVisible(isEdit);
        this.realLights.setVisible(!isEdit);

        if (isEdit) {
            this.hdr.setEnabled(this.scene, false);
            this.hdr.setBackground(this.scene, false);
            const editBg = this.theme === 'dark' ? '#1a1a1a' : '#ffffff';
            this.hdr.setDefaultBackground(this.scene, editBg);
        } else {
            this.hdr.setEnabled(this.scene, this.envEnabled);
            this.hdr.setBackground(this.scene, this.envBackground);
            const bgColor = this.timeOfDay === 'night' ? '#020408' : '#f0f0f0';
            this.hdr.setDefaultBackground(this.scene, bgColor);
        }

        // Toggle Grid visibility
        const grid = this.scene.getObjectByName('platformGrid');
        if (grid) grid.visible = isEdit;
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

    tick(delta: number, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer): void {

        const isEdit = this.mode === 'EDIT';

        if (renderer.shadowMap.enabled === isEdit) {
            if (!this._isCompiling) {
                // Post to main thread to show loader
                (self as any).postMessage({ type: 'COMPILING_START', payload: {} });
                this._isCompiling = true;
                // Wait one frame so React actually renders the loader before the synchronous freeze hits
                return;
            } else {
                // Frame 2: Do the heavy compile lock
                renderer.shadowMap.enabled = !isEdit;
                renderer.shadowMap.needsUpdate = true;
                this.scene.traverse((child) => {
                    const mesh = child as THREE.Mesh;
                    if (mesh.material) {
                        if (Array.isArray(mesh.material)) {
                            mesh.material.forEach(m => m.needsUpdate = true);
                        } else {
                            mesh.material.needsUpdate = true;
                        }
                    }
                });

                // Frame 2 onwards: Check if all assets are loaded before finishing compilation
                const inflightCount = workerAssetCache.getInflightCount();
                if (inflightCount > 0) {
                    // Still loading assets, stay in compiling state and wait
                    return;
                }

                try {
                    // Force compile now so the freeze is deterministic
                    renderer.compile(this.scene, camera);
                } catch (err) {
                    console.error('[WorkerLightingManager] Compilation error:', err);
                } finally {
                    // Compilation done, dismiss loader
                    (self as any).postMessage({ type: 'COMPILING_END', payload: {} });
                    this._isCompiling = false;
                }
            }
        }

        if (this._isCompiling) return;

        if (isEdit) {
            renderer.outputColorSpace = THREE.SRGBColorSpace;
            renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.toneMappingExposure = 0.8;
            renderer.shadowMap.enabled = false;
             // 🔥 CRITICAL: Reduce GPU load
            //    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
            // Skip soft shadows / perf monitor in edit mode
            this.frameCount = 0;
            this.fpsStats = [];
        } else {
            renderer.outputColorSpace = THREE.SRGBColorSpace;
            renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.toneMappingExposure = 0.8;
            renderer.shadowMap.enabled = true;
            // Apply Soft Shadows on first run or when switching back from edit mode
            if (!this.shadowReady || this.perfStatus === 'init') {
                this.perfStatus = 'high';
                this.shadowReady = true;
                applySoftShadows(renderer, this.scene, camera, { size: 35, focus: 0.5, samples: 16 });
                console.log('[WorkerLightingManager] Activated High Quality Soft Shadows');
            }
 
            // Performance Monitor: Track FPS and downgrade shadows if needed.
            if (delta > 0) {
                this.frameCount++;
                if (this.frameCount % 10 === 0) {
                    const fps = 1.0 / delta;
                    this.fpsStats.push(fps);
                    if (this.fpsStats.length > 15) this.fpsStats.shift();

                    if (this.fpsStats.length === 15) {
                        const avgFps = this.fpsStats.reduce((a, b) => a + b, 0) / this.fpsStats.length;

                        if (this.perfStatus === 'high' && avgFps < 25) {
                            this.perfStatus = 'low';
                            console.warn(`[WorkerLightingManager] Performance drop detected (Avg FPS: ${avgFps.toFixed(1)}). Downgrading Soft Shadows.`);
                            applySoftShadows(renderer, this.scene, camera, { size: 20, focus: 0.2, samples: 6 });
                            this.fpsStats = []; // reset to prevent immediate jitter
                        } else if (this.perfStatus === 'low' && avgFps >= 50) {
                            this.perfStatus = 'high';
                            console.log(`[WorkerLightingManager] Performance recovered (Avg FPS: ${avgFps.toFixed(1)}). Restoring High Quality Soft Shadows.`);
                            applySoftShadows(renderer, this.scene, camera, { size: 35, focus: 0.5, samples: 16 });
                            this.fpsStats = [];
                        }
                    }
                }
            }

            this.realLights.update(
                this.timeOfDay,
                renderer,
                this.sunAzimuth,
                this.sunAltitude,
                this.envEnabled
            );
            const sun = this.realLights.getSun();
            if (sun.visible && sun.intensity > 0) {
                // Calculate actual sun direction from spherical coordinates
                const phi = THREE.MathUtils.degToRad(90 - this.sunAltitude);
                const theta = THREE.MathUtils.degToRad(this.sunAzimuth);
                _tempSunDir.setFromSphericalCoords(1, phi, theta);

                // Dynamic Shadow Area: Follow the camera to ensure shadow resolution is focused on the view
                // Offset by 80 units along the sun ray to provide room for shadows to cast into the view from height
                sun.position.copy(camera.position).addScaledVector(_tempSunDir, 80);
                sun.target.position.copy(camera.position);

                // Maintain shadow frustum size focused on the camera area
                const d = 50;
                sun.shadow.camera.left = -d;
                sun.shadow.camera.right = d;
                sun.shadow.camera.top = d;
                sun.shadow.camera.bottom = -d;

                sun.target.updateMatrixWorld();
                sun.shadow.camera.updateProjectionMatrix();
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

        // Extract detailed three.js lighting data for high-fidelity cloud rendering
        const sun = this.realLights.getSun();
        const ambient = (this.realLights as any).ambient; // Access internal ambient light

        return {
            timeOfDay: this.timeOfDay,
            sunAzimuth: this.sunAzimuth,
            sunAltitude: this.sunAltitude,
            nightLightOn: this.nightLightOn,
            illuminationLevel,
            colorMood,

            // Raw light data for Blender script
            ambient: ambient?.intensity ?? 0.15,
            directional: sun.intensity,
            directionalPosition: { x: sun.position.x, y: sun.position.y, z: sun.position.z },
            directionalColor: { r: sun.color.r, g: sun.color.g, b: sun.color.b },
            directionalTarget: { x: sun.target.position.x, y: sun.target.position.y, z: sun.target.position.z },
            directionalCastShadow: sun.castShadow,
            directionalShadowMapSize: sun.shadow.mapSize.width,
            directionalShadowBias: sun.shadow.bias
        };
    }

    dispose(): void {
        this.editLights.dispose(this.scene);
        this.realLights.dispose(this.scene);
        this.hdr.dispose(this.scene);
        this.assetLights.forEach(l => l.dispose());
    }
}
