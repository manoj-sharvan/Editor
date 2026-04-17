/**
 * CameraStudioOverlay.tsx
 * Root orchestrator for the Video Render / Camera Studio feature.
 * Full-screen overlay that composes all camera studio sub-components.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Typography, Paper } from '@mui/material';
import { useUIStore } from '../../store/uiStore';
import { useAuthStore } from '../../store/authStore';
import { useNotificationStore } from '../../store/notificationStore';
import { RenderWorkerManager } from '../../renderer/3d/core/RenderWorkerManager';
import { RenderService } from '../../services/renderService';
import { getEditor2DWorker } from '../../renderer/2d/canvas/editor2dWorkerRef';
import { useCameraPlayback } from './hooks/useCameraPlayback';
import { useLensManagement } from './hooks/useLensManagement';
import { useInteractionHandlers } from './hooks/useInteractionHandlers';
import { getTotalDuration } from './utils/cameraPathUtils';
import { createCompleteExportData } from './utils/cameraExportUtils';
import { CANVAS_TO_WORLD_SCALE, EYE_HEIGHT, DEFAULT_FOV } from './utils/cameraConstants';
import { useSceneStore } from '../../store/sceneStore';
import { useUserFeatureStore } from '../../store/userFeatureStore';
import * as FEATURE from '../../core/constants/featureConstants';
import type { Lens, Point2D } from './types/cameraTypes';
import VideoTopBar from './components/VideoTopBar';
import VideoStoryboardPanel from './components/VideoStoryboardPanel';
import VideoTimelineScrubber from './components/VideoTimelineScrubber';
import VideoRightInspectorPanel from './components/VideoRightInspectorPanel';

const TEAL = '#1E8F82';

// ── Path-point hit-testing ─────────────────────────────────────────────────
// Returns which point of which lens is under the cursor, or null.
// 'body' means the cursor is on the path line itself (not a handle).
type PointHit = { lensId: string; pointType: 'start' | 'end' | 'control' | 'body' };

/** Distance from point (px,py) to line segment (ax,ay)-(bx,by). */
function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax, dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.sqrt((px - ax) ** 2 + (py - ay) ** 2);
    let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const projX = ax + t * dx, projY = ay + t * dy;
    return Math.sqrt((px - projX) ** 2 + (py - projY) ** 2);
}

function hitTestPathPoints(
    world: { x: number; y: number },
    lenses: Lens[],
    zoom: number,
): PointHit | null {
    const HIT_RADIUS = 14 / zoom;
    const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
        Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

    for (const lens of lenses) {
        // 1) Check individual handle points first (higher priority)
        if (dist(world, lens.path.start) < HIT_RADIUS) {
            return { lensId: lens.id, pointType: 'start' };
        }

        if (lens.type === 'STRAIGHT') {
            if (dist(world, lens.path.end) < HIT_RADIUS) {
                return { lensId: lens.id, pointType: 'end' };
            }
        }

        if (lens.type === 'CURVED') {
            if (dist(world, lens.path.control) < HIT_RADIUS) {
                return { lensId: lens.id, pointType: 'control' };
            }
            if (dist(world, lens.path.end) < HIT_RADIUS) {
                return { lensId: lens.id, pointType: 'end' };
            }
        }

        // 2) Check path line body (click anywhere on the line to drag whole path)
        if (lens.type === 'STRAIGHT') {
            const d = distToSegment(
                world.x, world.y,
                lens.path.start.x, lens.path.start.y,
                lens.path.end.x, lens.path.end.y,
            );
            if (d < HIT_RADIUS) return { lensId: lens.id, pointType: 'body' };
        }

        if (lens.type === 'CURVED') {
            // Sample the quadratic bezier and check distance to each segment
            const { start, control, end } = lens.path;
            const SAMPLES = 20;
            let prevX = start.x, prevY = start.y;
            for (let i = 1; i <= SAMPLES; i++) {
                const t = i / SAMPLES;
                const mt = 1 - t;
                const cx = mt * mt * start.x + 2 * mt * t * control.x + t * t * end.x;
                const cy = mt * mt * start.y + 2 * mt * t * control.y + t * t * end.y;
                const d = distToSegment(world.x, world.y, prevX, prevY, cx, cy);
                if (d < HIT_RADIUS) return { lensId: lens.id, pointType: 'body' };
                prevX = cx; prevY = cy;
            }
        }

        // Vertical lens: single point — already handled by start handle above,
        // but add a slightly larger hit area for body
        if (lens.type === 'VERTICAL') {
            if (dist(world, lens.path.start) < HIT_RADIUS * 1.5) {
                return { lensId: lens.id, pointType: 'body' };
            }
        }
    }
    return null;
}

