import React from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import { Camera, Image as ImageIcon, Video, Lock } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { useSceneStore } from '../../../store/sceneStore';
import { RenderWorkerManager } from '../../../renderer/3d/core/RenderWorkerManager';
import { RenderService } from '../../../services/renderService';
import { useNotificationStore } from '../../../store/notificationStore';
import { useAuthStore } from '../../../store/authStore';
import { useUserFeatureStore } from '../../../store/userFeatureStore';
import * as FEATURE from '../../../core/constants/featureConstants.ts';
interface RenderOptionsContentProps {
    onClose: () => void;
}

export const RenderOptionsContent: React.FC<RenderOptionsContentProps> = ({ onClose }) => {
    const theme = useTheme();
    const {
        setInteractionMode3D,
        setViewMode,
        viewMode,
        setRenderLoader
    } = useUIStore();
    const { project } = useSceneStore();
    const { showNotification } = useNotificationStore();
    const { user, projectBasicDetails } = useAuthStore();

    const featureStatusMap = useUserFeatureStore((s) => s.featureStatus);
    const isScreenshotEnabled = featureStatusMap[FEATURE.IMAGE_RENDERING_DRAFT]?.isEnabled ?? false;
    const handleScreenshot = async () => {
        if (viewMode === '2d' || !project) return;

        onClose(); // Close the popover immediately
        showNotification('Initiating 4K Studio Screenshot...', 'info');
        setRenderLoader({ loading: true, type: 'REALISTIC', step: 'SCREENSHOT' });

        const cooldown = useUIStore.getState().cooldowns.screenshot;
        if (cooldown > 0) {
            showNotification(`Please wait ${cooldown}s before taking another screenshot.`, 'warning');
            return;
        }

        try {
            // Calculate a high-res (4K) dimension maintaining current screen aspect
            const aspect = window.innerWidth / window.innerHeight;
            const targetHeight = 2160;
            const targetWidth = Math.round(targetHeight * aspect);

            // 1. Request full viewport high-res frame from Worker
            const shot = await RenderWorkerManager.requestScreenshot({
                width: targetWidth,
                height: targetHeight,
                aspectRatio: aspect,
                clearAreaPercentage: 100
            });

            setRenderLoader({ step: 'RENDER' });

            // 2. Convert raw pixel buffer to DataURL
            const canvas = document.createElement('canvas');
            canvas.width = shot.width;
            canvas.height = shot.height;
            const ctx = canvas.getContext('2d');
            if (ctx && user?.userId && projectBasicDetails?.projectId) {
                const idata = new ImageData(shot.imageData as any, shot.width, shot.height);
                ctx.putImageData(idata, 0, 0);
                const dataURL = canvas.toDataURL('image/png');


                const featureCode = featureStatusMap[FEATURE.IMAGE_RENDERING_DRAFT]?.featureCode;

                // 3. Upload to dedicated screenshot/export API using FormData
                await RenderService.uploadScreenshot(
                    projectBasicDetails.projectId.toString(),
                    user.userId,
                    dataURL,
                    {
                        renderType: 'screenshot',
                        renderQuality: featureCode
                    }
                );

                showNotification('4K Screenshot saved to gallery!', 'success');
                useUIStore.getState().startCooldown('screenshot', () => {
                    useUserFeatureStore.getState().fetchUserSubscriptionFeatures(user.userId);
                });
            }
        } catch (error: any) {
            console.error('[RenderOptions] Screenshot failed:', error);
            const errorMsg = error.response?.data?.message || error.response?.data?.Message || 'Screenshot failed. Make sure you are in a valid 3D view.';
            showNotification(errorMsg, 'error');
        } finally {
            if (user?.userId) {
                useUserFeatureStore.getState().fetchUserSubscriptionFeatures(user.userId);
            }
            setRenderLoader({ loading: false });
        }
    };

    const options = [
        {
            id: 'screenshot',
            title: 'Screenshot',
            icon: <ImageIcon size={20} />,
            description: viewMode === '2d'
                ? 'Available only in 3D view'
                : useUIStore.getState().cooldowns.screenshot > 0
                    ? `Cooldown: ${useUIStore.getState().cooldowns.screenshot}s`
                    : !isScreenshotEnabled ? 'Plan limit exceeded for screenshot. Please upgrade your plan.' : 'Capture high-quality 4K screenshot of current view',
            disabled: viewMode === '2d'
                || useUIStore.getState().cooldowns.screenshot > 0 || !isScreenshotEnabled,
            action: handleScreenshot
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
                setViewMode('2d');
                useUIStore.getState().enterCameraStudio();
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
                        onClick={opt.disabled ? undefined : opt.action}
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 2,
                            p: 1.5,
                            borderRadius: '12px',
                            cursor: opt.disabled ? 'not-allowed' : 'pointer',
                            opacity: opt.disabled ? 0.5 : 1,
                            transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                            border: '1px solid transparent',
                            '&:hover': !opt.disabled ? {
                                background: 'rgba(30, 143, 130, 0.08)',
                                borderColor: 'rgba(30, 143, 130, 0.2)',
                                transform: 'translateY(-1px)',
                                '& .icon-box': {
                                    background: theme.palette.primary.main,
                                    color: '#fff',
                                    transform: 'scale(1.1)'
                                }
                            } : {}
                        }}
                    >
                        <Box className="icon-box" sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: 38,
                            height: 38,
                            borderRadius: '10px',
                            background: opt.disabled ? 'rgba(0,0,0,0.05)' : 'rgba(30, 143, 130, 0.1)',
                            color: opt.disabled ? '#aaa' : theme.palette.primary.main,
                            transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                            flexShrink: 0
                        }}>
                            {opt.disabled ? <Lock size={16} /> : opt.icon}
                        </Box>
                        <Box>
                            <Typography variant="body2" sx={{ fontWeight: 700, color: opt.disabled ? theme.palette.text.disabled : theme.palette.text.primary }}>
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
