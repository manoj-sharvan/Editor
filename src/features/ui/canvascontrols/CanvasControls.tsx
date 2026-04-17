import React, { useMemo, useState, useRef, useEffect } from 'react';
import { useUIStore } from '../../../store/uiStore';
import { useSceneStore } from '../../../store/sceneStore';
import { ZoomIn, ZoomOut, Eye, ChevronDown, Grid3x3, Layers } from 'lucide-react';
import { useTheme } from '@mui/material';
import { internalToDisplay, MIN_INTERNAL_ZOOM, MAX_INTERNAL_ZOOM } from '../../../core/utils/zoomScale';
import type { VisibilitySettings, PlacementMode } from '../../../store/uiStore';
import { formatArea } from '../../../core/utils/units';
import { FloorPlanManager } from '../floor-panel';

// ─── Constants ───────────────────────────────────────────────────────────────
const ACCENT = '#29B0A1';
const ACCENT_BG = '#e6f7f5';
// const ACCENT_HOVER = 'rgba(41, 176, 161, 0.08)';
// ─── Helpers ─────────────────────────────────────────────────────────────────

// ─── Styles ──────────────────────────────────────────────────────────────────
const pillStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    background: '#ffffff',
    borderRadius: '24px',
    boxShadow: '0 2px 10px rgba(0, 0, 0, 0.08)',
    padding: '6px 16px',
    pointerEvents: 'auto',
    border: '1px solid #f3f4f6',
    cursor: 'pointer',
    gap: '8px',
};

// ─── Sub-components ──────────────────────────────────────────────────────────

