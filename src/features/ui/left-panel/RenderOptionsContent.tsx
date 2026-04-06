import React from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import { Camera, Image as ImageIcon, Video } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';

interface RenderOptionsContentProps {
    onClose: () => void;
}

export const RenderOptionsContent: React.FC<RenderOptionsContentProps> = ({ onClose }) => {
    const theme = useTheme();
    const { setInteractionMode3D, setViewMode } = useUIStore();

    const options = [
        {
            id: 'screenshot',
            title: 'Screenshot',
            icon: <ImageIcon size={20} />,
            description: 'Capture high-quality 4K screenshot of current view',
            action: () => {
                alert('Screenshot feature is coming soon!');
                onClose();
            }
        },
        {
            id: 'render',
            title: 'Render',
            icon: <Camera size={20} />,
            description: 'Professional quality realistic image generation',
            action: () => {
                setViewMode('3d');
                setInteractionMode3D('RENDER');
                onClose();
            }
        },
        {
            id: 'video',
            title: 'Video / Walkthrough',
            icon: <Video size={20} />,
            description: 'Create cinematic walkthrough animations',
            action: () => {
                alert('Video feature is coming soon!');
                onClose();
            }
        }
    ];

    return (
        <Box sx={{ p: 2.5, width: 300 }}>
            <Typography variant="subtitle2" sx={{ 
                fontWeight: 800, 
                mb: 2, 
                color: theme.palette.text.primary,
                letterSpacing: '0.02em',
                textTransform: 'uppercase',
                fontSize: '0.75rem'
            }}>
                Visual Output
            </Typography>
            
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                {options.map((opt) => (
                    <Box
                        key={opt.id}
                        onClick={opt.action}
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 2,
                            p: 1.5,
                            borderRadius: '12px',
                            cursor: 'pointer',
                            transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                            border: '1px solid transparent',
                            '&:hover': {
                                background: 'rgba(30, 143, 130, 0.08)',
                                borderColor: 'rgba(30, 143, 130, 0.2)',
                                transform: 'translateY(-1px)',
                                '& .icon-box': {
                                    background: theme.palette.primary.main,
                                    color: '#fff',
                                    transform: 'scale(1.1)'
                                }
                            }
                        }}
                    >
                        <Box className="icon-box" sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: 38,
                            height: 38,
                            borderRadius: '10px',
                            background: 'rgba(30, 143, 130, 0.1)',
                            color: theme.palette.primary.main,
                            transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                            flexShrink: 0
                        }}>
                            {opt.icon}
                        </Box>
                        <Box>
                            <Typography variant="body2" sx={{ fontWeight: 700, color: theme.palette.text.primary }}>
                                {opt.title}
                            </Typography>
                            <Typography variant="caption" sx={{ color: theme.palette.text.secondary, lineClamp: 1, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical' }}>
                                {opt.description}
                            </Typography>
                        </Box>
                    </Box>
                ))}
            </Box>
        </Box>
    );
};