export const CameraStudioOverlay: React.FC = () => {
    const exitCameraStudio = useUIStore(s => s.exitCameraStudio);
    const lightingMode = useUIStore(s => s.lightingMode);
    const lenses = useUIStore(s => s.cameraStudio.lenses);
    const authoringMode = useUIStore(s => s.cameraStudio.authoringMode);
    const selectedLensId = useUIStore(s => s.cameraStudio.selectedLensId);
    const currentCameraState = useUIStore(s => s.cameraStudio.currentCameraState);
    const setCameraStudioExporting = useUIStore(s => s.setCameraStudioExporting);
    const { showNotification } = useNotificationStore();
    const { user, projectBasicDetails } = useAuthStore();

    const centerRef = useRef<HTMLDivElement>(null);
    const captureRef = useRef<HTMLDivElement>(null);
    const totalDuration = getTotalDuration(lenses);

    // Hooks
    const playback = useCameraPlayback();
    const lensManagement = useLensManagement();
    const interaction = useInteractionHandlers(lensManagement);

    // Enter camera studio mode in the 3D worker
    useEffect(() => {
        RenderWorkerManager.enterCameraStudio();
        return () => {
            RenderWorkerManager.exitCameraStudio();
        };
    }, []);

    // Sync day/night lighting mode to 3D worker preview while camera studio is open.
    // SceneBridge's normal subscriber handles this in the regular 3D view, but camera
    // studio mode bypasses that path, so we push the update directly here.
    useEffect(() => {
        const { sunAzimuth, sunAltitude, nightLightOn, assetLightMetas,
                assetLightIntensity, assetLightTemperature,
                envUrl, envEnabled, envBackground, performanceMode, theme } = useUIStore.getState();
        RenderWorkerManager.send('LIGHTING_UPDATE', {
            mode: 'RENDER',
            lightingMode,
            theme,
            quality: performanceMode === 'LOW' ? 'LOW' : 'HIGH',
            performanceMode,
            sunAzimuth,
            sunAltitude,
            nightLightOn,
            assetLightMetas,
            assetLightIntensity,
            assetLightTemperature,
            envUrl,
            envEnabled,
            envBackground,
        });
    }, [lightingMode]);

    // Sync selected lens properties to 3D preview when they change
    // (FOV, rotation, height, pitch changes from sliders in RightInspectorPanel)
    useEffect(() => {
        if (!selectedLensId || !lenses.length) return;
        const lens = lenses.find((l: any) => l.id === selectedLensId);
        if (!lens) return;

        // Don't override during playback — the RAF loop handles it
        const { isPlaying } = useUIStore.getState().cameraStudio;
        if (isPlaying) return;

        const startPt = lens.path.start;
        const camX = startPt.x * CANVAS_TO_WORLD_SCALE;
        const camZ = startPt.y * CANVAS_TO_WORLD_SCALE;
        const height = lens.type === 'VERTICAL'
            ? (lens.path as any).startHeight ?? EYE_HEIGHT
            : (lens as any).startHeight ?? EYE_HEIGHT;
        const fov = lens.fov ?? DEFAULT_FOV;
        const rotation = ('rotation' in lens && lens.rotation != null)
            ? (lens.rotation as number) * Math.PI / 180
            : 0;
        const pitch = ('pitch' in lens && (lens as any).pitch != null)
            ? ((lens as any).pitch as number) * Math.PI / 180
            : 0;
        const lookAhead = 2;
        const horizontalDist = lookAhead * Math.cos(pitch);

        RenderWorkerManager.updateCameraStudioState({
            position: [camX, height, camZ],
            lookAt: [
                camX + Math.cos(rotation) * horizontalDist,
                height + Math.sin(pitch) * lookAhead,
                camZ + Math.sin(rotation) * horizontalDist,
            ],
            fov,
        });
    }, [lenses, selectedLensId]);

    // Handle exit
    const handleExit = useCallback(() => {
        playback.pause();
        exitCameraStudio();
    }, [playback, exitCameraStudio]);

    // Handle export (Render 4K Video)
    const handleExport = useCallback(async () => {
        if (!currentCameraState || lenses.length === 0) {
            showNotification('Add camera path keyframes before rendering.', 'warning');
            return;
        }

        if (!user?.userId || !projectBasicDetails?.projectId) {
            showNotification('Unable to render: missing project details.', 'error');
            return;
        }

        setCameraStudioExporting(true);
        showNotification('Preparing 4K video render...', 'info');

        try {
            const project = useSceneStore.getState().project;
            const exportData = createCompleteExportData(
                lenses,
                currentCameraState,
                lightingMode,
                JSON.stringify(project),
            );

            const featureStatusMap = useUserFeatureStore.getState().featureStatus;
            const featureCode = featureStatusMap[FEATURE.VIDEO_RENDERING_4K]?.featureCode;

            await RenderService.generate4KVideoRendering(
                projectBasicDetails.projectId.toString(),
                user.userId,
                exportData,
                {
                    renderType: 'video',
                    renderQuality: featureCode,
                },
            );

            showNotification('4K video render submitted successfully!', 'success');
        } catch (error: any) {
            const msg = error.response?.data?.message || 'Video render failed.';
            showNotification(msg, 'error');
            console.error('[CameraStudio] Export failed:', error);
        } finally {
            setCameraStudioExporting(false);
        }
    }, [lenses, currentCameraState, lightingMode, user, projectBasicDetails, setCameraStudioExporting, showNotification]);

    // Handle keyboard events
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Don't intercept when typing in input fields
            const target = e.target as HTMLElement;
            if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
                return;
            }
            if (e.key === 'Escape') {
                if (useUIStore.getState().cameraStudio.authoringMode) {
                    interaction.handleCancel();
                } else {
                    handleExit();
                }
            }
            if (e.key === ' ') {
                e.preventDefault();
                if (playback.isPlaying) playback.pause();
                else playback.play();
            }
            if (e.key === 'Delete' || e.key === 'Backspace') {
                const selectedId = useUIStore.getState().cameraStudio.selectedLensId;
                if (selectedId) lensManagement.deleteLens(selectedId);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [playback, interaction, lensManagement, handleExit]);

    // ── Center area interaction for authoring mode.
    //    The center area is pointerEvents:'none' so wheel/pan/drag pass through.
    //    When authoring, we overlay an invisible capture layer (pointerEvents:'auto')
    //    that intercepts left-clicks and hover, but forwards wheel + right-click.

    // Post a DOM_EVENT message directly to the 2D worker, using the same
    // coordinate transform as the Editor2D canvas proxy. This bypasses the
    // need for synthetic event dispatching entirely.
    const postDomEventToWorker = useCallback((e: PointerEvent | WheelEvent | React.PointerEvent | React.WheelEvent) => {
        const worker = getEditor2DWorker();
        if (!worker) return;
        const canvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const nativeEvt = 'nativeEvent' in e ? e.nativeEvent : e;
        worker.postMessage({
            type: 'DOM_EVENT',
            payload: {
                type: nativeEvt.type,
                clientX: nativeEvt.clientX - rect.left,
                clientY: nativeEvt.clientY - rect.top,
                deltaY: 'deltaY' in nativeEvt ? nativeEvt.deltaY : undefined,
                button: 'button' in nativeEvt ? nativeEvt.button : undefined,
                pointerId: 'pointerId' in nativeEvt ? nativeEvt.pointerId : undefined,
                shiftKey: nativeEvt.shiftKey,
                ctrlKey: nativeEvt.ctrlKey,
                altKey: nativeEvt.altKey,
            },
        });
    }, []);

    // Convert screen coordinates to 2D world coordinates using the actual
    // canvas element's position, matching the Editor2D proxy's coordinate system.
    const screenToWorld = useCallback((clientX: number, clientY: number) => {
        const { panX, panY, zoom } = useUIStore.getState();
        const canvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
        const canvasRect = canvas?.getBoundingClientRect();
        const offsetX = canvasRect ? clientX - canvasRect.left : clientX;
        const offsetY = canvasRect ? clientY - canvasRect.top : clientY;
        return {
            x: (offsetX - panX) / zoom,
            y: (offsetY - panY) / zoom,
        };
    }, []);

    const handleAuthoringPointerDown = useCallback((e: React.PointerEvent) => {
        // Only capture left-click (button 0) for authoring
        if (e.button !== 0) {
            // Right/middle clicks: let them fall through to the canvas for pan.
            // The authoring capture layer is pointerEvents:'auto', so we need
            // to forward to the worker since the canvas can't receive these.
            e.preventDefault(); // Prevent context menu
            postDomEventToWorker(e);

            // Also wire up window-level move/up for this pan gesture
            const moveFn = (me: PointerEvent) => {
                if (me.buttons > 0) {
                    const worker = getEditor2DWorker();
                    const canvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
                    if (worker && canvas) {
                        const rect = canvas.getBoundingClientRect();
                        worker.postMessage({ type: 'DOM_EVENT', payload: {
                            type: 'pointermove',
                            clientX: me.clientX - rect.left,
                            clientY: me.clientY - rect.top,
                            button: me.button, buttons: me.buttons,
                            shiftKey: me.shiftKey, ctrlKey: me.ctrlKey, altKey: me.altKey,
                        }});
                    }
                }
            };
            const upFn = (me: PointerEvent) => {
                const worker = getEditor2DWorker();
                const canvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
                if (worker && canvas) {
                    const rect = canvas.getBoundingClientRect();
                    worker.postMessage({ type: 'DOM_EVENT', payload: {
                        type: 'pointerup',
                        clientX: me.clientX - rect.left,
                        clientY: me.clientY - rect.top,
                        button: me.button,
                        shiftKey: me.shiftKey, ctrlKey: me.ctrlKey, altKey: me.altKey,
                    }});
                }
                window.removeEventListener('pointermove', moveFn);
                window.removeEventListener('pointerup', upFn);
            };
            window.addEventListener('pointermove', moveFn);
            window.addEventListener('pointerup', upFn);
            return;
        }
        e.stopPropagation();
        e.preventDefault();
        const world = screenToWorld(e.clientX, e.clientY);
        interaction.handleCanvasClick(world.x, world.y);
    }, [interaction, screenToWorld, postDomEventToWorker]);

    const handleAuthoringWheel = useCallback((e: React.WheelEvent) => {
        postDomEventToWorker(e);
        e.stopPropagation();
    }, [postDomEventToWorker]);

    const handleAuthoringMouseMove = useCallback((e: React.MouseEvent) => {
        const world = screenToWorld(e.clientX, e.clientY);
        interaction.handleCanvasHover(world.x, world.y);
    }, [interaction, screenToWorld]);

    // ── Select mode: drag on camera indicator to rotate / adjust FOV ────
    const [isDraggingIndicator, setIsDraggingIndicator] = useState(false);
    const dragRef = useRef<{
        type: 'rotation' | 'fov-left' | 'fov-right';
        lensId: string;
        cameraPos: { x: number; y: number };
        startRotRad: number;
        startFov: number;
    } | null>(null);

    // ── Select mode: drag path points to adjust lens paths ────
    const [isDraggingPoint, setIsDraggingPoint] = useState(false);
    const pointDragRef = useRef<{
        lensId: string;
        pointType: 'start' | 'end' | 'control' | 'body';
        lastWorld?: { x: number; y: number }; // for body drag delta tracking
    } | null>(null);

    // ── Select mode: indicator drag + lens selection via window listeners.
    //    centerRef is pointerEvents:'none' so events naturally reach the Editor2D
    //    canvas for pan/zoom. We listen on window to intercept indicator drags
    //    and cancel the worker's pan when we handle them ourselves.
    useEffect(() => {
        const dist = (a: {x:number;y:number}, b: {x:number;y:number}) =>
            Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

        const onPointerDown = (e: PointerEvent) => {
            // Only left-click for indicator interaction
            if (e.button !== 0) return;

            // Skip if in authoring mode — the capture layer handles it
            const { cameraStudio } = useUIStore.getState();
            if (cameraStudio.authoringMode) return;

            // Check if inside center area bounds
            const el = centerRef.current;
            if (!el) return;
            const bounds = el.getBoundingClientRect();
            if (e.clientX < bounds.left || e.clientX > bounds.right ||
                e.clientY < bounds.top || e.clientY > bounds.bottom) return;

            const sid = cameraStudio.selectedLensId;
            if (!sid) {
                // No lens selected — try path point hit-test to select + start drag
                const world = screenToWorld(e.clientX, e.clientY);
                const { zoom } = useUIStore.getState();
                const pointHit = hitTestPathPoints(world, cameraStudio.lenses, zoom);
                if (pointHit) {
                    e.stopImmediatePropagation();
                    e.preventDefault();
                    // Release pointer capture from Editor2D canvas to prevent
                    // competing pan gestures during our drag operation
                    const editorCanvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
                    if (editorCanvas && e.pointerId !== undefined) {
                        try { editorCanvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
                    }
                    // Select the lens
                    useUIStore.getState().setCameraStudioSelectedLens(pointHit.lensId);
                    // Start drag immediately
                    pointDragRef.current = {
                        lensId: pointHit.lensId,
                        pointType: pointHit.pointType,
                        lastWorld: pointHit.pointType === 'body' ? { x: world.x, y: world.y } : undefined,
                    };
                    setIsDraggingPoint(true);
                    return;
                }
                interaction.handleCanvasClick(world.x, world.y);
                return;
            }

            const lens = cameraStudio.lenses.find((l: any) => l.id === sid);
            if (!lens) return;

            const world = screenToWorld(e.clientX, e.clientY);
            const cp = lens.path.start;
            const rot = (lens.rotation ?? 0) * Math.PI / 180;
            const { zoom } = useUIStore.getState();
            const fov = lens.fov ?? 50;
            const halfFov = (fov * Math.PI / 180) / 2;
            const coneLen = 50 / zoom;
            const lookDist = 80 / zoom;
            const fovL = { x: cp.x + Math.cos(rot - halfFov) * coneLen, y: cp.y + Math.sin(rot - halfFov) * coneLen };
            const fovR = { x: cp.x + Math.cos(rot + halfFov) * coneLen, y: cp.y + Math.sin(rot + halfFov) * coneLen };
            const crosshair = { x: cp.x + Math.cos(rot) * lookDist, y: cp.y + Math.sin(rot) * lookDist };
            const hitR = 20 / zoom;

            let dragType: 'rotation' | 'fov-left' | 'fov-right' | null = null;

            if (dist(world, fovL) < hitR) {
                dragType = 'fov-left';
            } else if (dist(world, fovR) < hitR) {
                dragType = 'fov-right';
            } else if (dist(world, crosshair) < hitR) {
                dragType = 'rotation';
            } else {
                // Check camera dot / FOV cone / dashed line
                const distFromCam = dist(world, cp);
                const dxLine = crosshair.x - cp.x;
                const dyLine = crosshair.y - cp.y;
                const lenSq = dxLine * dxLine + dyLine * dyLine;
                let distToLine = distFromCam;
                if (lenSq > 0) {
                    let proj = ((world.x - cp.x) * dxLine + (world.y - cp.y) * dyLine) / lenSq;
                    proj = Math.max(0, Math.min(1, proj));
                    const px = cp.x + proj * dxLine;
                    const py = cp.y + proj * dyLine;
                    distToLine = Math.sqrt((world.x - px) ** 2 + (world.y - py) ** 2);
                }
                if (distFromCam < coneLen * 1.2 || distToLine < hitR) {
                    dragType = 'rotation';
                }
            }

            if (!dragType) {
                // Not on indicator — try path point hit-test first
                const pointHit = hitTestPathPoints(world, cameraStudio.lenses, zoom);
                if (pointHit) {
                    // Prevent canvas pan
                    e.stopImmediatePropagation();
                    e.preventDefault();
                    // Release pointer capture from Editor2D canvas
                    const editorCanvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
                    if (editorCanvas && e.pointerId !== undefined) {
                        try { editorCanvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
                    }
                    pointDragRef.current = {
                        lensId: pointHit.lensId,
                        pointType: pointHit.pointType,
                        lastWorld: pointHit.pointType === 'body' ? { x: world.x, y: world.y } : undefined,
                    };
                    setIsDraggingPoint(true);
                    return;
                }
                // Not on indicator or point — let the canvas handle panning normally.
                // Also try lens hit-test / selection.
                interaction.handleCanvasClick(world.x, world.y);
                return;
            }

            // Hit an indicator! Stop event from reaching the canvas proxy entirely.
            e.stopImmediatePropagation();
            e.preventDefault();
            // Release pointer capture from Editor2D canvas
            const editorCanvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
            if (editorCanvas && e.pointerId !== undefined) {
                try { editorCanvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
            }

            dragRef.current = { type: dragType, lensId: sid, cameraPos: cp, startRotRad: rot, startFov: fov };
            setIsDraggingIndicator(true);
        };

        const lastThrottleRef = { current: 0 };

        const onPointerMove = (e: PointerEvent) => {
            // Throttle drag updates to ~60fps
            const now = performance.now();
            if (now - lastThrottleRef.current < 16) return;
            lastThrottleRef.current = now;

            // ── Path point dragging ──
            if (pointDragRef.current) {
                const pd = pointDragRef.current;
                const world = screenToWorld(e.clientX, e.clientY);

                const { lenses } = useUIStore.getState().cameraStudio;
                const lens = lenses.find((l: any) => l.id === pd.lensId);
                if (!lens) return;

                let newPath: any;

                if (pd.pointType === 'body') {
                    // ── Whole-path drag: move ALL points by the same delta ──
                    const last = pd.lastWorld ?? world;
                    const dx = world.x - last.x;
                    const dy = world.y - last.y;
                    pd.lastWorld = { x: world.x, y: world.y };

                    if (lens.type === 'STRAIGHT') {
                        newPath = {
                            ...lens.path,
                            start: { x: lens.path.start.x + dx, y: lens.path.start.y + dy },
                            end: { x: lens.path.end.x + dx, y: lens.path.end.y + dy },
                        };
                    } else if (lens.type === 'CURVED') {
                        newPath = {
                            ...lens.path,
                            start: { x: lens.path.start.x + dx, y: lens.path.start.y + dy },
                            control: { x: lens.path.control.x + dx, y: lens.path.control.y + dy },
                            end: { x: lens.path.end.x + dx, y: lens.path.end.y + dy },
                        };
                    } else if (lens.type === 'VERTICAL') {
                        newPath = {
                            ...lens.path,
                            start: { x: lens.path.start.x + dx, y: lens.path.start.y + dy },
                        };
                    }
                } else {
                    // ── Individual point drag ──
                    const newPoint: Point2D = { x: world.x, y: world.y };

                    if (lens.type === 'STRAIGHT') {
                        newPath = {
                            ...lens.path,
                            [pd.pointType]: newPoint,
                        };
                    } else if (lens.type === 'CURVED') {
                        newPath = {
                            ...lens.path,
                            [pd.pointType]: newPoint,
                        };
                    } else if (lens.type === 'VERTICAL') {
                        newPath = {
                            ...lens.path,
                            start: newPoint,
                        };
                    }
                }

                if (newPath) {
                    lensManagement.updateLensPath(pd.lensId, newPath);

                    // Update 3D preview to follow the start point
                    const startPt = newPath.start || lens.path.start;
                    const camX = startPt.x * CANVAS_TO_WORLD_SCALE;
                    const camZ = startPt.y * CANVAS_TO_WORLD_SCALE;
                    const height = lens.type === 'VERTICAL'
                        ? lens.path.startHeight ?? EYE_HEIGHT
                        : lens.startHeight ?? EYE_HEIGHT;
                    const rotation = ('rotation' in lens && lens.rotation != null)
                        ? (lens.rotation as number) * Math.PI / 180
                        : 0;
                    RenderWorkerManager.updateCameraStudioState({
                        position: [camX, height, camZ],
                        lookAt: [camX + Math.cos(rotation), height, camZ + Math.sin(rotation)],
                        fov: lens.fov ?? DEFAULT_FOV,
                    });
                }
                return;
            }

            // ── Indicator dragging ──
            if (!dragRef.current) return;

            const drag = dragRef.current;
            const world = screenToWorld(e.clientX, e.clientY);
            const cp = drag.cameraPos;
            const angleToCursor = Math.atan2(world.y - cp.y, world.x - cp.x);

            if (drag.type === 'rotation') {
                const newRotDeg = (angleToCursor * 180 / Math.PI);
                lensManagement.updateLensRotation(drag.lensId, newRotDeg);
                const camX = cp.x * CANVAS_TO_WORLD_SCALE;
                const camZ = cp.y * CANVAS_TO_WORLD_SCALE;
                const rad = angleToCursor;
                const lens = useUIStore.getState().cameraStudio.lenses.find((l: any) => l.id === drag.lensId);
                const height = (lens?.type === 'VERTICAL'
                    ? lens?.path.startHeight
                    : lens?.startHeight) ?? EYE_HEIGHT;
                RenderWorkerManager.updateCameraStudioState({
                    position: [camX, height, camZ],
                    lookAt: [camX + Math.cos(rad), height, camZ + Math.sin(rad)],
                    fov: lens?.fov ?? DEFAULT_FOV,
                });
            } else if (drag.type === 'fov-left') {
                const fixedR = drag.startRotRad + drag.startFov * Math.PI / 360;
                // Normalize angle difference to handle atan2 wrap-around
                let diff = fixedR - angleToCursor;
                diff = ((diff + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
                if (diff < 0) diff = 0; // cursor crossed past fixed edge
                let newFov = diff * 180 / Math.PI;
                newFov = Math.max(15, Math.min(150, newFov));
                const halfFovRad = newFov * Math.PI / 360;
                const newRotRad = fixedR - halfFovRad;
                const newRot = newRotRad * 180 / Math.PI;
                lensManagement.updateLensFOV(drag.lensId, newFov);
                lensManagement.updateLensRotation(drag.lensId, newRot);
                // Update 3D preview immediately
                const camX = cp.x * CANVAS_TO_WORLD_SCALE;
                const camZ = cp.y * CANVAS_TO_WORLD_SCALE;
                const lens = useUIStore.getState().cameraStudio.lenses.find((l: any) => l.id === drag.lensId);
                const height = (lens?.type === 'VERTICAL'
                    ? lens?.path.startHeight
                    : lens?.startHeight) ?? EYE_HEIGHT;
                RenderWorkerManager.updateCameraStudioState({
                    position: [camX, height, camZ],
                    lookAt: [camX + Math.cos(newRotRad), height, camZ + Math.sin(newRotRad)],
                    fov: newFov,
                });
            } else if (drag.type === 'fov-right') {
                const fixedL = drag.startRotRad - drag.startFov * Math.PI / 360;
                let diff = angleToCursor - fixedL;
                diff = ((diff + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
                if (diff < 0) diff = 0;
                let newFov = diff * 180 / Math.PI;
                newFov = Math.max(15, Math.min(150, newFov));
                const halfFovRad = newFov * Math.PI / 360;
                const newRotRad = fixedL + halfFovRad;
                const newRot = newRotRad * 180 / Math.PI;
                lensManagement.updateLensFOV(drag.lensId, newFov);
                lensManagement.updateLensRotation(drag.lensId, newRot);
                const camX = cp.x * CANVAS_TO_WORLD_SCALE;
                const camZ = cp.y * CANVAS_TO_WORLD_SCALE;
                const lens = useUIStore.getState().cameraStudio.lenses.find((l: any) => l.id === drag.lensId);
                const height = (lens?.type === 'VERTICAL'
                    ? lens?.path.startHeight
                    : lens?.startHeight) ?? EYE_HEIGHT;
                RenderWorkerManager.updateCameraStudioState({
                    position: [camX, height, camZ],
                    lookAt: [camX + Math.cos(newRotRad), height, camZ + Math.sin(newRotRad)],
                    fov: newFov,
                });
            }
        };

        const onPointerUp = () => {
            if (dragRef.current) {
                dragRef.current = null;
                setIsDraggingIndicator(false);
            }
            if (pointDragRef.current) {
                pointDragRef.current = null;
                setIsDraggingPoint(false);
            }
        };

        const onContextMenu = (e: MouseEvent) => {
            // Block context menu so right-click pan isn't interrupted
            const el = centerRef.current;
            if (!el) return;
            const bounds = el.getBoundingClientRect();
            if (e.clientX >= bounds.left && e.clientX <= bounds.right &&
                e.clientY >= bounds.top && e.clientY <= bounds.bottom) {
                e.preventDefault();
            }
        };

        window.addEventListener('pointerdown', onPointerDown, true); // capture phase
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('contextmenu', onContextMenu);
        return () => {
            window.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('contextmenu', onContextMenu);
        };
    }, [screenToWorld, interaction, lensManagement]);

    return (
        <Box
            sx={{
                position: 'fixed',
                inset: 0,
                zIndex: 1200,
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                pointerEvents: 'none', // let child panels opt-in
            }}
        >
            {/* Top Bar */}
            <VideoTopBar
                onExport={handleExport}
                onExit={handleExit}
                totalDuration={totalDuration}
            />

            {/* <LeftToolbar orientation="horizontal" /> */}

            {/* Main Content Area */}
            <Box sx={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
                {/* Left Storyboard Panel */}
                <VideoStoryboardPanel />

                {/* Center: 2D Canvas Area — Events are captured here and either
                    handled (indicator drag, lens selection) or forwarded to the
                    Editor2D canvas (pan, zoom, right-click). */}
                <Box
                    sx={{
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                    }}
                >
                    <Box
                        ref={centerRef}
                        sx={{
                            flex: 1,
                            position: 'relative',
                            overflow: 'hidden',
                            pointerEvents: 'none', // events fall through to the Editor2D canvas for pan/zoom
                             padding : 0
                        }}
                    >
                    {/* Authoring status badge + hint text */}
                    {authoringMode && (
                        <Box
                            sx={{
                                position: 'absolute',
                                top: 24,
                                left: 24,
                                zIndex: 10,
                                pointerEvents: 'none',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 1,
                            }}
                        >
                            {/* Drawing status badge */}
                            <Paper
                                elevation={0}
                                sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 1,
                                    px: 2,
                                    py: 1,
                                    borderRadius: '10px',
                                    bgcolor: 'rgba(255,255,255,0.95)',
                                    backdropFilter: 'blur(10px)',
                                    border: `1px solid ${TEAL}33`,
                                    boxShadow: '0 2px 12px rgba(0,0,0,0.08)',
                                }}
                            >
                                <Box
                                    sx={{
                                        width: 8,
                                        height: 8,
                                        borderRadius: '50%',
                                        bgcolor: TEAL,
                                        animation: 'cameraPulse 2s infinite',
                                        '@keyframes cameraPulse': {
                                            '0%': { opacity: 1, transform: 'scale(1)' },
                                            '50%': { opacity: 0.7, transform: 'scale(1.15)' },
                                            '100%': { opacity: 1, transform: 'scale(1)' },
                                        },
                                    }}
                                />
                                <Typography
                                    sx={{
                                        fontSize: '12px',
                                        fontWeight: 700,
                                        fontFamily: 'Nunito, sans-serif',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.05em',
                                        color: TEAL,
                                    }}
                                >
                                    Drawing: {authoringMode}
                                </Typography>
                            </Paper>

                            {/* Warning hint */}
                            <Paper
                                elevation={0}
                                sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 0.75,
                                    px: 1.5,
                                    py: 0.75,
                                    borderRadius: '8px',
                                    bgcolor: 'rgba(255,152,0,0.08)',
                                    border: '1px solid rgba(255,152,0,0.2)',
                                }}
                            >
                                <Typography
                                    sx={{
                                        fontSize: '11px',
                                        fontWeight: 600,
                                        fontFamily: 'Nunito, sans-serif',
                                        color: '#e65100',
                                    }}
                                >
                                    Please draw camera paths inside rooms only
                                </Typography>
                            </Paper>
                        </Box>
                    )}

                    {/* Empty state hint */}
                    {lenses.length === 0 && !authoringMode && (
                        <Box sx={{
                            position: 'absolute',
                            inset: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            pointerEvents: 'none',
                            color: 'rgba(0,0,0,0.15)',
                            fontSize: 14,
                            fontWeight: 500,
                        }}>
                            Select a tool from the left panel to start authoring camera paths
                        </Box>
                    )}

                    {/* Authoring capture layer — only active when drawing.
                        Captures left-clicks + mousemove for path authoring.
                        Wheel events are forwarded to the Editor2D canvas. */}
                    {authoringMode && (
                        <Box
                            ref={captureRef}
                            data-authoring-capture
                            onPointerDown={handleAuthoringPointerDown}
                            onMouseMove={handleAuthoringMouseMove}
                            onWheel={handleAuthoringWheel}
                            sx={{
                                position: 'absolute',
                                inset: 0,
                                pointerEvents: 'auto',
                                cursor: 'crosshair',
                                zIndex: 5,
                            }}
                        />
                    )}

                    {/* Select mode: indicator/point drag overlay — only active when
                        user is dragging FOV/rotation or a path point. Otherwise events
                        pass through to the canvas for pan/zoom. */}
                    {(isDraggingIndicator || isDraggingPoint) && (
                        <Box
                            sx={{
                                position: 'absolute',
                                inset: 0,
                                pointerEvents: 'auto',
                                cursor: isDraggingPoint ? 'move' : 'grabbing',
                                zIndex: 5,
                            }}
                        />
                    )}
                    </Box>

                    {/* Timeline Scrubber — nested inside center column, below canvas */}
                    <VideoTimelineScrubber
                        onPlay={playback.play}
                        onPause={playback.pause}
                        onReset={playback.reset}
                        onScrubTo={playback.scrubTo}
                        isPlaying={playback.isPlaying}
                    />
                </Box>

                {/* Right Inspector Panel */}
                <VideoRightInspectorPanel />
            </Box>
        </Box>
    );
};
