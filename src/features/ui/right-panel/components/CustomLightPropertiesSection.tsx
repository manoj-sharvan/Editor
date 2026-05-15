import React from 'react';
import { useSceneStore } from '../../../../store/sceneStore';
import { SliderValueInput } from './SliderValueInput';
import type { Unit } from '../../../../core/utils/units';
import { Eye, EyeOff } from 'lucide-react';

interface CustomLightPropertiesSectionProps {
    selectedId: string;
    t: any;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    inputWrapperStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    valInputStyle: React.CSSProperties;
    unitLabelStyle: React.CSSProperties;
    unit: Unit;
}

export const CustomLightPropertiesSection: React.FC<CustomLightPropertiesSectionProps> = ({
    selectedId, t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valInputStyle, unitLabelStyle, unit
}) => {
    const light = useSceneStore(s => s.activeLayer.customLights?.[selectedId]);
    const updateCustomLight = useSceneStore(s => s.updateCustomLight);

    if (!light) return null;

    const handleChange = (key: keyof typeof light, value: any) => {
        updateCustomLight(selectedId, { [key]: value });
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '10px' }}>
            {/* Color */}
            <div style={rowStyle}>
                <span style={labelStyle}>Color</span>
                <input
                    type="color"
                    value={light.color}
                    onChange={(e) => handleChange('color', e.target.value)}
                    style={{ width: '100%', height: '24px', border: 'none', padding: 0, cursor: 'pointer', borderRadius: '4px' }}
                />
            </div>

            {/* Brightness */}
            <div style={rowStyle}>
                <span style={labelStyle}>Brightness</span>
                <div style={inputWrapperStyle}>
                    <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={light.brightness}
                        onChange={(e) => handleChange('brightness', Number(e.target.value))}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={light.brightness}
                    unit={unit}
                    onChange={(val) => handleChange('brightness', val)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                    isPercentage
                />
            </div>

            {/* Altitude */}
            <div style={rowStyle}>
                <span style={labelStyle}>Altitude</span>
                <div style={inputWrapperStyle}>
                    <input
                        type="range"
                        min={0}
                        max={5000}
                        step={10}
                        value={light.altitude}
                        onChange={(e) => handleChange('altitude', Number(e.target.value))}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={light.altitude}
                    unit={unit}
                    onChange={(val) => handleChange('altitude', val)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                />
            </div>

            {/* Rotation Y (Yaw) */}
            <div style={rowStyle}>
                <span style={labelStyle}>Rotation</span>
                <div style={inputWrapperStyle}>
                    <input
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        value={Math.round(light.rotationY * (180 / Math.PI))}
                        onChange={(e) => handleChange('rotationY', Number(e.target.value) * (Math.PI / 180))}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={light.rotationY}
                    unit={unit}
                    onChange={(val) => handleChange('rotationY', val)}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                    isRotation
                />
            </div>

            {/* Tilt Angle (Pitch) */}
            <div style={rowStyle}>
                <span style={labelStyle}>Tilt Angle</span>
                <div style={inputWrapperStyle}>
                    <input
                        type="range"
                        min={-90}
                        max={90}
                        step={1}
                        value={Math.round(light.tiltAngle)}
                        onChange={(e) => handleChange('tiltAngle', Number(e.target.value))}
                        style={rangeInputStyle}
                    />
                </div>
                <SliderValueInput
                    value={light.tiltAngle * (Math.PI / 180)}
                    unit={unit}
                    onChange={(val) => handleChange('tiltAngle', val * (180 / Math.PI))}
                    style={valInputStyle}
                    unitLabelStyle={unitLabelStyle}
                    isRotation
                />
            </div>

            {/* Cone Angle (Spot only) */}
            {light.lightType === 'spot' && (
                <div style={rowStyle}>
                    <span style={labelStyle}>Cone Angle</span>
                    <div style={inputWrapperStyle}>
                        <input
                            type="range"
                            min={10}
                            max={120}
                            step={1}
                            value={Math.round(light.coneAngle)}
                            onChange={(e) => handleChange('coneAngle', Number(e.target.value))}
                            style={rangeInputStyle}
                        />
                    </div>
                    <SliderValueInput
                        value={light.coneAngle * (Math.PI / 180)}
                        unit={unit}
                        onChange={(val) => handleChange('coneAngle', val * (180 / Math.PI))}
                        style={valInputStyle}
                        unitLabelStyle={unitLabelStyle}
                        isRotation
                    />
                </div>
            )}

            {/* Toggle Visibility */}
            <button
                onClick={() => handleChange('isOn', !light.isOn)}
                style={{
                    background: light.isOn ? t.accent + '22' : 'transparent',
                    color: light.isOn ? t.accent : t.textMuted,
                    border: `1px solid ${light.isOn ? t.accent : t.border}`,
                    padding: '8px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    fontWeight: 600,
                    marginTop: '8px',
                    transition: 'all 0.2s'
                }}
            >
                {light.isOn ? <Eye size={14} /> : <EyeOff size={14} />}
                {light.isOn ? 'Light On' : 'Light Off'}
            </button>
            
            {/* Cast Shadows */}
            <button
                onClick={() => handleChange('castShadow', !light.castShadow)}
                style={{
                    background: light.castShadow ? t.accent + '22' : 'transparent',
                    color: light.castShadow ? t.accent : t.textMuted,
                    border: `1px solid ${light.castShadow ? t.accent : t.border}`,
                    padding: '8px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    fontWeight: 600,
                    marginTop: '4px',
                    transition: 'all 0.2s'
                }}
            >
                <span style={{ fontSize: '14px' }}>◓</span>
                {light.castShadow ? 'Cast Shadows: On' : 'Cast Shadows: Off'}
            </button>
        </div>
    );
};
