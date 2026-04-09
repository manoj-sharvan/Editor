import React, { useState } from 'react';
import { Box, Tooltip, IconButton, Badge, Menu, MenuItem, Typography, useTheme, Divider } from '@mui/material';
import { Bell, CheckCircle2, AlertCircle, Info } from 'lucide-react';

interface NotificationItem {
    id: string;
    title: string;
    message: string;
    time: string;
    type: 'info' | 'success' | 'warning';
    read: boolean;
}

/**
 * Notification.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * A reusable notification bell component with a dropdown menu.
 * Displays a badge when there are unread notifications.
 */
export const Notification: React.FC = () => {
    const theme = useTheme();
    const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
    const open = Boolean(anchorEl);

    // Mock notifications for demonstration
    const [notifications] = useState<NotificationItem[]>([
        {
            id: '1',
            title: 'Welcome!',
            message: 'Start by drawing your walls in 2D or exploring the 3D studio.',
            time: 'Just now',
            type: 'info',
            read: false
        },
        {
            id: '2',
            title: 'Project Saved',
            message: 'Your latest changes have been synced to the cloud.',
            time: '10m ago',
            type: 'success',
            read: false
        },
        {
            id: '3',
            title: 'Performance Tip',
            message: 'Use "High Performance" mode for smoother walkthroughs.',
            time: '1h ago',
            type: 'warning',
            read: true
        }
    ]);

    const unreadCount = notifications.filter(n => !n.read).length;

    const handleClick = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
    };

    const handleClose = () => {
        setAnchorEl(null);
    };

    const getTypeIcon = (type: string) => {
        switch (type) {
            case 'success': return <CheckCircle2 size={16} color={theme.palette.success.main} />;
            case 'warning': return <AlertCircle size={16} color={theme.palette.warning.main} />;
            default: return <Info size={16} color={theme.palette.info.main} />;
        }
    };

    return (
        <>
            <Tooltip title="Notifications">
                <IconButton
                    onClick={handleClick}
                    size="small"
                    sx={{
                        width: 36,
                        height: 36,
                        bgcolor: 'background.paper',
                        border: `1px solid ${theme.palette.divider}`,
                        boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                        transition: 'all 0.2s',
                        '&:hover': {
                            bgcolor: theme.palette.action.hover,
                            transform: 'translateY(-1px)'
                        }
                    }}
                >
                    <Badge 
                        badgeContent={unreadCount} 
                        color="error"
                        sx={{
                            '& .MuiBadge-badge': {
                                fontSize: '10px',
                                height: 16,
                                minWidth: 16,
                                fontWeight: 700
                            }
                        }}
                    >
                        <Bell size={18} />
                    </Badge>
                </IconButton>
            </Tooltip>

            <Menu
                anchorEl={anchorEl}
                open={open}
                onClose={handleClose}
                transformOrigin={{ horizontal: 'right', vertical: 'top' }}
                anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
                PaperProps={{
                    sx: {
                        mt: 1.5,
                        width: 320,
                        maxHeight: 400,
                        borderRadius: '16px',
                        overflow: 'hidden',
                        boxShadow: theme.palette.mode === 'dark' 
                            ? '0 8px 32px rgba(0,0,0,0.5)' 
                            : '0 8px 32px rgba(0,0,0,0.1)',
                        border: `1px solid ${theme.palette.divider}`,
                        background: theme.palette.background.paper,
                        '& .MuiList-root': { py: 0 }
                    }
                }}
            >
                <Box sx={{ p: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)' }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, fontSize: '0.9rem' }}>
                        Notifications
                    </Typography>
                    {unreadCount > 0 && (
                        <Typography variant="caption" sx={{ color: theme.palette.primary.main, fontWeight: 700, cursor: 'pointer' }}>
                            Mark all as read
                        </Typography>
                    )}
                </Box>
                <Divider />
                
                {notifications.length > 0 ? (
                    notifications.map((n) => (
                        <MenuItem 
                            key={n.id} 
                            onClick={handleClose}
                            sx={{
                                py: 1.5,
                                px: 2,
                                display: 'flex',
                                gap: 2,
                                alignItems: 'flex-start',
                                borderBottom: `1px solid ${theme.palette.divider}`,
                                whiteSpace: 'normal',
                                opacity: n.read ? 0.7 : 1,
                                transition: 'all 0.2s',
                                '&:hover': {
                                    bgcolor: theme.palette.action.hover
                                }
                            }}
                        >
                            <Box sx={{ mt: 0.5 }}>
                                {getTypeIcon(n.type)}
                            </Box>
                            <Box sx={{ flex: 1 }}>
                                <Typography variant="subtitle2" sx={{ fontWeight: 800, fontSize: '0.85rem', lineHeight: 1.2, mb: 0.5 }}>
                                    {n.title}
                                </Typography>
                                <Typography variant="body2" sx={{ fontSize: '0.8rem', color: theme.palette.text.secondary, lineHeight: 1.3 }}>
                                    {n.message}
                                </Typography>
                                <Typography variant="caption" sx={{ display: 'block', mt: 0.75, opacity: 0.6, fontSize: '0.7rem' }}>
                                    {n.time}
                                </Typography>
                            </Box>
                            {!n.read && (
                                <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: theme.palette.error.main, mt: 1 }} />
                            )}
                        </MenuItem>
                    ))
                ) : (
                    <Box sx={{ p: 4, textAlign: 'center' }}>
                        <Bell size={32} opacity={0.15} style={{ display: 'block', margin: '0 auto 12px' }} />
                        <Typography variant="body2" sx={{ color: theme.palette.text.secondary }}>
                            No notifications yet
                        </Typography>
                    </Box>
                )}
                
                <Box sx={{ p: 1.5, textAlign: 'center' }}>
                    <Typography 
                        variant="button" 
                        sx={{ 
                            fontSize: '0.75rem', 
                            fontWeight: 700, 
                            color: theme.palette.text.secondary,
                            cursor: 'pointer',
                            '&:hover': { color: theme.palette.primary.main }
                        }}
                    >
                        View older notifications
                    </Typography>
                </Box>
            </Menu>
        </>
    );
};
