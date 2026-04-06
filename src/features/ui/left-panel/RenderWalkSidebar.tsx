import React, { useState } from 'react';
import { Box, Typography, Switch, Slider } from '@mui/material';
import { Settings2, Settings as GearIcon, CheckCircle2, Lock, Crown, Sun, Moon, Image as ImageIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { CollapsibleSection } from '../right-panel/CollapsibleSection';
import { lt, dk } from '../right-panel/theme';
import { getSharedStyles } from '../right-panel/SharedStyles';

// ── Mock Environment Data ─────────────────────────────────────────────────────

const ENVIRONMENTS = [
    { id: 'env_sky', name: 'Skyscraper', thumb: 'https://images.unsplash.com/photo-1428366890462-dd4baecf492b?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60' },
    { id: 'env_dt', name: 'Downtown', thumb: 'https://images.unsplash.com/photo-1546436836-07a91091f160?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60' },
    { id: 'env_dtn', name: 'Downtown Night', thumb: 'https://images.unsplash.com/photo-1477414348463-c0eb7f1359b6?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60' },
    { id: 'env_lawn', name: 'Lawn', thumb: 'https://images.unsplash.com/photo-1558904541-efa8fced62cc?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60' },
    { id: 'env_town', name: 'Town', thumb: 'https://images.unsplash.com/photo-1514565131-fce0801e5785?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60' },
    { id: 'env_wild', name: 'Wilderness', thumb: 'https://images.unsplash.com/photo-1501854140801-50d01698950b?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60' },
    { id: 'env_sea', name: 'Seascape', thumb: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=60' }
];

// ── Environment Section ───────────────────────────────────────────────────────

const EnvironmentPanel: React.FC<{ t: any }> = ({ t }) => {
    // We'll use local state for mocked environment selection for now
    const [selectedEnv, setSelectedEnv] = useState('env_wild');
    const [tab, setTab] = useState<'public' | 'uploads'>('public');

    return (
        <Box>
            {/* Header Tabs */}
            <Box sx={{ display: 'flex', mb: 2, bgcolor: 'rgba(255,255,255,0.04)', borderRadius: '6px', p: 0.5 }}>
                <Box
                    onClick={() => setTab('public')}
                    sx={{
                        flex: 1, py: 1, textAlign: 'center', borderRadius: '4px', cursor: 'pointer',
                        bgcolor: tab === 'public' ? t.accent : 'transparent',
                        color: tab === 'public' ? '#fff' : 'rgba(255,255,255,0.4)',
                        fontSize: '11.5px', fontWeight: 700, transition: 'all 0.2s'
                    }}
                >
                    Public library
                </Box>
                <Box
                    onClick={() => setTab('uploads')}
                    sx={{
                        flex: 1, py: 1, textAlign: 'center', borderRadius: '4px', cursor: 'pointer',
                        bgcolor: tab === 'uploads' ? t.accent : 'transparent',
                        color: tab === 'uploads' ? '#fff' : 'rgba(255,255,255,0.4)',
                        fontSize: '11.5px', fontWeight: 700, transition: 'all 0.2s'
                    }}
                >
                    Uploads
                </Box>
            </Box>

            {/* Grid */}
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 12px' }}>
                {ENVIRONMENTS.map(env => {
                    const isSelected = selectedEnv === env.id;
                    return (
                        <Box key={env.id} onClick={() => setSelectedEnv(env.id)} sx={{ cursor: 'pointer', position: 'relative' }}>
                            <Box sx={{
                                width: '100%', aspectRatio: '16/10', borderRadius: '4px', overflow: 'hidden',
                                border: isSelected ? `2px solid ${t.accent}` : '2px solid transparent',
                                transition: 'all 0.2s'
                            }}>
                                <img src={env.thumb} alt={env.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                {isSelected && (
                                    <Box sx={{ position: 'absolute', top: 4, right: 4, bgcolor: t.accent, borderRadius: '4px', p: '2px', display: 'flex' }}>
                                        <CheckCircle2 size={12} color="#fff" />
                                    </Box>
                                )}
                            </Box>
                            <Typography sx={{ fontSize: '11px', color: 'rgba(255,255,255,0.8)', mt: 0.5, fontWeight: isSelected ? 700 : 500 }}>
                                {env.name}
                            </Typography>
                        </Box>
                    );
                })}
                {/* More / Upload Box */}
                <Box sx={{ cursor: 'pointer', display: 'flex', flexDirection: 'column' }}>
                    <Box sx={{
                        width: '100%', aspectRatio: '16/10', borderRadius: '4px',
                        border: '1px dashed rgba(255,255,255,0.2)', display: 'flex', flexDirection: 'column',
                        alignItems: 'center', justifyContent: 'center', gap: 0.5,
                        '&:hover': { bgcolor: 'rgba(255,255,255,0.02)', borderColor: 'rgba(255,255,255,0.4)' }
                    }}>
                        <Typography sx={{ fontSize: '11px', color: '#fff', fontWeight: 600 }}>More</Typography>
                        <ImageIcon size={20} color="rgba(255,255,255,0.5)" />
                    </Box>
                </Box>
            </Box>
        </Box>
    );
};

// ── Ratio / Resolution Settings ───────────────────────────────────────────────

const RenderSettingsPanel: React.FC<{ t: any; isWalkthrough: boolean }> = ({ t, isWalkthrough }) => {
    const ratio = useUIStore(s => s.renderAspectRatio);
    const setRatio = useUIStore(s => s.setRenderAspectRatio);
    const res = useUIStore(s => s.renderResolution);
    const setRes = useUIStore(s => s.setRenderResolution);

    const ratios = ['16:9', '4:3', '3:4', '1:1'] as const;
    const resolutions: Array<{ id: string, label: string, sub: string, type: 'infinity' | 'left' | 'lock', count?: number, extra?: string }> = [
        { id: '1K', label: '1K SD', sub: '1024*768', type: 'infinity' },
        { id: '2K', label: '2K HD', sub: '1600*1200', type: 'left', count: 18 },
        { id: '4K', label: '4K UHD', sub: '4000*3000', type: 'left', count: 3 },
        { id: '8K', label: '8K UHD', sub: '8000*6000', type: 'lock', extra: '24hrs' },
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
                                bgcolor: ratio === r ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.2)',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontSize: '11.5px',
                                fontWeight: ratio === r ? 700 : 500,
                                color: ratio === r ? '#fff' : 'rgba(255,255,255,0.4)',
                                border: '1px solid',
                                borderColor: ratio === r ? 'rgba(255,255,255,0.2)' : 'transparent',
                                transition: 'all 0.2s',
                                '&:hover': { bgcolor: 'rgba(255,255,255,0.08)' }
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
                    const isLocked = item.type === 'lock';
                    return (
                        <Box
                            key={item.id}
                            onClick={() => !isLocked && setRes(item.id as any)}
                            sx={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                p: '10px 12px',
                                bgcolor: isSelected ? `${t.accent}22` : 'rgba(0,0,0,0.25)',
                                border: `1px solid ${isSelected ? t.accent : 'transparent'}`,
                                borderRadius: '6px',
                                cursor: isLocked ? 'not-allowed' : 'pointer',
                                opacity: isLocked ? 0.6 : 1,
                                transition: 'all 0.2s',
                                '&:hover': {
                                    bgcolor: isLocked ? 'rgba(0,0,0,0.25)' : (isSelected ? `${t.accent}33` : 'rgba(255,255,255,0.05)')
                                }
                            }}
                        >
                            <Box>
                                <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: 1 }}>
                                    {item.label}
                                    {item.extra && (
                                        <Box component="span" sx={{ fontSize: '9px', bgcolor: 'rgba(255,255,255,0.1)', px: 0.5, borderRadius: '4px', fontWeight: 500 }}>
                                            {item.extra}
                                        </Box>
                                    )}
                                </Typography>
                                <Typography sx={{ fontSize: '10px', color: 'rgba(255,255,255,0.5)', mt: 0.2 }}>
                                    {item.sub}
                                </Typography>
                            </Box>

                            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 40 }}>
                                {item.type === 'infinity' && <Typography sx={{ fontSize: '16px', color: 'rgba(255,255,255,0.4)', fontWeight: 300 }}>∞</Typography>}
                                {item.type === 'left' && (
                                    <>
                                        <Typography sx={{ fontSize: '9px', color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase' }}>Left</Typography>
                                        <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#fff' }}>{item.count}</Typography>
                                    </>
                                )}
                                {item.type === 'lock' && <Lock size={14} color="rgba(255,255,255,0.4)" />}
                            </Box>
                        </Box>
                    );
                })}

                <Box sx={{
                    mt: 1,
                    p: 1.5,
                    border: '1px solid rgba(255, 171, 0, 0.3)',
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

const LightSettingsPanel: React.FC<{ t: any; sharedStyles: any }> = ({ t, sharedStyles }) => {
    const isDay = useUIStore(s => s.lightingMode === 'day');
    const toggleLightingMode = useUIStore(s => s.toggleLightingMode);

    const sunAzimuth = useUIStore(s => s.sunAzimuth);
    const setSunAzimuth = useUIStore(s => s.setSunAzimuth);
    const sunAltitude = useUIStore(s => s.sunAltitude);
    const setSunAltitude = useUIStore(s => s.setSunAltitude);

    const nightLightOn = useUIStore(s => s.nightLightOn);
    const setNightLightOn = useUIStore(s => s.setNightLightOn);

    return (
        <Box>
            {/* Day / Night Toggle Segment */}
            <Box sx={{ display: 'flex', bgcolor: 'rgba(0,0,0,0.25)', p: 0.5, borderRadius: '6px', mb: 3 }}>
                <Box
                    onClick={() => !isDay && toggleLightingMode()}
                    sx={{
                        flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, py: 1,
                        bgcolor: isDay ? 'rgba(255,255,255,0.1)' : 'transparent', borderRadius: '4px', cursor: 'pointer',
                        color: isDay ? '#fff' : 'rgba(255,255,255,0.4)', transition: 'all 0.2s'
                    }}
                >
                    <Sun size={14} />
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600 }}>Day Mode</Typography>
                </Box>
                <Box
                    onClick={() => isDay && toggleLightingMode()}
                    sx={{
                        flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, py: 1,
                        bgcolor: !isDay ? 'rgba(255,255,255,0.1)' : 'transparent', borderRadius: '4px', cursor: 'pointer',
                        color: !isDay ? '#fff' : 'rgba(255,255,255,0.4)', transition: 'all 0.2s'
                    }}
                >
                    <Moon size={14} />
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600 }}>Night Mode</Typography>
                </Box>
            </Box>

            {isDay ? (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                            <Typography sx={sharedStyles.labelStyle}>Sun Position</Typography>
                            <Box sx={sharedStyles.inputWrapperStyle}>
                                <Typography sx={sharedStyles.valStyle}>{sunAzimuth}</Typography>
                                <Typography sx={{ fontSize: '10px', color: 'rgba(255,255,255,0.4)', ml: 0.5 }}>°</Typography>
                            </Box>
                        </Box>
                        <Slider
                            value={sunAzimuth}
                            min={0} max={360}
                            onChange={(_, v) => setSunAzimuth(v as number)}
                            sx={{ color: t.accent, '& .MuiSlider-thumb': { width: 12, height: 12 } }}
                        />
                    </Box>

                    <Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                            <Typography sx={sharedStyles.labelStyle}>Sun Altitude</Typography>
                            <Box sx={sharedStyles.inputWrapperStyle}>
                                <Typography sx={sharedStyles.valStyle}>{sunAltitude}</Typography>
                                <Typography sx={{ fontSize: '10px', color: 'rgba(255,255,255,0.4)', ml: 0.5 }}>°</Typography>
                            </Box>
                        </Box>
                        <Slider
                            value={sunAltitude}
                            min={0} max={90}
                            onChange={(_, v) => setSunAltitude(v as number)}
                            sx={{ color: t.accent, '& .MuiSlider-thumb': { width: 12, height: 12 } }}
                        />
                    </Box>
                </Box>
            ) : (
                <Box>
                    <Box sx={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        bgcolor: 'rgba(0,0,0,0.2)', p: 1.5, borderRadius: '6px'
                    }}>
                        <Box>
                            <Typography sx={{ fontSize: '12px', fontWeight: 600, color: t.headerColor }}>Interior Lights</Typography>
                            <Typography sx={{ fontSize: '10px', color: 'rgba(255,255,255,0.4)' }}>Toggle rendered asset lights</Typography>
                        </Box>
                        <Switch
                            checked={nightLightOn}
                            onChange={(e) => setNightLightOn(e.target.checked)}
                            sx={{
                                '& .MuiSwitch-switchBase.Mui-checked': {
                                    color: t.accent,
                                },
                                '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
                                    backgroundColor: t.accent,
                                }
                            }}
                        />
                    </Box>
                </Box>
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
    const styles = React.useMemo(() => getSharedStyles(t), [t]);

    const PANEL_WIDTH = 290;
    // We only offset top by previewHeight if it makes sense in the context of the left panel, but let's stick to 56 top since Toolbar replaces it there
    // Actually the user's snippet referenced `previewHeightbasedonexpand`. Right panel uses it to dodge the preview. 
    // Usually the Left Panel goes all the way up to Top Bar (56px).
    const topPos = 56;

    return (
        <>
            {/* ── Slide Toggle Button ── */}
            <button
                onClick={toggleLeftPanel}
                aria-label={leftPanelOpen ? 'Close left panel' : 'Open left panel'}
                className="left-panel-toggle-btn"
                style={{
                    position: 'absolute',
                    top: `calc(50%)`,
                    left: leftPanelOpen ? PANEL_WIDTH : 0,
                    transform: 'translateY(-50%)',
                    zIndex: 1200,
                    width: 20,
                    height: 38,
                    borderRadius: '0 20px 20px 0',
                    border: appTheme === 'dark'
                        ? '1px solid rgba(0, 229, 255, 0.1)'
                        : '1px solid rgba(0, 0, 0, 0.06)',
                    borderLeft: 'none',
                    background: appTheme === 'dark'
                        ? 'rgba(14, 22, 33, 0.9)'
                        : 'rgba(255, 255, 255, 0.34)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: appTheme === 'dark' ? '#8da0b2' : '#6B7280',
                    boxShadow: '2px 0 8px rgba(0,0,0,0.08)',
                    transition: 'left 0.3s cubic-bezier(0.4, 0, 0.2, 1), background 0.2s, color 0.2s',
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
                {leftPanelOpen
                    ? <ChevronLeft size={16} />
                    : <ChevronRight size={16} />
                }
            </button>

            {/* ── Panel ── */}
            <aside
                className="left-panel-aside"
                style={{
                    position: 'absolute',
                    top: topPos,
                    left: 0,
                    bottom: 0,
                    width: PANEL_WIDTH,
                    background: t.panelBg,
                    backdropFilter: 'blur(24px) saturate(180%)',
                    WebkitBackdropFilter: 'blur(24px) saturate(180%)',
                    borderRight: t.sectionBorder,
                    overflow: 'hidden',
                    zIndex: 1100,
                    boxShadow: appTheme === 'dark'
                        ? '8px 0 32px rgba(0,0,0,0.3)'
                        : '8px 0 32px rgba(0,0,0,0.05)',
                    display: 'flex',
                    flexDirection: 'column',
                    transform: leftPanelOpen ? 'translateX(0)' : `translateX(-${PANEL_WIDTH}px)`,
                    transition: 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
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
                        <LightSettingsPanel t={t} sharedStyles={styles} />
                    </CollapsibleSection>

                    {/* 3. Environment */}
                    <CollapsibleSection title="Environment" icon={<ImageIcon size={14} />} t={t} defaultOpen={true}>
                        <EnvironmentPanel t={t} />
                    </CollapsibleSection>

                   

                   

                </Box>
            </aside>
        </>
    );
};
