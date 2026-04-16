import React from 'react';
import {
    Box,
    Typography,
    Button,
    IconButton,
    useTheme,
    Fade
} from '@mui/material';
import {
    Download,
    Share2,
    ExternalLink,
    Maximize2,
    Calendar
} from 'lucide-react';
import { useGalleryStore } from '../../../store/galleryStore';
import { useUIStore } from '../../../store/uiStore';
import { getFullImageUrl } from '../../../core/utils/imageUtils';

export const GalleryPreview: React.FC = () => {
    const theme = useTheme();
    const { selectedItemId, items } = useGalleryStore();
    const appTheme = useUIStore(s => s.theme);
    const isDark = appTheme === 'dark';

    const selectedItem = items.find(i => i.id === selectedItemId) || (items.length > 0 ? items[0] : null);

    if (!selectedItem) {
        return (
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', opacity: 0.5 }}>
                <Typography variant="body2">Select an item to preview</Typography>
            </Box>
        );
    }

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            {/* Action Bar */}
            <Box sx={{
                p: 1,
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 1,
                borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'}`
            }}>
                <Button
                    variant="outlined"
                    size="small"
                    startIcon={<Share2 size={16} />}
                    sx={{ fontSize: '0.75rem', borderRadius: 2 }}
                >
                    Share
                </Button>
                <Button
                    variant="contained"
                    size="small"
                    startIcon={<Download size={16} />}
                    sx={{ fontSize: '0.75rem', borderRadius: 2, backgroundColor: isDark ? '#00e5ff' : theme.palette.primary.main, color: '#000', fontWeight: 700 }}
                >
                    Download
                </Button>
            </Box>

            {/* Media Area */}
            <Box sx={{
                flex: 1,
                p: 3,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: isDark ? '#000' : '#f0f0f0',
                position: 'relative',
                overflow: 'hidden'
            }}>
                <Fade key={selectedItem.id} in timeout={400}>
                    <Box
                        component="img"
                        src={getFullImageUrl(selectedItem.url)}
                        alt={selectedItem.name}
                        sx={{
                            maxWidth: '100%',
                            maxHeight: '100%',
                            objectFit: 'contain',
                            boxShadow: '0 12px 48px rgba(0,0,0,0.3)',
                            borderRadius: 1
                        }}
                    />
                </Fade>

                <IconButton sx={{
                    position: 'absolute',
                    bottom: 16,
                    right: 16,
                    backgroundColor: 'rgba(0,0,0,0.5)',
                    color: '#fff',
                    '&:hover': { backgroundColor: 'rgba(0,0,0,0.8)' }
                }}>
                    <Maximize2 size={20} />
                </IconButton>
            </Box>

            {/* Details Area */}
            <Box sx={{ p: 3, backgroundColor: isDark ? '#1e1e1e' : '#ffffff' }}>



                <Box sx={{ display: 'flex', gap: 1 }}>
                    <Box>

                        <Typography variant="h6" sx={{ fontWeight: 800, fontSize: '1.1rem', mb: 0.5 }}>
                            {selectedItem.name}
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 2 }}>
                            <Calendar size={14} /> {new Date(selectedItem.timestamp).toLocaleString()}
                        </Typography>
                    </Box>
                    <Box sx={{ flex: 1 }} />
                    <Button
                        startIcon={<ExternalLink size={16} />}
                        sx={{ fontSize: '0.75rem', fontWeight: 600 }}
                    >
                        View External
                    </Button>
                </Box>
            </Box>
        </Box>
    );
};
