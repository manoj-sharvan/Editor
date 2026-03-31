/**
 * WorkerLightingManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Pure Three.js lighting — NO React, NO hooks, NO R3F.
 * Lives entirely inside the render worker.
 *
 * Ported from LightingManager.tsx with all React removed.
 * Controlled by update(payload) + tick(delta, camera) called from render loop.
 */

import * as THREE from 'three';
import { Sky as ThreeSky } from 'three/addons/objects/Sky.js';
import type { LightingUpdatePayload, InteractionMode3D } from './protocol';

// ── Module-level constants (zero GC in render loop) ───────────────────────────
const _sunOffset = new THREE.Vector3(10, 20, 10);
const _moonOffset = new THREE.Vector3(-5, 10, -5);
const _tempWorldPos = new THREE.Vector3();
const _hemiDayColor = new THREE.Color(0xcae9ff);
const _hemiNightColor = new THREE.Color(0x112244); // Brighter moonlight sky
const _ambientDayColor = new THREE.Color(0xffffff);
const _ambientNightColor = new THREE.Color(0x55b1df); // Silver/blue night fill
const _hemiEditNightColor = new THREE.Color(0x4466aa);
const _bgLight = new THREE.Color('#f0f0f0');
const _bgDark = new THREE.Color('#080e18');
const _gridLight = new THREE.Color('#ffffff');
const _gridDark = new THREE.Color('#222f3e');
const _frustum = new THREE.Frustum();
const _projMatrix = new THREE.Matrix4();

// Fixed sky sun direction
const _skyPhi = THREE.MathUtils.degToRad(75);
const _skyTheta = THREE.MathUtils.degToRad(225);
const _sunSkyDir = new THREE.Vector3().setFromSphericalCoords(1, _skyPhi, _skyTheta);

const MAX_ACTIVE_LIGHTS = 12; // Moderate grouping
const MAX_DIST_IN_VIEW = 80;
const MAX_DIST_SURROUNDING = 20;
const BASE_INTENSITY = 8;

// ── Light metadata for worker-side point lights ───────────────────────────────
interface PointLightEntry { light: THREE.PointLight; dist: number; index: number }

export class WorkerLightingManager {
    private scene: THREE.Scene;
    private renderer: THREE.WebGLRenderer;

    private sun!: THREE.DirectionalLight;
    private moon!: THREE.DirectionalLight;
    private ambient!: THREE.AmbientLight;
    private hemi!: THREE.HemisphereLight;
    private assetGroup!: THREE.Group;
    private sky!: ThreeSky;

    private assetLights: THREE.PointLight[] = [];
    private distCache: PointLightEntry[] = [];

    // Transition state
    private transitionT = 0;   // 0 = day, 1 = night
    private transitionTarget = 0;
    private isTransitioning = false;

    // Config
    private mode: InteractionMode3D = 'EDIT';
    private lightingMode: 'day' | 'night' = 'day';
    private theme: 'light' | 'dark' = 'light';
    private quality: 'LOW' | 'HIGH' = 'HIGH';
    private shadowDistance = 25;
    private shadowMapSize = 1024;

    constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
        this.scene = scene;
        this.renderer = renderer;
        this._buildLights();
    }

    // ── Build all lights once ─────────────────────────────────────────────────

    private _buildLights(): void {
        // Sun
        this.sun = new THREE.DirectionalLight(0xffffff, 1.0);
        this.sun.name = 'sun';
        this.sun.castShadow = true;
        this.sun.shadow.radius = 4; // Softer shadow edges
        this.sun.shadow.bias = -0.0003;
        this._configureSunShadow();
        this.scene.add(this.sun);
        this.scene.add(this.sun.target);

        // Moon
        this.moon = new THREE.DirectionalLight(0x8899ff, 0);
        this.moon.name = 'moon';
        this.moon.castShadow = false;
        this.scene.add(this.moon);

        // Ambient
        this.ambient = new THREE.AmbientLight(0xffffff, 0.4);
        this.scene.add(this.ambient);

        // Hemisphere
        this.hemi = new THREE.HemisphereLight(0xcae9ff, 0x222222, 0);
        this.scene.add(this.hemi);

        // Asset group
        this.assetGroup = new THREE.Group();
        this.scene.add(this.assetGroup);

        // Sky
        this.sky = new ThreeSky();
        this.sky.scale.setScalar(450_000);
        const u = (this.sky as any).material.uniforms;
        u['turbidity'].value = 6;
        u['rayleigh'].value = 1.2;
        u['mieCoefficient'].value = 0.002;
        u['mieDirectionalG'].value = 0.85;
        u['sunPosition'].value.copy(_sunSkyDir);
        this.sky.visible = (this.lightingMode === 'day');
        this.scene.add(this.sky);
    }

    private _configureSunShadow(): void {
        this.sun.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
        const d = this.shadowDistance;
        this.sun.shadow.camera.left = -d;
        this.sun.shadow.camera.right = d;
        this.sun.shadow.camera.top = d;
        this.sun.shadow.camera.bottom = -d;
        this.sun.shadow.camera.near = 1;
        this.sun.shadow.camera.far = 60;
        this.sun.shadow.camera.updateProjectionMatrix();
    }

    // ── Public: apply update from main thread ─────────────────────────────────

    update(p: LightingUpdatePayload): void {
        if (p.mode !== undefined) this.mode = p.mode;
        if (p.lightingMode !== undefined) {
            const newTarget = p.lightingMode === 'night' ? 1 : 0;
            if (newTarget !== this.transitionTarget) {
                this.transitionTarget = newTarget;
                this.isTransitioning = true;
            }
            this.lightingMode = p.lightingMode;
        }
        if (p.theme !== undefined) {
            this.theme = p.theme;
        }
        if (p.quality !== undefined) {
            this.quality = p.quality;
            this.shadowDistance = p.quality === 'HIGH' ? 25 : 15;
            this.shadowMapSize = p.quality === 'HIGH' ? 1024 : 512;
            this._configureSunShadow();
        }
        if (p.assetLightMetas !== undefined) {
            this._rebuildAssetLights(p.assetLightMetas);
        }
    }

    private _rebuildAssetLights(metas: { id: string; x: number; y: number; z: number }[]): void {
        this.assetLights.forEach(l => { this.assetGroup.remove(l); l.dispose(); });
        this.assetLights = metas.map(m => {
            const pl = new THREE.PointLight(0xffeedd, 0, 0);
            pl.decay = 2;
            pl.position.set(m.x, m.y, m.z);
            pl.visible = false;
            this.assetGroup.add(pl);
            return pl;
        });
        this.distCache = this.assetLights.map((_, i) => ({ light: this.assetLights[i], dist: Infinity, index: i }));
    }

    // ── Per-frame tick (called from render loop with the camera) ──────────────

    tick(delta: number, camera: THREE.Camera, renderer: THREE.WebGLRenderer): void {
        // ── Transition ────────────────────────────────────────────────────────
        let t = this.transitionT;
        if (Math.abs(t - this.transitionTarget) > 0.001) {
            t = THREE.MathUtils.lerp(t, this.transitionTarget, Math.min(1, 3.0 * delta));
            this.transitionT = t;
        } else if (this.isTransitioning) {
            this.transitionT = t = this.transitionTarget;
            this.isTransitioning = false;
        }

        const isRenderOrWalk = this.mode === 'RENDER' || this.mode === 'WALK';
        const isPanorama = this.mode === 'PANORAMA';
        const isEdit = this.mode === 'EDIT';
        const isDay = this.lightingMode === 'day';

        // Auto-exposure prevents high UI brightness clipping while preserving night vision
        renderer.toneMappingExposure = THREE.MathUtils.lerp(1.1, 0.85, t);

        // Sky
        this.sky.visible = isDay;

        // Background & Grid Sync (Theme & Night Mode)
        const darkFactor = Math.max(t, this.theme === 'dark' ? 1 : 0);
        
        // Ensure background is instantiated as a Color object to prevent null crashes
        if (!this.scene.background || !(this.scene.background as THREE.Color).isColor) {
            this.scene.background = new THREE.Color();
        }
        (this.scene.background as THREE.Color).lerpColors(_bgLight, _bgDark, darkFactor);

        const grid = this.scene.getObjectByName('platformGrid') as THREE.GridHelper | undefined;
        if (grid) {
            const mat = grid.material as THREE.LineBasicMaterial;
            if (mat && mat.color) {
                mat.color.lerpColors(_gridLight, _gridDark, darkFactor);
                mat.needsUpdate = true;
            }
        }

        // Sun (Keys)
        const daySunIntensity = isRenderOrWalk ? 1.0 : (isPanorama ? 1.0 : (isEdit ? 0.6 : 1.0));
        this.sun.intensity = daySunIntensity * (1 - t);
        this.sun.color.set(isEdit ? 0xffffff : 0xfff1d6);
        this.sun.castShadow = isRenderOrWalk && t < 0.5;
        if (this.sun.intensity > 0.01) {
            this.sun.position.copy(camera.position).add(_sunOffset);
            this.sun.target.position.copy(camera.position);
            this.sun.target.updateMatrixWorld();
        }

        // Moon
        const nightMoonIntensity = isRenderOrWalk ? 0.8 : (isPanorama ? 0.8 : 0.5);
        this.moon.intensity = nightMoonIntensity * t;
        this.moon.position.copy(camera.position).add(_moonOffset);

        // Ambient (Base fill bounce)
        if (isEdit) {
            this.ambient.intensity = THREE.MathUtils.lerp(0.55, 0.35, t);
            this.ambient.color.lerpColors(_ambientDayColor, _ambientNightColor, t);
        } else {
            const dayAmbient = 0.5;
            this.ambient.intensity = THREE.MathUtils.lerp(dayAmbient, 0.25, t);
            this.ambient.color.lerpColors(_ambientDayColor, _ambientNightColor, t);
        }

        // Hemisphere (Vertical gradient GI bounce)
        if (isEdit) {
            this.hemi.intensity = THREE.MathUtils.lerp(0.85, 0.45, t);
            this.hemi.color.lerpColors(_ambientDayColor, _hemiEditNightColor, t);
            this.hemi.groundColor.set(0x9b9b9b);
        } else {
            const dayHemi = 0.75;
            this.hemi.intensity = THREE.MathUtils.lerp(dayHemi, 0.4, t);
            this.hemi.color.lerpColors(_hemiDayColor, _hemiNightColor, t);
            this.hemi.groundColor.set(0x444455);
        }

        // Asset point lights
        const lights = this.assetLights;
        const numLights = lights.length;

        // Active exclusively forcefully at night (t > 0.05) to save GPU performance
        const showPntLights = t > 0.05;

        if (numLights === 0 || !showPntLights) {
            for (let i = 0; i < numLights; i++) lights[i].visible = false;
            return;
        }

        _projMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projMatrix);

        const cache = this.distCache;
        for (let i = 0; i < numLights; i++) {
            lights[i].getWorldPosition(_tempWorldPos);
            const dist = _tempWorldPos.distanceTo(camera.position);
            const inView = _frustum.containsPoint(_tempWorldPos);
            cache[i].dist = (!inView && dist > MAX_DIST_SURROUNDING) ? dist + 1000 : dist;
            cache[i].index = i;
        }

        const limit = Math.min(MAX_ACTIVE_LIGHTS, numLights);
        for (let i = 0; i < limit; i++) {
            let minIdx = i;
            for (let j = i + 1; j < numLights; j++) {
                if (cache[j].dist < cache[minIdx].dist) minIdx = j;
            }
            if (minIdx !== i) {
                const tmp = cache[i]; cache[i] = cache[minIdx]; cache[minIdx] = tmp;
            }
        }

        const globalScale = isRenderOrWalk ? THREE.MathUtils.lerp(0.5, 1.2, t) : t;

        for (let i = 0; i < numLights; i++) {
            const entry = cache[i];
            const light = lights[entry.index];
            const actualDist = entry.dist >= 1000 ? entry.dist - 1000 : entry.dist;

            // Only process closest `limit` lights within their active bounds
            const isInView = entry.dist < 1000;
            const maxAllowedDist = isInView ? MAX_DIST_IN_VIEW : MAX_DIST_SURROUNDING;

            if (i < limit && actualDist < maxAllowedDist) {
                light.visible = true;

                // Natural quadratic falloff: bright up close, gracefully dim far away relative to bounds
                const normalizedDist = actualDist / maxAllowedDist;
                const decay = Math.max(0, 1 - Math.pow(normalizedDist, 1.5));

                light.intensity = BASE_INTENSITY * globalScale * decay;
            } else {
                light.visible = false;
            }
        }
    }

    // ── Get the sun light for shadow gating ───────────────────────────────────

    getSunLight(): THREE.DirectionalLight {
        return this.sun;
    }

    // ── Cleanup ───────────────────────────────────────────────────────────────

    dispose(): void {
        this.scene.remove(this.sun, this.moon, this.ambient, this.hemi, this.assetGroup, this.sky);
        this.sun.dispose();
        this.moon.dispose();
        this.ambient.dispose();
        this.hemi.dispose();
        this.assetLights.forEach(l => l.dispose());
        (this.sky as any).material.dispose();
        (this.sky as any).geometry.dispose();
    }
}
