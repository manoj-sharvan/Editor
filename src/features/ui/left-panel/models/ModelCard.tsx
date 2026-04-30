import React, { useState } from 'react';
import {
    Card,
    CardMedia,
    CardContent,
    Typography,
    Skeleton,
    Box,
    useTheme,
    IconButton,
    Popover,
    Divider,
    CardActionArea,
} from '@mui/material';
import { InfoOutlined as InfoIcon, LockOutlined as LockIcon } from '@mui/icons-material';
import type { ModelItem } from '../../../../services/modelService';
import { useUIStore } from '../../../../store/uiStore';
import { useAuthStore } from '../../../../store/authStore';
import { getFullImageUrl } from '../../../../core/utils/imageUtils';
import { useUserFeatureStore } from '../../../../store/userFeatureStore';
import { ACCOUNT_TYPES, REGION_CODE } from '../../../../core/constants/accountConstants';

interface ModelCardProps {
    model: ModelItem;
    onClick?: (model: ModelItem) => void;
}

export const ModelCard = React.memo(({ model, onClick }: ModelCardProps) => {
    const theme = useTheme();
    const [imageLoaded, setImageLoaded] = useState(false);
    const [imageError, setImageError] = useState(false);
    const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

    const handleInfoEnter = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
    };

    const handleInfoLeave = () => {
        setAnchorEl(null);
    };

    const isPopoverOpen = Boolean(anchorEl);

    const label = model.asset3D?.label || model.asset3D?.asset3D_Name || model.vendorProductName || model.vendorName || 'Unnamed Model';
    const description = model.asset3D?.description || (model as any).description || 'No description available for this item.';
    const price = model.asset3D?.selling_Price || 0;
    const vendor = model.vendorName || 'General';

    const user = useAuthStore(state => state.user);
    const userActiveplan = useUserFeatureStore(state => state.activePlan);
    const isEnablePrice = user?.regionCode === REGION_CODE.INDIA;
    const isBusiness = user?.accountType === ACCOUNT_TYPES.BUSINESS;
    const userDisplayOrder = userActiveplan?.displayOrder || 0;
    const assetDisplayOrder = model.displayOrder ?? 0;

    // If account type is Business, allow all. Otherwise, allow if asset displayOrder <= user plan displayOrder
    const isLocked = !isBusiness && assetDisplayOrder > userDisplayOrder;

    return (
        <Box
            sx={{
                position: 'relative',
                height: '100%',
                '&:hover .info-button': {
                    opacity: 1,
                    transform: 'scale(1)'
                }
            }}
        >
            <Card
                elevation={0}
                draggable={!isLocked}
                onDragStart={(e) => {
                    if (isLocked) {
                        e.preventDefault();
                        return;
                    }
                    useUIStore.getState().setIsDraggingModel(true);
                    e.dataTransfer.setData('application/json', JSON.stringify(model));
                    e.dataTransfer.effectAllowed = 'copy';
                    const img = new Image();
                    img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
                    e.dataTransfer.setDragImage(img, 0, 0);

                    const asset = model.asset3D as any;
                    const w = (asset?.width || 100) * 10;
                    const d = (asset?.thickness || 100) * 10;
                    const h = (asset?.height || 100) * 10;
                    const alt = (asset?.altitude || (asset?.mounting_type === 'wall_mount' || asset?.mounting_type === 'wall_mounted' ? 120 : 0)) * 10;

                    useUIStore.getState().setPreviewItemAndTool({
                        x: 0,
                        y: 0,
                        rotation: 0,
                        width: w,
                        depth: d,
                        height: h,
                        altitude: alt,
                        mounting_type: asset?.mounting_type,
                        assetId: asset?.asset3D_Id?.toString() || (model as any).categoryId?.toString() || 'default-furniture',
                        name: label,
                        valid: true,
                        asset_urls: {
                            SVG_URL: asset?.svg_Url || null,
                            //GLB_File_URL: asset?.glb_Url || asset?.lowPoly_Glb || null,
                            GLB_File_URL: asset?.lowPoly_Glb || null,
                            thumbnail_url: asset?.thumbnail_Url || null
                        },
                        slug: asset?.slug
                    });
                }}
                onDragEnd={() => {
                    useUIStore.getState().setIsDraggingModel(false);
                    useUIStore.getState().setActivePopoverId(null);
                }}
                sx={{
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    borderRadius: 1,
                    border: `1px solid ${theme.palette.divider}`,
                    cursor: isLocked ? 'not-allowed' : (onClick ? 'pointer' : 'grab'),
                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                    overflow: 'hidden',
                    backgroundColor: isLocked ? 'action.hover' : 'background.paper',
                    opacity: isLocked ? 0.7 : 1,
                    '&:hover': isLocked ? {} : {
                        boxShadow: '0 8px 16px rgba(0,0,0,0.1)',
                        borderColor: theme.palette.primary.main,
                        transform: 'translateY(-4px)',
                    }
                }}
            >
                <CardActionArea
                    onClick={() => {
                        if (!isLocked && onClick) onClick(model);
                    }}
                    disabled={isLocked}
                    sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}
                >
                    <Box sx={{ position: 'relative', pt: '80%', backgroundColor: 'rgba(0,0,0,0.02)' }}>
                        {!imageLoaded && !imageError && (
                            <Skeleton
                                variant="rectangular"
                                animation="wave"
                                sx={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}
                            />
                        )}
                        <CardMedia
                            component="img"
                            image={imageError ? 'https://via.placeholder.com/200?text=No+Image' : getFullImageUrl(model.asset3D?.thumbnail_Url || model.asset3D?.svg_Url)}
                            alt={label}
                            onLoad={() => setImageLoaded(true)}
                            onError={() => {
                                setImageError(true);
                                setImageLoaded(true);
                            }}
                            sx={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                opacity: imageLoaded ? 1 : 0,
                                transition: 'opacity 0.3s ease',
                                filter: isLocked ? 'grayscale(80%) opacity(0.8)' : 'none'
                            }}
                        />
                        {isLocked && (
                            <Box
                                sx={{
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                    width: '100%',
                                    height: '100%',
                                    backgroundColor: 'rgba(0,0,0,0.2)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    zIndex: 1
                                }}
                            >
                                <LockIcon sx={{ fontSize: 32, color: 'white', dropShadow: '0px 2px 4px rgba(0,0,0,0.5)' }} />
                            </Box>
                        )}
                    </Box>
                    <CardContent sx={{ p: 1, flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                        <Box>
                            <Typography
                                variant="caption"
                                sx={{
                                    fontWeight: 600,
                                    lineHeight: 1.2,
                                    fontSize: '0.75rem',
                                    color: 'text.primary',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    mb: 0.5
                                }}
                            >
                                {label}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.65rem', display: 'block' }}>
                                {vendor}
                            </Typography>
                        </Box>

                        {isEnablePrice && <Box sx={{ mt: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Typography
                                variant="caption"
                                sx={{
                                    fontWeight: 700,
                                    color: theme.palette.primary.main,
                                    fontSize: '0.8rem'
                                }}
                            >
                                ₹{price.toLocaleString()}
                            </Typography>
                        </Box>}
                    </CardContent>
                </CardActionArea>
            </Card>

            {/* Info Button */}
            <IconButton
                className="info-button"
                size="small"
                onMouseEnter={handleInfoEnter}
                onMouseLeave={handleInfoLeave}
                sx={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    zIndex: 2,
                    backgroundColor: 'rgba(255, 255, 255, 0.9)',
                    backdropFilter: 'blur(8px)',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                    opacity: 0.7,
                    transform: 'scale(0.9)',
                    transition: 'all 0.2s ease',
                    padding: '4px',
                    '&:hover': {
                        backgroundColor: 'white',
                        color: theme.palette.primary.main,
                        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                        opacity: 1,
                        transform: 'scale(1)'
                    }
                }}
            >
                <InfoIcon sx={{ fontSize: '1.1rem' }} />
            </IconButton>

            {/* Popover Details */}
            <Popover
                open={isPopoverOpen}
                anchorEl={anchorEl}
                onClose={handleInfoLeave}
                anchorOrigin={{ vertical: 'center', horizontal: 'right' }}
                transformOrigin={{ vertical: 'center', horizontal: 'left' }}
                disableRestoreFocus
                sx={{ pointerEvents: 'none' }}
                PaperProps={{
                    onMouseEnter: handleInfoEnter,
                    onMouseLeave: handleInfoLeave,
                    sx: {
                        width: 280,
                        borderRadius: 2,
                        boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
                        overflow: 'hidden',
                        ml: 1,
                        pointerEvents: 'auto'
                    }
                }}
            >
                <Box>
                    <Box sx={{ height: 200, backgroundColor: 'rgba(0,0,0,0.03)', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 1 }}>
                        <CardMedia
                            component="img"
                            image={getFullImageUrl(model.asset3D?.thumbnail_Url || model.asset3D?.svg_Url)}
                            alt={label}
                            sx={{
                                maxHeight: '100%',
                                maxWidth: '100%',
                                width: 'auto',
                                height: 'auto',
                                objectFit: 'contain'
                            }}
                        />
                    </Box>
                    <Box sx={{ p: 2 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
                            {label}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5, lineHeight: 1.4 }}>
                            {description}
                        </Typography>

                        <Divider sx={{ my: 1.5 }} />

                        <Typography variant="caption" sx={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: theme.palette.text.secondary, display: 'block', mb: 1 }}>
                            Product Details
                        </Typography>

                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <Typography variant="caption" color="text.secondary">Asset ID</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 600 }}>#{model.asset3D?.asset3D_Id || 'N/A'}</Typography>
                            </Box>

                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <Typography variant="caption" color="text.secondary">Vendor</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 600 }}>{vendor}</Typography>
                            </Box>

                            {isEnablePrice && <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <Typography variant="caption" color="text.secondary">Price</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 700, color: theme.palette.primary.main }}>₹{price.toLocaleString()}</Typography>
                            </Box>}

                            {model.asset3D && (
                                <Box sx={{ p: 1, borderRadius: 1, backgroundColor: 'rgba(0,0,0,0.03)', mt: 0.5 }}>
                                    <Typography variant="caption" sx={{ fontWeight: 700, color: theme.palette.primary.main, display: 'block', mb: 0.5 }}>
                                        Technical Dimensions
                                    </Typography>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <Typography variant="caption" color="text.secondary">Width</Typography>
                                        <Typography variant="caption" sx={{ fontWeight: 600 }}>{model.asset3D.width} cm</Typography>
                                    </Box>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <Typography variant="caption" color="text.secondary">Height</Typography>
                                        <Typography variant="caption" sx={{ fontWeight: 600 }}>{model.asset3D.height} cm</Typography>
                                    </Box>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <Typography variant="caption" color="text.secondary">Depth</Typography>
                                        <Typography variant="caption" sx={{ fontWeight: 600 }}>{model.asset3D.thickness} cm</Typography>
                                    </Box>
                                </Box>
                            )}
                        </Box>
                    </Box>
                </Box>
            </Popover>
        </Box>
    );
});

ModelCard.displayName = 'ModelCard';
