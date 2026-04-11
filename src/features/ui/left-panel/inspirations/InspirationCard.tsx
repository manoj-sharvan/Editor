import React from 'react';
import { 
    Box, 
    Typography, 
    Card, 
    CardActionArea, 
    CardMedia, 
    Tooltip,
    useTheme
} from '@mui/material';
import type { InspirationStyle } from '../../../../services/inspirationService';
import { getFullImageUrl } from '../../../../core/utils/imageUtils';

interface InspirationCardProps {
    inspiration: InspirationStyle;
    onClick: (inspiration: InspirationStyle) => void;
}

export const InspirationCard: React.FC<InspirationCardProps> = ({ inspiration, onClick }) => {
    const theme = useTheme();

    const imageUrl = inspiration.thumbnail_Url 
        ? getFullImageUrl(inspiration.thumbnail_Url)
        : '/placeholder_inspiration.png';

    const roomType = inspiration.rules?.[0]?.room_type || 'General';

    return (
        <Tooltip title={inspiration.name} arrow placement="bottom">
            <Card 
                sx={{ 
                    borderRadius: 1, 
                    overflow: 'hidden',
                    boxShadow: 'none',
                    border: `1px solid ${theme.palette.divider}`,
                    transition: 'transform 0.2s, box-shadow 0.2s',
                    '&:hover': {
                        transform: 'translateY(-4px)',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                        borderColor: theme.palette.primary.main
                    }
                }}
            >
                <CardActionArea onClick={() => onClick(inspiration)}>
                    <CardMedia
                        component="img"
                        height="100"
                        image={imageUrl}
                        alt={inspiration.name}
                        sx={{ objectFit: 'cover' }}
                    />
                    <Box sx={{ p: 1, backgroundColor: 'background.paper' }}>
                        <Typography 
                            variant="caption" 
                            noWrap 
                            display="block" 
                            sx={{ fontWeight: 600, fontSize: '0.75rem', lineHeight: 1.2 }}
                        >
                            {inspiration.name}
                        </Typography>
                        <Typography 
                            variant="caption" 
                            color="text.secondary" 
                            noWrap 
                            display="block"
                            sx={{ fontSize: '0.65rem' }}
                        >
                            {roomType}
                        </Typography>
                    </Box>
                </CardActionArea>
            </Card>
        </Tooltip>
    );
};
