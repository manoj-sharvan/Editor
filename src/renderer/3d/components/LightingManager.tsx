import React, { useRef, useEffect } from 'react';
import * as THREE from 'three';
import { useThree, useFrame } from '@react-three/fiber';
import { Sky as ThreeSky } from 'three/addons/objects/Sky.js';

type Mode = 'EDIT' | 'WALK' | 'PANORAMA' | 'RENDER';

// ⚡ Module-level constants — ZERO GC in render loop
const _sunOffset       = new THREE.Vector3(10, 20, 10);
const _moonOffset      = new THREE.Vector3(-5, 10, -5);
const _tempWorldPos    = new THREE.Vector3();
const _hemiDayColor    = new THREE.Color(0xcae9ff);
const _hemiNightColor  = new THREE.Color(0x0a1020);
const _frustum         = new THREE.Frustum();
const _projScreenMatrix = new THREE.Matrix4();

// ☀️ Fixed sun direction for the sky shader (elevation ~30°, azimuth ~225° → warm afternoon)
const _skyPhi   = THREE.MathUtils.degToRad(75);   // elevation from zenith: 90-15 = 75 → sun is 15° above horizon
const _skyTheta = THREE.MathUtils.degToRad(225);  // North-East direction
const _sunSkyDir = new THREE.Vector3().setFromSphericalCoords(1, _skyPhi, _skyTheta);

// 🔑 MAX SIMULTANEOUS LIGHTS — THE critical perf knob.
const MAX_ACTIVE_LIGHTS = 12;

// 💡 Distance thresholds for frustum-based light selection
const MAX_DIST_IN_VIEW    = 120;
const MAX_DIST_SURROUNDING = 120;
const MAX_DIST_BEHIND     = 120;
const FULL_INTENSITY_DIST = 120;
const BASE_INTENSITY      = 10;

export interface AssetLightMeta {
    id: string;
    nodeIndex: number;
    x: number;
    y: number;
    z: number;
}

interface Props {
    mode: Mode;
    lightingMode: 'day' | 'night';
    quality: 'LOW' | 'HIGH';
    assetLightMetas: AssetLightMeta[];
    onTransitionChange?: (transitioning: boolean) => void;
}

/**
 * ⚡ LightingManager
 *
 * All Three.js objects (sun, moon, ambient, sky) are added imperatively to the
 * scene via useEffect — exactly the same pattern as the directional lights.
 * The Sky shader is mutated in useFrame by simply toggling .visible and, on
 * first reveal, setting its sun-direction uniform once.
 *
 * PERF RULES:
 *  - Zero React renders for lighting changes (all driven by refs / useFrame)
 *  - Sky mesh = single shader quad, ~0ms GPU cost when visible
 *  - Sky uniforms are set ONCE (sun is fixed) — no per-frame sky update
 *  - No allocation in render loop
 *
 * transition 0.0 → Full Day  |  1.0 → Full Night
 */
