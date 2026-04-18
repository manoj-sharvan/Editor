import React from 'react';
import {
    Dialog, AppBar, Toolbar, Box, Slide, TextField
} from '@mui/material';
import type { TransitionProps } from '@mui/material/transitions';
import CloseIcon from '@mui/icons-material/Close';
import {
    MdRoom
} from 'react-icons/md';
import CommonIconButton from '../../components/CommonIconButton';
import CommonButton from '../../components/CommonButton';
import CommonTab from '../../components/CommonTab';
import CommonChip from '../../components/CommonChip';
import Label from '../../components/CommonLabel';
import SubLabel from '../../components/CommonSubLabel';

// Extracted Hook and Tabs
import { useFullCostEditValues } from './FullCostEditUtils';
import CostSummaryTab from './tabs/CostSummaryTab';
import CostAnalysisTab from './tabs/CostAnalysisTab';
import ReportBuilder from './tabs/ReportBuilder';
import ReportHistoryTab from './tabs/ReportHistoryTab';

// --- Local Renderers & Components ---

interface TopBarProps {
    location: string;
    projectType: string;
    totalAreaSqft: number;
    totals: any;
    formatCurrency: (value: number) => string;
    setCustomPerSqft: (value: number) => void;
    projectTitle?: string;
}

const TopBar: React.FC<TopBarProps> = ({
    location, projectType, totalAreaSqft, totals, formatCurrency, setCustomPerSqft
}) => {
    // ✅ Add safety check to prevent crash if props are missing
    if (!totals || !formatCurrency || !setCustomPerSqft) {
        console.error('TopBar missing required props:', { totals, formatCurrency, setCustomPerSqft });
        return null;
    }

    return (
        <Box sx={{
            px: 4,
            py: 0.5,
            bgcolor: '#29B0A1', // Standardized theme color
            color: 'black',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'stretch',
            borderBottom: '1px solid rgba(0,0,0,0.1)',
        }}>
            <Box sx={{ display: 'flex', alignItems: 'center', flex: 1, gap: 5 }}>
                <Box>
                    <SubLabel sublabel="LOCATION" sx={{ color: 'rgba(0,0,0,0.7)', display: 'block', mb: 0.25, fontWeight: 900, fontSize: '11px' }} />
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <MdRoom size={16} style={{ color: '#000000' }} />
                        <Label label={location || 'Unknown'} sx={{ fontWeight: 900, color: 'black', fontSize: '16px' }} />
                    </Box>
                </Box>
                <Box>
                    <SubLabel sublabel="PROJECT TYPE" sx={{ color: 'rgba(0,0,0,0.7)', display: 'block', mb: 0.25, fontWeight: 900, fontSize: '11px' }} />
                    <Label label={projectType || 'Residential / G+1'} sx={{ fontWeight: 900, color: 'black', fontSize: '16px' }} />
                </Box>
                <Box>
                    <SubLabel sublabel="BUILT-UP AREA" sx={{ color: 'rgba(0,0,0,0.7)', display: 'block', mb: 0.25, fontWeight: 900, fontSize: '11px' }} />
                    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5 }}>
                        <Label label={(totalAreaSqft || 0).toLocaleString()} sx={{ fontWeight: 900, color: 'black', fontSize: '16px' }} />
                        <span style={{ fontSize: '11px', fontWeight: 900, color: 'black' }}>SQFT</span>
                    </Box>
                </Box>
                <Box>
                    <SubLabel sublabel="COST / SQFT" sx={{ color: 'rgba(0,0,0,0.7)', display: 'block', mb: 0.25, fontWeight: 900, fontSize: '11px' }} />
                    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5 }}>
                        <TextField
                            variant="standard"
                            sx={{ width: 70 }}
                            type="number"
                            value={totals?.costPerSqft || 0}
                            onChange={(e) => setCustomPerSqft(Number(e.target.value.replace(/,/g, '')))}
                            InputProps={{
                                disableUnderline: true,
                                sx: { color: 'black', fontWeight: 900, fontSize: '16px', borderBottom: '2px solid rgba(0,0,0,0.3)' }
                            }}
                        />
                        <span style={{ fontSize: '11px', fontWeight: 900, color: 'black' }}>/SQFT</span>
                    </Box>
                </Box>
                <Box>
                    <SubLabel sublabel="BUDGET CAP" sx={{ color: 'rgba(0,0,0,0.7)', display: 'block', mb: 0.25, fontWeight: 900, fontSize: '11px' }} />
                    <Label label={totals?.maxBudget ? formatCurrency(totals.maxBudget) : 'N/A'} sx={{ fontWeight: 900, color: 'black', fontSize: '16px' }} />
                </Box>
            </Box>

            <Box sx={{ py: 1, px: 3, bgcolor: 'rgba(0,0,0,0.08)', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-end', minWidth: 200 }}>
                <SubLabel sublabel="CURRENT ESTIMATE" sx={{ color: 'rgba(0,0,0,0.7)', mb: 0.25 }} />
                <Label label={formatCurrency(totals?.grandTotal || 0)} sx={{ fontWeight: 900, letterSpacing: '-0.5px', fontSize: '1.5rem', mb: 0.5, color: '#000000' }} />
                <CommonChip
                    label={totals?.isOverBudget ? "OVER BUDGET" : "WITHIN BUDGET"}
                    size="small"
                    sx={{ mt: 0.5, borderRadius: '4px', fontWeight: 800, fontSize: '9px', height: '18px', bgcolor: totals?.isOverBudget ? '#ef5350' : '#43a047', color: 'white' }}
                />
            </Box>
        </Box>
    );
};

