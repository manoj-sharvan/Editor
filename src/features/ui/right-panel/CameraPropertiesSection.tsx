import React, { memo, useCallback } from 'react';
import { Camera, RefreshCcw, HelpCircle } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import type { CameraType } from '../../../store/uiStore';
import { CollapsibleSection } from './CollapsibleSection';
import type { ThemeTokens } from './theme';

interface CameraPropertiesSectionProps {
    t: ThemeTokens;
    labelStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    rowStyle?: React.CSSProperties;
    inputWrapperStyle?: React.CSSProperties;
    valStyle?: React.CSSProperties;
}

// ── Shared mini number input ────────────────────────────────────────────────

const MiniInput: React.FC<{
    value: number;
    onChange: (v: number) => void;
    unit: string;
    t: ThemeTokens;
    width?: number;
    min?: number;
    max?: number;
}> = ({ value, onChange, unit, t, width = 36, min, max }) => (
    <div style={{
        display: 'flex', alignItems: 'center',
        background: t.toggleBg, padding: '3px 7px',
        borderRadius: '5px', border: `1px solid ${t.border}`
    }}>
        <input
            type="number"
            value={value}
            min={min}
            max={max}
            onChange={e => onChange(Number(e.target.value))}
            style={{
                background: 'none', border: 'none',
                color: t.floorItemText, width, fontSize: '12px',
                textAlign: 'right', outline: 'none', fontWeight: 600,
            }}
        />
        <span style={{ fontSize: '10px', color: t.textMuted, marginLeft: 2 }}>{unit}</span>
    </div>
);

// ── FOV Slider row ──────────────────────────────────────────────────────────

