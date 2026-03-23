import React, { useState, memo } from 'react';
import { Settings, Trash2, Box as BoxIcon, MousePointer2, Info } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { useSceneStore } from '../../../store/sceneStore';
import { useShallow } from 'zustand/react/shallow';
import { CollapsibleSection } from './CollapsibleSection';
import type { ThemeTokens } from './theme';
import { formatDimension } from '../../../core/utils/units';

interface SelectionPropertiesSectionProps {
    t: ThemeTokens;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    inputWrapperStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    valStyle: React.CSSProperties;
}

export const SelectionPropertiesSection: React.FC<SelectionPropertiesSectionProps> = memo(({
    t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valStyle
}) => {
    // Only subscribe to specific scalar values to prevent re-renders when other UI state changes
    const selectedId = useUIStore(s => s.selectedId);
    const selectedType = useUIStore(s => s.selectedType);
    const selectedFace = useUIStore(s => s.selectedFace);
    const unit = useUIStore(s => s.unit);
    const select = useUIStore(s => s.select);
    
    // We only need the specific selected object, not the whole activeLayer which changes frequently.
    // However, since we need to dynamically look up an item, we useShallow to pluck out *just* the current mapped collections
    // and rely on zustand's equality checks. For absolute best performance, we can construct the selection here:
    const selection = useSceneStore(useShallow(s => {
        if (!selectedType || !selectedId) return null;
        if (['wall', 'face'].includes(selectedType)) return s.activeLayer.lines[selectedId];
        if (selectedType === 'area') return s.activeLayer.areas[selectedId];
        if (selectedType === 'item') return s.activeLayer.items[selectedId];
        return null;
    }));

    const updateWall = useSceneStore(s => s.updateWall);
    const changeWallAlignment = useSceneStore(s => s.changeWallAlignment);
    const deleteWall = useSceneStore(s => s.deleteWall);
    const updateArea = useSceneStore(s => s.updateArea);
    const deleteArea = useSceneStore(s => s.deleteArea);
    const updateItem = useSceneStore(s => s.updateItem);
    const deleteItem = useSceneStore(s => s.deleteItem);

    const [applyBoth, setApplyBoth] = useState(true);

    const handleDelete = () => {
        if (!selectedId || !selectedType) return;
        if (['wall', 'face'].includes(selectedType)) deleteWall(selectedId);
        if (selectedType === 'area') deleteArea(selectedId);
        if (selectedType === 'item') deleteItem(selectedId);
        useUIStore.getState().clearSelection();
    };

    return (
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

                    {/* ── Line Properties ── */}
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
                                    onChange={(e) => changeWallAlignment(selectedId!, e.target.value as 'center' | 'left' | 'right')}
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
                                    const value = e.target.value;
                                    updateWall(selectedId!, {
                                        outer_properties: { material: { ...((selection as any).outer_properties.material), color: value } },
                                        inner_properties: { material: { ...((selection as any).inner_properties.material), color: value } }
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
                                            const value = e.target.value;
                                            if (selectedFace === 'left') {
                                                updateWall(selectedId!, { outer_properties: { material: { ...((selection as any).outer_properties.material), color: value } } } as any);
                                            } else {
                                                updateWall(selectedId!, { inner_properties: { material: { ...((selection as any).inner_properties.material), color: value } } } as any);
                                            }
                                        }}
                                        onInput={(e) => {
                                           const value = (e.target as HTMLInputElement).value;
                                            if (selectedFace === 'left') {
                                                updateWall(selectedId!, { outer_properties: { material: { ...((selection as any).outer_properties.material), color: value } } } as any);
                                            } else {
                                                updateWall(selectedId!, { inner_properties: { material: { ...((selection as any).inner_properties.material), color: value } } } as any);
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
    );
});
