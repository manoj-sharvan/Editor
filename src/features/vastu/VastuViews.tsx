import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
    Box, Typography, Paper, alpha, Grid, 
    Drawer, useMediaQuery, useTheme, CircularProgress
} from '@mui/material';
import {
    Close as CloseIcon, AutoAwesome as AutoAwesomeIcon, Menu as MenuIcon,
    Refresh as RefreshIcon, Dashboard as DashboardIcon, Speed as SpeedIcon,
    MeetingRoom as MeetingRoomIcon, Chair as ChairIcon, GridView as GridViewIcon,
    WaterDrop as WaterDropIcon, Recommend as RecommendIcon, Map as MapIcon,
    ArrowForward as ArrowForwardIcon, Warning as WarningIcon
} from '@mui/icons-material';
import * as htmlToImage from 'html-to-image';
import { jsPDF } from 'jspdf';

import { useSceneStore } from '../../store/sceneStore';
import { useAuthStore } from '../../store/authStore';
import { useVastuStore } from '../../store/vastuStore';
import { useNotificationStore } from '../../store/notificationStore';

import vastuService, { type VastuCheckPayload } from '../../services/vastuService';
import { VastuPDFReport } from './VastuPDFReport';
import { 
    type VastuReportData, type RoomData 
} from './vastuUtils';

import {
    ModernReportHeader, ExecutiveOverview, ModernScoreBreakdown, 
    MainEntranceAnalysis, ModernRoomsTable, ModernElementalBalance,
    ModernRecommendations, ReportSection, BrahmasthanCard, RoomDetailModal,
    VastuVisualEngine
} from './VastuComponents';

import CommonButton from '../../components/CommonButton';
import CommonDialog from '../../components/CommonDialog';
import CommonIconButton from '../../components/CommonIconButton';
import Label from '../../components/CommonLabel';
import SubLabel from '../../components/CommonSubLabel';
import SubTitle from '../../components/CommonSubTitle';

