import React from 'react';
import {
    Box,
    Typography,
    List,
    ListItem,
    ListItemButton,
    ListItemIcon,
    ListItemText,
    Divider,
    useTheme,
    IconButton
} from '@mui/material';
import {
    Trash2,
    Sparkles,
    Camera,
    Image as ImageIcon,
    Video,
    Zap,
    Map,
    RefreshCw
} from 'lucide-react';
import { useGalleryStore } from '../../../store/galleryStore';
import type { GalleryCategory } from '../../../store/galleryStore';
import { useUIStore } from '../../../store/uiStore';
import { useAuthStore } from '../../../store/authStore';

export const GallerySidebar: React.FC = () => {
    const theme = useTheme();
    const {
        selectedCategory,
        setSelectedCategory,
        fetchAndMapAllItems,
        isLoading
    } = useGalleryStore();
    const projectId = useAuthStore(s => s.projectBasicDetails?.projectId);
    const appTheme = useUIStore(s => s.theme);
    const isDark = appTheme === 'dark';

    const handleRefresh = () => {
        if (projectId) {
            fetchAndMapAllItems(projectId);
        }
    };

    const categories = [
        { id: 'screenshot', label: 'Screenshots', icon: <Camera size={18} /> },
        { id: 'image_render', label: 'Image Renders', icon: <ImageIcon size={18} /> },
        { id: 'ai_render', label: 'AI Renders', icon: <Zap size={18} /> },
        { id: 'video_render', label: 'Video Renders', icon: <Video size={18} /> },
        { id: 'floor_plan', label: 'Floor Plans', icon: <Map size={18} /> },
    ];

    return (
        <Box sx={{
            width: 200,
            height: '100%',
            backgroundColor: isDark ? '#1e1e1e' : '#ffffff',
            borderRight: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'}`,
            display: 'flex',
            flexDirection: 'column',
            overflowY: 'auto'
        }}>
            <Box sx={{ p: 2 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                    <Typography variant="overline" sx={{ fontWeight: 800, color: 'text.secondary', letterSpacing: '0.05em' }}>
                        Library
                    </Typography>
                    <IconButton
                        size="small"
                        onClick={handleRefresh}
                        disabled={isLoading}
                        sx={{
                            color: 'text.secondary',
                            '&:hover': { color: theme.palette.primary.main }
                        }}
                    >
                        <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
                    </IconButton>
                </Box>
                <List disablePadding>
                    {categories.map((cat) => (
                        <ListItem key={cat.id} disablePadding sx={{ mb: 0.5 }}>
                            <ListItemButton
                                onClick={() => setSelectedCategory(cat.id as GalleryCategory)}
                                selected={selectedCategory === cat.id}
                                sx={{
                                    borderRadius: 1.5,
                                    py: 0.75,
                                    px: 1,
                                    '&.Mui-selected': {
                                        backgroundColor: isDark ? 'rgba(0,229,255,0.1)' : 'rgba(25,118,210,0.08)',
                                        color: isDark ? '#00e5ff' : theme.palette.primary.main,
                                        '& .MuiListItemIcon-root': { color: isDark ? '#00e5ff' : theme.palette.primary.main }
                                    }
                                }}
                            >
                                <ListItemIcon sx={{ minWidth: 32, color: 'inherit' }}>
                                    {cat.icon}
                                </ListItemIcon>
                                <ListItemText
                                    primary={cat.label}
                                    primaryTypographyProps={{ fontSize: '0.8rem', fontWeight: selectedCategory === cat.id ? 700 : 500 }}
                                />
                            </ListItemButton>
                        </ListItem>
                    ))}
                </List>
                <Divider sx={{ mx: 2, opacity: 0.5 }} />

                <List disablePadding sx={{ mt: 2 }}>
                    <ListItem disablePadding sx={{ mb: 0.5 }}>
                        <ListItemButton sx={{ borderRadius: 1.5, py: 0.75, px: 1 }}>
                            <ListItemIcon sx={{ minWidth: 32 }}><Trash2 size={18} /></ListItemIcon>
                            <ListItemText primary="Trash" primaryTypographyProps={{ fontSize: '0.8rem' }} />
                        </ListItemButton>
                    </ListItem>
                    <ListItem disablePadding>
                        <ListItemButton sx={{ borderRadius: 1.5, py: 0.75, px: 1 }}>
                            <ListItemIcon sx={{ minWidth: 32 }}><Sparkles size={18} /></ListItemIcon>
                            <ListItemText primary="Smart Cleaning" primaryTypographyProps={{ fontSize: '0.8rem' }} />
                        </ListItemButton>
                    </ListItem>
                </List>
            </Box>




        </Box>
    );
};
