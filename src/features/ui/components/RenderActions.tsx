import React, { useState } from 'react';
import { Box, useTheme, Tooltip, Typography } from '@mui/material';
import { Sparkles, Camera } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { useAuthStore } from '../../../store/authStore';
import { useSceneStore } from '../../../store/sceneStore';
import { RenderService } from '../../../services/renderService';
import { useRenderStore } from '../../../store/renderStore';
import { RenderWorkerManager } from '../../../renderer/3d/core/RenderWorkerManager';
import { useNotificationStore } from '../../../store/notificationStore';
import { CommonConfirmation } from './CommonConfirmation';

/**
 * RenderActions.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * A specialized action hub for rendering, positioned at the bottom-center.
 */
export const RenderActions: React.FC = () => {
    const theme = useTheme();
    const { 
        interactionMode3D,
        renderResolution,
        renderAspectRatio
    } = useUIStore();
    const { project } = useSceneStore();
    const user = useAuthStore(s => s.user);
    const { addJob } = useRenderStore();
    const { setRenderLoader } = useUIStore();
    const { showNotification } = useNotificationStore();

    // Dialog state
    const [confirmState, setConfirmState] = useState<{ open: boolean; type: 'REALISTIC' | 'AI' | null }>({
        open: false,
        type: null
    });

    // Only visible in specific 3D intensive modes
    const isRenderMode = interactionMode3D === 'RENDER';
    const isWalkMode = interactionMode3D === 'WALK';
    
    if (!isRenderMode && !isWalkMode) return null;

    const isAIEnabled = user?.accountType === 'Professional' || true;

    const commonBtnStyle = {
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        px: 2.5,
        py: 1,
        borderRadius: '80px',
        cursor: 'pointer',
        fontSize: '13.5px',
        fontWeight: 700,
        transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
        userSelect: 'none',
        height: 40,
    };

    const handleOpenConfirm = (type: 'REALISTIC' | 'AI') => {
        setConfirmState({ open: true, type });
    };

    const getAspectRatio = (ratio: string) => {
        switch (ratio) {
            case '16:9': return 16 / 9;
            case '4:3': return 4 / 3;
            case '1:1': return 1 / 1;
            case '21:9': return 21 / 9;
            default: return 16 / 9;
        }
    };

    const getResolutionDims = (res: string, aspect: number) => {
        let h = 1080;
        if (res.includes('4K')) h = 2160;
        else if (res.includes('2K') || res.includes('QHD')) h = 1440;
        else if (res.includes('720p') || res.includes('HD')) h = 720;
        return { width: Math.round(h * aspect), height: h };
    };

    const handleConfirmRender = async () => {
        const type = confirmState.type;
        if (!type) return;

        setConfirmState({ open: false, type: null });

        // Show start notification
        showNotification(`Starting ${type === 'AI' ? 'AI' : 'Realistic'} Render...`, 'info');

        try {
            let response;
            const aspect = getAspectRatio(renderAspectRatio);
            const dims = getResolutionDims(renderResolution, aspect);

            // Initialise loader
            setRenderLoader({ loading: true, type, step: 'SCREENSHOT' });

            if (type === 'REALISTIC') {
                if (renderResolution === 'Draft') {
                    // Optimized path for Draft: Direct high-res screenshot upload
                    const shot = await RenderWorkerManager.requestScreenshot({
                        width: dims.width,
                        height: dims.height,
                        aspectRatio: aspect,
                        clearAreaPercentage: 100
                    });

                    setRenderLoader({ step: 'RENDER' });

                    const canvas = document.createElement('canvas');
                    canvas.width = shot.width;
                    canvas.height = shot.height;
                    const ctx = canvas.getContext('2d');
                    if (ctx) {
                        const idata = new ImageData(shot.imageData as any, shot.width, shot.height);
                        ctx.putImageData(idata, 0, 0);
                        const dataURL = canvas.toDataURL('image/png');

                        await RenderService.uploadScreenshot(project.id, {
                            imageData: dataURL,
                            timestamp: new Date().toISOString(),
                            aspect_ratio: renderAspectRatio,
                            render_quality: 'Draft'
                        });

                        showNotification('Draft preview saved to gallery!', 'success');
                    }
                } else {
                    // Standard Cloud Rendering path
                    const renderData = await RenderWorkerManager.requestRenderData();
                    
                    setRenderLoader({ step: 'RENDER' });

                    response = await RenderService.startRealisticRender(project.id, {
                        ...project,
                        _cameraPositionalInfo: renderData.camera,
                        _lightingSettings: renderData.lighting,
                        aspect_ratio: renderAspectRatio,
                        render_quality: renderResolution
                    });
                }

            } else {
                // 1. For AI / Stylized, we need a high-quality base frame buffer extraction
                const shot = await RenderWorkerManager.requestScreenshot({
                    width: dims.width,
                    height: dims.height,
                    aspectRatio: aspect,
                    clearAreaPercentage: 100 // Full capture by default
                });

                setRenderLoader({ step: 'RENDER' });

                // 2. Map Web Worker Uint8ClampedArray to an actual PNG DataURL
                const canvas = document.createElement('canvas');
                canvas.width = shot.width;
                canvas.height = shot.height;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    // Cast to any to bypass Strict SharedArrayBuffer type mismatch
                    const idata = new ImageData(shot.imageData as any, shot.width, shot.height);
                    ctx.putImageData(idata, 0, 0);
                    const dataURL = canvas.toDataURL('image/png');

                    // // Prompt a direct local download for the user
                    // const downloadLink = document.createElement('a');
                    // downloadLink.href = dataURL;
                    // downloadLink.download = `Zlendo_Render_${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
                    // document.body.appendChild(downloadLink);
                    // downloadLink.click();
                    // document.body.removeChild(downloadLink);

                    setRenderLoader({ step: 'AI_RENDER' });

                    // 3. Send image to AI processing backend
                    response = await RenderService.startAIRender(project.id, project, {
                        imageData: dataURL,
                        renderQuality: 1,
                        type: 'AI Enhanced',
                        aspect_ratio: renderAspectRatio,
                        render_quality: renderResolution
                    });
                } else {
                    throw new Error("Failed to create 2D context for screenshot");
                }
            }

            // Sync with render store
            if (response) {
                addJob({
                    id: response.renderId || Math.random().toString(36).substr(2, 9),
                    type,
                    status: 'QUEUED',
                    progress: 0,
                    createdAt: new Date().toISOString()
                });
                showNotification('Render job submitted successfully!', 'success');
            }
        } catch (error) {
            console.error('[RenderActions] Render process failed:', error);
            showNotification('Render request failed. Please check your connection.', 'error');
        } finally {
            setRenderLoader({ loading: false });
        }
    };

    return (
        <>
            <Box
                sx={{
                    position: 'fixed',
                    bottom: 42,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    zIndex: 1100,
                    display: 'flex',
                    gap: 1.5,
                    p: '6px',
                    bgcolor: theme.palette.mode === 'dark' ? 'rgba(30, 30, 30, 0.8)' : 'rgba(255, 255, 255, 0.85)',
                    backdropFilter: 'blur(20px) saturate(160%)',
                    borderRadius: '100px',
                    border: `1px solid ${theme.palette.divider}`,
                    boxShadow: '0 10px 30px rgba(0, 0, 0, 0.2)',
                    animation: 'slideUp 0.6s cubic-bezier(0.16, 1, 0.3, 1)',
                    '@keyframes slideUp': {
                        '0%': { transform: 'translateX(-50%) translateY(100px)', opacity: 0 },
                        '100%': { transform: 'translateX(-50%) translateY(0)', opacity: 1 },
                    }
                }}
            >
                {/* Realistic Render */}
                <Tooltip title="Photo-realistic cloud render" arrow placement="top">
                    <Box
                        sx={{
                            ...commonBtnStyle,
                            background: theme.palette.primary.main,
                            color: '#fff',
                            boxShadow: `0 4px 12px ${theme.palette.primary.main}44`,
                            '&:hover': {
                                background: theme.palette.primary.dark,
                                transform: 'translateY(-1px)',
                                boxShadow: `0 6px 16px ${theme.palette.primary.main}66`,
                            },
                        }}
                        onClick={() => handleOpenConfirm('REALISTIC')}
                    >
                        <Camera size={18} />
                        <Typography component="span" sx={{ fontSize: 'inherit', fontWeight: 'inherit' }}>
                            Realistic Render
                        </Typography>
                    </Box>
                </Tooltip>

                {/* AI Render */}
                {isRenderMode && (
                    <Tooltip title="Enhance with AI" arrow placement="top">
                        <Box
                            sx={{
                                ...commonBtnStyle,
                                background: isAIEnabled 
                                    ? 'linear-gradient(135deg, #8B5CF6 0%, #D946EF 100%)' 
                                    : theme.palette.action.disabledBackground,
                                color: '#fff',
                                opacity: isAIEnabled ? 1 : 0.6,
                                '&:hover': isAIEnabled ? {
                                    filter: 'brightness(1.1)',
                                    transform: 'translateY(-1px)',
                                } : {},
                            }}
                            onClick={() => isAIEnabled && handleOpenConfirm('AI')}
                        >
                            <Sparkles size={18} />
                            <Typography component="span" sx={{ fontSize: 'inherit', fontWeight: 'inherit' }}>
                                AI Render
                            </Typography>
                        </Box>
                    </Tooltip>
                )}
            </Box>

            {/* Confirmation Dialog */}
            <CommonConfirmation
                open={confirmState.open}
                title={confirmState.type === 'AI' ? 'Confirm AI Enhancement' : 'Confirm Realistic Render'}
                message={
                    confirmState.type === 'AI' 
                      ? `You are about to start an AI-enhanced stylized render at ${renderResolution} (${renderAspectRatio}). This process will consume cloud credits and take approximately 2-3 minutes. Do you want to proceed?`
                      : `This will trigger a high-fidelity cloud render of your current scene at ${renderResolution} resolution with a ${renderAspectRatio} aspect ratio. You will be notified once the final image is ready. Proceed?`
                }
                confirmLabel="Start Rendering"
                onConfirm={handleConfirmRender}
                onCancel={() => setConfirmState({ open: false, type: null })}
                severity={confirmState.type === 'AI' ? 'info' : 'warning'}
            />
        </>
    );
};
