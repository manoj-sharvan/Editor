
import React, { useEffect, useState, useMemo } from 'react';
import {
    Box,
    Grid,
    Paper,
    Divider,
    CircularProgress,
    Stack,
    Select,
    MenuItem,
    FormControl
} from '@mui/material';
import { useCostEstimationStore } from '../../../store/costEstimationStore';
import { useNotificationStore } from '../../../store/notificationStore';
import CommonIconButton from '../../../components/CommonIconButton';
import CommonButton from '../../../components/CommonButton';
import CommonDialog from '../../../components/CommonDialog';
import CommonChip from '../../../components/CommonChip';
import CommonTooltipWrapper from '../../../components/CommonTooltipWrapper';
import Label from '../../../components/CommonLabel';
import SubLabel from '../../../components/CommonSubLabel';
import SubTitle from '../../../components/CommonSubTitle';
import CostLayout from '../CostLayout';
import {
    MdTimeline,
    MdTrendingUp,
    MdTrendingDown,

    MdErrorOutline,
    MdAttachMoney,
    MdInsights,
    MdAccessTime,
    MdShare,
    MdContentCopy,
    MdEmail,
    MdClose,
    MdLink,
    MdHistory,
    MdFileDownload,
    MdRefresh
} from 'react-icons/md';
import { FaWhatsapp, FaLinkedin, FaFacebook, FaTelegram, FaTwitter, FaMicrosoft } from 'react-icons/fa';
import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip as RechartsTooltip,
    ResponsiveContainer,
    ReferenceDot
} from 'recharts';
import type { ProjectHistoryItem } from '../../../services/costEstimationService';
import { getProjectVersionDetailsService } from '../../../services/costEstimationService';

// Inline helper: fetch a blob URL and return a local object URL
const fetchBlobUrl = async (url: string): Promise<string> => {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`fetchBlobUrl failed: ${resp.status}`);
    const blob = await resp.blob();
    return URL.createObjectURL(blob);
};

// --- Type Definitions ---
interface AnalyzedHistoryItem extends ProjectHistoryItem {
    delta_cost: number;
    delta_percent: number;
    trend_label: 'Scope Expansion' | 'Value Engineering' | 'Specification Upgrade' | 'Budget Reduction' | 'Minor Adjustment' | 'Initial';
    trend_color: string;
}

// --- Helper Functions ---
const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0
    }).format(val);
};

