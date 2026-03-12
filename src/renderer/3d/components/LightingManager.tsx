import React, { useRef, useEffect } from 'react';
import * as THREE from 'three';
import { useThree, useFrame } from '@react-three/fiber';

type Mode = 'EDIT' | 'WALK' | 'PANORAMA' | 'RENDER';

// ⚡ Module-level constants — ZERO GC in render loop
const _sunOffset = new THREE.Vector3(10, 20, 10);
const _moonOffset = new THREE.Vector3(-5, 10, -5);
const _tempWorldPos = new THREE.Vector3();
const _hemiDayColor = new THREE.Color(0xcae9ff);
const _hemiNightColor = new THREE.Color(0x0a1020);
const _frustum = new THREE.Frustum();
const _projScreenMatrix = new THREE.Matrix4();

// 🔑 MAX SIMULTANEOUS LIGHTS — THE critical perf knob.
const MAX_ACTIVE_LIGHTS = 12;

// 💡 Distance thresholds for frustum-based light selection
const MAX_DIST_IN_VIEW = 120;        // Lights in camera view: enable up to 60m
const MAX_DIST_SURROUNDING = 120;    // ALWAYS active if within 10m (overhead/side lights)
const MAX_DIST_BEHIND = 120;         // Lights behind camera (but >10m): lower priority up to 30m
const FULL_INTENSITY_DIST = 120;      // Full brightness within 3m
const BASE_INTENSITY = 10;          // Higher to compensate for shorter range + faster decay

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
 * ⚡ Smooth Lighting Transition Manager
 *
 * transition = 0.0 → Full Day
 * transition = 1.0 → Full Night
 *
 * PERF STRATEGY:
 * - MAX 6 PointLights visible at any time (closest to camera)
 * - All light values driven by single transition factor in useFrame
 * - Zero allocations in render loop
 */
