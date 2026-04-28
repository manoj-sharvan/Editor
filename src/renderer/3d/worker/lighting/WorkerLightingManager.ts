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

// Pre-allocated module-level helpers — never recreated per frame
const _frustum    = new THREE.Frustum();
const _projMatrix = new THREE.Matrix4();
const _tempPos    = new THREE.Vector3();
const _tempSunDir = new THREE.Vector3();
// Edit-mode camera look-at helpers (ground-plane ray-cast)
const _camDir    = new THREE.Vector3();
const _editTarget = new THREE.Vector3();

// LightScore holds per-frame sorting data without mutating the stable assetLights array.
// scoredDistSq = realDistSq with 4x penalty for out-of-frustum lights (stays in sq space).
// realDistSq is the true squared distance without any penalty, used for intensity falloff.
interface LightScore { idx: number; scoredDistSq: number; realDistSq: number; }

export class WorkerLightingManager {
    private scene: THREE.Scene;
    private editLights: EditLighting;
    private realLights: RealisticLighting;
    private hdr: HDRLighting;

    private assetLights: THREE.PointLight[] = [];
    // Per-frame score buffer — rebuilt every _cullAssetLights call, never sorted in-place on assetLights
    private _lightScores: LightScore[] = [];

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
        // Pre-size the score buffer — avoids GC churn when scene has many lights
        this._lightScores = this.assetLights.map((_, i) => ({ idx: i, scoredDistSq: Infinity, realDistSq: Infinity }));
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
            // Edit mode: hide all asset lights — they must not bleed into the edit view
            this._hideAllAssetLights();
            // Skip soft shadows / perf monitor in edit mode
            this.frameCount = 0;
            this.fpsStats = [];

            // Move sun + fill to follow the camera's look-at point on the ground plane.
            // Cost: ~6 float ops + 1 matrix update, gated by a threshold in editLights.tick().
            // shadowMap is disabled in edit mode so there is NO shadow re-render overhead.
            camera.getWorldDirection(_camDir);
            if (_camDir.y < -0.01 && camera.position.y > 0) {
                // Ray-cast camera direction onto Y = 0 ground plane
                const t = -camera.position.y / _camDir.y;
                if (t > 0 && t < 1000) {
                    _editTarget.copy(camera.position).addScaledVector(_camDir, t);
                    _editTarget.y = 0;
                } else {
                    _editTarget.set(camera.position.x, 0, camera.position.z);
                }
            } else {
                // Camera looking up or nearly horizontal — just use XZ of camera position
                _editTarget.set(camera.position.x, 0, camera.position.z);
            }
            this.editLights.tick(_editTarget);
        } else {
            renderer.outputColorSpace = THREE.SRGBColorSpace;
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

    /**
     * Lightweight tick used exclusively during screenshot capture.
     * Skips the shadow-compilation guard (which can early-return and leave the
     * scene unlighted) and goes straight to applying lighting so the captured
     * frame matches the live display.
     */
    tickForScreenshot(camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer): void {
        const isEdit = this.mode === 'EDIT';
        renderer.outputColorSpace = THREE.SRGBColorSpace;

        if (isEdit) {
            this._hideAllAssetLights();
        } else {
            this.realLights.update(
                this.timeOfDay,
                this.sunAzimuth,
                this.sunAltitude,
                this.envEnabled
            );
            const sun = this.realLights.getSun();
            if (sun.visible && sun.intensity > 0) {
                const phi = THREE.MathUtils.degToRad(90 - this.sunAltitude);
                const theta = THREE.MathUtils.degToRad(this.sunAzimuth);
                _tempSunDir.setFromSphericalCoords(1, phi, theta);
                sun.position.copy(camera.position).addScaledVector(_tempSunDir, 80);
                sun.target.position.copy(camera.position);
                sun.target.updateMatrixWorld();
                sun.shadow.camera.updateProjectionMatrix();
            }
            this._cullAssetLights(camera);
        }
    }


    /** Force all asset lights off — called in edit mode and when globalScale == 0 */
    private _hideAllAssetLights(): void {
        for (let i = 0; i < this.assetLights.length; i++) {
            this.assetLights[i].visible = false;
        }
    }

    private _cullAssetLights(camera: THREE.PerspectiveCamera): void {
        const num = this.assetLights.length;
        if (num === 0) return;

        const isNight = this.timeOfDay === 'night';
        // Day mode: all lights completely off. Night mode: on only if user enabled nightLight.
        const globalScale = isNight ? (this.nightLightOn ? this.assetLightIntensity : 0.0) : 0.0;

        // ✅ Fast path: if globalScale == 0, hide everything immediately and return.
        // This avoids frustum/distance math cost when lights are known to be off.
        if (globalScale <= 0) {
            this._hideAllAssetLights();
            return;
        }

        const limit = this.mode === 'RENDER' ? MAX_ACTIVE_LIGHTS_RENDER : MAX_ACTIVE_LIGHTS_WALK;

        // Build frustum from current camera
        _projMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projMatrix);

        // ✅ Step 1: Score every light — real distSq stored, scored distSq used for sort priority.
        // Out-of-frustum lights get 4× scored distSq so they sort behind in-view lights.
        // Both values stay in squared space; sqrt only happens once for each winner in Step 3.
        for (let i = 0; i < num; i++) {
            const l = this.assetLights[i];
            l.getWorldPosition(_tempPos);
            const distSq = _tempPos.distanceToSquared(camera.position);
            const inView = _frustum.containsPoint(_tempPos);
            this._lightScores[i].idx = i;
            this._lightScores[i].realDistSq = distSq;                        // ✅ true distance
            this._lightScores[i].scoredDistSq = inView ? distSq : distSq * 4; // penalty for sort only
        }

        // ✅ Step 2: Partial selection-sort to identify the `limit` nearest lights.
        // Only sort the first (limit) entries — O(num * limit) not O(num²).
        // We sort _lightScores (which is reset fresh each frame), NOT assetLights.
        const sortCount = Math.min(num, limit);
        for (let i = 0; i < sortCount; i++) {
            let minIdx = i;
            for (let j = i + 1; j < num; j++) {
                if (this._lightScores[j].scoredDistSq < this._lightScores[minIdx].scoredDistSq) {
                    minIdx = j;
                }
            }
            if (minIdx !== i) {
                const tmp = this._lightScores[i];
                this._lightScores[i] = this._lightScores[minIdx];
                this._lightScores[minIdx] = tmp;
            }
        }

        // Calculate color from temperature (Kelvin) — done once per tick
        this._tempColor.set(this._kelvinToHex(this.assetLightTemperature));

        // ✅ Step 3: Activate the nearest `limit` lights, deactivate the rest.
        // Use realDistSq stored in Step 1 — no second getWorldPosition() call needed.
        for (let i = 0; i < num; i++) {
            const score = this._lightScores[i];
            const light = this.assetLights[score.idx];

            if (i < limit) {
                const realDist = Math.sqrt(score.realDistSq);

                if (realDist < MAX_DIST_IN_VIEW) {
                    // LOD-style quadratic intensity falloff: strong near, fades toward horizon
                    const proximity = 1 - realDist / MAX_DIST_IN_VIEW; // 1.0 at 0m → 0.0 at MAX_DIST
                    light.visible = true;
                    light.color.copy(this._tempColor);
                    light.intensity = BASE_INTENSITY * globalScale * (proximity * proximity);
                } else {
                    // Beyond max range — disable even if within the active limit
                    light.visible = false;
                }
            } else {
                // Outside the active limit — always off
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
