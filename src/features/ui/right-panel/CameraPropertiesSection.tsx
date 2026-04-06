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
    width?: number;
    min?: number;
    max?: number;
}> = ({ value, onChange, unit, width = 36, min, max }) => (
    <div style={{
        display: 'flex', alignItems: 'center',
        background: 'rgba(0,0,0,0.25)', padding: '3px 7px',
        borderRadius: '5px', border: '1px solid rgba(255,255,255,0.1)'
    }}>
        <input
            type="number"
            value={value}
            min={min}
            max={max}
            onChange={e => onChange(Number(e.target.value))}
            style={{
                background: 'none', border: 'none',
                color: 'white', width, fontSize: '12px',
                textAlign: 'right', outline: 'none', fontWeight: 600,
            }}
        />
        <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.45)', marginLeft: 2 }}>{unit}</span>
    </div>
);

// ── FOV Slider row ──────────────────────────────────────────────────────────

const FOVSlider: React.FC<{
    value: number; onChange: (v: number) => void;
    rangeInputStyle: React.CSSProperties; labelStyle: React.CSSProperties;
    min?: number; max?: number;
}> = ({ value, onChange, rangeInputStyle, labelStyle, min = 20, max = 120 }) => (
    <div style={{ marginBottom: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '7px' }}>
            <span style={{ ...labelStyle, textTransform: 'uppercase', fontSize: '11px', letterSpacing: '0.05em' }}>FOV</span>
            <MiniInput value={value} onChange={onChange} unit="°" width={32} min={min} max={max} />
        </div>
        <input type="range" min={min} max={max} value={value} onChange={e => onChange(Number(e.target.value))}
            style={{ ...rangeInputStyle, width: '100%' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px' }}>
            <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.35)' }}>Human</span>
            <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.35)' }}>Standard</span>
            <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.35)' }}>Wide</span>
        </div>
    </div>
);

// ── Clipping Slider row ─────────────────────────────────────────────────────

