import React from 'react';
import {
    Box,
    Typography,
    Button,
    useTheme,
    Fade,
    CircularProgress
} from '@mui/material';
import {
    Download,
    Calendar
} from 'lucide-react';
import { useGalleryStore } from '../../../store/galleryStore';
import { useUIStore } from '../../../store/uiStore';
import { useUserFeatureStore } from '../../../store/userFeatureStore';
import { getFullImageUrl } from '../../../core/utils/imageUtils';
import { useAuthStore } from '../../../store/authStore';
import { ACCOUNT_TYPES, DISPLAY_ORDER } from '../../../core/constants/accountConstants';
import { formatGalleryDate } from '../../../core/utils/dateUtils';
import { InnerSectionLoader } from '../../../ui/components/InnerSectionLoader';

export const GalleryPreview: React.FC = () => {
    const theme = useTheme();
    const { selectedItemId, items } = useGalleryStore();
    const appTheme = useUIStore(s => s.theme);
    const { activePlan } = useUserFeatureStore();
    const isDark = appTheme === 'dark';
    const user = useAuthStore(state => state.user);
    const isBusiness = user?.accountType === ACCOUNT_TYPES.BUSINESS;
    const userDisplayOrder = activePlan?.displayOrder == DISPLAY_ORDER.FREE || false;
    const isAllowWaterMark = !isBusiness && userDisplayOrder;
    
    const selectedItem = items.find(i => i.id === selectedItemId) || null;
    const [downloading, setDownloading] = React.useState(false);
    
    const handleDownload = async () => {
        if (!selectedItem) return;
        setDownloading(true);
        try {
            const response = await fetch(getFullImageUrl(selectedItem.url));
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            
            // Set file extension based on type or category
            const extension = selectedItem.type === 'video' ? 'mp4' : 'png';
            link.download = `${selectedItem.name.replace(/\s+/g, '_')}_${selectedItem.id}.${extension}`;
            
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);
        } catch (error) {
            console.error('[GalleryPreview] Download failed:', error);
        } finally {
            setDownloading(false);
        }
    };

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
                    variant="contained"
                    size="small"
                    disabled={isAllowWaterMark || downloading}
                    onClick={handleDownload}
                    startIcon={downloading ? <CircularProgress size={16} color="inherit" /> : <Download size={16} />}
                    sx={{ 
                        fontSize: '0.75rem', 
                        borderRadius: 2, 
                        backgroundColor: isDark ? '#00e5ff' : theme.palette.primary.main, 
                        color: '#000', 
                        fontWeight: 700,
                        '&:disabled': {
                            backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)',
                            color: isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)'
                        }
                    }}
                >
                    {downloading ? 'Downloading...' : 'Download'}
                </Button>
            </Box>

            {/* Media Area */}
            <Box
                onContextMenu={(e) => e.preventDefault()}
                sx={{
                    flex: 1,
                    p: 3,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isDark ? '#000' : '#f0f0f0',
                    position: 'relative',
                    overflow: 'hidden',
                    userSelect: 'none'
                }}
            >
                <Fade key={selectedItem.id} in timeout={400}>
                    <Box sx={{ position: 'relative', display: 'inline-flex', justifyContent: 'center', alignItems: 'center', maxWidth: '100%', maxHeight: '100%' }}>
                        {selectedItem.type === 'video' ? (
                            <Box
                                component="video"
                                src={getFullImageUrl(selectedItem.url)}
                                controls
                                controlsList="nodownload"
                                autoPlay
                                playsInline
                                sx={{
                                    maxWidth: '100%',
                                    maxHeight: '70vh',
                                    objectFit: 'contain',
                                    boxShadow: '0 12px 48px rgba(0,0,0,0.3)',
                                    borderRadius: 1,
                                    backgroundColor: '#000',
                                }}
                            />
                        ) : (
                            <Box
                                component="img"
                                src={getFullImageUrl(selectedItem.thumbnailUrl || selectedItem.url)}
                                alt={selectedItem.name}
                                sx={{
                                    maxWidth: '100%',
                                    maxHeight: '100%',
                                    objectFit: 'contain',
                                    boxShadow: '0 12px 48px rgba(0,0,0,0.3)',
                                    borderRadius: 1,
                                    pointerEvents: 'none' // Prevent dragging image
                                }}
                            />
                        )}

                        {/* Watermark Overlay (Conditional) */}
                        {isAllowWaterMark && (
                            <Box sx={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                right: 0,
                                bottom: 0,
                                pointerEvents: 'none',
                                opacity: 0.25,
                                backgroundImage: `url("data:image/svg+xml,%3Csvg width='400' height='400' viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='white' stroke-width='1' stroke-opacity='0.2'%3E%3Cline x1='0' y1='0' x2='400' y2='400' /%3E%3Cline x1='400' y1='0' x2='0' y2='400' /%3E%3C/g%3E%3Ctext x='200' y='210' fill='white' font-family='Arial, sans-serif' font-size='24' font-weight='900' text-anchor='middle' transform='rotate(-45 200 200)' fill-opacity='0.4'%3EZLENDO REALTY%3C/text%3E%3C/svg%3E")`,
                                backgroundRepeat: 'repeat',
                                backgroundSize: '400px 400px',
                                zIndex: 2,
                            }} />
                        )}

                        {/* Downloading Overlay */}
                        {downloading && (
                            <Box sx={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                right: 0,
                                bottom: 0,
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.6)',
                                backdropFilter: 'blur(8px)',
                                zIndex: 10,
                                borderRadius: 1
                            }}>
                                <InnerSectionLoader />
                            </Box>
                        )}
                    </Box>
                </Fade>


            </Box>

            {/* Details Area */}
            <Box sx={{ p: 3, backgroundColor: isDark ? '#1e1e1e' : '#ffffff' }}>



                <Box sx={{ display: 'flex', gap: 1 }}>
                    <Box>

                        <Typography variant="h6" sx={{ fontWeight: 800, fontSize: '1.1rem', mb: 0.5 }}>
                            {selectedItem.name}
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 2 }}>
                            <Calendar size={14} /> {formatGalleryDate(selectedItem.timestamp)}
                        </Typography>
                    </Box>
                    <Box sx={{ flex: 1 }} />

                </Box>
            </Box>
        </Box>
    );
};
