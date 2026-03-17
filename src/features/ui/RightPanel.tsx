import React, { useState, type ReactNode } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useSceneStore } from '../../store/sceneStore';
import {
    Trash2, Settings, Layers, Info, Plus, Map, MousePointer2, Box as BoxIcon,
    ChevronRight, ChevronDown, ChevronLeft
} from 'lucide-react';
import { FurnitureCatalog } from './FurnitureCatalog';
import { type Unit, formatDimension } from '../../core/utils/units';

// ─── Light theme tokens ───
const lt = {
    panelBg: 'linear-gradient(180deg, #f7fbfb 0%, #f0f7f6 100%)',
    sectionBg: '#ffffff',
    sectionBorder: '1.5px solid rgba(41, 176, 161, 0.15)',
    sectionBoxShadow: '0 2px 8px rgba(0,0,0,0.04), 0 1px 3px rgba(41,176,161,0.08)',
    headerColor: '#1A6F67',
    border: 'rgba(41, 176, 161, 0.12)',
    inputBg: '#f3f7f7',
    inputBorder: '#d4e4e2',
    labelColor: '#6B7280',
    textMuted: '#9CA3AF',
    accent: '#29B0A1',
    accentRgb: '41, 176, 161',
    footerBg: '#f5f9f9',
    footerBorder: '#e2eeec',
    floorItemBgActive: 'rgba(41, 176, 161, 0.08)',
    floorItemBorderActive: '1px solid rgba(41, 176, 161, 0.3)',
    floorItemBg: '#f9fafb',
    floorItemBorder: '1px solid #e5e7eb',
    floorItemText: '#374151',
    floorItemSub: '#6B7280',
    sectionContentBg: 'rgba(255,255,255,0.6)',
    sectionContentBorder: 'rgba(41, 176, 161, 0.1)',
    dotColor: '#29B0A1',
    sliderTrack: '#d4e4e2',
    sliderThumb: '#29B0A1',
    colorSwatchBorder: '#d4e4e2',
    toggleBg: '#f3f4f6',
    toggleActiveBg: 'rgba(41, 176, 161, 0.12)',
    toggleActiveBorder: 'rgba(41, 176, 161, 0.35)',
    toggleActiveColor: '#29B0A1',
    toggleColor: '#6B7280',
    tabBg: 'rgba(41, 176, 161, 0.08)',
    tabActiveBg: '#29B0A1',
    tabActiveColor: '#ffffff',
    tabColor: '#6B7280',
};

// ─── Dark theme tokens ───
const dk = {
    panelBg: 'linear-gradient(180deg, rgba(10,17,32,0.99) 0%, rgba(14,22,33,0.97) 100%)',
    sectionBg: 'linear-gradient(135deg, rgba(17,25,39,0.98) 0%, rgba(13,20,33,0.95) 100%)',
    sectionBorder: '1.5px solid rgba(0, 229, 255, 0.1)',
    sectionBoxShadow: '0 2px 8px rgba(0,0,0,0.4), 0 1px 3px rgba(0,229,255,0.06)',
    headerColor: '#00bcd4',
    border: 'rgba(0, 229, 255, 0.1)',
    inputBg: '#0a1120',
    inputBorder: 'rgba(0, 229, 255, 0.18)',
    labelColor: '#8da0b2',
    textMuted: '#4a607a',
    accent: '#00e5ff',
    accentRgb: '0, 229, 255',
    footerBg: '#09121d',
    footerBorder: 'rgba(0,229,255,0.1)',
    floorItemBgActive: 'rgba(0, 229, 255, 0.08)',
    floorItemBorderActive: '1px solid rgba(0, 229, 255, 0.3)',
    floorItemBg: '#0a1120',
    floorItemBorder: '1px solid rgba(0, 229, 255, 0.1)',
    floorItemText: '#dde6f0',
    floorItemSub: '#8da0b2',
    sectionContentBg: 'rgba(10, 17, 32, 0.6)',
    sectionContentBorder: 'rgba(0, 229, 255, 0.08)',
    dotColor: '#00e5ff',
    sliderTrack: 'rgba(0, 229, 255, 0.18)',
    sliderThumb: '#00e5ff',
    colorSwatchBorder: 'rgba(0, 229, 255, 0.18)',
    toggleBg: '#0e1e2e',
    toggleActiveBg: 'rgba(0, 229, 255, 0.12)',
    toggleActiveBorder: 'rgba(0, 229, 255, 0.35)',
    toggleActiveColor: '#00e5ff',
    toggleColor: '#8da0b2',
    tabBg: 'rgba(0, 229, 255, 0.08)',
    tabActiveBg: '#00e5ff',
    tabActiveColor: '#0a1120',
    tabColor: '#8da0b2',
};

