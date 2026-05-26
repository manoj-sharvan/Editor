import React from 'react';
import { useSceneStore } from '../../../../store/sceneStore';
import type { ThemeTokens } from '../theme';
import { SliderValueInput } from './SliderValueInput';


interface AreaPropertiesSectionProps {
    selectedId: string;
    t: ThemeTokens;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    inputWrapperStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    valInputStyle: React.CSSProperties;
    unitLabelStyle: React.CSSProperties;
    unit: any;
}

export const AreaPropertiesSection: React.FC<AreaPropertiesSectionProps> = ({
    selectedId, t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valInputStyle, unitLabelStyle, unit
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
                <label style={labelStyle}>Thick</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="500" step="5"
                        value={selection.floor_properties?.thickness ?? 0}
                        onChange={(e) => updateArea(selectedId, { floor_properties: { thickness: Number(e.target.value) } } as any)}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.floor_properties?.thickness ?? 0}
                    unit={unit}
                    onChange={(v) => updateArea(selectedId, { floor_properties: { thickness: v } } as any)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Material</label>
                <select
                    className="zlendo-select"
                    value={selection.floor_properties?.materialType || 'none'}
                    onChange={(e) => updateArea(selectedId, { floor_properties: { materialType: e.target.value as any } } as any)}
                >
                    <option value="none">Solid/None</option>
                    <option value="concrete">Concrete</option>
                    <option value="wood">Wood</option>
                    <option value="brick">Brick</option>
                    <option value="stone">Stone</option>
                    <option value="tile">Tile</option>
                </select>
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
                <label style={labelStyle}>Height</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="1000" max="6000" step="50"
                        value={selection.properties.height?.length || 0}
                        onChange={(e) => updateArea(selectedId, { properties: { height: { length: Number(e.target.value) } } } as any)}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.properties.height?.length || 0}
                    unit={unit}
                    onChange={(v) => updateArea(selectedId, { properties: { height: { length: v } } } as any)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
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
                <SliderValueInput
                    value={selection.ceiling_properties?.thickness ?? 0}
                    unit={unit}
                    onChange={(v) => updateArea(selectedId, { ceiling_properties: { thickness: v } } as any)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Material</label>
                <select
                    className="zlendo-select"
                    value={selection.ceiling_properties?.materialType || 'none'}
                    onChange={(e) => updateArea(selectedId, { ceiling_properties: { materialType: e.target.value as any } } as any)}
                >
                    <option value="none">Solid/None</option>
                    <option value="concrete">Concrete</option>
                    <option value="wood">Wood</option>
                    <option value="brick">Brick</option>
                    <option value="stone">Stone</option>
                    <option value="tile">Tile</option>
                </select>
            </div>
        </>
    );
};
