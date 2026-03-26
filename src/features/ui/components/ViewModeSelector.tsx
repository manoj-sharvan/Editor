import React, { useState } from 'react';
import { Box, Menu, MenuItem, Typography, useTheme } from '@mui/material';
import { 
    ChevronDown, 
    PenTool, 
    MonitorPlay, 
    Box as BoxIcon, 
    Footprints, 
    Globe, 
    Camera 
} from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';

export const ViewModeSelector: React.FC = () => {
    const theme = useTheme();
    const { 
        viewMode, setViewMode, 
        editor2DMode, setEditor2DMode,
        interactionMode3D, setInteractionMode3D
    } = useUIStore();

    const [anchorEl2D, setAnchorEl2D] = useState<null | HTMLElement>(null);
    const [anchorEl3D, setAnchorEl3D] = useState<null | HTMLElement>(null);

    const handle2DClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (viewMode !== '2d') {
            setViewMode('2d');
        } else {
            // Already in 2D, so just open the menu if clicked specifically on chevron (handled by chevron click)
            // Or we can just open menu always.
            setAnchorEl2D(e.currentTarget);
        }
    };

    const handle3DClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (viewMode !== '3d') {
            setViewMode('3d');
        } else {
            // Already in 3D, open menu
            setAnchorEl3D(e.currentTarget);
        }
    };

    const handle2DChevronClick = (e: React.MouseEvent<SVGSVGElement>) => {
        e.stopPropagation();
        setViewMode('2d');
        setAnchorEl2D(e.currentTarget.parentElement);
    };

    const handle3DChevronClick = (e: React.MouseEvent<SVGSVGElement>) => {
        e.stopPropagation();
        setViewMode('3d');
        setAnchorEl3D(e.currentTarget.parentElement);
    };

    const handleClose = () => {
        setAnchorEl2D(null);
        setAnchorEl3D(null);
    };

    const is2D = viewMode === '2d';
    const is3D = viewMode === '3d';

    const activeColor = "#ffffff";
    const activeBg = `${theme.palette.primary.main}`; // 10% opacity
    const idleGray = '#6B7280';
    const containerBorder = '#E5E7EB';

    const getModeLabel2D = () => editor2DMode === 'draw' ? 'Draw' : 'Present';
    const getModeLabel3D = () => {
        if (interactionMode3D === 'EDIT') return 'Edit';
        if (interactionMode3D === 'WALK') return 'Walk';
        if (interactionMode3D === 'PANORAMA') return 'Panorama';
        if (interactionMode3D === 'RENDER') return 'Render';
        return 'Edit';
    };

    const ActiveIcon2D = editor2DMode === 'draw' ? PenTool : MonitorPlay;
    let ActiveIcon3D = BoxIcon;
    if (interactionMode3D === 'WALK') ActiveIcon3D = Footprints;
    if (interactionMode3D === 'PANORAMA') ActiveIcon3D = Globe;
    if (interactionMode3D === 'RENDER') ActiveIcon3D = Camera;

    return (
        <Box sx={{
            display: 'flex',
            alignItems: 'center',
            background: '#ffffff',
            borderRadius: '6px',
            border: `1px solid ${containerBorder}`,
            padding: '4px',
            gap: '4px',
            boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
        }}>
            {/* 2D Segment */}
            <Box
                onClick={handle2DClick}
                title={`2D Mode (${getModeLabel2D()})`}
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 10px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    background: is2D ? activeBg : 'transparent',
                    color: is2D ? activeColor : idleGray,
                    fontWeight: 700,
                    fontSize: '14px',
                    transition: 'all 0.2sease'
                }}
            >
                <ActiveIcon2D size={16} strokeWidth={2.5} color={is2D ? activeColor : idleGray} />
                <Typography sx={{ fontWeight: 700, fontSize: '15px', lineHeight: 1 }}>
                    2D
                </Typography>
                <ChevronDown 
                    size={16} 
                    strokeWidth={3} 
                    color={is2D ? activeColor : idleGray} 
                    onClick={handle2DChevronClick} 
                />
            </Box>

            <Menu
                anchorEl={anchorEl2D}
                open={Boolean(anchorEl2D)}
                onClose={handleClose}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                transformOrigin={{ vertical: 'top', horizontal: 'center' }}
                PaperProps={{ sx: { mt: 1, borderRadius: '8px', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' } }}
            >
                <MenuItem 
                    selected={editor2DMode === 'draw'} 
                    onClick={() => { setEditor2DMode('draw'); handleClose(); }}
                    sx={{ gap: 1.5 }}
                >
                    <PenTool size={16} color={editor2DMode === 'draw' ? activeColor : idleGray} />
                    <Typography variant="body2" sx={{ fontWeight: editor2DMode === 'draw' ? 700 : 500 }}>
                        Draw Mode
                    </Typography>
                </MenuItem>
                <MenuItem 
                    selected={editor2DMode === 'presentation'} 
                    onClick={() => { setEditor2DMode('presentation'); handleClose(); }}
                    sx={{ gap: 1.5 }}
                >
                    <MonitorPlay size={16} color={editor2DMode === 'presentation' ? activeColor : idleGray} />
                    <Typography variant="body2" sx={{ fontWeight: editor2DMode === 'presentation' ? 700 : 500 }}>
                        Presentation Mode
                    </Typography>
                </MenuItem>
            </Menu>

            {/* 3D Segment */}
            <Box
                onClick={handle3DClick}
                title={`3D Mode (${getModeLabel3D()})`}
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 10px',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    background: is3D ? activeBg : 'transparent',
                    color: is3D ? activeColor : idleGray,
                    fontWeight: 700,
                    fontSize: '14px',
                    transition: 'all 0.2sease'
                }}
            >
                <ActiveIcon3D size={16} strokeWidth={2.5} color={is3D ? activeColor : idleGray} />
                <Typography sx={{ fontWeight: 700, fontSize: '15px', lineHeight: 1 }}>
                    3D
                </Typography>
                <ChevronDown 
                    size={16} 
                    strokeWidth={3} 
                    color={is3D ? activeColor : idleGray} 
                    onClick={handle3DChevronClick} 
                />
            </Box>

            <Menu
                anchorEl={anchorEl3D}
                open={Boolean(anchorEl3D)}
                onClose={handleClose}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                transformOrigin={{ vertical: 'top', horizontal: 'center' }}
                PaperProps={{ sx: { mt: 1, borderRadius: '8px', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' } }}
            >
                <MenuItem 
                    selected={interactionMode3D === 'EDIT'} 
                    onClick={() => { setInteractionMode3D('EDIT'); handleClose(); }}
                    sx={{ gap: 1.5 }}
                >
                    <BoxIcon size={16} color={interactionMode3D === 'EDIT' ? activeColor : idleGray} />
                    <Typography variant="body2" sx={{ fontWeight: interactionMode3D === 'EDIT' ? 700 : 500 }}>
                        Edit Mode
                    </Typography>
                </MenuItem>
                <MenuItem 
                    selected={interactionMode3D === 'WALK'} 
                    onClick={() => { setInteractionMode3D('WALK'); handleClose(); }}
                    sx={{ gap: 1.5 }}
                >
                    <Footprints size={16} color={interactionMode3D === 'WALK' ? activeColor : idleGray} />
                    <Typography variant="body2" sx={{ fontWeight: interactionMode3D === 'WALK' ? 700 : 500 }}>
                        Walk Mode
                    </Typography>
                </MenuItem>
                <MenuItem 
                    selected={interactionMode3D === 'PANORAMA'} 
                    onClick={() => { setInteractionMode3D('PANORAMA'); handleClose(); }}
                    sx={{ gap: 1.5 }}
                >
                    <Globe size={16} color={interactionMode3D === 'PANORAMA' ? activeColor : idleGray} />
                    <Typography variant="body2" sx={{ fontWeight: interactionMode3D === 'PANORAMA' ? 700 : 500 }}>
                        Panorama Mode
                    </Typography>
                </MenuItem>
                <MenuItem 
                    selected={interactionMode3D === 'RENDER'} 
                    onClick={() => { setInteractionMode3D('RENDER'); handleClose(); }}
                    sx={{ gap: 1.5 }}
                >
                    <Camera size={16} color={interactionMode3D === 'RENDER' ? activeColor : idleGray} />
                    <Typography variant="body2" sx={{ fontWeight: interactionMode3D === 'RENDER' ? 700 : 500 }}>
                        Render Mode
                    </Typography>
                </MenuItem>
            </Menu>
        </Box>
    );
};
