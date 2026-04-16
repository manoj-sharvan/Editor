import {
    Box,
    Typography,
    Card,
    CardMedia,
    CardActionArea,
    useTheme,
    Chip,
    CircularProgress
} from '@mui/material';
import { useGalleryStore } from '../../../store/galleryStore';
import type { GalleryItem } from '../../../store/galleryStore';
import { useUIStore } from '../../../store/uiStore';
import { getFullImageUrl } from '../../../core/utils/imageUtils';
import { AlertCircle } from 'lucide-react';

export const GalleryGrid: React.FC<{ items: GalleryItem[], viewMode: 'grid' | 'list' }> = ({ items, viewMode }) => {
    const theme = useTheme();
    const { selectedItemId, setSelectedItemId } = useGalleryStore();
    const appTheme = useUIStore(s => s.theme);
    const isDark = appTheme === 'dark';

    if (items.length === 0) {
        return (
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', opacity: 0.5 }}>
                <Typography variant="body2">No items found in this category.</Typography>
            </Box>
        );
    }

    const isListView = viewMode === 'list';

    return (
        <Box sx={{
            display: 'grid',
            gridTemplateColumns: isListView
                ? '2fr'
                : 'repeat(auto-fill, minmax(130px, 1fr))',
            gap: 1.5,
            width: '100%'
        }}>
            {items.map((item) => {
                const isSelected = selectedItemId === item.id;
                const isInProgress = item.status?.toLowerCase() === 'inprogress';
                const isFailed = item.status?.toLowerCase() === 'failed' || item.status?.toLowerCase() === 'error';
                const hasNoUrl = !item.url || item.url === '';

                const isClickable = !item.status || item.status.toLowerCase() === 'completed';

                return (
                    <Card
                        key={item.id}
                        elevation={0}
                        sx={{
                            borderRadius: 1.5,
                            overflow: 'hidden',
                            border: `2px solid ${isSelected ? (isDark ? '#00e5ff' : theme.palette.primary.main) : 'transparent'}`,
                            transition: 'all 0.2s ease',
                            backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
                            opacity: isClickable ? 1 : 0.7,
                            cursor: isClickable ? 'pointer' : 'default',
                            '&:hover': isClickable ? {
                                boxShadow: '0 4px 10px rgba(0,0,0,0.12)',
                                transform: 'scale(1.01)'
                            } : {}
                        }}
                    >
                        <CardActionArea
                            onClick={() => isClickable && setSelectedItemId(item.id)}
                            disabled={!isClickable}
                        >
                            <Box sx={{ position: 'relative', pt: '65%', backgroundColor: isDark ? '#1a1a1a' : '#f0f0f0' }}>
                                {item.resolution && !isInProgress && (
                                    <Chip
                                        label={item.resolution}
                                        size="small"
                                        sx={{
                                            position: 'absolute',
                                            top: 6,
                                            left: 6,
                                            zIndex: 2,
                                            backgroundColor: 'rgba(0,0,0,0.6)',
                                            color: '#fff',
                                            fontSize: '0.6rem',
                                            height: 18,
                                            fontWeight: 700,
                                            backdropFilter: 'blur(4px)',
                                            px: 0.5
                                        }}
                                    />
                                )}

                                {hasNoUrl || isInProgress ? (
                                    <Box sx={{
                                        position: 'absolute',
                                        top: 0,
                                        left: 0,
                                        width: '100%',
                                        height: '100%',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: 1,
                                        p: 1,
                                        textAlign: 'center'
                                    }}>
                                        {isInProgress ? (
                                            <>
                                                <CircularProgress
                                                    size={24}
                                                    thickness={4}
                                                    value={item.progress || 0}
                                                    variant={item.progress ? "determinate" : "indeterminate"}
                                                    sx={{ color: isDark ? '#00e5ff' : theme.palette.primary.main }}
                                                />
                                                <Typography variant="caption" sx={{ fontSize: '0.6rem', fontWeight: 700, opacity: 0.8 }}>
                                                    {item.progress ? `${item.progress}%` : 'Rendering...'}
                                                </Typography>
                                            </>
                                        ) : isFailed ? (
                                            <>
                                                <AlertCircle size={20} color="#ff4444" />
                                                <Typography variant="caption" sx={{ fontSize: '0.6rem', color: '#ff4444', fontWeight: 700 }}>
                                                    Failed
                                                </Typography>
                                            </>
                                        ) : (
                                            <Typography variant="caption" sx={{ fontSize: '0.6rem', opacity: 0.6 }}>
                                                Pending...
                                            </Typography>
                                        )}
                                    </Box>
                                ) : (
                                    <CardMedia
                                        component="img"
                                        image={getFullImageUrl(item.thumbnailUrl)}
                                        alt={item.name}
                                        sx={{
                                            position: 'absolute',
                                            top: 0,
                                            left: 0,
                                            width: '100%',
                                            height: '100%',
                                            objectFit: 'cover'
                                        }}
                                    />
                                )}
                            </Box>
                            <Box sx={{ p: 1 }}>
                                <Typography variant="caption" sx={{
                                    fontWeight: 700,
                                    fontSize: '0.7rem',
                                    display: 'block',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    color: isDark ? '#fff' : '#000',
                                    mb: 0.2
                                }}>
                                    {item.name}
                                </Typography>
                                <Typography variant="caption" sx={{ fontSize: '0.6rem', opacity: 0.5, display: 'block' }}>
                                    {new Date(item.timestamp).toLocaleDateString()}
                                </Typography>
                            </Box>
                        </CardActionArea>
                    </Card>
                );
            })}
        </Box>
    );
};
