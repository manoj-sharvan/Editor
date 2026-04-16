import React, { useState, useEffect, useCallback } from 'react';
import { Box, Tooltip, IconButton, Badge, Menu, MenuItem, Typography, useTheme, Divider } from '@mui/material';
import { Bell, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { useAuthStore } from '../../../store/authStore';
import { useSystemNotificationStore } from '../../../store/systemNotificationStore';

interface NotificationItem {
    id: string;
    title: string;
    message: string;
    time: string;
    type: 'info' | 'success' | 'warning';
    read: boolean;
}

const toRelativeTime = (dateStr: string): string => {
    try {
        // Handle "16-04-2026 07:36 AM" format
        const [datePart, timePart, meridiem] = dateStr.split(' ');
        const [day, month, year] = datePart.split('-');
        const [hours, mins] = timePart.split(':').map(Number);
        let h = hours;
        if (meridiem === 'PM' && hours !== 12) h += 12;
        if (meridiem === 'AM' && hours === 12) h = 0;
        const parsed = new Date(Number(year), Number(month) - 1, Number(day), h, mins);
        const diff = Date.now() - parsed.getTime();
        const diffMins = Math.floor(diff / 60000);
        if (diffMins < 1) return 'Just now';
        if (diffMins < 60) return `${diffMins}m ago`;
        const diffHrs = Math.floor(diffMins / 60);
        if (diffHrs < 24) return `${diffHrs}h ago`;
        return `${Math.floor(diffHrs / 24)}d ago`;
    } catch {
        return dateStr ?? '';
    }
};

const toUiType = (apiType: string): NotificationItem['type'] => {
    if (apiType === 'success') return 'success';
    if (apiType === 'warning' || apiType === 'error') return 'warning';
    return 'info';
};

/**
 * Notification.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * A reusable notification bell component with a dropdown menu.
 * Displays a badge when there are unread notifications.
 */
export const Notification: React.FC = () => {
    const theme = useTheme();
    const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
    const [showAll, setShowAll] = useState(false);
    const open = Boolean(anchorEl);

    const userId = useAuthStore((s) => s.user?.userId);
    const { notifications: apiNotifications, unreadCount, fetchAll, markAsRead: storeMarkAsRead, markAllAsRead: storeMarkAllAsRead } =
        useSystemNotificationStore();

    const loadNotifications = useCallback(() => {
        if (userId != null) fetchAll(userId);
    }, [userId, fetchAll]);

    const markAsRead = useCallback((notificationId: number) => {
        if (userId != null) storeMarkAsRead({ notificationId, userId });
    }, [userId, storeMarkAsRead]);

    const markAllAsRead = useCallback(() => {
        if (userId != null) storeMarkAllAsRead({ userId });
    }, [userId, storeMarkAllAsRead]);

    const unreadCountValue = unreadCount();

    const notificationsItems: NotificationItem[] = apiNotifications.map((n) => ({
        id: String(n.notificationId),
        title: n.action,
        message: n.description,
        time: toRelativeTime(n.createdOn),
        type: toUiType(n.notificationType ?? 'info'),
        read: n.isRead,
    }));

    const displayedNotifications = showAll ? notificationsItems : notificationsItems.slice(0, 5);

    // Fetch all notifications when the panel opens
    useEffect(() => {
        if (open) {
            loadNotifications();
        }
    }, [open]);

    const handleClick = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
    };

    const handleClose = () => {
        setAnchorEl(null);
        setShowAll(false);
    };
        const handleItemClick = (n: NotificationItem) => {
        if (!n.read) {
            markAsRead(Number(n.id));
        }
        handleClose();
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
                        badgeContent={unreadCountValue} 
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
                    <Typography
                        variant="caption"
                        onClick={unreadCountValue > 0 ? markAllAsRead : undefined}
                        sx={{
                            fontWeight: 700,
                            transition: 'color 0.2s',
                            color: unreadCountValue > 0
                                ? theme.palette.primary.main
                                : theme.palette.text.disabled,
                            cursor: unreadCountValue > 0 ? 'pointer' : 'default',
                            pointerEvents: unreadCountValue > 0 ? 'auto' : 'none',
                        }}
                    >
                        Mark all as read
                    </Typography>
                </Box>
                <Divider />
                
                <Box sx={{ maxHeight: '300px', overflowY: 'auto' }}>
                    {displayedNotifications.length > 0 ? (
                        displayedNotifications.map((n) => (
                            <MenuItem 
                                key={n.id} 
                                onClick={() => handleItemClick(n)}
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
                </Box>
                
                {notificationsItems.length > 5 && !showAll && (
                    <Box sx={{ p: 1.5, textAlign: 'center' }}>
                        <Typography 
                            variant="button" 
                            onClick={() => setShowAll(true)}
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
                )}
            </Menu>
        </>
    );
};
