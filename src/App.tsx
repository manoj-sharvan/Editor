import React, { Suspense, lazy, useEffect } from 'react';
import { useUIStore } from './store/uiStore';
import { useSceneStore } from './store/sceneStore';
import { Editor2D } from './renderer/2d/canvas/Editor2D';
import { ThemeProvider, CssBaseline, useTheme } from '@mui/material';
import plannerTheme from './theme/plannerTheme';
import plannerDarkTheme from './theme/plannerDarkTheme';

const Scene3D = lazy(() => import('./renderer/3d/scene/Scene3D').then(m => ({ default: m.Scene3D })));

import { SceneErrorBoundary } from './components/SceneErrorBoundary';
import { LeftPanel } from './features/ui/left-panel/LeftPanel';
import { TopPanel } from './features/ui/top-panel/TopPanel';
import { RightPanel } from './features/ui/right-panel/RightPanel';
import { BottomPanel } from './features/ui/canvascontrols/BottomPanel';
import { RenderAspectOverlay } from './features/ui/canvascontrols/RenderAspectOverlay';
import { StatusBar } from './features/ui/StatusBar';
import { RenderActions } from './features/ui/components/RenderActions';
import { useAutoAreaDetection } from './hooks/useAutoAreaDetection';
import { FloatingToolbar } from './features/ui/EntityToolbar';
import { popUndo, popRedo, suppressScenePush, unsuppressScenePush } from './store/actionStack';
import { EditorDialogPlaceholder } from './features/ui/EditorDialogPlaceholder';
import { ReplaceModelPanel } from './features/editors/replace-modal/ReplaceModelEditor';
import { CommonToaster } from './features/ui/components/CommonToaster';
import RenderLoader from './features/ui/components/RenderLoader';
import { NetworkStatus } from './features/ui/components/NetworkStatus';

// Camera Studio
import { VideoStudioManager } from './features/video-render/VideoStudioManager';
import { VideoViewportLayer } from './features/video-render/components/VideoViewportLayer';
import { DirectionIndicatorOverlay } from './features/ui/components/DirectionIndicatorOverlay';
import { SaveAsInspirationFeature } from './features/saveasinspiration';

import './styles/global.css';
import './styles/editor.css';

import { Maximize2, Minimize2, ChevronLeft, ChevronRight } from 'lucide-react';