const LightingManager: React.FC<Props> = ({ mode, lightingMode, quality, assetLightMetas, onTransitionChange }) => {
    const { scene, camera } = useThree();

    const sunRef = useRef<THREE.DirectionalLight>(null!);
    const moonRef = useRef<THREE.DirectionalLight>(null!);
    const ambientRef = useRef<THREE.AmbientLight>(null!);
    const hemiRef = useRef<THREE.HemisphereLight>(null!);
    const assetLightsGroupRef = useRef<THREE.Group>(null!);
    const activeLightsRef = useRef<THREE.PointLight[]>([]);

    // 🌗 Transition state
    const transitionRef = useRef(lightingMode === 'night' ? 1 : 0);
    const targetTransitionRef = useRef(lightingMode === 'night' ? 1 : 0);
    const isTransitioningRef = useRef(false);

    // Reusable array for sorting lights by distance (avoids allocation)
    const distCacheRef = useRef<{ index: number; dist: number }[]>([]);

    const shadowDistance = quality === 'HIGH' ? 25 : 15;
    const shadowMapSize = quality === 'HIGH' ? 1024 : 512;

    // 🌍 ENVIRONMENT
    useEffect(() => {
        scene.background = null;
        scene.environment = null;
    }, [mode, scene]);

    // 🌞 Shadow setup (quality only)
    useEffect(() => {
        if (!sunRef.current) return;
        const sun = sunRef.current;

        sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
        const d = shadowDistance;
        sun.shadow.camera.left = -d;
        sun.shadow.camera.right = d;
        sun.shadow.camera.top = d;
        sun.shadow.camera.bottom = -d;
        sun.shadow.camera.near = 1;
        sun.shadow.camera.far = 60;
    }, [quality, shadowDistance, shadowMapSize]);

    // 🌙 MOON — never casts shadow
    useEffect(() => {
        if (moonRef.current) moonRef.current.castShadow = false;
    }, []);

    // 🌗 Target transition
    useEffect(() => {
        const newTarget = lightingMode === 'night' ? 1 : 0;
        if (newTarget !== targetTransitionRef.current) {
            targetTransitionRef.current = newTarget;
            isTransitioningRef.current = true;
            onTransitionChange?.(true);
        }
    }, [lightingMode, onTransitionChange]);

    // 💡 Reconcile light metadata → PointLight instances
    useEffect(() => {
        const group = assetLightsGroupRef.current;
        if (!group) return;

        // Dispose old
        activeLightsRef.current.forEach(l => { group.remove(l); l.dispose(); });

        // Create ALL lights but start hidden + zero intensity
        const newLights = assetLightMetas.map(meta => {
            // distance=0 means infinite bounds, letting our custom intensity equation handle the fade smoothly
            const pl = new THREE.PointLight(0xffeedd, 0, 0);
            pl.decay = 2; // PBR physically accurate inverse-square decay
            pl.position.set(meta.x, meta.y, meta.z);
            pl.visible = false;
            group.add(pl);
            return pl;
        });

        activeLightsRef.current = newLights;

        // Pre-allocate distance cache
        distCacheRef.current = newLights.map((_, i) => ({ index: i, dist: Infinity }));

        return () => {
            newLights.forEach(l => { group.remove(l); l.dispose(); });
            activeLightsRef.current = [];
        };
    }, [assetLightMetas]);

    // 🔁 MASTER RENDER LOOP
    useFrame((_, delta) => {
        const sun = sunRef.current;
        const moon = moonRef.current;
        const ambient = ambientRef.current;
        const hemi = hemiRef.current;

        // ─── Transition Animation ───
        const target = targetTransitionRef.current;
        let t = transitionRef.current;

        if (Math.abs(t - target) > 0.001) {
            t = THREE.MathUtils.lerp(t, target, Math.min(1, 3.0 * delta));
            transitionRef.current = t;
        } else if (isTransitioningRef.current) {
            transitionRef.current = target;
            t = target;
            isTransitioningRef.current = false;
            onTransitionChange?.(false);
        }

        const isRenderOrWalk = mode === 'RENDER' || mode === 'WALK';
        const isPanorama = mode === 'PANORAMA';
        const isEdit = mode === 'EDIT';

        // ☀️ SUN
        if (sun) {
            const daySunIntensity = (isRenderOrWalk || isPanorama) ? 4 : (isEdit ? 1.0 : 1.5);
            sun.intensity = daySunIntensity * (1 - t);
            // ⚡ No shadows in EDIT mode (Canvas has shadows=false, saves GPU)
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

        // 🌫️ AMBIENT
        if (ambient) {
            if (isEdit) {
                ambient.intensity = 0.6;
            } else {
                const dayAmbient = mode === 'RENDER' ? 0.3 : 0.6;
                ambient.intensity = THREE.MathUtils.lerp(dayAmbient, 0.02, t);
            }
        }

        // 🌌 HEMISPHERE (zero allocations — colors are module-level)
        if (hemi) {
            if (isEdit) {
                hemi.intensity = 0;
            } else {
                const dayHemi = mode === 'RENDER' ? 0.25 : 0.5;
                hemi.intensity = THREE.MathUtils.lerp(dayHemi, 0.05, t);
                hemi.color.lerpColors(_hemiDayColor, _hemiNightColor, t);
            }
        }

        // 💡 Asset lights — FRUSTUM-BASED, MAX 6 VISIBLE
        const lights = activeLightsRef.current;
        const numLights = lights.length;

        if (numLights === 0 || t < 0.05) {
            // Day mode or no lights — hide all instantly
            for (let i = 0; i < numLights; i++) {
                lights[i].visible = false;
            }
            return;
        }

        // Step 1: Build camera frustum (6 plane checks, ~0.01ms)
        _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projScreenMatrix);

        // Step 2: Classify lights — in-view, distance, AND wall occlusion
        const cache = distCacheRef.current;
        for (let i = 0; i < numLights; i++) {
            lights[i].getWorldPosition(_tempWorldPos);
            const dist = _tempWorldPos.distanceTo(camera.position);
            const inView = _frustum.containsPoint(_tempWorldPos);

            // 1. In view (Frustum) -> Score = dist
            // 2. Out of view but within 10m -> Score = dist (Treat as in-view so overhead lights don't shut off)
            // 3. Out of view & > 10m -> Score = dist + 1000 (Low priority)
            let score = dist;
            if (!inView && dist > MAX_DIST_SURROUNDING) {
                score += 1000;
            }
            cache[i].dist = score;
            cache[i].index = i; // 🚨 MUST RESET INDEX EVERY FRAME!
        }

        // Step 3: Partial sort — find the best MAX_ACTIVE_LIGHTS (O(n) selection)
        const limit = Math.min(MAX_ACTIVE_LIGHTS, numLights);
        for (let i = 0; i < limit; i++) {
            let minIdx = i;
            for (let j = i + 1; j < numLights; j++) {
                if (cache[j].dist < cache[minIdx].dist) minIdx = j;
            }
            if (minIdx !== i) {
                const tmp = cache[i];
                cache[i] = cache[minIdx];
                cache[minIdx] = tmp;
            }
        }

        // Step 4: Enable selected lights with distance-based intensity
        for (let i = 0; i < numLights; i++) {
            const entry = cache[i];
            const light = lights[entry.index];
            const actualDist = entry.dist >= 1000 ? entry.dist - 1000 : entry.dist;
            const isInView = entry.dist < 1000;
            const maxDist = isInView ? MAX_DIST_IN_VIEW : MAX_DIST_BEHIND;

            if (i < limit && actualDist < maxDist) {
                light.visible = true;
                const distRange = Math.max(0.1, maxDist - FULL_INTENSITY_DIST); // Guard against zero division
                const distFactor = Math.max(0, Math.min(1,
                    (actualDist - FULL_INTENSITY_DIST) / distRange
                ));
                light.intensity = BASE_INTENSITY * t * (1 - distFactor * distFactor);
            } else {
                light.visible = false;
            }
        }
    });

    return (
        <>
            <directionalLight ref={sunRef} color={0xffffff} />
            <directionalLight ref={moonRef} color={0x8899ff} />
            <ambientLight ref={ambientRef} />
            <hemisphereLight ref={hemiRef} groundColor={0x222222} />
            <group ref={assetLightsGroupRef} />
        </>
    );
};

export default React.memo(LightingManager);
