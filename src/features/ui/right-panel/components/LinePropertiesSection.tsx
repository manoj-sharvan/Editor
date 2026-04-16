import React, { useState } from 'react';
import { Box as BoxIcon, MousePointer2 } from 'lucide-react';
import { useSceneStore } from '../../../../store/sceneStore';
import { useUIStore } from '../../../../store/uiStore';
import type { ThemeTokens } from '../theme';
import { formatDimension } from '../../../../core/utils/units';

interface LinePropertiesSectionProps {
    selectedId: string;
    selectedFace: 'left' | 'right' | null;
    t: ThemeTokens;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    inputWrapperStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    valStyle: React.CSSProperties;
    unit: any;
}

export const LinePropertiesSection: React.FC<LinePropertiesSectionProps> = ({
    selectedId, selectedFace, t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valStyle, unit
}) => {
    // Only subscribe to the specific line
    const selection = useSceneStore(s => s.activeLayer.lines[selectedId]);
    const updateWall = useSceneStore(s => s.updateWall);
    const changeWallAlignment = useSceneStore(s => s.changeWallAlignment);
    const select = useUIStore(s => s.select);
    
    const [applyBoth, setApplyBoth] = useState(true);

    if (!selection) return null;

    const isFaceSelected = selectedFace !== null;

    const handleColorChangeBoth = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        const outerMat = selection.outer_properties?.material || { code: 'standard' };
        const innerMat = selection.inner_properties?.material || { code: 'standard' };
        updateWall(selectedId, {
            outer_properties: { material: { ...outerMat, color: value } },
            inner_properties: { material: { ...innerMat, color: value } }
        });
    };

    const handleFaceColorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        if (selectedFace === 'left') {
            const mat = selection.outer_properties?.material || { code: 'standard' };
            updateWall(selectedId, { outer_properties: { material: { ...mat, color: value } } });
        } else {
            const mat = selection.inner_properties?.material || { code: 'standard' };
            updateWall(selectedId, { inner_properties: { material: { ...mat, color: value } } });
        }
    };

    return (
        <>
            <div style={rowStyle}>
                <label style={labelStyle}>Thickness</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="10" max="500" step="5"
                        value={selection.properties.thickness.length}
                        onChange={(e) => updateWall(selectedId, { properties: { thickness: { length: Number(e.target.value) } } } as any)}
                        style={rangeInputStyle}
                    />
                </div>
                <span style={valStyle}>
                    {formatDimension(selection.properties.thickness.length, unit)}
                </span>
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Height</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="1000" max="6000" step="50"
                        value={selection.properties.height.length}
                        onChange={(e) => updateWall(selectedId, { properties: { height: { length: Number(e.target.value) } } } as any)}
                        style={rangeInputStyle}
                    />
                </div>
                <span style={valStyle}>
                    {formatDimension(selection.properties.height.length, unit)}
                </span>
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Align</label>
                <select
                    className="zlendo-select"
                    value={selection.properties.alignment}
                    onChange={(e) => changeWallAlignment(selectedId, e.target.value as 'center' | 'left' | 'right')}
                >
                    <option value="left">Internal</option>
                    <option value="center">Center</option>
                    <option value="right">External</option>                    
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

            {!isFaceSelected && applyBoth ? (
                <div style={rowStyle}>
                    <label style={labelStyle}>Color</label>
                    <input
                        type="color"
                        value={selection.outer_properties?.material?.color || '#ffffff'}
                        onChange={handleColorChangeBoth}
                        onInput={handleColorChangeBoth as any}
                        style={{ width: '100%', height: '28px', border: `1px solid ${t.colorSwatchBorder}`, borderRadius: '6px', padding: '0', cursor: 'pointer', background: 'none' }}
                    />
                </div>
            ) : (
                <div style={rowStyle}>
                    <label style={{ ...labelStyle, flex: 1 }}>{selectedFace === 'left' ? 'Outer Face' : 'Inner Face'}</label>
                    <input
                        type="color"
                        value={selectedFace === 'left' ? selection.outer_properties?.material?.color : selection.inner_properties?.material?.color || '#ffffff'}
                        onChange={handleFaceColorChange}
                        onInput={handleFaceColorChange as any}
                        style={{ width: '36px', height: '24px', border: `1px solid ${t.colorSwatchBorder}`, borderRadius: '4px', padding: '0', cursor: 'pointer', background: 'none' }}
                    />
                    <button className="zlendo-btn" style={{ padding: '4px 8px', fontSize: '10px' }} onClick={() => select('wall', selectedId)}>All</button>
                </div>
            )}
        </>
    );
};
