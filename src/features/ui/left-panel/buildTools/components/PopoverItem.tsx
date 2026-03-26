import React from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import { useUIStore } from '../../../../../store/uiStore';

export interface PopoverItemProps {
    icon: React.ReactNode;
    label: string;
    onClick: () => void;
    badge?: string;
    disabled?: boolean;
}

export const PopoverItem: React.FC<PopoverItemProps> = ({ icon, label, onClick, badge, disabled = false }) => {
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
