import React, { Suspense, useRef, useState, useEffect, useMemo, useCallback } from 'react';
import * as THREE from 'three';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import {
    OrbitControls,
    GizmoHelper,
    GizmoViewport,
    Grid,
    Environment,
    // Stats,
} from '@react-three/drei';

import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { useShallow } from 'zustand/react/shallow';
import { disposeGeometryWorker } from '../worker/SceneManager3D';

import { Wall3D } from '../components/Wall3D';
import { Area3D } from '../components/Area3D';
import { ExternalArea3D } from '../components/ExternalArea3D';
import { Player3D } from '../components/Player3D';
import { GizmoHUD } from '../components/gizmoControls/GizmoHUD';
import { Items3D } from '../components/Items3D';
import { HolePreview3D } from '../components/HolePreview3D';
import { ItemPreview3D } from '../components/ItemPreview3D';
import LightingManager from '../components/LightingManager';
import { SceneErrorBoundary } from '../../../components/SceneErrorBoundary';
import { SceneAdapter } from './SceneAdapter';
import { WallFaceTooltip } from './WallFaceTooltip';
import { SelectionContextMenu } from '../../../features/ui/context-menu/SelectionContextMenu';
import { OffscreenScene3D } from './OffscreenScene3D';
import { RenderWorkerManager } from '../core/RenderWorkerManager';


/**
 * 🔥 CHUNK RENDERER FLAG
 * Set VITE_USE_CHUNK_RENDERER=false to revert to the legacy per-wall React system.
 * Default: ON (true) — uses the new chunk-based SceneManager architecture.
 */
const USE_CHUNK_RENDERER = import.meta.env.VITE_USE_CHUNK_RENDERER !== 'false';

/**
 * 🚀 OFFSCREEN RENDERER FLAG
 * Set VITE_USE_OFFSCREEN_RENDERER=true to use the OffscreenCanvas + Worker renderer.
 * Default: OFF (false) — preserves the existing R3F renderer as the active path.
 *
 * When true:
 *   React → postMessage → render.worker.ts → WebGLRenderer (OffscreenCanvas)
 * When false (default):
 *   React → @react-three/fiber → WebGLRenderer (main thread)
 */
const USE_OFFSCREEN_RENDERER = import.meta.env.VITE_USE_OFFSCREEN_RENDERER === 'true';

/**
 * Probes whether OffscreenCanvas + WebGL is available in THIS browser context.
 * Some browsers (Edge with hardware-acceleration disabled, sandboxed environments)
 * cannot create a WebGL context in a worker even when they support it on the main
 * thread. We probe synchronously here (on the main thread) which has the same GPU
 * sandbox restrictions as the worker.
 *
 * Returns `true`  → OffscreenCanvas + WebGL available, use worker renderer.
 * Returns `false` → Fall back to the legacy main-thread R3F renderer.
 */
function detectOffscreenWebGL(): boolean {
    if (!USE_OFFSCREEN_RENDERER) return false;
    try {
        if (typeof OffscreenCanvas === 'undefined') return false;
        const oc = new OffscreenCanvas(1, 1);
        const ctx = oc.getContext('webgl2') ?? oc.getContext('webgl');
        if (!ctx) return false;
        // Explicitly lose the context so the GPU driver reclaims the handle.
        const ext = (ctx as WebGLRenderingContext).getExtension('WEBGL_lose_context');
        ext?.loseContext();
        return true;
    } catch {
        return false;
    }
}

/** Cached once at module load time — no point re-probing on every render. */
const OFFSCREEN_SUPPORTED = detectOffscreenWebGL();

/**
 * ⚡ FrameGate: Pauses render during mode transitions (not lighting — that uses smooth lerp)
 */
import { useCameraStore } from '../../../store/cameraStore';

const FrameGate: React.FC<{ mode: string }> = ({ mode }) => {
    const { gl } = useThree();
    const renderingRef = useRef(true);

    useEffect(() => {
        if (mode === 'EDIT' || mode === 'RENDER') {
            renderingRef.current = true;
        } else {
            renderingRef.current = false;
            // Draw once more to ensure latest state
            const raf = requestAnimationFrame(() => { renderingRef.current = true; });
            return () => cancelAnimationFrame(raf);
        }
    }, [mode]);

    useFrame(() => {
        if (!renderingRef.current) gl.clear();
    }, -1);

    return null;
};

