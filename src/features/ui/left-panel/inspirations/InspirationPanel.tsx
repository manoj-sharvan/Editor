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
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Button
} from '@mui/material';
import {
    Clear as ClearIcon,
    Search as SearchIcon,
    AutoAwesome as SparkleIcon,
    PersonOutline as PersonIcon,
    LocationCity as RoomIcon,
    Warning as WarningIcon
} from '@mui/icons-material';

import { useInspirationStore } from '../../../../store/inspirationStore';
import { useSceneStore } from '../../../../store/sceneStore';
import { useAuthStore } from '../../../../store/authStore';
import { useNotificationStore } from '../../../../store/notificationStore';
import { useUIStore } from '../../../../store/uiStore';
import { InspirationCard } from './InspirationCard';
import { inspirationService, type InspirationStyle } from '../../../../services/inspirationService';
import { InnerSectionLoader } from '../../../../ui/components/InnerSectionLoader';
import { extractTargetRoomData, ensureFloatPrecision, customStringify } from '../../../../core/utils/sceneFilterUtils';
import { UnitConverter } from '../../../../core/utils/unitConversion';
import { applyAIInspirationToRoom } from '../../../../core/utils/aiInspirationUtils';
import { useUserFeatureStore } from '../../../../store/userFeatureStore.ts';
import { AI_INSPIRATION_INSPIRATION } from '../../../../core/constants/featureConstants.ts';

