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
import { AlertCircle, Play } from 'lucide-react';
import { useUserFeatureStore } from '../../../store/userFeatureStore';
import { useAuthStore } from '../../../store/authStore';
import { ACCOUNT_TYPES, DISPLAY_ORDER } from '../../../core/constants/accountConstants';

import { formatGalleryDate } from '../../../core/utils/dateUtils';

export const GalleryGrid: React.FC<{ 
    items: GalleryItem[]; 
    viewMode: 'grid' | 'list';
    onItemClick?: (item: GalleryItem) => void;
    showSelection?: boolean;
}> = ({ items, viewMode, onItemClick, showSelection = true }) => {
    const theme = useTheme();
    const { selectedItemId, setSelectedItemId } = useGalleryStore();
    const appTheme = useUIStore(s => s.theme);
    const isDark = appTheme === 'dark';
    const { activePlan } = useUserFeatureStore();
    const user = useAuthStore(state => state.user);
    const isBusiness = user?.accountType === ACCOUNT_TYPES.BUSINESS;
    const userDisplayOrder = activePlan?.displayOrder == DISPLAY_ORDER.FREE || false;
    const isAllowWaterMark = !isBusiness && userDisplayOrder;
    if (items.length === 0) {
        return (
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', opacity: 0.5 }}>
                <Typography variant="body2">No items found in this category.</Typography>
            </Box>
        );
    }

    const isListView = viewMode === 'list';
    const activeItemId = selectedItemId;

    return (
        <Box 
            onContextMenu={(e) => e.preventDefault()}
            sx={{
                display: 'grid',
                gridTemplateColumns: isListView
                    ? '2fr'
                    : 'repeat(auto-fill, minmax(130px, 1fr))',
                gap: 1.5,
                width: '100%',
                userSelect: 'none'
            }}
        >
            {items.map((item) => {
                const isSelected = showSelection && activeItemId === item.id;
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
                            onClick={() => {
                                if (isClickable) {
                                    setSelectedItemId(item.id);
                                    if (onItemClick) {
                                        onItemClick(item);
                                    }
                                }
                            }}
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
                                ) : item.type === 'video' ? (
                                    <Box sx={{
                                        position: 'absolute',
                                        top: 0,
                                        left: 0,
                                        width: '100%',
                                        height: '100%',
                                    }}>
                                        {item.thumbnailUrl && item.thumbnailUrl !== item.url ? (
                                            <Box
                                                component="img"
                                                src={getFullImageUrl(item.thumbnailUrl)}
                                                alt={item.name}
                                                sx={{
                                                    width: '100%',
                                                    height: '100%',
                                                    objectFit: 'cover',
                                                }}
                                            />
                                        ) : (
                                            <Box
                                                component="video"
                                                src={getFullImageUrl(item.url)}
                                                preload="metadata"
                                                muted
                                                playsInline
                                                sx={{
                                                    width: '100%',
                                                    height: '100%',
                                                    objectFit: 'cover',
                                                }}
                                            />
                                        )}
                                        <Box sx={{
                                            position: 'absolute',
                                            top: 0,
                                            left: 0,
                                            width: '100%',
                                            height: '100%',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            background: 'rgba(0,0,0,0.25)',
                                        }}>
                                            <Box sx={{
                                                width: 36,
                                                height: 36,
                                                borderRadius: '50%',
                                                backgroundColor: 'rgba(0,0,0,0.55)',
                                                backdropFilter: 'blur(6px)',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                            }}>
                                                <Play size={18} color="#fff" fill="#fff" />
                                            </Box>
                                        </Box>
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
                                
                                {/* Watermark Overlay for Thumbnails */}
                              {isAllowWaterMark &&  <Box sx={{
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                    right: 0,
                                    bottom: 0,
                                    pointerEvents: 'none',
                                    backgroundImage: `url("data:image/svg+xml,%3Csvg width='150' height='150' viewBox='0 0 150 150' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='white' stroke-width='1' stroke-opacity='0.15'%3E%3Cline x1='0' y1='0' x2='150' y2='150' /%3E%3Cline x1='150' y1='0' x2='0' y2='150' /%3E%3C/g%3E%3Ctext x='75' y='80' fill='white' font-family='Arial, sans-serif' font-size='12' font-weight='900' text-anchor='middle' transform='rotate(-45 75 75)' fill-opacity='0.3'%3EZLENDO%3C/text%3E%3C/svg%3E")`,
                                    backgroundRepeat: 'repeat',
                                    backgroundSize: '150px 150px',
                                    zIndex: 1
                                }} />}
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
                                    {formatGalleryDate(item.timestamp)}
                                </Typography>
                            </Box>
                        </CardActionArea>
                    </Card>
                );
            })}
        </Box>
    );
};
