import React, { useState } from 'react';
import { 
    Box, 
    Typography, 
    Card, 
    CardActionArea, 
    CardMedia, 
    Tooltip,
    useTheme,
    IconButton,
    Popover,
    Divider
} from '@mui/material';
import { InfoOutlined as InfoIcon } from '@mui/icons-material';
import type { InspirationStyle } from '../../../../services/inspirationService';
import { getFullImageUrl } from '../../../../core/utils/imageUtils';
import { useUIStore } from '../../../../store/uiStore';
import { formatArea } from '../../../../core/utils/units';

interface InspirationCardProps {
    inspiration: InspirationStyle;
    onClick: (inspiration: InspirationStyle) => void;
}

export const InspirationCard: React.FC<InspirationCardProps> = ({ inspiration, onClick }) => {
    const theme = useTheme();
    const unit = useUIStore(s => s.unit);
    const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

    const handleInfoEnter = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
    };

    const handleInfoLeave = () => {
        setAnchorEl(null);
    };

    const isPopoverOpen = Boolean(anchorEl);

    const imageUrl = inspiration.thumbnail_Url 
        ? getFullImageUrl(inspiration.thumbnail_Url)
        : '/placeholder_inspiration.png';

    const roomType = inspiration.rules?.[0]?.room_type || 'General';

    // Area conversion: API gives m2. We want to show it in current display unit.
    const formatAreaFromM2 = (m2: number) => {
        const mm2 = m2 * 1_000_000;
        return formatArea(mm2, unit);
    };

    return (
        <Box sx={{ position: 'relative' }}>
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

            {/* Info Icon Button (Triggers on Hover) */}
            <IconButton 
                size="small" 
                onMouseEnter={handleInfoEnter}
                onMouseLeave={handleInfoLeave}
                sx={{ 
                    position: 'absolute', 
                    top: 4, 
                    right: 4, 
                    zIndex: 2,
                    backgroundColor: 'rgba(255, 255, 255, 0.8)',
                    backdropFilter: 'blur(4px)',
                    padding: '2px',
                    '&:hover': {
                        backgroundColor: 'white',
                        color: theme.palette.primary.main
                    }
                }}
            >
                <InfoIcon sx={{ fontSize: '1rem' }} />
            </IconButton>

            {/* Info Popover (Hover Based) */}
            <Popover
                open={isPopoverOpen}
                anchorEl={anchorEl}
                onClose={handleInfoLeave}
                anchorOrigin={{
                    vertical: 'center',
                    horizontal: 'right',
                }}
                transformOrigin={{
                    vertical: 'center',
                    horizontal: 'left',
                }}
                disableRestoreFocus
                sx={{
                    pointerEvents: 'none', // Allows clicking through to elements underneath if needed, and prevents flickering
                }}
                PaperProps={{
                    onMouseEnter: handleInfoEnter, // Keep open if mouse moves into popover
                    onMouseLeave: handleInfoLeave,
                    sx: {
                        width: 280,
                        borderRadius: 2,
                        boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
                        overflow: 'hidden',
                        ml: 1,
                        pointerEvents: 'auto' // Re-enable pointer events for the paper content
                    }
                }}
            >
                <Box>
                    <CardMedia
                        component="img"
                        height="180"
                        image={imageUrl}
                        alt={inspiration.name}
                        sx={{ objectFit: 'cover' }}
                    />
                    <Box sx={{ p: 2 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
                            {inspiration.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5, lineHeight: 1.4 }}>
                            {inspiration.description || 'No description available for this style.'}
                        </Typography>
                        
                        <Divider sx={{ my: 1.5 }} />

                        <Typography variant="caption" sx={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: theme.palette.text.secondary, display: 'block', mb: 1 }}>
                            Room Requirements
                        </Typography>
                        
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <Typography variant="caption" color="text.secondary">Style ID</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 600 }}>#{inspiration.style_Id}</Typography>
                            </Box>
                            
                            {inspiration.rules && inspiration.rules.length > 0 ? (
                                inspiration.rules.map((rule, idx) => (
                                    <Box key={idx} sx={{ p: 1, borderRadius: 1, backgroundColor: 'rgba(0,0,0,0.03)', mt: 0.5 }}>
                                        <Typography variant="caption" sx={{ fontWeight: 700, color: theme.palette.primary.main, display: 'block', mb: 0.5 }}>
                                            Target: {rule.room_type}
                                        </Typography>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                            <Typography variant="caption" color="text.secondary">Min Area</Typography>
                                            <Typography variant="caption" sx={{ fontWeight: 600 }}>{formatAreaFromM2(rule.min_area_m2)}</Typography>
                                        </Box>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                            <Typography variant="caption" color="text.secondary">Max Area</Typography>
                                            <Typography variant="caption" sx={{ fontWeight: 600 }}>{formatAreaFromM2(rule.max_area_m2)}</Typography>
                                        </Box>
                                    </Box>
                                ))
                            ) : (
                                <Typography variant="caption" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                                    No specific area constraints.
                                </Typography>
                            )}
                        </Box>
                    </Box>
                </Box>
            </Popover>
        </Box>
    );
};
