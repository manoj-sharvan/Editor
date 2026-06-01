import React from 'react';
import { useSceneStore } from '../../../../store/sceneStore';
import type { ThemeTokens } from '../theme';
import { SliderValueInput } from './SliderValueInput';

interface GroupPropertiesSectionProps {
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

export const GroupPropertiesSection: React.FC<GroupPropertiesSectionProps> = ({
    selectedId, t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valInputStyle, unitLabelStyle, unit
}) => {
    // Only subscribe to the specific group
    const selection = useSceneStore(s => s.activeLayer.groups?.[selectedId]);
    const moveGroup = useSceneStore(s => s.moveGroup);
    const moveGroupAlt = useSceneStore(s => s.moveGroupAlt);
    const rotateGroup = useSceneStore(s => s.rotateGroup);

    if (!selection) return null;

    const locked = selection.isLock ?? false;
    const childCount = selection.children?.length ?? 0;

    return (
        <>

            <div style={rowStyle}>
                <label style={labelStyle}>Children</label>
                <span style={{ fontSize: '10px', background: t.inputBg, padding: '2px 6px', borderRadius: '4px', flex: 1, color: t.floorItemText }}>
                    {childCount} element{childCount !== 1 ? 's' : ''}
                </span>
            </div>

            <div style={{ height: '1px', background: `rgba(${t.accentRgb}, 0.1)`, margin: '14px 0' }} />

            <div style={rowStyle}>
                <label style={labelStyle}>Pos X</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="20000" step="10"
                        value={selection.x}
                        disabled={locked}
                        onChange={(e) => moveGroup(selectedId, Number(e.target.value), selection.y)}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.x}
                    unit={unit}
                    onChange={(v) => moveGroup(selectedId, v, selection.y)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                    disabled={locked}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Pos Y</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="20000" step="10"
                        value={selection.y}
                        disabled={locked}
                        onChange={(e) => moveGroup(selectedId, selection.x, Number(e.target.value))}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.y}
                    unit={unit}
                    onChange={(v) => moveGroup(selectedId, selection.x, v)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                    disabled={locked}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Alt</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max="4000" step="10"
                        value={selection.altitude ?? 0}
                        disabled={locked}
                        onChange={(e) => moveGroupAlt(selectedId, Number(e.target.value))}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.altitude ?? 0}
                    unit={unit}
                    onChange={(v) => moveGroupAlt(selectedId, v)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                    disabled={locked}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Rot</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="0" max={Math.PI * 2} step={0.01}
                        value={selection.rotation}
                        disabled={locked}
                        onChange={(e) => rotateGroup(selectedId, Number(e.target.value))}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={selection.rotation}
                    unit={unit}
                    onChange={(v) => rotateGroup(selectedId, v)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                    disabled={locked}
                    isRotation
                />
            </div>
        </>
    );
};
