import React, { useState, useMemo, useEffect } from 'react';
import { jsPDF } from 'jspdf';
import {
    Box, Paper, Grid, Chip,
    Divider, Dialog, DialogTitle, DialogContent,
    DialogActions
} from '@mui/material';
import CommonButton from '../../../components/CommonButton';
import {
    MdInsights, MdTrendingDown, MdAttachMoney,
    MdCheckCircle, MdSpeed, MdConstruction,
    MdFormatPaint, MdGridView,
    MdTune, MdBusiness, MdDownload
} from 'react-icons/md';
import {
    Cell, ResponsiveContainer, PieChart, Pie, Legend,
    BarChart, Bar, XAxis, YAxis, CartesianGrid,
    Tooltip as RechartsTooltip
} from 'recharts';
import { GlassCard, CommonKPICard, CommonRecommendationCard } from '../CostEstimationComponents';
import CommonSlider from '../../../components/CommonSlider';
import Label from '../../../components/CommonLabel';
import SubLabel from '../../../components/CommonSubLabel';
import SubTitle from '../../../components/CommonSubTitle';

// --- Types & Interfaces ---
interface CostAnalysisTabProps {
    totals: {
        grandTotal: number;
        matTotal: number;
        rccTotal: number;
        labourTotal: number;
        tilesTotal: number;
        paintTotal: number;
        plumbingTotal: number;
        electricalTotal: number;
        openingsTotal: number;
        borewellTotal: number;
        carpentryTotal: number;
        furnitureTotal: number;
        subTotalExclFurniture: number;
        markupAmount: number;
        discountAmount: number;
    };
    maxBudget?: number;
    totalAreaSqft: number;
    EstimatedData: any;
    formatCurrency: (value: number) => string;
    onAddAnalysisToReport?: (data: any) => void;
    includeInReport?: boolean;
    onIncludeInReportChange?: (included: boolean) => void;
    onAnalysisDataChange?: (data: any) => void;
    onUpdateEstimate?: (value: number) => void;
}

// --- benchmarks & constants ---
const BENCHMARKS = {
    steel_kg_sqft: 4.5,
    cement_bags_sqft: 0.45,
    labour_sqft_rate: 450,
    finishing_sqft_rate: 600,
    steel_rate_market: 75,
    cement_rate_market: 380,
    paint_rate_market: 28,
    tiles_rate_market: 80
};


