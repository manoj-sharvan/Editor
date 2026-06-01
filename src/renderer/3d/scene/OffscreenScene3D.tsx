/**
 * OffscreenScene3D.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * React entry point for the 3D OffscreenCanvas worker renderer.
 *
 * Architecture (mirrors Editor2D.tsx exactly):
 *   <canvas> ref ──transferControlToOffscreen──► render.worker.ts
 *   SceneBridge  ──Zustand delta diffs──────────► render.worker.ts
 *   Pointer/wheel/keyboard events ──────────────► render.worker.ts (INPUT_EVENT)
 *   CAMERA_SYNC ◄──────────────────────────────── render.worker.ts
 *
 * No R3F. No Three.js on main thread. All rendering in the worker.
 *
 * Modes (all handled in worker):
 *   EDIT     — orbit: left-drag=rotate, right/shift+left=pan, scroll=zoom
 *   WALK     — WASD move + mouse-drag look
 *   PANORAMA — mouse-drag look only (no movement)
 *   RENDER   — orbit (same as EDIT)
 */

import React, { useRef, useEffect } from 'react';

import { RenderWorkerManager } from '../core/RenderWorkerManager';
import { SceneBridge } from './SceneBridge';
import { GizmoHUD } from '../components/gizmoControls/GizmoHUD';
import { useSceneStore } from '../../../store/sceneStore';
import { ViewportGizmoHUD } from '../components/gizmoControls/ViewportGizmoHUD';
import { setGizmoHUDState } from '../components/gizmoControls/gizmoState';
import { WallFaceTooltip } from './WallFaceTooltip';
import { useUIStore } from '../../../store/uiStore';
import { InnerSectionLoader } from '../../../ui/components/InnerSectionLoader';
import { SelectionContextMenu } from '../../../features/ui/EntityToolbar';

