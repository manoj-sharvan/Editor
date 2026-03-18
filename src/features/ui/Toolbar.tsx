import React, { useState } from 'react';
import { Box, Typography, Tooltip, Collapse, IconButton, useTheme } from '@mui/material';
import {
    ChevronRight as ChevronRightIcon,
    ChevronLeft as ChevronLeftIcon,
    ExpandMore as ExpandMoreIcon,
    ExpandLess as ExpandLessIcon,
    Build as BuildIcon,
    AutoAwesome as AutoAwesomeIcon,
    CameraAlt as CameraAltIcon,
    HelpOutline as HelpOutlineIcon,
    FileDownload as FileDownloadIcon,
} from '@mui/icons-material';

import {
    DrawWallIcon, RoomSquareIcon,
    DoorSingleIcon, StructureBoxOpeningIcon, StructureColumnIcon,
    StructureBeamIcon, StairsIcon, StructureIcon, EditFurnishIcon,
    EditFloorPlanIcon, VastuIcon, RupeeIcon
} from '../../assets/icons/ZlendoIcons';

import { useUIStore } from '../../store/uiStore';

// ============================================
// Common Popover Components for Consistent Design
// ============================================

interface PopoverSectionProps {
    title: string;
    expanded: boolean;
    onToggle: () => void;
    children: React.ReactNode;
    isLast?: boolean;
}

const PopoverSection: React.FC<PopoverSectionProps> = ({
    title,
    expanded,
    onToggle,
    children,
    isLast = false,
}) => {
    const theme = useTheme();
    return (
        <Box>
            <Box
                onClick={onToggle}
                sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    px: 2,
                    py: 1.25,
                    cursor: "pointer",
                    backgroundColor: expanded ? "rgba(41, 176, 161, 0.04)" : "transparent",
                    borderBottom: !isLast || expanded ? "1px solid rgba(0, 0, 0, 0.06)" : "none",
                    transition: "all 0.2s ease",
                    "&:hover": {
                        backgroundColor: "rgba(41, 176, 161, 0.08)",
                    },
                }}
            >
                <Typography
                    variant="subtitle2"
                    sx={{
                        fontWeight: 600,
                        fontSize: "0.8rem",
                        color: expanded ? theme.palette.primary.main : theme.palette.text.primary,
                        transition: "color 0.2s ease",
                    }}
                >
                    {title}
                </Typography>
                <Box
                    sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: 24,
                        height: 24,
                        borderRadius: "6px",
                        backgroundColor: expanded ? `${theme.palette.primary.main}15` : "transparent",
                        transition: "all 0.2s ease",
                    }}
                >
                    {expanded ? (
                        <ExpandLessIcon sx={{ color: theme.palette.primary.main, fontSize: 18 }} />
                    ) : (
                        <ExpandMoreIcon sx={{ color: theme.palette.text.secondary, fontSize: 18 }} />
                    )}
                </Box>
            </Box>
            <Collapse in={expanded}>
                <Box sx={{ p: 1.5, backgroundColor: "rgba(0, 0, 0, 0.01)" }}>
                    {children}
                </Box>
            </Collapse>
        </Box>
    );
};

interface PopoverGridProps {
    children: React.ReactNode;
    columns?: number;
}

const PopoverGrid: React.FC<PopoverGridProps> = ({ children, columns = 3 }) => (
    <Box
        sx={{
            display: "grid",
            gridTemplateColumns: `repeat(${columns}, 1fr)`,
            gap: 1,
        }}
    >
        {children}
    </Box>
);

interface PopoverItemProps {
    icon: React.ReactNode;
    label: string;
    onClick: () => void;
    badge?: string;
    disabled?: boolean;
}

