import React, { useState } from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import {
    DrawWallIcon, RoomSquareIcon,
    DoorSingleIcon, StructureBoxOpeningIcon, StructureColumnIcon,
    StructureBeamIcon, StairsIcon, StructureIcon
} from '../../../../assets/icons/ZlendoIcons';
import { useUIStore } from '../../../../store/uiStore';
import { PopoverSection } from '../PopoverSection';

// ============================================
// Shared Building UI Components
// ============================================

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
// Build Tools Content Component
// ============================================

export interface BuildToolsContentProps {
    onClose: () => void;
}

export const BuildToolsContent: React.FC<BuildToolsContentProps> = ({ onClose }) => {
    const setTool = useUIStore((s) => s.setTool);
    const [drawRoomExpanded, setDrawRoomExpanded] = useState(true);
    const [doorsWindowsExpanded, setDoorsWindowsExpanded] = useState(true);
    const [structuresExpanded, setStructuresExpanded] = useState(true);

    return (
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
                        onClick={() => { setTool('wall'); onClose(); }}
                    />
                    <PopoverItem
                        icon={<RoomSquareIcon />}
                        label="Square Room"
                        onClick={() => { setTool('area'); onClose(); }}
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
                        onClick={() => { setTool('door'); onClose(); }}
                    />
                    <PopoverItem
                        icon={<DoorSingleIcon />} // In actual ZRealty it uses window asset, let's substitute
                        label="Window"
                        onClick={() => { setTool('window'); onClose(); }}
                    />
                    <PopoverItem
                        icon={<StructureBoxOpeningIcon />}
                        label="Opening"
                        onClick={() => { onClose(); }}
                    />
                </PopoverGrid>
            </PopoverSection>

            <PopoverSection
                title="Add structures"
                expanded={structuresExpanded}
                onToggle={() => setStructuresExpanded(!structuresExpanded)}
            >
                <PopoverGrid columns={3}>
                    <PopoverItem icon={<StructureColumnIcon />} label="Column" onClick={() => { onClose(); }} />
                    <PopoverItem icon={<StructureColumnIcon />} label="Circle Column" onClick={() => { onClose(); }} />
                    <PopoverItem icon={<StructureBeamIcon />} label="Beam" onClick={() => { onClose(); }} />
                    <PopoverItem icon={<StairsIcon />} label="Straight Staircase" onClick={() => { onClose(); }} />
                    <PopoverItem icon={<StairsIcon />} label="L Staircase" onClick={() => { onClose(); }} />
                    <PopoverItem icon={<StairsIcon />} label="U Staircase" onClick={() => { onClose(); }} />
                    <PopoverItem icon={<StructureIcon />} label="Steps" onClick={() => { onClose(); }} />
                    <PopoverItem icon={<StructureIcon />} label="False Ceiling" onClick={() => { onClose(); }} />
                    <PopoverItem icon={<StructureBoxOpeningIcon />} label="Layer opening" onClick={() => { onClose(); }} />
                </PopoverGrid>
            </PopoverSection>
        </Box>
    );
};
