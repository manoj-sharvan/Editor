import React, { useCallback } from 'react';
import { useSceneStore } from '../../../../store/sceneStore';
import type { ThemeTokens } from '../theme';
import { toDisplay, toInternal } from '../../../../core/utils/units';
import { SliderValueInput } from './SliderValueInput';

interface HolePropertiesSectionProps {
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

export const HolePropertiesSection: React.FC<HolePropertiesSectionProps> = ({
    selectedId, t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valInputStyle, unitLabelStyle, unit
}) => {
    // Only subscribe to the specific hole
    const selection = useSceneStore(s => s.activeLayer.holes[selectedId]);
    const updateHole = useSceneStore(s => s.updateHole);
    const setMainDoor = useSceneStore(s => s.setMainDoor);

    const handleMainDoorChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
        setMainDoor(selectedId, e.target.value === 'yes');
    }, [setMainDoor, selectedId]);

    if (!selection) return null;

    const isDoor = selection.type === 'door' || selection.type === 'sliding';
    const isMaindoor = !!selection.is_maindoor;

    return (
        <>
            <div style={rowStyle}>
                <label style={labelStyle}>ModelID</label>
                <span style={{ fontSize: '10px', background: t.inputBg, padding: '2px 6px', borderRadius: '4px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', color: t.floorItemText }}>
                    {(selection as any).assetId || 'Default'}
                </span>
            </div>
            <div style={{ marginTop: '8px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>Wi</label>
                    <input
                        type="number" value={parseFloat(toDisplay(selection.properties?.width?.length ?? 900, unit).toFixed(2))}
                        onChange={(e) => updateHole(selectedId, { properties: { ...selection.properties, width: { length: toInternal(Number(e.target.value), unit) } } })}
                        style={{ width: '100%', fontSize: '11px', padding: '4px 6px', border: `1px solid ${t.inputBorder}`, borderRadius: '4px', boxSizing: 'border-box', background: t.inputBg, color: t.floorItemText }}
                    />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>Thick</label>
                    <input
                        type="number" value={parseFloat(toDisplay(selection.properties?.thickness?.length ?? 200, unit).toFixed(2))}
                        onChange={(e) => updateHole(selectedId, { properties: { ...selection.properties, thickness: { length: toInternal(Number(e.target.value), unit) } } })}
                        style={{ width: '100%', fontSize: '11px', padding: '4px 6px', border: `1px solid ${t.inputBorder}`, borderRadius: '4px', boxSizing: 'border-box', background: t.inputBg, color: t.floorItemText }}
                    />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>He</label>
                    <input
                        type="number" value={parseFloat(toDisplay(selection.properties?.height?.length ?? 2100, unit).toFixed(2))}
                        onChange={(e) => updateHole(selectedId, { properties: { ...selection.properties, height: { length: toInternal(Number(e.target.value), unit) } } })}
                        style={{ width: '100%', fontSize: '11px', padding: '4px 6px', border: `1px solid ${t.inputBorder}`, borderRadius: '4px', boxSizing: 'border-box', background: t.inputBg, color: t.floorItemText }}
                    />
                </div>
            </div>

            <div style={{ height: '1px', background: `rgba(${t.accentRgb}, 0.1)`, margin: '14px 0' }} />
            
            <div style={rowStyle}>
                <label style={labelStyle}>Offset</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="10000" step="1"
                        value={selection.offset}
                        onChange={(e) => updateHole(selectedId, { offset: Number(e.target.value) })}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.offset}
                    unit={unit}
                    onChange={(v) => updateHole(selectedId, { offset: v })}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Alt</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="4000" step="10"
                        value={selection.properties.altitude?.length ?? 0}
                        onChange={(e) => updateHole(selectedId, { properties: { ...selection.properties, altitude: { length: Number(e.target.value) } } })}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.properties.altitude?.length ?? 0}
                    unit={unit}
                    onChange={(v) => updateHole(selectedId, { properties: { ...selection.properties, altitude: { length: v } } })}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>

            {isDoor && (
                <>
                    <div style={{ height: '1px', background: `rgba(${t.accentRgb}, 0.1)`, margin: '14px 0' }} />
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: t.accent, letterSpacing: '0.3px' }}>
                            Main Door Entrance
                        </label>
                    </div>
                    <div style={{ marginTop: '8px' }}>
                        <select
                            value={isMaindoor ? 'yes' : 'no'}
                            onChange={handleMainDoorChange}
                            style={{
                                width: '100%',
                                padding: '8px 12px',
                                fontSize: '13px',
                                fontWeight: 600,
                                border: `2px solid ${isMaindoor ? '#00b894' : '#d63031'}`,
                                borderRadius: '8px',
                                backgroundColor: isMaindoor ? '#e8faf6' : '#fff5f5',
                                color: isMaindoor ? '#00b894' : '#d63031',
                                cursor: 'pointer',
                                outline: 'none',
                                appearance: 'auto',
                            }}
                        >
                            <option value="yes">Yes</option>
                            <option value="no">No</option>
                        </select>
                    </div>
                </>
            )}
        </>
    );
};