const FOVSlider: React.FC<{
    value: number; onChange: (v: number) => void;
    rangeInputStyle: React.CSSProperties; labelStyle: React.CSSProperties;
    t: ThemeTokens;
    min?: number; max?: number;
}> = ({ value, onChange, rangeInputStyle, labelStyle, t, min = 20, max = 120 }) => (
    <div style={{ marginBottom: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '7px' }}>
            <span style={{ ...labelStyle, textTransform: 'uppercase', fontSize: '11px', letterSpacing: '0.05em', color: t.headerColor }}>FOV</span>
            <MiniInput value={value} onChange={onChange} unit="°" t={t} width={32} min={min} max={max} />
        </div>
        <input type="range" min={min} max={max} value={value} onChange={e => onChange(Number(e.target.value))}
            style={{ ...rangeInputStyle, width: '100%' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px' }}>
            <span style={{ fontSize: '10px', color: t.textMuted }}>Human</span>
            <span style={{ fontSize: '10px', color: t.textMuted }}>Standard</span>
            <span style={{ fontSize: '10px', color: t.textMuted }}>Wide</span>
        </div>
    </div>
);

// ── Clipping Slider row ─────────────────────────────────────────────────────

const ClippingSlider: React.FC<{
    value: number; onChange: (v: number) => void;
    rangeInputStyle: React.CSSProperties; labelStyle: React.CSSProperties;
    t: ThemeTokens;
}> = ({ value, onChange, rangeInputStyle, labelStyle, t }) => (
    <div style={{ marginBottom: '8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '7px' }}>
            <span style={{ ...labelStyle, textTransform: 'uppercase', fontSize: '11px', letterSpacing: '0.05em', color: t.headerColor }}>Clipping</span>
            <MiniInput value={value} onChange={onChange} unit="mm" t={t} width={42} min={10} max={2000} />
        </div>
        <input type="range" min={10} max={2000} value={value} onChange={e => onChange(Number(e.target.value))}
            style={{ ...rangeInputStyle, width: '100%' }} />
    </div>
);

// ── Camera type tab selector ────────────────────────────────────────────────

type TabId = CameraType;

interface Tab { id: TabId; label: string }
const TABS: Tab[] = [
    { id: 'TOP', label: 'Top View' },
    { id: 'PERSPECTIVE', label: 'Perspective' },
    { id: 'WALK', label: 'Walkthrough' },
];

const CameraTabBar: React.FC<{
    active: TabId;
    onChange: (id: TabId) => void;
    t: ThemeTokens;
    mode: string;
}> = ({ active, onChange, t, mode }) => {
    // In EDIT mode, only PERSPECTIVE is available (no tab bar needed)
    if (mode === 'EDIT') return null;
    // In WALK mode, only WALK camera
    if (mode === 'WALK') return null;

    return (
        <div style={{
            display: 'flex',
            background: t.toggleBg,
            borderRadius: '9px',
            padding: '3px',
            marginBottom: '14px',
            gap: '2px',
            border: `1px solid ${t.border}`
        }}>
            {TABS.map(tab => (
                <button
                    key={tab.id}
                    onClick={() => onChange(tab.id)}
                    style={{
                        flex: 1,
                        padding: '6px 2px',
                        borderRadius: '7px',
                        border: 'none',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        background: active === tab.id ? t.accent : 'transparent',
                        color: active === tab.id ? '#fff' : t.textMuted,
                        transition: 'all 0.18s',
                        letterSpacing: '0.01em',
                    }}
                >
                    {tab.label}
                </button>
            ))}
        </div>
    );
};

// ── SVG Diagrams ─────────────────────────────────────────────────────────────

/** Perspective / Walk view diagram — shows camera angle + FOV cone */
const PerspectiveDiagram: React.FC<{
    fov: number; tilt: number; height: number; 
    t: ThemeTokens;
    showCorrection?: boolean; correction?: boolean; onCorrectionChange?: (v: boolean) => void;
    onTiltChange: (v: number) => void; onHeightChange: (v: number) => void;
    isWalk?: boolean;
}> = ({ fov, tilt, height, t, showCorrection = true, correction, onCorrectionChange, onTiltChange, onHeightChange, isWalk = false }) => {
    const MAX_H = 4502;
    const hPct = Math.min(1, Math.max(0, height / MAX_H));
    const coneAngle = Math.min(fov, 110); // cap visual cone
    const accent = t.accent;

    const onSvgMouseDown = (e: React.MouseEvent) => {
        const svg = e.currentTarget as SVGSVGElement;
        const rect = svg.getBoundingClientRect();
        
        const handleMove = (moveEvent: MouseEvent) => {
            const relY = moveEvent.clientY - rect.top;
            const pct = Math.min(1, Math.max(0, 1 - (relY - 12) / 96));
            onHeightChange(Math.round(pct * MAX_H));
        };

        const handleUp = () => {
            window.removeEventListener('mousemove', handleMove);
            window.removeEventListener('mouseup', handleUp);
        };

        window.addEventListener('mousemove', handleMove);
        window.addEventListener('mouseup', handleUp);
        
        // Initial change on click
        const pct = Math.min(1, Math.max(0, 1 - (e.clientY - rect.top - 12) / 96));
        onHeightChange(Math.round(pct * MAX_H));
    };

    return (
        <div style={{
            background: t.toggleBg,
            border: `1px solid ${t.border}`,
            borderRadius: '8px',
            padding: '10px 10px 8px 10px',
            marginBottom: '14px',
            position: 'relative',
            height: '132px',
            overflow: 'hidden',
        }}>
            {/* Left-positioned controls — tilt + height mini inputs */}
            <div style={{ position: 'absolute', top: 10, left: 10, display: 'flex', flexDirection: 'column', gap: '5px', zIndex: 10 }}>
                {!isWalk && (
                    <MiniInput value={tilt} onChange={onTiltChange} unit="°" t={t} width={28} min={-90} max={90} />
                )}
                <MiniInput value={height} onChange={onHeightChange} unit="mm" t={t} width={40} min={0} max={MAX_H} />
                {showCorrection && !isWalk && onCorrectionChange && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                        <input
                            type="checkbox"
                            checked={correction}
                            onChange={e => onCorrectionChange(e.target.checked)}
                            id="cam-corr"
                            style={{ width: 13, height: 13, accentColor: accent }}
                        />
                        <label htmlFor="cam-corr" style={{ fontSize: '10px', color: t.textMuted, cursor: 'pointer' }}>
                            Corre…
                        </label>
                        <HelpCircle size={9} color={t.textMuted} style={{ opacity: 0.6 }} />
                    </div>
                )}
            </div>

            {/* SVG diagram (Integrated Camera + Ruler) */}
            <svg
                viewBox="0 0 160 116"
                width="100%"
                height="100%"
                style={{ position: 'absolute', top: 0, left: 0, cursor: 'ns-resize' }}
                preserveAspectRatio="xMidYMid meet"
                onMouseDown={onSvgMouseDown}
            >
                {/* Ground line */}
                <line x1="16" y1="108" x2="148" y2="108" stroke={t.border} strokeWidth="1" opacity={0.6} />
                
                {/* Vertical height ruler (on the RIGHT) */}
                <line x1="148" y1="12" x2="148" y2="108" stroke={t.border} strokeWidth="1" opacity={0.6} />
                {/* Ruler caps */}
                <line x1="144" y1="12" x2="152" y2="12" stroke={t.border} strokeWidth="1" opacity={0.6} />
                <line x1="144" y1="108" x2="152" y2="108" stroke={t.border} strokeWidth="1" opacity={0.6} />
                
                {/* Height labels (on the left of the ruler) */}
                <text x="140" y="15" fontSize="8" fill={t.textMuted} textAnchor="end">{MAX_H}mm</text>
                <text x="140" y="112" fontSize="8" fill={t.textMuted} textAnchor="end">0mm</text>

                {/* Camera icon sits directly ON the track */}
                {(() => {
                    const cy = 108 - hPct * 96;
                    const tiltR = (-tilt * Math.PI) / 180;
                    const halfCone = (coneAngle * Math.PI) / 180 / 2;
                    const coneLen = isWalk ? 62 : 68; // Reach further left
                    const cx = 148; // Centered on the track

                    // Cone polygon from camera centre (Horizontal is looking LEFT)
                    const ang1 = tiltR - halfCone;
                    const ang2 = tiltR + halfCone;
                    // Looking LEFT (subtracting cosine)
                    const x1 = cx - Math.cos(ang1) * coneLen;
                    const y1 = cy + Math.sin(ang1) * coneLen;
                    const x2 = cx - Math.cos(ang2) * coneLen;
                    const y2 = cy + Math.sin(ang2) * coneLen;

                    return (
                        <>
                            {/* FOV Cone */}
                            <polygon
                                points={`${cx},${cy} ${x1},${y1} ${x2},${y2}`}
                                fill={`${accent}33`}
                                stroke={`${accent}88`}
                                strokeWidth="0.8"
                                style={{ pointerEvents: 'none' }}
                            />
                            {/* Camera body (Integrated onto the ruler track) */}
                            <g transform={`rotate(${tilt}, ${cx}, ${cy})`} style={{ pointerEvents: 'none' }}>
                                <rect
                                    x={cx - 10} y={cy - 6}
                                    width="20" height="12"
                                    rx="2.5"
                                    fill={accent}
                                />
                                {/* Lens dot on the left side (view direction) */}
                                <circle cx={cx - (isWalk ? 6 : 5)} cy={cy} r="3.5" fill="rgba(0,0,0,0.6)" />
                            </g>
                            {/* Height indicator dot (matches accent for emphasis) */}
                            <circle 
                                cx={cx} cy={cy} r="4" 
                                fill="#fff" 
                                stroke={accent}
                                strokeWidth={2}
                                style={{ cursor: 'ns-resize' }}
                            />
                        </>
                    );
                })()}
            </svg>
        </div>
    );
};

/** Top View diagram — orthographic bird's eye indicator */
const TopViewDiagram: React.FC<{ t: ThemeTokens }> = ({ t }) => (
    <div style={{
        background: t.toggleBg,
        border: `1px solid ${t.border}`,
        borderRadius: '8px',
        marginBottom: '14px',
        height: '100px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'hidden',
    }}>
        <svg viewBox="0 0 200 100" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
            {/* Floor plane grid */}
            {[-3, -2, -1, 0, 1, 2, 3].map(i => (
                <line key={`h${i}`}
                    x1="20" y1={50 + i * 10} x2="180" y2={50 + i * 10}
                    stroke={t.border} strokeWidth="0.8" opacity={0.3} />
            ))}
            {[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map(i => (
                <line key={`v${i}`}
                    x1={100 + i * 16} y1="20" x2={100 + i * 16} y2="80"
                    stroke={t.border} strokeWidth="0.8" opacity={0.3} />
            ))}
            {/* Camera looking down — a circle with an eye icon */}
            <circle cx="100" cy="50" r="22" fill={`${t.accent}22`} stroke={`${t.accent}88`} strokeWidth="1.5" />
            <circle cx="100" cy="50" r="8" fill={t.accent} />
            {/* Down arrow marker */}
            <path d="M100 30 L100 23" stroke={t.accent} strokeWidth="2" strokeLinecap="round" />
            
            {/* Compass label */}
            <text x="100" y="15" fontSize="8" fill={t.headerColor} textAnchor="middle" fontWeight={700}>TOP</text>
            <text x="100" y="92" fontSize="8" fill={t.textMuted} textAnchor="middle">Orthographic — no perspective distortion</text>
        </svg>
    </div>
);

// ── Main Component ────────────────────────────────────────────────────────────

export const CameraPropertiesSection: React.FC<CameraPropertiesSectionProps> = memo(({
    t, labelStyle, rangeInputStyle,
}) => {
    const interactionMode3D  = useUIStore(s => s.interactionMode3D);
    const renderCameraType   = useUIStore(s => s.renderCameraType);
    const setRenderCameraType = useUIStore(s => s.setRenderCameraType);

    const cameraFOV          = useUIStore(s => s.cameraFOV);
    const setCameraFOV       = useUIStore(s => s.setCameraFOV);
    const cameraClipping     = useUIStore(s => s.cameraClipping);
    const setCameraClipping  = useUIStore(s => s.setCameraClipping);
    const cameraHeight       = useUIStore(s => s.cameraHeight);
    const setCameraHeight    = useUIStore(s => s.setCameraHeight);
    const cameraTilt         = useUIStore(s => s.cameraTilt);
    const setCameraTilt      = useUIStore(s => s.setCameraTilt);
    const cameraCorrection   = useUIStore(s => s.cameraCorrection);
    const setCameraCorrection = useUIStore(s => s.setCameraCorrection);

    // Determine which camera is effectively active
    let activeCamType: CameraType;
    if (interactionMode3D === 'EDIT') activeCamType = 'PERSPECTIVE';
    else if (interactionMode3D === 'WALK') activeCamType = 'WALK';
    else activeCamType = renderCameraType; // RENDER mode

    const resetCamera = useCallback(() => {
        if (activeCamType === 'PERSPECTIVE') {
            setCameraFOV(50);
            setCameraClipping(100);
            setCameraHeight(2808);
            setCameraTilt(10);
            setCameraCorrection(false);
        } else if (activeCamType === 'WALK') {
            setCameraFOV(65);
            setCameraHeight(1600);
            setCameraTilt(0);
        }
        // TOP: nothing to reset
    }, [activeCamType, setCameraFOV, setCameraClipping, setCameraHeight, setCameraTilt, setCameraCorrection]);

    return (
        <CollapsibleSection
            title="Camera properties"
            icon={<Camera size={14} />}
            defaultOpen={true}
            t={t}
            headerRight={
                <button
                    onClick={(e) => { e.stopPropagation(); resetCamera(); }}
                    title="Reset camera defaults"
                    style={{
                        background: 'none', border: 'none', cursor: 'pointer',
                        padding: 0, display: 'flex', color: t.textMuted,
                        transition: 'all 0.2s',
                    }}
                    onMouseEnter={e => {
                        e.currentTarget.style.color = t.accent;
                    }}
                    onMouseLeave={e => {
                        e.currentTarget.style.color = t.textMuted;
                    }}
                >
                    <RefreshCcw size={14} />
                </button>
            }
        >
            <div style={{ padding: '0 2px' }}>

                {/* ── Camera type tab bar (RENDER mode only) ── */}
                <CameraTabBar
                    active={activeCamType}
                    onChange={id => setRenderCameraType(id)}
                    t={t}
                    mode={interactionMode3D}
                />

                {/* ════════════════════════════════════════════════════════════
                    TOP VIEW
                ════════════════════════════════════════════════════════════ */}
                {activeCamType === 'TOP' && (
                    <>
                        <TopViewDiagram t={t} />

                        {/* Zoom / Clipping only relevant controls */}
                        <ClippingSlider
                            value={cameraClipping}
                            onChange={setCameraClipping}
                            rangeInputStyle={rangeInputStyle}
                            labelStyle={labelStyle}
                            t={t}
                        />

                        <p style={{
                            fontSize: '10px',
                            color: t.textMuted,
                            margin: '8px 0 0',
                            lineHeight: 1.5,
                            textAlign: 'center',
                        }}>
                            Pan: drag · Zoom: scroll wheel
                        </p>
                    </>
                )}

                {/* ════════════════════════════════════════════════════════════
                    PERSPECTIVE VIEW
                ════════════════════════════════════════════════════════════ */}
                {activeCamType === 'PERSPECTIVE' && (
                    <>
                        <PerspectiveDiagram
                            fov={cameraFOV}
                            tilt={cameraTilt}
                            height={cameraHeight}
                            t={t}
                            showCorrection={true}
                            correction={cameraCorrection}
                            onCorrectionChange={setCameraCorrection}
                            onTiltChange={setCameraTilt}
                            onHeightChange={setCameraHeight}
                        />

                        <FOVSlider
                            value={cameraFOV}
                            onChange={setCameraFOV}
                            rangeInputStyle={rangeInputStyle}
                            labelStyle={labelStyle}
                            t={t}
                        />

                        <ClippingSlider
                            value={cameraClipping}
                            onChange={setCameraClipping}
                            rangeInputStyle={rangeInputStyle}
                            labelStyle={labelStyle}
                            t={t}
                        />
                    </>
                )}

                {/* ════════════════════════════════════════════════════════════
                    WALKTHROUGH VIEW
                ════════════════════════════════════════════════════════════ */}
                {activeCamType === 'WALK' && (
                    <>
                        <PerspectiveDiagram
                            fov={cameraFOV}
                            tilt={cameraTilt}
                            height={cameraHeight}
                            t={t}
                            showCorrection={false}
                            onTiltChange={setCameraTilt}
                            onHeightChange={setCameraHeight}
                            isWalk={true}
                        />

                        <FOVSlider
                            value={cameraFOV}
                            onChange={setCameraFOV}
                            rangeInputStyle={rangeInputStyle}
                            labelStyle={labelStyle}
                            t={t}
                            min={40}
                            max={100}
                        />

                        <p style={{
                            fontSize: '10px',
                            color: t.textMuted,
                            margin: '4px 0 0',
                            lineHeight: 1.5,
                        }}>
                            WASD to move · Drag to look around<br />
                            Current height: <strong style={{ color: t.accent }}>{cameraHeight} mm</strong>
                        </p>
                    </>
                )}

            </div>
        </CollapsibleSection>
    );
});

CameraPropertiesSection.displayName = 'CameraPropertiesSection';
