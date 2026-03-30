import React from 'react';
import { useSceneStore } from '../../../../store/sceneStore';
import type { ThemeTokens } from '../theme';
import { formatDimension } from '../../../../core/utils/units';

interface StructurePropertiesSectionProps {
    selectedId: string;
    t: ThemeTokens;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    inputWrapperStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    valStyle: React.CSSProperties;
    unit: any;
}

export const StructurePropertiesSection: React.FC<StructurePropertiesSectionProps> = ({
    selectedId, t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valStyle, unit
}) => {
    const selection = useSceneStore(s => s.activeLayer.structures?.[selectedId]);
    const updateStructure = useSceneStore(s => s.updateStructure);

    if (!selection) return null;

    const sType = selection.structure_type || 'squarecolumn';
    const structureLabel = sType.replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/^./, c => c.toUpperCase());

    return (
        <>
            <div style={rowStyle}>
                <label style={labelStyle}>ModelID</label>
                <span style={{ fontSize: '10px', background: t.inputBg, padding: '2px 6px', borderRadius: '4px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', color: t.floorItemText }}>
                    {structureLabel}
                </span>
            </div>
            <div style={{ marginTop: '8px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>Wi</label>
                    <input
                        type="number" value={selection.properties?.width?.length ?? 500}
                        onChange={(e) => updateStructure(selectedId, { properties: { ...selection.properties, width: { length: Number(e.target.value) } } })}
                        style={{ width: '100%', fontSize: '11px', padding: '4px 6px', border: `1px solid ${t.inputBorder}`, borderRadius: '4px', boxSizing: 'border-box', background: t.inputBg, color: t.floorItemText }}
                    />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>De</label>
                    <input
                        type="number" value={selection.properties?.depth?.length ?? 500}
                        onChange={(e) => updateStructure(selectedId, { properties: { ...selection.properties, depth: { length: Number(e.target.value) } } })}
                        style={{ width: '100%', fontSize: '11px', padding: '4px 6px', border: `1px solid ${t.inputBorder}`, borderRadius: '4px', boxSizing: 'border-box', background: t.inputBg, color: t.floorItemText }}
                    />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '9px', color: t.labelColor, fontWeight: 600 }}>He</label>
                    <input
                        type="number" value={selection.properties?.height?.length ?? 3048}
                        onChange={(e) => updateStructure(selectedId, { properties: { ...selection.properties, height: { length: Number(e.target.value) } } })}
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
                        onChange={(e) => updateStructure(selectedId, { x: Number(e.target.value) })}
                        style={rangeInputStyle}
                    />
                </div>
                <span style={valStyle}>{formatDimension(selection.x, unit)}</span>
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Pos Y</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="20000" step="10"
                        value={selection.y}
                        onChange={(e) => updateStructure(selectedId, { y: Number(e.target.value) })}
                        style={rangeInputStyle}
                    />
                </div>
                <span style={valStyle}>{formatDimension(selection.y, unit)}</span>
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Alt</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="4000" step="10"
                        value={selection.properties?.altitude?.length ?? 0}
                        onChange={(e) => updateStructure(selectedId, { properties: { ...selection.properties, altitude: { length: Number(e.target.value) } } })}
                        style={rangeInputStyle}
                    />
                </div>
                <span style={valStyle}>{formatDimension(selection.properties?.altitude?.length ?? 0, unit)}</span>
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Rot</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max={Math.PI * 2} step={0.01}
                        value={selection.rotation ?? 0}
                        onChange={(e) => updateStructure(selectedId, { rotation: Number(e.target.value) })}
                        style={rangeInputStyle}
                    />
                </div>
                <span style={valStyle}>{Math.round(((selection.rotation ?? 0) * 180) / Math.PI)}{'\u00B0'}</span>
            </div>
        </>
    );
};
