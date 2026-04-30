import React, { useState } from 'react';
import { Box, useTheme, Tooltip, Typography } from '@mui/material';
import { Sparkles, Camera } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { useSceneStore } from '../../../store/sceneStore';
import { RenderService } from '../../../services/renderService';
import { useRenderStore } from '../../../store/renderStore';
import { RenderWorkerManager } from '../../../renderer/3d/core/RenderWorkerManager';
import { useNotificationStore } from '../../../store/notificationStore';
import { CommonConfirmation } from './CommonConfirmation';
import { useUserFeatureStore } from '../../../store/userFeatureStore.ts';
import { useAuthStore } from '../../../store/authStore.ts';
import { BlenderCameraConverter } from '../../../utils/render/blendorCameraConverter.ts';
import * as FEATURE from '../../../core/constants/featureConstants.ts';
import { UpgradeButton } from '../../../ui/components/UpgradeButton';

/**
 * RenderActions.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * A specialized action hub for rendering, positioned at the bottom-center.
 */
export const RenderActions: React.FC = () => {
    const theme = useTheme();
    const {
        renderResolution,
        renderAspectRatio
    } = useUIStore();
    const { project } = useSceneStore();
    const { addJob } = useRenderStore();
    const { user, projectBasicDetails } = useAuthStore();
    const { setRenderLoader } = useUIStore();
    const { showNotification } = useNotificationStore();

    // Feature status mapping
    const aiFeature = useUserFeatureStore((s) => s.featureStatus[FEATURE.AI_INSPIRATION_INSPIRATION]);
    const isAIEnabled = aiFeature?.isEnabled ?? false;

    const featureStatusMap = useUserFeatureStore((s) => s.featureStatus);

    // Dialog state
    const [confirmState, setConfirmState] = useState<{ open: boolean; type: 'REALISTIC' | 'AI' | null }>({
        open: false,
        type: null
    });

  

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

    const constructBlenderPayload = (project: any, renderData: any, quality: string) => {
        const threeCameraData = {
            position: {
                x: renderData.camera.position[0],
                y: renderData.camera.position[1],
                z: renderData.camera.position[2]
            },
            rotation: {
                x: renderData.camera.rotation[0],
                y: renderData.camera.rotation[1],
                z: renderData.camera.rotation[2]
            },
            target: {
                x: renderData.camera.target[0],
                y: renderData.camera.target[1],
                z: renderData.camera.target[2]
            },
            fov: renderData.camera.fov || 50,
            near: renderData.camera.near || 0.1,
            far: renderData.camera.far || 1000
        };

        const blenderCameraData = BlenderCameraConverter.convertCamera(threeCameraData);
        const blenderTargetData = BlenderCameraConverter.createCameraTarget(threeCameraData.target);
        const blenderScript = BlenderCameraConverter.generateBlenderScript(threeCameraData);

        // Safety check for lighting
        const lighting = renderData.lighting || {};

        return {
            blender_camera: blenderCameraData,
            blender_target: blenderTargetData,
            blender_script: blenderScript,
            threejs_camera: threeCameraData,
            coordinate_system: "right_handed_y_up",
            target_coordinate_system: "right_handed_z_up",
            _lightingSettings: lighting,
            ambient_light: { intensity: lighting.ambient ?? 0.15 },
            directional_light: {
                intensity: lighting.directional ?? 3.0,
                position: lighting.directionalPosition ?? { x: 0, y: 100, z: 0 },
                color: lighting.directionalColor ?? { r: 1, g: 1, b: 1 },
                target: lighting.directionalTarget ?? { x: 0, y: 0, z: 0 },
                cast_shadow: lighting.directionalCastShadow ?? true,
                shadow_map_size: lighting.directionalShadowMapSize ?? 1024,
                shadow_bias: lighting.directionalShadowBias ?? -0.0001
            },
            floor_plan_data: JSON.stringify(project),
            timestamp: Date.now(),
            aspect_ratio: renderAspectRatio,
            render_quality: quality,
            day_render: (lighting.timeOfDay || 'day') === 'day',
            night_render: lighting.timeOfDay === 'night',
        };
    };

    const processScreenshotToDataURL = async (shot: any) => {
        const canvas = document.createElement('canvas');
        canvas.width = shot.width;
        canvas.height = shot.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        const idata = new ImageData(shot.imageData as any, shot.width, shot.height);
        ctx.putImageData(idata, 0, 0);
        return canvas.toDataURL('image/png');
    };

    /** DEV-ONLY: instantly downloads the screenshot locally so you can inspect it
     *  without uploading to any server. Stripped out in production builds. */
    const devDownloadScreenshot = (dataURL: string | null, label = 'screenshot') => {
        if (!import.meta.env.DEV || !dataURL) return;
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const a = document.createElement('a');
        a.href = dataURL;
        a.download = `zlendo-${label}-${ts}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        console.info(`[DEV] Screenshot downloaded: ${a.download} (${Math.round(dataURL.length / 1024)} KB)`);
    };

    const handleConfirmRender = async () => {
        const type = confirmState.type;
        if (!type || !user?.userId || !projectBasicDetails?.projectId) return;

        setConfirmState({ open: false, type: null });
        showNotification(`Starting ${type === 'AI' ? 'AI' : 'Realistic'} Render...`, 'info');

        try {
            let response;
            const aspect = getAspectRatio(renderAspectRatio);
            const dims = getResolutionDims(renderResolution, aspect);
            const projectIdStr = projectBasicDetails.projectId.toString();

            setRenderLoader({ loading: true, type, step: 'SCREENSHOT' });

            if (type === 'REALISTIC') {
                if (renderResolution === 'Draft') {
                    const cooldown = useUIStore.getState().cooldowns.draft;
                    if (cooldown > 0) {
                        showNotification(`Please wait ${cooldown}s before generating another draft.`, 'warning');
                        return;
                    }

                    const shot = await RenderWorkerManager.requestScreenshot({
                        width: dims.width, height: dims.height,
                        aspectRatio: aspect, clearAreaPercentage: 100
                    });

                    setRenderLoader({ step: 'RENDER' });
                    const dataURL = await processScreenshotToDataURL(shot);
                    devDownloadScreenshot(dataURL, 'draft-render');
                    const featureCode = featureStatusMap[FEATURE.IMAGE_RENDERING_DRAFT]?.featureCode;
                    if (dataURL) {
                        await RenderService.uploadScreenshot(projectIdStr, user.userId, dataURL,
                            {
                                renderType: 'screenshot',
                                renderQuality: featureCode
                            }
                        );
                        showNotification('Draft preview saved to gallery!', 'success');
                        useUIStore.getState().startCooldown('draft', () => {
                            useUserFeatureStore.getState().fetchUserSubscriptionFeatures(user.userId);
                        });
                    }
                } else {
                    const renderData = await RenderWorkerManager.requestRenderData();
                    const richPayload = constructBlenderPayload(project, renderData, renderResolution);

                    // Map resolution to feature constant
                    const resMap: Record<string, string> = {
                        'Draft': FEATURE.IMAGE_RENDERING_DRAFT,
                        'HD': FEATURE.IMAGE_RENDERING_HD,
                        '720p': FEATURE.IMAGE_RENDERING_HD,
                        'Full HD': FEATURE.IMAGE_RENDERING_FULLHD,
                        '1080p': FEATURE.IMAGE_RENDERING_FULLHD,
                        '2K': FEATURE.IMAGE_RENDERING_QUADHD,
                        'QHD': FEATURE.IMAGE_RENDERING_QUADHD,
                        '4K': FEATURE.IMAGE_RENDERING_4K,
                        '6K': FEATURE.IMAGE_RENDERING_6K,
                        '8K': FEATURE.IMAGE_RENDERING_8K,
                        '12K': FEATURE.IMAGE_RENDERING_12K,
                    };

                    const featureKey = resMap[renderResolution] || FEATURE.IMAGE_RENDERING_HD;
                    const featureCode = featureStatusMap[featureKey]?.featureCode;

                    response = await RenderService.startRealisticRender(projectIdStr, user.userId, richPayload, {
                        renderType: 'realistic',
                        renderQuality: featureCode
                    });
                }
            } else {
                const shot = await RenderWorkerManager.requestScreenshot({
                    width: dims.width, height: dims.height,
                    aspectRatio: aspect, clearAreaPercentage: 100
                });

                setRenderLoader({ step: 'RENDER' });
                const dataURL = await processScreenshotToDataURL(shot);
                devDownloadScreenshot(dataURL, 'ai-render');

                if (dataURL) {
                    setRenderLoader({ step: 'AI_RENDER' });
                    response = await RenderService.startAIRender(projectIdStr, user.userId, dataURL, {
                        renderType: 'Ai Rendor',
                        renderQuality: aiFeature?.featureCode,
                    });
                }
            }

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
            if (user?.userId) {
                useUserFeatureStore.getState().fetchUserSubscriptionFeatures(user.userId);
            }
            setRenderLoader({ loading: false });
        }
    };

    const isDraftCooldown = renderResolution === 'Draft' && useUIStore.getState().cooldowns.draft > 0;

    // Resolve current feature key and check enablement
    const resMap: Record<string, string> = {
        'Draft': FEATURE.IMAGE_RENDERING_DRAFT,
        'HD': FEATURE.IMAGE_RENDERING_HD,
        '720p': FEATURE.IMAGE_RENDERING_HD,
        'Full HD': FEATURE.IMAGE_RENDERING_FULLHD,
        '1080p': FEATURE.IMAGE_RENDERING_FULLHD,
        '2K': FEATURE.IMAGE_RENDERING_QUADHD,
        'QHD': FEATURE.IMAGE_RENDERING_QUADHD,
        '4K': FEATURE.IMAGE_RENDERING_4K,
        '6K': FEATURE.IMAGE_RENDERING_6K,
        '8K': FEATURE.IMAGE_RENDERING_8K,
        '12K': FEATURE.IMAGE_RENDERING_12K,
    };

    const currentFeatureKey = resMap[renderResolution] || FEATURE.IMAGE_RENDERING_HD;
    const isCurrentResEnabled = featureStatusMap[currentFeatureKey]?.isEnabled ?? false;

    const showUpgrade = confirmState.type === 'AI' ? !isAIEnabled : !isCurrentResEnabled;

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
                <Tooltip title={isDraftCooldown ? `Cooldown active: ${useUIStore.getState().cooldowns.draft}s remaining` : "Photo-realistic cloud render"} arrow placement="top">
                    <Box
                        sx={{
                            ...commonBtnStyle,
                            background: isDraftCooldown 
                                ? theme.palette.action.disabledBackground 
                                : theme.palette.primary.main,
                            color: '#fff',
                            opacity: isDraftCooldown ? 0.7 : 1,
                            cursor: isDraftCooldown ? 'not-allowed' : 'pointer',
                            boxShadow: isDraftCooldown ? 'none' : `0 4px 12px ${theme.palette.primary.main}44`,
                            '&:hover': !isDraftCooldown ? {
                                background: theme.palette.primary.dark,
                                transform: 'translateY(-1px)',
                                boxShadow: `0 6px 16px ${theme.palette.primary.main}66`,
                            } : {},
                        }}
                        onClick={() => !isDraftCooldown && handleOpenConfirm('REALISTIC')}
                    >
                        <Camera size={18} />
                        <Typography component="span" sx={{ fontSize: 'inherit', fontWeight: 'inherit' }}>
                            {renderResolution === 'Draft' && useUIStore.getState().cooldowns.draft > 0
                                ? `Cooldown: ${useUIStore.getState().cooldowns.draft}s`
                                : 'Realistic Render'}
                        </Typography>
                    </Box>
                </Tooltip>

                {/* AI Render */}
               
                    <Tooltip title={isAIEnabled ? "Enhance with AI" : FEATURE.UPGRADE_PLAN_MESSAGE} arrow placement="top">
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
                
            </Box>

            {/* Confirmation Dialog */}
            <CommonConfirmation
                open={confirmState.open}
                title={confirmState.type === 'AI' ? 'Confirm AI Enhancement' : 'Confirm Realistic Render'}
                message={
                    showUpgrade
                        ? `The selected ${confirmState.type === 'AI' ? 'AI' : renderResolution} render quality is not available on your current plan. Please upgrade to unlock this feature.`
                        : confirmState.type === 'AI'
                            ? `You are about to start an AI-enhanced stylized render at ${renderResolution} (${renderAspectRatio}). This process will consume cloud credits and take approximately 2-3 minutes. Do you want to proceed?`
                            : `This will trigger a high-fidelity cloud render of your current scene at ${renderResolution} resolution with a ${renderAspectRatio} aspect ratio. You will be notified once the final image is ready. Proceed?`
                }
                confirmLabel="Start Rendering"
                onConfirm={handleConfirmRender}
                onCancel={() => setConfirmState({ open: false, type: null })}
                severity={showUpgrade ? 'error' : (confirmState.type === 'AI' ? 'info' : 'warning')}
                customConfirmButton={showUpgrade ? (
                    <UpgradeButton 
                        onClick={() => setConfirmState({ open: false, type: null })}
                        sx={{ px: 4, py: 1.2, borderRadius: '10px' }}
                    />
                ) : undefined}
            />
        </>
    );
};
