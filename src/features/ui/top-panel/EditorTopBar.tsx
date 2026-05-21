import React, { useRef, useEffect, useCallback } from 'react';
import { useUIStore } from '../../../store/uiStore';
import { useSceneStore } from '../../../store/sceneStore';
import { popUndo, popRedo, suppressScenePush, unsuppressScenePush } from '../../../store/actionStack';
import { Box, Typography, useTheme, Tooltip, IconButton, Button, useMediaQuery, Popover } from '@mui/material';
import { v4 as uuid } from 'uuid';
import {
    Undo2, Redo2, Download, Upload,
    Settings, MoreVertical
} from 'lucide-react';
import { SettingsModal } from '../../../ui/components/SettingsModal';
import { ViewModeSelector } from '../components/ViewModeSelector';
import { CanvasToolbar } from '../components/CanvasToolbar';
import UserProfile from '../components/UserProfile';
import { Notification } from '../components/Notification';
import { SaveProject } from '../components/SaveProject';
import { ThemeToggle } from '../components/ThemeToggle';
import { UserFeatureList } from '../components/UserFeatureList';
import { modelService } from '../../../services/modelService';
import { useAuthStore } from '../../../store/authStore';
import { useExit } from '../../../hooks/useExit';
import { CommonConfirmation } from '../components/CommonConfirmation';
import { GalleryTrigger } from '../gallery/GalleryTrigger';

// --- Custom Components extracted from ZRealty3DEditor ---

const CommonIconButton = React.forwardRef<HTMLButtonElement, any>(({ sx, children, ...props }, ref) => {
    const theme = useTheme();
    return (
        <IconButton ref={ref} sx={{ cursor: "pointer", backgroundColor: "background.paper", "&:hover": { backgroundColor: theme.palette.action.hover }, ...sx }} {...props}>
            {children}
        </IconButton>
    );
});
CommonIconButton.displayName = 'CommonIconButton';




