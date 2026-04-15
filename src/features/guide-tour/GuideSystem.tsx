import React, { useState } from 'react';
import { Box, Typography, Tooltip, IconButton, useTheme, Menu, MenuItem, ListItemIcon, ListItemText } from '@mui/material';
import {
    HelpOutline as HelpOutlineIcon,
    AdsClick as AdsClickIcon,
    Route as RouteIcon,
} from '@mui/icons-material';
import { styled } from '@mui/material/styles';

// ============================================
// Styled Components for the Help Menu (as seen in image)
// ============================================

const StyledMenu = styled(Menu)(({ theme }) => ({
    '& .MuiPaper-root': {
        borderRadius: 16,
        marginTop: theme.spacing(1),
        minWidth: 220,
        boxShadow: '0px 10px 40px rgba(0, 0, 0, 0.12)',
        border: '1px solid rgba(0, 0, 0, 0.04)',
        padding: '8px 0',
    },
}));

const StyledMenuItem = styled(MenuItem)(({ theme }) => ({
    padding: '14px 20px',
    transition: 'all 0.2s ease',
    '&:hover': {
        backgroundColor: `${theme.palette.primary.main}08`,
        '& .MuiListItemIcon-root': {
            color: theme.palette.primary.main,
            transform: 'scale(1.1)',
        },
        '& .MuiListItemText-primary': {
            color: theme.palette.primary.main,
        }
    },
    '& .MuiListItemIcon-root': {
        minWidth: 40,
        color: 'rgba(0, 0, 0, 0.6)',
        transition: 'all 0.2s ease',
    },
    '& .MuiListItemText-primary': {
        fontSize: '0.9rem',
        fontWeight: 600,
        color: 'rgba(0, 0, 0, 0.75)',
        transition: 'all 0.2s ease',
    }
}));

interface GuideSystemProps {
    onShortcutsClick?: () => void;
    onTourClick?: () => void;
}

// Imports from the guide-tour directory
import ProductTour from './Tour';
import ShortcutsModal from './ShortcutsModal';

// Static steps for the tour
const tourSteps = [
    {
        id: 'build',
        title: 'Build Tools',
        description: 'Start by drawing walls and defining rooms. You can find all the architectural tools here.',
        targetId: 'toolbar-tool-build',
        position: 'right' as const,
        media: { type: 'gif' as const, src: '/src/Product_Tour/Buildtools.gif' }
    },
    {
        id: '2d-3d',
        title: 'Interactive 3D View',
        description: 'Switch instantly between 2D planning and immersive 3D walkthroughs.',
        targetId: 'view-mode-selector',
        position: 'bottom' as const,
        media: { type: 'gif' as const, src: '/src/Product_Tour/2D to 3D.gif' }
    },
    {
        id: 'layer-plan',
        title: 'Manage Layers',
        description: 'Organize your project with layers. Add, remove, or hide floors easily.',
        targetId: 'toolbar-tool-layer-plan',
        position: 'right' as const,
        media: { type: 'gif' as const, src: '/src/Product_Tour/FloorPlan.gif' }
    },
    {
        id: 'models',
        title: '3D Asset Library',
        description: 'Choose from thousands of 3D models to furnish and decorate your space.',
        targetId: 'toolbar-tool-models',
        position: 'right' as const,
        media: { type: 'gif' as const, src: '/src/Product_Tour/Models.gif' }
    },
    {
        id: 'ai-inspiration',
        title: 'AI Design Assistant',
        description: 'Get creative inspiration for your interiors with our AI-powered tool.',
        targetId: 'toolbar-tool-ai-inspiration',
        position: 'right' as const,
        media: { type: 'gif' as const, src: '/src/Product_Tour/Ai-Inspiration.gif' }
    },
    {
        id: 'render',
        title: 'Photorealistic Rendering',
        description: 'Generate high-quality 4K renders of your designs with a single click.',
        targetId: 'toolbar-tool-render',
        position: 'right' as const,
        media: { type: 'gif' as const, src: '/src/Product_Tour/4KRender.gif' }
    },
    {
        id: 'vastu',
        title: 'Vastu Analysis',
        description: 'Check the Vastu compliance of your home layout for positive energy.',
        targetId: 'toolbar-tool-vastu',
        position: 'right' as const,
        media: { type: 'gif' as const, src: '/src/Product_Tour/Vastu.gif' }
    },
    {
        id: 'cost',
        title: 'Budgeting & Costing',
        description: 'Get real-time cost estimates for your construction and furnishing.',
        targetId: 'toolbar-tool-cost',
        position: 'right' as const,
        media: { type: 'gif' as const, src: '/src/Product_Tour/Cost-Estimation.gif' }
    },
    {
        id: 'export-plan',
        title: 'Export & Share',
        description: 'Export your final floorplans as high-resolution images or PDFs.',
        targetId: 'toolbar-tool-export-plan',
        position: 'right' as const,
        media: { type: 'gif' as const, src: '/src/Product_Tour/ExportPlan.gif' }
    },
    {
        id: 'guide',
        title: 'Help & Shortcuts',
        description: 'Need help? Access all shortcuts and this guide anytime from here.',
        targetId: 'toolbar-tool-guide',
        position: 'right' as const,
        media: { type: 'gif' as const, src: '/src/Product_Tour/ShortCut.gif' }
    },
];

