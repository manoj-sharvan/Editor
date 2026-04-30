import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Box, Typography, alpha,
    Drawer, useTheme, CircularProgress, IconButton, Dialog
} from '@mui/material';
import {
    Close as CloseIcon, AutoAwesome as AutoAwesomeIcon,
    Refresh as RefreshIcon, Dashboard as DashboardIcon, Speed as SpeedIcon,
    MeetingRoom as MeetingRoomIcon, Chair as ChairIcon, GridView as GridViewIcon,
    WaterDrop as WaterDropIcon, Recommend as RecommendIcon,
    ArrowForward as ArrowForwardIcon, Warning as WarningIcon
} from '@mui/icons-material';

import * as htmlToImage from 'html-to-image';
import { jsPDF } from 'jspdf';

import { useSceneStore } from '../../store/sceneStore';
import { useAuthStore } from '../../store/authStore';
import { useVastuStore } from '../../store/vastuStore';
import { useNotificationStore } from '../../store/notificationStore';
import { VastuPDFReport } from './VastuPDFReport';
import { type VastuReportData, type RoomData, getNormalizedLayer, useVastuAnalysis } from './vastuUtils';

import {
    ExecutiveOverview, ModernScoreBreakdown,
    MainEntranceAnalysis, ModernRoomsTable, ModernElementalBalance,
    ModernRecommendations, VastuSection, VastuCard, ModernReportHeader
} from './VastuReportComponents';
import { BrahmasthanCard, RoomDetailModal } from './VastuRoomComponents';
import { VastuVisualEngine } from './VastuVisualEngine';

import CommonButton from '../../components/CommonButton';
import Label from '../../components/CommonLabel';
import SubLabel from '../../components/CommonSubLabel';
import SubTitle from '../../components/CommonSubTitle';

import { useUserFeatureStore } from '../../store/userFeatureStore';
import { UpgradeButton } from '../../ui/components/UpgradeButton';
import * as FEATURE from '../../core/constants/featureConstants.ts';

