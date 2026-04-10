import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
    Box,
    TextField,
    InputAdornment,
    IconButton,
    Typography,
    CircularProgress,
    Select,
    MenuItem,
    FormControl,
    Tabs,
    Tab,
    List,
    ListItemButton,
    ListItemText,
    useTheme
} from '@mui/material';
import {
    Clear as ClearIcon,
    Search as SearchIcon,
    AutoAwesome as SparkleIcon,
    PersonOutline as PersonIcon,
    MeetingRoomOutlined as RoomIcon
} from '@mui/icons-material';

import { useInspirationStore } from '../../../../store/inspirationStore';
import { InspirationCard } from './InspirationCard';
import type { Inspiration } from '../../../../services/inspirationService';
import { InnerSectionLoader } from '../../../../ui/components/InnerSectionLoader';

export const InspirationPanel: React.FC = () => {
    const theme = useTheme();
    const {
        inspirations,
        totalInspirations,
        categories,
        roomTypes,
        isInspirationsLoading,
        currentPage,
        selectedSection,
        selectedCategoryId,
        selectedRoom,
        setSelectedSection,
        setSelectedCategory,
        setSearchQuery,
        setSelectedRoom,
        setPage,
        loadCategories,
        loadRoomTypes,
        loadInspirations
    } = useInspirationStore();

    const [searchValue, setSearchValue] = useState('');
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Initial load
    useEffect(() => {
        loadCategories();
        loadRoomTypes();
        loadInspirations();
    }, [loadCategories, loadRoomTypes, loadInspirations]);

    const handleSearchChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setSearchValue(value);
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = setTimeout(() => {
            setSearchQuery(value);
        }, 500);
    }, [setSearchQuery]);

    const clearSearch = useCallback(() => {
        setSearchValue('');
        setSearchQuery('');
    }, [setSearchQuery]);

    const observer = useRef<IntersectionObserver | null>(null);
    const hasMore = inspirations.length < totalInspirations;

    const lastElementRef = useCallback((node: HTMLDivElement | null) => {
        if (isInspirationsLoading) return;
        if (observer.current) observer.current.disconnect();
        observer.current = new IntersectionObserver(entries => {
            if (entries[0].isIntersecting && hasMore) {
                setPage(currentPage + 1);
            }
        });
        if (node) observer.current.observe(node);
    }, [isInspirationsLoading, hasMore, currentPage, setPage]);

    const onApplyInspiration = (inspiration: Inspiration) => {
        console.log('Applying inspiration:', inspiration.inspirationName);
        // Implement application logic here (e.g., updating scene materials/items)
    };

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: theme.palette.background.paper, overflow: 'hidden' }}>
            
            {/* Top Navigation: Global vs My inspirations */}
            <Box sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}>
                <Tabs 
                    value={selectedSection} 
                    onChange={(_, val) => setSelectedSection(val)}
                    variant="fullWidth"
                    sx={{ minHeight: 48 }}
                >
                    <Tab 
                        label="Global" 
                        value="global" 
                        icon={<SparkleIcon fontSize="small" />} 
                        iconPosition="start"
                        sx={{ fontSize: '0.8rem', minHeight: 48 }} 
                    />
                    <Tab 
                        label="My Designs" 
                        value="my" 
                        icon={<PersonIcon fontSize="small" />} 
                        iconPosition="start"
                        sx={{ fontSize: '0.8rem', minHeight: 48 }} 
                    />
                </Tabs>
            </Box>

            {/* Search Bar */}
            <Box sx={{ p: 2, borderBottom: `1px solid ${theme.palette.divider}` }}>
                <TextField
                    fullWidth
                    size="small"
                    placeholder="Search inspirations..."
                    value={searchValue}
                    onChange={handleSearchChange}
                    InputProps={{
                        startAdornment: (
                            <InputAdornment position="start">
                                <SearchIcon fontSize="small" color="action" />
                            </InputAdornment>
                        ),
                        endAdornment: searchValue && (
                            <InputAdornment position="end">
                                <IconButton size="small" onClick={clearSearch}>
                                    <ClearIcon fontSize="small" />
                                </IconButton>
                            </InputAdornment>
                        )
                    }}
                />
            </Box>

            <Box sx={{ display: 'flex', flexGrow: 1, overflow: 'hidden' }}>
                
                {/* Simplified Single-Level Category & Room Selector Sidebar */}
                <Box sx={{ 
                    width: 180, 
                    borderRight: `1px solid ${theme.palette.divider}`,
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column'
                }}>
                    <Box sx={{ p: 1.5, borderBottom: `1px solid ${theme.palette.divider}` }}>
                        <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.secondary', textTransform: 'uppercase' }}>
                            Room Type
                        </Typography>
                    </Box>
                    <List sx={{ p: 0 }}>
                        <ListItemButton 
                            selected={selectedRoom === 'All'}
                            onClick={() => setSelectedRoom('All')}
                            sx={{ py: 0.5 }}
                        >
                            <ListItemText 
                                primary="All" 
                                primaryTypographyProps={{ 
                                    sx: { fontSize: '0.8rem', fontWeight: selectedRoom === 'All' ? 600 : 400 } 
                                }} 
                            />
                        </ListItemButton>
                        {roomTypes.map(rt => (
                            <ListItemButton 
                                key={rt.roomTypeId}
                                selected={selectedRoom === rt.roomTypeName}
                                onClick={() => setSelectedRoom(rt.roomTypeName)}
                                sx={{ py: 0.5 }}
                            >
                                <ListItemText 
                                    primary={rt.roomTypeName} 
                                    primaryTypographyProps={{ 
                                        sx: { fontSize: '0.8rem', fontWeight: selectedRoom === rt.roomTypeName ? 600 : 400 } 
                                    }} 
                                />
                            </ListItemButton>
                        ))}
                    </List>

                    <Box sx={{ p: 1.5, mt: 1, borderTop: `1px solid ${theme.palette.divider}`, borderBottom: `1px solid ${theme.palette.divider}` }}>
                        <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.secondary', textTransform: 'uppercase' }}>
                            Categories
                        </Typography>
                    </Box>
                    <List sx={{ p: 0 }}>
                        <ListItemButton 
                            selected={selectedCategoryId === null}
                            onClick={() => setSelectedCategory(null)}
                        >
                            <ListItemText primary="All" primaryTypographyProps={{ sx: { fontSize: '0.8rem' } }} />
                        </ListItemButton>
                        {categories.filter(c => c.isActive).map(cat => (
                            <ListItemButton 
                                key={cat.categoryId}
                                selected={selectedCategoryId === cat.categoryId}
                                onClick={() => setSelectedCategory(cat.categoryId)}
                            >
                                <ListItemText 
                                    primary={cat.categoryName} 
                                    primaryTypographyProps={{ 
                                        sx: { fontSize: '0.8rem', fontWeight: selectedCategoryId === cat.categoryId ? 600 : 400 } 
                                    }} 
                                />
                            </ListItemButton>
                        ))}
                    </List>
                </Box>

                {/* Inspiration Grid */}
                <Box sx={{ flexGrow: 1, p: 2, overflowY: 'auto', bgcolor: '#fafafa' }}>
                    {isInspirationsLoading && inspirations.length === 0 ? (
                        <InnerSectionLoader />
                    ) : (
                        <Box>
                            {inspirations.length > 0 ? (
                                <>
                                    <Box sx={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                                        gap: 2
                                    }}>
                                        {inspirations.map(insp => (
                                            <InspirationCard 
                                                key={insp.inspirationId} 
                                                inspiration={insp} 
                                                onClick={onApplyInspiration} 
                                            />
                                        ))}
                                    </Box>
                                    {hasMore && (
                                        <Box ref={lastElementRef} sx={{ display: 'flex', justifyContent: 'center', p: 2, mt: 2 }}>
                                            <CircularProgress size={24} />
                                        </Box>
                                    )}
                                </>
                            ) : (
                                <Box sx={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', opacity: 0.5 }}>
                                    <Typography variant="body2">No inspirations found</Typography>
                                </Box>
                            )}
                        </Box>
                    )}
                </Box>
            </Box>
        </Box>
    );
};