export const EditorTopBar: React.FC = () => {
    const {
        viewMode,
        editor2DMode, setEditor2DMode,
        interactionMode3D
    } = useUIStore();
    const { project, undo, redo, importProject } = useSceneStore();
     const projectDetails = useAuthStore(state => state.projectBasicDetails);
    const theme = useTheme();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
    
    const isTabletOrSmaller = useMediaQuery(theme.breakpoints.down('md'));
    const [moreAnchorEl, setMoreAnchorEl] = React.useState<null | HTMLElement>(null);
    const handleMoreClick = (event: React.MouseEvent<HTMLElement>) => {
        setMoreAnchorEl(event.currentTarget);
    };
    const handleMoreClose = () => {
        setMoreAnchorEl(null);
    };
    
    const { 
        showExitConfirm, 
        setShowExitConfirm, 
        isSaving, 
        handleExitClick, 
        handleSaveAndExit, 
        performExit 
    } = useExit();


    // Reset to draw mode whenever user switches to 3D and is NOT in RENDER mode
    useEffect(() => {
        if (viewMode === '3d' && (interactionMode3D === 'EDIT' || interactionMode3D === 'WALK') && editor2DMode !== 'draw') {
            setEditor2DMode('draw');
        }
    }, [viewMode, editor2DMode, setEditor2DMode, interactionMode3D]);

    const handleUndo = useCallback(() => {
        const action = popUndo();
        if (action === 'scene') {
            suppressScenePush();
            undo();
            // Unsuppress synchronously first, then again after microtask as safety net
            unsuppressScenePush();
            queueMicrotask(unsuppressScenePush);
        } else if (action === 'overlay') {
            window.dispatchEvent(new Event('overlay-undo'));
        }
    }, [undo]);

    const handleRedo = useCallback(() => {
        const action = popRedo();
        if (action === 'scene') {
            suppressScenePush();
            redo();
            unsuppressScenePush();
            queueMicrotask(unsuppressScenePush);
        } else if (action === 'overlay') {
            window.dispatchEvent(new Event('overlay-redo'));
        }
    }, [redo]);

    const handleExportJSON = () => {
        const jsonString = JSON.stringify(project, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(project.name ?? 'project').replace(/\s+/g, '_')}_export.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const raw = JSON.parse(event.target?.result as string);

                // Accept multiple shapes:
                //  1. A bare Project object: { id, layers, selectedLayer, ... }
                //  2. The API save-wrapper: { buildingLayoutJson: <string|object>, ... }
                //     where buildingLayoutJson may itself be a stringified JSON.
                let projectJson: unknown = raw;
                if (raw && typeof raw === 'object' && 'buildingLayoutJson' in raw) {
                    const blj = (raw as { buildingLayoutJson: unknown }).buildingLayoutJson;
                    projectJson = typeof blj === 'string' ? JSON.parse(blj) : blj;
                }

                if (
                    !projectJson ||
                    typeof projectJson !== 'object' ||
                    !('layers' in projectJson)
                ) {
                    alert('Invalid JSON file: missing project layers.');
                    return;
                }

                importProject(projectJson as Parameters<typeof importProject>[0]);
            } catch (err) {
                alert('Invalid JSON file.');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    const isWalkMode = false;

    return (
        <Box
            component="header"
            sx={{
                height: "52px",
                zIndex: 100,
                position: "fixed",
                top: theme.spacing(0),
                left: theme.spacing(0),
                right: theme.spacing(0),
                borderBottomLeftRadius: theme.spacing(2),
                borderBottomRightRadius: theme.spacing(2),
                backgroundColor: theme.palette.background.paper,
                boxShadow: "0 2px 8px rgba(0, 0, 0, 0.08)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                px: 2,
                gap: 1.5,
                width: "calc(100%)",
                border: `1px solid ${theme.palette.divider}`,
            }}
        >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flex: 1, minWidth: 0, justifyContent: "flex-start" }}>
                <Box 
                    onClick={handleExitClick}
                    sx={{ 
                        cursor: 'pointer', 
                        display: 'flex', 
                        alignItems: 'center',
                        transition: 'transform 0.2s',
                        '&:hover': { transform: 'scale(1.02)' },
                        '&:active': { transform: 'scale(0.98)' }
                    }}
                >
                    <img
                        src="/Zrealty_logo.svg"
                        alt="Logo"
                        style={{ height: 32, width: 'auto' }}
                    />
                </Box>
                <Typography variant="h6" sx={{ fontSize: "1.05rem", fontWeight: 800, fontFamily: "Nunito", color: theme.palette.text.primary, letterSpacing: '-0.2px' }}>
                    { projectDetails?.projectName || "untitled" }
                </Typography>


                <Box sx={{ width: '1px', height: 24, bgcolor: 'divider', mx: 0.5 }} />

                  {!isWalkMode && (<Tooltip title="Undo">
                        <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={handleUndo}>
                            <Undo2 size={18} />
                        </CommonIconButton>
                    </Tooltip>)}
                    {!isWalkMode && (<Tooltip title="Redo">
                        <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={handleRedo}>
                            <Redo2 size={18} />
                        </CommonIconButton>
                    </Tooltip>)}

                  
                
            </Box>

            {/* Center-left icon group moved to right — see Right section below */}

            {/* Center: 2D / 3D Toggle + Draw / Present sub-toggle */}
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 1.5, flex: "0 0 auto" }}>
                {!isWalkMode && (
                    <>
                        <ViewModeSelector />
                    {viewMode === '2d' && (
                        <>
                            {((import.meta as any).env?.DEV) && (
                                    <Button
                                        variant="outlined"
                                        size="small"
                                        color="secondary"
                                        onClick={async () => {
                                            try {
                                                const res = await modelService.fetchModels()
                                                const items = Array.isArray(res) ? res : [];
                                                if (!items.length) return alert('No items found');

                                                useSceneStore.getState().mutate(state => {
                                                    let col = 0, row = 0;
                                                    for (let i = 0; i < items.length; i++) {
                                                        const model = items[i % items.length];
                                                        const asset = model.asset3D;
                                                        if (!asset) continue;

                                                        const id = uuid();
                                                        state.items[id] = {
                                                            id,
                                                            type: 'item',
                                                            selected: false,
                                                            x: col * 1200 - 15000,
                                                            y: row * 1200 - 15000,
                                                            rotation: 0,
                                                            visible: true,
                                                            flipX: false,
                                                            flipZ: false,
                                                            prototype: '',
                                                            assetId: asset.asset3D_Id?.toString() || 'test',
                                                            name: asset.label || model.vendorProductName || 'Stress Test Item',
                                                            properties: {
                                                                width: { length: asset.width || 1000 },
                                                                depth: { length: asset.thickness || 1000 },
                                                                height: { length: asset.height || 1000 },
                                                                altitude: { length: asset.altitude || 0 }
                                                            },
                                                            asset_urls: {
                                                                SVG_URL: asset.svg_Url,
                                                                GLB_File_URL: asset.glb_Url,
                                                                thumbnail_url: asset.thumbnail_Url
                                                            }
                                                        };
                                                        col++;
                                                        if (col > 40) { col = 0; row++; }
                                                    }
                                                });
                                            } catch (e) {
                                                alert('Failed to load stress test. Check CORS/Network.');
                                                console.error(e);
                                            }
                                        }}
                                    >
                                        Stress Test API
                                    </Button>
                            )}
                        </>
                    )}
                    </>
                )}
            </Box>

            {/* Right: action icons + Save / Exit button */}
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, flex: 1, minWidth: 0, justifyContent: "flex-end" }}>

                <>
                  

                   
                    {isTabletOrSmaller ? (
                        <>
                            {(!isWalkMode || viewMode === '2d') && (
                                <Tooltip title="More tools">
                                    <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={handleMoreClick}>
                                        <MoreVertical size={18} />
                                    </CommonIconButton>
                                </Tooltip>
                            )}
                            <Popover
                                open={Boolean(moreAnchorEl)}
                                anchorEl={moreAnchorEl}
                                onClose={handleMoreClose}
                                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                                transformOrigin={{ vertical: 'top', horizontal: 'center' }}
                                PaperProps={{ sx: { p: 1, display: 'flex', gap: 1, flexDirection: 'column', overflow: 'visible', mt: 1 } }}
                            >
                                {viewMode === '2d' && <CanvasToolbar />}
                                {!isWalkMode && (
                                    <Tooltip title="Settings" placement="left">
                                        <CommonIconButton size="small" sx={{ width: 36, height: 36, margin: '0 auto' }} onClick={() => { setIsSettingsOpen(true); handleMoreClose(); }}>
                                            <Settings size={18} />
                                        </CommonIconButton>
                                    </Tooltip>
                                )}
                            </Popover>
                        </>
                    ) : (
                        <>
                            {viewMode === '2d' && <CanvasToolbar />}
                            {!isWalkMode && (<Tooltip title="Settings">
                                <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={() => setIsSettingsOpen(true)}>
                                    <Settings size={18} />
                                </CommonIconButton>
                            </Tooltip>)}
                        </>
                    )}

          <Box sx={{ width: '1px', height: 24, bgcolor: 'divider', mx: 0.5 }} />
                     <ThemeToggle />

                    {!isWalkMode && ((import.meta as any).env?.DEV) &&  (<Tooltip title="Export JSON">
                        <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={handleExportJSON}>
                            <Download size={18} />
                        </CommonIconButton>
                    </Tooltip>)}

                    {!isWalkMode && ((import.meta as any).env?.DEV) &&  (<Tooltip title="Import JSON">
                        <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={() => fileInputRef.current?.click()}>
                            <Upload size={18} />
                        </CommonIconButton>
                    </Tooltip>)}
                    <input type="file" ref={fileInputRef} style={{ display: 'none' }} accept=".json" onChange={handleImportJSON} />

                </>

                <GalleryTrigger defaultCategory="all" />

                <UserFeatureList />
                <SaveProject />

                <Notification />
                <UserProfile />

            </Box>

            <SettingsModal open={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />

            <CommonConfirmation 
                open={showExitConfirm}
                title="Unsaved Changes"
                message="You have unsaved changes in your project. Would you like to save them before exiting?"
                confirmLabel="Save & Exit"
                secondaryConfirmLabel="Exit anyway"
                cancelLabel="Cancel"
                isLoading={isSaving}
                severity="warning"
                onConfirm={handleSaveAndExit}
                onSecondaryConfirm={performExit}
                onCancel={() => setShowExitConfirm(false)}
            />
        </Box>
    );
};