const formatDate = (dateString: string) => {
    try {
        const date = new Date(dateString);
        return new Intl.DateTimeFormat('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }).format(date);
    } catch {
        return dateString;
    }
};

const determineBusinessDirection = (percentChange: number): { label: string, color: string } => {
    if (percentChange === 0) return { label: 'Initial / Unchanged', color: '#757575' };
    if (percentChange <= -5) return { label: 'Value Engineering', color: '#2e7d32' };
    if (percentChange >= 8) return { label: 'Scope Expansion', color: '#d32f2f' };
    if (Math.abs(percentChange) < 2) return { label: 'Minor Adjustment', color: '#f57c00' };
    if (percentChange > 0) return { label: 'Specification Upgrade', color: '#1976d2' };
    if (percentChange < 0) return { label: 'Budget Reduction', color: '#388e3c' };
    return { label: 'Update', color: '#757575' };
};

// --- Components ---

const HistoryKPIBar: React.FC<{ history: AnalyzedHistoryItem[] }> = ({ history }) => {
    if (!history || history.length === 0) return null;
    const first = history[0];
    const latest = history[history.length - 1];
    const totalDelta = latest.total_cost - first.total_cost;
    const totalPercent = first.total_cost ? (totalDelta / first.total_cost) * 100 : 0;

    const kpiCards = [
        { label: 'First Estimate', value: formatCurrency(first.total_cost), icon: <MdAccessTime />, color: '#1565c0' },
        { label: 'Latest Estimate', value: formatCurrency(latest.total_cost), icon: <MdAttachMoney />, color: '#2e7d32' },
        {
            label: 'Net Change',
            value: `${totalDelta > 0 ? '+' : ''}${formatCurrency(totalDelta)}`,
            sub: `${totalPercent.toFixed(1)}%`,
            icon: totalDelta > 0 ? <MdTrendingUp /> : <MdTrendingDown />,
            color: totalDelta > 0 ? '#d32f2f' : '#2e7d32'
        },
        { label: 'Revisions', value: history.length.toString(), icon: <MdInsights />, color: '#6a1b9a' }
    ];

    return (
        <Grid container spacing={2} sx={{ mb: 3 }}>
            {kpiCards.map((kpi, idx) => (
                <Grid size={{ xs: 6, md: 3 }} key={idx}>
                    <Paper
                        elevation={0}
                        sx={{
                            p: 2,
                            border: '1px solid #e0e0e0',
                            borderRadius: 2,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 2,
                            background: 'linear-gradient(145deg, #ffffff, #f5f5f5)'
                        }}
                    >
                        <Box sx={{ p: 1.5, borderRadius: '50%', bgcolor: `${kpi.color}15`, color: kpi.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {kpi.icon}
                        </Box>
                        <Box>
                            <SubLabel sublabel={kpi.label} sx={{ color: 'text.secondary', display: 'block' }} />
                            <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
                                <SubTitle subtitle={kpi.value} sx={{ fontWeight: 'bold', m: 0 }} />
                                {kpi.sub && <Label label={`(${kpi.sub})`} sx={{ color: kpi.color, fontWeight: 'bold' }} />}
                            </Box>
                        </Box>
                    </Paper>
                </Grid>
            ))}
        </Grid>
    );
};

const TimelineItem: React.FC<{ item: AnalyzedHistoryItem, isSelected: boolean, onClick: () => void }> = ({ item, isSelected, onClick }) => (
    <Paper
        elevation={isSelected ? 3 : 0}
        onClick={onClick}
        sx={{
            p: 2, mb: 2, border: isSelected ? '2px solid #29B0A1' : '1px solid #e0e0e0', borderRadius: 2, cursor: 'pointer', transition: 'all 0.2s',
            '&:hover': { borderColor: '#29B0A1', boxShadow: 2, transform: 'translateX(4px)' }, position: 'relative', overflow: 'hidden'
        }}
    >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1 }}>
            <CommonChip label={item.version_label} size="small" sx={{ fontWeight: 'bold', bgcolor: isSelected ? '#29B0A1' : 'transparent', color: isSelected ? 'white' : '#29B0A1', border: `1px solid ${isSelected ? 'transparent' : '#29B0A1'}` }} />
            <SubLabel sublabel={formatDate(item.created_at).split(',')[0]} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }} />
        </Box>
        <SubTitle subtitle={formatCurrency(item.total_cost)} sx={{ fontWeight: 800, color: '#1e293b', m: 0 }} />
        {item.delta_cost !== 0 && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                <CommonChip label={`${item.delta_cost > 0 ? '+' : ''}${formatCurrency(item.delta_cost)}`} size="small" sx={{ height: 20, fontSize: '0.7rem', bgcolor: item.delta_cost > 0 ? '#ffebee' : '#e8f5e9', color: item.delta_cost > 0 ? '#c62828' : '#2e7d32', fontWeight: 700 }} />
                <SubLabel sublabel={`${item.delta_percent > 0 ? '+' : ''}${item.delta_percent.toFixed(1)}%`} sx={{ fontWeight: 800, color: item.trend_color }} />
            </Box>
        )}
        <Box sx={{ mt: 1.5 }}>
            <CommonChip label={item.trend_label} size="small" sx={{ fontSize: '0.65rem', height: 20, bgcolor: `${item.trend_color}15`, color: item.trend_color, fontWeight: 800, border: '1px solid', borderColor: `${item.trend_color}30` }} />
        </Box>
    </Paper>
);

