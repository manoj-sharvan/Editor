import React from 'react';
import { useSceneStore } from '../../../../store/sceneStore';
import type { ThemeTokens } from '../theme';
import { formatDimension } from '../../../../core/utils/units';

const toColorInputValue = (color?: string) => `#${(color || 'ffffff').replace('#', '')}`;
const toStoredColorValue = (color: string) => color.startsWith('#') ? color : `#${color}`;

interface AreaPropertiesSectionProps {
    selectedId: string;
    t: ThemeTokens;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    inputWrapperStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    valStyle: React.CSSProperties;
    unit: any;
}

export const AreaPropertiesSection: React.FC<AreaPropertiesSectionProps> = ({
    selectedId, t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valStyle, unit
}) => {
    // Only subscribe to the specific area
    const selection = useSceneStore(s => s.activeLayer.areas[selectedId]);
    const updateArea = useSceneStore(s => s.updateArea);

    if (!selection) return null;

    return (
        <>
            <div style={rowStyle}>
                <label style={labelStyle}>Label</label>
                <input
                    type="text"
                    value={selection.properties.label}
                    onChange={(e) => updateArea(selectedId, { properties: { label: e.target.value } } as any)}
                    style={{ flex: 1, padding: '6px 8px', fontSize: '11px', border: `1px solid ${t.inputBorder}`, borderRadius: '6px', outline: 'none', background: t.inputBg, color: t.floorItemText }}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Type</label>
                <select
                    className="zlendo-select"
                    value={selection.properties.type}
                    onChange={(e) => updateArea(selectedId, { properties: { type: e.target.value as any } } as any)}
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
                        value={selection.properties.height?.length || 0}
                        onChange={(e) => updateArea(selectedId, { properties: { height: { length: Number(e.target.value) } } } as any)}
                        style={rangeInputStyle}
                    />
                </div>
                <span style={valStyle}>{formatDimension(selection.properties.height?.length || 0, unit)}</span>
            </div>

            <div style={{ height: '1px', background: `rgba(${t.accentRgb}, 0.1)`, margin: '14px 0' }} />
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <span style={{ fontSize: '10px', fontWeight: 700, color: t.labelColor, letterSpacing: '0.5px' }}>FLOOR</span>
                <button
                    onClick={() => updateArea(selectedId, { floor_properties: { isvisible: !selection.floor_properties?.isvisible } } as any)}
                    className={`zlendo-btn ${selection.floor_properties?.isvisible ? 'active' : ''}`}
                    style={{ padding: '3px 8px', fontSize: '9px', borderRadius: '12px' }}
                >
                    {selection.floor_properties?.isvisible ? 'VISIBLE' : 'HIDDEN'}
                </button>
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Color</label>
                <input
                    type="color"
                    value={toColorInputValue(selection.floor_properties?.material?.color)}
                    onChange={(e) => updateArea(selectedId, { floor_properties: { material: { color: toStoredColorValue(e.target.value) } } } as any)}
                    style={{ width: '36px', height: '24px', border: `1px solid ${t.colorSwatchBorder}`, borderRadius: '4px', padding: '0', cursor: 'pointer', background: 'none' }}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Thick</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="500" step="5"
                        value={selection.floor_properties?.thickness ?? 0}
                        onChange={(e) => updateArea(selectedId, { floor_properties: { thickness: Number(e.target.value) } } as any)}
                        style={rangeInputStyle}
                    />
                </div>
                <span style={valStyle}>{formatDimension(selection.floor_properties?.thickness ?? 0, unit)}</span>
            </div>

            <div style={{ height: '1px', background: `rgba(${t.accentRgb}, 0.1)`, margin: '14px 0' }} />
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <span style={{ fontSize: '10px', fontWeight: 700, color: t.labelColor, letterSpacing: '0.5px' }}>CEILING</span>
                <button
                    onClick={() => updateArea(selectedId, { ceiling_properties: { isvisible: !selection.ceiling_properties?.isvisible } } as any)}
                    className={`zlendo-btn ${selection.ceiling_properties?.isvisible ? 'active' : ''}`}
                    style={{ padding: '3px 8px', fontSize: '9px', borderRadius: '12px' }}
                >
                    {selection.ceiling_properties?.isvisible ? 'VISIBLE' : 'HIDDEN'}
                </button>
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Color</label>
                <input
                    type="color"
                    value={toColorInputValue(selection.ceiling_properties?.material?.color)}
                    onChange={(e) => updateArea(selectedId, { ceiling_properties: { material: { color: toStoredColorValue(e.target.value) } } } as any)}
                    style={{ width: '36px', height: '24px', border: `1px solid ${t.colorSwatchBorder}`, borderRadius: '4px', padding: '0', cursor: 'pointer', background: 'none' }}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Thick</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="500" step="5"
                        value={selection.ceiling_properties?.thickness ?? 0}
                        onChange={(e) => updateArea(selectedId, { ceiling_properties: { thickness: Number(e.target.value) } } as any)}
                        style={rangeInputStyle}
                    />
                </div>
                <span style={valStyle}>{formatDimension(selection.ceiling_properties?.thickness ?? 0, unit)}</span>
            </div>
        </>
    );
};
