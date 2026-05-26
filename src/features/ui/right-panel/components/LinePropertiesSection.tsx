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
        const h = Math.max(0, nextHeight);
        const prev = selection.properties.customHeight;
        const nextCustom = {
            left: h,
            center: h,
            right: h,
            ...(Number.isFinite(prev?.centerX) ? { centerX: Number(prev?.centerX) } : {}),
        };
        updateWall(selectedId, {
            properties: {
                height: { length: h },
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
            <div style={rowStyle}>
                <label style={labelStyle}>Material</label>
                <select
                    className="zlendo-select"
                    value={selection.properties.materialType || 'other'}
                    onChange={(e) => updateWall(selectedId, { properties: { materialType: e.target.value as any } } as any)}
                >
                    <option value="other">Solid/None</option>
                    <option value="concrete">Concrete</option>
                    <option value="wood">Wood</option>
                    <option value="brick">Brick</option>
                    <option value="stone">Stone</option>
                    <option value="glass">Glass</option>
                    <option value="metal">Metal</option>
                </select>
            </div>

    

            
        </>
    );
};
