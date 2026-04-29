import React from 'react';
import { useSceneStore } from '../../../../store/sceneStore';
import type { ThemeTokens } from '../theme';
import { SliderValueInput } from './SliderValueInput';

interface ExternalAreaPropertiesSectionProps {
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

export const ExternalAreaPropertiesSection: React.FC<ExternalAreaPropertiesSectionProps> = ({
    selectedId, t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valInputStyle, unitLabelStyle, unit
}) => {
    // Only subscribe to the specific external area
    const selection = useSceneStore(s => s.activeLayer.externalAreas[selectedId]);
    const updateExternalArea = useSceneStore(s => s.updateExternalArea);

    if (!selection) return null;

    return (
        <>
            <div style={rowStyle}>
                <label style={labelStyle}>Label</label>
                <input
                    type="text"
                    value={selection.properties.label}
                    onChange={(e) => updateExternalArea(selectedId, { properties: { label: e.target.value } } as any)}
                    style={{ flex: 1, padding: '6px 8px', fontSize: '11px', border: `1px solid ${t.inputBorder}`, borderRadius: '6px', outline: 'none', background: t.inputBg, color: t.floorItemText }}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Type</label>
                <select
                    className="zlendo-select"
                    value={selection.properties.type}
                    onChange={(e) => updateExternalArea(selectedId, { properties: { type: e.target.value as any } } as any)}
                >
                    <option value="patio">Patio</option>
                    <option value="balcony">Balcony</option>
                    <option value="corridor">Corridor</option>
                    <option value="room">Room</option>
                </select>
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Elevation</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="6000" step="50"
                        value={selection.properties.height?.length || 0}
                        onChange={(e) => updateExternalArea(selectedId, { properties: { height: { length: Number(e.target.value) } } } as any)}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.properties.height?.length || 0}
                    unit={unit}
                    onChange={(v) => updateExternalArea(selectedId, { properties: { height: { length: v } } } as any)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>

            <div style={{ height: '1px', background: `rgba(${t.accentRgb}, 0.1)`, margin: '14px 0' }} />
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <span style={{ fontSize: '10px', fontWeight: 700, color: t.labelColor, letterSpacing: '0.5px' }}>SURFACE</span>
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Color</label>
                <input
                    type="color"
                    value={selection.material?.color || '#8B9A46'}
                    onChange={(e) => updateExternalArea(selectedId, { material: { color: e.target.value } } as any)}
                    style={{ width: '36px', height: '24px', border: `1px solid ${t.colorSwatchBorder}`, borderRadius: '4px', padding: '0', cursor: 'pointer', background: 'none' }}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Thick</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="500" step="5"
                        value={selection.properties.thickness?.length ?? 20}
                        onChange={(e) => updateExternalArea(selectedId, { properties: { thickness: { length: Number(e.target.value) } } } as any)}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.properties.thickness?.length ?? 20}
                    unit={unit}
                    onChange={(v) => updateExternalArea(selectedId, { properties: { thickness: { length: v } } } as any)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>
        </>
    );
};
