import React  from 'react';
import { useSceneStore } from '../../../../store/sceneStore';
import { SliderValueInput } from './SliderValueInput';

interface LinePropertiesSectionProps {
    selectedId: string;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    inputWrapperStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    valInputStyle: React.CSSProperties;
    unitLabelStyle: React.CSSProperties;
    unit: any;
}

export const LinePropertiesSection: React.FC<LinePropertiesSectionProps> = ({
    selectedId,  rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valInputStyle, unitLabelStyle, unit
}) => {
    // Only subscribe to the specific line
    const selection = useSceneStore(s => s.activeLayer.lines[selectedId]);
    const updateWall = useSceneStore(s => s.updateWall);
    const changeWallAlignment = useSceneStore(s => s.changeWallAlignment);


    if (!selection) return null;

    const syncCustomHeightWithWallHeight = (nextHeight: number) => {
        const prev = selection.properties.customHeight;
        const clamp = (v: number) => Math.max(0, Math.min(nextHeight, v));
        const nextCustom = {
            left: clamp(Number.isFinite(prev?.left) ? Number(prev?.left) : 0),
            center: clamp(Number.isFinite(prev?.center) ? Number(prev?.center) : 0),
            right: clamp(Number.isFinite(prev?.right) ? Number(prev?.right) : 0),
            ...(Number.isFinite(prev?.centerX) ? { centerX: Number(prev?.centerX) } : {}),
        };
        updateWall(selectedId, {
            properties: {
                height: { length: nextHeight },
                customHeight: nextCustom,
            },
        } as any);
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
                <SliderValueInput
                    value={selection.properties.thickness.length}
                    unit={unit}
                    onChange={(v) => updateWall(selectedId, { properties: { thickness: { length: v } } } as any)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Height</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="6000" step="10"
                        value={selection.properties.height.length}
                        onChange={(e) => syncCustomHeightWithWallHeight(Number(e.target.value))}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.properties.height.length}
                    unit={unit}
                    onChange={(v) => syncCustomHeightWithWallHeight(v)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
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

    

            
        </>
    );
};
