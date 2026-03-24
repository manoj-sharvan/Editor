import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
    Box,
    TextField,
    InputAdornment,
    IconButton,
    Typography,
    Pagination,
    Select,
    MenuItem,
    FormControl,
    useTheme
} from '@mui/material';
import {
    Search as SearchIcon,
    Clear as ClearIcon,
    CameraAlt as CameraAltIcon,
    SwapVert as SortIcon,
    FilterAltOutlined as FilterIcon,
    ColorLensOutlined as ColorIcon,
    StyleOutlined as StyleIcon
} from '@mui/icons-material';

import { CategorySection } from './CategorySection';
import { ModelCard } from './ModelCard';
import { useModelStore } from '../../../../store/modelStore';
import type { ModelItem } from '../../../../services/modelService';
import { InnerSectionLoader } from '../../../../ui/components/InnerSectionLoader';

export const ModelsPanel: React.FC = () => {
    const theme = useTheme();
    const {
        models,
        totalModels,
        isModelsLoading,
        currentPage,
        perPage,
        setSearchQuery,
        setPage,
        setSortBy,
        sortBy,
        loadCategories,
        loadModels
    } = useModelStore();

    // Local state for debounced search
    const [searchValue, setSearchValue] = useState('');
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Initial load
    useEffect(() => {
        loadCategories();
        loadModels();
    }, [loadCategories, loadModels]);

    // Handle Search with debounce to prevent re-renders lag
    const handleSearchChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setSearchValue(value);
        
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
        }

        debounceTimerRef.current = setTimeout(() => {
            setSearchQuery(value);
        }, 500); // 500ms debounce
    }, [setSearchQuery]);

    const clearSearch = useCallback(() => {
        setSearchValue('');
        setSearchQuery('');
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
        }
    }, [setSearchQuery]);

    // Calculate total pages for Pagination component
    const totalPages = Math.ceil(totalModels / perPage);

    const onModelClick = useCallback((model: ModelItem) => {
        // Integrate into editor canvas (Stub for future logic)
        console.log("Model clicked for insertion:", model);
    }, []);

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: theme.palette.background.paper, borderRadius: 2, overflow: 'hidden' }}>
            
            {/* Top Search Bar */}
            <Box sx={{ p: 2, display: 'flex', alignItems: 'center', borderBottom: `1px solid ${theme.palette.divider}` }}>
           
                <TextField
                    fullWidth
                    placeholder="Search by entering keywords"
                    value={searchValue}
                    onChange={handleSearchChange}
                    variant="outlined"
                    size="small"
                    sx={{
                        '& .MuiOutlinedInput-root': {
                            backgroundColor: theme.palette.background.default,
                            border: 'none',
                            '& fieldset': { border: 'none' },
                        }
                    }}
                    InputProps={{
                        endAdornment: (
                            <InputAdornment position="end">
                                {searchValue && (
                                    <IconButton size="small" onClick={clearSearch}>
                                        <ClearIcon fontSize="small" />
                                    </IconButton>
                                )}
                            
                            </InputAdornment>
                        )
                    }}
                />
            </Box>

            {/* Main Content Area: Left Sidebar (Categories) & Right Area (Models) */}
            <Box sx={{ display: 'flex', flexGrow: 1, overflow: 'hidden' }}>
                
                {/* Left Category Sidebar component */}
                <CategorySection />

                {/* Right Panel: Filters and Grid */}
                <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, p: 2, overflowY: 'auto', backgroundColor: '#fafafa' }}>
                    
                    {/* Filters Toolbar */}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                        <IconButton size="small" sx={{ border: `1px solid ${theme.palette.divider}`, borderRadius: 1, width: 36, height: 36 }}>
                            <SortIcon fontSize="small" color="action" />
                        </IconButton>
                        
                        <FormControl size="small" sx={{ minWidth: 120, bgcolor: 'white' }}>
                            <Select
                                value="color"
                                displayEmpty
                                sx={{ height: 36, borderRadius: 1 }}
                                renderValue={() => (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <ColorIcon fontSize="small" sx={{ color: '#4caf50' }} />
                                        <Typography variant="body2">Color</Typography>
                                    </Box>
                                )}
                            >
                                <MenuItem value="color">Color</MenuItem>
                            </Select>
                        </FormControl>

                        <FormControl size="small" sx={{ minWidth: 120, bgcolor: 'white' }}>
                            <Select
                                value="style"
                                displayEmpty
                                sx={{ height: 36, borderRadius: 1 }}
                                renderValue={() => (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <StyleIcon fontSize="small" color="action" />
                                        <Typography variant="body2">Style</Typography>
                                    </Box>
                                )}
                            >
                                <MenuItem value="style">Style</MenuItem>
                            </Select>
                        </FormControl>

                        <Box sx={{ flexGrow: 1 }} />
                        <IconButton size="small" sx={{ border: `1px solid ${theme.palette.divider}`, borderRadius: 1, width: 36, height: 36 }}>
                            <FilterIcon fontSize="small" color="action" />
                        </IconButton>
                    </Box>

                    {/* Loading State or Models Grid */}
                    {isModelsLoading ? (
                        <InnerSectionLoader />
                    ) : (
                        <Box sx={{ flexGrow: 1 }}>
                            {models.length > 0 ? (
                                <Box sx={{ 
                                    display: 'grid', 
                                    gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', 
                                    gap: 2 
                                }}>
                                    {models.map(model => (
                                        <ModelCard key={model.assetMappingId} model={model} onClick={onModelClick} />
                                    ))}
                                </Box>
                            ) : (
                                <Box sx={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                                    <Typography color="text.secondary">No models found</Typography>
                                </Box>
                            )}
                        </Box>
                    )}

                    {/* Pagination */}
                    {totalPages > 1 && (
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', pt: 3, pb: 1, gap: 2 }}>
                            <Pagination 
                                count={totalPages} 
                                page={currentPage} 
                                onChange={(_, page) => setPage(page)} 
                                color="primary" 
                                shape="rounded"
                                variant="outlined"
                                showFirstButton 
                                showLastButton
                                sx={{
                                    '& .MuiPaginationItem-root': {
                                        border: `1px solid ${theme.palette.divider}`,
                                        bgcolor: 'white'
                                    }
                                }}
                            />
                            <Typography variant="body2" color="text.secondary">
                                / {totalModels}
                            </Typography>
                        </Box>
                    )}
                </Box>

            </Box>
        </Box>
    );
};
