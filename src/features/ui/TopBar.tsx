import React, { useRef, useEffect, useCallback } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useSceneStore } from '../../store/sceneStore';
import { popUndo, popRedo, suppressScenePush, unsuppressScenePush } from '../../store/actionStack';
import { Box, Typography, useTheme, Tooltip, IconButton, Button } from '@mui/material';
import { v4 as uuid } from 'uuid';
import {
    Undo2, Redo2, Save, Download, Upload,
    Settings, Sun, Moon,
    CloudSun, CloudMoon
} from 'lucide-react';
import { SettingsModal } from '../../ui/components/SettingsModal';
import { ViewModeSelector } from './components/ViewModeSelector';
import { CanvasToolbar } from './components/CanvasToolbar';
import { modelService } from '../../services/modelService';
import { RenderTopBar } from './RenderTopBar';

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




export const TopBar: React.FC = () => {
    const { 
        viewMode, theme: appThemeMode, toggleTheme, 
        lightingMode, toggleLightingMode, 
        editor2DMode, setEditor2DMode, 
        interactionMode3D 
    } = useUIStore();
    const { project, undo, redo, importProject } = useSceneStore();
    const theme = useTheme();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);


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
        a.download = `${project.name.replace(/\s+/g, '_')}_export.json`;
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
                const json = JSON.parse(event.target?.result as string);
                importProject(json);
            } catch (err) {
                alert('Invalid JSON file.');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    if (viewMode === '3d' && interactionMode3D === 'RENDER') {
        return <RenderTopBar />;
    }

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
                alignItems: "center",
                px: 2,
                gap: 1.5,
                width: "calc(100%)",
                border: `1px solid ${theme.palette.divider}`,
            }}
        >
            {/* Left: Logo & Project Name */}
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Box sx={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    width: 32, height: 32, borderRadius: '8px',
                    background: 'linear-gradient(135deg, #1E8F82 0%, #178072 100%)', color: '#fff'
                }}>
                    <span style={{ fontWeight: 800, fontSize: '18px' }}>Z</span>
                </Box>
                <Typography variant="h6" sx={{ fontSize: "1.1rem", fontWeight: 700, fontFamily: "Nunito", color: theme.palette.text.primary, ml: 1 }}>
                    {project.name}
                </Typography>
            </Box>

            {/* Center-left icon group moved to right — see Right section below */}

            {/* Absolute Centre: 2D / 3D Toggle + Draw / Present sub-toggle */}
            <Box sx={{ position: "absolute", left: "50%", transform: "translateX(-50%)", display: "flex", alignItems: "center", gap: 1.5 }}>
                <ViewModeSelector />                
                {viewMode === '2d' && (
                    <>

                        {import.meta.env.DEV && (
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
                                            // Take up to 1500 items to stress test
                                            for (let i = 0; i < items.length; i++) {
                                                const model = items[i % items.length];
                                                const asset = model.asset3D;
                                                if (!asset) continue;

                                                const id = uuid();
                                                state.items[id] = {
                                                    id,
                                                    type: 'item',
                                                    selected: false,
                                                    // Spread out in a 40-col grid starting off-center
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
                {viewMode === '3d' && (
                    <Tooltip title="Toggle Day / Night">
                        <CommonIconButton size="small" sx={{ width: 34, height: 34 }} onClick={toggleLightingMode}>
                            {lightingMode === 'day' ? <CloudMoon size={18} /> : <CloudSun size={18} />}
                        </CommonIconButton>
                    </Tooltip>
                )}
            </Box>

            {/* Right: action icons + Save button */}
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, ml: "auto" }}>
                <Tooltip title="Undo">
                    <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={handleUndo}>
                        <Undo2 size={18} />
                    </CommonIconButton>
                </Tooltip>
                <Tooltip title="Redo">
                    <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={handleRedo}>
                        <Redo2 size={18} />
                    </CommonIconButton>
                </Tooltip>

                <Box sx={{ width: '1px', height: 24, bgcolor: 'divider', mx: 0.5 }} />

                <Tooltip title={appThemeMode === 'dark' ? 'Switch to Light' : 'Switch to Dark'}>
                    <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={toggleTheme}>
                        {appThemeMode === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
                    </CommonIconButton>
                </Tooltip>
                {viewMode === '2d' && <CanvasToolbar />}
                <Tooltip title="Settings">
                    <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={() => setIsSettingsOpen(true)}>
                        <Settings size={18} />
                    </CommonIconButton>
                </Tooltip>

                <Tooltip title="Export JSON">
                    <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={handleExportJSON}>
                        <Download size={18} />
                    </CommonIconButton>
                </Tooltip>

                <Tooltip title="Import JSON">
                    <CommonIconButton size="small" sx={{ width: 36, height: 36 }} onClick={() => fileInputRef.current?.click()}>
                        <Upload size={18} />
                    </CommonIconButton>
                </Tooltip>
                <input type="file" ref={fileInputRef} style={{ display: 'none' }} accept=".json" onChange={handleImportJSON} />

                <Tooltip title="Save project" arrow placement="bottom">
                    <Box
                        component="button"
                        onClick={() => { }}
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            px: '16px',
                            height: 36,
                            bgcolor: theme.palette.primary.main,
                            color: '#fff',
                            border: 'none',
                            borderRadius: '10px',
                            fontSize: '14px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                            ml: 1,
                            transition: 'background 0.2s, transform 0.15s',
                            '&:hover': {
                                bgcolor: theme.palette.primary.dark,
                                transform: 'scale(1.03)',
                            }
                        }}
                    >
                        <Save size={16} />
                        Save
                    </Box>
                </Tooltip>
            </Box>

            <SettingsModal open={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
        </Box>
    );
};
