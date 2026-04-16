import React, { useEffect, useState, useMemo } from 'react';
import {
    Dialog,
    Box,
    Typography,
    IconButton,
    useTheme,
    DialogContent,
    Button,
    InputBase,
    Divider,
    Fade,
    CircularProgress,
} from '@mui/material';
import {
    X,
    Search,
    Grid,
    List,
} from 'lucide-react';
import { useGalleryStore } from '../../../store/galleryStore';
import { useUIStore } from '../../../store/uiStore';
import { useAuthStore } from '../../../store/authStore';
import { GallerySidebar } from './GallerySidebar.tsx';
import { GalleryGrid } from './GalleryGrid.tsx';
import { GalleryPreview } from './GalleryPreview.tsx';

export const GalleryModal: React.FC = () => {
    const theme = useTheme();
    const {
        isOpen,
        closeGallery,
        selectedCategory,
        items,
        isLoading,
        fetchAndMapAllItems
    } = useGalleryStore();
    const projectId = useAuthStore(s => s.projectBasicDetails?.projectId);
    const appTheme = useUIStore(s => s.theme);
    const [searchQuery, setSearchQuery] = useState('');
    const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

    // Sync items from stores when gallery is opened
    useEffect(() => {
        if (isOpen && projectId) {
            fetchAndMapAllItems(projectId);
        }
    }, [isOpen, projectId, fetchAndMapAllItems]);

    const filteredItems = useMemo(() => {
        return items.filter(item => {
            const matchesCategory = selectedCategory === 'all' || item.category === selectedCategory;
            const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase());
            return matchesCategory && matchesSearch;
        });
    }, [items, selectedCategory, searchQuery]);

    const isDark = appTheme === 'dark';

    return (
        <Dialog
            fullScreen
            open={isOpen}
            onClose={closeGallery}
            TransitionComponent={Fade}
            sx={{ zIndex: 16000 }}
            PaperProps={{
                sx: {
                    backgroundColor: isDark ? '#141414' : '#f8f9fa',
                    backgroundImage: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden'
                }
            }}
        >
            {/* Header section */}
            <Box sx={{
                height: 56,
                display: 'flex',
                alignItems: 'center',
                px: 2,
                backgroundColor: isDark ? '#1e1e1e' : '#ffffff',
                borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'}`,
                zIndex: 10
            }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flex: 1 }}>
                    <Typography variant="h6" sx={{ fontWeight: 700, fontSize: '1rem', mr: 2 }}>
                        Gallery
                    </Typography>

                    <Box sx={{ display: 'flex', borderRadius: 1.5, overflow: 'hidden', border: `1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'}` }}>
                        <Button
                            startIcon={<List size={16} />}
                            onClick={() => setViewMode('list')}
                            sx={{
                                px: 1.5,
                                py: 0.5,
                                fontSize: '0.75rem',
                                backgroundColor: viewMode === 'list' ? (isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)') : 'transparent',
                                color: isDark ? '#fff' : '#000',
                                borderRight: `1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'}`,
                                borderRadius: 0,
                                '&:hover': { backgroundColor: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.08)' }
                            }}
                        >
                            List
                        </Button>
                        <Button
                            startIcon={<Grid size={16} />}
                            onClick={() => setViewMode('grid')}
                            sx={{
                                px: 1.5,
                                py: 0.5,
                                fontSize: '0.75rem',
                                backgroundColor: viewMode === 'grid' ? (isDark ? 'rgba(0,229,255,0.1)' : 'rgba(25,118,210,0.05)') : 'transparent',
                                color: viewMode === 'grid' ? (isDark ? '#00e5ff' : theme.palette.primary.main) : (isDark ? '#fff' : '#000'),
                                borderRadius: 0,
                                '&:hover': { backgroundColor: isDark ? 'rgba(0,229,255,0.15)' : 'rgba(25,118,210,0.08)' }
                            }}
                        >
                            Large view
                        </Button>
                    </Box>

                    <Box sx={{
                        display: 'flex',
                        alignItems: 'center',
                        backgroundColor: isDark ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.03)',
                        borderRadius: 1.5,
                        px: 1.5,
                        py: 0.5,
                        width: 200,
                        ml: 2,
                        border: `1px solid ${isDark ? 'rgba(255,255,255,0.05)' : 'transparent'}`
                    }}>
                        <Search size={16} style={{ color: isDark ? '#8da0b2' : '#6b7280', marginRight: 8 }} />
                        <InputBase
                            placeholder="Search..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            sx={{ fontSize: '0.75rem', color: isDark ? '#fff' : '#000', width: '100%' }}
                        />
                    </Box>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <IconButton onClick={closeGallery} size="small" sx={{
                        backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)',
                        '&:hover': { backgroundColor: isDark ? 'rgba(255,0,0,0.2)' : 'rgba(255,0,0,0.1)', color: '#ff4444' }
                    }}>
                        <X size={20} />
                    </IconButton>
                </Box>
            </Box>

            <DialogContent sx={{ p: 0, display: 'flex', overflow: 'hidden', backgroundColor: 'transparent' }}>
                {/* Left Sidebar */}
                <GallerySidebar />

                {/* Main Content Area */}
                <Box sx={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
                    {isLoading ? (
                        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <CircularProgress size={32} thickness={5} sx={{ color: isDark ? '#00e5ff' : theme.palette.primary.main }} />
                        </Box>
                    ) : (
                        <>
                            <Box sx={{ flex: 1, minWidth: 160, overflowY: 'auto', p: 1 }}>
                                <GalleryGrid key={"preview_full_gallery"} items={filteredItems} viewMode={viewMode} />
                            </Box>

                            <Divider orientation="vertical" flexItem sx={{ borderRightWidth: 1.5, opacity: 0.5 }} />

                            {/* Right Preview */}
                            <Box sx={{ flex: 4, backgroundColor: isDark ? 'rgba(0,0,0,0.1)' : '#ffffff' }}>
                                <GalleryPreview />
                            </Box>
                        </>
                    )}
                </Box>
            </DialogContent>
        </Dialog>
    );
};
