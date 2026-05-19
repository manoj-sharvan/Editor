import React from 'react';
import { useUIStore } from '../../../store/uiStore';
import { useSceneStore } from '../../../store/sceneStore';
import { ChevronRight, ChevronLeft } from 'lucide-react';

import { lt, dk } from './theme';
import { getSharedStyles } from './SharedStyles';
import { SelectionPropertiesSection } from './SelectionPropertiesSection';
import { DefaultDesignSection } from './DefaultDesignSection';
import { ViewSettingsSection } from './ViewSettingsSection';
import { CameraPropertiesSection } from './CameraPropertiesSection';
import { VideoRightInspectorPanel } from '../../video-render/components/VideoRightInspectorPanel';

const PANEL_WIDTH_STUDIO = 340;

const CameraStudioRightContent: React.FC = () => {
    const rightPanelOpen = useUIStore(s => s.cameraStudio.rightPanelOpen);
    const setCameraStudioRightPanel = useUIStore(s => s.setCameraStudioRightPanel);
    const appTheme = useUIStore(s => s.theme);
    const t = appTheme === 'dark' ? dk : lt;

    return (
        <>
            {/* Toggle button — matches normal right panel toggle style */}
            <button
                onClick={() => setCameraStudioRightPanel(!rightPanelOpen)}
                aria-label={rightPanelOpen ? 'Collapse Inspector' : 'Expand Inspector'}
                style={{
                    position: 'absolute',
                    top: '50%',
                    right: rightPanelOpen ? PANEL_WIDTH_STUDIO : 0,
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
                    const btn = e.currentTarget as HTMLButtonElement;
                    btn.style.background = t.accent;
                    btn.style.color = 'white';
                }}
                onMouseLeave={(e) => {
                    const btn = e.currentTarget as HTMLButtonElement;
                    btn.style.background = appTheme === 'dark'
                        ? 'rgba(14, 22, 33, 0.9)'
                        : 'rgba(255, 255, 255, 0.34)';
                    btn.style.color = appTheme === 'dark' ? '#8da0b2' : '#6B7280';
                }}
            >
                {rightPanelOpen ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </button>

            {/* Inspector panel — absolute, slides in/out via transform */}
            <aside
                className="right-panel-aside"
                style={{
                    position: 'absolute',
                    top: 0,
                    right: 0,
                    bottom: 0,
                    width: PANEL_WIDTH_STUDIO,
                    background: appTheme === 'dark' ? 'rgba(10, 17, 32, 0.96)' : 'rgba(255, 255, 255, 0.9)',
                    backdropFilter: 'blur(24px) saturate(180%)',
                    WebkitBackdropFilter: 'blur(24px) saturate(180%)',
                    borderLeft: appTheme === 'dark' ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                    overflow: 'hidden',
                    zIndex: 1100,
                    boxShadow: appTheme === 'dark'
                        ? '-8px 0 32px rgba(0,0,0,0.55), -4px 0 16px rgba(0,229,255,0.05)'
                        : '-8px 0 32px rgba(0,0,0,0.06), -4px 0 16px rgba(41,176,161,0.04)',
                    display: 'flex',
                    flexDirection: 'column',
                    transform: rightPanelOpen ? 'translateX(0)' : `translateX(${PANEL_WIDTH_STUDIO}px)`,
                    transition: 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                }}
            >
                <VideoRightInspectorPanel />
            </aside>
        </>
    );
};

export const RightPanel: React.FC = () => {
    const isCameraStudioOpen = useUIStore(s => s.isCameraStudioOpen);
    const appTheme = useUIStore(s => s.theme);
    const rightPanelOpen = useUIStore(s => s.rightPanelOpen);
    const toggleRightPanel = useUIStore(s => s.toggleRightPanel);
    const previewExpanded = useUIStore(s => s.previewExpanded);
    const previewHeight = useUIStore(s => s.previewHeight);

    // ── Reactive mode reads (hooks, not .getState()) ──────────────────────────
    const viewMode = useUIStore(s => s.viewMode);
    const interactionMode3D = useUIStore(s => s.interactionMode3D);

    const wallCount = useSceneStore(s => Object.keys(s.activeLayer.lines).length);
    const roomCount = useSceneStore(s => Object.keys(s.activeLayer.areas).length);
    const selectedType = useUIStore(s => s.selectedType);

    const t = appTheme === 'dark' ? dk : lt;
    const styles = React.useMemo(() => getSharedStyles(t), [t]);
    const { rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valStyle, valInputStyle, unitLabelStyle } = styles;

    // ── Early return for Camera Studio mode ───────────────────────────────────
    if (isCameraStudioOpen) return <CameraStudioRightContent />;

    const PANEL_WIDTH = 290;
    const previewHeightbasedonexpand = previewExpanded ? previewHeight : 44;

    // ── Section visibility rules ───────────────────────────────────────────────
    // 2D mode     → all sections visible (no camera)
    // 3D EDIT     → all sections visible + camera section
    // 3D WALK     → camera section only
    // 3D RENDER   → camera section only
    const is2D = viewMode === '2d';
    const is3DEdit = viewMode === '3d' && interactionMode3D === 'EDIT';
    const is3DCamera = viewMode === '3d' && (interactionMode3D === 'WALK' || interactionMode3D === 'RENDER');
    

    // Show properties panel:
    // 1. In 2D or 3D-EDIT for everything EXCEPT custom lights
    // 2. In 3D-RENDER for custom lights ONLY
    const isLightSelected = selectedType === 'customLight';
    const showPropertiesSection = (is2D || is3DEdit) && !isLightSelected || (interactionMode3D === 'RENDER' && isLightSelected);

    // Show design/floor sections only in 2D or 3D-EDIT
    const showDesignSections = is2D || is3DEdit;

    // Show camera panel in 3D (all 3D modes)
    const showCameraSection = viewMode === '3d';
    // Show 2D-only view settings
    const showViewSettings = is2D;

    return (
        <>
            {/* ── Slide Toggle Button ── */}
            <button
                onClick={toggleRightPanel}
                aria-label={rightPanelOpen ? 'Close properties panel' : 'Open properties panel'}
                className="right-panel-toggle-btn"
                style={{
                    position: 'absolute',
                    top: `calc(50% + ${previewHeightbasedonexpand / 2}px)`,
                    right: rightPanelOpen ? PANEL_WIDTH : 0,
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
                    const btn = e.currentTarget as HTMLButtonElement;
                    btn.style.background = t.accent;
                    btn.style.color = 'white';
                }}
                onMouseLeave={(e) => {
                    const btn = e.currentTarget as HTMLButtonElement;
                    btn.style.background = appTheme === 'dark'
                        ? 'rgba(14, 22, 33, 0.9)'
                        : 'rgba(255, 255, 255, 0.34)';
                    btn.style.color = appTheme === 'dark' ? '#8da0b2' : '#6B7280';
                }}
            >
                {rightPanelOpen
                    ? <ChevronRight size={16} />
                    : <ChevronLeft size={16} />
                }
            </button>

            {/* ── Panel ── */}
            <aside
                className="right-panel-aside"
                style={{
                    position: 'absolute',
                    top: 56 + previewHeightbasedonexpand,
                    right: 0,
                    bottom: 0,
                    width: PANEL_WIDTH,
                    background: t.panelBg,
                    backdropFilter: 'blur(24px) saturate(180%)',
                    WebkitBackdropFilter: 'blur(24px) saturate(180%)',
                    borderLeft: t.sectionBorder,
                    borderTop: previewHeightbasedonexpand > 44 ? t.sectionBorder : 'none',
                    overflow: 'hidden',
                    zIndex: 1100,
                    boxShadow: appTheme === 'dark'
                        ? '-8px 0 32px rgba(0,0,0,0.55), -4px 0 16px rgba(0,229,255,0.05)'
                        : '-8px 0 32px rgba(0,0,0,0.06), -4px 0 16px rgba(41,176,161,0.04)',
                    display: 'flex',
                    flexDirection: 'column',
                    transform: rightPanelOpen ? 'translateX(0)' : `translateX(${PANEL_WIDTH}px)`,
                    transition: 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), top 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                }}
            >
                <div
                    className="right-panel-scroll"
                    style={{
                        flex: 1,
                        overflowY: 'auto',
                        overflowX: 'hidden',
                        padding: '8px 6px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 0
                    }}
                >
                    {/* ── WALK / RENDER mode: Camera Settings only ── */}
                    {is3DCamera && (
                        <CameraPropertiesSection
                            t={t}
                            rowStyle={rowStyle}
                            labelStyle={labelStyle}
                            inputWrapperStyle={inputWrapperStyle}
                            rangeInputStyle={rangeInputStyle}
                            valStyle={valStyle}
                        />
                    )}

                    {/* ── Selection Properties (dynamic by mode) ── */}
                    {showPropertiesSection && (
                        <SelectionPropertiesSection
                            t={t}
                            rowStyle={rowStyle}
                            labelStyle={labelStyle}
                            inputWrapperStyle={inputWrapperStyle}
                            rangeInputStyle={rangeInputStyle}
                            valStyle={valStyle}
                            valInputStyle={valInputStyle}
                            unitLabelStyle={unitLabelStyle}
                        />
                    )}

                    {/* ── 2D / 3D-EDIT mode: Full panel ── */}
                    {showDesignSections && (
                        <>
                            <DefaultDesignSection
                                t={t}
                                rowStyle={rowStyle}
                                labelStyle={labelStyle}
                                inputWrapperStyle={inputWrapperStyle}
                                rangeInputStyle={rangeInputStyle}
                                valStyle={valStyle}
                                valInputStyle={valInputStyle}
                                unitLabelStyle={unitLabelStyle}
                            />
                            {/* Camera section is also visible in 3D EDIT mode */}
                            {showCameraSection && (
                                <CameraPropertiesSection
                                    t={t}
                                    rowStyle={rowStyle}
                                    labelStyle={labelStyle}
                                    inputWrapperStyle={inputWrapperStyle}
                                    rangeInputStyle={rangeInputStyle}
                                    valStyle={valStyle}
                                />
                            )}
                            {/* 2D-only view settings */}
                            {showViewSettings && (
                                <ViewSettingsSection t={t} rowStyle={rowStyle} labelStyle={labelStyle} />
                            )}
                        </>
                    )}
                </div>

                {/* ── Footer Statistics ── */}
                <div style={{
                    background: t.footerBg,
                    borderTop: `1px solid ${t.footerBorder}`,
                    padding: '10px 16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '11px',
                    fontWeight: 600,
                    color: t.labelColor,
                    flexShrink: 0,
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>Walls:</span>
                        <span style={{ color: t.accent }}>{wallCount}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>Rooms:</span>
                        <span style={{ color: t.accent }}>{roomCount}</span>
                    </div>
                </div>
            </aside>
        </>
    );
};
