import React, { useMemo, useState, useRef, useEffect } from 'react';
import { useUIStore } from '../../../store/uiStore';
import { useSceneStore } from '../../../store/sceneStore';
import { ZoomIn, ZoomOut, Eye, ChevronDown, Grid3x3, Layers } from 'lucide-react';
import { internalToDisplay, MIN_INTERNAL_ZOOM, MAX_INTERNAL_ZOOM } from '../../../core/utils/zoomScale';
import type { VisibilitySettings, PlacementMode } from '../../../store/uiStore';
import { formatArea } from '../../../core/utils/units';

// ─── Constants ───────────────────────────────────────────────────────────────
const ACCENT = '#29B0A1';
const ACCENT_BG = '#e6f7f5';
const ACCENT_HOVER = 'rgba(41, 176, 161, 0.08)';
// ─── Helpers ─────────────────────────────────────────────────────────────────
const getFloorDisplayName = (name: string): string => {
    if (name.includes('Ground')) return 'GF';
    if (name.includes('First')) return '1F';
    if (name.includes('Second')) return '2F';
    if (name.includes('Third')) return '3F';
    const match = name.match(/(\d+)/);
    if (match) return `${match[1]}F`;
    return name.substring(0, 2).toUpperCase();
};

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

const circleButtonStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#ffffff',
    borderRadius: '50%',
    boxShadow: '0 2px 10px rgba(0, 0, 0, 0.08)',
    width: '40px',
    height: '40px',
    zIndex: 1000,
    pointerEvents: 'auto',
    border: '1px solid #f3f4f6',
    cursor: 'pointer',
    color: ACCENT,
};

// ─── Sub-components ──────────────────────────────────────────────────────────

