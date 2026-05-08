import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Box, Typography, Tooltip, IconButton, useTheme } from '@mui/material';
import {
    ChevronRight as ChevronRightIcon,
    ChevronLeft as ChevronLeftIcon,
    Build as BuildIcon,
    AutoAwesome as AutoAwesomeIcon,
    CameraAlt as CameraAltIcon,
    FileDownload as FileDownloadIcon,
} from '@mui/icons-material';
import {
    EditFurnishIcon,
    EditFloorPlanIcon, VastuIcon, RupeeIcon
} from '../../../assets/icons/ZlendoIcons';
import { useUIStore } from '../../../store/uiStore';
import { BuildToolsContent } from './buildTools/BuildToolsContent';
import { ToolbarPopover } from './ToolbarPopover';
import { ModelsPanel } from './models';
import { InspirationPanel } from './inspirations/InspirationPanel';
import { FloorPlanManager } from '../floor-panel';
import { FloorPlanGeneratorDialog } from '../../export/ExportPlanDialog';
import { AIChatbot } from '../../chatbot/AIChatbot';
import { RenderOptionsContent } from './RenderOptionsContent';
import LiveCostEstimator from '../../cost_estimation/LiveCostEstimator';
import { VastuPreview } from '../../vastu/VastuViews';
import { GuideSystem } from '../../guide-tour/GuideSystem';

// ============================================

// ============================================
// Main Toolbar Component
// ============================================

