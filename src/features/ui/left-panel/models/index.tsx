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
    useTheme,
    Tabs,
    Tab
} from '@mui/material';
import {
    Clear as ClearIcon,
    SwapVert as SortIcon,
    FilterAltOutlined as FilterIcon,
    ColorLensOutlined as ColorIcon,
    StyleOutlined as StyleIcon,
    AutoAwesome as SparkleIcon,
    PersonOutline as PersonIcon
} from '@mui/icons-material';

import { CategorySection } from './CategorySection';
import { ModelCard } from './ModelCard';
import { useModelStore } from '../../../../store/modelStore';
import type { ModelItem } from '../../../../services/modelService';
import { InnerSectionLoader } from '../../../../ui/components/InnerSectionLoader';
import { useUIStore } from '../../../../store/uiStore';

export interface ModelsPanelProps {
    onClose?: () => void;
}

export const ModelsPanel: React.FC<ModelsPanelProps> = ({ onClose }) => {
    const theme = useTheme();
    const {
        models,
        totalModels,
        isModelsLoading,
        currentPage,
        searchQuery,
        selectedSection,
        setSearchQuery,
        setPage,
        setSelectedSection,
        loadCategories,
        loadModels
    } = useModelStore();

    const { setPreviewItemAndTool } = useUIStore();

    // Local state for debounced search
    const [searchValue, setSearchValue] = useState(searchQuery || '');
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

    const observer = useRef<IntersectionObserver | null>(null);
    const hasMore = models.length < totalModels;

    const lastElementRef = useCallback((node: HTMLDivElement | null) => {
        if (isModelsLoading) return;
        if (observer.current) observer.current.disconnect();

        observer.current = new IntersectionObserver(entries => {
            if (entries[0].isIntersecting && hasMore) {
                setPage(currentPage + 1);
            }
        });

        if (node) observer.current.observe(node);
    }, [isModelsLoading, hasMore, currentPage, setPage]);

    const onModelClick = useCallback((model: ModelItem) => {
        const { asset3D } = model;
        if (!asset3D) return;

        setPreviewItemAndTool({
            x: 0,
            y: 0,
            rotation: 0,
            width: (asset3D.width || 100) * 10,
            depth: (asset3D.thickness || 100) * 10,
            height: (asset3D.height || 100) * 10,
            altitude: (asset3D.altitude || 0) * 10,
            mounting_type: asset3D.mounting_Type,
            assetId: String(asset3D.asset3D_Id),
            name: asset3D.label || asset3D.asset3D_Name || model.vendorProductName || model.vendorName || 'Unnamed Model',
            valid: true,
            asset_urls: {
                SVG_URL: asset3D.svg_Url || null,
                //GLB_File_URL: asset3D.glb_Url || asset3D.lowPoly_Glb || null
                GLB_File_URL: asset3D.lowPoly_Glb || null
            },
            slug: asset3D.slug
        });

        if (onClose) {
            onClose();
        }
    }, [setPreviewItemAndTool, onClose]);

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: theme.palette.background.paper, borderRadius: 2, overflow: 'hidden' }}>

            <Box sx={{ borderBottom: 1, borderColor: 'divider', px: 2, bgcolor: theme.palette.mode === 'dark' ? 'rgba(0,0,0,0.1)' : 'transparent' }}>
                <Tabs
                    value={selectedSection}
                    onChange={(_, val) => setSelectedSection(val)}
                    variant="fullWidth"
                    sx={{
                        minHeight: 48,
                        '& .MuiTab-root': {
                            color: theme.palette.text.secondary,
                            '&.Mui-selected': {
                                color: theme.palette.primary.main
                            }
                        }
                    }}
                >
                    <Tab
                        label="Global"
                        value="global"
                        icon={<SparkleIcon fontSize="small" />}
                        iconPosition="start"
                        sx={{ fontSize: '0.8rem', minHeight: 48 }}
                    />
                    <Tab
                        label="My Models"
                        value="my"
                        icon={<PersonIcon fontSize="small" />}
                        iconPosition="start"
                        sx={{ fontSize: '0.8rem', minHeight: 48 }}
                    />
                </Tabs>
            </Box>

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
                    slotProps={{
                        input: {
                            endAdornment: (
                                <InputAdornment position="end">
                                    {searchValue && (
                                        <IconButton size="small" onClick={clearSearch}>
                                            <ClearIcon fontSize="small" />
                                        </IconButton>
                                    )}
                                </InputAdornment>
                            )
                        }
                    }}
                />
            </Box>

            {/* Main Content Area: Left Sidebar (Categories) & Right Area (Models) */}
            <Box sx={{ display: 'flex', flexGrow: 1, overflow: 'hidden' }}>

                {/* Left Category Sidebar component */}
                <CategorySection />

                {/* Right Panel: Filters and Grid */}
                <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, p: 2, overflowY: 'auto', backgroundColor: theme.palette.mode === 'dark' ? 'rgba(0,0,0,0.2)' : '#fafafa' }}>

                    {/* Filters Toolbar */}
                    {false && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                        <IconButton size="small" sx={{ border: `1px solid ${theme.palette.divider}`, borderRadius: 1, width: 36, height: 36, color: theme.palette.text.secondary }}>
                            <SortIcon fontSize="small" />
                        </IconButton>

                        <FormControl size="small" sx={{ minWidth: 120, bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'white' }}>
                            <Select
                                value="color"
                                displayEmpty
                                sx={{ height: 36, borderRadius: 1 }}
                                renderValue={() => (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <ColorIcon fontSize="small" sx={{ color: '#4caf50' }} />
                                        <Typography variant="body2" color="text.primary">Color</Typography>
                                    </Box>
                                )}
                            >
                                <MenuItem value="color">Color</MenuItem>
                            </Select>
                        </FormControl>

                        <FormControl size="small" sx={{ minWidth: 120, bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'white' }}>
                            <Select
                                value="style"
                                displayEmpty
                                sx={{ height: 36, borderRadius: 1 }}
                                renderValue={() => (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <StyleIcon fontSize="small" sx={{ color: theme.palette.text.secondary }} />
                                        <Typography variant="body2" color="text.primary">Style</Typography>
                                    </Box>
                                )}
                            >
                                <MenuItem value="style">Style</MenuItem>
                            </Select>
                        </FormControl>

                        <Box sx={{ flexGrow: 1 }} />
                        <IconButton size="small" sx={{ border: `1px solid ${theme.palette.divider}`, borderRadius: 1, width: 36, height: 36, color: theme.palette.text.secondary }}>
                            <FilterIcon fontSize="small" />
                        </IconButton>
                    </Box>}

                    {/* Loading State or Models Grid */}
                    {isModelsLoading && models.length === 0 ? (
                        <InnerSectionLoader />
                    ) : (
                        <Box sx={{ flexGrow: 1 }}>
                            {models.length > 0 ? (
                                <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                                    <Box sx={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
                                        gap: 2
                                    }}>
                                        {models.map(model => (
                                            <ModelCard key={model.assetMappingId} model={model} onClick={onModelClick} />
                                        ))}
                                    </Box>

                                    {/* Invisible Sentinel / Loading Spinner for Infinite Scroll */}
                                    {hasMore && (
                                        <Box ref={lastElementRef} sx={{ display: 'flex', justifyContent: 'center', p: 2, mt: 2 }}>
                                            <CircularProgress size={24} />
                                        </Box>
                                    )}
                                </Box>
                            ) : (
                                <Box sx={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                                    <Typography color="text.secondary">No models found</Typography>
                                </Box>
                            )}
                        </Box>
                    )}
                </Box>

            </Box>
        </Box>
    );
};
