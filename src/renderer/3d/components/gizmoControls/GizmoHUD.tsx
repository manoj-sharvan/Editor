/**
 * GizmoHUD.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Renders the GizmoOverlay in the REGULAR React/DOM tree (outside <Canvas>).
 *
 * Offscreen worker edition: the worker sends ITEM_TRANSFORM with a live
 * 3D world position; we project it ourselves each animation frame using the
 * last known camera matrix from CAMERA_SYNC.
 *
 * When no camera matrix is available (or the item is behind the camera) the
 * overlay centres at the top of the viewport.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { type GizmoMode, type GizmoDragInfo } from './GizmoOverlay';
import { useGizmoHUDState, setGizmoHUDState } from './gizmoState';
import * as THREE from 'three';
import { RenderWorkerManager } from '../../core/RenderWorkerManager';

// Pre-alloc — avoid GC in RAF
const _v = new THREE.Vector3();
const _nd = new THREE.Vector3();
const _cam = new THREE.PerspectiveCamera();
const _proj = new THREE.Matrix4();
const _view = new THREE.Matrix4();

export const GizmoHUD: React.FC = () => {
    const { dragInfo, mode, visible } = useGizmoHUDState();
    const [screenPos, setScreenPos] = useState<{ x: number; y: number } | null>(null);
    const rafRef = useRef<number>(0);
    const lastPosRef = useRef<[number, number, number] | null>(null);


    // Subscribe to ITEM_TRANSFORM to get world position
    useEffect(() => {
        const unsub = RenderWorkerManager.onMessage('ITEM_TRANSFORM', (payload) => {
            lastPosRef.current = [payload.position[0], payload.position[1], payload.position[2]];
        });
        return () => unsub();
    }, []);

    // Subscribe to CAMERA_SYNC to rebuild projection matrix
    useEffect(() => {
        const unsub = RenderWorkerManager.onMessage('CAMERA_SYNC', (camPayload) => {
            const pos = new THREE.Vector3(...camPayload.position);
            const target = new THREE.Vector3(...camPayload.target);
            _cam.fov = camPayload.fov ?? 50;
            const cvs = document.querySelector<HTMLCanvasElement>('canvas[data-scene3d]') || document.querySelector<HTMLCanvasElement>('canvas');
            const w = cvs ? cvs.offsetWidth : window.innerWidth;
            const h = cvs ? cvs.offsetHeight : window.innerHeight;
            _cam.aspect = w / (h || 1);
            _cam.near = 0.1;
            _cam.far = 1000;
            _cam.updateProjectionMatrix();
            _cam.position.copy(pos);
            _cam.lookAt(target);
            _proj.copy(_cam.projectionMatrix);
            _view.copy(_cam.matrixWorldInverse);
        });
        return () => unsub();
    }, []);

    // Project world pos to screen in RAF
    useEffect(() => {
        const loop = () => {
            const pos = lastPosRef.current;
            // Query dynamically to ensure we always find it, even if mounted out of order
            const cvs = document.querySelector<HTMLCanvasElement>('canvas[data-scene3d]') || document.querySelector<HTMLCanvasElement>('canvas');

            if (pos) {
                const w = cvs ? cvs.offsetWidth : window.innerWidth;
                const h = cvs ? cvs.offsetHeight : window.innerHeight;
                const l = cvs ? cvs.getBoundingClientRect().left : 0;
                const t = cvs ? cvs.getBoundingClientRect().top : 0;

                if (w > 0 && h > 0) {
                    _v.set(pos[0], pos[1], pos[2]);
                    _nd.copy(_v).applyMatrix4(_view).applyMatrix4(_proj);
                    if (_nd.z <= 1) {
                        setScreenPos({
                            x: ((_nd.x + 1) / 2) * w + l,
                            y: ((-_nd.y + 1) / 2) * h + t,
                        });
                    } else {
                        setScreenPos(null); // behind camera
                    }
                }
            }
            rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(rafRef.current);
    }, []);

    const handleModeChange = useCallback((m: GizmoMode) => {
        setGizmoHUDState({ mode: m });
        const cb = (window as any).__gizmoModeCallback;
        if (typeof cb === 'function') cb(m);
    }, []);

    if (!visible) return null;

    // Fallback: centre top when projection isn't ready
    const pos = screenPos ?? { x: window.innerWidth / 2, y: 100 };

    // We don't have a Three.Group on the main thread — render GizmoOverlay
    // with a synthetic minimal target so it positions from `pos`.
    return (
        <GizmoOverlayFixed
            pos={pos}
            dragging={!!dragInfo?.mode}
            dragInfo={dragInfo ?? null}
            mode={mode}
            onModeChange={handleModeChange}
        />
    );
};

// ── Minimal fixed-position wrapper that doesn't need a THREE.Group ────────────

import './GizmoOverlay.css';
import { useUIStore } from '../../../../store/uiStore';
import { formatDimension } from '../../../../core/utils/units';

const GizmoOverlayFixed: React.FC<{
    pos: { x: number; y: number };
    dragging: boolean;
    dragInfo: GizmoDragInfo | null;
    mode: GizmoMode;
    onModeChange: (m: GizmoMode) => void;
}> = ({ pos, dragging, dragInfo, mode, onModeChange }) => {
    const info = dragInfo;
    const isRot = mode === 'rotate';

    const unit = useUIStore(s => s.unit);
    const fmtMM = (v: number) => formatDimension(Math.round(v * 1000), unit);
    const fmtDeg = (d: number) => `${d >= 0 ? '+' : ''}${d.toFixed(1)}°`;

    return (
        <div
            className="gizmo-overlay"
            style={{ left: pos.x, top: pos.y }}
        >
            {/* Mode toggle */}
            <div className="gizmo-mode-bar">
                <button
                    className={`gizmo-mode-btn${mode === 'translate' ? ' active' : ''}`}
                    onPointerDown={e => { e.stopPropagation(); onModeChange('translate'); }}
                    title="Move"
                >
                    ✦ Move
                </button>
                <button
                    className={`gizmo-mode-btn${mode === 'rotate' ? ' active' : ''}`}
                    onPointerDown={e => { e.stopPropagation(); onModeChange('rotate'); }}
                    title="Rotate"
                >
                    ↻ Rotate
                </button>
            </div>

            {/* Live measurement card */}
            {info && (
                <div className="gizmo-card">
                    {dragging ? (
                        isRot ? (
                            <div className="gizmo-rotation-row">
                                <span className="gizmo-rot-label">{fmtDeg(info.rotationDeg)}</span>
                            </div>
                        ) : (
                            <div className="gizmo-idle">
                                <span style={{ color: '#ff5577' }}>{fmtMM(info.position.x)}</span>
                                <span className="g-sep">, </span>
                                <span style={{ color: '#55aaff' }}>{fmtMM(info.position.z)}</span>
                            </div>
                        )
                    ) : (
                        <div className="gizmo-idle">
                            <span style={{ color: '#ff5577' }}>{fmtMM(info.position.x)}</span>
                            <span className="g-sep">, </span>
                            <span style={{ color: '#55aaff' }}>{fmtMM(info.position.z)}</span>
                            <span className="g-unit"> mm</span>
                        </div>
                    )}
                    {info.snapped && (
                        <div className="gizmo-badges">
                            <span className="g-badge snap">📌 Wall Snap</span>
                        </div>
                    )}
                </div>
            )}
            <div className="gizmo-stem" />
        </div>
    );
};