export const Toolbar: React.FC = () => {
    const theme = useTheme();
    const activeTool = useUIStore((s) => s.tool);
    const setTool = useUIStore((s) => s.setTool);
    const isDark = useUIStore((s) => s.theme) === 'dark';

    const [isToolbarOpen, setIsToolbarOpen] = useState(true);
    const [isChatbotOpen, setIsChatbotOpen] = useState(false);
    const activePopoverId = useUIStore((s) => s.activePopoverId);
    const setActivePopoverId = useUIStore((s) => s.setActivePopoverId);
    const [isExportPlanOpen, setIsExportPlanOpen] = useState(false);

    // Scroll indicator state
    const scrollRef = useRef<HTMLDivElement>(null);
    const [canScrollDown, setCanScrollDown] = useState(false);
    const [canScrollUp, setCanScrollUp] = useState(false);

    const checkScroll = useCallback(() => {
        const el = scrollRef.current;
        if (!el) return;
        setCanScrollDown(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
        setCanScrollUp(el.scrollTop > 4);
    }, []);

    useEffect(() => {
        // Check on mount + whenever tools change
        checkScroll();
        const el = scrollRef.current;
        if (!el) return;
        el.addEventListener('scroll', checkScroll, { passive: true });
        const ro = new ResizeObserver(checkScroll);
        ro.observe(el);
        return () => {
            el.removeEventListener('scroll', checkScroll);
            ro.disconnect();
        };
    }, [checkScroll]);

    const handleToolClick = (toolId: string) => {
        if (activePopoverId === toolId) {
            setActivePopoverId(null);
            setTool('select');
        } else {
            setActivePopoverId(toolId);
            if (toolId === 'build') setTool('select');
            if (toolId === 'layer-plan') setTool('select');
            if (toolId === 'models') setTool('select');
        }
    };

    const toolsConfig = [
        {
            id: 'build',
            icon: <BuildIcon />,
            title: "Build",
            handleFunction: () => handleToolClick('build'),
            isActive: activePopoverId === 'build' || activeTool === 'wall' || activeTool === 'area' || activeTool === 'door' || activeTool === 'window',
        },
        {
            id: 'layer-plan',
            icon: <EditFloorPlanIcon />,
            title: "Layer Plan",
            handleFunction: () => handleToolClick('layer-plan'),
            isActive: activePopoverId === 'layer-plan' || activeTool === 'measure',
        },
        {
            id: 'models',
            icon: <EditFurnishIcon />,
            title: "Models",
            handleFunction: () => handleToolClick('models'),
            isActive: activePopoverId === 'models' || activeTool === 'item',
        },
        {
            id: 'ai-inspiration',
            icon: <AutoAwesomeIcon />,
            title: "AI Inspiration",
            handleFunction: () => handleToolClick('ai-inspiration'),
            isActive: activePopoverId === 'ai-inspiration',
        },
        {
            id: 'render',
            icon: <CameraAltIcon />,
            title: "Render",
            handleFunction: () => handleToolClick('render'),
            isActive: activePopoverId === 'render',
        },
        {
            id: 'vastu',
            icon: <VastuIcon />,
            title: "Vastu",
            handleFunction: () => handleToolClick('vastu'),
            isActive: activePopoverId === 'vastu',
        },
        {
            id: 'cost',
            icon: <RupeeIcon />,
            title: "Cost Estimation",
            handleFunction: () => handleToolClick('cost'),
            isActive: activePopoverId === 'cost',
        },
        {
            id: 'export-plan',
            icon: <FileDownloadIcon sx={{ fontSize: 'inherit' }} />,
            title: "Export Plan",
            handleFunction: () => {
                setActivePopoverId(null);
                setIsExportPlanOpen(true);
            },
            isActive: isExportPlanOpen,
        },
    ];

    const renderToolButton = (tool: typeof toolsConfig[0]) => {
        const isActive = tool.isActive;
        const isDisabled = (tool as any).disabled;

        return (
            <Box
                key={tool.id}
                id={`toolbar-tool-${tool.id}`}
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
                    // Let content drive height; overflow is handled per-section below
                    overflow: "hidden",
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
                {/* Top Section - Main Tools — scrollable, no visible scrollbar */}
                {/* Relative wrapper for scroll-fade indicators */}
                <Box sx={{ position: 'relative', flex: 1, width: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' }}>

                    {/* Top fade — visible when scrolled down */}
                    {canScrollUp && (
                        <Box sx={{
                            pointerEvents: 'none',
                            position: 'absolute',
                            top: 0, left: 0, right: 0,
                            height: '28px',
                            zIndex: 2,
                            background: isDark
                                ? 'linear-gradient(to bottom, rgba(10,17,32,0.92) 0%, transparent 100%)'
                                : 'linear-gradient(to bottom, rgba(255,255,255,0.92) 0%, transparent 100%)',
                        }} />
                    )}

                    <Box
                        ref={scrollRef}
                        sx={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            width: "100%",
                            gap: 0,
                            flex: 1,
                            overflowY: "auto",
                            overflowX: "hidden",
                            scrollbarWidth: "none",
                            "&::-webkit-scrollbar": { display: "none" },
                            msOverflowStyle: "none",
                            py: 0.5,
                        }}
                    >
                        {toolsConfig.map(renderToolButton)}
                    </Box>

                    {/* Bottom fade + chevron — visible when more items hidden below */}
                    {canScrollDown && (
                        <Box sx={{
                            pointerEvents: 'none',
                            position: 'absolute',
                            bottom: 0, left: 0, right: 0,
                            height: '36px',
                            zIndex: 2,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            pb: '2px',
                            background: isDark
                                ? 'linear-gradient(to top, rgba(10,17,32,0.92) 30%, transparent 100%)'
                                : 'linear-gradient(to top, rgba(255,255,255,0.92) 30%, transparent 100%)',
                        }}>
                            {/* Animated bounce chevron */}
                            <Box sx={{
                                width: 16,
                                height: 16,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: theme.palette.primary.main,
                                opacity: 0.7,
                                '@keyframes bounce': {
                                    '0%, 100%': { transform: 'translateY(0)' },
                                    '50%': { transform: 'translateY(3px)' },
                                },
                                animation: 'bounce 1.4s ease-in-out infinite',
                            }}>
                                <svg width="12" height="8" viewBox="0 0 12 8" fill="none">
                                    <path d="M1 1L6 6L11 1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                                </svg>
                            </Box>
                        </Box>
                    )}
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
                        display: activePopoverId ? "none" : "flex",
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
                        <GuideSystem
                            onShortcutsClick={() => console.log('Shortcuts Modal Triggered')}
                            onTourClick={() => console.log('Product Tour Triggered')}
                        />

                        {/* AI Assistant Chatbot Floating Button Equivalent */}
                        <Box sx={{ mt: 1.5 }}>
                            <Tooltip title="AI Assistant" placement="right" arrow disableInteractive>
                                <IconButton
                                    onClick={() => setIsChatbotOpen(!isChatbotOpen)}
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

            {/* AI Chatbot Widget */}
            <AIChatbot open={isChatbotOpen} onClose={() => setIsChatbotOpen(false)} />

            {/* Dynamic Toolbar Popover Overlay */}
            <ToolbarPopover
                isOpen={Boolean(activePopoverId)}
                title={toolsConfig.find(t => t.id === activePopoverId)?.title || "Options"}
                onClose={() => setActivePopoverId(null)}
                isToolbarOpen={isToolbarOpen}

                width={activePopoverId === 'models' ? { xs: '90vw', sm: '80vw', md: 850 } : undefined}
            >
                {/* Dynamically render content based on activePopoverId */}
                {activePopoverId === 'build' && <BuildToolsContent onClose={() => setActivePopoverId(null)} />}
                {activePopoverId === 'models' && <ModelsPanel onClose={() => setActivePopoverId(null)} />}
                {activePopoverId === 'layer-plan' && <FloorPlanManager variant="full" />}
                {activePopoverId === 'ai-inspiration' && <InspirationPanel />}
                {activePopoverId === 'render' && <RenderOptionsContent onClose={() => setActivePopoverId(null)} />}
                {activePopoverId === 'vastu' && <VastuPreview />}
                {activePopoverId === 'cost' && <LiveCostEstimator open={true} onClose={() => setActivePopoverId(null)} inline={true} />}
            </ToolbarPopover>

            {isExportPlanOpen && (
                <FloorPlanGeneratorDialog 
                    open={true} 
                    onClose={() => setIsExportPlanOpen(false)} 
                />
            )}

        </>
    );
};
