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

// ── Axis types ──────────────────────────────────────────────────────────────

/** Which world axis (or plane) translate-mode is constrained to */
export type GizmoMoveAxis = 'X' | 'Z' | 'XZ' | 'Y' | 'FREE';

/** Which world axis rotation is constrained to */
export type GizmoRotAxis = 'X' | 'Y' | 'Z' | 'FREE';

/** Transform mode */
export type GizmoMode = 'translate' | 'rotate';

// ── Drag info ────────────────────────────────────────────────────────────────

export interface GizmoDragInfo {
    delta:          { x: number; y: number; z: number };
    position:       { x: number; y: number; z: number };
    /** Y rotation in degrees (backward-compat) */
    rotationDeg:    number;
    /** X rotation in degrees (present when ROT_X active) */
    rotationXDeg?:  number;
    /** Z rotation in degrees (present when ROT_Z active) */
    rotationZDeg?:  number;
    snapped:        boolean;
    floorSnap:      boolean;
    mode:           GizmoMode;
    moveAxis?:      GizmoMoveAxis;
    rotAxis?:       GizmoRotAxis;
}

// ── Props ────────────────────────────────────────────────────────────────────

interface Props {
    target:             THREE.Group | null;
    camera:             THREE.Camera;
    canvas:             HTMLElement;
    dragging:           boolean;
    dragInfo:           GizmoDragInfo | null;
    mode:               GizmoMode;
    moveAxis?:          GizmoMoveAxis;
    rotAxis?:           GizmoRotAxis;
    onModeChange:       (m: GizmoMode) => void;
    onMoveAxisChange?:  (a: GizmoMoveAxis) => void;
    onRotAxisChange?:   (a: GizmoRotAxis) => void;
}

// Pre-alloc — avoid GC in RAF
const _v  = new THREE.Vector3();
const _nd = new THREE.Vector3();