const CameraSync: React.FC<{ orbitRef: React.RefObject<any>; interactionMode: string }> = ({ orbitRef, interactionMode }) => {
    const { camera } = useThree();
    const setCameraState = useCameraStore(s => s.setCameraState);
    const isTracking = useCameraStore(s => s.isTracking);
    const pos = useCameraStore(s => s.position);
    const tgt = useCameraStore(s => s.target);
    const prevTime = useRef(0);

    const isOrbitMode = interactionMode === 'EDIT' || interactionMode === 'RENDER';
    const isWalkMode = interactionMode === 'WALK' || interactionMode === 'PANORAMA';

    // Apply external store → 3D camera (driven by 2D overlay drag)
    useEffect(() => {
        if (!isTracking) return;
        
        if (isOrbitMode && orbitRef.current) {
            // Orbit: set both camera position and orbit target
            camera.position.set(pos[0], pos[1], pos[2]);
            orbitRef.current.target.set(tgt[0], tgt[1], tgt[2]);
            orbitRef.current.update();
        } else if (isWalkMode) {
            // Walk/Panorama: teleport the camera but keep its current look direction
            camera.position.set(pos[0], pos[1], pos[2]);
        }
    }, [isTracking, pos, tgt, camera, orbitRef, isOrbitMode, isWalkMode]);

    useFrame((state) => {
        if (isTracking) return;
        
        // Sync to store at roughly 15fps to avoid massive re-renders
        if (state.clock.elapsedTime - prevTime.current > 0.06) {
            const camPos: [number, number, number] = [camera.position.x, camera.position.y, camera.position.z];

            let target: [number, number, number];
            if (isOrbitMode && orbitRef.current) {
                // Orbit: use the actual orbit target
                const trg = orbitRef.current.target as THREE.Vector3;
                target = [trg.x, trg.y, trg.z];
            } else {
                // Walk/Panorama: compute synthetic target 2m ahead along camera look direction
                const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
                target = [
                    camera.position.x + dir.x * 2,
                    camera.position.y + dir.y * 2,
                    camera.position.z + dir.z * 2,
                ];
            }

            const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
            const yaw = Math.atan2(dir.x, dir.z);

            setCameraState(
                camPos,
                target,
                (camera as THREE.PerspectiveCamera).fov,
                yaw
            );
            prevTime.current = state.clock.elapsedTime;
        }
    });

    return null;
};

const Prewarm: React.FC = () => {
    const { gl, scene, camera } = useThree();
    useEffect(() => {
        gl.compile(scene, camera);
    }, [gl, scene, camera]);
    return null;
};

/**
 * ⚡ BgTransition: Smoothly lerps background color between day ↔ night
 */
const _dayColor = new THREE.Color();
const _nightColor = new THREE.Color();
const _currentBg = new THREE.Color();

const BgTransition: React.FC<{ dayColor: string; nightColor: string; lightingMode: 'day' | 'night' }> = ({ dayColor, nightColor, lightingMode }) => {
    const { scene } = useThree();
    const tRef = useRef(lightingMode === 'night' ? 1 : 0);

    useFrame((_, delta) => {
        // Sky mesh controls scene.background = null when active.
        // BgTransition only sets a solid color — LightingManager overrides it
        // with null when sky is visible, so order doesn't matter.
        const target = lightingMode === 'night' ? 1 : 0;
        const t = THREE.MathUtils.lerp(tRef.current, target, Math.min(1, 3.0 * delta));
        tRef.current = t;
        _dayColor.set(dayColor);
        _nightColor.set(nightColor);
        _currentBg.lerpColors(_dayColor, _nightColor, t);
        scene.background = _currentBg;
    });

    return null;
};

/**
 * ⚡ MemoizedWalls: Prevents re-render of all lines when only mode changes.
 * Walls don't need to know about interactionMode3D for GEOMETRY — only for click handlers.
 */
