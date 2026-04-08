import React from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import { ChevronRight } from 'lucide-react';
import { useUIStore } from '../../../../store/uiStore';
import { lt, dk } from '../../right-panel/theme';
import AzimuthControl from './AzimuthControl';
import ElevationControl from './ElevationControl';

interface SunlightPanelProps {
    onNavigate: (panel: 'sun' | 'artificial') => void;
}

const SunlightPanel: React.FC<SunlightPanelProps> = ({ onNavigate }) => {
    const theme = useTheme();
    const appTheme = useUIStore((s: any) => s.theme);
    const t = appTheme === 'dark' ? dk : lt;

    const isDay = useUIStore((s: any) => s.lightingMode === 'day');
    const toggleLightingMode = useUIStore((s: any) => s.toggleLightingMode);
    
    const sunAzimuth = useUIStore((s: any) => s.sunAzimuth);
    const setSunAzimuth = useUIStore((s: any) => s.setSunAzimuth);
    const sunAltitude = useUIStore((s: any) => s.sunAltitude);
    const setSunAltitude = useUIStore((s: any) => s.setSunAltitude);

    return (
        <Box sx={{ color: t.floorItemText }}>
            {/* Lighting Mode Selection */}
            <Typography sx={{ fontSize: '10px', fontWeight: 800, color: t.textMuted, textTransform: 'uppercase', mb: 1.5, letterSpacing: 1 }}>
                Lighting Mode
            </Typography>
            <Box sx={{ display: 'flex', gap: 1.5, mb: 1.5 }}>
                <Box
                    onClick={() => !isDay && toggleLightingMode()}
                    sx={{
                        flex: 1, p: '16px 8px', borderRadius: '24px', position: 'relative',
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5,
                        bgcolor: isDay ? t.accent : t.toggleBg,
                        color: isDay ? '#fff' : t.textMuted,
                        cursor: 'pointer', transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                        boxShadow: isDay ? `0 8px 20px ${t.accent}44` : 'none',
                        border: `1px solid ${isDay ? t.accent : t.border}`,
                        '&:hover': { transform: 'translateY(-2px)', bgcolor: isDay ? t.accent : (appTheme === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)') }
                    }}
                >
                    <Typography sx={{ fontSize: '10px', fontWeight: 900, textTransform: 'uppercase' }}>Day</Typography>
                </Box>
                <Box
                    onClick={() => isDay && toggleLightingMode()}
                    sx={{
                        flex: 1, p: '16px 8px', borderRadius: '24px',
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5,
                        bgcolor: !isDay ? t.accent : t.toggleBg,
                        color: !isDay ? '#fff' : t.textMuted,
                        cursor: 'pointer', transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                        boxShadow: !isDay ? `0 8px 20px ${t.accent}44` : 'none',
                        border: `1px solid ${!isDay ? t.accent : t.border}`,
                        '&:hover': { transform: 'translateY(-2px)', bgcolor: !isDay ? t.accent : (appTheme === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)') }
                    }}
                >
                    <Typography sx={{ fontSize: '10px', fontWeight: 900, textTransform: 'uppercase' }}>Night</Typography>
                </Box>
            </Box>

            <Typography sx={{ fontSize: '10px', color: t.textMuted, mb: 3 }}>
                {isDay ? 'Day mode enables realistic sun position and physical shadows.' : 'Night mode disables the sun. Use Artificial Light for interior illumination.'}
            </Typography>

            <Box sx={{ height: '1px', bgcolor: t.border, mb: 3 }} />

            {/* Artificial Light Entry */}
            <Box
                onClick={() => onNavigate('artificial')}
                sx={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    p: '12px 14px', borderRadius: '12px', bgcolor: t.toggleBg,
                    color: t.floorItemText,
                    cursor: 'pointer', mb: 3, border: `1px solid ${t.border}`,
                    transition: 'all 0.2s', '&:hover': { bgcolor: appTheme === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)', transform: 'translateX(4px)' }
                }}
            >
                <Typography sx={{ fontSize: '12.5px', fontWeight: 700 }}>Artificial Light</Typography>
                <ChevronRight size={16} color={t.textMuted} />
            </Box>

            {/* Solar Position Section */}
            <Box sx={{ opacity: isDay ? 1 : 0.4, pointerEvents: isDay ? 'auto' : 'none', transition: 'all 0.3s' }}>
                <Typography sx={{ fontSize: '13px', fontWeight: 800, mb: 0.5, color: t.headerColor }}>Solar Position</Typography>
                <Typography sx={{ fontSize: '10px', color: t.textMuted, mb: 2 }}>Adjust azimuth and elevation</Typography>

                <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center', alignItems: 'flex-start' }}>
                    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                        <AzimuthControl value={sunAzimuth} onCommit={setSunAzimuth} />
                        <Typography sx={{ fontSize: '10px', fontWeight: 800, color: t.textMuted, textTransform: 'uppercase' }}>Azimuth</Typography>
                        <Typography sx={{ fontSize: '12px', fontWeight: 800, color: t.accent }}>{Math.round(sunAzimuth)}°</Typography>
                    </Box>
                    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                        <ElevationControl value={sunAltitude} onCommit={setSunAltitude} />
                        <Typography sx={{ fontSize: '10px', fontWeight: 800, color: t.textMuted, textTransform: 'uppercase' }}>Elevation</Typography>
                        <Typography sx={{ fontSize: '12px', fontWeight: 800, color: t.accent }}>{Math.round(sunAltitude)}°</Typography>
                    </Box>
                </Box>
            </Box>

            {!isDay && (
                <Box sx={{ 
                    mt: 3, p: 2, borderRadius: '16px', border: `1px dashed ${t.border}`,
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, bgcolor: t.toggleBg, opacity: 0.8
                }}>
                    <Typography sx={{ fontSize: '11px', color: t.textMuted, textAlign: 'center' }}>
                        Sun controls are disabled in <br/>
                        <Box component="span" sx={{ color: t.accent, fontWeight: 700 }}>Night Mode</Box>
                    </Typography>
                </Box>
            )}
        </Box>
    );
};

export default SunlightPanel;