export const GizmoOverlay: React.FC<Props> = ({
    target, camera, canvas, dragging, dragInfo, mode,
    moveAxis = 'XZ', rotAxis = 'Y',
    onModeChange, onMoveAxisChange, onRotAxisChange,
}) => {
    const unit   = useUIStore(s => s.unit);
    const fmtAbs = (v: number): string => formatDimension(Math.round(v * 1000), unit);
    const rafRef = useRef<number>(0);
    const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
    const [snapFlash, setSnapFlash] = useState(false);

    // Flash snap badge
    useEffect(() => {
        const active = dragInfo?.snapped || dragInfo?.floorSnap;
        if (!active) return;
        setSnapFlash(true);
        const id = setTimeout(() => setSnapFlash(false), 700);
        return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dragInfo?.snapped, dragInfo?.floorSnap]);

    // RAF projection loop
    const projectRef = useRef<() => void>(() => {});
    useEffect(() => {
        projectRef.current = () => {
            if (!target) { rafRef.current = requestAnimationFrame(projectRef.current); return; }
            const bounds = canvas.getBoundingClientRect();
            if (bounds.width === 0) { rafRef.current = requestAnimationFrame(projectRef.current); return; }
            _v.setFromMatrixPosition(target.matrixWorld);
            _v.y += 1.0;
            _nd.copy(_v).project(camera);
            if (_nd.z > 1) { setPos(null); }
            else {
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

    return (
        <GizmoPanel
            pos={pos}
            dragging={dragging}
            dragInfo={dragInfo}
            mode={mode}
            moveAxis={moveAxis}
            rotAxis={rotAxis}
            onModeChange={onModeChange}
            onMoveAxisChange={onMoveAxisChange}
            onRotAxisChange={onRotAxisChange}
            snapFlash={snapFlash}
            fmtAbs={fmtAbs}
        />
    );
};

// ── Shared panel component ───────────────────────────────────────────────────
// Used by both GizmoOverlay (R3F path) and GizmoHUD (offscreen path)

interface PanelProps {
    pos:                { x: number; y: number };
    dragging:           boolean;
    dragInfo:           GizmoDragInfo | null;
    mode:               GizmoMode;
    moveAxis:           GizmoMoveAxis;
    rotAxis:            GizmoRotAxis;
    onModeChange:       (m: GizmoMode) => void;
    onMoveAxisChange?:  (a: GizmoMoveAxis) => void;
    onRotAxisChange?:   (a: GizmoRotAxis) => void;
    snapFlash:          boolean;
    fmtAbs:             (v: number) => string;
}

export const GizmoPanel: React.FC<PanelProps> = ({
    pos, dragging, dragInfo, mode, moveAxis, rotAxis,
    onModeChange, onMoveAxisChange, onRotAxisChange,
    snapFlash, fmtAbs,
}) => {
    const fmt = (v: number) => {
        const mm = Math.round(v * 1000);
        return `${mm >= 0 ? '+' : ''}${fmtAbs(Math.abs(v) / 1000 * 1000 > 0 ? v : 0)}`;
    };

    const isRot = mode === 'rotate';
    const info  = dragInfo;

    return (
        <div className="gizmo-overlay" style={{ left: pos.x, top: pos.y }}>

            {/* ── Mode bar ── */}
            <div className="gizmo-mode-bar">
                <button
                    className={`gizmo-mode-btn${mode === 'translate' ? ' active' : ''}`}
                    onPointerDown={e => { e.stopPropagation(); onModeChange('translate'); }}
                    title="Move (G)"
                >
                    <MoveIcon /> Move
                </button>
                <button
                    className={`gizmo-mode-btn${mode === 'rotate' ? ' active' : ''}`}
                    onPointerDown={e => { e.stopPropagation(); onModeChange('rotate'); }}
                    title="Rotate (R)"
                >
                    <RotIcon /> Rotate
                </button>
            </div>

            {/* ── Move axis sub-bar ── */}
            {!isRot && (
                <div className="gizmo-axis-bar">
                    {(['X', 'Z', 'XZ', 'Y', 'FREE'] as GizmoMoveAxis[]).map(ax => (
                        <button
                            key={ax}
                            className={`gizmo-axis-btn gizmo-axis-${ax.toLowerCase()}${moveAxis === ax ? ' active' : ''}`}
                            onPointerDown={e => { e.stopPropagation(); onMoveAxisChange?.(ax); }}
                            title={moveAxisTitle(ax)}
                        >
                            {moveAxisLabel(ax)}
                        </button>
                    ))}
                </div>
            )}

            {/* ── Rotate axis sub-bar ── */}
            {isRot && (
                <div className="gizmo-axis-bar">
                    {(['X', 'Y', 'Z', 'FREE'] as GizmoRotAxis[]).map(ax => (
                        <button
                            key={ax}
                            className={`gizmo-axis-btn gizmo-axis-${ax.toLowerCase()}${rotAxis === ax ? ' active' : ''}`}
                            onPointerDown={e => { e.stopPropagation(); onRotAxisChange?.(ax); }}
                            title={rotAxisTitle(ax)}
                        >
                            {rotAxisLabel(ax)}
                        </button>
                    ))}
                </div>
            )}

            {/* ── Live measurement card ── */}
            {info && (
                <div className="gizmo-card">
                    {isRot ? (
                        /* Rotation card */
                        <div className="gizmo-rotation-row">
                            <RotationArc deg={rotAxis === 'X' ? (info.rotationXDeg ?? 0) : rotAxis === 'Z' ? (info.rotationZDeg ?? 0) : info.rotationDeg} />
                            <div className="gizmo-rot-readout">
                                {rotAxis !== 'X' && rotAxis !== 'Z' && (
                                    <RotRow axis="Y" deg={info.rotationDeg} color="#44ff88" />
                                )}
                                {rotAxis === 'X' && (
                                    <RotRow axis="X" deg={info.rotationXDeg ?? 0} color="#ff4d6d" />
                                )}
                                {rotAxis === 'Z' && (
                                    <RotRow axis="Z" deg={info.rotationZDeg ?? 0} color="#4488ff" />
                                )}
                                {rotAxis === 'FREE' && (
                                    <>
                                        <RotRow axis="Y" deg={info.rotationDeg} color="#44ff88" />
                                    </>
                                )}
                            </div>
                        </div>
                    ) : dragging ? (
                        /* Translate: dragging — show deltas */
                        <div className="gizmo-deltas">
                            {(moveAxis === 'X' || moveAxis === 'XZ' || moveAxis === 'FREE') && (
                                <DeltaRow axis="X" value={info.delta.x} color="#ff4d6d" fmtAbs={fmtAbs} />
                            )}
                            {(moveAxis === 'Y') && (
                                <DeltaRow axis="Y↑" value={info.delta.y} color="#44ff88" fmtAbs={fmtAbs} />
                            )}
                            {(moveAxis === 'Z' || moveAxis === 'XZ' || moveAxis === 'FREE') && (
                                <DeltaRow axis="Z" value={info.delta.z} color="#4488ff" fmtAbs={fmtAbs} />
                            )}
                        </div>
                    ) : (
                        /* Translate: idle — show absolute position */
                        <div className="gizmo-pos-rows">
                            <PosRow axis="X" value={info.position.x} color="#ff4d6d" fmtAbs={fmtAbs} />
                            {info.position.y > 0.001 && (
                                <PosRow axis="Y↑" value={info.position.y} color="#44ff88" fmtAbs={fmtAbs} />
                            )}
                            <PosRow axis="Z" value={info.position.z} color="#4488ff" fmtAbs={fmtAbs} />
                        </div>
                    )}

                    {/* Snap badges */}
                    <div className="gizmo-badges">
                        {info.floorSnap && (
                            <span className={`g-badge floor${snapFlash ? ' flash' : ''}`}>🧲 Floor</span>
                        )}
                        {info.snapped && !info.floorSnap && (
                            <span className={`g-badge snap${snapFlash ? ' flash' : ''}`}>📌 Snap</span>
                        )}
                    </div>
                </div>
            )}

            {/* ── Stem ── */}
            <div className="gizmo-stem" />
        </div>
    );
};

// ── Sub-components ───────────────────────────────────────────────────────────

const DeltaRow: React.FC<{ axis: string; value: number; color: string; fmtAbs: (v: number) => string }> = ({ axis, value, color, fmtAbs }) => {
    const mm = Math.round(value * 1000);
    const sign = mm >= 0 ? '+' : '';
    return (
        <div className="gizmo-delta-row">
            <span className="g-axis" style={{ color }}>{axis}</span>
            <span className={`g-val${Math.abs(value) < 0.0005 ? ' zero' : ''}`}>
                {sign}{fmtAbs(value)}
            </span>
        </div>
    );
};

const PosRow: React.FC<{ axis: string; value: number; color: string; fmtAbs: (v: number) => string }> = ({ axis, value, color, fmtAbs }) => (
    <div className="gizmo-delta-row">
        <span className="g-axis" style={{ color }}>{axis}</span>
        <span className="g-val">{fmtAbs(value)}</span>
    </div>
);

const RotRow: React.FC<{ axis: string; deg: number; color: string }> = ({ axis, deg }) => (
    <div className="gizmo-delta-row">
        <span className="g-axis" style={{ color: '#f5a623' }}>{axis}</span>
        <span className="gizmo-rot-label">
            {deg >= 0 ? '+' : ''}{deg.toFixed(1)}°
        </span>
    </div>
);

const RotationArc: React.FC<{ deg: number }> = ({ deg }) => {
    const R = 24, cx = 32, cy = 32;
    const clampedDeg = ((deg % 360) + 360) % 360;
    const rad = (clampedDeg * Math.PI) / 180;
    const ex  = cx + R * Math.sin(rad);
    const ey  = cy - R * Math.cos(rad);
    const lg  = clampedDeg > 180 ? 1 : 0;
    return (
        <svg width="64" height="64" className="gizmo-arc-svg" style={{ flexShrink: 0 }}>
            <circle cx={cx} cy={cy} r={R} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="3" />
            {Math.abs(deg) > 1 && (
                <path
                    d={`M${cx},${cy - R} A${R},${R} 0 ${lg},1 ${ex},${ey}`}
                    fill="none" stroke="#f5a623" strokeWidth="3" strokeLinecap="round"
                />
            )}
            <circle cx={cx} cy={cy - R} r="3.5" fill="#f5a623" />
            {Math.abs(deg) > 1 && <circle cx={ex} cy={ey} r="5" fill="#f5a623" />}
        </svg>
    );
};

// ── Axis label helpers ───────────────────────────────────────────────────────

function moveAxisLabel(ax: GizmoMoveAxis): React.ReactNode {
    switch (ax) {
        case 'X':    return 'X';
        case 'Z':    return 'Z';
        case 'XZ':   return 'XZ';
        case 'Y':    return <>Y<span style={{ fontSize: 8, marginLeft: 1 }}>↑</span></>;
        case 'FREE': return '⊕';
    }
}

function moveAxisTitle(ax: GizmoMoveAxis): string {
    switch (ax) {
        case 'X':    return 'Move along X axis';
        case 'Z':    return 'Move along Z axis';
        case 'XZ':   return 'Move on floor plane (XZ)';
        case 'Y':    return 'Move vertically (altitude)';
        case 'FREE': return 'Free move (no constraint)';
    }
}

function rotAxisLabel(ax: GizmoRotAxis): React.ReactNode {
    switch (ax) {
        case 'X':    return 'X';
        case 'Y':    return 'Y';
        case 'Z':    return 'Z';
        case 'FREE': return '⊙';
    }
}

function rotAxisTitle(ax: GizmoRotAxis): string {
    switch (ax) {
        case 'X':    return 'Rotate around X axis (pitch)';
        case 'Y':    return 'Rotate around Y axis (yaw)';
        case 'Z':    return 'Rotate around Z axis (roll)';
        case 'FREE': return 'Free rotate (screen drag)';
    }
}

// ── Mode icons ───────────────────────────────────────────────────────────────

const MoveIcon = () => (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
        <path d="M11 5l-1-2-1 2H7v2h2v2h2V7h2V5h-2z"/>
        <path d="M11 13h2v6h-2z M5 11v2h6v-2z M13 11v2h6v-2z M11 5v6h2V5z"/>
    </svg>
);

const RotIcon = () => (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 4a8 8 0 0 1 7.94 7H17.9A6.02 6.02 0 0 0 12 6a6 6 0 1 0 5.66 4h2.07A8 8 0 1 1 12 4z"/>
    </svg>
);
