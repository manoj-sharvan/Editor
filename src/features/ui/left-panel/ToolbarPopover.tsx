import React, { useState, useRef, useEffect } from 'react';
import { Box, Typography, IconButton, useTheme } from '@mui/material';
import { 
    ChevronLeft as ChevronLeftIcon,
    OpenInFull as ExpandIcon,
    CloseFullscreen as CollapseIcon
} from '@mui/icons-material';
import { useUIStore } from '../../../store/uiStore';

export interface ToolbarPopoverProps {
    title: string;
    isOpen: boolean;
    onClose: () => void;
    isToolbarOpen: boolean;
    width?: any;
    children: React.ReactNode;
}

export const ToolbarPopover: React.FC<ToolbarPopoverProps> = React.memo(({ 
    title, isOpen, onClose, isToolbarOpen, width, children 
}) => {
    const theme = useTheme();
    const isDark = useUIStore((s) => s.theme) === 'dark';
    const isDraggingModel = useUIStore((s) => s.isDraggingModel);

    // State for expand/collapse and custom width
    const [isExpanded, setIsExpanded] = useState(false);
    const [customWidth, setCustomWidth] = useState<number | null>(null);
    const popoverRef = useRef<HTMLDivElement>(null);

    // Reset state when closed
    useEffect(() => {
        if (!isOpen) {
            setIsExpanded(false);
            setCustomWidth(null);
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const defaultWidth = 320;
    const expandedWidth = 600;

    // Calculate actual active width
    // Prop `width` is a fallback, but user's interaction overrides it
    const activeWidth = customWidth !== null 
        ? customWidth 
        : (isExpanded ? expandedWidth : (width || defaultWidth));

    const handleToggleExpand = () => {
        setIsExpanded(!isExpanded);
        setCustomWidth(null); // Revert to preset widths
    };

    const handleMouseDown = (e: React.MouseEvent) => {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = popoverRef.current?.getBoundingClientRect().width || (typeof activeWidth === 'number' ? activeWidth : defaultWidth);

        const handleMouseMove = (moveEvent: MouseEvent) => {
            const deltaX = moveEvent.clientX - startX;
            const newWidth = Math.max(200, Math.min(startWidth + deltaX, window.innerWidth - 100)); // Limits width between 200px and window width - 100px
            setCustomWidth(newWidth);
        };

        const handleMouseUp = () => {
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
        };

        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
    };

    return (
        <Box
            ref={popoverRef}
            sx={{
                position: "absolute",
                zIndex: 100,
                left: isToolbarOpen ? { xs: "52px", sm: "56px", md: "60px" } : "16px",
                top: { xs: "56px", sm: "60px", md: "64px" },
                ml: 1.5,
                width: activeWidth,
                maxHeight: "75vh",
                borderRadius: "16px",
                boxShadow: isDark ? '2px 4px 24px rgba(0,0,0,0.6)' : '2px 4px 24px rgba(0,0,0,0.12)',
                border: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0,0,0,0.08)',
                overflow: "hidden",
                backgroundColor: isDark ? '#0e1621' : '#ffffff',
                transition: customWidth ? 'none' : "width 0.3s cubic-bezier(0.4, 0, 0.2, 1), left 0.3s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease",
                opacity: isDraggingModel ? 0 : 1,
                pointerEvents: isDraggingModel ? "none" : "auto",
                display: "flex",
                flexDirection: "column"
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
                    flexShrink: 0
                }}
            >
                <Typography variant="subtitle1" sx={{ fontWeight: 600, fontSize: "0.95rem" }}>
                    {title}
                </Typography>
                
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <IconButton
                        size="small"
                        onClick={handleToggleExpand}
                        sx={{ color: "white", p: 0.5 }}
                        title={isExpanded ? "Collapse" : "Expand"}
                    >
                        {isExpanded ? <CollapseIcon sx={{ fontSize: 16 }} /> : <ExpandIcon sx={{ fontSize: 16 }} />}
                    </IconButton>
                    <IconButton
                        size="small"
                        onClick={onClose}
                        sx={{ color: "white", p: 0.5 }}
                        title="Close"
                    >
                        <ChevronLeftIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                </Box>
            </Box>

            {/* Dynamic Content Area */}
            <Box sx={{ flexGrow: 1, overflow: 'auto', display: 'flex', flexDirection: 'column', position: 'relative' }}>
                {children}
            </Box>

            {/* Drag Handle for resizing on the right edge */}
            <Box
                onMouseDown={handleMouseDown}
                sx={{
                    position: 'absolute',
                    top: 0,
                    right: 0,
                    width: '6px',
                    height: '100%',
                    cursor: 'ew-resize',
                    zIndex: 10,
                    '&:hover': {
                        backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'
                    }
                }}
            />
        </Box>
    );
});

ToolbarPopover.displayName = 'ToolbarPopover';