const HistoryDetailPanel: React.FC<{
    item: AnalyzedHistoryItem,
    allVersions: AnalyzedHistoryItem[],
    onSelectVersion: (id: string) => void,
    onDownload: () => void,
    onShare: () => void,
    isFetching: boolean,
    isSharing: boolean
}> = ({ item, allVersions, onSelectVersion, onDownload, onShare, isFetching, isSharing }) => (
    <Box sx={{ p: 2 }}>
        <CostLayout title="VERSION DETAILS" icon={<MdHistory size={20} />}>
            <Stack spacing={2.5} sx={{ mt: 1 }}>
                <Box>
                    <SubLabel sublabel="SELECTED VERSION" sx={{ color: '#64748b', letterSpacing: 1.2, display: 'block', fontSize: '10px', fontWeight: 900, mb: 1 }} />
                    <FormControl fullWidth size="small" variant="outlined">
                        <Select
                            value={item.created_at}
                            onChange={(e) => onSelectVersion(e.target.value)}
                            sx={{ fontWeight: 800, color: '#29B0A1', fontSize: '1rem', bgcolor: '#f8fafc', borderRadius: 2, '& .MuiOutlinedInput-notchedOutline': { borderColor: '#e2e8f0' }, '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#29B0A1' }, '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#29B0A1' } }}
                        >
                            {[...allVersions].reverse().map((ver) => <MenuItem key={ver.created_at} value={ver.created_at}>{ver.version_label}</MenuItem>)}
                        </Select>
                    </FormControl>
                    <SubLabel sublabel={`Generated on ${formatDate(item.created_at)}`} sx={{ color: '#94a3b8', display: 'block', mt: 1, fontSize: '11px' }} />
                </Box>
                <Divider />
                <Box>
                    <SubLabel sublabel="ESTIMATED TOTAL" sx={{ color: '#64748b', display: 'block', mb: 0.5, fontWeight: 900, fontSize: '10px' }} />
                    <SubTitle subtitle={formatCurrency(item.total_cost)} sx={{ fontWeight: 900, color: '#1e293b', m: 0, fontSize: '2rem' }} />
                </Box>
                <Divider />
                {(item.report_link || item.version) ? (
                    <Box sx={{ p: 2, bgcolor: '#f8fafc', borderRadius: 3, border: '1px solid #e2e8f0' }}>
                        <SubLabel sublabel="AVAILABLE REPORT" sx={{ display: 'block', mb: 2, fontWeight: 900, color: '#64748b', fontSize: '10px' }} />
                        <Stack spacing={2}>
                            <CommonButton name={isFetching ? 'Fetching...' : 'DOWNLOAD PDF'} variant="contained" onClick={onDownload} disabled={isFetching} fullWidth startIcon={<MdFileDownload />} />
                            <CommonButton name="SHARE REPORT" variant="outlined" onClick={onShare} disabled={isSharing} fullWidth startIcon={<MdShare />} />
                        </Stack>
                    </Box>
                ) : (
                    <Box sx={{ p: 2, bgcolor: '#fff1f2', borderRadius: 2, color: '#e11d48', display: 'flex', alignItems: 'center', gap: 1.5, border: '1px solid #fecdd3' }}>
                        <MdErrorOutline size={20} />
                        <SubLabel sublabel="No PDF generated for this version." sx={{ color: '#e11d48', fontWeight: 600, fontSize: '12px' }} />
                    </Box>
                )}
                <SubLabel sublabel={`ID: ${item.report_id || 'N/A'}`} sx={{ color: '#cbd5e1', fontSize: '10px', display: 'block', textAlign: 'center' }} />
            </Stack>
        </CostLayout>
    </Box>
);