const MemoizedStaticGroup = React.memo<{
    wallIds: string[];
    areaIds: string[];
    externalAreaIds: string[];
}>(({ wallIds, areaIds, externalAreaIds }) => {

    // ⚡ Progressive Background Mounting:
    // Mounting 5,000 React-Three-Fiber nodes at once blocks the main thread for 15+ seconds.
    // We chunk them into batches so the app remains instantly responsive.
    const [renderLimit, setRenderLimit] = useState(50);

    // Reset render limit if the scene changes drastically (e.g. loading a new project)
    // but don't reset for small edits where the lengths are roughly the same.
    useEffect(() => {
        if (wallIds.length + areaIds.length + externalAreaIds.length < renderLimit) {
            setRenderLimit(50);
        }
    }, [wallIds.length, areaIds.length, externalAreaIds.length]);

    useEffect(() => {
        const totalElements = wallIds.length + areaIds.length + externalAreaIds.length;
        if (renderLimit < totalElements) {
            const timer = setTimeout(() => {
                // Mount 25 more elements every 50ms in the background to ensure 60fps in the Main Thread Event Loop
                setRenderLimit(prev => Math.min(prev + 25, totalElements));
            }, 50);
            return () => clearTimeout(timer);
        }
    }, [renderLimit, wallIds.length, areaIds.length, externalAreaIds.length]);

    // Prioritize drawing areas first, then external areas, then walls
    let rem = renderLimit;
    const visibleAreas = areaIds.slice(0, rem);
    rem = Math.max(0, rem - visibleAreas.length);
    const visibleExternalAreas = externalAreaIds.slice(0, rem);
    rem = Math.max(0, rem - visibleExternalAreas.length);
    const visibleWalls = wallIds.slice(0, rem);

    return (
        <group name="static">
            {visibleAreas.map((id) => (
                <SceneErrorBoundary key={id} name={`Area-${id}`}>
                    <Area3D areaId={id} />
                </SceneErrorBoundary>
            ))}

            {visibleExternalAreas.map((id) => (
                <SceneErrorBoundary key={id} name={`ExternalArea-${id}`}>
                    <ExternalArea3D areaId={id} />
                </SceneErrorBoundary>
            ))}

            {visibleWalls.map((id) => (
                <SceneErrorBoundary key={id} name={`Line-${id}`}>
                    <Wall3D wallId={id} />
                </SceneErrorBoundary>
            ))}
        </group>
    );
});

