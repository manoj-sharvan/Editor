import React, { memo } from 'react';
import { Settings } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { CollapsibleSection } from './CollapsibleSection';
import type { ThemeTokens } from './theme';
import { SliderValueInput } from './components/SliderValueInput';

interface DefaultDesignSectionProps {
    t: ThemeTokens;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    inputWrapperStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    valStyle: React.CSSProperties;
    valInputStyle: React.CSSProperties;
    unitLabelStyle: React.CSSProperties;
}

export const DefaultDesignSection: React.FC<DefaultDesignSectionProps> = memo(({
    t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valInputStyle, unitLabelStyle
}) => {
    const defaultWallThickness = useUIStore(s => s.defaultWallThickness);
    const defaultWallHeight = useUIStore(s => s.defaultWallHeight);
    const defaultWallColor = useUIStore(s => s.defaultWallColor);
    const unit = useUIStore(s => s.unit);
    const defaultWallAlignment = useUIStore(s => s.defaultWallAlignment);
    const setDefaultWallThickness = useUIStore(s => s.setDefaultWallThickness);
    const setDefaultWallHeight = useUIStore(s => s.setDefaultWallHeight);
    const setDefaultWallColor = useUIStore(s => s.setDefaultWallColor);
    const setDefaultWallAlignment = useUIStore(s => s.setDefaultWallAlignment);

    return (
        <CollapsibleSection title="DEFAULT DESIGN" icon={<Settings size={14} />} defaultOpen={true} t={t}>
            <div style={rowStyle}>
                <label style={labelStyle}>Thick</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="50" max="500" step="5"
                        value={defaultWallThickness}
                        onChange={(e) => setDefaultWallThickness(Number(e.target.value))}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={defaultWallThickness}
                    unit={unit}
                    onChange={setDefaultWallThickness}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Height</label>
                <div style={inputWrapperStyle}>
                    <input
                        type="range" min="1000" max="6000" step="50"
                        value={defaultWallHeight}
                        onChange={(e) => setDefaultWallHeight(Number(e.target.value))}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={defaultWallHeight}
                    unit={unit}
                    onChange={setDefaultWallHeight}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Color</label>
                <input
                    type="color"
                    value={defaultWallColor}
                    onChange={(e) => setDefaultWallColor(e.target.value)}
                    style={{
                        width: '100%', height: '30px',
                        border: `1px solid ${t.colorSwatchBorder}`,
                        borderRadius: '6px', padding: '0', cursor: 'pointer', background: 'none'
                    }}
                />
            </div>
            <div style={rowStyle}>
                <label style={labelStyle}>Alignment</label>
                <select
                    value={defaultWallAlignment}
                    onChange={(e) => setDefaultWallAlignment(e.target.value as 'center' | 'left' | 'right')}
                    style={{
                        width: '100%', height: '30px',
                        border: `1px solid ${t.colorSwatchBorder}`,
                        borderRadius: '6px', padding: '0 8px', cursor: 'pointer',
                        background: t.panelBg, color: t.floorItemText
                    }}
                >
                    <option value="left">Internal</option>
                    <option value="center">Center</option>
                    <option value="right">External</option>                    
                </select>
            </div>
        </CollapsibleSection>
    );
});