const PopoverItem: React.FC<PopoverItemProps> = ({ icon, label, onClick, badge, disabled = false }) => {
    const theme = useTheme();
    const isDark = useUIStore((s) => s.theme) === 'dark';
    return (
        <Box
            onClick={disabled ? undefined : onClick}
            sx={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                p: 1,
                borderRadius: "10px",
                cursor: disabled ? "not-allowed" : "pointer",
                transition: "all 0.2s ease",
                position: "relative",
                opacity: disabled ? 0.5 : 1,
                "&:hover": {
                    backgroundColor: disabled ? "transparent" : `${theme.palette.primary.main}12`,
                    transform: disabled ? "none" : "translateY(-2px)",
                    "& .popover-icon-box": {
                        borderColor: disabled ? "rgba(0, 0, 0, 0.08)" : theme.palette.primary.main,
                        boxShadow: disabled ? "none" : `0 4px 12px ${theme.palette.primary.main}25`,
                    },
                    "& .popover-label": {
                        color: disabled ? theme.palette.text.secondary : theme.palette.primary.main,
                    },
                },
                "&:active": {
                    transform: disabled ? "none" : "translateY(0)",
                },
            }}
        >
            {badge && (
                <Box
                    sx={{
                        position: "absolute",
                        top: 4,
                        right: 4,
                        backgroundColor: theme.palette.primary.main,
                        color: "white",
                        fontSize: "0.55rem",
                        fontWeight: 600,
                        px: 0.5,
                        py: 0.15,
                        borderRadius: "4px",
                        lineHeight: 1,
                    }}
                >
                    {badge}
                </Box>
            )}
            <Box
                className="popover-icon-box"
                sx={{
                    width: 44,
                    height: 44,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: isDark ? '#0e1e2e' : '#ffffff',
                    border: isDark ? '1.5px solid rgba(0, 229, 255, 0.15)' : '1.5px solid rgba(0, 0, 0, 0.08)',
                    borderRadius: "10px",
                    mb: 0.5,
                    transition: "all 0.2s ease",
                    "& svg": {
                        width: 24,
                        height: 24,
                        color: theme.palette.text.secondary,
                    },
                }}
            >
                {icon}
            </Box>
            <Typography
                className="popover-label"
                variant="caption"
                sx={{
                    fontSize: "0.65rem",
                    fontWeight: 500,
                    textAlign: "center",
                    color: theme.palette.text.secondary,
                    lineHeight: 1.2,
                    maxWidth: "100%",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    transition: "color 0.2s ease",
                }}
            >
                {label}
            </Typography>
        </Box>
    );
};

// ============================================
// Main Toolbar Component
// ============================================

