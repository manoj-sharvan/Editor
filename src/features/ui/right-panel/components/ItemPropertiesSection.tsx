import React from 'react';
import { useSceneStore } from '../../../../store/sceneStore';
import type { ThemeTokens } from '../theme';
import { toDisplay, toInternal } from '../../../../core/utils/units';
import { SliderValueInput } from './SliderValueInput';

interface ItemPropertiesSectionProps {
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

export const ItemPropertiesSection: React.FC<ItemPropertiesSectionProps> = ({
    selectedId, t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valInputStyle, unitLabelStyle, unit
}) => {
    // Only subscribe to the specific item
    const selection = useSceneStore(s => s.activeLayer.items[selectedId]);
    const updateItem = useSceneStore(s => s.updateItem);

    if (!selection) return null;

    return (
        <>
            <div style={rowStyle}>
                <label style={labelStyle}>ModelID</label>
                <span style={{ fontSize: '10px', background: t.inputBg, padding: '2px 6px', borderRadius: '4px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', color: t.floorItemText }}>
                    {selection.assetId}
                </span>
            </div>
            <div style={{ marginTop: '8px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>Wi</label>
                    <input
                        type="number" value={parseFloat(toDisplay(selection.properties?.width?.length ?? 1000, unit).toFixed(2))}
                        onChange={(e) => updateItem(selectedId, { properties: { ...selection.properties, width: { length: toInternal(Number(e.target.value), unit) } } })}
                        style={{ width: '100%', fontSize: '11px', padding: '4px 6px', border: `1px solid ${t.inputBorder}`, borderRadius: '4px', boxSizing: 'border-box', background: t.inputBg, color: t.floorItemText }}
                    />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>De</label>
                    <input
                        type="number" value={parseFloat(toDisplay(selection.properties?.depth?.length ?? 600, unit).toFixed(2))}
                        onChange={(e) => updateItem(selectedId, { properties: { ...selection.properties, depth: { length: toInternal(Number(e.target.value), unit) } } })}
                        style={{ width: '100%', fontSize: '11px', padding: '4px 6px', border: `1px solid ${t.inputBorder}`, borderRadius: '4px', boxSizing: 'border-box', background: t.inputBg, color: t.floorItemText }}
                    />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>He</label>
                    <input
                        type="number" value={parseFloat(toDisplay(selection.properties?.height?.length ?? 800, unit).toFixed(2))}
                        onChange={(e) => updateItem(selectedId, { properties: { ...selection.properties, height: { length: toInternal(Number(e.target.value), unit) } } })}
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
                        value={selection.x}
                        onChange={(e) => updateItem(selectedId, { x: Number(e.target.value) })}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.x}
                    unit={unit}
                    onChange={(v) => updateItem(selectedId, { x: v })}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Pos Y</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="20000" step="10"
                        value={selection.y}
                        onChange={(e) => updateItem(selectedId, { y: Number(e.target.value) })}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.y}
                    unit={unit}
                    onChange={(v) => updateItem(selectedId, { y: v })}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Alt</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="4000" step="10"
                        value={selection.properties.altitude.length}
                        onChange={(e) => updateItem(selectedId, { properties: { ...selection.properties, altitude: { length: Number(e.target.value) } } })}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.properties.altitude.length}
                    unit={unit}
                    onChange={(v) => updateItem(selectedId, { properties: { ...selection.properties, altitude: { length: v } } })}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Rot</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max={Math.PI * 2} step={0.01}
                        value={selection.rotation}
                        onChange={(e) => updateItem(selectedId, { rotation: Number(e.target.value) })}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.rotation}
                    unit={unit}
                    onChange={(v) => updateItem(selectedId, { rotation: v })}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                    isRotation
                />
            </div>
        </>
    );
};