export const VastuPreview: React.FC = () => {
    const theme = useTheme();
    const setVastuReportOpen = useVastuStore(s => s.setVastuReportOpen);
    const vastuReportOpen = useVastuStore(s => s.vastuReportOpen);
    const project = useSceneStore(s => s.project);
    const activeLayer = useSceneStore(s => s.activeLayer);
    const currentUser = useAuthStore(s => s.user);
    const storeProject = useAuthStore(s => s.projectBasicDetails);

    const { data: vastuResult, loading, runAnalysis } = useVastuAnalysis();
    const showNotification = useNotificationStore(s => s.showNotification);

    const featureStatusMap = useUserFeatureStore((s) => s.featureStatus);
    const isVastuEnabled = featureStatusMap[FEATURE.VASTHU_ANALYSICS]?.isEnabled ?? false;

    const hasMainDoor = useMemo(() => {
        const layer = getNormalizedLayer(activeLayer);
        if (!layer) return false;
        const holes = Object.values(layer.holes || {});
        return holes.some((h: any) =>
            h.is_maindoor === true ||
            h.properties?.label?.toLowerCase().includes('main door') ||
            h.name?.toLowerCase().includes('main door')
        );
    }, [activeLayer]);

    const handleCheckVastu = async () => {
        if (!storeProject) {
            showNotification('No project data available', 'error');
            return;
        }
        if (!hasMainDoor) {
            showNotification('Please mark a Main Door in your floor plan first!', 'warning');
        }
        const res = await runAnalysis(currentUser?.userId || 0, {
            ...storeProject,
            buildingLayoutJson: project
        });
        if (res) setVastuReportOpen(true);
    };

    return (
        <Box sx={{ p: 2, height: '100%', display: 'flex', flexDirection: 'column' }}>
            {loading && !vastuResult ? (
                <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, py: 6 }}>
                    <CircularProgress size={40} thickness={2} />
                    <Typography variant="body2" sx={{ fontWeight: 700, color: 'text.secondary' }}>Aligning Energy...</Typography>
                </Box>
            ) : !vastuResult ? (
                <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', justifyContent: 'center', gap: 2.5, py: 4, px: 2, border: '1.5px dashed divider', borderRadius: 2 }}>
                    <Box sx={{ p: 2, bgcolor: alpha(theme.palette.primary.main, 0.05), borderRadius: '50%' }}><AutoAwesomeIcon sx={{ fontSize: 40, color: 'primary.main' }} /></Box>
                    <Box>
                        <SubTitle subtitle="Vastu Intelligence" sx={{ fontWeight: 900, mb: 1 }} />
                        <SubLabel sublabel="AI-driven analysis based on floor plan geometry." sx={{ fontWeight: 600 }} />
                    </Box>
                    {!hasMainDoor && (
                        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', p: 1.5, bgcolor: alpha(theme.palette.warning.main, 0.08), borderRadius: 1.5 }}>
                            <WarningIcon sx={{ color: 'warning.main', fontSize: 18 }} /><Typography variant="caption" sx={{ fontWeight: 700 }}>No Main Door detected</Typography>
                        </Box>
                    )}
                    {!isVastuEnabled ? (
                        <UpgradeButton
                            fullWidth
                            sx={{ py: 1.5, borderRadius: 2 }}
                            onUpgradeClick={() => { }}
                        >
                            Upgrade to Unlock Vastu Intelligence
                        </UpgradeButton>
                    ) : (
                        <CommonButton name="Start Analysis" variant="contained" onClick={handleCheckVastu} fullWidth />
                    )}
                </Box>
            ) : (
                <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <VastuCard sx={{ textAlign: 'center', bgcolor: alpha(theme.palette.primary.main, 0.03), p: 4, mb: 1 }}>
                        <Typography variant="caption" sx={{ letterSpacing: '2px', fontWeight: 900, color: 'text.disabled', display: 'block', mb: 1 }}>VASTU SCORE</Typography>
                        <Typography variant="h2" sx={{ fontWeight: 900, color: 'primary.main', lineHeight: 1, mb: 4 }}>{vastuResult.vastu_scores?.final_score || 0}</Typography>

                        <Box sx={{ display: 'flex', borderTop: '1px solid #e2e8f0', pt: 3, gap: 2 }}>
                            <Box sx={{ flex: 1, textAlign: 'left' }}>
                                <SubLabel sublabel="Compliance" sx={{ fontSize: '10px', mb: 0.8, display: 'block' }} />
                                <Label label={vastuResult.vastu_scores?.rating || 'Fair'} sx={{ fontWeight: 900, fontSize: '13px', display: 'block' }} />
                            </Box>
                            <Box sx={{ width: '1px', bgcolor: '#e2e8f0' }} />
                            <Box sx={{ flex: 1, textAlign: 'left' }}>
                                <SubLabel sublabel="Entrance" sx={{ fontSize: '10px', mb: 0.8, display: 'block' }} />
                                <Label label={vastuResult.summary?.main_entrance_details?.true_direction || 'Detecting'} sx={{ fontWeight: 900, fontSize: '13px', display: 'block' }} />
                            </Box>
                        </Box>
                    </VastuCard>
                    <Box sx={{ mt: 'auto', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                        <CommonButton name="View Full Report" variant="contained" endIcon={<ArrowForwardIcon />} onClick={() => setVastuReportOpen(true)} />
                        <CommonButton name="Re-Analyze" variant="text" startIcon={<RefreshIcon />} onClick={handleCheckVastu} />
                    </Box>
                </Box>
            )}
            <VastuCheckDialog
                open={vastuReportOpen}
                onClose={() => setVastuReportOpen(false)}
            />
        </Box>
    );
};