export const InspirationPanel: React.FC = () => {
    const theme = useTheme();
    const activeLayer = useSceneStore(state => state.activeLayer);
    const project = useSceneStore(state => state.project);
    const areas = Object.values(activeLayer.areas || {});

    const user = useAuthStore(state => state.user);
    const projectDetails = useAuthStore(state => state.projectBasicDetails);
    const setRenderLoader = useUIStore(state => state.setRenderLoader);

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

    const showNotification = useNotificationStore(state => state.showNotification);
    const undo = useSceneStore(state => state.undo);

    const featureStatus = useUserFeatureStore(state => state.featureStatus);
    const isAIEnabled = featureStatus[AI_INSPIRATION_INSPIRATION]?.isEnabled ?? false;

    const [searchValue, setSearchValue] = useState('');
    const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
    const [pendingInspiration, setPendingInspiration] = useState<InspirationStyle | null>(null);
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

    const onApplyInspiration = (inspiration: InspirationStyle) => {
        if (!targetAreaId) {
            showNotification('Please select a target room first!', 'warning');
            return;
        }
        setPendingInspiration(inspiration);
        setConfirmDialogOpen(true);
    };

    const handleConfirmApply = async () => {
        if (!pendingInspiration || !targetAreaId) return;

        const inspiration = pendingInspiration;
        setConfirmDialogOpen(false);

        const selectedArea = activeLayer.areas[targetAreaId];
        if (!selectedArea) return;

        if (!user?.userId || !projectDetails?.projectId) {
            showNotification('Authentication session expired or project not loaded. Please log in again.', 'error');
            return;
        }

        setRenderLoader({ loading: true, type: 'AI', step: 'AI_RENDER' });
        try {
            const layerClone = JSON.parse(JSON.stringify(activeLayer));
            UnitConverter.processLayer(layerClone, 0.1, true);

            setRenderLoader({ loading: true, type: 'AI', step: 'RENDER' });

            const { filteredVertices, filteredLines, filteredHoles, filteredItems } = extractTargetRoomData(layerClone, targetAreaId);
            const selectedAreaClone = layerClone.areas[targetAreaId];
            // final json payload 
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
                            [targetAreaId]: selectedAreaClone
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
            const selectedRoomType = roomTypes.find(rt => rt.roomTypeId === selectedRoomTypeId);
            const roomTypeName = selectedRoomType?.roomTypeName || selectedArea.properties?.label || 'General';


            // final payload 
            const dynamicRequestData = {
                RoomStyleId: inspiration.dynamicStyleId || inspiration.style_Id,
                AdditionalProp: additionalProp,
                RoomType: roomTypeName,
                UserId: user.userId,
                ProjectId: projectDetails.projectId,
            };

            setRenderLoader({ loading: true, type: 'AI', step: 'AI_RENDER' });
            const response: any = await inspirationService.applyDynamicRoomInspiration(dynamicRequestData);

            await applyAIInspirationToRoom(response, filteredItems);

            showNotification(
                `Successfully applied ${inspiration.name}!`,
                'success',
                10000,
                'Undo',
                undo
            );
        } catch (error: any) {
            console.error('Failed to apply dynamic inspiration:', error);
            const errorMsg = error.response?.data?.message || error.response?.data?.Message || error.message || 'Failed to apply inspiration. Please try again later.';
            showNotification(errorMsg, 'error');
        } finally {
            setRenderLoader({ loading: false });
        }
    };

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: theme.palette.background.paper, overflow: 'hidden', position: 'relative' }}>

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
                        label="My Designs"
                        value="my"
                        icon={<PersonIcon fontSize="small" />}
                        iconPosition="start"
                        sx={{ fontSize: '0.8rem', minHeight: 48 }}
                    />
                </Tabs>
            </Box>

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

                <Box sx={{
                    width: 160,
                    borderRight: `1px solid ${theme.palette.divider}`,
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.02)' : 'transparent'
                }}>
                    <Box sx={{ p: 1.5, mt: 1, borderTop: `1px solid ${theme.palette.divider}`, borderBottom: `1px solid ${theme.palette.divider}`, bgcolor: theme.palette.mode === 'dark' ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.02)' }}>
                        <Typography variant="caption" sx={{ fontWeight: 800, color: theme.palette.text.secondary, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            Room Types
                        </Typography>
                    </Box>
                    <List sx={{ p: 0 }}>
                        <ListItemButton
                            selected={selectedRoomTypeId === null}
                            onClick={() => setSelectedRoomType(null)}
                            sx={{
                                '&.Mui-selected': {
                                    bgcolor: theme.palette.mode === 'dark' ? 'rgba(0, 229, 255, 0.12)' : 'rgba(41, 176, 161, 0.08)',
                                }
                            }}
                        >
                            <ListItemText
                                primary="All Rooms"
                                primaryTypographyProps={{
                                    sx: {
                                        fontSize: '0.8rem',
                                        color: selectedRoomTypeId === null ? theme.palette.primary.main : theme.palette.text.primary,
                                        fontWeight: selectedRoomTypeId === null ? 700 : 500
                                    }
                                }}
                            />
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
                                    sx={{
                                        '&.Mui-selected': {
                                            bgcolor: theme.palette.mode === 'dark' ? 'rgba(0, 229, 255, 0.12)' : 'rgba(41, 176, 161, 0.08)',
                                        }
                                    }}
                                >
                                    <ListItemText
                                        primary={room.roomTypeName}
                                        primaryTypographyProps={{
                                            sx: {
                                                fontSize: '0.8rem',
                                                color: selectedRoomTypeId === room.roomTypeId ? theme.palette.primary.main : theme.palette.text.primary,
                                                fontWeight: selectedRoomTypeId === room.roomTypeId ? 700 : 500
                                            }
                                        }}
                                    />
                                </ListItemButton>
                            ))
                        )}
                    </List>
                </Box>

                <Box sx={{ flexGrow: 1, p: 2, overflowY: 'auto', bgcolor: theme.palette.mode === 'dark' ? 'rgba(0,0,0,0.2)' : '#fafafa' }}>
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
                                                onClick={() => onApplyInspiration(insp)}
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

            <Dialog
                open={confirmDialogOpen}
                onClose={() => setConfirmDialogOpen(false)}
                sx={{ zIndex: 99999 }} // High z-index to overlay editor toolbars and popovers
                PaperProps={{
                    sx: { borderRadius: '16px', p: 1, maxWidth: '400px' }
                }}
            >
                <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, fontWeight: 700 }}>
                    <WarningIcon color="warning" />
                    Apply AI Inspiration?
                </DialogTitle>
                <DialogContent>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        You are about to apply the <strong>{pendingInspiration?.name}</strong> style to the selected room.
                        This will override existing materials and assets in that area.
                    </Typography>
                    <Typography variant="caption" sx={{ bgcolor: 'rgba(255, 152, 0, 0.1)', p: 1, borderRadius: '8px', display: 'block', color: 'warning.dark' }}>
                        Note: This process may take a few moments to finish processing.
                    </Typography>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={() => setConfirmDialogOpen(false)} sx={{ color: 'text.secondary', fontWeight: 600 }}>
                        Cancel
                    </Button>
                    {isAIEnabled ? (
                        <Button
                            onClick={handleConfirmApply}
                            variant="contained"
                            color="primary"
                            sx={{
                                borderRadius: '8px',
                                px: 3,
                                fontWeight: 700,
                                boxShadow: '0 4px 12px rgba(41, 176, 161, 0.2)'
                            }}
                        >
                            Apply Now
                        </Button>
                    ) : (
                        <Button
                            variant="contained"
                            color="secondary"
                            onClick={() => {
                                showNotification('Please upgrade your plan to use AI Inspiration', 'info');
                                setConfirmDialogOpen(false);
                            }}
                            sx={{
                                borderRadius: '8px',
                                px: 3,
                                fontWeight: 700,
                                background: 'linear-gradient(135deg, #FFAB00 0%, #FF8F00 100%)',
                                color: '#fff',
                                '&:hover': {
                                    filter: 'brightness(1.1)'
                                }
                            }}
                        >
                            Upgrade Plan
                        </Button>
                    )}
                </DialogActions>
            </Dialog>
        </Box>
    );
};
