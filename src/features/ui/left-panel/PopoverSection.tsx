import React from 'react';
import { Box, Typography, Collapse, useTheme } from '@mui/material';
import { ExpandMore as ExpandMoreIcon, ExpandLess as ExpandLessIcon } from '@mui/icons-material';

export interface PopoverSectionProps {
    title: string;
    expanded: boolean;
    onToggle: () => void;
    children: React.ReactNode;
    isLast?: boolean;
}

export const PopoverSection: React.FC<PopoverSectionProps> = ({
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
