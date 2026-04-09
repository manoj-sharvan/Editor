/**
 * GizmoOverlay.tsx — Premium live gizmo measurement overlay
 * ─────────────────────────────────────────────────────────────────────────────
 * Renders OUTSIDE the R3F Canvas (via GizmoHUD in Scene3D).
 * Uses its own RAF loop to project the 3D container's world position to screen.
 */

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import './GizmoOverlay.css';
import { useUIStore } from '../../../../store/uiStore';
import { formatDimension } from '../../../../core/utils/units';

export type GizmoMode = 'translate' | 'rotate';

export interface GizmoDragInfo {
    delta:       { x: number; y: number; z: number };
    position:    { x: number; y: number; z: number };
    rotationDeg: number;
    snapped:     boolean;
    floorSnap:   boolean;
    mode:        GizmoMode;
}

interface Props {
    target:       THREE.Group | null;
    camera:       THREE.Camera;
    canvas:       HTMLElement;
    dragging:     boolean;
    dragInfo:     GizmoDragInfo | null;
    mode:         GizmoMode;
    onModeChange: (m: GizmoMode) => void;
}

// Pre-alloc — avoid GC in RAF
const _v  = new THREE.Vector3();
const _nd = new THREE.Vector3();

export const GizmoOverlay: React.FC<Props> = ({
    target, camera, canvas, dragging, dragInfo, mode, onModeChange,
}) => {
    const unit = useUIStore(s => s.unit);
    const fmt = (v: number): string => {
        const mm = Math.round(v * 1000);
        const sign = mm >= 0 ? '+' : '';
        return `${sign}${formatDimension(Math.abs(mm), unit)}`;
    };
    const fmtAbs = (v: number): string => formatDimension(Math.round(v * 1000), unit);
    const rafRef     = useRef<number>(0);
    const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
    const [snapFlash, setSnapFlash] = useState(false);

    // Flash snap badge — lint-safe: state set inside effect body, cleared via cleanup
    useEffect(() => {
        const active = dragInfo?.snapped || dragInfo?.floorSnap;
        if (!active) return;
        setSnapFlash(true);
        const id = setTimeout(() => setSnapFlash(false), 700);
        return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dragInfo?.snapped, dragInfo?.floorSnap]);

    // ── RAF projection loop ─────────────────────────────────────────────────
    // Use a ref to hold the latest closure — avoids the exhaustive-deps
    // issue that comes from a self-referencing useCallback RAF.
    const projectRef = useRef<() => void>(() => {});

    useEffect(() => {
        projectRef.current = () => {
            if (!target) { rafRef.current = requestAnimationFrame(projectRef.current); return; }

            const bounds = canvas.getBoundingClientRect();
            if (bounds.width === 0) { rafRef.current = requestAnimationFrame(projectRef.current); return; }

            _v.setFromMatrixPosition(target.matrixWorld);
            _v.y += 1.0;
            _nd.copy(_v).project(camera);

            if (_nd.z > 1) {
                setPos(null);
            } else {
                setPos({
                    x: ((_nd.x + 1) / 2) * bounds.width  + bounds.left,
                    y: ((-_nd.y + 1) / 2) * bounds.height + bounds.top,
                });
            }

            rafRef.current = requestAnimationFrame(projectRef.current);
        };
    }, [target, camera, canvas]);

    useEffect(() => {
        rafRef.current = requestAnimationFrame(projectRef.current);
        return () => { cancelAnimationFrame(rafRef.current); };
    }, []);

    if (!pos) return null;

    const info    = dragInfo;
    const isRot   = mode === 'rotate';

    return (
        <div
            className="gizmo-overlay"
            style={{ left: pos.x, top: pos.y }}
        >
            {/* ── Mode toggle bar ── */}
            <div className="gizmo-mode-bar">
                <button
                    className={`gizmo-mode-btn${mode === 'translate' ? ' active' : ''}`}
                    onPointerDown={(e) => { e.stopPropagation(); onModeChange('translate'); }}
                    title="Move"
                >
                    <MoveIcon /> Move
                </button>
                <button
                    className={`gizmo-mode-btn${mode === 'rotate' ? ' active' : ''}`}
                    onPointerDown={(e) => { e.stopPropagation(); onModeChange('rotate'); }}
                    title="Rotate"
                >
                    <RotIcon /> Rotate
                </button>
            </div>

            {/* ── Live measurement card ── */}
            {info && (
                <div className="gizmo-card">
                    {dragging ? (
                        /* Dragging: show deltas or rotation */
                        isRot ? (
                            <div className="gizmo-rotation-row">
                                <RotationArc deg={info.rotationDeg} />
                                <span className="gizmo-rot-label">
                                    {info.rotationDeg >= 0 ? '+' : ''}
                                    {info.rotationDeg.toFixed(1)}°
                                </span>
                            </div>
                        ) : (
                            <>
                                <div className="gizmo-deltas">
                                    <DeltaRow axis="X"   value={info.delta.x} color="#ff5577" fmt={fmt} />
                                    <DeltaRow axis="Alt" value={info.delta.y} color="#55ff91" fmt={fmt} />
                                    <DeltaRow axis="Z"   value={info.delta.z} color="#55aaff" fmt={fmt} />
                                </div>
                                <div className="gizmo-abs">
                                    <span style={{ color: '#ff5577' }}>{fmtAbs(info.position.x)}</span>
                                    <span className="g-sep">, </span>
                                    <span style={{ color: '#55aaff' }}>{fmtAbs(info.position.z)}</span>
                                </div>
                            </>
                        )
                    ) : (
                        /* Idle: compact position pill */
                        <div className="gizmo-idle">
                            <span style={{ color: '#ff5577' }}>{fmtAbs(info.position.x)}</span>
                            <span className="g-sep">, </span>
                            <span style={{ color: '#55aaff' }}>{fmtAbs(info.position.z)}</span>
                            {info.position.y > 0.001 && (
                                <>
                                    <span className="g-sep"> ↑ </span>
                                    <span style={{ color: '#55ff91' }}>{fmtAbs(info.position.y)}</span>
                                </>
                            )}
                        </div>
                    )}

                    {/* ── Snap badges ── */}
                    <div className="gizmo-badges">
                        {info.floorSnap && (
                            <span className={`g-badge floor${snapFlash ? ' flash' : ''}`}>
                                🧲 Floor
                            </span>
                        )}
                        {info.snapped && !info.floorSnap && (
                            <span className={`g-badge snap${snapFlash ? ' flash' : ''}`}>
                                📌 Snap
                            </span>
                        )}
                    </div>
                </div>
            )}

            {/* ── Stem line ── */}
            <div className="gizmo-stem" />
        </div>
    );
};

