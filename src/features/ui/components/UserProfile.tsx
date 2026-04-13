import { 
    Box, 
    Avatar, 
    Popover, 
    Typography, 
    Button
} from '@mui/material';
import { 
    Mail,
    Shield
} from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { lt, dk } from '../right-panel/theme';
import { useAuthStore } from '../../../store/authStore';
import { useSceneStore } from '../../../store/sceneStore';
import { ProjectService } from '../../../services/projectService';
import { CommonConfirmation } from './CommonConfirmation';

import React, { useState } from 'react';

const UserProfile: React.FC = () => {
    const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
    const [showExitConfirm, setShowExitConfirm] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    const auth = useAuthStore();
    const { saveStatus, setSaveStatus } = useUIStore();
    const project = useSceneStore(s => s.project);
    const appTheme = useUIStore((s: any) => s.theme);
    const t = appTheme === 'dark' ? dk : lt;

    const handleClick = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
    };

    const handleClose = () => {
        setAnchorEl(null);
    };

    const performExit = () => {
        let url = (import.meta as any).env.VITE_APPLICATION_URL;
        if (url) {
            // Ensure proper slash joining
            const baseUrl = url.endsWith('/') ? url.slice(0, -1) : url;
            window.location.href = `${baseUrl}/dashboard`;
        }
    };

    const handleExitClick = () => {
        handleClose();
        if (saveStatus === 'DIRTY') {
            setShowExitConfirm(true);
        } else {
            performExit();
        }
    };

    const handleSaveAndExit = async () => {
        setIsSaving(true);
        try {
            const payload = {
                activity: "ManualSave",
                buildingLayoutJson: JSON.stringify(project),
                moduleName: "FloorPlanModule",
                projectId: auth.projectBasicDetails?.projectId
            };
            await ProjectService.saveProject(payload);
            setSaveStatus('SAVED');
            performExit();
        } catch (error) {
            console.error('Save failed on exit:', error);
            setIsSaving(false);
        }
    };

    const open = Boolean(anchorEl);

    // Mock User Data
    const userData = {...auth.user};

    return (
        <>
            <Box
                onClick={handleClick}
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.25,
                    p: 0.5,
                    borderRadius: '24px',
                    cursor: 'pointer',
                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                    border: `1px solid ${t.border}`,
                    bgcolor: open ? t.accent + '11' : 'transparent',
                    '&:hover': {
                        bgcolor: appTheme === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)',
                        borderColor: t.accent + '66'
                    }
                }}
            >
                <Avatar 
                    src={userData.coverProfileUrl || ""} 
                    sx={{ 
                        width: 28, 
                        height: 28, 
                        border: `1.5px solid ${t.accent}`,
                        boxShadow: `0 0 8px ${t.accent}33`
                    }} 
                />
                </Box>

            <Popover
                open={open}
                anchorEl={anchorEl}
                onClose={handleClose}
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'right',
                }}
                transformOrigin={{
                    vertical: 'top',
                    horizontal: 'right',
                }}
                PaperProps={{
                    sx: {
                        mt: 1.5,
                        width: 260,
                        borderRadius: '16px',
                        bgcolor: t.panelBg,
                        backgroundImage: 'none',
                        border: `1px solid ${t.border}`,
                        boxShadow: appTheme === 'dark' 
                            ? '0 12px 32px rgba(0,0,0,0.6)' 
                            : '0 12px 32px rgba(0,0,0,0.12)',
                        overflow: 'hidden'
                    }
                }}
            >
                {/* Profile Brief */}
                <Box sx={{ p: 2.5, bgcolor: appTheme === 'dark' ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.01)' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
                        <Avatar 
                            src={userData.coverProfileUrl || ""} 
                            sx={{ width: 48, height: 48, border: `2px solid ${t.accent}` }} 
                        />
                        <Box>
                            <Typography sx={{ fontWeight: 800, fontSize: '15px', color: t.headerColor }}>
                                {userData.userName}
                            </Typography>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.2 }}>
                                <Shield size={10} color={t.accent} />
                                <Typography sx={{ fontSize: '10px', fontWeight: 700, color: t.accent, textTransform: 'uppercase' }}>
                                    {userData.currentPlanId || ""}
                                </Typography>
                            </Box>
                        </Box>
                    </Box>
                    
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Mail size={12} color={t.textMuted} />
                            <Typography sx={{ fontSize: '12px', color: t.textMuted }}>{userData.emailId}</Typography>
                        </Box>
                    </Box>

                    <Button 
                        fullWidth 
                        size="small"
                        sx={{ 
                            mt: 2, 
                            bgcolor: t.accent + '22', 
                            color: t.accent,
                            fontWeight: 800,
                            borderRadius: '8px',
                            textTransform: 'none',
                            fontSize: '12px',
                            '&:hover': { bgcolor: t.accent + '33' }
                        }}
                    >
                        View Profile
                    </Button>

                    <Button 
                        fullWidth 
                        size="small"
                        onClick={handleExitClick}
                        sx={{ 
                            mt: 1, 
                            bgcolor: 'rgba(239, 68, 68, 0.1)', 
                            color: '#ef4444',
                            fontWeight: 800,
                            borderRadius: '8px',
                            textTransform: 'none',
                            fontSize: '12px',
                            '&:hover': { bgcolor: 'rgba(239, 68, 68, 0.2)' }
                        }}
                    >
                        Exit Tool
                    </Button>
                </Box>
            </Popover>

            <CommonConfirmation 
                open={showExitConfirm}
                title="Unsaved Changes"
                message="You have unsaved changes in your project. Would you like to save them before exiting?"
                confirmLabel="Save & Exit"
                secondaryConfirmLabel="Exit anyway"
                cancelLabel="Cancel"
                isLoading={isSaving}
                severity="warning"
                onConfirm={handleSaveAndExit}
                onSecondaryConfirm={performExit}
                onCancel={() => setShowExitConfirm(false)}
            />
        </>
    );
};



export default UserProfile;