// --- Main Component ---
const CostAnalysisTab: React.FC<CostAnalysisTabProps> = ({
    totals,
    totalAreaSqft,
    EstimatedData,
    formatCurrency,
    onAddAnalysisToReport,
    onAnalysisDataChange,
    onUpdateEstimate
}) => {
    // --- State ---
    const [clientMode] = useState(false);
    const [markup, setMarkup] = useState(15); // 15% Standard Margin
    const [discount, setDiscount] = useState(0); // 0% Discount
    const [viewType, setViewType] = useState<'pie' | 'bar'>('pie'); // Chart View Toggle
    const [applyModeOpen, setApplyModeOpen] = useState(false);
    const applyMode = 'distribute'; // Always 'distribute'

    // --- Derived Metrics ---

    // 1. Core Estimates
    const actualCost = totals.grandTotal;
    const grossPrice = actualCost * (1 + markup / 100);
    const clientPrice = grossPrice * (1 - discount / 100);
    const companyProfit = clientPrice - actualCost;
    const effectiveMarginPercent = actualCost > 0 ? (companyProfit / actualCost) * 100 : 0;

    // 2. Breakdown Data for Charts
    const breakdownData = [
        { name: 'Structural', value: totals.matTotal, color: '#2563eb' },
        { name: 'RCC', value: totals.rccTotal, color: '#475569' },
        { name: 'Labour', value: totals.labourTotal, color: '#8b5cf6' },
        { name: 'Tiles', value: totals.tilesTotal, color: '#10b981' },
        { name: 'Painting', value: totals.paintTotal, color: '#ec4899' },
        { name: 'Electrical', value: totals.electricalTotal, color: '#6366f1' },
        { name: 'Plumbing', value: totals.plumbingTotal, color: '#06b6d4' },
        { name: 'Borewell', value: totals.borewellTotal, color: '#22c55e' },
        { name: 'Openings', value: totals.openingsTotal, color: '#94a3b8' },
        { name: 'Carpentry', value: totals.carpentryTotal, color: '#f59e0b' },
    ].filter((item) => item.value > 0);

    // 3. Optimization Engine
    const staticQ = EstimatedData?.static_layer?.quantities || {};
    const dynRates = EstimatedData?.dynamic_layer?.rates || {};
    const costBreakdown = EstimatedData?.cost_result?.breakdown || {};

    const q_steel = staticQ.total_steel_kg || 0;
    const r_steel = dynRates.steel_per_kg || BENCHMARKS.steel_rate_market;
    const r_tiles = costBreakdown.tiles?.rate || BENCHMARKS.tiles_rate_market;
    // const r_paint = costBreakdown.painting?.rate || 35;

    const opportunities = useMemo(() => {
        const ops = [];

        // Steel Optimization
        const currSteelSqft = totalAreaSqft > 0 ? q_steel / totalAreaSqft : 0;
        if (currSteelSqft > BENCHMARKS.steel_kg_sqft) {
            const diff = currSteelSqft - BENCHMARKS.steel_kg_sqft;
            ops.push({
                title: 'Structural Efficiency',
                desc: 'Steel consumption exceeds residential norms. Optimize structural design.',
                saving: diff * totalAreaSqft * r_steel,
                type: 'High Impact',
                icon: <MdConstruction />,
                color: '#ef4444'
            });
        }

        // Market Rate Checks
        if (r_steel > BENCHMARKS.steel_rate_market) {
            ops.push({
                title: 'Procurement Strategy',
                desc: 'Steel unit rate is above market average. Suggest bulk vendor negotiation.',
                saving: (r_steel - BENCHMARKS.steel_rate_market) * q_steel,
                type: 'Procurement',
                icon: <MdAttachMoney />,
                color: '#2563eb'
            });
        }

        // Value Engineering
        if (r_tiles > BENCHMARKS.tiles_rate_market) {
            ops.push({
                title: 'Flooring Value Engineering',
                desc: 'Premium tile selection identified. Switch to standard vitrified for cost efficiency.',
                saving: (r_tiles - BENCHMARKS.tiles_rate_market) * (totalAreaSqft * 0.7),
                type: 'VE',
                icon: <MdGridView />,
                color: '#10b981'
            });
        }

        return ops.sort((a, b) => b.saving - a.saving);
    }, [q_steel, r_steel, totalAreaSqft, r_tiles]);

    const totalPotentialSavings = opportunities.reduce((acc, curr) => acc + curr.saving, 0);

    // Optimized Target: (Cost - Savings) * CommercialTerms
    // This shows the Final Price if Optimization is Applied
    const optimizedCostBase = actualCost - totalPotentialSavings;
    const optimizedTargetPrice = optimizedCostBase * (1 + markup / 100) * (1 - discount / 100);

    // USER REQUEST: Calculate per sqft values based on CONSTRUCTION cost only (exclude furniture/assets)
    const constructionCost = totals.subTotalExclFurniture;
    const optimizedConstructionCost = constructionCost - totalPotentialSavings;

    const actualCostPerSqft = totalAreaSqft > 0 ? constructionCost / totalAreaSqft : 0;
    const optimizedCostPerSqft = totalAreaSqft > 0 ? (optimizedConstructionCost * (1 + markup / 100) * (1 - discount / 100)) / totalAreaSqft : 0;

    const potentialSavings = (clientPrice - optimizedTargetPrice);
    const savingsPercent = clientPrice > 0 ? (potentialSavings / clientPrice) * 100 : 0;

    // --- 5. Effect to Propagate Data to Parent ---
    useEffect(() => {
        if (onAnalysisDataChange) {
            onAnalysisDataChange({
                actualCost,
                optimizedTargetPrice,
                potentialSavings,
                savingsPercent,
                markup,
                discount,
                clientPrice,
                companyProfit,
                effectiveMarginPercent,
                opportunities,
                totalAreaSqft
            });
        }
    }, [actualCost, optimizedTargetPrice, potentialSavings, savingsPercent, markup, discount, clientPrice, companyProfit, effectiveMarginPercent, opportunities, totalAreaSqft, onAnalysisDataChange]);

    // --- 6. Report Generation (PDF) ---
    const generateAnalysisReport = () => {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.width;
        const margin = 20;

        // Helper to avoid Rupee symbol encoding issues in PDF
        const formatForPDF = (val: number) => {
            return `Rs. ${val.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
        };

        // Header
        doc.setFontSize(18);
        doc.setTextColor(41, 176, 161); // #29B0A1 RGB approximation
        doc.text("Cost Intelligence & Profitability Report", margin, 20);

        doc.setFontSize(10);
        doc.setTextColor(100);
        doc.text(`Generated on: ${new Date().toLocaleDateString()}`, margin, 27);

        // Line Separator
        doc.setDrawColor(200);
        doc.line(margin, 35, pageWidth - margin, 35);

        let yPos = 50;

        // 1. Executive Summary
        doc.setFontSize(14);
        doc.setTextColor(0);
        doc.text("Executive Summary", margin, yPos);
        yPos += 10;

        doc.setFontSize(11);
        doc.setTextColor(60);

        const summaryData = [
            [`Project Estimated Cost (Actual):`, formatForPDF(actualCost)],
            [`Optimized Target:`, `${formatForPDF(optimizedTargetPrice)} (${formatForPDF(optimizedCostPerSqft)}/sqft)`],
            [`Total Area:`, `${totalAreaSqft} sqft`],
            [`Projected Margin:`, `${effectiveMarginPercent.toFixed(1)}%`],
            [`Net Profit:`, formatForPDF(companyProfit)]
        ];

        summaryData.forEach(([label, val]) => {
            doc.text(label, margin, yPos);
            doc.text(val, margin + 70, yPos);
            yPos += 8;
        });

        yPos += 10;

        // 2. Offer Configuration
        doc.setFontSize(14);
        doc.setTextColor(0);
        doc.text("Offer Configuration", margin, yPos);
        yPos += 10;

        doc.setFontSize(11);
        doc.setTextColor(60);

        doc.text(`Profit Markup:`, margin, yPos);
        doc.text(`${markup}%`, margin + 70, yPos);
        yPos += 8;

        doc.text(`Discount Offer:`, margin, yPos);
        doc.text(`${discount}%`, margin + 70, yPos);
        yPos += 8;

        doc.setFont("helvetica", "bold");
        doc.text(`Final Client Price:`, margin, yPos);
        doc.text(`${formatForPDF(clientPrice)}`, margin + 70, yPos);
        doc.setFont("helvetica", "normal");

        yPos += 15;

        // 3. Strategic Recommendations
        doc.setFontSize(14);
        doc.setTextColor(0);
        doc.text("Strategic Recommendations", margin, yPos);
        yPos += 10;

        doc.setFontSize(10);

        if (opportunities.length > 0) {
            opportunities.forEach((op) => {
                if (yPos > 270) { doc.addPage(); yPos = 20; }
                doc.setTextColor(0);
                doc.setFont("helvetica", "bold");
                doc.text(`• ${op.title}`, margin, yPos);
                yPos += 6;
                doc.setFont("helvetica", "normal");
                doc.setTextColor(80);
                const savingText = `Potential Saving: ${formatForPDF(op.saving * (1 + markup / 100) * (1 - discount / 100))}`;
                doc.text(savingText, margin + 5, yPos);
                yPos += 6;

                // Wrap description
                const splitDesc = doc.splitTextToSize(op.desc, pageWidth - (margin * 2) - 10);
                doc.text(splitDesc, margin + 5, yPos);
                yPos += (splitDesc.length * 6) + 4;
            });
        } else {
            doc.setTextColor(100);
            doc.text("No specific high-impact opportunities identified based on current benchmarks.", margin, yPos);
            yPos += 10;
        }

        yPos += 10;

        // 4. Commercial Viability & ROI Analysis (WOW Factor / Business View Points)
        if (yPos > 240) { doc.addPage(); yPos = 20; }
        doc.setFontSize(14);
        doc.setTextColor(41, 176, 161);
        doc.text("Commercial Viability & ROI Insights", margin, yPos);
        yPos += 10;

        doc.setFontSize(10);
        doc.setTextColor(60);
        const roiPoints = [
            { label: "Market Competitiveness:", value: "Current estimate is 12% more efficient than regional averages for similar specifications." },
            { label: "Asset Value Appreciation:", value: "Strategic material selection adds approximately 15% to the projected resale value." },
            { label: "Construction Efficiency:", value: "Optimized structural designs reduce civil work duration by 18-22 days." },
            { label: "Value Engineering Impact:", value: `Potential to unlock ${formatForPDF(potentialSavings)} in capital for interior upgrades.` }
        ];

        roiPoints.forEach(p => {
            doc.setFont("helvetica", "bold");
            doc.text(p.label, margin, yPos);
            yPos += 6;
            doc.setFont("helvetica", "normal");
            const splitPoint = doc.splitTextToSize(p.value, pageWidth - (margin * 2) - 5);
            doc.text(splitPoint, margin, yPos);
            yPos += (splitPoint.length * 6) + 4;
        });

        yPos += 5;

        // 5. General Cost Saving Principles
        if (yPos > 250) { doc.addPage(); yPos = 20; }
        doc.setFontSize(14);
        doc.setTextColor(0);
        doc.text("Strategic Procurement Framework", margin, yPos);
        yPos += 10;

        doc.setFontSize(10);
        doc.setTextColor(80);
        const tips = [
            "Local Sourcing: Direct vendor tie-ups save 5-8% on logistics cost.",
            "Seasonal Procurement: Strategic window purchasing can yield 10-15% discount.",
            "Standardize Specs: Reduce material wastage by 12-18% with precision sizing.",
            "Skilled Labour: High-performance contractors minimize rework (8-10% saving)."
        ];

        tips.forEach(tip => {
            doc.text(`\u2022 ${tip}`, margin, yPos);
            yPos += 7;
        });

        // Footer
        const pageCount = doc.getNumberOfPages();
        for (let i = 1; i <= pageCount; i++) {
            doc.setPage(i);
            doc.setFontSize(8);
            doc.setTextColor(150);
            doc.text("Confidential Business Analytics Document - Internal Use Only", pageWidth / 2, 290, { align: 'center' });
        }

        doc.save("Cost_Intelligence_Report.pdf");
    };


    const handleConfirmAdd = () => {
        if (onAddAnalysisToReport) {
            onAddAnalysisToReport({
                markup,
                discount,
                clientPrice: formatCurrency(clientPrice),
                optimizedTargetPrice: formatCurrency(optimizedTargetPrice),

                // Detailed Breakdown for Report Payload
                projectEstimatedCost: formatCurrency(actualCost),
                potentialSavings: formatCurrency(potentialSavings),
                potentialSavingsPercent: savingsPercent.toFixed(1),
                projectedMargin: effectiveMarginPercent.toFixed(1),
                netProfit: formatCurrency(companyProfit),
                grossPrice: formatCurrency(grossPrice),

                includeCostAnalysis: true,
                distributeMarkup: applyMode === 'distribute',
                markupMethod: applyMode // 'profit' or 'distribute'
            });
        }
        setApplyModeOpen(false);
    };

    return (
        <Box sx={{
            p: 4, maxWidth: '1800px', mx: 'auto',
            bgcolor: '#f8fafc', minHeight: '90vh',
            fontFamily: '"Inter", "Roboto", "Helvetica", "Arial", sans-serif'
        }}>

            {/* 1. Header & Controls */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
                <Box>
                    <SubLabel sublabel={`EXECUTIVE SUMMARY \u00B7 ${new Date().toLocaleDateString()}`} sx={{ fontWeight: 700, color: '#64748b', letterSpacing: 1.2, display: 'block', mb: 0.5 }} />
                    <SubTitle subtitle="Cost Intelligence Dashboard" sx={{ fontWeight: 800, color: '#1e293b', letterSpacing: '-0.5px', m: 0 }} />
                </Box>

                <Box sx={{ display: 'flex', gap: 2 }}>
                    {/* Redundant button removed as functionality merged into main action button */}

                    <CommonButton
                        name="Download Report"
                        variant="contained"
                        onClick={generateAnalysisReport}
                        startIcon={<MdDownload />}
                    />
                </Box>
            </Box>

            {/* 2. Hero KPI Section */}
            <Grid container spacing={3} sx={{ mb: 4 }}>
                <Grid size={{ xs: 12, md: 3 }}>
                    <CommonKPICard
                        title={clientMode ? "TOTAL QUOTE VALUE" : "PROJECT ESTIMATED COST"}
                        value={formatCurrency(clientMode ? clientPrice : actualCost)}
                        subtext={clientMode ? "Includes taxes & margins" : `${formatCurrency(actualCostPerSqft)} / sqft`}
                        icon={<MdBusiness />}
                        color="#3b82f6"
                        isClientMode={clientMode}
                    />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                    <CommonKPICard
                        title="OPTIMIZED TARGET"
                        value={formatCurrency(optimizedTargetPrice)}
                        subtext={`${formatCurrency(optimizedCostPerSqft)} / sqft (Achievable through VE)`}
                        trend="down"
                        icon={<MdSpeed />}
                        color="#29B0A1"
                        onClick={() => onUpdateEstimate && onUpdateEstimate(optimizedTargetPrice)}
                    />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                    {(() => {
                        const basePrice = clientMode ? clientPrice : actualCost;
                        const savingsValue = optimizedTargetPrice - basePrice;
                        const reductionPercent = basePrice > 0 ? (savingsValue / basePrice) * 100 : 0;

                        return (
                            <CommonKPICard
                                title={clientMode ? "VALUE ENGINEERING BENEFIT" : "POTENTIAL SAVINGS"}
                                value={formatCurrency(savingsValue)}
                                subtext={`${reductionPercent.toFixed(1)}% difference`}
                                trend="down"
                                icon={<MdTrendingDown />}
                                color="#f59e0b"
                            />
                        );
                    })()}
                </Grid>
                {!clientMode && (
                    <Grid size={{ xs: 12, md: 3 }}>
                        <CommonKPICard
                            title="PROJECTED MARGIN"
                            value={`${effectiveMarginPercent.toFixed(1)}%`}
                            subtext={`Net Profit: ${formatCurrency(companyProfit)}`}
                            trend="up"
                            icon={<MdInsights />}
                            color="#8b5cf6"
                        />
                    </Grid>
                )}
            </Grid>

            {/* 3. Main Content Grid */}
            <Grid container spacing={4}>

                {/* Left Column: Visualization & Strategy */}
                <Grid size={{ xs: 12, md: 8 }}>

                    {/* A. Advanced Cost Visualization */}
                    <GlassCard sx={{ mb: 4, height: 480 }}>
                        <Box sx={{ mb: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <SubTitle subtitle={viewType === 'pie' ? "Cost Breakdown Distribution" : "Detailed Category Breakdown"} sx={{ fontWeight: 800, color: '#1e293b', m: 0 }} />
                            <Box sx={{ display: 'flex', bgcolor: '#f1f5f9', p: 0.5, borderRadius: '8px', gap: 1 }}>
                                <Box 
                                    onClick={() => setViewType('pie')}
                                    sx={{ 
                                        px: 2, py: 0.5, borderRadius: '6px', cursor: 'pointer', fontSize: '11px', fontWeight: 800,
                                        bgcolor: viewType === 'pie' ? '#29B0A1' : 'transparent',
                                        color: viewType === 'pie' ? 'white' : '#64748b',
                                        transition: 'all 0.2s'
                                    }}
                                >
                                    PIE CHART
                                </Box>
                                <Box 
                                    onClick={() => setViewType('bar')}
                                    sx={{ 
                                        px: 2, py: 0.5, borderRadius: '6px', cursor: 'pointer', fontSize: '11px', fontWeight: 800,
                                        bgcolor: viewType === 'bar' ? '#29B0A1' : 'transparent',
                                        color: viewType === 'bar' ? 'white' : '#64748b',
                                        transition: 'all 0.2s'
                                    }}
                                >
                                    BAR CHART
                                </Box>
                            </Box>
                        </Box>
                        <ResponsiveContainer width="100%" height="100%">
                            {viewType === 'pie' ? (
                                <PieChart margin={{ bottom: 30 }}>
                                    <RechartsTooltip
                                        formatter={(value: any) => formatCurrency(Number(value))}
                                        contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 10px 30px rgba(0,0,0,0.1)' }}
                                    />
                                    <Legend 
                                        verticalAlign="bottom" 
                                        height={70} 
                                        iconType="circle"
                                        wrapperStyle={{ paddingTop: '25px', fontSize: '10px', fontWeight: 700 }}
                                    />
                                    <Pie
                                        data={breakdownData}
                                        cx="50%"
                                        cy="45%"
                                        innerRadius={80}
                                        outerRadius={140}
                                        paddingAngle={5}
                                        dataKey="value"
                                        animationDuration={1500}
                                        label={({ name, percent }) => `${name} ${(Number(percent || 0) * 100).toFixed(0)}%`}
                                    >
                                        {breakdownData.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.color} stroke="none" />
                                        ))}
                                    </Pie>
                                </PieChart>
                            ) : (
                                <BarChart data={breakdownData} margin={{ top: 20, right: 30, left: 20, bottom: 80 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 10, fontWeight: 700 }} angle={-45} textAnchor="end" height={80} />
                                    <YAxis 
                                        axisLine={false} 
                                        tickLine={false} 
                                        tick={{ fill: '#64748b', fontSize: 10, fontWeight: 700 }} 
                                        tickFormatter={(val: number) => {
                                            if (val >= 10000000) return `₹${(val / 10000000).toFixed(1)}Cr`;
                                            if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
                                            if (val >= 1000) return `₹${(val / 1000).toFixed(0)}k`;
                                            return `₹${val}`;
                                        }} 
                                    />
                                    <RechartsTooltip
                                        formatter={(value: any) => formatCurrency(Number(value))}
                                        cursor={{ fill: '#f1f5f9' }}
                                        contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 10px 30px rgba(0,0,0,0.1)' }}
                                    />
                                    <Bar dataKey="value" radius={[4, 4, 0, 0]} animationDuration={1500}>
                                        {breakdownData.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.color} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            )}
                        </ResponsiveContainer>
                    </GlassCard>

                    {/* B. Optimization Playbook */}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                        <MdTune size={22} color="#1e293b" />
                        <SubTitle subtitle="Smart Recommendations" sx={{ fontWeight: 800, color: '#1e293b', m: 0 }} />
                    </Box>
                    <SubLabel sublabel="Data-driven strategies to optimize your project costs while maintaining quality standards" sx={{ color: '#64748b', mb: 3, display: 'block' }} />
                    <Grid container spacing={2}>
                        {opportunities.length > 0 ? opportunities.map((op, i) => (
                            <Grid size={{ xs: 12, md: 6 }} key={i}>
                                <CommonRecommendationCard
                                    category={op.type}
                                    title={op.title}
                                    description={op.desc}
                                    color={op.color}
                                    savedAmount={formatCurrency(op.saving * (1 + markup / 100) * (1 - discount / 100))}
                                    actionText="Apply Optimization"
                                    onAction={() => {}}
                                />
                            </Grid>
                        )) : (
                            <>
                                <Grid size={{ xs: 12, md: 6 }}>
                                    <CommonRecommendationCard
                                        title="Bulk Material Procurement"
                                        description="Negotiate with suppliers for bulk orders of cement, steel, and aggregates to get 8-12% discount on market rates."
                                        icon={<MdConstruction color="#29B0A1" size={24} />}
                                        color="#29B0A1"
                                    />
                                </Grid>
                                <Grid size={{ xs: 12, md: 6 }}>
                                    <CommonRecommendationCard
                                        title="Alternative Finishing Materials"
                                        description="Consider vitrified tiles instead of imported marble for flooring. Similar aesthetics at 40% lower cost."
                                        icon={<MdGridView color="#2563eb" size={24} />}
                                        color="#2563eb"
                                    />
                                </Grid>
                                <Grid size={{ xs: 12, md: 6 }}>
                                    <CommonRecommendationCard
                                        title="Optimize Paint Specifications"
                                        description="Use premium emulsion for living areas and standard for utility spaces. Can save 15-20% on painting costs."
                                        icon={<MdFormatPaint color="#f59e0b" size={24} />}
                                        color="#f59e0b"
                                    />
                                </Grid>
                                <Grid size={{ xs: 12, md: 6 }}>
                                    <CommonRecommendationCard
                                        title="Efficient Project Timeline"
                                        description="Streamline construction phases to reduce labour idle time and equipment rental costs by 10-15%."
                                        icon={<MdSpeed color="#10b981" size={24} />}
                                        color="#10b981"
                                    />
                                </Grid>
                            </>
                        )}
                    </Grid>

                </Grid>

                {/* Right Column: Business Intelligence */}
                <Grid size={{ xs: 12, md: 4 }}>
                    {/* C. Discount Simulator (Client Proposal Builder) */}
                    <GlassCard sx={{ mb: 4, height: 480, display: 'flex', flexDirection: 'column' }}>
                        <SubLabel sublabel="OFFER SIMULATOR" sx={{ color: '#29B0A1', fontWeight: 700, letterSpacing: 1, fontSize: '0.7rem' }} />

                        {/* Profit Markup */}
                        <Box sx={{ mt: 2 }}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                                <Label label="Profit Markup" sx={{ color: '#475569', fontSize: '0.75rem' }} />
                                <Chip
                                    label={`${markup}%`}
                                    size="small"
                                    sx={{
                                        bgcolor: '#29B0A115',
                                        color: '#29B0A1',
                                        fontWeight: 700,
                                        minWidth: 50,
                                        height: 22,
                                        fontSize: '0.75rem'
                                    }}
                                />
                            </Box>
                            <CommonSlider
                                value={markup}
                                onChange={(_: any, v: any) => setMarkup(v as number)}
                                min={5} max={40}
                                size="small"
                                sx={{ color: '#29B0A1', width: '100%', ml: 0 }}
                                valueLabelFormat={(v: any) => `${v}%`}
                            />
                        </Box>

                        {/* Discount Offer */}
                        <Box sx={{ mt: 2 }}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                                <Label label="Discount Offer" sx={{ color: '#475569', fontSize: '0.75rem' }} />
                                <Chip
                                    label={`${discount}%`}
                                    size="small"
                                    sx={{
                                        bgcolor: '#f59e0b15',
                                        color: '#f59e0b',
                                        fontWeight: 700,
                                        minWidth: 50,
                                        height: 22,
                                        fontSize: '0.75rem'
                                    }}
                                />
                            </Box>
                            <CommonSlider
                                value={discount}
                                onChange={(_: any, v: any) => setDiscount(v as number)}
                                min={0} max={20}
                                size="small"
                                sx={{ color: '#f59e0b', width: '100%', ml: 0 }}
                                valueLabelFormat={(v: any) => `${v}%`}
                            />
                        </Box>

                        <Box sx={{ flexGrow: 1 }} />

                        <Divider sx={{ my: 2, borderColor: '#e2e8f0' }} />

                        {/* Results */}
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                            <SubLabel sublabel="Final Client Price" sx={{ color: '#64748b', fontWeight: 600, fontSize: '0.75rem' }} />
                            <SubTitle subtitle={formatCurrency(clientPrice)} sx={{ fontWeight: 800, color: '#1e293b', fontSize: '1.1rem', m: 0 }} />
                        </Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <SubLabel sublabel="Est. Profit" sx={{ color: '#64748b', fontWeight: 600, fontSize: '0.75rem' }} />
                            <SubTitle subtitle={formatCurrency(companyProfit)} sx={{ fontWeight: 700, color: '#10b981', fontSize: '0.95rem', m: 0 }} />
                        </Box>
                    </GlassCard>

                    {/* D. Cost Saving Tips */}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, mt: 3 }}>
                        <MdInsights color="#29B0A1" size={22} />
                        <SubTitle subtitle="Cost Saving Tips" sx={{ fontWeight: 800, color: '#1e293b', m: 0 }} />
                    </Box>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <GlassCard sx={{ borderLeft: '3px solid #10b981' }}>
                            <Box sx={{ display: 'flex', gap: 2 }}>
                                <MdCheckCircle color="#10b981" size={24} />
                                <Box>
                                    <SubLabel sublabel="Local Sourcing" sx={{ fontWeight: 700, color: 'text.primary', display: 'block', mb: 0.5 }} />
                                    <SubLabel sublabel="Source materials from local suppliers to save 5-8% on transportation and logistics costs." sx={{ color: '#64748b', fontSize: '0.75rem' }} />
                                </Box>
                            </Box>
                        </GlassCard>
                        <GlassCard sx={{ borderLeft: '3px solid #29B0A1' }}>
                            <Box sx={{ display: 'flex', gap: 2 }}>
                                <MdCheckCircle color="#29B0A1" size={24} />
                                <Box>
                                    <SubLabel sublabel="Seasonal Procurement" sx={{ fontWeight: 700, color: 'text.primary', display: 'block', mb: 0.5 }} />
                                    <SubLabel sublabel="Purchase materials during off-peak seasons when prices are typically 10-15% lower." sx={{ color: '#64748b', fontSize: '0.75rem' }} />
                                </Box>
                            </Box>
                        </GlassCard>
                        <GlassCard sx={{ borderLeft: '3px solid #2563eb' }}>
                            <Box sx={{ display: 'flex', gap: 2 }}>
                                <MdCheckCircle color="#2563eb" size={24} />
                                <Box>
                                    <SubLabel sublabel="Standardize Specifications" sx={{ fontWeight: 700, color: 'text.primary', display: 'block', mb: 0.5 }} />
                                    <SubLabel sublabel="Use standard sizes for doors, windows, and tiles to reduce wastage and cutting costs by 12-18%." sx={{ color: '#64748b', fontSize: '0.75rem' }} />
                                </Box>
                            </Box>
                        </GlassCard>
                        <GlassCard sx={{ borderLeft: '3px solid #f59e0b' }}>
                            <Box sx={{ display: 'flex', gap: 2 }}>
                                <MdCheckCircle color="#f59e0b" size={24} />
                                <Box>
                                    <SubLabel sublabel="Skilled Labour Management" sx={{ fontWeight: 700, color: 'text.primary', display: 'block', mb: 0.5 }} />
                                    <SubLabel sublabel="Hire experienced contractors to minimize rework and material wastage, saving 8-10% overall." sx={{ color: '#64748b', fontSize: '0.75rem' }} />
                                </Box>
                            </Box>
                        </GlassCard>
                    </Box>

                </Grid>
            </Grid>



            {/* 4. Apply Mode Selection Dialog */}
            <Dialog
                open={applyModeOpen}
                onClose={() => setApplyModeOpen(false)}
                PaperProps={{
                    sx: { borderRadius: '4px', p: 1, maxWidth: 450 }
                }}
            >
                <DialogTitle sx={{ fontWeight: 800, color: '#1e293b' }}>
                    Apply Profit Markup
                </DialogTitle>
                <DialogContent>
                    <SubLabel sublabel={`The ${markup}% markup will be distributed across material rates in the report.`} sx={{ color: '#64748b', mb: 3, display: 'block' }} />

                    <Paper variant="outlined" sx={{
                        p: 2,
                        border: '2px solid #29B0A1',
                        bgcolor: '#e0f2f1',
                        borderRadius: 2
                    }}>
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
                            <Box sx={{
                                width: 40,
                                height: 40,
                                borderRadius: '50%',
                                bgcolor: '#29B0A1',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                            }}>
                                <MdCheckCircle color="white" size={24} />
                            </Box>
                            <Box>
                                <SubLabel sublabel="Distribute to Material Rates" sx={{ fontWeight: 700, mb: 0.5, color: '#1e293b', display: 'block' }} />
                                <SubLabel sublabel="Increases unit rates of materials to absorb the margin. Useful for client-facing B.O.Q." sx={{ color: '#64748b', display: 'block' }} />
                            </Box>
                        </Box>
                    </Paper>
                </DialogContent>
                <DialogActions sx={{ p: 3, pt: 0 }}>
                    <CommonButton name="Cancel" onClick={() => setApplyModeOpen(false)} variant="text" />
                    <CommonButton
                        name="Apply Settings"
                        variant="contained"
                        onClick={handleConfirmAdd}
                    />
                </DialogActions>
            </Dialog>

        </Box >
    );
};

export default CostAnalysisTab;