const ClippingSlider: React.FC<{
    value: number; onChange: (v: number) => void;
    rangeInputStyle: React.CSSProperties; labelStyle: React.CSSProperties;
}> = ({ value, onChange, rangeInputStyle, labelStyle }) => (
    <div style={{ marginBottom: '8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '7px' }}>
            <span style={{ ...labelStyle, textTransform: 'uppercase', fontSize: '11px', letterSpacing: '0.05em' }}>Clipping</span>
            <MiniInput value={value} onChange={onChange} unit="mm" width={42} min={10} max={2000} />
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
            background: 'rgba(255,255,255,0.04)',
            borderRadius: '9px',
            padding: '3px',
            marginBottom: '14px',
            gap: '2px',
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
                        color: active === tab.id ? '#fff' : 'rgba(255,255,255,0.45)',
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
    fov: number; tilt: number; height: number; accent: string;
    showCorrection?: boolean; correction?: boolean; onCorrectionChange?: (v: boolean) => void;
    onTiltChange: (v: number) => void; onHeightChange: (v: number) => void;
    isWalk?: boolean;
}> = ({ fov, tilt, height, accent, showCorrection = true, correction, onCorrectionChange, onTiltChange, onHeightChange, isWalk = false }) => {
    const MAX_H = 4502;
    const hPct = Math.min(1, Math.max(0, height / MAX_H));
    const coneAngle = Math.min(fov, 110); // cap visual cone

    return (
        <div style={{
            background: 'rgba(255,255,255,0.03)',
            borderRadius: '8px',
            padding: '10px 10px 8px 10px',
            marginBottom: '14px',
            position: 'relative',
            height: '132px',
            overflow: 'hidden',
        }}>
            {/* Left controls — tilt + height mini inputs */}
            <div style={{ position: 'absolute', top: 10, left: 10, display: 'flex', flexDirection: 'column', gap: '5px', zIndex: 2 }}>
                {!isWalk && (
                    <MiniInput value={tilt} onChange={onTiltChange} unit="°" width={28} min={-90} max={90} />
                )}
                <MiniInput value={height} onChange={onHeightChange} unit="mm" width={40} min={0} max={MAX_H} />
                {showCorrection && !isWalk && onCorrectionChange && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                        <input
                            type="checkbox"
                            checked={correction}
                            onChange={e => onCorrectionChange(e.target.checked)}
                            id="cam-corr"
                            style={{ width: 13, height: 13, accentColor: accent }}
                        />
                        <label htmlFor="cam-corr" style={{ fontSize: '10px', color: 'rgba(255,255,255,0.55)', cursor: 'pointer' }}>
                            Corre…
                        </label>
                        <HelpCircle size={9} color="rgba(255,255,255,0.3)" />
                    </div>
                )}
            </div>

            {/* SVG diagram */}
            <svg
                viewBox="0 0 160 116"
                width="100%"
                height="100%"
                style={{ position: 'absolute', top: 0, left: 0 }}
                preserveAspectRatio="xMidYMid meet"
            >
                {/* Ground line */}
                <line x1="16" y1="108" x2="152" y2="108" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
                {/* Vertical height ruler */}
                <line x1="148" y1="12" x2="148" y2="108" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
                <line x1="144" y1="12" x2="152" y2="12" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
                <line x1="144" y1="108" x2="152" y2="108" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
                {/* Height labels */}
                <text x="136" y="15" fontSize="8" fill="rgba(255,255,255,0.35)" textAnchor="end">{MAX_H}mm</text>
                <text x="136" y="112" fontSize="8" fill="rgba(255,255,255,0.35)" textAnchor="end">0mm</text>

                {/* Camera icon at height position */}
                {(() => {
                    const cy = 108 - hPct * 96;
                    const tiltR = (tilt * Math.PI) / 180;
                    const halfCone = (coneAngle * Math.PI) / 180 / 2;
                    const coneLen = isWalk ? 52 : 48;
                    const cx = isWalk ? 64 : 74;

                    // Cone polygon from camera centre
                    const ang1 = tiltR - halfCone;
                    const ang2 = tiltR + halfCone;
                    const x1 = cx + Math.sin(ang1) * coneLen;
                    const y1 = cy - Math.cos(ang1) * coneLen;
                    const x2 = cx + Math.sin(ang2) * coneLen;
                    const y2 = cy - Math.cos(ang2) * coneLen;

                    return (
                        <>
                            {/* FOV Cone */}
                            <polygon
                                points={`${cx},${cy} ${x1},${y1} ${x2},${y2}`}
                                fill={`${accent}55`}
                                stroke={`${accent}88`}
                                strokeWidth="0.8"
                            />
                            {/* Camera body */}
                            <rect
                                x={cx - 7} y={cy - 5}
                                width="14" height="10"
                                rx="2"
                                fill={accent}
                                transform={`rotate(${tilt}, ${cx}, ${cy})`}
                            />
                            <circle cx={cx + (isWalk ? 5 : 4)} cy={cy} r="3" fill="rgba(0,0,0,0.6)"
                                transform={`rotate(${tilt}, ${cx}, ${cy})`} />
                            {/* Height dot on ruler */}
                            <circle cx={148} cy={cy} r="3" fill={accent} />
                        </>
                    );
                })()}
            </svg>
        </div>
    );
};

/** Top View diagram — orthographic bird's eye indicator */
const TopViewDiagram: React.FC<{ accent: string }> = ({ accent }) => (
    <div style={{
        background: 'rgba(255,255,255,0.03)',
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
                    stroke="rgba(255,255,255,0.07)" strokeWidth="0.8" />
            ))}
            {[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map(i => (
                <line key={`v${i}`}
                    x1={100 + i * 16} y1="20" x2={100 + i * 16} y2="80"
                    stroke="rgba(255,255,255,0.07)" strokeWidth="0.8" />
            ))}
            {/* Camera looking down — a circle with an eye icon */}
            <circle cx="100" cy="50" r="22" fill={`${accent}28`} stroke={`${accent}88`} strokeWidth="1.5" />
            <circle cx="100" cy="50" r="8" fill={accent} />
            {/* Down arrow */}
            <line x1="100" y1="30" x2="100" y2="23" stroke={accent} strokeWidth="2" markerEnd="url(#arr)" />
            {/* Compass label */}
            <text x="100" y="19" fontSize="8" fill="rgba(255,255,255,0.5)" textAnchor="middle">TOP</text>
            <text x="100" y="92" fontSize="8" fill="rgba(255,255,255,0.3)" textAnchor="middle">Orthographic — no perspective distortion</text>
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
                    onClick={resetCamera}
                    title="Reset camera defaults"
                    style={{
                        background: 'none', border: 'none', cursor: 'pointer',
                        padding: 0, display: 'flex', color: 'rgba(255,255,255,0.4)',
                        transition: 'color 0.2s',
                    }}
                    onMouseEnter={e => (e.currentTarget.style.color = '#fff')}
                    onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.4)')}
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
                        <TopViewDiagram accent={t.accent} />

                        {/* Zoom / Clipping only relevant controls */}
                        <ClippingSlider
                            value={cameraClipping}
                            onChange={setCameraClipping}
                            rangeInputStyle={rangeInputStyle}
                            labelStyle={labelStyle}
                        />

                        <p style={{
                            fontSize: '10px',
                            color: 'rgba(255,255,255,0.3)',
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
                            accent={t.accent}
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
                        />

                        <ClippingSlider
                            value={cameraClipping}
                            onChange={setCameraClipping}
                            rangeInputStyle={rangeInputStyle}
                            labelStyle={labelStyle}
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
                            height={1600}         // locked to eye height
                            accent={t.accent}
                            showCorrection={false}
                            onTiltChange={setCameraTilt}
                            onHeightChange={() => { }} // locked, no-op
                            isWalk={true}
                        />

                        <FOVSlider
                            value={cameraFOV}
                            onChange={setCameraFOV}
                            rangeInputStyle={rangeInputStyle}
                            labelStyle={labelStyle}
                            min={40}
                            max={100}
                        />

                        <p style={{
                            fontSize: '10px',
                            color: 'rgba(255,255,255,0.3)',
                            margin: '4px 0 0',
                            lineHeight: 1.5,
                        }}>
                            WASD to move · Drag to look around<br />
                            Eye height locked to <strong style={{ color: t.accent }}>1600 mm</strong>
                        </p>
                    </>
                )}

            </div>
        </CollapsibleSection>
    );
});

CameraPropertiesSection.displayName = 'CameraPropertiesSection';