const LightingManager: React.FC<Props> = ({
    mode, lightingMode, quality, assetLightMetas, onTransitionChange,
}) => {
    const { scene, camera } = useThree();

    // ── Light refs (same pattern as sunRef / moonRef) ─────────────────────────
    const sunRef             = useRef<THREE.DirectionalLight>(null!);
    const moonRef            = useRef<THREE.DirectionalLight>(null!);
    const ambientRef         = useRef<THREE.AmbientLight>(null!);
    const hemiRef            = useRef<THREE.HemisphereLight>(null!);
    const assetLightsGroupRef = useRef<THREE.Group>(null!);
    const activeLightsRef    = useRef<THREE.PointLight[]>([]);

    // ── Sky ref — imperative, never JSX ──────────────────────────────────────
    const skyRef = useRef<ThreeSky | null>(null);

    // ── Transition state ──────────────────────────────────────────────────────
    const transitionRef      = useRef(lightingMode === 'night' ? 1 : 0);
    const targetTransitionRef = useRef(lightingMode === 'night' ? 1 : 0);
    const isTransitioningRef = useRef(false);

    // Reusable distance-sort cache (no allocation per frame)
    const distCacheRef = useRef<{ index: number; dist: number }[]>([]);

    const shadowDistance = quality === 'HIGH' ? 25 : 15;
    const shadowMapSize  = quality === 'HIGH' ? 1024 : 512;

    // ── SKY — add imperatively, just like a directional light ─────────────────
    useEffect(() => {
        const sky = new ThreeSky();
        sky.scale.setScalar(450_000);   // Surround the entire scene
        skyRef.current = sky;

        // ✅ Set uniforms ONCE — sun direction is fixed (performance: no per-frame update)
        // Tweaked for a more natural, Unreal-style daytime sky
        const u = sky.material.uniforms;
        u['turbidity'].value       = 6;     // cleaner sky (was 8)
        u['rayleigh'].value        = 1.2;   // more blue-sky scattering (was 0.5)
        u['mieCoefficient'].value  = 0.002; // less haze (was 0.005)
        u['mieDirectionalG'].value = 0.85;  // sharper sun halo (was 0.8)
        u['sunPosition'].value.copy(_sunSkyDir);

        // Start hidden; useFrame will reveal it on day mode
        sky.visible = lightingMode === 'day';

        scene.add(sky);
        scene.background = null;   // Sky mesh IS the background

        return () => {
            scene.remove(sky);
            sky.material.dispose();
            sky.geometry.dispose();
            skyRef.current = null;
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scene]);   // Only run ONCE — sky is permanent, visibility toggled imperatively

    // ── Shadow setup (quality only) ───────────────────────────────────────────
    useEffect(() => {
        if (!sunRef.current) return;
        const sun = sunRef.current;
        sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
        const d = shadowDistance;
        sun.shadow.camera.left   = -d;
        sun.shadow.camera.right  =  d;
        sun.shadow.camera.top    =  d;
        sun.shadow.camera.bottom = -d;
        sun.shadow.camera.near   = 1;
        sun.shadow.camera.far    = 60;
        // 🔥 Soft PCF shadows — big visual win, zero runtime cost
        sun.shadow.radius = 2;
        sun.shadow.bias   = -0.0003;
    }, [quality, shadowDistance, shadowMapSize]);

    // ── Moon — never casts shadow ─────────────────────────────────────────────
    useEffect(() => {
        if (moonRef.current) moonRef.current.castShadow = false;
    }, []);

    // ── Day/Night target transition ───────────────────────────────────────────
    useEffect(() => {
        const newTarget = lightingMode === 'night' ? 1 : 0;
        if (newTarget !== targetTransitionRef.current) {
            targetTransitionRef.current = newTarget;
            isTransitioningRef.current  = true;
            onTransitionChange?.(true);
        }
    }, [lightingMode, onTransitionChange]);

    // ── Asset point lights ────────────────────────────────────────────────────
    useEffect(() => {
        const group = assetLightsGroupRef.current;
        if (!group) return;
        activeLightsRef.current.forEach(l => { group.remove(l); l.dispose(); });

        const newLights = assetLightMetas.map(meta => {
            const pl = new THREE.PointLight(0xffeedd, 0, 0);
            pl.decay = 2;
            pl.position.set(meta.x, meta.y, meta.z);
            pl.visible = false;
            group.add(pl);
            return pl;
        });
        activeLightsRef.current  = newLights;
        distCacheRef.current = newLights.map((_, i) => ({ index: i, dist: Infinity }));

        return () => {
            newLights.forEach(l => { group.remove(l); l.dispose(); });
            activeLightsRef.current = [];
        };
    }, [assetLightMetas]);

    // ── MASTER RENDER LOOP — everything runs here, zero React re-renders ──────
    useFrame((state, delta) => {
        const sun     = sunRef.current;
        const moon    = moonRef.current;
        const ambient = ambientRef.current;
        const hemi    = hemiRef.current;
        const sky     = skyRef.current;

        // ─── Transition ───────────────────────────────────────────────────────
        const target = targetTransitionRef.current;
        let t = transitionRef.current;
        if (Math.abs(t - target) > 0.001) {
            t = THREE.MathUtils.lerp(t, target, Math.min(1, 3.0 * delta));
            transitionRef.current = t;
        } else if (isTransitioningRef.current) {
            transitionRef.current = t = target;
            isTransitioningRef.current = false;
            onTransitionChange?.(false);
        }

        const isRenderOrWalk = mode === 'RENDER' || mode === 'WALK';
        const isPanorama     = mode === 'PANORAMA';
        const isEdit         = mode === 'EDIT';
        const isDay          = lightingMode === 'day';

        // 🎬 Auto-exposure: lerp toneMappingExposure day (1.0) → night (0.4)
        // Pure GPU-side uniform change — effectively zero CPU cost
        state.gl.toneMappingExposure = THREE.MathUtils.lerp(1.0, 0.4, t);

        // ☀️ SKY — toggle visibility, no per-frame uniform update (uniforms set once)
        if (sky) {
            sky.visible = isDay;
        }

        // ☀️ SUN directional light
        // 🔥 Reduced from 4 → 1.5–2.5: physically correct range with ACES tone mapping
        if (sun) {
            const daySunIntensity = isRenderOrWalk ? 2.5 : (isPanorama ? 2.0 : (isEdit ? 0.8 : 1.5));
            sun.intensity = daySunIntensity * (1 - t);
            // Warm afternoon sunlight color
            sun.color.set(0xfff1d6);
            sun.castShadow = isRenderOrWalk && t < 0.5;
            if (sun.intensity > 0.01) {
                sun.position.copy(camera.position).add(_sunOffset);
                sun.target.position.copy(camera.position);
                sun.target.updateMatrixWorld();
            }
        }

        // 🌙 MOON
        if (moon) {
            moon.intensity = (isRenderOrWalk || isPanorama) ? 0.2 * t : 0;
            moon.position.copy(camera.position).add(_moonOffset);
        }

        // 🌫️ AMBIENT — drastically reduced: HDRI environment now provides GI
        // 🔥 Reduced from 0.6 → 0.15–0.25: ambient + hemi were flattening shadows
        if (ambient) {
            if (isEdit) {
                // Edit mode needs more ambient so the overhead view is clear
                ambient.intensity = 0.4;
                ambient.color.set(0xffffff);
            } else {
                const dayAmbient = mode === 'RENDER' ? 0.15 : 0.25;
                ambient.intensity = THREE.MathUtils.lerp(dayAmbient, 0.02, t);
                // Slightly cool ambient complements the warm sun
                ambient.color.set(0xddeeff);
            }
        }

        // 🌌 HEMISPHERE — kept subtle; HDRI handles the bounce light now
        // 🔥 Reduced from 0.25–0.5 → 0.15–0.25
        if (hemi) {
            if (isEdit) {
                hemi.intensity = 0;
            } else {
                const dayHemi = mode === 'RENDER' ? 0.15 : 0.25;
                hemi.intensity = THREE.MathUtils.lerp(dayHemi, 0.03, t);
                hemi.color.lerpColors(_hemiDayColor, _hemiNightColor, t);
            }
        }

        // 💡 Asset point lights — frustum-based, max MAX_ACTIVE_LIGHTS
        const lights    = activeLightsRef.current;
        const numLights = lights.length;

        if (numLights === 0 || t < 0.05) {
            for (let i = 0; i < numLights; i++) lights[i].visible = false;
            return;
        }

        _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projScreenMatrix);

        const cache = distCacheRef.current;
        for (let i = 0; i < numLights; i++) {
            lights[i].getWorldPosition(_tempWorldPos);
            const dist   = _tempWorldPos.distanceTo(camera.position);
            const inView = _frustum.containsPoint(_tempWorldPos);
            cache[i].dist  = (!inView && dist > MAX_DIST_SURROUNDING) ? dist + 1000 : dist;
            cache[i].index = i;
        }

        const limit = Math.min(MAX_ACTIVE_LIGHTS, numLights);
        for (let i = 0; i < limit; i++) {
            let minIdx = i;
            for (let j = i + 1; j < numLights; j++) {
                if (cache[j].dist < cache[minIdx].dist) minIdx = j;
            }
            if (minIdx !== i) { const tmp = cache[i]; cache[i] = cache[minIdx]; cache[minIdx] = tmp; }
        }

        for (let i = 0; i < numLights; i++) {
            const entry     = cache[i];
            const light     = lights[entry.index];
            const actualDist = entry.dist >= 1000 ? entry.dist - 1000 : entry.dist;
            const isInView  = entry.dist < 1000;
            const maxDist   = isInView ? MAX_DIST_IN_VIEW : MAX_DIST_BEHIND;

            if (i < limit && actualDist < maxDist) {
                light.visible = true;
                const distRange  = Math.max(0.1, maxDist - FULL_INTENSITY_DIST);
                const distFactor = Math.max(0, Math.min(1, (actualDist - FULL_INTENSITY_DIST) / distRange));
                light.intensity  = BASE_INTENSITY * t * (1 - distFactor * distFactor);
            } else {
                light.visible = false;
            }
        }
    });

    // ── JSX — only the pure Three.js light nodes that need R3F refs ───────────
    // Sky is NOT here — it's added imperatively via useEffect above.
    return (
        <>
            <directionalLight ref={sunRef}    color={0xffffff} />
            <directionalLight ref={moonRef}   color={0x8899ff} />
            <ambientLight     ref={ambientRef} />
            <hemisphereLight  ref={hemiRef}   groundColor={0x222222} />
            <group            ref={assetLightsGroupRef} />
        </>
    );
};

export default React.memo(LightingManager);
