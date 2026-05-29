import React, { useState } from 'react';
import {
    Box,
    Typography,
    Tooltip,
    useTheme,
    Popover,
    Button,
    Divider,
} from '@mui/material';
import { Image as ImageIcon, ChevronRight, Loader2 } from 'lucide-react';
import { useGalleryStore } from '../../../store/galleryStore';
import type { GalleryCategory } from '../../../store/galleryStore';
import { useUIStore } from '../../../store/uiStore';
import { useAuthStore } from '../../../store/authStore';
import { GalleryGrid } from './GalleryGrid';

interface GalleryTriggerProps {
    defaultCategory?: GalleryCategory;
}

export const GalleryTrigger: React.FC<GalleryTriggerProps> = ({ defaultCategory = 'all' }) => {
    const theme = useTheme();
    const { openGallery, items, fetchAndMapAllItems, isLoading, setSelectedItemId } = useGalleryStore();
    const projectId = useAuthStore(s => s.projectBasicDetails?.projectId);
    const isDark = useUIStore(s => s.theme) === 'dark';
    const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

    const handleClick = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
        setSelectedItemId(null);
        // Pre-fetch if empty to show something in the popover
        if (projectId && items.length === 0) {
            fetchAndMapAllItems(projectId);
        }
    };

    const handleClose = () => {
        setAnchorEl(null);
    };

    const isOpen = Boolean(anchorEl);

    // Filter items for the preview popup
    const previewItems = items
        .filter(item => defaultCategory === 'all' || item.category === defaultCategory)
        .slice(0, 4); // Show top 4 for the preview

    return (
        <>
            <Tooltip title="Gallery Preview">
                <Box
                    onClick={handleClick}
                    sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        cursor: 'pointer',
                        px: 1,
                        transition: 'all 0.2s',
                        '&:hover': { opacity: 0.7, transform: 'translateY(-1px)' }
                    }}
                >
                    <ImageIcon size={16} style={{ color: theme.palette.primary.main }} />
                    <Typography variant="caption" sx={{ fontSize: '0.65rem', fontWeight: 800, mt: 0.2 }}>
                        Gallery
                    </Typography>
                </Box>
            </Tooltip>

            <Popover
                open={isOpen}
                anchorEl={anchorEl}
                onClose={handleClose}
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'right',
                }}
                transformOrigin={{
                    vertical: 'top',
                    horizontal: 'right',
                }}
                sx={{ 
                    zIndex: 17000,
                    '& .MuiPopover-paper': {
                        mt: 1.5,
                        width: 280,
                        borderRadius: 2,
                        overflow: 'hidden',
                        boxShadow: '0 12px 32px rgba(0,0,0,0.15)',
                        backgroundColor: isDark ? '#1e1e1e' : '#fff',
                        border: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'}`
                    }
                }}
            >
                <Box sx={{ p: 2 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                            Recent {defaultCategory === 'all' ? 'Assets' : 'Renders'}
                        </Typography>
                        {isLoading && <Loader2 size={14} className="animate-spin" style={{ opacity: 0.5 }} />}
                    </Box>

                    {previewItems.length > 0 ? (
                        <Box sx={{ maxHeight: 300, overflowY: 'auto', pr: 0.5 }}>
                            {/* Force 2-column view for the tiny popover */}
                            <Box sx={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(2, 2fr)',
                                gap: 1
                            }}>
                                <GalleryGrid 
                                    items={previewItems} 
                                    viewMode="grid" 
                                    showSelection={false}
                                    onItemClick={(item) => {
                                        openGallery(item.category);
                                        setSelectedItemId(item.id);
                                        handleClose();
                                    }}
                                />
                            </Box>
                        </Box>
                    ) : (
                        <Box sx={{ py: 3, textAlign: 'center', opacity: 0.5 }}>
                            {isLoading ? (
                                <Typography variant="caption">Synchronizing library...</Typography>
                            ) : (
                                <>
                                    <ImageIcon size={32} style={{ marginBottom: 8 }} />
                                    <Typography variant="caption" display="block">No assets found</Typography>
                                </>
                            )}
                        </Box>
                    )}
                </Box>

                <Divider sx={{ opacity: 0.5 }} />

                <Box sx={{ p: 1 }}>
                    <Button
                        fullWidth
                        size="small"
                        endIcon={<ChevronRight size={14} />}
                        onClick={() => {
                            const isExportPlan = defaultCategory === 'floor_plan';
                            openGallery(defaultCategory, isExportPlan);
                            handleClose();
                        }}
                        sx={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            borderRadius: 1,
                            justifyContent: 'space-between',
                            color: isDark ? '#00e5ff' : theme.palette.primary.main
                        }}
                    >
                       View Renders
                    </Button>
                </Box>
            </Popover>
        </>
    );
};