export const GuideSystem: React.FC<GuideSystemProps> = ({
    onShortcutsClick = () => console.log('Shortcuts clicked'),
    onTourClick = () => console.log('Tour clicked')
}) => {
    const theme = useTheme();
    const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
    const [isTourOpen, setIsTourOpen] = useState(false);
    const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
    const [currentStep, setCurrentStep] = useState(0);

    const open = Boolean(anchorEl);

    const handleClick = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
    };

    const handleClose = () => {
        setAnchorEl(null);
    };

    const handleStartTour = () => {
        setCurrentStep(0);
        setIsTourOpen(true);
        handleClose();
        if (onTourClick) onTourClick();
    };

    const handleOpenShortcuts = () => {
        setIsShortcutsOpen(true);
        handleClose();
        if (onShortcutsClick) onShortcutsClick();
    };

    const HELP_CENTER_URL = 'https://helpcenter.zlendorealty.com/';

    return (
        <Box
            id="toolbar-tool-guide"
            sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.3,
                width: '100%',
                py: { xs: 0.5, sm: 0.75, md: 1 },
            }}
        >
            <Tooltip title="Help & Shortcuts" placement="right" arrow disableInteractive>
                <IconButton
                    id="guide-button" // Adding ID for tour targeting if needed
                    onClick={handleClick}
                    sx={{
                        width: 40,
                        height: 40,
                        color: theme.palette.primary.main,
                        backgroundColor: open ? `${theme.palette.primary.main}15` : "transparent",
                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                        "&:hover": {
                            backgroundColor: `${theme.palette.primary.main}10`,
                            transform: 'translateY(-2px)',
                        },
                    }}
                >
                    <HelpOutlineIcon />
                </IconButton>
            </Tooltip>
            {/* ... typography omitted for brevity in replacement ... */}
            <Typography
                variant="caption"
                sx={{
                    fontSize: { xs: '0.5rem', sm: '0.55rem', md: '0.6rem' },
                    fontWeight: 600,
                    textAlign: 'center',
                    color: theme.palette.primary.main,
                    lineHeight: 1.1,
                    letterSpacing: '0.02em',
                }}
            >
                Guide
            </Typography>

            {/* The Help Menu UI from the image */}
            <StyledMenu
                anchorEl={anchorEl}
                open={open}
                onClose={handleClose}
                anchorOrigin={{
                    vertical: 'top',
                    horizontal: 'left',
                }}
                transformOrigin={{
                    vertical: 'bottom',
                    horizontal: 'left',
                }}
                elevation={0}
                disableScrollLock
            >
                <StyledMenuItem onClick={handleOpenShortcuts}>
                    <ListItemIcon>
                        <AdsClickIcon />
                    </ListItemIcon>
                    <ListItemText primary="Navigation & Hotkeys" />
                </StyledMenuItem>

                <StyledMenuItem onClick={handleStartTour}>
                    <ListItemIcon>
                        <RouteIcon />
                    </ListItemIcon>
                    <ListItemText primary="Start Product Tour" />
                </StyledMenuItem>

                <StyledMenuItem onClick={() => { window.open(HELP_CENTER_URL, '_blank'); handleClose(); }}>
                    <ListItemIcon>
                        <HelpOutlineIcon />
                    </ListItemIcon>
                    <ListItemText primary="Help Center" />
                </StyledMenuItem>
            </StyledMenu>

            {/* Functional Components */}
            <ProductTour
                open={isTourOpen}
                onClose={() => setIsTourOpen(false)}
                steps={tourSteps}
                currentStep={currentStep}
                onStepChange={setCurrentStep}
            />

            <ShortcutsModal
                open={isShortcutsOpen}
                onClose={() => setIsShortcutsOpen(false)}
            />
        </Box>
    );
};