const NavItem = ({ label, id, icon, active, onClick }: { label: string, id: string, icon: any, active: string, onClick: (id: string) => void }) => {
    const isActive = active === id;
    return (
        <CommonButton
            name={label}
            variant="text"
            fullWidth
            startIcon={React.createElement(icon, { sx: { fontSize: 20, color: isActive ? '#00A99D' : '#94a3b8' } })}
            onClick={() => { onClick(id); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }}
            sx={{
                justifyContent: 'flex-start', px: 3, py: 1.8, borderRadius: '0 40px 40px 0', mb: 0.5,
                width: 'calc(100% - 24px)',
                bgcolor: isActive ? alpha('#00A99D', 0.1) : 'transparent',
                color: isActive ? '#00A99D' : '#64748b',
                fontWeight: isActive ? 900 : 700,
                fontSize: '14px',
                '&:hover': { bgcolor: isActive ? alpha('#00A99D', 0.15) : alpha('#f1f5f9', 0.8) }
            }}
        />
    );
};

export const VastuReportContent = ({ data, onClose, onRetry, floorPlanData }: { data: VastuReportData, onClose: () => void, onRetry?: () => void, floorPlanData?: any }) => {
    const showNotification = useNotificationStore(s => s.showNotification);
    const [activeSection, setActiveSection] = useState('overview');
    const [selectedRoom, setSelectedRoom] = useState<RoomData | null>(null);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [isDownloading, setIsDownloading] = useState(false);
    const pdfReportRef = useRef<HTMLDivElement | null>(null);
    const pdfContainerRef = useRef<HTMLDivElement | null>(null);

    if (!data || !data.vastu_scores) {
        return (
            <Box sx={{ p: 10, textAlign: 'center', height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3 }}>
                <WarningIcon sx={{ fontSize: 60, color: 'warning.main', opacity: 0.5 }} />
                <Typography variant="h5" fontWeight={900}>Invalid Report Structure</Typography>
                <Typography color="text.secondary">The analysis returned incomplete data. Please try re-analyzing the floor plan.</Typography>
                <CommonButton name="Retry Analysis" variant="contained" onClick={onRetry} />
                <CommonButton name="Close" variant="text" onClick={onClose} />
            </Box>
        );
    }

    const sections = useMemo(() => [
        { id: 'overview', label: 'Overview', icon: DashboardIcon },
        { id: 'scores', label: 'Score Breakdown', icon: SpeedIcon },
        { id: 'entrance', label: 'Entrance', icon: MeetingRoomIcon },
        { id: 'rooms', label: 'Rooms Analysis', icon: ChairIcon },
        { id: 'brahmasthan', label: 'Brahmasthan', icon: GridViewIcon },
        { id: 'elements', label: 'Elements', icon: WaterDropIcon },
        { id: 'recommendations', label: 'Recommendations', icon: RecommendIcon },
    ], []);

    const handleDownloadPDF = async () => {
        if (!pdfReportRef.current || isDownloading) return;
        setIsDownloading(true);
        try {
            if (pdfContainerRef.current) pdfContainerRef.current.style.display = 'block';
            const pages = Array.from(pdfReportRef.current?.getElementsByClassName('vastu-pdf-page') || []) as HTMLElement[];
            const pdf = new jsPDF('p', 'mm', 'a4');
            for (let i = 0; i < pages.length; i++) {
                const canvas = await htmlToImage.toCanvas(pages[i], { pixelRatio: 2, backgroundColor: '#ffffff' });
                const imgData = canvas.toDataURL('image/jpeg', 0.95);
                if (i > 0) pdf.addPage();
                pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
            }
            pdf.save(`Vastu_Report_${data?.input_summary?.project_name || 'Project'}.pdf`);
            showNotification("Report Exported!", "success");
        } catch (err) { showNotification("Export Failed.", "error"); }
        finally { if (pdfContainerRef.current) pdfContainerRef.current.style.display = 'none'; setIsDownloading(false); }
    };

    const Sidebar = (
        <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', bgcolor: 'white', borderRight: '1px solid #f1f5f9', overflowX: 'hidden' }}>
            <Box sx={{ p: 4, pb: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
                    <Box sx={{ width: 40, height: 40, borderRadius: '50%', bgcolor: '#00A99D', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900 }}>VI</Box>
                    <Box>
                        <SubTitle subtitle="Vastu" sx={{ mb: 0, fontSize: '14px', lineHeight: 1.1 }} />
                        <SubLabel sublabel="INTELLIGENCE" sx={{ color: '#00A99D', letterSpacing: '0.5px' }} />
                    </Box>
                </Box>
                <SubLabel sublabel="REPORT SECTIONS" sx={{ mt: 4, display: 'block', letterSpacing: '1px' }} />
            </Box>

            <Box sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', mt: 2, display: 'flex', flexDirection: 'column' }}>
                {sections.map((s: any) => <NavItem key={s.id} {...s} active={activeSection} onClick={setActiveSection} />)}
            </Box>

            <Box sx={{ p: 3, borderTop: '1px solid #f1f5f9' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 3, py: 1.5, bgcolor: '#E7F9F0', borderRadius: '16px', width: '100%', border: '1px solid #D1F2E1' }}>
                    <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: '#10b981', boxShadow: '0 0 0 3px rgba(16, 185, 129, 0.15)' }} />
                    <Box>
                        <SubLabel sublabel="STATUS" sx={{ color: '#14532d' }} />
                        <Label label="Analysis Complete" sx={{ color: '#059669', fontSize: '13px' }} />
                    </Box>
                </Box>
            </Box>
        </Box>
    );

    return (
        <Box sx={{ display: 'flex', height: '100vh', width: '100%', bgcolor: '#fbfcfd' }}>
            <Box component="nav" sx={{ width: 340, display: { xs: 'none', md: 'block' } }}>{Sidebar}</Box>
            <Drawer variant="temporary" open={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} sx={{ display: { xs: 'block', md: 'none' }, '& .MuiDrawer-paper': { width: 340, border: 'none' } }}>{Sidebar}</Drawer>
            <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <Box sx={{
                    height: 100, px: 6, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    borderBottom: '1px solid #f1f5f9', bgcolor: 'white', zIndex: 10
                }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <Box>
                            <Typography sx={{ color: '#00A99D', fontWeight: 900, fontSize: '13px', mb: 0.5 }}>Report Viewer</Typography>
                            <Typography sx={{ fontWeight: 800, fontSize: '1.25rem', color: '#1e293b' }}>
                                {data?.input_summary?.project_name || 'Vastu Project'}
                            </Typography>
                        </Box>
                    </Box>
                    <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                        <CommonButton
                            variant="outlined"
                            startIcon={<RefreshIcon sx={{ fontSize: '20px !important' }} />}
                            onClick={onRetry}
                            name="Retry"
                            sx={{
                                borderRadius: '40px',
                                border: '1.5px solid #00A99D',
                                color: '#00A99D',
                                px: 4,
                                py: 1,
                                fontWeight: 800,
                                textTransform: 'none',
                                '&:hover': { bgcolor: alpha('#00A99D', 0.05), border: '1.5px solid #00A99D' }
                            }}
                        />
                        <IconButton
                            onClick={onClose}
                            sx={{
                                width: 44,
                                height: 44,
                                bgcolor: '#f8fafc',
                                border: '1px solid #f1f5f9',
                                borderRadius: '50%',
                                color: '#64748b',
                                '&:hover': { bgcolor: '#f1f5f9' }
                            }}
                        >
                            <CloseIcon sx={{ fontSize: '20px' }} />
                        </IconButton>
                    </Box>
                </Box>
                <Box sx={{ flex: 1, overflowY: 'auto', p: { xs: 3, md: 8 } }}>
                    <Box sx={{ maxWidth: 1240, mx: 'auto' }}>
                        <ModernReportHeader data={data} />

                        <VastuSection id="overview" title="Executive Overview" label="QUICK STATS">
                            <ExecutiveOverview data={data} />
                            <VastuVisualEngine data={data} _floorPlanData={floorPlanData} />
                        </VastuSection>

                        <VastuSection id="scores" title="Energy Metrics" label="QUANTIFIED">
                            <ModernScoreBreakdown scores={data.vastu_scores} />
                        </VastuSection>

                        <VastuSection id="entrance" title="Main Entrance" label="CRITICAL">
                            <MainEntranceAnalysis
                                details={data?.summary?.main_entrance_details || {}}
                                score={data?.vastu_scores?.entrance_score || 0}
                            />
                        </VastuSection>

                        <VastuSection id="rooms" title="Rooms Analysis" label="BY CATEGORY">
                            <ModernRoomsTable rooms={data?.rooms_analysis || []} onSelectRoom={setSelectedRoom} />
                        </VastuSection>

                        <VastuSection id="brahmasthan" title="Center Point" label="VITALITY">
                            {data?.summary?.energy_flow_analysis ? (
                                <BrahmasthanCard data={data.summary.energy_flow_analysis.brahmasthan_empty} />
                            ) : <Typography sx={{ p: 4, bgcolor: '#f8fafc', borderRadius: 2, color: 'text.secondary', border: '1px dashed divider' }}>Brahmasthan analysis data unavailable in current report.</Typography>}
                        </VastuSection>

                        <VastuSection id="elements" title="Elements" label="STATISTICAL">
                            {data?.summary?.element_analysis ? (
                                <ModernElementalBalance elements={data.summary.element_analysis} />
                            ) : <Typography sx={{ p: 4, bgcolor: '#f8fafc', borderRadius: 2, color: 'text.secondary', border: '1px dashed divider' }}>Elemental balance analysis unavailable.</Typography>}
                        </VastuSection>

                        <VastuSection id="recommendations" title="Recommendations" label="EXPERT ADVICE">
                            <ModernRecommendations items={data?.recommendations || []} onDownload={handleDownloadPDF} isDownloading={isDownloading} />
                        </VastuSection>
                    </Box>
                </Box>
            </Box>
            {selectedRoom && <RoomDetailModal room={selectedRoom} onClose={() => setSelectedRoom(null)} />}
            <div ref={pdfContainerRef} style={{ display: 'none', position: 'absolute', left: '-9999px', width: '794px' }}><VastuPDFReport data={data} _floorPlanData={floorPlanData} reportRef={pdfReportRef} /></div>
        </Box>
    );
};

export const VastuCheckDialog: React.FC<{ open: boolean, onClose: () => void }> = ({ open, onClose }) => {
    const activeLayer = useSceneStore(s => s.activeLayer);
    const currentUser = useAuthStore(s => s.user);
    const storeProject = useAuthStore(s => s.projectBasicDetails);

    const { data: vastuResult, loading: isLoading, runAnalysis } = useVastuAnalysis();
    const [hasAttempted, setHasAttempted] = useState(false);

    useEffect(() => {
        if (open && !vastuResult && !isLoading && !hasAttempted) {
            handleCheckVastu();
            setHasAttempted(true);
        }
    }, [open, vastuResult, isLoading, hasAttempted]);

    const handleCheckVastu = async () => {
        if (!activeLayer || !storeProject) return;
        await runAnalysis(currentUser?.userId || 0, {
            ...storeProject,
            buildingLayoutJson: activeLayer
        });
    };

    return (
        <Dialog
            open={open}
            onClose={onClose}
            fullScreen
            disableEnforceFocus
        >
            <Box sx={{ height: '100vh', width: '100vw', bgcolor: '#fbfcfd' }}>
                {isLoading && !vastuResult ? (
                    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 3 }}>
                        <CircularProgress size={80} thickness={2} />
                        <Box sx={{ textAlign: 'center' }}><Typography variant="h5" fontWeight={900}>Analyzing Floor Plan...</Typography><Label label="Consulting Vastu Intelligence Engine" /></Box>
                    </Box>
                ) : vastuResult ? (
                    <VastuReportContent data={vastuResult} onClose={onClose} onRetry={handleCheckVastu} floorPlanData={activeLayer} />
                ) : (
                    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', p: 4, position: 'relative' }}>
                        <IconButton onClick={onClose} sx={{ position: 'absolute', top: 20, right: 20 }}><CloseIcon /></IconButton>
                        <Typography variant="h4" fontWeight={900}>Analysis Failed</Typography>
                        <Typography color="text.secondary" sx={{ mt: 2, mb: 4 }}>Please ensure your floor plan is valid and try again.</Typography>
                        <CommonButton name="Retry" variant="contained" onClick={handleCheckVastu} />
                    </Box>
                )}
            </Box>
        </Dialog>
    );
};
