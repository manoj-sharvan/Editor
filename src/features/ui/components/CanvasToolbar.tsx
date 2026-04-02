import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Box, Typography, useTheme, IconButton, Tooltip } from '@mui/material';
import { Wrench, Ruler, Grid3X3, Move3D } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';

/**
 * CanvasToolbar – wrench-icon dropdown with Measure, Grid Line, Dimension tools.
 * Each option activates its corresponding interactive tool mode on the canvas.
 *
 * Performance: uses granular Zustand selectors & useCallback to avoid re-renders.
 */
export const CanvasToolbar: React.FC = React.memo(() => {
    const theme = useTheme();
    const [open, setOpen] = useState(false);
    const anchorRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    // Granular selectors — only re-render when these specific values change
    const tool = useUIStore(s => s.tool);
    const setTool = useUIStore(s => s.setTool);

    const isMeasureActive = tool === 'measure';
    const isGridLineActive = tool === 'gridLine';
    const isDimensionActive = tool === 'dimension';
    const anyActive = isMeasureActive || isGridLineActive || isDimensionActive;

    const handleToggle = useCallback(() => {
        setOpen(prev => !prev);
    }, []);

    const handleMeasure = useCallback(() => {
        setTool(isMeasureActive ? 'select' : 'measure');
    }, [isMeasureActive, setTool]);

    const handleGridLine = useCallback(() => {
        setTool(isGridLineActive ? 'select' : 'gridLine');
    }, [isGridLineActive, setTool]);

    const handleDimension = useCallback(() => {
        setTool(isDimensionActive ? 'select' : 'dimension');
    }, [isDimensionActive, setTool]);

    // Close on outside click
    useEffect(() => {
        if (!open) return;
        const handler = (e: MouseEvent) => {
            if (
                anchorRef.current?.contains(e.target as Node) ||
                menuRef.current?.contains(e.target as Node)
            ) return;
            setOpen(false);
        };
        document.addEventListener('pointerdown', handler);
        return () => document.removeEventListener('pointerdown', handler);
    }, [open]);

    const TEAL = '#1E8F82';

    return (
        <Box sx={{ position: 'relative', display: 'inline-flex' }}>
            {/* Trigger Button — matches Settings icon style */}
            <Tooltip title="Toolbar">
                <IconButton
                    ref={anchorRef}
                    size="small"
                    onClick={handleToggle}
                    sx={{
                        width: 36,
                        height: 36,
                        cursor: 'pointer',
                        backgroundColor: anyActive ? TEAL : 'background.paper',
                        ...(anyActive && { color: '#fff' }),
                        '&:hover': {
                            backgroundColor: anyActive ? '#17766b' : theme.palette.action.hover,
                        },
                    }}
                >
                    <Wrench size={18} />
                </IconButton>
            </Tooltip>

            {/* Dropdown Menu */}
            {open && (
                <Box
                    ref={menuRef}
                    sx={{
                        position: 'absolute',
                        top: 'calc(100% + 8px)',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        minWidth: 200,
                        background: '#fff',
                        borderRadius: '12px',
                        boxShadow: '0 8px 32px rgba(0,0,0,0.12), 0 2px 8px rgba(0,0,0,0.08)',
                        overflow: 'hidden',
                        zIndex: 2000,
                        border: '1px solid #E5E7EB',
                    }}
                >
                    {/* Header */}
                    <Box sx={{
                        background: TEAL,
                        px: 2,
                        py: 1,
                    }}>
                        <Typography sx={{
                            color: '#fff',
                            fontWeight: 700,
                            fontSize: '14px',
                            fontFamily: 'Inter, sans-serif',
                        }}>
                            Toolbar
                        </Typography>
                    </Box>

                    {/* Menu Items */}
                    <ToolbarMenuItem
                        icon={<Ruler size={18} />}
                        label="Measure"
                        active={isMeasureActive}
                        onClick={handleMeasure}
                    />
                    <ToolbarMenuItem
                        icon={<Grid3X3 size={18} />}
                        label="Grid Line"
                        active={isGridLineActive}
                        onClick={handleGridLine}
                    />
                    <ToolbarMenuItem
                        icon={<Move3D size={18} />}
                        label="Dimension"
                        active={isDimensionActive}
                        onClick={handleDimension}
                    />
                </Box>
            )}
        </Box>
    );
});

CanvasToolbar.displayName = 'CanvasToolbar';

/* ─────── Individual menu item ─────── */
interface ToolbarMenuItemProps {
    icon: React.ReactNode;
    label: string;
    active: boolean;
    onClick: () => void;
}

const ToolbarMenuItem: React.FC<ToolbarMenuItemProps> = React.memo(({ icon, label, active, onClick }) => {
    const TEAL = '#1E8F82';
    return (
        <Box
            component="button"
            onClick={onClick}
            sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.5,
                width: '100%',
                px: 2,
                py: 1.25,
                cursor: 'pointer',
                background: active ? 'rgba(30, 143, 130, 0.08)' : 'transparent',
                border: 'none',
                borderLeft: active ? `3px solid ${TEAL}` : '3px solid transparent',
                color: active ? TEAL : '#374151',
                transition: 'all 0.12s ease',
                '&:hover': {
                    background: active ? 'rgba(30, 143, 130, 0.12)' : '#F3F4F6',
                },
            }}
        >
            <Box sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 28,
                height: 28,
                borderRadius: '6px',
                color: active ? TEAL : '#6B7280',
            }}>
                {icon}
            </Box>
            <Typography sx={{
                fontSize: '14px',
                fontWeight: active ? 600 : 500,
                fontFamily: 'Inter, sans-serif',
                color: 'inherit',
            }}>
                {label}
            </Typography>
        </Box>
    );
});

ToolbarMenuItem.displayName = 'ToolbarMenuItem';
