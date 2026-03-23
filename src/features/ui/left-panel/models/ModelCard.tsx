import React, { useState } from 'react';
import { 
    Card, 
    CardMedia, 
    CardContent, 
    Typography, 
    Skeleton, 
    Box, 
    useTheme
} from '@mui/material';
import type { ModelItem } from '../../../../services/modelService';

interface ModelCardProps {
    model: ModelItem;
    onClick?: (model: ModelItem) => void;
}

export const getFullImageUrl = (thumbnailPath?: string) => {
    if (!thumbnailPath) return 'https://via.placeholder.com/200?text=No+Image';
    
    if (thumbnailPath.startsWith('blob:') || thumbnailPath.startsWith('data:')) {
        return thumbnailPath;
    }
    
    const apiKey = import.meta.env.VITE_BLOB_KEY || '';
    
    if (thumbnailPath.startsWith('http')) {
        return `${thumbnailPath}${apiKey}`;
    }
    
    const basePath = import.meta.env.VITE_BLOB_BASE_URL || 'https://zrealtystoragedev.blob.core.windows.net/';
    
    const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
    const relUrl = thumbnailPath.startsWith('/') ? thumbnailPath.substring(1) : thumbnailPath;
    
    return `${base}${relUrl}${apiKey}`;
};

export const ModelCard = React.memo(({ model, onClick }: ModelCardProps) => {
    const theme = useTheme();
    const [imageLoaded, setImageLoaded] = useState(false);
    const [imageError, setImageError] = useState(false);

    return (
        <Card 
            elevation={0}
            onClick={() => onClick && onClick(model)}
            sx={{ 
                height: '100%', 
                display: 'flex', 
                flexDirection: 'column', 
                borderRadius: '8px',
                border: `1px solid ${theme.palette.divider}`,
                cursor: onClick ? 'pointer' : 'default',
                transition: 'all 0.2s ease',
                '&:hover': onClick ? {
                    boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                    borderColor: theme.palette.primary.main,
                    transform: 'translateY(-2px)'
                } : {}
            }}
        >
            <Box sx={{ position: 'relative', pt: '100%', backgroundColor: theme.palette.background.default }}>
                {!imageLoaded && !imageError && (
                    <Skeleton 
                        variant="rectangular" 
                        animation="wave"
                        sx={{ 
                            position: 'absolute', 
                            top: 0, 
                            left: 0, 
                            width: '100%', 
                            height: '100%' 
                        }} 
                    />
                )}
                
                <CardMedia
                    component="img"
                    image={imageError ? 'https://via.placeholder.com/200?text=No+Image' : getFullImageUrl(model.asset3D?.thumbnail_Url)}
                    alt={model.asset3D?.label || model.vendorProductName || 'Model'}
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
                        objectFit: 'contain',
                        opacity: imageLoaded ? 1 : 0,
                        transition: 'opacity 0.3s ease',
                        p: 1
                    }}
                />
            </Box>
            <CardContent sx={{ p: 1.5, flexGrow: 1, '&:last-child': { pb: 1.5 } }}>
                <Typography 
                    variant="caption" 
                    component="div" 
                    sx={{ 
                        fontWeight: 500, 
                        lineHeight: 1.2,
                        color: theme.palette.text.primary,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                    }}
                >
                    {model.asset3D?.label || model.vendorProductName || 'Unnamed Model'}
                </Typography>
            </CardContent>
        </Card>
    );
});

ModelCard.displayName = 'ModelCard';
