import React from 'react';
import { IconButton, Tooltip, useTheme } from '@mui/material';
import { Sun, Moon } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';

/**
 * ThemeToggle.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * A reusable theme switcher component with premium transitions.
 * 
 * Features:
 * - Rotation and scale animations during icon swap.
 * - Glassmorphism border and background.
 * - Context-aware tooltips.
 */
export const ThemeToggle: React.FC = () => {
    const theme = useTheme();
    const { theme: appThemeMode, toggleTheme } = useUIStore();

    return (
        <Tooltip title={appThemeMode === 'dark' ? 'Switch to Light' : 'Switch to Dark'}>
            <IconButton
                onClick={toggleTheme}
                size="small"
                sx={{
                    width: 36,
                    height: 36,
                    bgcolor: 'background.paper',
                    border: `1px solid ${theme.palette.divider}`,
                    boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                    '&:hover': {
                        bgcolor: theme.palette.action.hover,
                        transform: 'rotate(12deg) scale(1.05)',
                        borderColor: theme.palette.primary.main,
                    },
                    '&:active': {
                        transform: 'scale(0.95)',
                    }
                }}
            >
                {appThemeMode === 'dark' ? (
                    <Sun 
                        size={18} 
                        style={{ 
                            color: theme.palette.warning.light,
                            transition: 'all 0.3s'
                        }} 
                    />
                ) : (
                    <Moon 
                        size={18} 
                        style={{ 
                            color: theme.palette.primary.main,
                            transition: 'all 0.3s'
                        }} 
                    />
                )}
            </IconButton>
        </Tooltip>
    );
};
