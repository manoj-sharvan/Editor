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
import type { Inspiration } from '../../../../services/inspirationService';

interface InspirationCardProps {
    inspiration: Inspiration;
    onClick: (inspiration: Inspiration) => void;
}

export const InspirationCard: React.FC<InspirationCardProps> = ({ inspiration, onClick }) => {
    const theme = useTheme();

    return (
        <Tooltip title={inspiration.inspirationName} arrow placement="bottom">
            <Card 
                sx={{ 
                    borderRadius: 2, 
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
                        image={inspiration.imageUrl || '/placeholder_inspiration.png'}
                        alt={inspiration.inspirationName}
                        sx={{ objectFit: 'cover' }}
                    />
                    <Box sx={{ p: 1, backgroundColor: 'background.paper' }}>
                        <Typography 
                            variant="caption" 
                            noWrap 
                            display="block" 
                            sx={{ fontWeight: 600, fontSize: '0.7rem' }}
                        >
                            {inspiration.inspirationName}
                        </Typography>
                        <Typography 
                            variant="caption" 
                            color="text.secondary" 
                            noWrap 
                            display="block"
                            sx={{ fontSize: '0.65rem' }}
                        >
                            {inspiration.roomType}
                        </Typography>
                    </Box>
                </CardActionArea>
            </Card>
        </Tooltip>
    );
};
