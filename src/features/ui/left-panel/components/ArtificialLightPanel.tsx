import React from 'react';
import { Box, IconButton, Typography } from '@mui/material';
import { ChevronLeft, Lightbulb, LightbulbOff } from 'lucide-react';
import { useUIStore } from '../../../../store/uiStore';
import { lt, dk } from '../../right-panel/theme';
import BrightnessButton from './BrightnessButton';
import TemperatureSwatch from './TemperatureSwatch';

interface ArtificialLightPanelProps {
    onBack: () => void;
}

const temperatureColors = [
    'rgb(255, 197, 143)', // 2000K
    'rgb(255, 214, 170)', // 3000K
    'rgb(255, 228, 206)', // 4500K
    'rgb(255, 243, 239)', // 6000K
    'rgb(201, 226, 255)', // 7500K
];

const indexToKelvin = [2000, 3000, 4500, 6000, 7500];
const kelvinToIndex = (k: number) => {
    return indexToKelvin.reduce((prev, curr, idx) =>
        Math.abs(curr - k) < Math.abs(indexToKelvin[prev] - k) ? idx : prev, 0);
};

const ArtificialLightPanel: React.FC<ArtificialLightPanelProps> = ({ onBack }) => {
    const appTheme = useUIStore((s: any) => s.theme);
    const t = appTheme === 'dark' ? dk : lt;

    const isNightLightOn = useUIStore((s: any) => s.nightLightOn);
    const setNightLightOn = useUIStore((s: any) => s.setNightLightOn);
    const assetLightIntensity = useUIStore((s: any) => s.assetLightIntensity);
    const setAssetLightIntensity = useUIStore((s: any) => s.setAssetLightIntensity);
    const assetLightTemperature = useUIStore((s: any) => s.assetLightTemperature);
    const setAssetLightTemperature = useUIStore((s: any) => s.setAssetLightTemperature);

    const brightnessLevel = Math.round(assetLightIntensity * 2.5); // Map 0-2 to 0-5
    const temperatureIndex = kelvinToIndex(assetLightTemperature);

    const handleBrightnessChange = (level: number) => {
        setAssetLightIntensity(level / 2.5); // Map 0-5 to 0-2
    };

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', color: t.floorItemText }}>
            {/* Header */}
            <Box sx={{ 
                display: 'flex', alignItems: 'center', gap: 1, mb: 2, 
                pb: 1, borderBottom: `1px solid ${t.border}` 
            }}>
                <IconButton onClick={onBack} size="small" sx={{ color: t.floorItemText }}>
                    <ChevronLeft size={18} />
                </IconButton>
                <Typography sx={{ fontWeight: 800, fontSize: '13px', textTransform: 'uppercase', letterSpacing: '0.5px', color: t.headerColor }}>
                    Artificial Light
                </Typography>
            </Box>

            {/* Fixtures Master */}
            <Box sx={{ mb: 3 }}>
                <Typography sx={{ fontSize: '10px', fontWeight: 700, color: t.textMuted, textTransform: 'uppercase', mb: 1.5, letterSpacing: '1px' }}>
                    Fixtures Master
                </Typography>
                <Box sx={{ display: 'flex', gap: 1.25 }}>
                    <Box
                        onClick={() => setNightLightOn(true)}
                        sx={{
                            flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5, p: '12px 4px',
                            borderRadius: '16px',
                            bgcolor: isNightLightOn ? t.accent : t.toggleBg,
                            color: isNightLightOn ? '#fff' : t.textMuted,
                            cursor: 'pointer', transition: 'all 0.2s',
                            boxShadow: isNightLightOn ? `0 4px 12px ${t.accent}44` : 'none',
                            border: `1px solid ${isNightLightOn ? t.accent : t.border}`,
                            '&:hover': { transform: 'translateY(-2px)', bgcolor: isNightLightOn ? t.accent : (appTheme === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)') }
                        }}
                    >
                        <Lightbulb size={18} />
                        <Typography sx={{ fontSize: '10px', fontWeight: 800 }}>ON</Typography>
                    </Box>
                    <Box
                        onClick={() => setNightLightOn(false)}
                        sx={{
                            flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5, p: '12px 4px',
                            borderRadius: '16px',
                            bgcolor: !isNightLightOn ? t.accent : t.toggleBg,
                            color: !isNightLightOn ? '#fff' : t.textMuted,
                            cursor: 'pointer', transition: 'all 0.2s',
                            boxShadow: !isNightLightOn ? `0 4px 12px ${t.accent}44` : 'none',
                            border: `1px solid ${!isNightLightOn ? t.accent : t.border}`,
                            '&:hover': { transform: 'translateY(-2px)', bgcolor: !isNightLightOn ? t.accent : (appTheme === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)') }
                        }}
                    >
                        <LightbulbOff size={18} />
                        <Typography sx={{ fontSize: '10px', fontWeight: 800 }}>OFF</Typography>
                    </Box>
                </Box>
            </Box>

            {/* Illumination Level */}
            <Box sx={{ opacity: isNightLightOn ? 1 : 0.3, pointerEvents: isNightLightOn ? 'auto' : 'none', mb: 3, transition: 'all 0.3s' }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 700, mb: 0.5, color: t.headerColor }}>Illumination Level</Typography>
                <Typography sx={{ fontSize: '9px', color: t.textMuted, mb: 1.5 }}>Overall brightness from soft to intense</Typography>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 0.5 }}>
                    {[1, 2, 3, 4, 5].map(level => (
                        <Box key={level} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
                            <BrightnessButton 
                                level={level} 
                                active={brightnessLevel === level} 
                                onClick={() => handleBrightnessChange(level)} 
                            />
                            <Typography sx={{ fontSize: '8px', fontWeight: 700, color: brightnessLevel === level ? t.accent : t.textMuted }}>
                                {level * 20}%
                            </Typography>
                        </Box>
                    ))}
                </Box>
            </Box>

            {/* Color Mood */}
            <Box sx={{ opacity: isNightLightOn ? 1 : 0.3, pointerEvents: isNightLightOn ? 'auto' : 'none', transition: 'all 0.3s' }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 700, mb: 0.5, color: t.headerColor }}>Color Mood</Typography>
                <Typography sx={{ fontSize: '9px', color: t.textMuted, mb: 1.5 }}>Ambiance from warm to cool daylight</Typography>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 0.5 }}>
                    {temperatureColors.map((color, idx) => (
                        <Box key={idx} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
                            <TemperatureSwatch 
                                color={color} 
                                active={temperatureIndex === idx} 
                                onClick={() => setAssetLightTemperature(indexToKelvin[idx])} 
                            />
                            <Typography sx={{ fontSize: '8px', fontWeight: 700, color: temperatureIndex === idx ? t.accent : t.textMuted }}>
                                {['Warm', 'Soft', 'Neutral', 'Day', 'Cool'][idx]}
                            </Typography>
                        </Box>
                    ))}
                </Box>
            </Box>
        </Box>
    );
};

export default ArtificialLightPanel;