// ─── Collapsible Section ───
interface CollapsibleSectionProps {
    title: string;
    icon?: ReactNode;
    defaultOpen?: boolean;
    children: ReactNode;
    t: typeof dk;
}

const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
    title, icon, defaultOpen = false, children, t
}) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);

    return (
        <section
            style={{
                border: t.sectionBorder,
                borderRadius: '14px',
                background: t.sectionBg,
                marginBottom: 12,
                overflow: 'visible',
                boxShadow: t.sectionBoxShadow,
                transition: 'all 0.3s cubic-bezier(0.23, 1, 0.32, 1)',
                position: 'relative'
            }}
        >
            <button
                onClick={(e) => { e.stopPropagation(); setIsOpen(!isOpen); }}
                style={{
                    width: '100%',
                    background: 'transparent',
                    border: 'none',
                    padding: '14px 16px',
                    fontWeight: 700,
                    fontSize: '11.5px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    color: t.headerColor,
                    fontFamily: 'Nunito, "Segoe UI", Tahoma, Geneva, Verdana, sans-serif',
                    textTransform: 'uppercase',
                    letterSpacing: '0.6px'
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {icon}
                    <span>{title}</span>
                </div>
                {isOpen ? (
                    <ChevronDown
                        size={16}
                        style={{ color: t.accent, transition: 'transform 0.3s' }}
                    />
                ) : (
                    <ChevronDown
                        size={16}
                        style={{
                            color: t.labelColor,
                            transform: 'rotate(-90deg)',
                            transition: 'transform 0.3s'
                        }}
                    />
                )}
            </button>
            {isOpen && (
                <div
                    style={{
                        borderTop: `1px solid ${t.sectionContentBorder}`,
                        padding: '14px 16px',
                        background: t.sectionContentBg,
                        display: 'flex',
                        flexDirection: 'column',
                        width: '100%',
                        boxSizing: 'border-box'
                    }}
                >
                    {children}
                </div>
            )}
        </section>
    );
};

// ─── Main RightPanel Component ───
export const RightPanel: React.FC = () => {
    // ── UI Store: individual selectors to avoid re-renders on zoom/pan/unrelated changes ──
    const selectedId = useUIStore(s => s.selectedId);
    const selectedType = useUIStore(s => s.selectedType);
    const selectedFace = useUIStore(s => s.selectedFace);
    const gridVisible = useUIStore(s => s.gridVisible);
    const snapToGrid = useUIStore(s => s.snapToGrid);
    const toggleGrid = useUIStore(s => s.toggleGrid);
    const toggleSnapGrid = useUIStore(s => s.toggleSnapGrid);
    const defaultWallThickness = useUIStore(s => s.defaultWallThickness);
    const defaultWallHeight = useUIStore(s => s.defaultWallHeight);
    const defaultWallColor = useUIStore(s => s.defaultWallColor);
    const unit = useUIStore(s => s.unit);
    const setDefaultWallThickness = useUIStore(s => s.setDefaultWallThickness);
    const setDefaultWallHeight = useUIStore(s => s.setDefaultWallHeight);
    const setDefaultWallColor = useUIStore(s => s.setDefaultWallColor);
    const setUnit = useUIStore(s => s.setUnit);
    const select = useUIStore(s => s.select);
    const hideCeilingFromAbove = useUIStore(s => s.hideCeilingFromAbove);
    const toggleCeilingHideFromAbove = useUIStore(s => s.toggleCeilingHideFromAbove);
    const showFloorList = useUIStore(s => s.showFloorList);
    const toggleFloorList = useUIStore(s => s.toggleFloorList);
    const showFurnitureCatalog = useUIStore(s => s.showFurnitureCatalog);
    const toggleFurnitureCatalog = useUIStore(s => s.toggleFurnitureCatalog);
    const appTheme = useUIStore(s => s.theme);
    const rightPanelOpen = useUIStore(s => s.rightPanelOpen);
    const toggleRightPanel = useUIStore(s => s.toggleRightPanel);

    const t = appTheme === 'dark' ? dk : lt;

    // ── Scene Store: individual selectors to avoid re-renders on vertex drag/unrelated mutations ──
    const activeFloor = useSceneStore(s => s.activeFloor);
    const project = useSceneStore(s => s.project);
    const updateWall = useSceneStore(s => s.updateWall);
    const deleteWall = useSceneStore(s => s.deleteWall);
    const updateArea = useSceneStore(s => s.updateArea);
    const deleteArea = useSceneStore(s => s.deleteArea);
    const updateItem = useSceneStore(s => s.updateItem);
    const deleteItem = useSceneStore(s => s.deleteItem);
    const setActiveFloor = useSceneStore(s => s.setActiveFloor);
    const addFloor = useSceneStore(s => s.addFloor);

    const [applyBoth, setApplyBoth] = useState(true);

    const selection = selectedType && selectedId
        ? (['wall', 'face'].includes(selectedType) ? activeFloor.walls[selectedId]
            : selectedType === 'area' ? activeFloor.areas[selectedId]
                : selectedType === 'item' ? activeFloor.items[selectedId]
                    : null)
        : null;

    const handleDelete = () => {
        if (!selectedId || !selectedType) return;
        if (['wall', 'face'].includes(selectedType)) deleteWall(selectedId);
        if (selectedType === 'area') deleteArea(selectedId);
        if (selectedType === 'item') deleteItem(selectedId);
        useUIStore.getState().clearSelection();
    };

    // ─── Reusable styles ───
    const rowStyle: React.CSSProperties = {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        marginBottom: '10px'
    };

    const labelStyle: React.CSSProperties = {
        fontSize: '12px',
        color: t.labelColor,
        minWidth: '55px',
        fontWeight: 600
    };

    const inputWrapperStyle: React.CSSProperties = {
        flex: 1,
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        background: t.inputBg,
        borderRadius: '8px',
        padding: '6px 10px',
        border: `1px solid ${t.inputBorder}`,
        overflow: 'hidden'
    };

    const rangeInputStyle: React.CSSProperties = {
        flex: 1,
        minWidth: 0,
        accentColor: t.accent,
        height: '4px',
        width: '100%'
    };

    const valStyle: React.CSSProperties = {
        fontSize: '11.5px',
        color: t.accent,
        fontWeight: 700,
        width: '60px',
        flexShrink: 0,
        textAlign: 'right',
        whiteSpace: 'nowrap',
    };

    const PANEL_WIDTH = 290;

    return (
        <>
            {/* ── Slide Toggle Button (matches left panel style) ── */}
            <button
                onClick={toggleRightPanel}
                aria-label={rightPanelOpen ? 'Close properties panel' : 'Open properties panel'}
                className="right-panel-toggle-btn"
                style={{
                    position: 'absolute',
                    top: '50%',
                    right: rightPanelOpen ? PANEL_WIDTH : 0,
                    transform: 'translateY(-50%)',
                    zIndex: 1200,
                    width: 20,
                    height: 38,
                    borderRadius: '20px 0 0 20px',
                    border: appTheme === 'dark'
                        ? '1px solid rgba(0, 229, 255, 0.1)'
                        : '1px solid rgba(0, 0, 0, 0.06)',
                    borderRight: 'none',
                    background: appTheme === 'dark'
                        ? 'rgba(14, 22, 33, 0.9)'
                        : 'rgba(255, 255, 255, 0.34)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: appTheme === 'dark' ? '#8da0b2' : '#6B7280',
                    boxShadow: '-2px 0 8px rgba(0,0,0,0.08)',
                    transition: 'right 0.3s cubic-bezier(0.4, 0, 0.2, 1), background 0.2s, color 0.2s',
                    padding: 0,
                }}
                onMouseEnter={(e) => {
                    const btn = e.currentTarget as HTMLButtonElement;
                    btn.style.background = t.accent;
                    btn.style.color = 'white';
                }}
                onMouseLeave={(e) => {
                    const btn = e.currentTarget as HTMLButtonElement;
                    btn.style.background = appTheme === 'dark'
                        ? 'rgba(14, 22, 33, 0.9)'
                        : 'rgba(255, 255, 255, 0.34)';
                    btn.style.color = appTheme === 'dark' ? '#8da0b2' : '#6B7280';
                }}
            >
                {rightPanelOpen
                    ? <ChevronRight size={16} />
                    : <ChevronLeft size={16} />
                }
            </button>

            {/* ── Panel ── */}
            <aside
                className="right-panel-aside"
                style={{
                    position: 'absolute',
                    top: 56,
                    right: 0,
                    bottom: 0,
                    width: PANEL_WIDTH,
                    background: t.panelBg,
                    backdropFilter: 'blur(24px) saturate(180%)',
                    WebkitBackdropFilter: 'blur(24px) saturate(180%)',
                    borderLeft: t.sectionBorder,
                    overflow: 'hidden',
                    zIndex: 1100,
                    boxShadow: appTheme === 'dark'
                        ? '-8px 0 32px rgba(0,0,0,0.55), -4px 0 16px rgba(0,229,255,0.05)'
                        : '-8px 0 32px rgba(0,0,0,0.06), -4px 0 16px rgba(41,176,161,0.04)',
                    display: 'flex',
                    flexDirection: 'column',
                    transform: rightPanelOpen ? 'translateX(0)' : `translateX(${PANEL_WIDTH}px)`,
                    transition: 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                }}
            >
                <div
                    className="right-panel-scroll"
                    style={{
                        flex: 1,
                        overflowY: 'auto',
                        overflowX: 'hidden',
                        padding: '14px 12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 0
                    }}
                >
                    {/* ─────── VERTEX / SELECTION PROPERTIES ─────── */}
                    <CollapsibleSection
                        title={
                            selection
                                ? (selectedType === 'face'
                                    ? `FACE: ${selectedFace?.toUpperCase()}`
                                    : `${selectedType?.toUpperCase()} PROPERTIES`)
                                : 'VERTEX PROPERTIES'
                        }
                        icon={<Settings size={14} />}
                        defaultOpen={true}
                        t={t}
                    >
                        {selection ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                                    <span style={{
                                        fontSize: '10px', color: t.textMuted, fontFamily: 'monospace',
                                        background: t.inputBg, padding: '2px 6px', borderRadius: '4px',
                                        border: `1px solid ${t.inputBorder}`
                                    }}>
                                        ID: {selectedId?.slice(0, 8)}
                                    </span>
                                    <button
                                        onClick={handleDelete}
                                        style={{
                                            background: '#FEF2F2', color: '#EF4444', border: '1px solid #FECACA',
                                            padding: '4px 8px', borderRadius: '6px', fontSize: '10px', cursor: 'pointer',
                                            display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600
                                        }}
                                    >
                                        <Trash2 size={10} /> Delete
                                    </button>
                                </div>

                                {/* ── Wall Properties ── */}
                                {(selectedType === 'wall' || selectedType === 'face') && (
                                    <>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Thickness</label>
                                            <div style={inputWrapperStyle}>
                                                <input
                                                    type="range" min="10" max="500" step="5"
                                                    value={(selection as any).properties.thickness.length}
                                                    onChange={(e) => updateWall(selectedId!, { properties: { thickness: { length: Number(e.target.value) } } } as any)}
                                                    style={rangeInputStyle}
                                                />
                                            </div>
                                            <span style={valStyle}>
                                                {formatDimension((selection as any).properties.thickness.length, unit)}
                                            </span>
                                        </div>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Height</label>
                                            <div style={inputWrapperStyle}>
                                                <input
                                                    type="range" min="1000" max="6000" step="50"
                                                    value={(selection as any).properties.height.length}
                                                    onChange={(e) => updateWall(selectedId!, { properties: { height: { length: Number(e.target.value) } } } as any)}
                                                    style={rangeInputStyle}
                                                />
                                            </div>
                                            <span style={valStyle}>
                                                {formatDimension((selection as any).properties.height.length, unit)}
                                            </span>
                                        </div>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Align</label>
                                            <select
                                                className="zlendo-select"
                                                value={(selection as any).properties.alignment}
                                                onChange={(e) => updateWall(selectedId!, { properties: { alignment: e.target.value as any } } as any)}
                                            >
                                                <option value="center">Center</option>
                                                <option value="left">Left</option>
                                                <option value="right">Right</option>
                                            </select>
                                        </div>

                                        <div style={{ height: '1px', background: `rgba(${t.accentRgb}, 0.1)`, margin: '14px 0' }} />
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                                            <span style={{ fontSize: '10px', fontWeight: 700, color: t.labelColor, letterSpacing: '0.5px' }}>FINISH SETTINGS</span>
                                            <button
                                                className={`mini-toggle ${applyBoth ? 'active' : ''}`}
                                                onClick={() => setApplyBoth(!applyBoth)}
                                                style={{
                                                    background: applyBoth ? t.toggleActiveBg : t.toggleBg,
                                                    border: applyBoth ? `1px solid ${t.toggleActiveBorder}` : `1px solid ${t.inputBorder}`,
                                                    color: applyBoth ? t.toggleActiveColor : t.toggleColor,
                                                    fontSize: '9px', padding: '3px 8px', borderRadius: '12px', cursor: 'pointer',
                                                    display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 700
                                                }}
                                            >
                                                {applyBoth ? <BoxIcon size={10} /> : <MousePointer2 size={10} />}
                                                {applyBoth ? "BOTH SIDES" : "SINGLE SIDE"}
                                            </button>
                                        </div>

                                        {selectedType === 'wall' || applyBoth ? (() => {
                                            const handleColorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
                                                const w = activeFloor.walls[selectedId!];
                                                if (!w) return;
                                                updateWall(selectedId!, {
                                                    outer_properties: { material: { ...w.outer_properties.material, color: e.target.value } },
                                                    inner_properties: { material: { ...w.inner_properties.material, color: e.target.value } }
                                                } as any);
                                            };
                                            return (
                                                <div style={rowStyle}>
                                                    <label style={labelStyle}>Color</label>
                                                    <input
                                                        type="color"
                                                        value={(selection as any).outer_properties.material.color || '#ffffff'}
                                                        onChange={handleColorChange}
                                                        onInput={handleColorChange as any}
                                                        style={{ width: '100%', height: '28px', border: `1px solid ${t.colorSwatchBorder}`, borderRadius: '6px', padding: '0', cursor: 'pointer', background: 'none' }}
                                                    />
                                                </div>
                                            );
                                        })() : (
                                            <div style={rowStyle}>
                                                <label style={{ ...labelStyle, flex: 1 }}>{selectedFace === 'left' ? 'Outer Face' : 'Inner Face'}</label>
                                                <input
                                                    type="color"
                                                    value={selectedFace === 'left'
                                                        ? (selection as any).outer_properties.material.color
                                                        : (selection as any).inner_properties.material.color || '#ffffff'}
                                                    onChange={(e) => {
                                                        const w = activeFloor.walls[selectedId!];
                                                        if (!w) return;
                                                        if (selectedFace === 'left') {
                                                            updateWall(selectedId!, { outer_properties: { material: { ...w.outer_properties.material, color: e.target.value } } } as any);
                                                        } else {
                                                            updateWall(selectedId!, { inner_properties: { material: { ...w.inner_properties.material, color: e.target.value } } } as any);
                                                        }
                                                    }}
                                                    onInput={(e) => {
                                                        const w = activeFloor.walls[selectedId!];
                                                        if (!w) return;
                                                        const value = (e.target as HTMLInputElement).value;
                                                        if (selectedFace === 'left') {
                                                            updateWall(selectedId!, { outer_properties: { material: { ...w.outer_properties.material, color: value } } } as any);
                                                        } else {
                                                            updateWall(selectedId!, { inner_properties: { material: { ...w.inner_properties.material, color: value } } } as any);
                                                        }
                                                    }}
                                                    style={{ width: '36px', height: '24px', border: `1px solid ${t.colorSwatchBorder}`, borderRadius: '4px', padding: '0', cursor: 'pointer', background: 'none' }}
                                                />
                                                <button className="zlendo-btn" style={{ padding: '4px 8px', fontSize: '10px' }} onClick={() => select('wall', selectedId)}>All</button>
                                            </div>
                                        )}
                                    </>
                                )}

                                {/* ── Area Properties ── */}
                                {selectedType === 'area' && (
                                    <>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Label</label>
                                            <input
                                                type="text"
                                                value={(selection as any).properties.label}
                                                onChange={(e) => updateArea(selectedId!, { properties: { label: e.target.value } } as any)}
                                                style={{ flex: 1, padding: '6px 8px', fontSize: '11px', border: `1px solid ${t.inputBorder}`, borderRadius: '6px', outline: 'none', background: t.inputBg, color: t.floorItemText }}
                                            />
                                        </div>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Type</label>
                                            <select
                                                className="zlendo-select"
                                                value={(selection as any).properties.type}
                                                onChange={(e) => updateArea(selectedId!, { properties: { type: e.target.value as any } } as any)}
                                            >
                                                <option value="room">Living Room</option>
                                                <option value="corridor">Corridor</option>
                                                <option value="balcony">Balcony</option>
                                                <option value="patio">Patio</option>
                                            </select>
                                        </div>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Height</label>
                                            <div style={inputWrapperStyle}>
                                                <input
                                                    type="range" min="1000" max="6000" step="50"
                                                    value={(selection as any).properties.height.length}
                                                    onChange={(e) => updateArea(selectedId!, { properties: { height: { length: Number(e.target.value) } } } as any)}
                                                    style={rangeInputStyle}
                                                />
                                            </div>
                                            <span style={valStyle}>{formatDimension((selection as any).properties.height.length, unit)}</span>
                                        </div>

                                        <div style={{ height: '1px', background: `rgba(${t.accentRgb}, 0.1)`, margin: '14px 0' }} />
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                                            <span style={{ fontSize: '10px', fontWeight: 700, color: t.labelColor, letterSpacing: '0.5px' }}>FLOOR</span>
                                            <button
                                                onClick={() => updateArea(selectedId!, { floor_properties: { isvisible: !(selection as any).floor_properties.isvisible } } as any)}
                                                className={`zlendo-btn ${(selection as any).floor_properties.isvisible ? 'active' : ''}`}
                                                style={{ padding: '3px 8px', fontSize: '9px', borderRadius: '12px' }}
                                            >
                                                {(selection as any).floor_properties.isvisible ? 'VISIBLE' : 'HIDDEN'}
                                            </button>
                                        </div>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Color</label>
                                            <input
                                                type="color"
                                                value={(selection as any).floor_properties.material.color || '#ffffff'}
                                                onChange={(e) => updateArea(selectedId!, { floor_properties: { material: { color: e.target.value } } } as any)}
                                                style={{ width: '36px', height: '24px', border: `1px solid ${t.colorSwatchBorder}`, borderRadius: '4px', padding: '0', cursor: 'pointer', background: 'none' }}
                                            />
                                        </div>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Thick</label>
                                            <div style={inputWrapperStyle}>
                                                <input
                                                    type="range" min="0" max="500" step="5"
                                                    value={(selection as any).floor_properties.thickness}
                                                    onChange={(e) => updateArea(selectedId!, { floor_properties: { thickness: Number(e.target.value) } } as any)}
                                                    style={rangeInputStyle}
                                                />
                                            </div>
                                            <span style={valStyle}>{Math.round((selection as any).floor_properties.thickness)}mm</span>
                                        </div>

                                        <div style={{ height: '1px', background: `rgba(${t.accentRgb}, 0.1)`, margin: '14px 0' }} />
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                                            <span style={{ fontSize: '10px', fontWeight: 700, color: t.labelColor, letterSpacing: '0.5px' }}>CEILING</span>
                                            <button
                                                onClick={() => updateArea(selectedId!, { ceiling_properties: { isvisible: !(selection as any).ceiling_properties.isvisible } } as any)}
                                                className={`zlendo-btn ${(selection as any).ceiling_properties.isvisible ? 'active' : ''}`}
                                                style={{ padding: '3px 8px', fontSize: '9px', borderRadius: '12px' }}
                                            >
                                                {(selection as any).ceiling_properties.isvisible ? 'VISIBLE' : 'HIDDEN'}
                                            </button>
                                        </div>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Color</label>
                                            <input
                                                type="color"
                                                value={(selection as any).ceiling_properties.material.color || '#ffffff'}
                                                onChange={(e) => updateArea(selectedId!, { ceiling_properties: { material: { color: e.target.value } } } as any)}
                                                style={{ width: '36px', height: '24px', border: `1px solid ${t.colorSwatchBorder}`, borderRadius: '4px', padding: '0', cursor: 'pointer', background: 'none' }}
                                            />
                                        </div>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Thick</label>
                                            <div style={inputWrapperStyle}>
                                                <input
                                                    type="range" min="0" max="500" step="5"
                                                    value={(selection as any).ceiling_properties.thickness}
                                                    onChange={(e) => updateArea(selectedId!, { ceiling_properties: { thickness: Number(e.target.value) } } as any)}
                                                    style={rangeInputStyle}
                                                />
                                            </div>
                                            <span style={valStyle}>{Math.round((selection as any).ceiling_properties.thickness)}mm</span>
                                        </div>
                                    </>
                                )}

                                {/* ── Item Properties ── */}
                                {selectedType === 'item' && (
                                    <>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>ModelID</label>
                                            <span style={{ fontSize: '10px', background: t.inputBg, padding: '2px 6px', borderRadius: '4px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', color: t.floorItemText }}>
                                                {(selection as any).assetId}
                                            </span>
                                        </div>
                                        <div style={{ marginTop: '8px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                                <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>Wi</label>
                                                <input
                                                    type="number" value={(selection as any).properties?.width?.length ?? 1000}
                                                    onChange={(e) => updateItem(selectedId!, { properties: { ...((selection as any).properties || {}), width: { length: Number(e.target.value) } } })}
                                                    style={{ width: '100%', fontSize: '11px', padding: '4px 6px', border: `1px solid ${t.inputBorder}`, borderRadius: '4px', boxSizing: 'border-box', background: t.inputBg, color: t.floorItemText }}
                                                />
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                                <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>De</label>
                                                <input
                                                    type="number" value={(selection as any).properties?.depth?.length ?? 600}
                                                    onChange={(e) => updateItem(selectedId!, { properties: { ...((selection as any).properties || {}), depth: { length: Number(e.target.value) } } })}
                                                    style={{ width: '100%', fontSize: '11px', padding: '4px 6px', border: `1px solid ${t.inputBorder}`, borderRadius: '4px', boxSizing: 'border-box', background: t.inputBg, color: t.floorItemText }}
                                                />
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                                <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>He</label>
                                                <input
                                                    type="number" value={(selection as any).properties?.height?.length ?? 800}
                                                    onChange={(e) => updateItem(selectedId!, { properties: { ...((selection as any).properties || {}), height: { length: Number(e.target.value) } } })}
                                                    style={{ width: '100%', fontSize: '11px', padding: '4px 6px', border: `1px solid ${t.inputBorder}`, borderRadius: '4px', boxSizing: 'border-box', background: t.inputBg, color: t.floorItemText }}
                                                />
                                            </div>
                                        </div>

                                        <div style={{ height: '1px', background: `rgba(${t.accentRgb}, 0.1)`, margin: '14px 0' }} />
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Pos X</label>
                                            <div style={inputWrapperStyle}>
                                                <input
                                                    type="range" min="0" max="20000" step="10"
                                                    value={(selection as any).x}
                                                    onChange={(e) => updateItem(selectedId!, { x: Number(e.target.value) })}
                                                    style={rangeInputStyle}
                                                />
                                            </div>
                                            <span style={valStyle}>{formatDimension((selection as any).x, unit)}</span>
                                        </div>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Pos Y</label>
                                            <div style={inputWrapperStyle}>
                                                <input
                                                    type="range" min="0" max="20000" step="10"
                                                    value={(selection as any).y}
                                                    onChange={(e) => updateItem(selectedId!, { y: Number(e.target.value) })}
                                                    style={rangeInputStyle}
                                                />
                                            </div>
                                            <span style={valStyle}>{formatDimension((selection as any).y, unit)}</span>
                                        </div>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Alt</label>
                                            <div style={inputWrapperStyle}>
                                                <input
                                                    type="range" min="0" max="4000" step="10"
                                                    value={(selection as any).properties.altitude.length}
                                                    onChange={(e) => updateItem(selectedId!, { properties: { ...(selection as any).properties, altitude: { length: Number(e.target.value) } } })}
                                                    style={rangeInputStyle}
                                                />
                                            </div>
                                            <span style={valStyle}>{formatDimension((selection as any).properties.altitude.length, unit)}</span>
                                        </div>
                                        <div style={rowStyle}>
                                            <label style={labelStyle}>Rot</label>
                                            <div style={inputWrapperStyle}>
                                                <input
                                                    type="range" min="0" max={Math.PI * 2} step={0.01}
                                                    value={(selection as any).rotation}
                                                    onChange={(e) => updateItem(selectedId!, { rotation: Number(e.target.value) })}
                                                    style={rangeInputStyle}
                                                />
                                            </div>
                                            <span style={valStyle}>{Math.round(((selection as any).rotation * 180) / Math.PI)}°</span>
                                        </div>
                                    </>
                                )}
                            </div>
                        ) : (
                            /* ── Default: no selection ── */
                            <div style={{
                                display: 'flex', flexDirection: 'column', alignItems: 'center',
                                padding: '20px 12px', color: t.textMuted, textAlign: 'center', gap: '10px'
                            }}>
                                <div style={{
                                    width: 40, height: 40, borderRadius: '50%',
                                    border: `2px solid rgba(${t.accentRgb}, 0.2)`,
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                }}>
                                    <Info size={20} strokeWidth={1.5} color={t.textMuted} />
                                </div>
                                <p style={{ fontSize: '12px', margin: 0, lineHeight: 1.5 }}>
                                    Select a wall, area or furniture to edit properties
                                </p>
                            </div>
                        )}
                    </CollapsibleSection>

                    {/* ─────── FLOORS ─────── */}
                    <CollapsibleSection title="FLOORS" icon={<Layers size={14} />} defaultOpen={true} t={t}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <button
                                onClick={() => addFloor()}
                                style={{
                                    width: '100%', padding: '8px',
                                    background: `rgba(${t.accentRgb}, 0.08)`,
                                    color: t.accent,
                                    border: `1.5px solid rgba(${t.accentRgb}, 0.2)`,
                                    borderRadius: '8px', fontSize: '12px', fontWeight: 600,
                                    display: 'flex', justifyContent: 'center', alignItems: 'center',
                                    gap: '6px', cursor: 'pointer',
                                    transition: 'all 0.2s',
                                }}
                            >
                                <Plus size={14} /> Add Floor
                            </button>
                            {Object.values(project.floors).map(f => (
                                <div
                                    key={f.id}
                                    onClick={() => setActiveFloor(f.id)}
                                    style={{
                                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                        padding: '10px 12px', borderRadius: '8px', cursor: 'pointer',
                                        background: f.id === project.activeFloorId ? t.floorItemBgActive : t.floorItemBg,
                                        border: f.id === project.activeFloorId ? t.floorItemBorderActive : t.floorItemBorder,
                                        transition: 'all 0.2s',
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                        <div style={{
                                            width: '12px', height: '12px', borderRadius: '50%',
                                            background: f.id === project.activeFloorId ? t.accent : f.color,
                                            boxShadow: f.id === project.activeFloorId ? `0 0 8px rgba(${t.accentRgb}, 0.4)` : 'none',
                                        }} />
                                        <span style={{ fontSize: '13px', fontWeight: 600, color: t.floorItemText }}>{f.name}</span>
                                    </div>
                                    <span style={{ fontSize: '11px', color: t.floorItemSub }}>Elev {f.elevation}cm</span>
                                </div>
                            ))}
                        </div>
                    </CollapsibleSection>

                    {/* ─────── DEFAULT DESIGN ─────── */}
                    <CollapsibleSection title="DEFAULT DESIGN" icon={<Settings size={14} />} defaultOpen={true} t={t}>
                        <div style={rowStyle}>
                            <label style={labelStyle}>Thick</label>
                            <div style={inputWrapperStyle}>
                                <input
                                    type="range" min="50" max="500" step="5"
                                    value={defaultWallThickness}
                                    onChange={(e) => setDefaultWallThickness(Number(e.target.value))}
                                    style={rangeInputStyle}
                                />
                            </div>
                            <span style={valStyle}>{formatDimension(defaultWallThickness, unit)}</span>
                        </div>
                        <div style={rowStyle}>
                            <label style={labelStyle}>Height</label>
                            <div style={inputWrapperStyle}>
                                <input
                                    type="range" min="1000" max="6000" step="50"
                                    value={defaultWallHeight}
                                    onChange={(e) => setDefaultWallHeight(Number(e.target.value))}
                                    style={rangeInputStyle}
                                />
                            </div>
                            <span style={valStyle}>{formatDimension(defaultWallHeight, unit)}</span>
                        </div>
                        <div style={rowStyle}>
                            <label style={labelStyle}>Color</label>
                            <input
                                type="color"
                                value={defaultWallColor}
                                onChange={(e) => setDefaultWallColor(e.target.value)}
                                style={{
                                    width: '100%', height: '30px',
                                    border: `1px solid ${t.colorSwatchBorder}`,
                                    borderRadius: '6px', padding: '0', cursor: 'pointer', background: 'none'
                                }}
                            />
                        </div>
                    </CollapsibleSection>

                    {/* ─────── VIEW SETTINGS ─────── */}
                    <CollapsibleSection title="VIEW SETTINGS" icon={<Map size={14} />} defaultOpen={true} t={t}>
                        <div style={rowStyle}>
                            <label style={labelStyle}>Units</label>
                            <select
                                className="zlendo-select"
                                value={unit}
                                onChange={(e) => setUnit(e.target.value as Unit)}
                            >
                                <option value="mm">Millimeters</option>
                                <option value="cm">Centimeters</option>
                                <option value="m">Meters</option>
                                <option value="inch">Inches</option>
                                <option value="ft">Feet</option>
                            </select>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '10px' }}>
                            <button
                                className={`zlendo-btn ${gridVisible ? 'active' : ''}`}
                                onClick={toggleGrid}
                                style={{
                                    borderRadius: '8px', padding: '8px 12px', fontWeight: 600,
                                    fontSize: '12px',
                                }}
                            >
                                Grid
                            </button>
                            <button
                                className={`zlendo-btn ${snapToGrid ? 'active' : ''}`}
                                onClick={toggleSnapGrid}
                                style={{
                                    borderRadius: '8px', padding: '8px 12px', fontWeight: 600,
                                    fontSize: '12px',
                                }}
                            >
                                Snap
                            </button>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '8px', marginTop: '8px' }}>
                            <button className={`zlendo-btn ${useUIStore.getState().wallTransparency ? 'active' : ''}`} onClick={() => useUIStore.getState().toggleWallTransparency()}>Wall Transparency</button>
                            <button className={`zlendo-btn ${hideCeilingFromAbove ? 'active' : ''}`} onClick={toggleCeilingHideFromAbove}>Hide Ceilings Above</button>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '8px' }}>
                            <button className={`zlendo-btn ${showFloorList ? 'active' : ''}`} onClick={toggleFloorList}>Floors</button>
                            <button className={`zlendo-btn ${showFurnitureCatalog ? 'active' : ''}`} onClick={toggleFurnitureCatalog}>Models</button>
                        </div>
                    </CollapsibleSection>

                    {/* ─────── FURNITURE CATALOG ─────── */}
                    {showFurnitureCatalog && (
                        <div style={{ marginTop: '4px' }}>
                            <FurnitureCatalog />
                        </div>
                    )}
                </div>

                {/* ── Footer Statistics ── */}
                <div style={{
                    background: t.footerBg,
                    borderTop: `1px solid ${t.footerBorder}`,
                    padding: '10px 16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '11px',
                    fontWeight: 600,
                    color: t.labelColor,
                    flexShrink: 0,
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>Walls:</span>
                        <span style={{ color: t.accent }}>{Object.keys(activeFloor.walls).length}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>Rooms:</span>
                        <span style={{ color: t.accent }}>{Object.keys(activeFloor.areas).length}</span>
                    </div>
                </div>
            </aside>
        </>
    );
};
