import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
    Box,
    TextField,
    InputAdornment,
    IconButton,
    Typography,
    CircularProgress,
    Tabs,
    Tab,
    List,
    ListItemButton,
    ListItemText,
    useTheme,
    Skeleton,
    Select,
    MenuItem,
    FormControl,
    InputLabel,
    Backdrop
} from '@mui/material';
import {
    Clear as ClearIcon,
    Search as SearchIcon,
    AutoAwesome as SparkleIcon,
    PersonOutline as PersonIcon,
    LocationCity as RoomIcon
} from '@mui/icons-material';

import { useInspirationStore } from '../../../../store/inspirationStore';
import { useSceneStore } from '../../../../store/sceneStore';
import { useAuthStore } from '../../../../store/authStore';
import { InspirationCard } from './InspirationCard';
import { inspirationService, type InspirationStyle } from '../../../../services/inspirationService';
import { InnerSectionLoader } from '../../../../ui/components/InnerSectionLoader';
import { extractTargetRoomData, ensureFloatPrecision, customStringify } from '../../../../core/utils/sceneFilterUtils';
import { UnitConverter } from '../../../../core/utils/unitConversion';

export const InspirationPanel: React.FC = () => {
    const theme = useTheme();
    const activeLayer = useSceneStore(state => state.activeLayer);
    const project = useSceneStore(state => state.project);
    const areas = Object.values(activeLayer.areas || {});

    const user = useAuthStore(state => state.user);
    const projectDetails = useAuthStore(state => state.projectBasicDetails);

    const {
        inspirations,
        totalInspirations,
        roomTypes,
        isRoomTypesLoading,
        isInspirationsLoading,
        currentPage,
        selectedSection,
        selectedRoomTypeId,
        targetAreaId,
        setSelectedSection,
        setSelectedRoomType,
        setTargetAreaId,
        setSearchQuery,
        setPage,
        loadRoomTypes,
        loadInspirations
    } = useInspirationStore();

    const [searchValue, setSearchValue] = useState('');
    const [isApplying, setIsApplying] = useState(false);
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Initial load
    useEffect(() => {
        loadRoomTypes();
        loadInspirations();
    }, [loadRoomTypes, loadInspirations]);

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

    const onApplyInspiration = async (inspiration: InspirationStyle) => {
        if (!targetAreaId) {
            alert('Please select a target room first!');
            return;
        }

        const selectedArea = activeLayer.areas[targetAreaId];
        if (!selectedArea) return;

        if (!user?.userId || !projectDetails?.projectId) {
            alert('User or Project ID missing. Please ensure you are logged in and a project is active.');
            return;
        }

        setIsApplying(true);
        try {
            // 1. Clone the active layer to avoid mutating the main project state
            const layerClone = JSON.parse(JSON.stringify(activeLayer));
            const scale = 0.1;

            // 2. Convert cloned layer to CM
            UnitConverter.processLayer(layerClone, scale, false);

            // 3. Extract room data from the converted layer
            const { filteredVertices, filteredLines, filteredHoles, filteredItems } = extractTargetRoomData(layerClone, targetAreaId);
            const selectedArea = layerClone.areas[targetAreaId];

            // 4. Construct final areaData structure with meta and guides
            const finalData = {
                unit: 'cm',
                name: project.name || 'RoomExport',
                layers: {
                    [project.selectedLayer]: {
                        ...layerClone,
                        vertices: ensureFloatPrecision(filteredVertices),
                        lines: filteredLines,
                        holes: filteredHoles,
                        items: filteredItems,
                        areas: {
                            [targetAreaId]: selectedArea
                        }
                    }
                },
                grids: (project as any).grids || {},
                selectedLayer: project.selectedLayer,
                groups: (project as any).groups || {},
                width: (project as any).width || 4000,
                height: (project as any).height || 4000,
                meta: {
                    export_timestamp: new Date().toISOString(),
                    format_version: "2.1",
                    generated_by: "AI_Processing_Pipeline_v2.1",
                    session_id: Date.now()
                },
                guides: (project as any).guides || {
                    horizontal: {},
                    vertical: {},
                    circular: {}
                }
            };

            const additionalProp = customStringify(finalData);

            // 5. Find room type name
            const selectedRoomType = roomTypes.find(rt => rt.roomTypeId === selectedRoomTypeId);
            const roomTypeName = selectedRoomType?.roomTypeName || selectedArea.properties?.label || 'General';

            const dynamicRequestData = {
                RoomStyleId: inspiration.dynamicStyleId || inspiration.style_Id,
                AdditionalProp: additionalProp,
                RoomType: roomTypeName,
                UserId: user.userId,
                ProjectId: projectDetails.projectId,
            };

            console.log('Sending dynamic inspiration request (converted to CM):', dynamicRequestData);
            const response = await inspirationService.applyDynamicRoomInspiration(dynamicRequestData);
            console.log('API Response:', response);

            alert('Inspiration request successfully sent! Processing your design...');
        } catch (error) {
            console.error('Failed to apply dynamic inspiration:', error);
            alert('Failed to apply inspiration. Please try again later.');
        } finally {
            setIsApplying(false);
        }
    };

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: theme.palette.background.paper, overflow: 'hidden', position: 'relative' }}>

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

            {/* Target Area Selector & Search Bar */}
            <Box sx={{ p: 2, borderBottom: `1px solid ${theme.palette.divider}`, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <FormControl fullWidth size="small">
                    <InputLabel id="target-room-label" sx={{ fontSize: '0.8rem' }}>Apply to Room</InputLabel>
                    <Select
                        labelId="target-room-label"
                        value={targetAreaId || ''}
                        label="Apply to Room"
                        onChange={(e) => setTargetAreaId(e.target.value)}
                        sx={{ fontSize: '0.85rem' }}
                        startAdornment={<RoomIcon fontSize="small" color="primary" sx={{ mr: 1 }} />}
                    >
                        <MenuItem value=""><em>None Selected</em></MenuItem>
                        {areas.map(area => (
                            <MenuItem key={area.id} value={area.id}>
                                {area.properties?.label || `Room ${area.id.substring(0, 4)}`}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>

                <TextField
                    fullWidth
                    size="small"
                    placeholder="Search styles..."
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

                {/* Simplified Sidebar: Room Types */}
                <Box sx={{
                    width: 160,
                    borderRight: `1px solid ${theme.palette.divider}`,
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column'
                }}>
                    <Box sx={{ p: 1.5, mt: 1, borderTop: `1px solid ${theme.palette.divider}`, borderBottom: `1px solid ${theme.palette.divider}` }}>
                        <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.secondary', textTransform: 'uppercase' }}>
                            Room Types
                        </Typography>
                    </Box>
                    <List sx={{ p: 0 }}>
                        <ListItemButton
                            selected={selectedRoomTypeId === null}
                            onClick={() => setSelectedRoomType(null)}
                        >
                            <ListItemText primary="All Rooms" primaryTypographyProps={{ sx: { fontSize: '0.8rem' } }} />
                        </ListItemButton>

                        {isRoomTypesLoading ? (
                            Array.from({ length: 6 }).map((_, i) => (
                                <Box key={i} sx={{ px: 2, py: 1 }}>
                                    <Skeleton variant="text" width="80%" sx={{ fontSize: '0.8rem' }} />
                                </Box>
                            ))
                        ) : (
                            roomTypes.filter(r => r.isActive).map(room => (
                                <ListItemButton
                                    key={room.roomTypeId}
                                    selected={selectedRoomTypeId === room.roomTypeId}
                                    onClick={() => setSelectedRoomType(room.roomTypeId)}
                                >
                                    <ListItemText
                                        primary={room.roomTypeName}
                                        primaryTypographyProps={{
                                            sx: { fontSize: '0.8rem', fontWeight: selectedRoomTypeId === room.roomTypeId ? 600 : 400 }
                                        }}
                                    />
                                </ListItemButton>
                            ))
                        )}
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
                                        gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
                                        gap: 2
                                    }}>
                                        {inspirations.map(insp => (
                                            <InspirationCard
                                                key={insp.style_Id}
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

            {/* Application Overlay */}
            <Backdrop
                sx={{ color: '#fff', zIndex: (theme) => theme.zIndex.drawer + 1, position: 'absolute' }}
                open={isApplying}
            >
                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                    <CircularProgress color="inherit" />
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        Applying Inspiration...
                    </Typography>
                </Box>
            </Backdrop>
        </Box>
    );
};