const DockedPreview: React.FC<{ active: boolean; label: string; onExpand: () => void; hidden?: boolean; studioPreview?: boolean; children: React.ReactNode }> = ({ active, label, onExpand, hidden, studioPreview, children }) => {
    const previewExpanded = useUIStore(s => s.previewExpanded);
    const togglePreviewExpanded = useUIStore(s => s.togglePreviewExpanded);
    const previewHeight = useUIStore(s => s.previewHeight);
    const setPreviewHeight = useUIStore(s => s.setPreviewHeight);
    const previewWidth = useUIStore(s => s.previewWidth);
    const setPreviewWidth = useUIStore(s => s.setPreviewWidth);
    const appTheme = useUIStore(s => s.theme);
    const theme = useTheme();
    const studioRightPanelOpen = useUIStore(s => s.cameraStudio.rightPanelOpen);
    const studioPreviewOpen = useUIStore(s => s.cameraStudio.previewOpen);

    const isResizing = React.useRef(false);
    const resizeStart = React.useRef({ x: 0, y: 0, w: 0, h: 0 });

    const HEADER_HEIGHT = 56;
    const PANEL_WIDTH = previewExpanded ? previewWidth : 290;
    const dynamicHeight = previewExpanded ? previewHeight : 44;

    const STUDIO_PANEL_W = 340;
    const STUDIO_PREVIEW_H = Math.round(STUDIO_PANEL_W * 9 / 16); // 191px for 16:9
    const STUDIO_SECTION_HEADER_H = 36; // "Live Preview" collapsible header height

    const activeStyle: React.CSSProperties = {
        position: 'absolute', inset: 0,
        pointerEvents: 'auto',
        zIndex: 1,
        display: 'flex',
        flexDirection: 'column'
    };

    const inactiveStyle: React.CSSProperties = {
        position: 'fixed',
        top: HEADER_HEIGHT,
        // Always visible at right:0 when expanded — independent of rightPanelOpen
        right: previewExpanded ? 0 : -PANEL_WIDTH - 10,
        width: PANEL_WIDTH,
        height: dynamicHeight,
        zIndex: 1000,
        pointerEvents: 'auto',
        backgroundColor: appTheme === 'dark' ? '#0E1621' : '#FFFFFF',
        borderBottom: appTheme === 'dark' ? '1px solid rgba(0,229,255,0.1)' : '1px solid #E5E7EB',
        borderLeft: appTheme === 'dark' ? '1px solid rgba(0,229,255,0.1)' : '1px solid #E5E7EB',
        display: 'flex',
        flexDirection: 'column',
        transition: isResizing.current ? 'none' : 'right 0.3s cubic-bezier(0.4, 0, 0.2, 1), height 0.3s cubic-bezier(0.4, 0, 0.2, 1), width 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    };

    // Studio preview: show the 3D canvas positioned over the right inspector panel
    if (studioPreview) {
        // When preview section is collapsed, hide the 3D canvas
        if (!studioPreviewOpen) {
            return (
                <div style={{ position: 'fixed', top: -9999, left: -9999, width: STUDIO_PANEL_W, height: STUDIO_PREVIEW_H, visibility: 'hidden', pointerEvents: 'none' }}>
                    {children}
                </div>
            );
        }
        const studioStyle: React.CSSProperties = {
            position: 'fixed',
            top: HEADER_HEIGHT + STUDIO_SECTION_HEADER_H,
            right: 0,
            width: STUDIO_PANEL_W,
            height: STUDIO_PREVIEW_H,
            zIndex: 1150,
            pointerEvents: 'none',
            overflow: 'hidden',
            borderBottom: appTheme === 'dark' ? '1px solid rgba(0,229,255,0.15)' : '1px solid rgba(0,0,0,0.08)',
            // Slide with the right panel
            transform: studioRightPanelOpen ? 'translateX(0)' : `translateX(${STUDIO_PANEL_W}px)`,
            transition: 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        };
        return (
            <div style={studioStyle}>
                {children}
            </div>
        );
    }

    // When hidden, keep at full size (so canvas doesn't need to resize on restore) but invisible
    if (hidden) {
        return (
            <div className="canvas-layer" style={{ ...activeStyle, visibility: 'hidden', pointerEvents: 'none' }}>
                {children}
            </div>
        );
    }

    return (
        <div
            className={active ? "canvas-layer" : undefined}
            style={active ? activeStyle : inactiveStyle}
        >
            {/* Header / Tabs emulator - ONLY SHOW WHEN INACTIVE */}
            {!active && (
                <div
                    style={{
                        height: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0 12px 0 16px',
                        backgroundColor: appTheme === 'dark' ? '#182533' : '#F9FAFB',
                        borderBottom: appTheme === 'dark' ? '1px solid rgba(0,229,255,0.1)' : '1px solid #E5E7EB',
                        flexShrink: 0
                    }}
                >
                    <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                        <div style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: appTheme === 'dark' ? '#00e5ff' : theme.palette.primary.main,
                            borderBottom: `2px solid ${appTheme === 'dark' ? '#00e5ff' : theme.palette.primary.main}`,
                            lineHeight: '44px',
                            whiteSpace: 'nowrap'
                        }}>
                            {label}
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: 4 }}>
                        <button
                            onClick={onExpand}
                            style={{
                                background: 'none', border: 'none', cursor: 'pointer', padding: 4,
                                color: appTheme === 'dark' ? '#8da0b2' : '#6B7280',
                                display: 'flex', alignItems: 'center'
                            }}
                            title="Open Fullscreen"
                        >
                            <Maximize2 size={16} />
                        </button>
                        <button
                            onClick={togglePreviewExpanded}
                            style={{
                                background: 'none', border: 'none', cursor: 'pointer', padding: 4,
                                color: appTheme === 'dark' ? '#8da0b2' : '#6B7280',
                                display: 'flex', alignItems: 'center',
                                transform: previewExpanded ? 'rotate(180deg)' : 'none',
                                transition: 'transform 0.3s'
                            }}
                            title={previewExpanded ? "Collapse" : "Expand"}
                        >
                            <Minimize2 size={16} />
                        </button>
                    </div>
                </div>
            )}

            {/* Canvas Container — always visible when active OR when preview panel is expanded */}
            <div style={{
                flex: 1,
                position: 'relative',
                pointerEvents: 'auto',
                overflow: 'hidden',
                // Keep opacity:1 always so the GL canvas renders correctly
                opacity: 1,
            }}>
                {children}

                {/* ── Docked Preview Toggle Button ──────────────────────────────── */}
                {!active && (
                    <button
                        onClick={togglePreviewExpanded}
                        aria-label={previewExpanded ? 'Close Preview' : 'Open Preview'}
                        style={{
                            position: 'fixed',
                            top: HEADER_HEIGHT + (dynamicHeight / 2),
                            right: previewExpanded ? PANEL_WIDTH : 0,
                            transform: 'translateY(-50%)',
                            zIndex: 1200,
                            width: 20,
                            height: 38,
                            borderRadius: '20px 0 0 20px',
                            border: appTheme === 'dark'
                                ? '1px solid rgba(0, 229, 255, 0.1)'
                                : '1px solid rgba(0, 0, 0, 0.06)',
                            borderRight: 'none',
                            background: appTheme === 'dark'
                                ? 'rgba(14, 22, 33, 0.9)'
                                : 'rgba(255, 255, 255, 0.34)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: appTheme === 'dark' ? '#8da0b2' : '#6B7280',
                            boxShadow: '-2px 0 8px rgba(0,0,0,0.08)',
                            transition: 'right 0.3s cubic-bezier(0.4, 0, 0.2, 1), background 0.2s, color 0.2s',
                            padding: 0,
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.background = appTheme === 'dark' ? '#00e5ff' : theme.palette.primary.main;
                            e.currentTarget.style.color = 'white';
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.background = appTheme === 'dark'
                                ? 'rgba(14, 22, 33, 0.9)'
                                : 'rgba(255, 255, 255, 0.34)';
                            e.currentTarget.style.color = appTheme === 'dark' ? '#8da0b2' : '#6B7280';
                        }}
                    >
                        {previewExpanded ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                    </button>
                )}
            </div>

            {/* Resize Handles - ONLY SHOW WHEN INACTIVE */}
            {!active && previewExpanded && (
                <>
                    {/* Corner Handle (Both) */}
                    <div
                        onPointerDown={(e) => {
                            isResizing.current = true;
                            resizeStart.current = { x: e.clientX, y: e.clientY, w: previewWidth, h: previewHeight };
                            e.currentTarget.setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                            if (!isResizing.current) return;
                            const dy = e.clientY - resizeStart.current.y;
                            const dx = e.clientX - resizeStart.current.x;
                            setPreviewHeight(resizeStart.current.h + dy);
                            setPreviewWidth(resizeStart.current.w - dx);
                        }}
                        onPointerUp={(e) => {
                            if (isResizing.current) {
                                isResizing.current = false;
                                e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                        }}
                        style={{
                            position: 'absolute',
                            bottom: 0, left: 0,
                            width: 16, height: 16,
                            cursor: 'nesw-resize',
                            zIndex: 12,
                            display: 'flex',
                            justifyContent: 'flex-start',
                            alignItems: 'flex-end',
                            background: 'transparent'
                        }}
                    >
                        <svg width="12" height="12" viewBox="0 0 12 12" style={{ pointerEvents: 'none', marginLeft: 2, marginBottom: 2 }}>
                            <path d="M 0 12 L 12 0" stroke={appTheme === 'dark' ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.3)'} strokeWidth="1" />
                            <path d="M 0 8 L 8 0" stroke={appTheme === 'dark' ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.3)'} strokeWidth="1" />
                            <path d="M 0 4 L 4 0" stroke={appTheme === 'dark' ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.3)'} strokeWidth="1" />
                        </svg>
                    </div>

                    {/* Bottom Handle (Height) */}
                    <div
                        onPointerDown={(e) => {
                            isResizing.current = true;
                            resizeStart.current = { x: e.clientX, y: e.clientY, w: previewWidth, h: previewHeight };
                            e.currentTarget.setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                            if (!isResizing.current) return;
                            const dy = e.clientY - resizeStart.current.y;
                            setPreviewHeight(resizeStart.current.h + dy);
                        }}
                        onPointerUp={(e) => {
                            if (isResizing.current) {
                                isResizing.current = false;
                                e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                        }}
                        style={{
                            position: 'absolute',
                            bottom: 0, left: 16, right: 0,
                            height: 6,
                            cursor: 'ns-resize',
                            zIndex: 11
                        }}
                    />

                    {/* Left Handle (Width) */}
                    <div
                        onPointerDown={(e) => {
                            isResizing.current = true;
                            resizeStart.current = { x: e.clientX, y: e.clientY, w: previewWidth, h: previewHeight };
                            e.currentTarget.setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                            if (!isResizing.current) return;
                            const dx = e.clientX - resizeStart.current.x;
                            setPreviewWidth(resizeStart.current.w - dx);
                        }}
                        onPointerUp={(e) => {
                            if (isResizing.current) {
                                isResizing.current = false;
                                e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                        }}
                        style={{
                            position: 'absolute',
                            top: 0, left: 0, bottom: 16,
                            width: 6,
                            cursor: 'ew-resize',
                            zIndex: 11
                        }}
                    />
                </>
            )}
        </div>
    );
};
import { GalleryModal } from './features/ui/gallery/GalleryModal';

const App: React.FC = () => {
    const viewMode = useUIStore(s => s.viewMode);
    const interactionMode3D = useUIStore(s => s.interactionMode3D);
    const setViewMode = useUIStore(s => s.setViewMode);
    const appTheme = useUIStore(s => s.theme);
    const isDark = appTheme === 'dark';
    const muiTheme = isDark ? plannerDarkTheme : plannerTheme;
    const renderLoader = useUIStore((s) => s.renderLoader);
    const editorDialogType = useUIStore(s => s.editorDialog.type);
    const isMaterialEditorOpen = editorDialogType === 'material_editor' || editorDialogType === 'structure_editor';
    const isCameraStudioOpen = useUIStore(s => s.isCameraStudioOpen);

    // Network Status State
    const [isOffline, setIsOffline] = React.useState(!navigator.onLine);
    const [showBackOnline, setShowBackOnline] = React.useState(false);

    React.useEffect(() => {
        const handleOnline = () => {
            setIsOffline(false);
            setShowBackOnline(true);
            // Hide the success bubble after the animation completes (approx 4s)
            const timer = setTimeout(() => setShowBackOnline(false), 4500);
            return () => clearTimeout(timer);
        };

        const handleOffline = () => {
            setIsOffline(true);
            setShowBackOnline(false);
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    // Auto detection hook
    useAutoAreaDetection();


    useEffect(() => {
        if (viewMode === '2d') {
            const currentShowAll = useSceneStore.getState().project.showAllFloors;
            if (currentShowAll) {
                useSceneStore.getState().toggleShowAllFloors();
            }
        }
    }, [viewMode]);
    // Global Undo/Redo Keyboard Shortcuts
    useEffect(() => {
        const handleGlobalKeyDown = (e: KeyboardEvent) => {
            const activeElement = document.activeElement;
            const isInput = activeElement && (
                activeElement.tagName.toLowerCase() === 'input' ||
                activeElement.tagName.toLowerCase() === 'textarea' ||
                (activeElement as HTMLElement).isContentEditable
            );

            if (isInput) return;

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                if (e.shiftKey) {
                    const action = popRedo();
                    if (action === 'scene') {
                        suppressScenePush();
                        useSceneStore.getState().redo();
                        unsuppressScenePush();
                        queueMicrotask(unsuppressScenePush);
                    } else if (action === 'overlay') {
                        window.dispatchEvent(new Event('overlay-redo'));
                    }
                } else {
                    const action = popUndo();
                    if (action === 'scene') {
                        suppressScenePush();
                        useSceneStore.getState().undo();
                        unsuppressScenePush();
                        queueMicrotask(unsuppressScenePush);
                    } else if (action === 'overlay') {
                        window.dispatchEvent(new Event('overlay-undo'));
                    }
                }
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
                e.preventDefault();
                const action = popRedo();
                if (action === 'scene') {
                    suppressScenePush();
                    useSceneStore.getState().redo();
                    unsuppressScenePush();
                    queueMicrotask(unsuppressScenePush);
                } else if (action === 'overlay') {
                    window.dispatchEvent(new Event('overlay-redo'));
                }
            }
        };

        window.addEventListener('keydown', handleGlobalKeyDown);
        return () => window.removeEventListener('keydown', handleGlobalKeyDown);
    }, []);

    return (
        <ThemeProvider theme={muiTheme}>
            <CssBaseline />
            <div className="app-shell" data-theme={appTheme}>
                {isCameraStudioOpen && <VideoStudioManager />}
                {!isMaterialEditorOpen && <TopPanel />}

                <main className="main-layout">
                    {!isMaterialEditorOpen && <LeftPanel />}

                    {/* Column wrapper: viewport on top, bottom panel below */}
                    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden', position: 'relative' }}>
                        <div className="viewport">
                            {/* 2D Canvas Layer - ALWAYS MOUNTED */}
                            <DockedPreview
                                active={(viewMode === '2d' || isCameraStudioOpen) && !isMaterialEditorOpen}
                                label="2D Preview"
                                onExpand={() => setViewMode('2d')}
                                hidden={isMaterialEditorOpen}
                            >
                                <Editor2D />
                            </DockedPreview>

                            {/* 3D Canvas Layer - ALWAYS MOUNTED */}
                            <DockedPreview
                                active={(viewMode === '3d' && !isCameraStudioOpen) || isMaterialEditorOpen}
                                label="3D Preview"
                                onExpand={() => setViewMode('3d')}
                                studioPreview={isCameraStudioOpen}
                            >
                                <Suspense fallback={<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', background: 'var(--bg-deep)', color: 'var(--accent)', fontFamily: 'Inter, sans-serif' }}>Initializing 3D Engine...</div>}>
                                    <SceneErrorBoundary
                                        name="Root3D"
                                        fallback={
                                            <div style={{ position: 'absolute', zIndex: 9999, background: 'red', color: 'white', padding: '20px', margin: '20px', borderRadius: '8px', maxWidth: '80%' }}>
                                                <h2>3D Engine Crashed</h2>
                                                <p>Please take a screenshot of this error and the browser console (F12).</p>
                                            </div>
                                        }
                                    >
                                        <Scene3D />
                                    </SceneErrorBoundary>
                                </Suspense>
                            </DockedPreview>

                            {isCameraStudioOpen && <VideoViewportLayer />}
                            {/* Aspect Ratio Render Overlay */}
                            {!isMaterialEditorOpen && <RenderAspectOverlay />}

                            {/* Direction Overlay (Top Left) */}
                            {!isMaterialEditorOpen && !isCameraStudioOpen && viewMode === '2d' && (
                                <div style={{
                                    position: 'absolute',
                                    top: '80px',
                                    left: '80px',
                                    width: '40px',
                                    height: '40px',
                                    padding: '4px',
                                    borderRadius: '50%',
                                    // background: isDark ? 'rgba(14, 22, 33, 0.96)' : '#ffffff',
                                    // boxShadow: isDark ? '0 4px 16px rgba(0,0,0,0.5)' : '0px 2px 8px rgba(0, 0, 0, 0.1)',
                                    // border: isDark ? '1px solid rgba(0,229,255,0.1)' : '1px solid #E5E7EB',
                                    zIndex: 1,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    pointerEvents: 'auto',
                                    backdropFilter: 'blur(16px)',
                                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                                }}>
                                    <DirectionIndicatorOverlay />
                                </div>
                            )}
                        </div>

                        {!isMaterialEditorOpen && <BottomPanel />}
                    </div>

                    {!isMaterialEditorOpen && !isCameraStudioOpen && <FloatingToolbar />}
                    <EditorDialogPlaceholder />
                    <ReplaceModelPanel />
                    {!isMaterialEditorOpen && <RightPanel />}
                </main>



                {!isMaterialEditorOpen && (viewMode === "3d" && interactionMode3D === 'RENDER') && <RenderActions />}
                {!isMaterialEditorOpen && !isCameraStudioOpen && <StatusBar />}

                {/* Global Toasters / Loaders */}
                <CommonToaster />
                <RenderLoader
                    loading={renderLoader.loading}
                    currentStep={renderLoader.step}
                    type={renderLoader.type}
                />

                <NetworkStatus
                    showOfflineStatus={isOffline}
                    showOnlineStatus={showBackOnline}
                />

                <SaveAsInspirationFeature />
                <GalleryModal />
            </div>
        </ThemeProvider>
    );
};

export default App;