// ============================================
// 1. VASTU PREVIEW CARD (Sidebar)
// ============================================
export const VastuPreview: React.FC = () => {
    const theme = useTheme();
    const setVastuReportOpen = useVastuStore(s => s.setVastuReportOpen);
    const vastuReportOpen = useVastuStore(s => s.vastuReportOpen);
    const activeLayer = useSceneStore(s => s.activeLayer);
    const currentUser = useAuthStore(s => s.user);
    const storeProject = useAuthStore(s => s.projectBasicDetails);
    
    const { data: vastuResult, loading, setData, setLoading, setError } = useVastuStore();
    const showNotification = useNotificationStore(s => s.showNotification);

    const hasMainDoor = useMemo(() => {
        if (!activeLayer) return false;
        const holes = Object.values(activeLayer.holes || {});
        return holes.some((h: any) => h.is_maindoor === true || h.name?.toLowerCase().includes('main door'));
    }, [activeLayer]);

    const handleCheckVastu = async () => {
        if (!activeLayer || !storeProject) return;
        setLoading(true);
        try {
            const payload: VastuCheckPayload = {
                userId: currentUser?.userId || 0,
                latitude: Math.round(parseFloat((storeProject as any)?.latitude || (storeProject as any)?.Latitude) || 12),
                longitude: Math.round(parseFloat((storeProject as any)?.longitude || (storeProject as any)?.Longitude) || 77),
                projectBasicDetails: {
                    ...storeProject,
                    buildingLayoutJson: JSON.stringify(activeLayer),
                } as any
            };
            const response = await vastuService.checkVastuService(payload);
            // Handle various response wrappers (flat, data, Data, or response field)
            const finalData = response?.data || response?.Data || response?.response || response;
            setData(finalData);
            setVastuReportOpen(true);
            showNotification("Vastu analysis complete!", "success");
        } catch (error: any) {
            setError(error?.message || 'Failed to analyze floor plan');
            showNotification(error?.message || 'Failed to analyze floor plan', 'error');
        } finally { setLoading(false); }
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
                    <CommonButton name="Start Analysis" variant="contained" onClick={handleCheckVastu} width="100%" />
                </Box>
            ) : (
                <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <Paper elevation={0} sx={{ p: 3, textAlign: 'center', borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, 0.03), border: '1.5px solid', borderColor: alpha(theme.palette.primary.main, 0.1) }}>
                        <Typography variant="caption" sx={{ letterSpacing: '2px', fontWeight: 900, color: 'text.disabled' }}>VASTU SCORE</Typography>
                        <Typography variant="h2" sx={{ fontWeight: 900, color: 'primary.main', lineHeight: 1, mt: 1 }}>{vastuResult.vastu_scores?.final_score || 0}</Typography>
                    </Paper>
                    <Grid container spacing={1.5}>
                        <Grid size={{ xs: 6 }}><Box sx={{ p: 2, bgcolor: 'white', border: '1px solid divider', borderRadius: 2 }}><SubLabel sublabel="Compliance" /><Label label={vastuResult.vastu_scores?.rating || 'Fair'} sx={{ fontWeight: 900 }} /></Box></Grid>
                        <Grid size={{ xs: 6 }}><Box sx={{ p: 2, bgcolor: 'white', border: '1px solid divider', borderRadius: 2 }}><SubLabel sublabel="Entrance" /><Label label={vastuResult.rooms_analysis?.[0]?.true_direction || 'Det.'} sx={{ fontWeight: 900 }} /></Box></Grid>
                    </Grid>
                    <Box sx={{ mt: 'auto', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                        <CommonButton name="View Full Report" variant="contained" endIcon={<ArrowForwardIcon />} onClick={() => setVastuReportOpen(true)} width="100%" />
                        <CommonButton name="Re-Analyze" variant="text" startIcon={<RefreshIcon />} onClick={handleCheckVastu} width="100%" color="inherit" />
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

// ============================================
// 2. VASTU REPORT VIEW (Content)
// ============================================
const NavItem = ({ label, id, icon: Icon, active, onClick }: any) => {
    const isActive = active === id;
    return (
        <Box sx={{ position: 'relative', width: '100%' }}>
            {isActive && <Box sx={{ position: 'absolute', left: -24, top: '20%', bottom: '20%', width: 4, bgcolor: 'primary.main', borderRadius: '0 4px 4px 0' }} />}
            <CommonButton onClick={() => { onClick(id); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }} fullWidth startIcon={<Icon sx={{ fontSize: 20 }} />}
                name={label}
                sx={{ justifyContent: 'flex-start', px: 3, py: 1.5, mb: 0.5, borderRadius: 3, textTransform: 'none', color: isActive ? 'primary.main' : '#64748b', bgcolor: isActive ? alpha('#3b82f6', 0.08) : 'transparent', fontWeight: isActive ? 900 : 700 }}
             />
        </Box>
    );
};

export const VastuReportContent = ({ data, onClose, onRetry, floorPlanData }: { data: VastuReportData, onClose: () => void, onRetry?: () => void, floorPlanData?: any }) => {
    const showNotification = useNotificationStore(s => s.showNotification);
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('md'));
    const [activeSection, setActiveSection] = useState('overview');
    const [selectedRoom, setSelectedRoom] = useState<RoomData | null>(null);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [isDownloading, setIsDownloading] = useState(false);
    const pdfReportRef = useRef<HTMLDivElement | null>(null);
    const pdfContainerRef = useRef<HTMLDivElement | null>(null);

    // ADD THIS PROTECTION BLOCK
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
        { id: 'visual', label: 'Validation', icon: MapIcon },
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
        <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', bgcolor: 'white', borderRight: '1px solid #f1f5f9', p: 3 }}>
            <Box sx={{ px: 2, pb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Box sx={{ width: 40, height: 40, borderRadius: '50%', bgcolor: 'primary.main', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900 }}>VI</Box>
                    <Box><Typography variant="body2" fontWeight={800}>Vastu</Typography><Typography variant="caption" fontWeight={900} color="primary">INTELLIGENCE</Typography></Box>
                </Box>
                {isMobile && <CommonIconButton onClick={() => setIsSidebarOpen(false)}><CloseIcon /></CommonIconButton>}
            </Box>
            <Box sx={{ flex: 1, px: 2, overflowY: 'auto' }}>
                {sections.map(s => <NavItem key={s.id} {...s} active={activeSection} onClick={(id: string) => { setActiveSection(id); if (isMobile) setIsSidebarOpen(false); }} />)}
            </Box>
        </Box>
    );

    return (
        <Box sx={{ display: 'flex', height: '100vh', width: '100%', bgcolor: '#fbfcfd' }}>
            <Box component="nav" sx={{ width: 340, display: { xs: 'none', md: 'block' } }}>{Sidebar}</Box>
            <Drawer variant="temporary" open={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} sx={{ display: { xs: 'block', md: 'none' }, '& .MuiDrawer-paper': { width: 340, border: 'none' } }}>{Sidebar}</Drawer>
            <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <Paper elevation={0} sx={{ height: 100, px: 6, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', bgcolor: 'white', zIndex: 10 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        {isMobile && <CommonIconButton onClick={() => setIsSidebarOpen(true)}><MenuIcon /></CommonIconButton>}
                        <Box><Typography variant="subtitle2" fontWeight={800}>Report Viewer</Typography><Typography variant="caption" fontWeight={600} color="text.secondary">{data?.input_summary?.project_name || 'Project Analysis'}</Typography></Box>
                    </Box>
                    <Box sx={{ display: 'flex', gap: 2 }}>
                        {onRetry && <CommonButton variant="outlined" startIcon={<RefreshIcon />} onClick={onRetry} name="Retry" sx={{ borderRadius: 2 }} />}
                        <CommonIconButton onClick={onClose} sx={{ width: 48, height: 48, border: '1.5px solid #e2e8f0', borderRadius: '40px' }}><CloseIcon /></CommonIconButton>
                    </Box>
                </Paper>
                <Box sx={{ flex: 1, overflowY: 'auto', p: { xs: 3, md: 8 } }}>
                    <Box sx={{ maxWidth: 1240, mx: 'auto' }}>
                        <ModernReportHeader data={data} />
                        
                        <ReportSection id="overview" title="Executive Overview" label="QUICK STATS">
                            <ExecutiveOverview data={data} />
                            <VastuVisualEngine data={data} _floorPlanData={floorPlanData} />
                        </ReportSection>

                        <ReportSection id="scores" title="Energy Metrics" label="QUANTIFIED">
                            <ModernScoreBreakdown scores={data.vastu_scores} />
                        </ReportSection>

                        <ReportSection id="entrance" title="Main Entrance" label="CRITICAL">
                            <MainEntranceAnalysis 
                                details={data?.summary?.main_entrance_details || {}} 
                                score={data?.vastu_scores?.entrance_score || 0} 
                            />
                        </ReportSection>

                        <ReportSection id="rooms" title="Rooms Analysis" label="BY CATEGORY">
                            <ModernRoomsTable rooms={data?.rooms_analysis || []} onSelectRoom={setSelectedRoom} />
                        </ReportSection>

                        <ReportSection id="brahmasthan" title="Center Point" label="VITALITY">
                            {data?.summary?.energy_flow_analysis ? (
                                <BrahmasthanCard data={data.summary.energy_flow_analysis.brahmasthan_empty} />
                            ) : <Typography sx={{ p: 4, bgcolor: '#f8fafc', borderRadius: 2, color: 'text.secondary', border: '1px dashed divider' }}>Brahmasthan analysis data unavailable in current report.</Typography>}
                        </ReportSection>

                        <ReportSection id="elements" title="Elements" label="STATISTICAL">
                            {data?.summary?.element_analysis ? (
                                <ModernElementalBalance elements={data.summary.element_analysis} />
                            ) : <Typography sx={{ p: 4, bgcolor: '#f8fafc', borderRadius: 2, color: 'text.secondary', border: '1px dashed divider' }}>Elemental balance analysis unavailable.</Typography>}
                        </ReportSection>

                        <ReportSection id="recommendations" title="Remediation" label="EXPERT ADVICE">
                            <ModernRecommendations items={data?.recommendations || []} onDownload={handleDownloadPDF} isDownloading={isDownloading} />
                        </ReportSection>
                    </Box>
                </Box>
            </Box>
            {selectedRoom && <RoomDetailModal room={selectedRoom} onClose={() => setSelectedRoom(null)} />}
            <div ref={pdfContainerRef} style={{ display: 'none', position: 'absolute', left: '-9999px', width: '794px' }}><VastuPDFReport data={data} _floorPlanData={floorPlanData} reportRef={pdfReportRef} /></div>
        </Box>
    );
};

// ============================================
// 3. VASTU CHECK DIALOG (Wrapper)
// ============================================
export const VastuCheckDialog: React.FC<{ open: boolean, onClose: () => void }> = ({ open, onClose }) => {
    const activeLayer = useSceneStore(s => s.activeLayer);
    const currentUser = useAuthStore(s => s.user);
    const storeProject = useAuthStore(s => s.projectBasicDetails);
    const { data: vastuResult, loading: isLoading, setData, setLoading, setError } = useVastuStore();
    const showNotification = useNotificationStore(s => s.showNotification);
    const [hasAttempted, setHasAttempted] = useState(false);

    useEffect(() => {
        if (open && !vastuResult && !isLoading && !hasAttempted) {
            handleCheckVastu();
            setHasAttempted(true);
        }
    }, [open, vastuResult, isLoading, hasAttempted]);

    const handleCheckVastu = async () => {
        if (!activeLayer || !storeProject) return;
        setLoading(true);
        try {
            const payload: VastuCheckPayload = {
                userId: currentUser?.userId || 0,
                latitude: Math.round(parseFloat((storeProject as any)?.latitude || (storeProject as any)?.Latitude) || 12.9716),
                longitude: Math.round(parseFloat((storeProject as any)?.longitude || (storeProject as any)?.Longitude) || 77.5946),
                projectBasicDetails: {
                    ...storeProject,
                    buildingLayoutJson: JSON.stringify(activeLayer),
                } as any
            };
            const response = await vastuService.checkVastuService(payload);
            const finalData = response?.data || response;
            setData(finalData);
            showNotification("Vastu analysis complete!", "success");
        } catch (error: any) {
            setError(error?.message || 'Failed to analyze floor plan');
            showNotification(error?.message || 'Failed to analyze floor plan', 'error');
        } finally { setLoading(false); }
    };

    return (
        <CommonDialog 
            show={open} 
            onHide={onClose} 
            header="Vastu Intelligence Analysis"
            fullScreen
            contentNode={
                isLoading && !vastuResult ? (
                    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 3 }}>
                        <CircularProgress size={80} thickness={2} />
                        <Box sx={{ textAlign: 'center' }}><Typography variant="h5" fontWeight={900}>Analyzing Floor Plan...</Typography><Label label="Consulting Vastu Intelligence Engine" /></Box>
                    </Box>
                ) : vastuResult ? (
                    <VastuReportContent data={vastuResult} onClose={onClose} onRetry={handleCheckVastu} floorPlanData={activeLayer} />
                ) : (
                    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', p: 4 }}>
                        <Typography variant="h4" fontWeight={900}>Analysis Failed</Typography>
                        <Typography color="text.secondary" sx={{ mt: 2, mb: 4 }}>Please ensure your floor plan is valid and try again.</Typography>
                        <CommonButton name="Retry" variant="contained" onClick={handleCheckVastu} />
                    </Box>
                )
            }
        />
    );
};