export const OffscreenScene3D: React.FC = () => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const bridgeRef = useRef<SceneBridge | null>(null);
    // Initialize from the manager's live state to prevent flash on StrictMode double-mount
    const [workerReady, setWorkerReady] = React.useState(() => RenderWorkerManager.isReady());
    const workerReadyRef = useRef(RenderWorkerManager.isReady());
    // Debounced overlay visibility — only show after 400ms of continuous loading to avoid flicker
    const [_showOverlay, setShowOverlay] = React.useState(false);
    const overlayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const syncingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const viewMode = useUIStore(s => s.viewMode);
    const interactionMode = useUIStore(s => s.interactionMode3D);
    const tool = useUIStore(s => s.tool);
    const [isShiftPressed, setIsShiftPressed] = React.useState(false);
    const selectedType = useUIStore(s => s.selectedType);
    const selectedId = useUIStore(s => s.selectedId);
    const is3DSyncing = useUIStore(s => s.is3DSyncing);
    const editorDialogType = useUIStore(s => s.editorDialog.type);
    const isMaterialEditorOpen = editorDialogType === 'material_editor' || editorDialogType === 'structure_editor';
    const isCameraStudioOpen = useUIStore(s => s.isCameraStudioOpen);
    // ── Debounce overlay: only show after 400ms of continuous loading ─────────
    React.useEffect(() => {
        const shouldShow = (is3DSyncing || !workerReady) && !isMaterialEditorOpen;
        if (shouldShow) {
            overlayTimerRef.current = setTimeout(() => setShowOverlay(true), 400);
        } else {
            if (overlayTimerRef.current) {
                clearTimeout(overlayTimerRef.current);
                overlayTimerRef.current = null;
            }
            setShowOverlay(false);
        }
        return () => {
            if (overlayTimerRef.current) {
                clearTimeout(overlayTimerRef.current);
                overlayTimerRef.current = null;
            }
        };
    }, [is3DSyncing, workerReady, isMaterialEditorOpen]);

    // ── Safety timeout: force-clear is3DSyncing after 10s to prevent permanent stuck state ─
    React.useEffect(() => {
        if (is3DSyncing) {
            syncingTimeoutRef.current = setTimeout(() => {
                useUIStore.getState().set3DSyncing(false);
            }, 10_000);
        } else {
            if (syncingTimeoutRef.current) {
                clearTimeout(syncingTimeoutRef.current);
                syncingTimeoutRef.current = null;
            }
        }
        return () => {
            if (syncingTimeoutRef.current) {
                clearTimeout(syncingTimeoutRef.current);
                syncingTimeoutRef.current = null;
            }
        };
    }, [is3DSyncing]);
    // Track whether any placement preview is active so keyboard shortcuts can decide
    const placementActive = useUIStore(s =>
        s.previewItem != null || s.previewHole != null || s.previewStructure != null || s.previewCustomLight != null,
    );

    // Persisted gizmo mode (translate / rotate) across re-renders
    const gizmoModeRef = useRef<'translate' | 'rotate'>('translate');
    // Persisted axis constraints for move and rotate modes
    const gizmoMoveAxisRef = useRef<'X' | 'Z' | 'XZ' | 'Y' | 'FREE'>('XZ');
    const gizmoRotAxisRef = useRef<'X' | 'Y' | 'Z' | 'FREE'>('Y');

    /** Builds the axis string the worker expects in gizmoAxis */
    const getGizmoAxisForWorker = () =>
        gizmoModeRef.current === 'translate'
            ? gizmoMoveAxisRef.current
            : `ROT_${gizmoRotAxisRef.current}` as any;

    // ── Mount: transfer canvas, start bridge ─────────────────────────────────
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const dpr = Math.min(window.devicePixelRatio ?? 1, 2);
        // Use actual canvas size; fall back to the default preview panel dimensions
        const cssW = canvas.offsetWidth || canvas.clientWidth || 290;
        const cssH = canvas.offsetHeight || canvas.clientHeight || 216; // 260 panel - 44 header
        const w = Math.round(cssW * dpr);
        const h = Math.round(cssH * dpr);

        const isLow = useUIStore.getState().performanceMode === 'LOW';
        RenderWorkerManager.init(canvas, dpr, !isLow, { width: w, height: h });

        // ── READY handler ──────────────────────────────────────────────────
        const unsubReady = RenderWorkerManager.onMessage('READY', () => {
            workerReadyRef.current = true;
            setWorkerReady(true);
            const currentViewMode = useUIStore.getState().viewMode;
            // Delay one frame so the DOM layout has settled and canvas has real dimensions
            requestAnimationFrame(() => {
                const d = Math.min(window.devicePixelRatio ?? 1, 2);
                const w2 = Math.round((canvas.offsetWidth || 290) * d);
                const h2 = Math.round((canvas.offsetHeight || 216) * d);
                if (w2 > 0 && h2 > 0) RenderWorkerManager.resize(w2, h2, d);

                if (currentViewMode === '3d') {
                    RenderWorkerManager.send('RENDER_CONTROL', { action: 'start' });
                } else {
                    // Start in preview mode — throttled, edit lighting
                    RenderWorkerManager.send('RENDER_CONTROL', { action: 'preview' });
                    RenderWorkerManager.send('LIGHTING_UPDATE', { mode: 'EDIT' });
                }
            });
        });

        // ── StrictMode reuse ───────────────────────────────────────────────
        if (RenderWorkerManager.isReady()) {
            workerReadyRef.current = true;
            setWorkerReady(true);
            const currentViewMode = useUIStore.getState().viewMode;
            // Delay one frame so DOM has settled before reading canvas dimensions
            requestAnimationFrame(() => {
                const d = Math.min(window.devicePixelRatio ?? 1, 2);
                const w2 = Math.round((canvas.offsetWidth || 290) * d);
                const h2 = Math.round((canvas.offsetHeight || 216) * d);
                if (w2 > 0 && h2 > 0) RenderWorkerManager.resize(w2, h2, d);

                if (currentViewMode === '3d') {
                    RenderWorkerManager.send('RENDER_CONTROL', { action: 'start' });
                } else {
                    RenderWorkerManager.send('RENDER_CONTROL', { action: 'preview' });
                    RenderWorkerManager.send('LIGHTING_UPDATE', { mode: 'EDIT' });
                }
            });
        }

        // ── Bridge (Zustand → worker delta diffs) ─────────────────────────
        const bridge = new SceneBridge();
        bridge.start();
        bridgeRef.current = bridge;

        // ── ResizeObserver ─────────────────────────────────────────────────
        const resizeObserver = new ResizeObserver(entries => {
            for (const entry of entries) {
                const { width, height } = entry.contentRect;
                if (width > 0 && height > 0) {
                    const d = Math.min(window.devicePixelRatio ?? 1, 2);
                    RenderWorkerManager.resize(Math.round(width * d), Math.round(height * d), d);
                }
                // If height is 0 but width is valid (collapsed panel), skip resize \u2014
                // the worker keeps its last valid size until the panel re-expands.
            }
        });
        // Observe the canvas PARENT so we get the container dimensions, not CSS canvas size
        resizeObserver.observe(canvas.parentElement ?? canvas);

        return () => {
            resizeObserver.disconnect();
            unsubReady();
            bridge.dispose();
            bridgeRef.current = null;
            workerReadyRef.current = false;
            // Always clear syncing state on unmount so stale true never bleeds into next mount
            useUIStore.getState().set3DSyncing(false);
            RenderWorkerManager.dispose();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── Pause/resume on viewMode change ──────────────────────────────────────
    useEffect(() => {
        if (!workerReady) return;

        if (viewMode === '3d' || isMaterialEditorOpen) {
            // Full-speed mode: resize canvas to actual display size, full 60fps loop
            const canvas = canvasRef.current;
            if (canvas) {
                const d = Math.min(window.devicePixelRatio ?? 1, 2);
                RenderWorkerManager.resize(
                    Math.round((canvas.offsetWidth || 800) * d),
                    Math.round((canvas.offsetHeight || 600) * d),
                    d,
                );
            }
            // When entering material editor, the worker manages its own render loop:
            // it pauses at the start of ENTER_MATERIAL_EDITOR and resumes only after
            // the isolated scene is set up (clone visible, other objects hidden).
            // Sending 'start' here would undo that pause and flash the full scene.
            if (!isMaterialEditorOpen) {
                RenderWorkerManager.send('RENDER_CONTROL', { action: 'start' });
            }
            RenderWorkerManager.send('CAMERA_UPDATE', { mode: 'EDIT' } as any);
            RenderWorkerManager.send('LIGHTING_UPDATE', { mode: 'EDIT' });
        } else {
            // Preview mode: keep loop alive at ~10fps, force edit lighting (no shadows)
            RenderWorkerManager.send('RENDER_CONTROL', { action: 'preview' });
            // FORCE camera to EDIT mode so user can rotate/zoom the preview
            RenderWorkerManager.send('CAMERA_UPDATE', { mode: 'EDIT' } as any);
            RenderWorkerManager.send('LIGHTING_UPDATE', { mode: 'EDIT' });
        }
    }, [viewMode, interactionMode, isMaterialEditorOpen, workerReady]);

    // ── Mode switching → send to worker ──────────────────────────────────────
    useEffect(() => {
        RenderWorkerManager.send('CAMERA_UPDATE', { mode: interactionMode } as any);
    }, [interactionMode]);

    // ── Pointer / wheel / multi-touch event proxy ─────────────────────────────
    //
    // Pointer Events API unifies mouse, touch, and stylus — so pointerdown/move/up
    // already work on mobile for single-finger orbit.
    //
    // Extra multi-touch gestures handled here on the main thread and translated
    // to the worker's existing INPUT_EVENT protocol:
    //
    //   1 finger  → orbit (POINTER_MOVE, buttons=1)
    //   2 fingers apart/together → pinch-to-zoom (WHEEL with synthetic deltaY)
    //   2 fingers pan → pan (POINTER_MOVE, buttons=2 triggers pan in worker)
    //   Tap (< 5px drag, < 300ms) → CLICK
    //
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        // Track active pointers by ID — key to multi-touch
        const activePointers = new Map<number, { x: number; y: number }>();

        // Last pinch distance and centroid for gesture deltas
        let lastPinchDist = 0;
        let lastCentroidX = 0;
        let lastCentroidY = 0;

        // Click detection
        let downX = 0, downY = 0, downTime = 0;

        // rAF gate on single-pointer move
        let pendingMove = false;

        const getRect = () => canvas.getBoundingClientRect();

        const send = (payload: Record<string, unknown>) => {
            const rect = getRect();
            RenderWorkerManager.send('INPUT_EVENT', {
                canvasWidth: canvas.offsetWidth,
                canvasHeight: canvas.offsetHeight,
                canvasLeft: rect.left,
                canvasTop: rect.top,
                ...payload,
            } as any);
        };

        const onPointerDown = (e: PointerEvent) => {
            e.preventDefault();
            try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }

            const rect = getRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            activePointers.set(e.pointerId, { x, y });

            downX = x;
            downY = y;
            downTime = performance.now();

            if (activePointers.size === 1) {
                send({
                    eventType: 'POINTER_DOWN', x, y,
                    button: e.button, buttons: e.buttons,
                    shiftKey: e.shiftKey, ctrlKey: e.ctrlKey,
                    gizmoMode: gizmoModeRef.current,
                    gizmoAxis: getGizmoAxisForWorker()
                });

            } else if (activePointers.size === 2) {
                send({ eventType: 'POINTER_UP', x, y, button: 0, buttons: 0 });
                const pts = [...activePointers.values()];
                lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
                lastCentroidX = (pts[0].x + pts[1].x) / 2;
                lastCentroidY = (pts[0].y + pts[1].y) / 2;
            }
        };

        const onPointerMove = (e: PointerEvent) => {
            e.preventDefault();
            const rect = getRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            activePointers.set(e.pointerId, { x, y });

            if (activePointers.size === 1) {
                // ✅ Throttle to one message per animation frame — prevents flooding the
                // worker with hundreds of pointer-move messages per second (especially
                // on 120Hz displays) which caused orbit/pan lag under heavy asset load.
                if (pendingMove) return;
                pendingMove = true;
                const snapX = x, snapY = y, snapButtons = e.buttons;
                const snapShift = e.shiftKey, snapCtrl = e.ctrlKey;
                const snapGizmoMode = gizmoModeRef.current;
                const snapGizmoAxis = getGizmoAxisForWorker();
                requestAnimationFrame(() => {
                    pendingMove = false;
                    send({
                        eventType: 'POINTER_MOVE', x: snapX, y: snapY,
                        button: -1, buttons: snapButtons,
                        shiftKey: snapShift, ctrlKey: snapCtrl,
                        gizmoMode: snapGizmoMode,
                        gizmoAxis: snapGizmoAxis
                    });
                });

            } else if (activePointers.size >= 2) {
                const pts = [...activePointers.values()];
                const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
                const cx = (pts[0].x + pts[1].x) / 2;
                const cy = (pts[0].y + pts[1].y) / 2;
                const distDelta = newDist - lastPinchDist;
                if (Math.abs(distDelta) > 0.5) {
                    send({ eventType: 'WHEEL', x: cx, y: cy, deltaY: -distDelta * 3, button: 0, buttons: 0 });
                }
                const panDx = cx - lastCentroidX;
                const panDy = cy - lastCentroidY;
                if (Math.abs(panDx) > 0.5 || Math.abs(panDy) > 0.5) {
                    send({ eventType: 'POINTER_DOWN', x: lastCentroidX, y: lastCentroidY, button: 2, buttons: 2, shiftKey: false, ctrlKey: false });
                    send({ eventType: 'POINTER_MOVE', x: cx, y: cy, button: -1, buttons: 2, shiftKey: false, ctrlKey: false });
                }
                lastPinchDist = newDist;
                lastCentroidX = cx;
                lastCentroidY = cy;
            }
        };

        const onPointerUp = (e: PointerEvent) => {
            e.preventDefault();
            const rect = getRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            activePointers.delete(e.pointerId);

            send({ eventType: 'POINTER_UP', x, y, button: e.button, buttons: 0 });

            if (activePointers.size === 0) {
                const dt = performance.now() - downTime;
                if (dt < 300 && Math.hypot(x - downX, y - downY) < 8) {
                    send({
                        eventType: 'CLICK', x, y, button: e.button, buttons: 0,
                        shiftKey: e.shiftKey, ctrlKey: e.ctrlKey
                    });
                }
            }
            if (activePointers.size === 1) {
                const [only] = activePointers.values();
                lastCentroidX = only.x;
                lastCentroidY = only.y;
            }
        };

        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            const rect = getRect();
            send({
                eventType: 'WHEEL',
                x: e.clientX - rect.left,
                y: e.clientY - rect.top,
                deltaY: e.deltaY,
                deltaMode: e.deltaMode, // ✅ 0=pixel, 1=line, 2=page — needed for smooth zoom normalisation
                button: 0, buttons: 0
            });
        };

        const onContextMenu = (e: MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            // Also forward to worker so right-click cancels placement ghost
            send({ eventType: 'CONTEXT_MENU', x: e.clientX - getRect().left, y: e.clientY - getRect().top, button: 2, buttons: 0 });
        };

        canvas.addEventListener('pointerdown', onPointerDown as EventListener, { passive: false });
        canvas.addEventListener('pointermove', onPointerMove as EventListener, { passive: false });
        canvas.addEventListener('pointerup', onPointerUp as EventListener, { passive: false });
        canvas.addEventListener('pointercancel', onPointerUp as EventListener, { passive: false });
        canvas.addEventListener('wheel', onWheel as EventListener, { passive: false });
        canvas.addEventListener('contextmenu', onContextMenu, { passive: false });

        return () => {
            canvas.removeEventListener('pointerdown', onPointerDown as EventListener);
            canvas.removeEventListener('pointermove', onPointerMove as EventListener);
            canvas.removeEventListener('pointerup', onPointerUp as EventListener);
            canvas.removeEventListener('pointercancel', onPointerUp as EventListener);
            canvas.removeEventListener('wheel', onWheel as EventListener);
            canvas.removeEventListener('contextmenu', onContextMenu);
        };
    }, []);

    // ── ITEM_TRANSFORM → GizmoHUD live position + expose mode callback ────────
    useEffect(() => {
        const unsub = RenderWorkerManager.onMessage('ITEM_TRANSFORM', (payload) => {
            setGizmoHUDState({
                visible: true,
                dragInfo: {
                    delta: payload.delta
                        ? { x: payload.delta[0], y: payload.delta[1], z: payload.delta[2] }
                        : { x: 0, y: 0, z: 0 },
                    position: { x: payload.position[0], y: payload.position[1], z: payload.position[2] },
                    rotationDeg: (payload.rotationY * 180) / Math.PI,
                    rotationXDeg: payload.rotation ? (payload.rotation[0] * 180) / Math.PI : undefined,
                    rotationZDeg: payload.rotation ? (payload.rotation[2] * 180) / Math.PI : undefined,
                    snapped: payload.wallSnapped,
                    floorSnap: false,
                    mode: gizmoModeRef.current,
                    moveAxis: gizmoMoveAxisRef.current,
                    rotAxis: gizmoRotAxisRef.current,
                },
                dragging: payload.isDragging,
            });
        });
        const unsubStructure = RenderWorkerManager.onMessage('STRUCTURE_TRANSFORM', (payload) => {
            setGizmoHUDState({
                visible: true,
                dragInfo: {
                    delta: { x: 0, y: 0, z: 0 },
                    position: { x: payload.x / 1000, y: payload.altitude / 1000, z: payload.y / 1000 },
                    rotationDeg: payload.rotation,
                    snapped: false,
                    floorSnap: false,
                    mode: gizmoModeRef.current,
                    moveAxis: gizmoMoveAxisRef.current,
                    rotAxis: gizmoRotAxisRef.current,
                },
                dragging: payload.isDragging,
            });
        });
        const unsubGroup = RenderWorkerManager.onMessage('GROUP_TRANSFORM', (payload) => {
            setGizmoHUDState({
                visible: true,
                dragInfo: {
                    delta: { x: 0, y: 0, z: 0 },
                    position: { x: payload.x / 1000, y: payload.altitude / 1000, z: payload.y / 1000 },
                    rotationDeg: (-payload.rotation * 180) / Math.PI,
                    snapped: false,
                    floorSnap: false,
                    mode: gizmoModeRef.current,
                    moveAxis: gizmoMoveAxisRef.current,
                    rotAxis: gizmoRotAxisRef.current,
                },
                dragging: payload.isDragging,
            });
        });
        // Expose mode-change callback for GizmoHUD mode toggle buttons
        (window as any).__gizmoModeCallback = (m: 'translate' | 'rotate') => {
            gizmoModeRef.current = m;
            setGizmoHUDState({ mode: m });
        };
        // Expose axis-change callback for GizmoHUD axis buttons
        (window as any).__gizmoAxisCallback = (moveAxis?: string, rotAxis?: string) => {
            if (moveAxis) {
                gizmoMoveAxisRef.current = moveAxis as typeof gizmoMoveAxisRef.current;
                setGizmoHUDState({ moveAxis: moveAxis as any });
            }
            if (rotAxis) {
                gizmoRotAxisRef.current = rotAxis as typeof gizmoRotAxisRef.current;
                setGizmoHUDState({ rotAxis: rotAxis as any });
            }
        };
        return () => { unsub(); unsubStructure(); unsubGroup(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── Show/hide GizmoHUD when item is selected ──────────────────────────────
    const isEntityLocked = useSceneStore(s => {
        if (selectedType === 'item' && selectedId) return s.activeLayer.items[selectedId]?.isLock;
        if (selectedType === 'structure' && selectedId) return s.activeLayer.structures?.[selectedId]?.isLock;
        if (selectedType === 'group' && selectedId) return s.activeLayer.groups?.[selectedId]?.isLock;
        return false;
    });
    useEffect(() => {
        if ((selectedType === 'item' || selectedType === 'structure' || selectedType === 'group') && selectedId && !isEntityLocked) {
            setGizmoHUDState({ visible: true, mode: gizmoModeRef.current });
        } else {
            setGizmoHUDState({ visible: false, dragInfo: null });
        }
    }, [selectedType, selectedId, isEntityLocked]);



    // ── Keyboard proxy for Walk mode (WASD) + Placement shortcuts ─────────────
    //
    //  Escape : cancel active placement (clears uiStore preview → SceneBridge
    //           detects null → sends PLACEMENT_MODE null → worker removes ghost)
    //           Falls back to clearing selection if not in placement mode.
    //  R      : rotate ghost 15° CW (forwarded to worker via INPUT_EVENT KEY_DOWN
    //           which PlacementManager intercepts).
    //  WASD   : walk-mode movement keys (forwarded as-is).
    // ────────────────────────────────────────────────────────────────────────────
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Shift') setIsShiftPressed(true);

            // Don't steal events from inputs / overlays
            const t = e.target as HTMLElement;
            const walkKeys = ['w', 'a', 's', 'd', 'W', 'A', 'S', 'D', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
            if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) {
                // Feature: Auto-blur numeric/range inputs (like FOV sliders) when pressing WASD/arrow keys to allow instant walk-mode movement
                const type = (t as HTMLInputElement).type;
                if ((type === 'range' || type === 'number') && walkKeys.includes(e.key)) {
                    t.blur(); // Drop focus to restore canvas control
                    // Event falls through and gets sent to the worker below!
                } else {
                    return; // Normal text typing, ignore global listener
                }
            }

            // Prevent arrow keys from scrolling the page during walkthrough
            if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                e.preventDefault();
            }

            // ── Escape: cancel placement (or clear selection if not placing) ──
            if (e.key === 'Escape') {
                const ui = useUIStore.getState();
                if (ui.previewItem != null || ui.previewHole != null || ui.previewStructure != null || ui.previewCustomLight != null) {
                    // Clear all previews → SceneBridge sends PLACEMENT_MODE null
                    ui.setTool('select');
                    // Also tell worker directly so ghost disappears immediately
                    RenderWorkerManager.send('PLACEMENT_CANCEL', {} as any);
                    return; // Don't forward Escape to worker selection logic
                }
            }

            RenderWorkerManager.send('INPUT_EVENT', { eventType: 'KEY_DOWN', key: e.key } as any);
        };
        const handleKeyUp = (e: KeyboardEvent) => {
            if (e.key === 'Shift') setIsShiftPressed(false);
            RenderWorkerManager.send('INPUT_EVENT', { eventType: 'KEY_UP', key: e.key } as any);
        };
        const handleBlur = () => {
            setIsShiftPressed(false);
        };
        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        window.addEventListener('blur', handleBlur);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            window.removeEventListener('blur', handleBlur);
        };
    }, []);

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
            {/* Dedicated 3D-Sync Overlay (Shaders/Compilation/Initial Boot) */}
            {!isMaterialEditorOpen && !isCameraStudioOpen && (is3DSyncing || !workerReady) && (
                <div style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%',
                    zIndex: 200,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'rgba(15, 23, 42, 0.65)',
                    backdropFilter: 'blur(8px)',
                }}>
                    <InnerSectionLoader />
                    <div style={{
                        color: '#fff',
                        marginTop: '-20px',
                        fontFamily: 'Inter, sans-serif',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        letterSpacing: '0.02em',
                        opacity: 0.9
                    }}>
                        {!workerReady ? 'Loading 3D Engine...' : 'Synchronizing Scene...'}
                    </div>
                </div>
            )}

            {/* DOM overlay — position/rotation gizmo */}
            {viewMode === '3d' && interactionMode === 'EDIT' && !isMaterialEditorOpen && !isCameraStudioOpen && <GizmoHUD />}
            <ViewportGizmoHUD />
            {/* Placement mode overlay: crosshair + "Press R to rotate / Esc to cancel" hint */}
            {placementActive && viewMode === '3d' && !isMaterialEditorOpen && !isCameraStudioOpen && (
                <div style={{
                    position: 'absolute',
                    bottom: 12,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    zIndex: 150,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    background: 'rgba(15, 23, 42, 0.82)',
                    backdropFilter: 'blur(8px)',
                    border: '1px solid rgba(79, 195, 247, 0.45)',
                    borderRadius: 8,
                    padding: '6px 14px',
                    pointerEvents: 'none',
                }}>
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                        <circle cx="7" cy="7" r="6" stroke="#4fc3f7" strokeWidth="1.5" />
                        <line x1="7" y1="0" x2="7" y2="14" stroke="#4fc3f7" strokeWidth="1" />
                        <line x1="0" y1="7" x2="14" y2="7" stroke="#4fc3f7" strokeWidth="1" />
                        <circle cx="7" cy="7" r="1.5" fill="#4fc3f7" />
                    </svg>
                    <span style={{
                        fontFamily: 'Inter, system-ui, sans-serif',
                        fontSize: '0.75rem',
                        fontWeight: 500,
                        color: '#e0f7fa',
                        letterSpacing: '0.02em',
                    }}>
                        Click to place&nbsp;&nbsp;·&nbsp;&nbsp;
                        <kbd style={{ fontSize: '0.7rem', background: 'rgba(255,255,255,0.12)', borderRadius: 3, padding: '1px 5px' }}>R</kbd>
                        &nbsp;rotate&nbsp;&nbsp;·&nbsp;&nbsp;
                        <kbd style={{ fontSize: '0.7rem', background: 'rgba(255,255,255,0.12)', borderRadius: 3, padding: '1px 5px' }}>Esc</kbd>
                        &nbsp;cancel
                    </span>
                </div>
            )}

            {/* The only GPU canvas — owned by the render worker */}
            <canvas
                ref={canvasRef}
                data-scene3d="true"
                style={{
                    display: 'block',
                    width: '100%',
                    height: '100%',
                    outline: 'none',
                    touchAction: 'none',
                    userSelect: 'none',
                    cursor: placementActive
                        ? 'crosshair'
                        : (tool === 'select' && isShiftPressed && interactionMode === 'EDIT')
                            ? `url("data:image/svg+xml,%3Csvg width='32' height='32' viewBox='0 0 32 32' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M5 2v17.5l4-4 3.5 7 2-1-3.5-7 5.5.01L5 2z' fill='black' stroke='white' stroke-width='1.5' stroke-linejoin='round'/%3E%3Crect x='17' y='9' width='8' height='2' fill='black'/%3E%3Crect x='20' y='6' width='2' height='8' fill='black'/%3E%3Crect x='18' y='9.6' width='6' height='0.8' fill='white'/%3E%3Crect x='20.6' y='7' width='0.8' height='6' fill='white'/%3E%3Crect x='17' y='16' width='8' height='2' fill='black'/%3E%3Crect x='18' y='16.6' width='6' height='0.8' fill='white'/%3E%3C/svg%3E") 5 2, default`
                            : 'default',
                }}
                tabIndex={0}
            />

            {/* DOM overlays — wall face tooltip & selection context menu */}
            {viewMode === '3d' && interactionMode === 'EDIT' && !isMaterialEditorOpen && !isCameraStudioOpen && <WallFaceTooltip />}
            {viewMode === '3d' && interactionMode === 'EDIT' && !isMaterialEditorOpen && !isCameraStudioOpen && <SelectionContextMenu />}
        </div>
    );
};
