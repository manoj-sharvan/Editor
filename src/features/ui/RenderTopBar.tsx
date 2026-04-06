import React from 'react';
import { Box, Typography, Tooltip, IconButton, useTheme } from '@mui/material';
import { 
    ChevronLeft, 
    Box as BoxIcon, 
    Footprints, 
    Layout as TopViewIcon,
    Camera
} from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import type { CameraType } from '../../store/uiStore';

export const RenderTopBar: React.FC = () => {
    const theme = useTheme();
    const { 
        setInteractionMode3D,
        renderCameraType,
        setRenderCameraType,
        setCameraFOV,
        setCameraHeight
    } = useUIStore();

    const handleBack = () => {
        setInteractionMode3D('EDIT');
    };

    const cameraOptions: { id: CameraType; label: string; icon: React.ReactNode; desc: string }[] = [
        { 
            id: 'PERSPECTIVE', 
            label: 'Perspective', 
            icon: <BoxIcon size={18} />, 
            desc: 'Standard 3D Orbit View'
        },
        { 
            id: 'WALK', 
            label: 'Walkthrough', 
            icon: <Footprints size={18} />, 
            desc: 'First-person view at eye level'
        },
        { 
            id: 'TOP', 
            label: 'Top-View', 
            icon: <TopViewIcon size={18} />, 
            desc: 'Orthographic top-down view'
        },
    ];

    const handleSelectCamera = (type: CameraType) => {
        setRenderCameraType(type);
        // Apply sensible defaults for each view
        if (type === 'PERSPECTIVE') {
            setCameraFOV(50);
        } else if (type === 'WALK') {
            setCameraFOV(65);
            setCameraHeight(1600);
        }
    };

    return (
          <Box
                   component="header"
                   sx={{
                       height: "52px",
                       zIndex: 100,
                       position: "fixed",
                       top: theme.spacing(0),
                       left: theme.spacing(0),
                       right: theme.spacing(0),
                       borderBottomLeftRadius: theme.spacing(2),
                       borderBottomRightRadius: theme.spacing(2),
                       backgroundColor: theme.palette.background.paper,
                       boxShadow: "0 2px 8px rgba(0, 0, 0, 0.08)",
                       display: "flex",
                       alignItems: "center",
                       px: 2,
                       gap: 1.5,
                       width: "calc(100%)",
                       border: `1px solid ${theme.palette.divider}`,
                   }}
               >
            {/* Back Button */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Tooltip title="Back to Editor">
                    <IconButton 
                        onClick={handleBack}
                        size="small"
                        sx={{ 
                            background: 'rgba(0,0,0,0.04)',
                            '&:hover': { background: theme.palette.action.hover }
                        }}
                    >
                        <ChevronLeft size={20} />
                    </IconButton>
                </Tooltip>
                <Typography variant="subtitle1" sx={{ 
                    fontWeight: 800, 
                    color: theme.palette.text.primary,
                    fontFamily: 'Nunito, sans-serif'
                }}>
                    Render Studio
                </Typography>
                <Box sx={{ 
                    width: 1, height: 24, 
                    bgcolor: 'divider', 
                    mx: 0.5 
                }} />
            </Box>

            {/* ── Camera View Selector ── */}
            <Box sx={{ 
                position: "absolute", 
                left: "50%", 
                transform: "translateX(-50%)", 
                display: "flex", 
                alignItems: "center", 
                background: theme.palette.mode === 'dark' 
                    ? 'rgba(255,255,255,0.05)' 
                    : 'rgba(0,0,0,0.04)',
                borderRadius: '12px',
                p: '4px',
                gap: '2px',
                border: `1px solid ${theme.palette.divider}`
            }}>
                {cameraOptions.map((opt) => {
                    const isActive = renderCameraType === opt.id;
                    return (
                        <Tooltip key={opt.id} title={opt.desc} placement="bottom">
                            <Box
                                onClick={() => handleSelectCamera(opt.id)}
                                sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 1,
                                    px: 1.75,
                                    py: 0.75,
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontSize: '13px',
                                    fontWeight: isActive ? 800 : 600,
                                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                                    background: isActive 
                                        ? theme.palette.primary.main 
                                        : 'transparent',
                                    color: isActive 
                                        ? '#fff' 
                                        : theme.palette.text.secondary,
                                    boxShadow: isActive 
                                        ? `0 2px 8px ${theme.palette.primary.main}44` 
                                        : 'none',
                                    userSelect: 'none',
                                    '&:hover': {
                                        background: isActive 
                                            ? theme.palette.primary.dark 
                                            : theme.palette.action.hover,
                                        color: isActive ? '#fff' : theme.palette.text.primary,
                                    },
                                }}
                            >
                                {opt.icon}
                                <span>{opt.label}</span>
                            </Box>
                        </Tooltip>
                    );
                })}
            </Box>

            {/* Right: Render Action */}
            <Box sx={{ ml: 'auto', display: 'flex', gap: 1.5, alignItems: 'center' }}>
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        px: 2,
                        height: 36,
                        bgcolor: theme.palette.primary.main,
                        color: '#fff',
                        border: 'none',
                        borderRadius: '10px',
                        fontSize: '14px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                        transition: 'all 0.2s',
                        boxShadow: `0 2px 8px ${theme.palette.primary.main}44`,
                        '&:hover': {
                            bgcolor: theme.palette.primary.dark,
                            transform: 'translateY(-1px)',
                        },
                    }}
                    component="button"
                >
                    <Camera size={16} />
                    Start Render
                </Box>
            </Box>
        </Box>
    );
};