const Transition = React.forwardRef(function Transition(
    props: TransitionProps & { children: React.ReactElement },
    ref: React.Ref<unknown>,
) {
    return <Slide direction="up" ref={ref} {...props} />;
});

interface FullCostEditModeProps {
    open: boolean;
    onClose: () => void;
    initialProps?: any;
}

const FullCostEditMode: React.FC<FullCostEditModeProps> = ({ open, onClose, initialProps }) => {
    const values = useFullCostEditValues(open, onClose, initialProps);

    // ✅ Add null check for values to prevent "cannot read property of undefined" errors
    if (!values) {
        console.error('useFullCostEditValues returned undefined');
        return null;
    }

    React.useEffect(() => {
        // ✅ Add safe check for handleFetchPreview
        if (values.activeTab === 2 && values.handleFetchPreview) {
            values.handleFetchPreview();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [values.activeTab, values?.branding?.theme, values?.branding?.language]);

    // ✅ Create safe totals object with fallbacks
    const safeTotals = values.totals || {
        grandTotal: 0,
        costPerSqft: 0,
        maxBudget: 0,
        isOverBudget: false
    };

    return (
        <Dialog
            fullScreen
            open={open}
            onClose={onClose}
            TransitionComponent={Transition}
        >
            <AppBar sx={{ position: 'relative', bgcolor: '#ffffff', borderBottom: '1px solid #e2e8f0', boxShadow: 'none' }}>
                <Toolbar sx={{ justifyContent: 'space-between', minHeight: '64px !important' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <CommonIconButton onClick={onClose} sx={{ color: '#1e293b', border: '1px solid #e2e8f0', bgcolor: 'transparent', borderRadius: 1.5 }}><CloseIcon /></CommonIconButton>
                        <Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Box sx={{ width: 8, height: 8, bgcolor: '#29B0A1', borderRadius: '2px' }} />
                                <Label label="FULL EDIT MODE" sx={{ fontSize: '14px', p: 0, fontWeight: 900, color: '#29B0A1' }} />
                            </Box>
                            <SubLabel sublabel="ADVANCED COST CONTROL & REPORTING" sx={{ mt: -0.25, fontSize: '10px', color: '#64748b' }} />
                        </Box>
                    </Box>

                    <Box sx={{ display: 'flex', gap: 2 }}>
                        <CommonButton
                            name="RESET ALL"
                            variant="outlined"
                            onClick={values.handleFullReset}
                            sx={{ color: '#ef4444', borderColor: '#ef4444', fontSize: '12px', height: '36px', px: 3, '&:hover': { bgcolor: 'rgba(239, 68, 68, 0.04)', borderColor: '#dc2626' } }}
                        />
                        <CommonButton
                            name="SAVE & EXIT"
                            variant="contained"
                            onClick={values.handleSave}
                            sx={{ bgcolor: '#29B0A1', color: 'white', fontWeight: 800, fontSize: '12px', height: '36px', px: 3, '&:hover': { bgcolor: '#219387' } }}
                        />
                    </Box>
                </Toolbar>
            </AppBar>

            <TopBar
                location={values.location || 'Unknown'}
                projectType={values.projectType || 'Residential'}
                totalAreaSqft={values.totalAreaSqft || 0}
                totals={safeTotals}
                formatCurrency={values.formatCurrency || ((val: number) => `₹${val.toLocaleString()}`)}
                setCustomPerSqft={values.setCustomPerSqft || (() => { })}
                projectTitle={initialProps?.projectTitle}
            />

            <Box sx={{
                bgcolor: '#f8fafc',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'center',
                px: 2
            }}>
                <CommonTab
                    tabs={[
                        { value: 0, label: 'COST SUMMARY' },
                        { value: 1, label: 'COST ANALYSIS' },
                        { value: 2, label: 'TOTAL & REPORTS' },
                        { value: 3, label: 'REPORT HISTORY' },
                    ]}
                    value={values.activeTab}
                    onChange={(_, v) => values.setActiveTab(v)}
                    showDivider={false}
                    activeColor="#29B0A1"
                    sx={{ borderBottom: 0 }}
                    tabsSx={{
                        minHeight: 44,
                        '& .MuiTabs-indicator': { height: 4 }
                    }}
                    tabSx={{
                        fontSize: '11px',
                        fontWeight: 700,
                        letterSpacing: '0.5px',
                        minHeight: 44,
                        px: 3,
                        color: '#64748b',
                        '&.Mui-selected': { color: '#004d40' }
                    }}
                />
            </Box>

            <Box sx={{ flex: 1, bgcolor: '#f1f5f9', overflowY: 'auto', height: 'calc(100vh - 180px)', p: 0 }}>
                {values.activeTab === 0 && <CostSummaryTab {...values} />}
                {values.activeTab === 1 && <CostAnalysisTab {...values} />}
                {values.activeTab === 2 && <ReportBuilder {...values} />}
                {values.activeTab === 3 && <ReportHistoryTab projectId={initialProps?.projectId} />}
            </Box>
        </Dialog>
    );
};

export default FullCostEditMode;
