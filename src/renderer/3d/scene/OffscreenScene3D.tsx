/**
 * OffscreenScene3D.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * The new React entry point for 3D rendering using OffscreenCanvas.
 *
 * REPLACES: the entire R3F <Canvas> with a plain <canvas> element.
 * The WebGL context, Three.js scene, lighting and render loop ALL live
 * in the render worker — React only mounts the canvas and overlays.
 *
 * Architecture:
 *   <canvas> ref ──transferControlToOffscreen──► render.worker.ts
 *   SceneBridge connects Zustand stores → worker via postMessage diffs
 *   DOM overlays (GizmoHUD, WallFaceTooltip, etc.) stay in React
 */

import React, { useRef, useEffect } from 'react';

import { RenderWorkerManager } from '../core/RenderWorkerManager';
import { SceneBridge }          from './SceneBridge';
import { GizmoHUD }             from '../components/gizmoControls/GizmoHUD';
import { WallFaceTooltip }      from './WallFaceTooltip';
import { SelectionContextMenu } from '../../../features/ui/context-menu/SelectionContextMenu';
import { useUIStore }           from '../../../store/uiStore';

export const OffscreenScene3D: React.FC = () => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const bridgeRef = useRef<SceneBridge | null>(null);
    // Tracks whether the worker has sent READY — blocks premature RENDER_CONTROL messages.
    const workerReadyRef = useRef(false);

    const viewMode        = useUIStore(s => s.viewMode);
    const interactionMode = useUIStore(s => s.interactionMode3D);

    // ── Mount: transfer canvas to worker, start bridge ────────────────────────
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const dpr = Math.min(window.devicePixelRatio ?? 1, 2);
        // Use offsetWidth/offsetHeight as fallback — clientWidth can be 0 if
        // the container is hidden (opacity:0) but still has layout.
        const cssW = canvas.offsetWidth  || canvas.clientWidth  || 800;
        const cssH = canvas.offsetHeight || canvas.clientHeight || 600;
        const w = Math.round(cssW * dpr);
        const h = Math.round(cssH * dpr);

        const isLow = useUIStore.getState().performanceMode === 'LOW';

        console.log('[OffscreenScene3D] Initialising worker. Canvas size:', w, 'x', h);

        // Transfer canvas ownership to the worker.
        RenderWorkerManager.init(canvas, dpr, /* antialias */ !isLow, { width: w, height: h });

        // Listen for READY so we know when it is safe to control the loop.
        // ── Subscribe to READY (fires on genuine fresh INIT) ──────────────────
        const unsubReady = RenderWorkerManager.onMessage('READY', () => {
            workerReadyRef.current = true;
            const currentMode = useUIStore.getState().viewMode;
            if (currentMode === '3d') {
                const d = Math.min(window.devicePixelRatio ?? 1, 2);
                const w2 = Math.round((canvas.offsetWidth  || 800) * d);
                const h2 = Math.round((canvas.offsetHeight || 600) * d);
                RenderWorkerManager.resize(w2, h2, d);
                RenderWorkerManager.send('RENDER_CONTROL', { action: 'start' });
            }
        });

        // Start Zustand → Worker bridge (waits for READY internally, 1s fallback)
        const bridge = new SceneBridge(canvas);
        bridge.start();
        bridgeRef.current = bridge;

        // ── StrictMode reuse: worker was already alive (deferred dispose cancelled) ──
        // READY won't fire again on a reused worker. Set the flag immediately and
        // ensure the render loop is running + canvas is correctly sized.
        if (RenderWorkerManager.isReady()) {
            workerReadyRef.current = true;
            const currentMode = useUIStore.getState().viewMode;
            if (currentMode === '3d') {
                const d = Math.min(window.devicePixelRatio ?? 1, 2);
                const w2 = Math.round((canvas.offsetWidth  || 800) * d);
                const h2 = Math.round((canvas.offsetHeight || 600) * d);
                RenderWorkerManager.resize(w2, h2, d);
                RenderWorkerManager.send('RENDER_CONTROL', { action: 'start' });
            }
        }

        // ResizeObserver — notify worker when canvas container resizes
        const resizeObserver = new ResizeObserver((entries) => {
            for (const entry of entries) {
                const { width, height } = entry.contentRect;
                if (width > 0 && height > 0) {
                    const d = Math.min(window.devicePixelRatio ?? 1, 2);
                    RenderWorkerManager.resize(Math.round(width * d), Math.round(height * d), d);
                }
            }
        });
        resizeObserver.observe(canvas.parentElement ?? canvas);

        return () => {
            resizeObserver.disconnect();
            unsubReady();
            bridge.dispose();
            bridgeRef.current = null;
            workerReadyRef.current = false;
            RenderWorkerManager.dispose(); // deferred — 200ms grace for StrictMode remount
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── Pause/resume based on viewMode (only after worker is ready) ────────────
    useEffect(() => {
        // On the initial mount this fires with viewMode='2d' BEFORE the worker
        // has processed INIT. Sending 'stop' here would enqueue it ahead of
        // the worker's own loop start — killing rendering before it begins.
        // Guard: only act if the worker is already ready.
        if (!workerReadyRef.current) return;

        if (viewMode === '3d') {
            // Resize to the newly-expanded container before resuming.
            const canvas = canvasRef.current;
            if (canvas) {
                const d = Math.min(window.devicePixelRatio ?? 1, 2);
                const w = Math.round((canvas.offsetWidth  || 800) * d);
                const h = Math.round((canvas.offsetHeight || 600) * d);
                RenderWorkerManager.resize(w, h, d);
            }
            RenderWorkerManager.send('RENDER_CONTROL', { action: 'start' });
        } else {
            RenderWorkerManager.send('RENDER_CONTROL', { action: 'stop' });
        }
    }, [viewMode]);

    return (
        <div
            style={{
                position: 'relative',
                width: '100%',
                height: '100%',
                overflow: 'hidden',
            }}
        >
            {/* GizmoHUD: DOM overlay, keeps existing implementation */}
            <GizmoHUD />

            {/* The only GPU canvas — owned by the render worker */}
            <canvas
                ref={canvasRef}
                style={{
                    display: 'block',
                    width: '100%',
                    height: '100%',
                    outline: 'none',
                    touchAction: 'none',
                }}
                tabIndex={0}
            />

            {/* Existing DOM overlay tooltips/menus — still work outside the canvas */}
            {viewMode === '3d' && interactionMode === 'EDIT' && <WallFaceTooltip />}
            {viewMode === '3d' && interactionMode === 'EDIT' && <SelectionContextMenu />}
        </div>
    );
};
