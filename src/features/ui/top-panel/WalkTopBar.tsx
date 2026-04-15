import React from 'react';
import { Box, Typography, Tooltip, IconButton, useTheme } from '@mui/material';
import { 
    ChevronLeft
} from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import UserProfile from '../components/UserProfile';
import { Notification } from '../components/Notification';
import { SaveProject } from '../components/SaveProject';
import { ThemeToggle } from '../components/ThemeToggle';
import { UserFeatureList } from '../components/UserFeatureList';
import { useExit } from '../../../hooks/useExit';
import { CommonConfirmation } from '../components/CommonConfirmation';

export const WalkTopBar: React.FC = () => {
    const theme = useTheme();
    const { 
        setInteractionMode3D,
    } = useUIStore();

    const { 
        showExitConfirm, 
        setShowExitConfirm, 
        isSaving, 
        handleExitClick, 
        handleSaveAndExit, 
        performExit 
    } = useExit();

    const handleBack = () => {
        setInteractionMode3D('EDIT');
    };

    return (
        <Box
            component="header"
            sx={{
                height: "52px",
                zIndex: 100,
                position: "fixed",
                top: 0,
                left: 0,
                right: 0,
                borderBottomLeftRadius: theme.spacing(2),
                borderBottomRightRadius: theme.spacing(2),
                backgroundColor: theme.palette.background.paper,
                boxShadow: "0 2px 8px rgba(0, 0, 0, 0.08)",
                display: "flex",
                alignItems: "center",
                px: 2,
                gap: 1.5,
                width: "100%",
                border: `1px solid ${theme.palette.divider}`,
            }}
        >
            {/* Left section: Back + Logo + Title */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Tooltip title="Back to Editor">
                    <IconButton 
                        onClick={handleBack}
                        size="small"
                        sx={{ 
                            background: theme.palette.mode === 'dark' 
                                ? 'rgba(255,255,255,0.05)' 
                                : 'rgba(0,0,0,0.04)',
                            transition: 'all 0.2s',
                            '&:hover': { 
                                background: theme.palette.mode === 'dark' 
                                    ? 'rgba(255,255,255,0.1)' 
                                    : 'rgba(0,0,0,0.08)',
                                transform: 'translateX(-2px)'
                            }
                        }}
                    >
                        <ChevronLeft size={20} />
                    </IconButton>
                </Tooltip>
                
                <Box 
                    onClick={handleExitClick}
                    sx={{ 
                        cursor: 'pointer', 
                        display: 'flex', 
                        alignItems: 'center',
                        transition: 'transform 0.2s',
                        '&:hover': { transform: 'scale(1.02)' },
                        '&:active': { transform: 'scale(0.98)' }
                    }}
                >
                    <img 
                        src="/Zrealty_logo.svg" 
                        alt="Logo" 
                        style={{ height: 28, width: 'auto' }} 
                    />
                </Box>
                
                <Box sx={{ display: 'flex', flexDirection: 'column', ml: 0.5 }}>
                    <Typography 
                        variant="subtitle1" 
                        sx={{ 
                            fontWeight: 800, 
                            color: theme.palette.text.primary,
                            fontFamily: 'Nunito, sans-serif',
                            lineHeight: 1.1,
                            fontSize: '0.95rem'
                        }}
                    >
                        360 Realistic Walkthrough
                    </Typography>
                    <Typography 
                        variant="caption" 
                        sx={{ 
                            color: theme.palette.text.secondary,
                            opacity: 0.7,
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            letterSpacing: '0.02em',
                            textTransform: 'uppercase'
                        }}
                    >
                        Immersive First-Person View
                    </Typography>
                </Box>
            
            </Box>

        

            {/* Right section: Theme + UserProfile */}
            <Box sx={{ ml: 'auto', display: 'flex', gap: 1.5, alignItems: 'center' }}>
                <ThemeToggle />
                    <UserFeatureList />
                <SaveProject />
                <Notification />
                <Box sx={{ width: '1px', height: 24, bgcolor: 'divider', mx: 0.5 }} />
                <UserProfile />
            </Box>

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
        </Box>
    );
};
