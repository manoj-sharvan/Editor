import React  from 'react';
import { useSceneStore } from '../../../../store/sceneStore';
import { formatDimension } from '../../../../core/utils/units';

interface LinePropertiesSectionProps {
    selectedId: string;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    inputWrapperStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    valStyle: React.CSSProperties;
    unit: any;
}

export const LinePropertiesSection: React.FC<LinePropertiesSectionProps> = ({
    selectedId,  rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valStyle, unit
}) => {
    // Only subscribe to the specific line
    const selection = useSceneStore(s => s.activeLayer.lines[selectedId]);
    const updateWall = useSceneStore(s => s.updateWall);
    const changeWallAlignment = useSceneStore(s => s.changeWallAlignment);
 

    if (!selection) return null;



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
                        type="range" min="0" max="6000" step="10"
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

    

            
        </>
    );
};