// ── Sub-components ──────────────────────────────────────────────────────────

const DeltaRow: React.FC<{ axis: string; value: number; color: string; fmt: (v: number) => string }> = ({ axis, value, color, fmt }) => (
    <div className="gizmo-delta-row">
        <span className="g-axis" style={{ color }}>{axis}</span>
        <span className={`g-val${Math.abs(value) < 0.0005 ? ' zero' : ''}`}>{fmt(value)}</span>
    </div>
);

const RotationArc: React.FC<{ deg: number }> = ({ deg }) => {
    const R = 24, cx = 32, cy = 32;
    const rad = (deg * Math.PI) / 180;
    const ex  = cx + R * Math.sin(rad);
    const ey  = cy - R * Math.cos(rad);
    const lg  = Math.abs(deg) > 180 ? 1 : 0;
    const sw  = deg >= 0 ? 1 : 0;

    return (
        <svg width="64" height="64" className="gizmo-arc-svg">
            <circle cx={cx} cy={cy} r={R} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="3" />
            {Math.abs(deg) > 1 && (
                <path
                    d={`M${cx},${cy - R} A${R},${R} 0 ${lg},${sw} ${ex},${ey}`}
                    fill="none" stroke="#f5a623" strokeWidth="3" strokeLinecap="round"
                />
            )}
            <circle cx={cx} cy={cy - R} r="3.5" fill="#f5a623" />
            {Math.abs(deg) > 1 && <circle cx={ex} cy={ey} r="5" fill="#f5a623" />}
        </svg>
    );
};

const MoveIcon = () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
        <path d="M13 5l-1-2-1 2H9v2h2v2h2V7h2V5h-2zM3 11l-2 1 2 1v2l2-1 1 2 1-2 2 1v-2l2-1-2-1V9l-2 1-1-2-1 2-2-1v2z" />
        <path d="M11 13h2v6h-2z M5 11v2h6v-2z M13 11v2h6v-2z M11 5v6h2V5z" />
    </svg>
);

const RotIcon = () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 4a8 8 0 0 1 7.94 7H17.9A6.02 6.02 0 0 0 12 6a6 6 0 1 0 5.66 4h2.07A8 8 0 1 1 12 4z"/>
    </svg>
);