/** Eye icon — Visibility popover */
const VisibilityToggle: React.FC = () => {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const visibilitySettings = useUIStore(s => s.visibilitySettings);
    const toggleVisibility = useUIStore(s => s.toggleVisibility);

    useEffect(() => {
        if (!open) return;
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    const items: { key: keyof VisibilitySettings; label: string }[] = [
        { key: 'floor', label: 'Floor' },
        { key: 'ceiling', label: 'Ceiling' },
        { key: 'wall', label: 'Wall' },
        { key: 'furniture', label: 'Furniture' },
        { key: 'dimensions', label: 'Dimensions' },
    ];

    return (
        <div ref={ref} style={{ position: 'relative' }}>
            <div
                onClick={() => setOpen(!open)}
                style={{
                    color: ACCENT,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: open ? ACCENT_BG : 'transparent',
                    borderRadius: '50%',
                    width: '28px',
                    height: '28px',
                    cursor: 'pointer',
                    transition: 'background 0.2s',
                }}
            >
                <Eye size={16} />
            </div>

            {open && (
                <div style={{
                    position: 'absolute',
                    bottom: 'calc(100% + 12px)',
                    left: '-8px',
                    width: '180px',
                    background: '#fff',
                    borderRadius: '12px',
                    boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
                    border: '1px solid rgba(0,0,0,0.06)',
                    zIndex: 2000,
                    padding: '12px',
                }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#6B7280', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        Show / Hide
                    </div>
                    {items.map(item => (
                        <label
                            key={item.key}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '6px 4px',
                                cursor: 'pointer',
                                fontSize: '13px',
                                fontWeight: 500,
                                color: '#374151',
                            }}
                        >
                            <input
                                type="checkbox"
                                checked={visibilitySettings[item.key]}
                                onChange={() => toggleVisibility(item.key)}
                                style={{ accentColor: ACCENT, width: '14px', height: '14px' }}
                            />
                            {item.label}
                        </label>
                    ))}
                </div>
            )}
        </div>
    );
};

type TotalAreaDisplayProps = {
    labelOnly?: boolean;
};

export const TotalAreaDisplay: React.FC<TotalAreaDisplayProps> = ({ labelOnly = false }) => {
    const activeLayer = useSceneStore(s => s.activeLayer);
    const unit = useUIStore(s => s.unit);

    const totalAreaMm2 = useMemo(() => {
        if (!activeLayer) return 0;

        const { areas, vertices } = activeLayer;
        let total = 0;

        Object.values(areas).forEach(area => {
            if (!area.vertices || area.vertices.length < 3) return;

            const pts = area.vertices
                .map(vId => vertices[vId])
                .filter(Boolean);

            if (pts.length < 3) return;

            // Shoelace formula (mm²)
            let a = 0;
            for (let i = 0; i < pts.length; i++) {
                const j = (i + 1) % pts.length;
                a += pts[i].x * pts[j].y;
                a -= pts[j].x * pts[i].y;
            }

            total += Math.abs(a) / 2;
        });

        return total;
    }, [activeLayer?.areas, activeLayer?.vertices]);

    const formattedArea = formatArea(totalAreaMm2, unit);
    const spaceIdx = formattedArea.lastIndexOf(' ');
    const areaValue = spaceIdx !== -1 ? formattedArea.substring(0, spaceIdx) : formattedArea;
    const areaUnit = spaceIdx !== -1 ? formattedArea.substring(spaceIdx + 1) : '';

    if (labelOnly) {
        return (
            <>

                <span style={{ fontSize: '11px', fontWeight: 500, color: '#6B7280' }}>
                    Buildup Area :
                </span>
                <span style={{ fontSize: '10px', fontWeight: 600, color: ACCENT }}>
                    {areaValue}
                </span>
                <span style={{ fontSize: '11px', fontWeight: 500, color: '#6B7280' }}>
                    {' ' + areaUnit}
                </span>
            </>
        );
    }

    return (
        <div style={{ ...pillStyle, padding: '6px 14px', cursor: 'default' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: ACCENT }}>
                {areaValue}
            </span>
            <span style={{ fontSize: '11px', fontWeight: 500, color: '#6B7280' }}>
                {' ' + areaUnit}
            </span>
        </div>
    );
};

/** Placement mode dropdown (Floor / Ceiling) */
const PlacementModeSelector: React.FC = () => {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const placementMode = useUIStore(s => s.placementMode);
    const setPlacementMode = useUIStore(s => s.setPlacementMode);

    useEffect(() => {
        if (!open) return;
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    const options: { value: PlacementMode; label: string; icon: React.ReactNode }[] = [
        { value: 'FLOOR', label: 'Floor', icon: <Grid3x3 size={14} /> },
        { value: 'CEILING', label: 'Ceiling', icon: <Layers size={14} style={{ transform: 'rotate(180deg)' }} /> },
    ];

    const current = options.find(o => o.value === placementMode)!;

    return (
        <div ref={ref} style={{ position: 'relative' }}>
            <div style={{ ...pillStyle, padding: '6px 12px', gap: '6px' }} onClick={() => setOpen(!open)}>
                <span style={{ color: ACCENT, display: 'flex', alignItems: 'center' }}>{current.icon}</span>
                <span style={{ fontSize: '12px', fontWeight: 600, color: ACCENT }}>{current.label}</span>
                <ChevronDown size={14} color="#6B7280" />
            </div>

            {open && (
                <div style={{
                    position: 'absolute',
                    bottom: 'calc(100% + 8px)',
                    left: 0,
                    width: '140px',
                    background: '#fff',
                    borderRadius: '10px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                    border: '1px solid rgba(0,0,0,0.06)',
                    zIndex: 2000,
                    padding: '4px',
                    pointerEvents: 'auto',
                }}>
                    {options.map(opt => (
                        <div
                            key={opt.value}
                            onClick={() => { setPlacementMode(opt.value); setOpen(false); }}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '8px 12px',
                                borderRadius: '8px',
                                cursor: 'pointer',
                                fontSize: '13px',
                                fontWeight: opt.value === placementMode ? 600 : 500,
                                color: opt.value === placementMode ? ACCENT : '#374151',
                                background: opt.value === placementMode ? ACCENT_BG : 'transparent',
                                transition: 'background 0.15s',
                            }}
                            onMouseEnter={e => { if (opt.value !== placementMode) (e.target as HTMLElement).style.background = '#f9fafb'; }}
                            onMouseLeave={e => { if (opt.value !== placementMode) (e.target as HTMLElement).style.background = 'transparent'; }}
                        >
                            <span style={{ color: ACCENT, display: 'flex' }}>{opt.icon}</span>
                            {opt.label}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

// ─── Main Component ──────────────────────────────────────────────────────────
export const CanvasControls: React.FC = () => {
    const theme = useTheme();
    const isDark = theme.palette.mode === 'dark';

    const {
        zoom, setZoom,
        rightPanelOpen,
        leftPanelOpen,
        viewMode,
        interactionMode3D
    } = useUIStore();

    const RIGHT_PANEL_WIDTH = 290;
    const LEFT_TOOLBAR_WIDTH = 64;
    const LEFT_PANEL_WIDTH = 300;

    // Calculate right offset for zoom controls
    const controlRightOffset = rightPanelOpen ? RIGHT_PANEL_WIDTH + 16 : 16;

    // Left Side Logic
    const isLeftDrawerOpen = (leftPanelOpen) && (viewMode === '3d' && (interactionMode3D === 'WALK' || interactionMode3D === 'RENDER'));
    const controlLeftOffset = isLeftDrawerOpen ? LEFT_PANEL_WIDTH + 16 : LEFT_TOOLBAR_WIDTH + 16;

    const handleZoomIn = () => setZoom(zoom * 1.2);
    const handleZoomOut = () => setZoom(zoom / 1.2);

    const isZoomInDisabled = zoom >= MAX_INTERNAL_ZOOM;
    const isZoomOutDisabled = zoom <= MIN_INTERNAL_ZOOM;

    const zoomContainerStyle: React.CSSProperties = {
        position: 'absolute',
        bottom: '10px',
        right: `${controlRightOffset}px`,
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        display: 'flex',
        alignItems: 'center',
        background: isDark ? 'rgba(14, 22, 33, 0.9)' : '#ffffff',
        borderRadius: '24px',
        boxShadow: isDark ? '0 4px 16px rgba(0,0,0,0.5)' : '0px 2px 8px rgba(0, 0, 0, 0.1)',
        padding: '2px 8px',
        zIndex: 1000,
        pointerEvents: 'auto',
        border: isDark ? '1px solid rgba(0,229,255,0.1)' : '1px solid #E5E7EB',
    };

    const zoomBtnStyle = (disabled: boolean): React.CSSProperties => ({
        background: 'transparent',
        border: 'none',
        color: disabled ? (isDark ? '#4a607a' : '#9CA3AF') : ACCENT,
        padding: '6px',
        cursor: disabled ? 'not-allowed' : 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'color 0.2s',
    });

    const pillContainerStyle: React.CSSProperties = {
        position: 'absolute',
        bottom: '10px',
        left: `${controlLeftOffset}px`,
        display: 'flex',
        gap: '8px',
        zIndex: 1000,
        pointerEvents: 'none',
        alignItems: 'center',
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    };

    const activePillStyle: React.CSSProperties = {
        ...pillStyle,
        background: isDark ? 'rgba(14, 22, 33, 0.9)' : '#ffffff',
        border: isDark ? '1px solid rgba(0,229,255,0.1)' : '1px solid #f3f4f6',
        boxShadow: isDark ? '0 4px 16px rgba(0,0,0,0.5)' : '0 2px 10px rgba(0, 0, 0, 0.08)',
    };

    return (
        <>
            {/* ── Bottom Left Controls ── */}
            <div style={pillContainerStyle}>
                {/* Floor Selector + Visibility Eye */}
                <div style={{ ...activePillStyle, gap: '4px', padding: '4px 6px 4px 4px' }}>
                    <FloorPlanManager variant="bottom" />
                    <div style={{ width: '1px', height: '18px', background: isDark ? 'rgba(0,229,255,0.1)' : '#e5e7eb' }} />
                    <VisibilityToggle />
                </div>

                {/* Placement Mode */}
                <PlacementModeSelector />
            </div>



            {/* ── Zoom Controls (Bottom Right Pill) ── */}
            <div style={zoomContainerStyle}>
                <button onClick={handleZoomOut} disabled={isZoomOutDisabled} style={zoomBtnStyle(isZoomOutDisabled)}>
                    <ZoomOut size={16} />
                </button>
                <div style={{
                    fontWeight: 700, fontSize: '12px', color: isDark ? '#00e5ff' : ACCENT,
                    minWidth: '42px', textAlign: 'center', fontFamily: 'Nunito, sans-serif',
                }}>
                    {internalToDisplay(zoom)}%
                </div>
                <button onClick={handleZoomIn} disabled={isZoomInDisabled} style={zoomBtnStyle(isZoomInDisabled)}>
                    <ZoomIn size={16} />
                </button>
            </div>
        </>
    );
};