const ShareDialog: React.FC<{ open: boolean, onClose: () => void, url: string, title: string }> = ({ open, onClose, url, title }) => {
    const showNotification = useNotificationStore(s => s.showNotification);
    return (
        <CommonDialog
            show={open} onHide={onClose} maxWidth="sm" header="Share Report"
            contentNode={
                <Box sx={{ p: 0 }}>
                    <Box sx={{ p: 3, background: 'linear-gradient(135deg, #29B0A1 0%, #29B0A1 100%)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'white', borderRadius: '8px 8px 0 0' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Box sx={{ bgcolor: 'rgba(255,255,255,0.2)', p: 1, borderRadius: '12px', display: 'flex', backdropFilter: 'blur(4px)' }}><MdShare size={24} /></Box>
                            <Box><SubTitle subtitle="Share Estimate" sx={{ color: 'white', mb: 0 }} /><SubLabel sublabel="Share with clients & team" sx={{ color: 'rgba(255,255,255,0.8)', display: 'block' }} /></Box>
                        </Box>
                        <CommonIconButton onClick={onClose} sx={{ color: 'white', '&:hover': { bgcolor: 'rgba(255,255,255,0.1)' } }}><MdClose /></CommonIconButton>
                    </Box>
                    <Box sx={{ p: 3 }}>
                        <SubLabel sublabel={`Share this cost estimation with your client or team. ${title}`} sx={{ color: '#64748b', mb: 3, display: 'block' }} />
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}><MdLink color="#29B0A1" size={18} /><Label label="Public Link" sx={{ fontWeight: 700, color: '#1e293b' }} /></Box>
                        <Paper elevation={0} sx={{ mb: 4, p: 0.75, pl: 2, border: '1px solid #e2e8f0', borderRadius: '12px', display: 'flex', alignItems: 'center', bgcolor: '#f8fafc' }}>
                            <Label label={url || "No link generated"} sx={{ flex: 1, fontSize: '13px', color: '#334155', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', mr: 2 }} />
                            <CommonButton name="Copy" variant="contained" onClick={() => { if (url) { navigator.clipboard.writeText(url); showNotification("Link copied!", 'success'); } }} disabled={!url} startIcon={<MdContentCopy />} />
                        </Paper>
                        <Divider sx={{ my: 3 }}><CommonChip label="SHARE VIA" size="small" sx={{ fontWeight: 700, color: '#94a3b8', bgcolor: '#f1f5f9', fontSize: '11px' }} /></Divider>
                        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 2 }}>
                            {[
                                { name: 'Email', icon: <MdEmail size={24} />, color: '#EA4335', action: (link: string) => window.open(`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent("Check this estimation report: " + link)}`, '_blank') },
                                { name: 'WhatsApp', icon: <FaWhatsapp size={24} />, color: '#25D366', action: (link: string) => window.open(`https://wa.me/?text=${encodeURIComponent(`${title}\n${link}`)}`, '_blank') },
                                { name: 'LinkedIn', icon: <FaLinkedin size={24} />, color: '#0077b5', action: (link: string) => window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link)}`, '_blank') },
                                { name: 'Facebook', icon: <FaFacebook size={24} />, color: '#1877F2', action: (link: string) => window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`, '_blank') },
                                { name: 'Telegram', icon: <FaTelegram size={24} />, color: '#0088cc', action: (link: string) => window.open(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(title)}`, '_blank') },
                                { name: 'Twitter', icon: <FaTwitter size={24} />, color: '#1DA1F2', action: (link: string) => window.open(`https://twitter.com/intent/tweet?url=${encodeURIComponent(link)}&text=${encodeURIComponent(title)}`, '_blank') },
                                { name: 'Teams', icon: <FaMicrosoft size={24} />, color: '#6264A7', action: (link: string) => window.open(`https://teams.microsoft.com/share?href=${encodeURIComponent(link)}&msg=${encodeURIComponent(title)}`, '_blank') }
                            ].map((item, index) => (
                                <CommonTooltipWrapper title={item.name} key={index}>
                                    <CommonIconButton onClick={() => { if (url) item.action(url); }} sx={{ bgcolor: `${item.color}08`, color: item.color, borderRadius: '16px', height: 64, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', '&:hover': { bgcolor: item.color, color: 'white' } }}>{item.icon}</CommonIconButton>
                                </CommonTooltipWrapper>
                            ))}
                        </Box>
                    </Box>
                </Box>
            }
        />
    );
};

const ReportHistoryTab: React.FC<{ projectId?: string | number }> = ({ projectId }) => {
    const fetchProjectHistory = useCostEstimationStore(s => s.fetchProjectHistory);
    const loading = useCostEstimationStore(s => s.projectHistoryLoading);
    const error = useCostEstimationStore(s => s.projectHistoryError);
    const data = useCostEstimationStore(s => s.projectHistoryData);
    const { showNotification } = useNotificationStore();

    const [analyzedHistory, setAnalyzedHistory] = useState<AnalyzedHistoryItem[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [fetchingPdf, setFetchingPdf] = useState(false);
    const [fetchingShare, setFetchingShare] = useState(false);
    const [shareDialogOpen, setShareDialogOpen] = useState(false);
    const [shareUrl, setShareUrl] = useState('');

    useEffect(() => { if (projectId) fetchProjectHistory(projectId); }, [fetchProjectHistory, projectId]);

    useEffect(() => {
        if (data && data.history && data.history.length > 0) {
            const sorted = [...data.history].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
            const analyzed: AnalyzedHistoryItem[] = sorted.map((item, index) => {
                const prev = index > 0 ? sorted[index - 1] : null;
                const deltaCost = prev ? item.total_cost - prev.total_cost : 0;
                const deltaPercent = prev && prev.total_cost ? (deltaCost / prev.total_cost) * 100 : 0;
                const { label, color } = determineBusinessDirection(deltaPercent);
                return { ...item, delta_cost: deltaCost, delta_percent: deltaPercent, trend_label: index === 0 ? 'Initial' : label as any, trend_color: index === 0 ? '#757575' : color };
            });
            setAnalyzedHistory(analyzed);
            if (analyzed.length > 0) setSelectedId(analyzed[analyzed.length - 1].created_at);
        }
    }, [data]);

    const selectedItem = useMemo(() => analyzedHistory.find(h => h.created_at === selectedId), [analyzedHistory, selectedId]);
    const handleRetry = () => { if (projectId) fetchProjectHistory(projectId); };

    const fetchPdfUrl = async (item: AnalyzedHistoryItem, remoteOnly = false): Promise<string | null> => {
        try {
            let url = item.report_link;
            if (projectId && item.version) {
                try {
                    const response = await getProjectVersionDetailsService({ project_id: projectId.toString(), version: item.version, details: "report_view" });
                    if (response.report?.pdf_blob_url) url = response.report.pdf_blob_url;
                } catch (apiError) { console.warn("Failed fetch fresh PDF URL", apiError); }
            }
            if (!url) return null;

            // Add SAS token if available
            const sasToken = import.meta.env.VITE_BLOB_KEY;
            if (sasToken && !url.includes('sig=')) {
                const separator = url.includes('?') ? '&' : '?';
                url = `${url}${separator}${sasToken}`;
            }

            if (remoteOnly) return url;
            return await fetchBlobUrl(url);
        } catch (e) {
            console.error("Failed process PDF URL", e);
            return null;
        }
    };

    const handleDownloadPdf = async () => {
        if (!selectedItem) return;
        setFetchingPdf(true);
        try {
            const url = await fetchPdfUrl(selectedItem);
            if (url) {
                const response = await fetch(url);
                const blob = await response.blob();
                const blobUrl = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = blobUrl;
                link.download = `Estimate_${projectId}_${selectedItem.version_label}.pdf`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => URL.revokeObjectURL(blobUrl), 100);
            }
        } catch (e) { 
            console.error("Download failed", e);
            showNotification("Report file not found. Please regenerate.", "error");
        }
        finally { setFetchingPdf(false); }
    };

    const handleShareClick = async () => {
        if (!selectedItem) return;
        setFetchingShare(true);
        try {
            // Important: Use remoteOnly=true to get a sharable Azure URL, not a local blob: URL
            const url = await fetchPdfUrl(selectedItem, true);
            if (url) {
                const publicViewerUrl = `${window.location.origin}/shared-report?url=${encodeURIComponent(url)}`;
                setShareUrl(publicViewerUrl);
                setShareDialogOpen(true);
            }
        } catch (e) { 
            console.error("Share failed", e);
            showNotification("Error generating share link", "error");
        }
        finally { setFetchingShare(false); }
    };

    if (loading) return (
        <Box sx={{ p: 4, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <CircularProgress size={40} /><SubLabel sublabel="Loading Project History..." sx={{ mt: 2, color: 'text.secondary' }} />
        </Box>
    );

    if (error) return (
        <Box sx={{ p: 4, textAlign: 'center' }}>
            <MdErrorOutline size={48} color="#d32f2f" /><SubTitle subtitle="Failed to load history" sx={{ mt: 1, color: 'error.main' }} />
            <SubLabel sublabel={error || ''} sx={{ mb: 2, color: 'text.secondary' }} /><CommonButton name="Retry" variant="contained" onClick={handleRetry} startIcon={<MdRefresh />} />
        </Box>
    );

    if (!analyzedHistory || analyzedHistory.length === 0) return (
        <Box sx={{ p: 4, textAlign: 'center', minHeight: 400, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
            <MdTimeline size={64} color="#e0e0e0" /><SubTitle subtitle="No reports generated yet." sx={{ mt: 2, color: 'text.secondary' }} />
            <SubLabel sublabel="A history version is created automatically every time you view or download a new estimation report." sx={{ maxWidth: 400, color: 'text.disabled' }} />
        </Box>
    );

    return (
        <Box sx={{ height: 'calc(100vh - 160px)', overflow: 'hidden', bgcolor: '#f4f6f8', display: 'flex', flexDirection: 'column', p: 2 }}>
            <Box sx={{ mb: 2 }}><HistoryKPIBar history={analyzedHistory} /></Box>
            <Grid container spacing={2} sx={{ flexGrow: 1, height: '100%', overflow: 'hidden' }}>
                <Grid size={{ xs: 12, md: 3 }} sx={{ height: '100%' }}>
                    <Paper elevation={2} sx={{ height: '100%', p: 2, bgcolor: '#fff', overflowY: 'auto' }}>
                        <SubTitle subtitle="Report Details & Versions" sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1 }} />
                        <Stack spacing={0}>
                            {[...analyzedHistory].reverse().map((item) => <TimelineItem key={item.created_at} item={item} isSelected={selectedId === item.created_at} onClick={() => setSelectedId(item.created_at)} />)}
                        </Stack>
                    </Paper>
                </Grid>
                <Grid size={{ xs: 12, md: 6 }} sx={{ height: '100%' }}>
                    <Paper elevation={2} sx={{ height: '100%', p: 3, display: 'flex', flexDirection: 'column' }}>
                        <Box sx={{ mb: 2 }}><SubTitle subtitle="Cost Trend Analysis" /><SubLabel sublabel="View how your project estimates have changed over time across different versions." sx={{ color: 'text.secondary' }} /></Box>
                        <Box sx={{ flexGrow: 1, minHeight: 300 }}>
                            <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={analyzedHistory} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e0e0e0" /><XAxis dataKey="version_label" tick={{ fill: '#757575', fontSize: 12 }} axisLine={false} tickLine={false} />
                                    <YAxis tickFormatter={(val: number) => `₹${(val / 100000).toFixed(1)}L`} tick={{ fill: '#757575', fontSize: 12 }} axisLine={false} tickLine={false} />
                                    <RechartsTooltip contentStyle={{ borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.1)', border: 'none' }} formatter={(value: any) => [formatCurrency(value), 'Total Cost']} labelStyle={{ fontWeight: 'bold', color: '#1976d2' }} />
                                    <Line type="monotone" dataKey="total_cost" stroke="#1976d2" strokeWidth={3} dot={{ r: 4, fill: '#1976d2', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 6 }} animationDuration={1500} />
                                    {analyzedHistory.map((pt, i) => Math.abs(pt.delta_percent) > 5 ? <ReferenceDot key={i} x={pt.version_label} y={pt.total_cost} r={6} fill={pt.delta_cost > 0 ? '#d32f2f' : '#2e7d32'} stroke="none" /> : null)}
                                </LineChart>
                            </ResponsiveContainer>
                        </Box>
                    </Paper>
                </Grid>
                <Grid size={{ xs: 12, md: 3 }} sx={{ height: '100%' }}>
                    <Paper elevation={2} sx={{ height: '100%', bgcolor: '#fff', borderLeft: '1px solid #e2e8f0', overflowY: 'auto' }}>
                        {selectedItem ? <HistoryDetailPanel item={selectedItem} allVersions={analyzedHistory} onSelectVersion={(id) => setSelectedId(id)} onDownload={handleDownloadPdf} onShare={handleShareClick} isFetching={fetchingPdf} isSharing={fetchingShare} /> : <Box sx={{ p: 4, textAlign: 'center', color: 'text.secondary' }}>Select a version to view details.</Box>}
                    </Paper>
                </Grid>
            </Grid>
            <ShareDialog open={shareDialogOpen} onClose={() => setShareDialogOpen(false)} url={shareUrl} title={selectedItem ? `Estimate ${selectedItem.version_label}` : 'Cost Estimate Report'} />
        </Box>
    );
};

export default ReportHistoryTab;