export const Toolbar: React.FC = () => {
    const theme = useTheme();
    const activeTool = useUIStore((s) => s.tool);
    const setTool = useUIStore((s) => s.setTool);
    const isDark = useUIStore((s) => s.theme) === 'dark';

    const [isToolbarOpen, setIsToolbarOpen] = useState(true);

    const [buildAnchorEl, setBuildAnchorEl] = useState<HTMLElement | null>(null);
    const buildPopoverOpen = Boolean(buildAnchorEl);

    // Track which submenu blocks are expanded
    const [drawRoomExpanded, setDrawRoomExpanded] = useState(true);
    const [doorsWindowsExpanded, setDoorsWindowsExpanded] = useState(true);
    const [structuresExpanded, setStructuresExpanded] = useState(true);

    const toolsConfig = [
        {
            id: 'build',
            icon: <BuildIcon />,
            title: "Build",
            handleFunction: (event: React.MouseEvent<HTMLElement>) => {
                if (buildPopoverOpen) {
                    setBuildAnchorEl(null);
                    setTool('select');
                } else {
                    setBuildAnchorEl(event.currentTarget);
                }
            },
            isActive: buildPopoverOpen || activeTool === 'wall' || activeTool === 'area' || activeTool === 'door' || activeTool === 'window',
        },
        {
            id: 'layer-plan',
            icon: <EditFloorPlanIcon />,
            title: "Layer Plan",
            handleFunction: () => setTool('measure'), // Temporary mapping
            isActive: activeTool === 'measure',
        },
        {
            id: 'models',
            icon: <EditFurnishIcon />,
            title: "Models",
            handleFunction: () => setTool('item'),
            isActive: activeTool === 'item',
        },
        {
            id: 'ai-inspiration',
            icon: <AutoAwesomeIcon />, // Using MUI instead of exactly copying due to size, visual is identical
            title: "AI Inspiration",
            handleFunction: () => { },
            isActive: false,
        },
        {
            id: 'render',
            icon: <CameraAltIcon />,
            title: "Render",
            handleFunction: () => { },
            isActive: false,
        },
        {
            id: 'vastu',
            icon: <VastuIcon />,
            title: "Vastu",
            handleFunction: () => { },
            isActive: false,
        },
        {
            id: 'cost',
            icon: <RupeeIcon />,
            title: "Cost",
            handleFunction: () => { },
            isActive: false,
        },
        {
            id: 'export-plan',
            icon: <FileDownloadIcon sx={{ fontSize: 'inherit' }} />,
            title: "Export Plan",
            handleFunction: () => { },
            isActive: false,
        },
    ];

    const renderToolButton = (tool: typeof toolsConfig[0]) => {
        const isActive = tool.isActive;
        const isDisabled = (tool as any).disabled;

        return (
            <Box
                key={tool.id}
                sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 0.5,
                    width: '100%',
                    position: 'relative',
                    transition: 'all 0.25s ease',
                    py: { xs: 0.3, sm: 0.4, md: 0.5 },
                    opacity: isDisabled ? 0.5 : 1,
                    flexShrink: 0,
                    '&:hover': {
                        transform: isDisabled ? 'none' : 'scale(1.02)',
                    },
                }}
            >
                {/* Active indicator line */}
                {isActive && (
                    <Box
                        sx={{
                            position: 'absolute',
                            left: 0,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            width: '3px',
                            height: '70%',
                            background: theme.palette.primary.main,
                            borderRadius: '0 3px 3px 0',
                        }}
                    />
                )}

                <Tooltip title={tool.title} placement="right" arrow disableInteractive>
                    <Box
                        onClick={isDisabled ? undefined : tool.handleFunction}
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: { xs: 24, sm: 26, md: 28 },
                            height: { xs: 24, sm: 26, md: 28 },
                            borderRadius: '8px',
                            cursor: isDisabled ? 'not-allowed' : 'pointer',
                            transition: 'all 0.2s ease',
                            backgroundColor: isActive
                                ? `${theme.palette.primary.main}15`
                                : 'transparent',
                            color: theme.palette.primary.main, // Primary color for all icons
                            '&:hover': {
                                backgroundColor: isDisabled
                                    ? 'transparent'
                                    : `${theme.palette.primary.main}10`,
                                color: isDisabled
                                    ? theme.palette.primary.main
                                    : theme.palette.primary.main,
                            },
                            '& svg': {
                                width: { xs: '16px', sm: '18px', md: '20px' },
                                height: { xs: '16px', sm: '18px', md: '20px' },
                                fill: 'currentColor',
                                color: 'currentColor',
                            },
                        }}
                    >
                        {tool.icon}
                    </Box>
                </Tooltip>

                <Typography
                    variant="caption"
                    sx={{
                        fontSize: { xs: '0.5rem', sm: '0.55rem', md: '0.6rem' },
                        fontWeight: isActive ? 600 : 500,
                        textAlign: 'center',
                        color: theme.palette.primary.main, // Primary color for all labels
                        lineHeight: 1.1,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                    }}
                >
                    {tool.title}
                </Typography>
            </Box>
        );
    };

    return (
        <>
            {/* Left Sidebar - Full Height, Reduced Width, Background Blur */}
            <Box
                sx={{
                    position: "absolute",
                    zIndex: 101,
                    left: isToolbarOpen ? 0 : { xs: "-48px", sm: "-52px", md: "-56px" },
                    top: { xs: "56px", sm: "60px", md: "64px" },
                    bottom: { xs: "60px", sm: "70px", md: "80px" },
                    width: { xs: "52px", sm: "56px", md: "60px" },
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "space-between",
                    backgroundColor: isDark ? 'rgba(10, 17, 32, 0.96)' : 'rgba(255, 255, 255, 0.9)',
                    backdropFilter: "blur(16px)",
                    WebkitBackdropFilter: "blur(16px)",
                    borderRight: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                    boxShadow: isDark ? '2px 0 12px rgba(0, 0, 0, 0.4)' : '2px 0 12px rgba(0, 0, 0, 0.04)',
                    borderRadius: {
                        xs: "0 12px 12px 0",
                        sm: "0 14px 14px 0",
                        md: "0 16px 16px 0"
                    },
                    py: { xs: 0.75, sm: 1, md: 1.25 },
                    transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
                }}
            >
                {/* Top Section - Main Tools */}
                <Box
                    sx={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        width: "100%",
                        gap: 0,
                    }}
                >
                    {toolsConfig.map(renderToolButton)}
                </Box>

                {/* Toggle Button - Open/Close */}
                <Box
                    onClick={() => setIsToolbarOpen(!isToolbarOpen)}
                    sx={{
                        position: "absolute",
                        right: { xs: "-17px", sm: "-19px", md: "-21px" },
                        top: "50%",
                        transform: "translateY(-50%)",
                        width: { xs: "16px", sm: "18px", md: "20px" },
                        height: { xs: "30px", sm: "34px", md: "38px" },
                        display: buildPopoverOpen ? "none" : "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: isDark ? 'rgba(14, 22, 33, 0.9)' : 'rgba(255, 255, 255, 0.34)',
                        borderRadius: "0 20px 20px 0",
                        boxShadow: "2px 0 8px rgba(0, 0, 0, 0.08)",
                        cursor: "pointer",
                        transition: "all 0.2s ease",
                        border: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                        borderLeft: "none",
                        zIndex: 102,
                        "&:hover": {
                            backgroundColor: theme.palette.primary.main,
                            color: "white",
                            "& svg": { color: "white" },
                        },
                        "& svg": {
                            fontSize: { xs: "14px", sm: "16px", md: "18px" },
                            color: theme.palette.text.secondary,
                            transition: "all 0.2s ease",
                        },
                    }}
                >
                    {isToolbarOpen ? <ChevronLeftIcon /> : <ChevronRightIcon />}
                </Box>

                {/* Bottom Section - Guide Icon & AI Sparkles */}
                <Box
                    sx={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        width: "100%",
                        pb: 1,
                    }}
                >
                    <Box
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
                                sx={{
                                    width: 40,
                                    height: 40,
                                    color: theme.palette.primary.main,
                                    backgroundColor: "transparent",
                                    "&:hover": { backgroundColor: "transparent" },
                                }}
                            >
                                <HelpOutlineIcon />
                            </IconButton>
                        </Tooltip>
                        <Typography
                            variant="caption"
                            sx={{
                                fontSize: { xs: '0.5rem', sm: '0.55rem', md: '0.6rem' },
                                fontWeight: 500,
                                textAlign: 'center',
                                color: theme.palette.primary.main,
                                lineHeight: 1.1,
                            }}
                        >
                            Guide
                        </Typography>

                        {/* AI Assistant Chatbot Floating Button Equivalent */}
                        <Box sx={{ mt: 1.5 }}>
                            <Tooltip title="AI Assistant" placement="right" arrow disableInteractive>
                                <IconButton
                                    sx={{
                                        width: 44,
                                        height: 44,
                                        backgroundColor: theme.palette.primary.main,
                                        color: "white",
                                        boxShadow: `0 4px 14px ${theme.palette.primary.main}40`,
                                        "&:hover": {
                                            backgroundColor: theme.palette.primary.dark,
                                        },
                                        "& svg": {
                                            width: 24, height: 24
                                        }
                                    }}
                                >
                                    <AutoAwesomeIcon />
                                </IconButton>
                            </Tooltip>
                        </Box>
                    </Box>
                </Box>
            </Box>

            {/* Build Panel Submenu - Non-modal overlay for editor access */}
            {buildPopoverOpen && (
                <Box
                    sx={{
                        position: "absolute",
                        zIndex: 100,
                        left: isToolbarOpen ? { xs: "52px", sm: "56px", md: "60px" } : "16px",
                        top: { xs: "56px", sm: "60px", md: "64px" },
                        ml: 1.5,
                        width: { xs: 240, sm: 260, md: 280 },
                        maxHeight: "75vh",
                        borderRadius: "16px",
                        boxShadow: isDark ? '2px 4px 24px rgba(0,0,0,0.6)' : '2px 4px 24px rgba(0,0,0,0.12)',
                        border: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0,0,0,0.08)',
                        overflow: "hidden",
                        backgroundColor: isDark ? '#0e1621' : '#ffffff',
                        transition: "left 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
                        pointerEvents: "auto",
                    }}
                >
                    {/* Panel Header */}
                    <Box
                        sx={{
                            px: 2,
                            py: 1.5,
                            background: `linear-gradient(135deg, ${theme.palette.primary.main} 0%, ${theme.palette.primary.dark} 100%)`,
                            color: "white",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                        }}
                    >
                        <Typography variant="subtitle1" sx={{ fontWeight: 600, fontSize: "0.95rem" }}>
                            Build Tools
                        </Typography>
                        <IconButton
                            size="small"
                            onClick={() => setBuildAnchorEl(null)}
                            sx={{ color: "white", p: 0.5 }}
                        >
                            <ChevronLeftIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                    </Box>

                    {/* Scrollable Content */}
                    <Box sx={{ maxHeight: "calc(75vh - 56px)", overflowY: "auto" }}>
                        <PopoverSection
                            title="Draw Walls"
                            expanded={drawRoomExpanded}
                            onToggle={() => setDrawRoomExpanded(!drawRoomExpanded)}
                        >
                            <PopoverGrid>
                                <PopoverItem
                                    icon={<DrawWallIcon />}
                                    label="Straight Line"
                                    onClick={() => { setTool('wall'); setBuildAnchorEl(null); }}
                                />
                                <PopoverItem
                                    icon={<RoomSquareIcon />}
                                    label="Square Room"
                                    onClick={() => { setTool('area'); setBuildAnchorEl(null); }}
                                />
                            </PopoverGrid>
                        </PopoverSection>

                        <PopoverSection
                            title="Doors & Windows"
                            expanded={doorsWindowsExpanded}
                            onToggle={() => setDoorsWindowsExpanded(!doorsWindowsExpanded)}
                        >
                            <PopoverGrid>
                                <PopoverItem
                                    icon={<DoorSingleIcon />}
                                    label="Door"
                                    onClick={() => { setTool('door'); setBuildAnchorEl(null); }}
                                />
                                <PopoverItem
                                    icon={<DoorSingleIcon />}  // In actual ZRealty it uses window asset, let's substitute
                                    label="Window"
                                    onClick={() => { setTool('window'); setBuildAnchorEl(null); }}
                                />
                                <PopoverItem
                                    icon={<StructureBoxOpeningIcon />}
                                    label="Opening"
                                    onClick={() => { setBuildAnchorEl(null); }}
                                />
                            </PopoverGrid>
                        </PopoverSection>

                        <PopoverSection
                            title="Add structures"
                            expanded={structuresExpanded}
                            onToggle={() => setStructuresExpanded(!structuresExpanded)}
                        >
                            <PopoverGrid columns={3}>
                                <PopoverItem icon={<StructureColumnIcon />} label="Column" onClick={() => { setBuildAnchorEl(null); }} />
                                <PopoverItem icon={<StructureColumnIcon />} label="Circle Column" onClick={() => { setBuildAnchorEl(null); }} />
                                <PopoverItem icon={<StructureBeamIcon />} label="Beam" onClick={() => { setBuildAnchorEl(null); }} />
                                <PopoverItem icon={<StairsIcon />} label="Straight Staircase" onClick={() => { setBuildAnchorEl(null); }} />
                                <PopoverItem icon={<StairsIcon />} label="L Staircase" onClick={() => { setBuildAnchorEl(null); }} />
                                <PopoverItem icon={<StairsIcon />} label="U Staircase" onClick={() => { setBuildAnchorEl(null); }} />
                                <PopoverItem icon={<StructureIcon />} label="Steps" onClick={() => { setBuildAnchorEl(null); }} />
                                <PopoverItem icon={<StructureIcon />} label="False Ceiling" onClick={() => { setBuildAnchorEl(null); }} />
                                <PopoverItem icon={<StructureBoxOpeningIcon />} label="Layer opening" onClick={() => { setBuildAnchorEl(null); }} />
                            </PopoverGrid>
                        </PopoverSection>
                    </Box>
                </Box>
            )}
        </>
    );
};
