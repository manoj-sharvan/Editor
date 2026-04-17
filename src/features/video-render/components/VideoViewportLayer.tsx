import React from 'react';
import { Box, Paper, Typography } from '@mui/material';
import { useUIStore } from '../../../store/uiStore';
import { cameraStudioBridge } from '../cameraStudioBridge';

const TEAL = '#1E8F82';

export const VideoViewportLayer: React.FC = () => {
    const authoringMode = useUIStore(s => s.cameraStudio.authoringMode);
    const lenses = useUIStore(s => s.cameraStudio.lenses);

    return (
        <Box ref={(el: HTMLDivElement | null) => { cameraStudioBridge.centerRef.current = el; }} sx={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2 }}>
            {authoringMode && (
                <Box sx={{ position: 'absolute', top: 24, left: 24, zIndex: 10, pointerEvents: 'none', display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <Paper elevation={0} sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 1, borderRadius: '10px', bgcolor: 'rgba(255,255,255,0.95)', backdropFilter: 'blur(10px)', border: `1px solid ${TEAL}33`, boxShadow: '0 2px 12px rgba(0,0,0,0.08)' }}>
                        <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: TEAL, animation: 'cameraPulse 2s infinite', '@keyframes cameraPulse': { '0%': { opacity: 1, transform: 'scale(1)' }, '50%': { opacity: 0.7, transform: 'scale(1.15)' }, '100%': { opacity: 1, transform: 'scale(1)' } } }} />
                        <Typography sx={{ fontSize: '12px', fontWeight: 700, fontFamily: 'Nunito, sans-serif', textTransform: 'uppercase', letterSpacing: '0.05em', color: TEAL }}>
                            Drawing: {authoringMode}
                        </Typography>
                    </Paper>
                    <Paper elevation={0} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1.5, py: 0.75, borderRadius: '8px', bgcolor: 'rgba(255,152,0,0.08)', border: '1px solid rgba(255,152,0,0.2)' }}>
                        <Typography sx={{ fontSize: '11px', fontWeight: 600, fontFamily: 'Nunito, sans-serif', color: '#e65100' }}>
                            Please draw camera paths inside rooms only
                        </Typography>
                    </Paper>
                </Box>
            )}
            {lenses.length === 0 && !authoringMode && (
                <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', color: 'rgba(0,0,0,0.15)', fontSize: 14, fontWeight: 500 }}>
                    Select a tool from the top bar to start authoring camera paths
                </Box>
            )}
            {authoringMode && (
                <Box
                    ref={(el: HTMLDivElement | null) => { cameraStudioBridge.captureRef.current = el; }}
                    data-authoring-capture
                    onPointerDown={(e) => cameraStudioBridge.handleAuthoringPointerDown?.(e)}
                    onMouseMove={(e) => cameraStudioBridge.handleAuthoringMouseMove?.(e)}
                    onWheel={(e) => cameraStudioBridge.handleAuthoringWheel?.(e)}
                    sx={{ position: 'absolute', inset: 0, pointerEvents: 'auto', cursor: 'crosshair', zIndex: 5 }}
                />
            )}
            {/* Camera indicator now rendered by the 2D Pixi worker for instant updates */}
        </Box>
    );
};
