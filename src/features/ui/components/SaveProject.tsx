import React, { useEffect, useRef, useCallback } from 'react';
import { Box, Tooltip, useTheme, Typography } from '@mui/material';
import { Save, Loader2, CheckCircle2, RefreshCw } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { useSceneStore } from '../../../store/sceneStore';
import { useAuthStore } from '../../../store/authStore';
import { ProjectService } from '../../../services/projectService';

/**
 * SaveProject.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * A minimalist, "Current Trend" save indicator.
 * 
 * Design:
 * - Sleek, pill-shaped glass/border design.
 * - Pulse status dot.
 * - Crisp, secondary label.
 * - Minimal interference with the creative workflow.
 */
export const SaveProject: React.FC = () => {
    const theme = useTheme();
    const { saveStatus, setSaveStatus } = useUIStore();
    const project = useSceneStore(s => s.project);
    const lastProjectRef = useRef(project);

    const handleSave = useCallback(async () => {
        if (useUIStore.getState().saveStatus === 'SAVING') return;

        setSaveStatus('SAVING');
        try {
            const currentProject = useSceneStore.getState().project;
            const auth = useAuthStore.getState();

            const payload = {
                activity: "ManualSave",
                buildingLayoutJson: JSON.stringify(currentProject),
                moduleName: "FloorPlanModule",
                projectId: auth.projectBasicDetails?.projectId
            };

            await ProjectService.saveProject(payload);
            setSaveStatus('SAVED');
            lastProjectRef.current = currentProject;
        } catch (error) {
            console.error('[SaveProject] Sync failed:', error);
            setSaveStatus('ERROR');
        }
    }, [setSaveStatus]);

    useEffect(() => {
        if (project !== lastProjectRef.current && saveStatus === 'SAVED') {
            setSaveStatus('DIRTY');
        }
    }, [project, saveStatus, setSaveStatus]);

    useEffect(() => {
        const interval = setInterval(() => {
            const currentStatus = useUIStore.getState().saveStatus;
            if (currentStatus === 'DIRTY') {
                handleSave();
            }
        }, 3 * 60 * 1000);
        return () => clearInterval(interval);
    }, [handleSave]);

    // --- Visual Configuration (Modern Minimalist) ---
    const config = (() => {
        switch (saveStatus) {
            case 'SAVING':
                return {
                    color: theme.palette.info.main,
                    icon: <Loader2 size={14} style={{ animation: 'spin 1.5s linear infinite' }} />,
                    label: 'Syncing',
                    dotColor: theme.palette.info.main,
                    isPulsing: true,
                    tooltip: 'Cloud synchronization in progress...'
                };
            case 'SAVED':
                return {
                    color: theme.palette.success.main,
                    icon: <CheckCircle2 size={14} />,
                    label: 'Up to Date',
                    dotColor: theme.palette.success.main,
                    isPulsing: false,
                    tooltip: 'All changes are safely synced to the cloud'
                };
            case 'DIRTY':
                return {
                    color: theme.palette.warning.main,
                    icon: <Save size={14} />,
                    label: 'Sync Pending',
                    dotColor: theme.palette.warning.main,
                    isPulsing: true,
                    tooltip: 'Unsaved changes. Click to manually sync now.'
                };
            case 'ERROR':
                return {
                    color: theme.palette.error.main,
                    icon: <RefreshCw size={14} />,
                    label: 'Sync Error',
                    dotColor: theme.palette.error.main,
                    isPulsing: false,
                    tooltip: 'Network reachability failed. Click to retry sync.'
                };
            default:
                return {
                    color: theme.palette.text.secondary,
                    icon: <Save size={14} />,
                    label: 'Cloud Sync',
                    dotColor: theme.palette.divider,
                    isPulsing: false,
                    tooltip: 'Project state'
                };
        }
    })();

    return (
        <Tooltip title={config.tooltip} arrow placement="bottom">
            <Box
                onClick={handleSave}
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    px: '12px',
                    py: '6px',
                    borderRadius: '100px', // Perfect Pill
                    cursor: (saveStatus === 'SAVING' || saveStatus === 'SAVED') ? 'default' : 'pointer',
                    bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)',
                    border: `1px solid ${theme.palette.divider}`,
                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                    ml: 1,
                    userSelect: 'none',
                    // Animations
                    '@keyframes spin': { from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(360deg)' } },
                    '@keyframes pulse': { '0%': { transform: 'scale(1)', opacity: 1 }, '50%': { transform: 'scale(1.4)', opacity: 0.4 }, '100%': { transform: 'scale(1)', opacity: 1 } },

                    '&:hover': (saveStatus !== 'SAVING' && saveStatus !== 'SAVED') ? {
                        bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
                        borderColor: config.color,
                        transform: 'translateY(-1px)',
                    } : {},
                    '&:active': { transform: 'translateY(0)' }
                }}
            >
                {/* Status Dot */}
                <Box
                    sx={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        bgcolor: config.dotColor,
                        transition: 'background-color 0.3s',
                        animation: config.isPulsing ? 'pulse 2s infinite ease-in-out' : 'none'
                    }}
                />

                {/* Content */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Box sx={{ color: config.color, display: 'flex' }}>
                        {config.icon}
                    </Box>
                    <Typography
                        variant="caption"
                        sx={{
                            fontSize: '0.75rem',
                            fontWeight: 800,
                            color: theme.palette.text.secondary,
                            letterSpacing: '0.01em',
                            fontFamily: 'Nunito, sans-serif'
                        }}
                    >
                        {config.label}
                    </Typography>
                </Box>
            </Box>
        </Tooltip>
    );
};
