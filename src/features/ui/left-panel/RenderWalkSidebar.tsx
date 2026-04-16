import React, { useState } from 'react';
import { Box, Typography } from '@mui/material';
import { Settings2, Settings as GearIcon, CheckCircle2, Lock, Crown, Image as ImageIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { useUserFeatureStore } from '../../../store/userFeatureStore.ts';
import { 
    IMAGE_RENDERING_DRAFT, 
    IMAGE_RENDERING_HD, 
    IMAGE_RENDERING_FULLHD, 
    IMAGE_RENDERING_QUADHD, 
    IMAGE_RENDERING_2K, 
    IMAGE_RENDERING_4K, 
    IMAGE_RENDERING_6K, 
    IMAGE_RENDERING_8K, 
    IMAGE_RENDERING_12K 
} from '../../../core/constants/featureConstants.ts';
import { CollapsibleSection } from '../right-panel/CollapsibleSection';
import { lt, dk } from '../right-panel/theme';

// ── Mock Environment Data ─────────────────────────────────────────────────────

const ENVIRONMENTS = [
    { id: 'env_sky', name: 'Skyscraper', thumb: 'https://images.unsplash.com/photo-1428366890462-dd4baecf492b?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60', hdrUrl: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_08_1k.hdr' },
    { id: 'env_dt', name: 'Downtown', thumb: 'https://images.unsplash.com/photo-1546436836-07a91091f160?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60', hdrUrl: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/noon_grass_1k.hdr' },
    { id: 'env_dtn', name: 'Downtown Night', thumb: 'https://images.unsplash.com/photo-1477414348463-c0eb7f1359b6?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60', hdrUrl: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/shanghai_bund_1k.hdr' },
    { id: 'env_lawn', name: 'Lawn', thumb: 'https://images.unsplash.com/photo-1558904541-efa8fced62cc?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60', hdrUrl: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/noon_grass_1k.hdr' },
    { id: 'env_town', name: 'Town', thumb: 'https://images.unsplash.com/photo-1514565131-fce0801e5785?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60', hdrUrl: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/venice_sunset_1k.hdr' },
    { id: 'env_wild', name: 'Wilderness', thumb: 'https://images.unsplash.com/photo-1501854140801-50d01698950b?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60', hdrUrl: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/autoshop_01_1k.hdr' },
    { id: 'env_sea', name: 'Seascape', thumb: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60', hdrUrl: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/vignaioli_night_1k.hdr' }
];

// ── Environment Section ───────────────────────────────────────────────────────

const EnvironmentPanel: React.FC<{ t: any }> = ({ t }) => {
    const appTheme = useUIStore(s => s.theme);
    const envUrl = useUIStore(s => s.envUrl);
    const envEnabled = useUIStore(s => s.envEnabled);
    const envBackground = useUIStore(s => s.envBackground);
    const setEnvUrl = useUIStore(s => s.setEnvUrl);
    const setEnvEnabled = useUIStore(s => s.setEnvEnabled);
    const setEnvBackground = useUIStore(s => s.setEnvBackground);

    const [tab, setTab] = useState<'public' | 'uploads'>('public');

    const handleSelect = (url: string) => {
        setEnvUrl(url);
        if (url !== '') setEnvEnabled(true);
    };

    return (
        <Box>
            {/* Header Tabs */}
            <Box sx={{ display: 'flex', mb: 2, bgcolor: t.toggleBg, borderRadius: '6px', p: 0.5, border: `1px solid ${t.border}` }}>
                <Box
                    onClick={() => setTab('public')}
                    sx={{
                        flex: 1, py: 1, textAlign: 'center', borderRadius: '4px', cursor: 'pointer',
                        bgcolor: tab === 'public' ? t.accent : 'transparent',
                        color: tab === 'public' ? '#fff' : t.textMuted,
                        fontSize: '11.5px', fontWeight: 700, transition: 'all 0.2s',
                        '&:hover': { color: tab === 'public' ? '#fff' : t.headerColor }
                    }}
                >
                    Public library
                </Box>
                <Box
                    onClick={() => setTab('uploads')}
                    sx={{
                        flex: 1, py: 1, textAlign: 'center', borderRadius: '4px', cursor: 'pointer',
                        bgcolor: tab === 'uploads' ? t.accent : 'transparent',
                        color: tab === 'uploads' ? '#fff' : t.textMuted,
                        fontSize: '11.5px', fontWeight: 700, transition: 'all 0.2s',
                        '&:hover': { color: tab === 'uploads' ? '#fff' : t.headerColor }
                    }}
                >
                    Uploads
                </Box>
            </Box>

            {/* Grid */}
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 12px' }}>
                {ENVIRONMENTS.map(env => {
                    const isSelected = envUrl === env.hdrUrl;
                    return (
                        <Box key={env.id} onClick={() => handleSelect(env.hdrUrl)} sx={{ cursor: 'pointer', position: 'relative' }}>
                            <Box sx={{
                                width: '100%', aspectRatio: '16/10', borderRadius: '4px', overflow: 'hidden',
                                border: isSelected ? `2px solid ${t.accent}` : `2px solid ${t.border}`,
                                transition: 'all 0.2s',
                                '&:hover': { opacity: 0.9, borderColor: isSelected ? t.accent : t.accent + '66' }
                            }}>
                                <img src={env.thumb} alt={env.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                {isSelected && (
                                    <Box sx={{ position: 'absolute', top: 4, right: 4, bgcolor: t.accent, borderRadius: '4px', p: '2px', display: 'flex' }}>
                                        <CheckCircle2 size={12} color="#fff" />
                                    </Box>
                                )}
                            </Box>
                            <Typography sx={{ fontSize: '11px', color: isSelected ? t.accent : t.floorItemText, mt: 0.5, fontWeight: isSelected ? 800 : 500 }}>
                                {env.name}
                            </Typography>
                        </Box>
                    );
                })}
                {/* More / Upload Box */}
                <Box sx={{ cursor: 'pointer', display: 'flex', flexDirection: 'column' }}>
                    <Box sx={{
                        width: '100%', aspectRatio: '16/10', borderRadius: '4px',
                        border: `1px dashed ${t.border}`, display: 'flex', flexDirection: 'column',
                        alignItems: 'center', justifyContent: 'center', gap: 0.5,
                        bgcolor: t.toggleBg,
                        transition: 'all 0.2s',
                        '&:hover': { bgcolor: appTheme === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)', borderColor: t.accent }
                    }}>
                        <Typography sx={{ fontSize: '11px', color: t.floorItemText, fontWeight: 600 }}>More</Typography>
                        <ImageIcon size={18} color={t.textMuted} />
                    </Box>
                </Box>
            </Box>

            {/* HDR Toggles */}
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', mt: 2 }}>
                <Box
                    onClick={() => setEnvEnabled(!envEnabled)}
                    sx={{
                        flex: 1, py: 1, textAlign: 'center', borderRadius: '4px', cursor: 'pointer',
                        border: `1px solid ${envEnabled ? t.accent : t.border}`,
                        bgcolor: envEnabled ? `${t.accent}11` : t.toggleBg,
                        color: envEnabled ? t.accent : t.textMuted,
                        fontSize: '11px', fontWeight: 700, transition: 'all 0.2s',
                    }}
                >
                    {envEnabled ? 'Lighting On' : 'Lighting Off'}
                </Box>
                <Box
                    onClick={() => setEnvBackground(!envBackground)}
                    sx={{
                        flex: 1, py: 1, textAlign: 'center', borderRadius: '4px', cursor: 'pointer',
                        border: `1px solid ${envBackground ? t.accent : t.border}`,
                        bgcolor: envBackground ? `${t.accent}11` : t.toggleBg,
                        color: envBackground ? t.accent : t.textMuted,
                        fontSize: '11px', fontWeight: 700, transition: 'all 0.2s',
                    }}
                >
                    {envBackground ? 'BG Visible' : 'BG Hidden'}
                </Box>
            </Box>
        </Box>
    );
};

// ── Ratio / Resolution Settings ───────────────────────────────────────────────

const RenderSettingsPanel: React.FC<{ t: any; isWalkthrough: boolean }> = ({ t, isWalkthrough }) => {
    const appTheme = useUIStore(s => s.theme);
    const ratio = useUIStore(s => s.renderAspectRatio);
    const setRatio = useUIStore(s => s.setRenderAspectRatio);
    const res = useUIStore(s => s.renderResolution);
    const setRes = useUIStore(s => s.setRenderResolution);

    // Feature hooks
    const featureStatus = useUserFeatureStore(s => s.featureStatus);
    const isDraftEnabled = featureStatus[IMAGE_RENDERING_DRAFT]?.isEnabled ?? true;
    const isHDEnabled = featureStatus[IMAGE_RENDERING_HD]?.isEnabled ?? true;
    const isFULLHDEnabled = featureStatus[IMAGE_RENDERING_FULLHD]?.isEnabled ?? false;
    const isQUADHDEnabled = featureStatus[IMAGE_RENDERING_QUADHD]?.isEnabled ?? false;
    const is2KEnabled = featureStatus[IMAGE_RENDERING_2K]?.isEnabled ?? false;
    const is4KEnabled = featureStatus[IMAGE_RENDERING_4K]?.isEnabled ?? false;
    const is6KEnabled = featureStatus[IMAGE_RENDERING_6K]?.isEnabled ?? false;
    const is8KEnabled = featureStatus[IMAGE_RENDERING_8K]?.isEnabled ?? false;
    const is12KEnabled = featureStatus[IMAGE_RENDERING_12K]?.isEnabled ?? false;

    const ratios = ['16:9', '4:3', '3:4', '1:1'] as const;
    const resolutions: Array<{ id: string, label: string, sub: string, isUnlimited: boolean, isEnabled: boolean, count?: number, extra?: string }> = [
        { id: 'Draft', label: 'Draft', sub: 'Viewport Preview', isEnabled: isDraftEnabled, isUnlimited: featureStatus[IMAGE_RENDERING_DRAFT]?.restrictionType === 'Unlimited' },
        { id: 'HD', label: 'HD 720p', sub: '1280*720', isEnabled: isHDEnabled, isUnlimited: featureStatus[IMAGE_RENDERING_HD]?.restrictionType === 'Unlimited' },
        { id: 'FullHD', label: 'FullHD 1080p', sub: '1920*1080', isEnabled: isFULLHDEnabled, isUnlimited: featureStatus[IMAGE_RENDERING_FULLHD]?.restrictionType === 'Unlimited', count: featureStatus[IMAGE_RENDERING_FULLHD]?.count ?? 0 },
        { id: '2K', label: '2K QHD', sub: '2560*1440', isEnabled: is2KEnabled || isQUADHDEnabled, isUnlimited: (featureStatus[IMAGE_RENDERING_2K]?.restrictionType === 'Unlimited' || featureStatus[IMAGE_RENDERING_QUADHD]?.restrictionType === 'Unlimited'), count: featureStatus[IMAGE_RENDERING_2K]?.count ?? 0 },
        { id: '4K', label: '4K UHD', sub: '3840*2160', isEnabled: is4KEnabled, isUnlimited: featureStatus[IMAGE_RENDERING_4K]?.restrictionType === 'Unlimited', count: featureStatus[IMAGE_RENDERING_4K]?.count ?? 0 },
        { id: '6K', label: '6K UHD', sub: '6000*4000', isEnabled: is6KEnabled, isUnlimited: featureStatus[IMAGE_RENDERING_6K]?.restrictionType === 'Unlimited', count: featureStatus[IMAGE_RENDERING_6K]?.count ?? 0 },
        { id: '8K', label: '8K UHD', sub: '7680*4320', isEnabled: is8KEnabled, isUnlimited: featureStatus[IMAGE_RENDERING_8K]?.restrictionType === 'Unlimited', extra: '24hrs' },
        { id: '12K', label: '12K UHD', sub: '11520*6480', isEnabled: is12KEnabled, isUnlimited: featureStatus[IMAGE_RENDERING_12K]?.restrictionType === 'Unlimited', extra: 'Pro' },
    ];

    return (
        <Box>
            {/* If it's a walkthrough (WALK mode or walk camera), DO NOT show ratio settings */}
            {!isWalkthrough && (
                <Box sx={{ display: 'flex', gap: 1, mb: 3 }}>
                    {ratios.map(r => (
                        <Box
                            key={r}
                            onClick={() => setRatio(r)}
                            sx={{
                                flex: 1,
                                textAlign: 'center',
                                py: '6px',
                                bgcolor: ratio === r ? t.accent : t.toggleBg,
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontSize: '11.5px',
                                fontWeight: ratio === r ? 700 : 500,
                                color: ratio === r ? '#fff' : t.textMuted,
                                border: '1px solid',
                                borderColor: ratio === r ? t.accent : t.border,
                                transition: 'all 0.2s',
                                '&:hover': { bgcolor: ratio === r ? t.accent : (appTheme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.03)') }
                            }}
                        >
                            {r}
                        </Box>
                    ))}
                </Box>
            )}

            <Typography sx={{ display: 'block', mb: 1.5, color: t.headerColor, fontWeight: 700, fontSize: '11.5px' }}>
                Resolutions
            </Typography>

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {resolutions.map(item => {
                    const isSelected = res === item.id;
                    const isLocked = !item.isEnabled;
                    return (
                        <Box
                            key={item.id}
                            onClick={() => !isLocked && setRes(item.id as any)}
                            sx={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                p: '10px 12px',
                                bgcolor: isSelected ? `${t.accent}22` : t.toggleBg,
                                border: `1px solid ${isSelected ? t.accent : t.border}`,
                                borderRadius: '6px',
                                cursor: isLocked ? 'not-allowed' : 'pointer',
                                opacity: isLocked ? 0.6 : 1,
                                transition: 'all 0.2s',
                                '&:hover': {
                                    bgcolor: isLocked ? t.toggleBg : (isSelected ? `${t.accent}33` : (appTheme === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)'))
                                }
                            }}
                        >
                            <Box>
                                <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: t.floorItemText, display: 'flex', alignItems: 'center', gap: 1 }}>
                                    {item.label}
                                    {item.extra && (
                                        <Box component="span" sx={{ fontSize: '9px', bgcolor: t.accent, color: '#fff', px: 0.5, borderRadius: '4px', fontWeight: 500 }}>
                                            {item.extra}
                                        </Box>
                                    )}
                                </Typography>
                                <Typography sx={{ fontSize: '10px', color: t.textMuted, mt: 0.2 }}>
                                    {item.sub}
                                </Typography>
                            </Box>

                            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 40 }}>
                                {!item.isEnabled ? (
                                    <Lock size={14} color={t.textMuted} />
                                ) : (
                                    <>
                                        {item.isUnlimited ? (
                                            <Typography sx={{ fontSize: '16px', color: t.textMuted, fontWeight: 300 }}>∞</Typography>
                                        ) : (
                                            <>
                                                <Typography sx={{ fontSize: '9px', color: t.textMuted, textTransform: 'uppercase' }}>Left</Typography>
                                                <Typography sx={{ fontSize: '12px', fontWeight: 700, color: isSelected ? t.accent : t.floorItemText }}>{item.count}</Typography>
                                            </>
                                        )}
                                    </>
                                )}
                            </Box>
                        </Box>
                    );
                })}

                <Box sx={{
                    mt: 1,
                    p: 1.5,
                    border: '1px solid rgba(255, 171, 0, 0.4)',
                    borderRadius: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 1.5,
                    cursor: 'pointer',
                    bgcolor: 'rgba(255, 171, 0, 0.05)',
                    transition: 'all 0.2s',
                    '&:hover': { bgcolor: 'rgba(255, 171, 0, 0.1)' }
                }}>
                    <Crown size={14} color="#FFAB00" />
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#FFAB00' }}>
                        Get higher resolutions
                    </Typography>
                </Box>
            </Box>
        </Box>
    );
};

// ── Environment Light Settings ────────────────────────────────────────────────

import SunlightPanel from './components/SunlightPanel';
import ArtificialLightPanel from './components/ArtificialLightPanel';

const LightSettingsPanel: React.FC = () => {
    const [subPanel, setSubPanel] = useState<'root' | 'artificial'>('root');

    return (
        <Box sx={{ minHeight: '160px' }}>
            {subPanel === 'root' ? (
                <SunlightPanel onNavigate={(p) => p === 'artificial' && setSubPanel('artificial')} />
            ) : (
                <ArtificialLightPanel onBack={() => setSubPanel('root')} />
            )}
        </Box>
    );
};

// ── Main Accordion Sidebar ────────────────────────────────────────────────────

export const RenderWalkSidebar: React.FC = () => {
    const appTheme = useUIStore(s => s.theme);
    const mode = useUIStore(s => s.interactionMode3D);
    const cameraType = useUIStore(s => s.renderCameraType);
    const leftPanelOpen = useUIStore(s => s.leftPanelOpen);
    const toggleLeftPanel = useUIStore(s => s.toggleLeftPanel);

    // We determine if we hide ratios based on "360 walkthrough"
    // So if mode is WALK or render camera is WALK, we treat it as walkthrough and hide ratio options
    const isWalkthrough = mode === 'WALK' || (mode === 'RENDER' && cameraType === 'WALK');
    const t = appTheme === 'dark' ? dk : lt;
    const PANEL_WIDTH = 290;
    const topPos = 56;

    return (
        <>
            <Box
                sx={{
                    position: 'absolute',
                    top: topPos + 12,
                    left: 0,
                    zIndex: 1200,
                    display: 'flex',
                    alignItems: 'center',
                    pointerEvents: 'none',
                    transform: leftPanelOpen ? 'translateX(0)' : `translateX(-${PANEL_WIDTH}px)`,
                    transition: 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                }}
            >
                {/* ── Panel ── */}
                <Box
                    component="aside"
                    className="left-panel-aside"
                    sx={{
                        width: PANEL_WIDTH,
                        maxHeight: `calc(100vh - ${topPos + 24}px - 20px)`,
                        background: t.panelBg,
                        backdropFilter: 'blur(24px) saturate(180%)',
                        WebkitBackdropFilter: 'blur(24px) saturate(180%)',
                        borderRight: appTheme === 'dark' ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                        borderTop: appTheme === 'dark' ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                        borderBottom: appTheme === 'dark' ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                        borderRadius: {
                            xs: "0 12px 12px 0",
                            sm: "0 14px 14px 0",
                            md: "0 16px 16px 0"
                        },
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column',
                        pointerEvents: 'auto',
                        boxShadow: appTheme === 'dark'
                            ? '8px 4px 32px rgba(0,0,0,0.4)'
                            : '8px 4px 32px rgba(0,0,0,0.08)',
                        transition: 'height 0.3s ease',
                    }}
                >
                    {/* Header */}
                    <Box sx={{ p: 1, borderBottom: t.sectionBorder, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Typography sx={{ fontSize: '13px', fontWeight: 800, color: t.headerColor, textTransform: 'uppercase', letterSpacing: 1 }}>
                            {mode === 'RENDER' ? 'Render Studio' : 'Walkthrough'}
                        </Typography>
                    </Box>

                    {/* Scrollable Accordions */}
                    <Box className="left-panel-scroll" sx={{ flex: 1, overflowY: 'auto', p: '8px 6px', overflowX: 'hidden' }}>
                        {/* 1. Ratio / Render Setting */}
                        {mode === 'RENDER' && (
                            <CollapsibleSection title="Render Format" icon={<GearIcon size={14} />} t={t} defaultOpen={true}>
                                <RenderSettingsPanel t={t} isWalkthrough={isWalkthrough} />
                            </CollapsibleSection>
                        )}

                        {/* 2. Light Setting */}
                        <CollapsibleSection title="Light Setting" icon={<Settings2 size={14} />} t={t} defaultOpen={true}>
                            <LightSettingsPanel />
                        </CollapsibleSection>

                        {/* 3. Environment */}
                        <CollapsibleSection title="Environment" icon={<ImageIcon size={14} />} t={t} defaultOpen={true}>
                            <EnvironmentPanel t={t} />
                        </CollapsibleSection>
                    </Box>
                </Box>

                {/* ── Slide Toggle Button ── */}
                <Box
                    component="button"
                    onClick={toggleLeftPanel}
                    aria-label={leftPanelOpen ? 'Close left panel' : 'Open left panel'}
                    sx={{
                        pointerEvents: 'auto',
                        width: 20,
                        height: 38,
                        borderRadius: '0 20px 20px 0',
                        border: appTheme === 'dark'
                            ? '1px solid rgba(0, 229, 255, 0.1)'
                            : '1px solid rgba(0, 0, 0, 0.06)',
                        borderLeft: 'none',
                        background: appTheme === 'dark'
                            ? 'rgba(14, 22, 33, 0.9)'
                            : 'rgba(255, 255, 255, 0.8)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: t.textMuted,
                        boxShadow: '2px 0 8px rgba(0,0,0,0.08)',
                        padding: 0,
                        transition: 'all 0.2s',
                        '&:hover': {
                            background: t.accent,
                            color: '#fff',
                            borderColor: t.accent
                        }
                    }}
                >
                    {leftPanelOpen
                        ? <ChevronLeft size={16} />
                        : <ChevronRight size={16} />
                    }
                </Box>
            </Box>
        </>
    );
};
