import React from 'react';
import { Box } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { useUIStore } from '../../../store/uiStore';
import { VideoStoryboardPanel } from '../../video-render/components/VideoStoryboardPanel';
import { Toolbar } from './Toolbar';
import { RenderWalkSidebar } from './RenderWalkSidebar';

/**
 * LeftPanel.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Central dispatcher for the left sidebar.
 *
 * Switches between specialized left panels based on the current mode:
 * 1. Camera Studio → Collapsible Storyboard panel
 * 2. WALK / RENDER → RenderWalkSidebar (Environment + render settings)
 * 3. Default       → Toolbar (Build / Furnish / Model tools)
 */

const CameraStudioLeftContent: React.FC = () => {
    const leftPanelOpen = useUIStore(s => s.cameraStudio.leftPanelOpen);
    const setCameraStudioLeftPanel = useUIStore(s => s.setCameraStudioLeftPanel);
    const theme = useTheme();
    const isDark = theme.palette.mode === 'dark';

    return (
        <>
            {/* Storyboard panel — absolute, slides in/out via left */}
            <Box sx={{
                position: 'absolute',
                zIndex: 101,
                left: leftPanelOpen ? 0 : '-280px',
                top: 0,
                bottom: 0,
                width: 280,
                overflow: 'hidden',
                backgroundColor: isDark ? 'rgba(10, 17, 32, 0.96)' : 'rgba(255, 255, 255, 0.9)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                borderRight: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                boxShadow: isDark ? '2px 0 12px rgba(0, 0, 0, 0.4)' : '2px 0 12px rgba(0, 0, 0, 0.04)',
                transition: 'left 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
            }}>
                <VideoStoryboardPanel />
            </Box>

            {/* Toggle button — matches Toolbar.tsx toggle style */}
            <Box
                onClick={() => setCameraStudioLeftPanel(!leftPanelOpen)}
                sx={{
                    position: 'absolute',
                    left: leftPanelOpen ? 280 : 0,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    zIndex: 102,
                    width: 20,
                    height: 38,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isDark ? 'rgba(14, 22, 33, 0.9)' : 'rgba(255, 255, 255, 0.34)',
                    borderRadius: '0 20px 20px 0',
                    boxShadow: '2px 0 8px rgba(0, 0, 0, 0.08)',
                    cursor: 'pointer',
                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                    border: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                    borderLeft: 'none',
                    '&:hover': {
                        backgroundColor: theme.palette.primary.main,
                        color: 'white',
                        '& svg': { color: 'white' },
                    },
                    '& svg': {
                        fontSize: 18,
                        color: theme.palette.text.secondary,
                        transition: 'all 0.2s ease',
                    },
                }}
            >
                {leftPanelOpen ? <ChevronLeftIcon /> : <ChevronRightIcon />}
            </Box>
        </>
    );
};

export const LeftPanel: React.FC = () => {
    const isCameraStudioOpen = useUIStore(s => s.isCameraStudioOpen);
    const viewMode = useUIStore(s => s.viewMode);
    const interactionMode3D = useUIStore(s => s.interactionMode3D);

    if (isCameraStudioOpen) return <CameraStudioLeftContent />;

    if (viewMode === '3d' && (interactionMode3D === 'WALK' || interactionMode3D === 'RENDER')) {
        return <RenderWalkSidebar />;
    }

    return <Toolbar />;
};