export const Scene3D: React.FC = () => {
    // ── Runtime renderer selection with automatic fallback ───────────────────
    // Start with the probed result. If the worker subsequently fails to create
    // a WebGL context (e.g. Edge privacy/security settings disable it for
    // workers at a driver level that the main-thread probe didn't catch),
    // the ERROR message from the worker triggers a fallback to the R3F renderer.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const [useOffscreen, setUseOffscreen] = React.useState(OFFSCREEN_SUPPORTED);

    // eslint-disable-next-line react-hooks/rules-of-hooks
    React.useEffect(() => {
        if (!useOffscreen) return;
        // Listen for worker-level errors BEFORE the worker is fully initialised.
        // The RenderWorkerManager re-exports errors via the window error handler
        // AND via the 'ERROR' worker message.
        const unsub = RenderWorkerManager.onMessage('ERROR' as any, (payload: any) => {
            const msg: string = payload?.message ?? '';
            if (msg.toLowerCase().includes('webgl') || msg.toLowerCase().includes('context')) {
                console.warn('[Scene3D] WebGL worker error — falling back to R3F renderer:', msg);
                setUseOffscreen(false);
            }
        });
        return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [useOffscreen]);

    if (useOffscreen) {
        return <OffscreenScene3D />;
    }

    // ── LEGACY R3F RENDERER ───────────────────────────────────────────────────
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const wallIds = useSceneStore(useShallow((s) => Object.keys(s.activeLayer.lines)));
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const areaIds = useSceneStore(useShallow((s) => Object.keys(s.activeLayer.areas)));
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const externalAreaIds = useSceneStore(useShallow((s) => Object.keys(s.activeLayer.externalAreas)));

    // UI Selectors (Individual fields)
    const clearSelection = useUIStore((s) => s.clearSelection);
    const theme = useUIStore((s) => s.theme);
    const interactionMode3D = useUIStore((s) => s.interactionMode3D);
    const viewMode = useUIStore((s) => s.viewMode);
    const performanceMode = useUIStore((s) => s.performanceMode);
    const lightingMode = useUIStore((s) => s.lightingMode);
    const assetLightMetas = useUIStore((s) => s.assetLightMetas);

    const orbitRef = useRef<any>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera>(null);

    // Background colors
    const nightBg = '#0b1020';
    // EDIT mode: clean white (light theme) or dark navy (dark theme)
    // WALK / PANORAMA mode: medium gray platform (#605e5e)
    const editDayBg = theme === 'dark' ? '#080c18' : '#ffffff';
    const walkDayBg = theme === 'dark' ? '#080c18' : '#605e5e';
    const dayBg = interactionMode3D === 'EDIT' ? editDayBg : walkDayBg;
    const bgColor = lightingMode === 'night' ? nightBg : dayBg;

    const [isLightTransitioning, setIsLightTransitioning] = useState(false);
    const handleTransitionChange = useCallback((transitioning: boolean) => {
        setIsLightTransitioning(transitioning);
    }, []);

    const gridMajor = theme === 'dark' ? '#003344' : '#e2e6eb';
    const gridMinor = theme === 'dark' ? '#1a2a3a' : '#d4dade';

    const isLow = performanceMode === 'LOW';
    const isEditMode = interactionMode3D === 'EDIT';

    // ⚡ EDIT mode: lower DPR since overhead view doesn't need pixel-perfect rendering
    // WALK/RENDER: higher DPR for quality
    const dpr: [number, number] = isLow
        ? [0.7, 1]
        : isEditMode ? [1, 1] : [1, 1.5];

    // ⚡ Stable GL config — DON'T change toneMapping on mode switch (causes WebGL reconfig!)
    const glConfig = useMemo(() => ({
        antialias: !isLow,
        powerPreference: 'high-performance' as const,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.0, // 🔥 lowered from 1.1 — LightingManager drives this dynamically
    }), [isLow]);

    useEffect(() => {
        if (!cameraRef.current) return;
        cameraRef.current.fov = interactionMode3D === 'WALK' ? 60 : 50;
        cameraRef.current.updateProjectionMatrix();
    }, [interactionMode3D]);

    // Cleanup geometry worker when Scene3D unmounts
    useEffect(() => {
        return () => { disposeGeometryWorker(); };
    }, []);

    const handleClearClick = useCallback((e: any) => {
        e.stopPropagation();
        clearSelection();
    }, [clearSelection]);

    return (
        <div className="canvas-container" style={{ width: '100%', height: '100%' }}>
            {/* GizmoHUD lives OUTSIDE Canvas — avoids R3F reconciler boundary issues */}
            <GizmoHUD />
            <Canvas
                frameloop={viewMode === '3d' ? 'always' : 'never'}
                shadows={isEditMode ? false : 'percentage'}
                dpr={dpr}
                gl={glConfig}
                camera={{
                    position: [7, 5, 7],
                    near: 0.1,
                    far: 500,
                    fov: 50,
                }}
                onCreated={({ camera }) => {
                    cameraRef.current = camera as THREE.PerspectiveCamera;
                }}
            >
                <Prewarm />
                <CameraSync orbitRef={orbitRef} interactionMode={interactionMode3D} />
                {/* {import.meta.env.DEV && <Stats className="fps-stats" />} */}
                <FrameGate mode={interactionMode3D} />
                <BgTransition dayColor={dayBg} nightColor={nightBg} lightingMode={lightingMode} />

                <LightingManager
                    mode={interactionMode3D}
                    lightingMode={lightingMode}
                    quality={isLow ? 'LOW' : 'HIGH'}
                    assetLightMetas={assetLightMetas}
                    onTransitionChange={handleTransitionChange}
                />

                {/* 🌍 IBL Environment — THIS CHANGES EVERYTHING
                     Wrapped in Suspense: Environment fetches HDR from CDN (raw.githack.com)
                     via React Suspense. Without this wrapper the Canvas would suspend/crash
                     while the fetch is in-flight. Fallback=null means the scene renders
                     immediately; the HDRI silently loads in and improves quality. */}
                <Suspense fallback={null}>
                    <Environment
                        preset={lightingMode === 'night' ? 'night' : 'park'}
                        background={false}
                        resolution={256}
                        environmentIntensity={lightingMode === 'night' ? 0.1 : 0.6}
                    />
                </Suspense>

                <Grid
                    visible={interactionMode3D === 'EDIT'}
                    args={[80, 80]}
                    cellSize={0.5}
                    sectionSize={5}
                    cellColor={gridMinor}
                    sectionColor={gridMajor}
                    fadeDistance={50}
                    fadeStrength={1.2}
                    infiniteGrid
                />

                {USE_CHUNK_RENDERER ? (
                    // 🔥 NEW: Chunk-based imperative renderer
                    // One component manages ALL walls via SceneManager + WorkerManager
                    // No React node per wall — zero React bottleneck
                    <>
                        <SceneAdapter />
                        {/* Areas still handled by legacy Area3D during Phase 1 */}
                        {areaIds.map((id) => (
                            <SceneErrorBoundary key={id} name={`Area-${id}`}>
                                <Area3D areaId={id} />
                            </SceneErrorBoundary>
                        ))}
                        {externalAreaIds.map((id) => (
                            <SceneErrorBoundary key={id} name={`ExternalArea-${id}`}>
                                <ExternalArea3D areaId={id} />
                            </SceneErrorBoundary>
                        ))}
                    </>
                ) : (
                    // 🔙 LEGACY: One React component per wall (keep as rollback)
                    <MemoizedStaticGroup wallIds={wallIds} areaIds={areaIds} externalAreaIds={externalAreaIds} />
                )}

                <group name="dynamic">
                    <Items3D />
                </group>

                <group name="preview">
                    <HolePreview3D />
                    <ItemPreview3D />
                </group>

                <mesh visible={interactionMode3D === 'PANORAMA'} scale={[-1, 1, 1]}>
                    <sphereGeometry args={[80, 48, 48]} />
                    <meshBasicMaterial color={bgColor} side={THREE.BackSide} />
                </mesh>

                <OrbitControls
                    ref={orbitRef}
                    makeDefault
                    enabled={interactionMode3D === 'EDIT' || interactionMode3D === 'RENDER'}
                    enableDamping={false}
                />

                <Player3D
                    enabled={interactionMode3D === 'WALK' || interactionMode3D === 'PANORAMA'}
                    isStatic={interactionMode3D === 'PANORAMA'}
                />

                <GizmoHelper alignment="bottom-right" margin={[60, 60]}>
                    <GizmoViewport
                        axisColors={['#ff3b30', '#34c759', '#29b0a1']} // Red, Green, Teal (Z axis)
                        labelColor="white"
                    />
                </GizmoHelper>

                <mesh
                    visible={interactionMode3D === 'EDIT'}
                    rotation={[-Math.PI / 2, 0, 0]}
                    position={[0, -0.01, 0]}
                    onClick={handleClearClick}
                >
                    <planeGeometry args={[100, 100]} />
                    <meshBasicMaterial transparent opacity={0} />
                </mesh>
            </Canvas>

            {/* 🌗 Transition overlay */}
            {isLightTransitioning && (
                <div style={{
                    position: 'absolute',
                    top: 0, left: 0, right: 0, bottom: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: lightingMode === 'night'
                        ? 'rgba(0,0,0,0.3)'
                        : 'rgba(255,255,255,0.15)',
                    pointerEvents: 'none',
                    transition: 'opacity 0.3s ease',
                    zIndex: 10,
                }}>
                    <div style={{
                        color: lightingMode === 'night' ? '#6ea8fe' : '#ffc107',
                        fontSize: '14px',
                        fontFamily: 'system-ui, sans-serif',
                        fontWeight: 500,
                        letterSpacing: '0.5px',
                        opacity: 0.8,
                    }}>
                        {lightingMode === 'night' ? '🌙 Switching to Night...' : '☀️ Switching to Day...'}
                    </div>
                </div>
            )}
            {/* Wall face-selection tooltip — DOM overlay outside Canvas */}
           { (viewMode === '3d' && interactionMode3D === 'EDIT')  &&  <WallFaceTooltip /> }
            
            {/* Selection context action menu - Fixed DOM overlay */}
            { (viewMode === '3d' && interactionMode3D === 'EDIT')  && <SelectionContextMenu />}
        </div>
    );
};