/** Floor selector popup with layer list & add buttons */
const FloorSelector: React.FC = () => {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const project = useSceneStore(s => s.project);
    const setActiveLayer = useSceneStore(s => s.setActiveLayer);
    const addLayer = useSceneStore(s => s.addLayer);
    const activeLayer = useSceneStore(s => s.activeLayer);

    const floorLabel = getFloorDisplayName(activeLayer.name);

    const layers = useMemo(() =>
        Object.values(project.layers).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
        [project.layers]
    );

    useEffect(() => {
        if (!open) return;
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    const handleAdd = () => {
        if (Object.keys(project.layers).length >= 3) {
            alert('Maximum of 3 floors allowed.');
            return;
        }
        addLayer();
        setOpen(false);
    };

    return (
        <div ref={ref} style={{ position: 'relative' }}>
            <div
                style={{
                    ...pillStyle,
                    padding: '6px 12px',
                    gap: '6px',
                    background: open ? ACCENT_HOVER : '#fff',
                }}
                onClick={() => setOpen(!open)}
            >
                <span style={{ fontSize: '12px', fontWeight: 700, color: ACCENT }}>{floorLabel}</span>
            </div>

            {open && (
                <div style={{
                    position: 'absolute',
                    bottom: 'calc(100% + 12px)',
                    left: 0,
                    width: '200px',
                    background: '#fff',
                    borderRadius: '12px',
                    boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
                    border: '1px solid rgba(0,0,0,0.06)',
                    zIndex: 2000,
                    padding: '12px',
                }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#6B7280', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        Floors
                    </div>
                    {layers.map(layer => (
                        <div
                            key={layer.id}
                            onClick={() => { setActiveLayer(layer.id); setOpen(false); }}
                            style={{
                                padding: '8px 12px',
                                borderRadius: '8px',
                                cursor: 'pointer',
                                fontSize: '13px',
                                fontWeight: layer.id === project.selectedLayer ? 700 : 500,
                                color: layer.id === project.selectedLayer ? ACCENT : '#374151',
                                background: layer.id === project.selectedLayer ? ACCENT_BG : 'transparent',
                                transition: 'background 0.15s',
                                marginBottom: '2px',
                            }}
                            onMouseEnter={e => { if (layer.id !== project.selectedLayer) (e.target as HTMLElement).style.background = '#f9fafb'; }}
                            onMouseLeave={e => { if (layer.id !== project.selectedLayer) (e.target as HTMLElement).style.background = 'transparent'; }}
                        >
                            {getFloorDisplayName(layer.name)} — {layer.name}
                        </div>
                    ))}
                    <div style={{ borderTop: '1px solid #f3f4f6', marginTop: '8px', paddingTop: '8px' }}>
                        <button
                            onClick={handleAdd}
                            disabled={Object.keys(project.layers).length >= 3}
                            style={{
                                width: '100%',
                                padding: '8px 12px',
                                borderRadius: '8px',
                                border: 'none',
                                background: ACCENT_BG,
                                color: ACCENT,
                                fontSize: '12px',
                                fontWeight: 600,
                                cursor: Object.keys(project.layers).length >= 3 ? 'not-allowed' : 'pointer',
                                opacity: Object.keys(project.layers).length >= 3 ? 0.5 : 1,
                            }}
                        >
                            + Add Floor
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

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
    const { zoom, setZoom, selectedId } = useUIStore();
    const isPanelVisible = !!selectedId;
    const controlRightOffset = isPanelVisible ? 280 + 32 : 76;

    const handleZoomIn = () => setZoom(zoom * 1.2);
    const handleZoomOut = () => setZoom(zoom / 1.2);

    const isZoomInDisabled = zoom >= MAX_INTERNAL_ZOOM;
    const isZoomOutDisabled = zoom <= MIN_INTERNAL_ZOOM;

    const zoomContainerStyle: React.CSSProperties = {
        position: 'absolute',
        bottom: '34px',
        right: `${controlRightOffset}px`,
        transition: 'right 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        display: 'flex',
        alignItems: 'center',
        background: '#ffffff',
        borderRadius: '24px',
        boxShadow: '0px 2px 8px rgba(0, 0, 0, 0.1)',
        padding: '2px 8px',
        zIndex: 1000,
        pointerEvents: 'auto',
        border: '1px solid #E5E7EB',
    };

    const zoomBtnStyle = (disabled: boolean): React.CSSProperties => ({
        background: 'transparent',
        border: 'none',
        color: disabled ? '#9CA3AF' : ACCENT,
        padding: '6px',
        cursor: disabled ? 'not-allowed' : 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'color 0.2s',
    });

    return (
        <>
            {/* ── Bottom Left Controls ── */}
            <div style={{ position: 'absolute', bottom: '34px', left: '84px', display: 'flex', gap: '8px', zIndex: 1000, pointerEvents: 'none', alignItems: 'center' }}>
                {/* Floor Selector + Visibility Eye */}
                <div style={{ ...pillStyle, gap: '4px', padding: '4px 6px 4px 4px' }}>
                    <FloorSelector />
                    <div style={{ width: '1px', height: '18px', background: '#e5e7eb' }} />
                    <VisibilityToggle />
                </div>

                {/* Total Area */}
                {/* <TotalAreaDisplay /> */}

                {/* Placement Mode */}
                <PlacementModeSelector />
            </div>


         

            <div style={{
                ...circleButtonStyle,
                position: 'absolute',
                bottom: '34px',
                right: '16px',
            }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <circle cx="12" cy="12" r="3" />
                </svg>
            </div>

            {/* ── Zoom Controls (Bottom Right Pill) ── */}
            <div style={zoomContainerStyle}>
                <button onClick={handleZoomOut} disabled={isZoomOutDisabled} style={zoomBtnStyle(isZoomOutDisabled)}>
                    <ZoomOut size={16} />
                </button>
                <div style={{
                    fontWeight: 600, fontSize: '11px', color: ACCENT,
                    minWidth: '40px', textAlign: 'center', fontFamily: 'Inter, sans-serif',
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
