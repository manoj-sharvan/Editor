/**
 * CameraStudioManager.tsx
 * ---------------------------------------------------------------------------
 * Headless component (renders null) that runs all Camera Studio orchestration
 * logic. Mounted in App.tsx only when isCameraStudioOpen is true.
 *
 * Replaces CameraStudioContext/Provider by:
 *   - Calling singleton hooks (playback, interaction, lensManagement)
 *   - Running all effects (worker sync, keyboard, pointer listeners)
 *   - Populating cameraStudioBridge so leaf components can read shared state
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useAuthStore } from '../../store/authStore';
import { useUserFeatureStore } from '../../store/userFeatureStore';
import { useNotificationStore } from '../../store/notificationStore';
import { useSceneStore } from '../../store/sceneStore';
import { RenderWorkerManager } from '../../renderer/3d/core/RenderWorkerManager';
import { RenderService } from '../../services/renderService';
import { getEditor2DWorker } from '../../renderer/2d/canvas/editor2dWorkerRef';
import { useCameraPlayback } from './hooks/useCameraPlayback';
import { useLensManagement } from './hooks/useLensManagement';
import { useInteractionHandlers } from './hooks/useInteractionHandlers';
import { hitTestPathPoints } from './utils/cameraPathUtils';
import { createCompleteExportData } from './utils/cameraExportUtils';
import { CANVAS_TO_WORLD_SCALE, EYE_HEIGHT, DEFAULT_FOV } from './utils/cameraConstants';
import { cameraStudioBridge, clearBridge } from './cameraStudioBridge';
import { CommonConfirmation } from '../ui/components/CommonConfirmation';
import type { Point2D } from './types/cameraTypes';

export const VideoStudioManager: React.FC = () => {
    const exitCameraStudio = useUIStore(s => s.exitCameraStudio);
    const lightingMode = useUIStore(s => s.lightingMode);
    const lenses = useUIStore(s => s.cameraStudio.lenses);
    const selectedLensId = useUIStore(s => s.cameraStudio.selectedLensId);
    const currentCameraState = useUIStore(s => s.cameraStudio.currentCameraState);
    const setCameraStudioExporting = useUIStore(s => s.setCameraStudioExporting);
    const setRenderLoader = useUIStore(s => s.setRenderLoader);
    const { showNotification } = useNotificationStore();
    const { user, projectBasicDetails } = useAuthStore();

    // Drag state — refs only (cursor CSS toggled via DOM, no re-render needed)
    const isDraggingIndicatorRef = useRef(false);
    const isDraggingPointRef = useRef(false);

    // 4K render confirmation dialog state
    const [showExportConfirm, setShowExportConfirm] = useState(false);

    // ── Singleton hooks ──────────────────────────────────────────────────────
    const playback = useCameraPlayback();
    const lensManagement = useLensManagement();
    const interaction = useInteractionHandlers(lensManagement);

    // ── Callbacks ────────────────────────────────────────────────────────────

    const handleExit = useCallback(() => {
        playback.pause();
        exitCameraStudio();
    }, [playback, exitCameraStudio]);

    const handleExport = useCallback(() => {
        if (lenses.length === 0) {
            showNotification('Add camera path keyframes before rendering.', 'warning');
            return;
        }
        if (!user?.userId || !projectBasicDetails?.projectId) {
            showNotification('Unable to render: missing project details.', 'error');
            return;
        }
        setShowExportConfirm(true);
    }, [lenses, user, projectBasicDetails, showNotification]);

    const handleConfirmExport = useCallback(async () => {
        setCameraStudioExporting(true);
        setRenderLoader({ loading: true, type: 'REALISTIC', step: 'SCREENSHOT' });
        showNotification('Preparing 4K video render...', 'info');

        try {
            const project = useSceneStore.getState().project;

            // Fetch full lighting settings from the 3D render worker (same source as image render flow)
            let lightingSettings: any = {};
            try {
                const renderData = await RenderWorkerManager.requestRenderData();
                lightingSettings = renderData?.lighting || {};
            } catch (err) {
                console.warn('[CameraStudio] Failed to fetch lighting settings, using empty defaults:', err);
            }

            const exportData = createCompleteExportData(
                lenses,
                currentCameraState!,
                lightingMode,
                JSON.stringify(project),
                lightingSettings,
            );

            setRenderLoader({ step: 'RENDER' });

            await RenderService.generate4KVideoRendering(
                projectBasicDetails!.projectId.toString(),
                user!.userId,
                exportData,
                { renderType: 'video', renderQuality: 5 },
            );

            showNotification('4K video render submitted successfully!', 'success');
        } catch (error: any) {
            const msg = error.response?.data?.message || 'Video render failed.';
            showNotification(msg, 'error');
            console.error('[CameraStudio] Export failed:', error);
        } finally {
            if (user?.userId) {
                useUserFeatureStore.getState().fetchUserSubscriptionFeatures(user.userId);
            }
            setCameraStudioExporting(false);
            setRenderLoader({ loading: false });
        }
    }, [lenses, currentCameraState, lightingMode, user, projectBasicDetails, setCameraStudioExporting, setRenderLoader, showNotification]);

    // ── Authoring mode handlers ──────────────────────────────────────────────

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
        if (e.button !== 0) {
            e.preventDefault();
            postDomEventToWorker(e);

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

    // ── Populate bridge ──────────────────────────────────────────────────────

    useEffect(() => {
        cameraStudioBridge.playback = playback;
        cameraStudioBridge.interaction = interaction;
        cameraStudioBridge.lensManagement = lensManagement;
        cameraStudioBridge.handleExport = handleExport;
        cameraStudioBridge.handleExit = handleExit;
        cameraStudioBridge.handleConfirmExport = handleConfirmExport;
        cameraStudioBridge.handleAuthoringPointerDown = handleAuthoringPointerDown;
        cameraStudioBridge.handleAuthoringWheel = handleAuthoringWheel;
        cameraStudioBridge.handleAuthoringMouseMove = handleAuthoringMouseMove;
    });

    // Clear bridge on unmount
    useEffect(() => {
        return () => { clearBridge(); };
    }, []);

    // ── Effects ──────────────────────────────────────────────────────────────

    // Enter camera studio mode in the 3D worker
    useEffect(() => {
        RenderWorkerManager.enterCameraStudio();
        return () => {
            RenderWorkerManager.exitCameraStudio();
        };
    }, []);

    // Sync day/night lighting mode to 3D worker preview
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

    // Sync selected lens properties to 3D preview
    useEffect(() => {
        if (!selectedLensId || !lenses.length) return;
        const lens = lenses.find((l: any) => l.id === selectedLensId);
        if (!lens) return;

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

    // ── Keyboard events ──────────────────────────────────────────────────────

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement;
            if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
                return;
            }
            if (e.key === 'Escape') {
                if (useUIStore.getState().cameraStudio.authoringMode) {
                    interaction.handleCancel();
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
    }, [playback, interaction, lensManagement]);

    // ── Select mode: indicator drag + path point drag via window listeners ──

    const dragRef = useRef<{
        type: 'rotation' | 'fov-left' | 'fov-right';
        lensId: string;
        cameraPos: { x: number; y: number };
        startRotRad: number;
        startFov: number;
    } | null>(null);

    const pointDragRef = useRef<{
        lensId: string;
        pointType: 'start' | 'end' | 'control' | 'body';
        lastWorld?: { x: number; y: number };
    } | null>(null);

    const setCursorOnCenter = useCallback((cursor: string | null) => {
        const el = cameraStudioBridge.centerRef.current;
        if (!el) return;
        if (cursor) {
            el.style.cursor = cursor;
        } else {
            el.style.cursor = '';
        }
    }, []);

    useEffect(() => {
        const dist = (a: {x:number;y:number}, b: {x:number;y:number}) =>
            Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

        const onPointerDown = (e: PointerEvent) => {
            if (e.button !== 0) return;

            const { cameraStudio } = useUIStore.getState();
            if (cameraStudio.authoringMode) return;

            const el = cameraStudioBridge.centerRef.current;
            if (!el) return;
            const bounds = el.getBoundingClientRect();
            if (e.clientX < bounds.left || e.clientX > bounds.right ||
                e.clientY < bounds.top || e.clientY > bounds.bottom) return;

            // Bail if click landed on a UI panel overlapping the viewport (e.g. right/left panel)
            if (!(e.target as Element)?.closest?.('.viewport')) return;

            const sid = cameraStudio.selectedLensId;
            if (!sid) {
                const world = screenToWorld(e.clientX, e.clientY);
                const { zoom } = useUIStore.getState();
                const pointHit = hitTestPathPoints(world, cameraStudio.lenses, zoom);
                if (pointHit) {
                    e.stopImmediatePropagation();
                    e.preventDefault();
                    const editorCanvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
                    if (editorCanvas && e.pointerId !== undefined) {
                        try { editorCanvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
                    }
                    useUIStore.getState().setCameraStudioSelectedLens(pointHit.lensId);
                    pointDragRef.current = {
                        lensId: pointHit.lensId,
                        pointType: pointHit.pointType,
                        lastWorld: pointHit.pointType === 'body' ? { x: world.x, y: world.y } : undefined,
                    };
                    isDraggingPointRef.current = true;
                    setCursorOnCenter('move');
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
                const pointHit = hitTestPathPoints(world, cameraStudio.lenses, zoom);
                if (pointHit) {
                    e.stopImmediatePropagation();
                    e.preventDefault();
                    const editorCanvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
                    if (editorCanvas && e.pointerId !== undefined) {
                        try { editorCanvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
                    }
                    useUIStore.getState().setCameraStudioSelectedLens(pointHit.lensId);
                    pointDragRef.current = {
                        lensId: pointHit.lensId,
                        pointType: pointHit.pointType,
                        lastWorld: pointHit.pointType === 'body' ? { x: world.x, y: world.y } : undefined,
                    };
                    isDraggingPointRef.current = true;
                    setCursorOnCenter('move');
                    return;
                }
                interaction.handleCanvasClick(world.x, world.y);
                return;
            }

            e.stopImmediatePropagation();
            e.preventDefault();
            const editorCanvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
            if (editorCanvas && e.pointerId !== undefined) {
                try { editorCanvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
            }

            dragRef.current = { type: dragType, lensId: sid, cameraPos: cp, startRotRad: rot, startFov: fov };
            isDraggingIndicatorRef.current = true;
            setCursorOnCenter('grabbing');
        };

        const lastThrottleRef = { current: 0 };

        const onPointerMove = (e: PointerEvent) => {
            const now = performance.now();
            if (now - lastThrottleRef.current < 16) return;
            lastThrottleRef.current = now;

            // Path point dragging
            if (pointDragRef.current) {
                const pd = pointDragRef.current;
                const world = screenToWorld(e.clientX, e.clientY);

                const { lenses } = useUIStore.getState().cameraStudio;
                const lens = lenses.find((l: any) => l.id === pd.lensId);
                if (!lens) return;

                let newPath: any;

                if (pd.pointType === 'body') {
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
                    const newPoint: Point2D = { x: world.x, y: world.y };
                    if (lens.type === 'STRAIGHT') {
                        newPath = { ...lens.path, [pd.pointType]: newPoint };
                    } else if (lens.type === 'CURVED') {
                        newPath = { ...lens.path, [pd.pointType]: newPoint };
                    } else if (lens.type === 'VERTICAL') {
                        newPath = { ...lens.path, start: newPoint };
                    }
                }

                if (newPath) {
                    lensManagement.updateLensPath(pd.lensId, newPath);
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

            // Indicator dragging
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
                let diff = fixedR - angleToCursor;
                diff = ((diff + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
                if (diff < 0) diff = 0;
                let newFov = diff * 180 / Math.PI;
                newFov = Math.max(15, Math.min(150, newFov));
                const halfFovRad = newFov * Math.PI / 360;
                const newRotRad = fixedR - halfFovRad;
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
                isDraggingIndicatorRef.current = false;
                setCursorOnCenter(null);
            }
            if (pointDragRef.current) {
                pointDragRef.current = null;
                isDraggingPointRef.current = false;
                setCursorOnCenter(null);
            }
        };

        const onContextMenu = (e: MouseEvent) => {
            const el = cameraStudioBridge.centerRef.current;
            if (!el) return;
            const bounds = el.getBoundingClientRect();
            if (e.clientX >= bounds.left && e.clientX <= bounds.right &&
                e.clientY >= bounds.top && e.clientY <= bounds.bottom) {
                e.preventDefault();
            }
        };

        window.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('contextmenu', onContextMenu);
        return () => {
            window.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('contextmenu', onContextMenu);
        };
    }, [screenToWorld, interaction, lensManagement, setCursorOnCenter]);

    return (
        <CommonConfirmation
            open={showExportConfirm}
            title="Confirm 4K Video Render"
            message="This will trigger a high-fidelity 4K video render of your camera path sequence. The rendering process may take several minutes depending on the duration. Do you want to generate 4K video?"
            confirmLabel="Start Rendering"
            onConfirm={() => {
                setShowExportConfirm(false);
                handleConfirmExport();
            }}
            onCancel={() => setShowExportConfirm(false)}
            severity="warning"
        />
    );
};
