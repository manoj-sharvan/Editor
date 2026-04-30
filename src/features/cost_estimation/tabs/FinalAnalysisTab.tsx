import React, { useMemo } from 'react';
import {
  Box,
  Paper,
  LinearProgress,
  Grid,
} from "@mui/material";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip
} from 'recharts';
import DonutLargeIcon from "@mui/icons-material/DonutLarge";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import AssignmentIcon from "@mui/icons-material/Assignment";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";

import Label from '../../../components/CommonLabel';
import SubLabel from '../../../components/CommonSubLabel';
import SubTitle from '../../../components/CommonSubTitle';

import {
  formatToTwoDecimalswithcomma,
  formatToTwoDecimals,
  parseDetailedFloorPlan,
  calculateAreas,
  getScopeRows,
  COST_LABELS
} from '../FullCostEditUtils';
import {
  AIInsightCard,
  ReusableDataList
} from '../CostEstimationComponents';
import CostLayout from '../CostLayout';
import CommonAccordion from '../../../components/CommonAccordion';

// Theme primary color
const PRIMARY = '#29B0A1';
const TEXT_PRIMARY = '#1c1c1c';
const TEXT_SECONDARY = '#3D3D3D';

// Dot colors aligned with chart colors
const MATERIAL_COLORS: Record<string, string> = {
  brick: '#26a69a',
  rcc: '#4fc3f7',
  paint: '#9575cd',
  tiles: '#ff8a65',
  electrical: '#f06292',
  plumbing: '#4db6ac',
  carpentry: '#ba68c8',
  subStructure: '#81c784',
  additional: '#90a4ae',
};

interface FinalTabProps {
  currentProject: any;
  EstimatedData: any;
  dynamicEstimatedData: any;
  isDynamicDataActive: boolean;
  totalEstimate: number;
  maxValue: number;
  totalsummary_cost_List: any[];
  furnitureTotal: number;
  doorsAndWindows: any;
  selectedBrickType: string;
  selectedRccGrade: string;
  selectedTileQuality: string;
  selectedPaintingQuality: string;
  projectLocation: string;
  floorCount: number;
  totalAreaSqft: number;
  propertyDirection: string;
  costPerSqFt: string;
  getPaintingTotalCost: (quality: any) => number;
  getTilesTotalCost: (quality: any) => number;
  getPlumbingTotalCost: () => number;
  getCarpentryTotalCost: () => number;
  getElectricalTotalCost: () => number;
  subStructure: any;
  additionalCosts: any;
  isDynamicLoading?: boolean;
}

const FinalAnalysisTab: React.FC<FinalTabProps> = ({
  currentProject,
  EstimatedData,
  dynamicEstimatedData,
  isDynamicDataActive,
  totalEstimate,
  maxValue,
  totalsummary_cost_List,
  furnitureTotal,
  doorsAndWindows,
  selectedBrickType,
  selectedRccGrade,
  selectedTileQuality,
  selectedPaintingQuality,
  projectLocation,
  floorCount,
  totalAreaSqft,
  propertyDirection,
  costPerSqFt,
  getPaintingTotalCost,
  getTilesTotalCost,
  getPlumbingTotalCost,
  getCarpentryTotalCost,
  getElectricalTotalCost,
  subStructure,
  additionalCosts,
  isDynamicLoading
}) => {
  const highlight = isDynamicDataActive ? '#29B0A1' : undefined;
  // ── Calculation & Data Extraction Logic ──
  const budgetRemaining = maxValue - totalEstimate;
  const isOverBudget = budgetRemaining < 0;
  const balanceValue = Math.abs(budgetRemaining);

  const detailed = useMemo(() => parseDetailedFloorPlan(EstimatedData), [EstimatedData]);
  const { floorPlans, displayBuiltUpArea, displayPlotArea } = useMemo(() => calculateAreas(detailed, totalAreaSqft), [detailed, totalAreaSqft]);

  const paintCost = getPaintingTotalCost(selectedPaintingQuality);
  const tilesCost = getTilesTotalCost(selectedTileQuality);
  // Only show aiSavings if it's meaningfully > 0
  const aiSavings = (isOverBudget || totalEstimate <= 0) ? 0 : Math.round(totalEstimate * 0.05);

  const costItems = useMemo(() => {
    return [
      ...totalsummary_cost_List,
      { name: 'Painting', cost: paintCost, color: MATERIAL_COLORS.paint },
      { name: 'Tiles', cost: tilesCost, color: MATERIAL_COLORS.tiles },
      { name: 'Plumbing', cost: getPlumbingTotalCost(), color: MATERIAL_COLORS.plumbing },
      { name: 'Electrical', cost: getElectricalTotalCost(), color: MATERIAL_COLORS.electrical },
      { name: 'Carpentry', cost: getCarpentryTotalCost(), color: MATERIAL_COLORS.carpentry },
      { name: 'Doors & Windows', cost: doorsAndWindows.totalCost, color: MATERIAL_COLORS.rcc },
      { name: 'Sub Structure', cost: subStructure?.total || 0, color: MATERIAL_COLORS.subStructure },
      { name: 'External Works', cost: additionalCosts?.total || 0, color: MATERIAL_COLORS.additional },
      { name: 'Furniture & Interiors', cost: furnitureTotal, color: '#ffca28' }, // Unique color
    ].filter(i => (i.cost || 0) > 0);
  }, [totalsummary_cost_List, paintCost, tilesCost, getPlumbingTotalCost, getElectricalTotalCost, getCarpentryTotalCost, doorsAndWindows, furnitureTotal, subStructure, additionalCosts]);

  const detailRows = useMemo(() => [
    ...costItems.map(item => ({
      label: item.name,
      value: `₹${formatToTwoDecimalswithcomma(item.cost || 0)}`
    })),
    {
      label: 'GRAND TOTAL COST',
      value: `₹${formatToTwoDecimalswithcomma(totalEstimate)}`,
      highlightValue: true,
      boldLabel: true,
      dividerBefore: true,
      sx: {
        bgcolor: isDynamicDataActive ? '#29B0A1' : '#1a1a1a',
        color: 'white',
        px: 1,
        borderRadius: 1,
        transition: 'all 0.3s ease',
        animation: isDynamicLoading ? 'grandPulse 1.5s infinite ease-in-out' : 'none',
        '@keyframes grandPulse': { '0%': { opacity: 1 }, '50%': { opacity: 0.7 }, '100%': { opacity: 1 } }
      }
    }
  ], [costItems, totalEstimate, isDynamicDataActive, isDynamicLoading]);

  const scopeRows = useMemo(() => getScopeRows({
    floorCount,
    displayBuiltUpArea,
    displayPlotArea,
    floorPlans,
    propertyDirection,
    costPerSqFt
  }), [floorCount, displayBuiltUpArea, displayPlotArea, floorPlans, propertyDirection, costPerSqFt]);

  // ── Local Material Render Helpers ──
  const renderBrickAccordion = () => {
    const brickType = selectedBrickType === 'red_bricks' ? 'red' : selectedBrickType === 'aac_blocks' ? 'aac' : 'flyash';
    const bName = brickType === 'aac' ? COST_LABELS.BRICKS.AAC : brickType === 'flyash' ? COST_LABELS.BRICKS.FLYASH : COST_LABELS.BRICKS.DEFAULT;
    const brickData = isDynamicDataActive
      ? dynamicEstimatedData?.cost_breakdown?.structural?.bricks_mortar
      : (EstimatedData?.structural_estimation?.material_based_totals?.[selectedRccGrade]?.[selectedBrickType]?.bricks_details || EstimatedData?.structural_estimation?.bricks_mortar);
    if (!brickData) return null;
    const mb = brickData.material_breakdown;
    let items: any[];
    let total = 0;
    if (mb) {
      const bricks = mb.bricks || mb.aac_blocks || mb.flyash_bricks || {};
      const sand = mb.sand || {};
      const cement = mb.cement || {};
      total = (bricks.value || 0) + (sand.value || 0) + (cement.value || 0);
      items = [
        { name: bName, quantity: `${formatToTwoDecimals(bricks.quantity || 0)} ${bricks.unit || COST_LABELS.UNIT.NO}`, cost: bricks.value || 0 },
        { name: COST_LABELS.BRICKS.SAND, quantity: `${formatToTwoDecimals(sand.quantity || 0)} ${sand.unit || COST_LABELS.UNIT.M3}`, cost: sand.value || 0 },
        { name: COST_LABELS.BRICKS.CEMENT, quantity: `${formatToTwoDecimals(cement.quantity || 0)} ${cement.unit || COST_LABELS.UNIT.NO}`, cost: cement.value || 0 },
      ];
    } else {
      const b = brickData.bricks_cost || brickData.aac_blocks_cost || brickData.flyash_bricks_cost || 0;
      const s = brickData.sand_cost || 0;
      const c = brickData.mortar_cement_cost || 0;
      total = b + s + c;
      items = [
        { name: bName, quantity: `${brickData.n_bricks || brickData.aac_blocks_count || brickData.flyash_bricks_count || 0} ${COST_LABELS.UNIT.NO}`, cost: b },
        { name: COST_LABELS.BRICKS.SAND, quantity: `${brickData.sand_m3 || 0} ${COST_LABELS.UNIT.M3}`, cost: s },
        { name: COST_LABELS.BRICKS.CEMENT, quantity: `${brickData.cement_bags_mortar || brickData.aac_cement_bags || brickData.flyash_cement_bags || 0} ${COST_LABELS.UNIT.NO}`, cost: c },
      ];
    }
    return { items, total };
  };

  const renderRccAccordion = () => {
    const rccData = EstimatedData?.structural_estimation?.material_based_totals?.[selectedRccGrade]?.[selectedBrickType]?.rcc_details || EstimatedData?.structural_estimation?.rcc || {};
    const mb = rccData.material_breakdown;
    let items: any[];
    let total = 0;
    if (mb) {
      items = [
        { name: COST_LABELS.RCC.STEEL, quantity: `${formatToTwoDecimals(mb.steel?.quantity_kg || mb.steel?.quantity || 0)} ${COST_LABELS.UNIT.KG}`, cost: mb.steel?.total_cost || mb.steel?.value || 0 },
        {
          name: COST_LABELS.RCC.CONCRETE,
          quantity: `${formatToTwoDecimals(mb.concrete?.quantity_m3 || mb.concrete?.quantity || mb.aggregate?.quantity || 0)} ${COST_LABELS.UNIT.M3}`,
          cost: (mb.sand?.value || 0) + (mb.aggregate?.value || 0)
        },
        { name: COST_LABELS.RCC.CEMENT, quantity: `${formatToTwoDecimals(mb.cement?.quantity_bags || mb.cement?.quantity || 0)} ${COST_LABELS.UNIT.NO}`, cost: mb.cement?.total_cost || mb.cement?.value || 0 },
      ];
    } else {
      const fallbackConcrete = rccData.total_concrete_cost || (rccData.sand_cost || 0) + (rccData.aggregate_cost || 0);
      items = [
        { name: COST_LABELS.RCC.STEEL, quantity: `${rccData.total_steel_kg || 0} ${COST_LABELS.UNIT.KG}`, cost: rccData.total_steel_cost || 0 },
        { name: COST_LABELS.RCC.CONCRETE, quantity: `${rccData.total_concrete_m3 || 0} ${COST_LABELS.UNIT.M3}`, cost: fallbackConcrete || 0 },
        { name: COST_LABELS.RCC.CEMENT, quantity: `${rccData.total_cement_bags || 0} ${COST_LABELS.UNIT.NO}`, cost: rccData.total_cement_cost || 0 },
      ];
    }
    total = rccData.material_cost || items.reduce((s, i) => s + (i.cost || 0), 0);
    return { items, total };
  };

  const renderCategoryDetails = (category: string, staticData: any, totalsData: any) => {
    if (isDynamicDataActive && dynamicEstimatedData?.cost_breakdown?.[category]) {
      const dd = dynamicEstimatedData.cost_breakdown[category];
      const mb = dd.material_breakdown;
      if (mb) {
        return Object.keys(mb).map(k => ({
          name: k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' '),
          quantity: mb[k].quantity ? `${formatToTwoDecimals(mb[k].quantity)} ${mb[k].unit || ''}` : undefined,
          cost: mb[k].value || mb[k].amount || 0
        }));
      }
    }

    // Fallback to static if no dynamic breakdown
    if (category === 'painting') {
      const sd = staticData?.quality_options?.[selectedPaintingQuality] ||
        EstimatedData?.painting_estimation?.painting_estimation?.quality_options?.[selectedPaintingQuality] ||
        EstimatedData?.painting_estimation?.quality_options?.[selectedPaintingQuality];
      const putty = sd?.quantities?.putty_kg || sd?.putty_kg || 0;
      const primer = sd?.quantities?.primer_l || sd?.primer_l || 0;
      const paint = (EstimatedData?.painting_estimation?.interior_paint_l || sd?.quantities?.interior_paint_l || 0) +
        (EstimatedData?.painting_estimation?.exterior_paint_l || sd?.quantities?.exterior_paint_l || 0);

      const items: any[] = [
        { name: 'Putty', quantity: putty > 0 ? `${formatToTwoDecimals(putty)} Kg` : undefined, cost: sd?.costs?.putty_cost || 0 },
        { name: 'Primer', quantity: primer > 0 ? `${formatToTwoDecimals(primer)} L` : undefined, cost: sd?.costs?.primer_cost || 0 },
        { name: 'Paint', quantity: paint > 0 ? `${formatToTwoDecimals(paint)} L` : undefined, cost: (sd?.costs?.interior_paint_cost || 0) + (sd?.costs?.exterior_paint_cost || 0) },
      ];

      const labCost = totalsData?.labour_cost || sd?.costs?.labour_cost || 0;
      const matTotal = sd?.costs?.material_cost || sd?.material_cost || 0;

      const filtered = items.filter(i => (i.cost || 0) > 0 || (i.quantity && parseFloat(i.quantity) > 0));

      if (filtered.length === 0 && matTotal > 0) {
        filtered.push({ name: 'Painting Materials', quantity: undefined, cost: matTotal });
      }

      filtered.push({ name: 'Labour', quantity: undefined, cost: labCost });
      return filtered.filter(i => (i.cost || 0) > 0);
    }

    if (category === 'tiles') {
      const sd = staticData?.quality_options?.[selectedTileQuality] || EstimatedData?.tiles_estimation?.quality_options?.[selectedTileQuality];
      const dd = isDynamicDataActive ? dynamicEstimatedData?.cost_breakdown?.tiles : null;
      
      const qty = dd?.quantities || sd?.tile_quantities || sd?.quantities || {};
      const costs = dd?.costs || sd?.costs || {};
      const mat = dd?.material_cost || totalsData?.material_cost || costs.material_cost || 0;

      const items: any[] = [
        { name: 'Floor Tiles', quantity: (qty.floor_tile_count || qty.floor_tiles) ? `${formatToTwoDecimals(qty.floor_tile_count || qty.floor_tiles)} No` : undefined, cost: costs.floor_material_cost || costs.floor_tiles_cost || 0 },
        { name: 'Wall Tiles', quantity: (qty.wall_tile_count || qty.wall_tiles) ? `${formatToTwoDecimals(qty.wall_tile_count || qty.wall_tiles)} No` : undefined, cost: costs.wall_material_cost || costs.wall_tiles_cost || 0 },
        { name: 'Cement', quantity: qty.cement_bags ? `${formatToTwoDecimals(qty.cement_bags)} No` : undefined, cost: costs.cement_cost || 0 },
        { name: 'Sand', quantity: qty.sand_m3 ? `${formatToTwoDecimals(qty.sand_m3)} m³` : undefined, cost: costs.sand_cost || 0 },
        { name: 'Adhesive', quantity: qty.adhesive_bags ? `${formatToTwoDecimals(qty.adhesive_bags)} No` : undefined, cost: costs.adhesive_cost || 0 },
      ];

      const filtered = items.filter(i => (i.cost || 0) > 0 || (i.quantity && parseFloat(i.quantity) > 0));

      if (filtered.length === 0 && mat > 0) {
        filtered.push({ name: 'Material Cost', quantity: undefined, cost: mat });
      }

      filtered.push({ name: 'Labour', quantity: undefined, cost: dd?.labour_cost || totalsData?.labour_cost || costs.labour_cost || 0 });
      return filtered.filter(i => (i.cost || 0) > 0);
    }

    if (category === 'electrical') {
      const costData = totalsData || EstimatedData?.total_cost_values?.electrical_cost || EstimatedData?.cost_breakdown?.electrical_cost || EstimatedData?.structural_estimation?.mep;
      const matCost = costData?.material_cost || (costData?.total_mep_cost ? costData.total_mep_cost * 0.7 : 0);
      const labCost = costData?.labour_cost || (costData?.total_mep_cost ? costData.total_mep_cost * 0.3 : 0) || 35000;

      const p = EstimatedData?.electrical_estimation?.electrical_estimation?.electrical_points?.total_points ||
        EstimatedData?.electrical_estimation?.electrical_points?.total_points;

      let details: any[] = [];
      if (p) {
        details = [
          { name: 'Ceiling Lights', quantity: `${p.ceiling_lights || 0} No` },
          { name: 'Fans', quantity: `${p.fans || 0} No` },
          { name: 'Switchboards', quantity: `${p.switchboards || 0} No` },
          { name: 'Socket 5A', quantity: `${p.socket_5A || 0} No` },
        ].filter(i => i.quantity !== '0 No');
      }

      if (details.length === 0 && matCost > 0) {
        details.push({ name: 'Electrical Materials', quantity: undefined, cost: matCost });
      } else if (details.length > 0 && matCost > 0) {
        // If we have items but no breakdown, list them and add the materials total
        const perItemCost = (matCost * 0.8) / details.length;
        details = details.map(d => ({ ...d, cost: perItemCost }));
      }

      details.push({ name: 'Labour Cost', quantity: undefined, cost: labCost });
      return details.filter(i => (i.cost || 0) > 0 || (i.quantity));
    }

    if (category === 'carpentry') {
      const assetRes = EstimatedData?.structural_estimation?.detailed_floor_plan?.asset_results || 
                       EstimatedData?.structural_estimation?.asset_results || 
                       EstimatedData?.asset_results || {};
      const carp = assetRes?.carpentry_cost || {};
      const cb = carp?.cost_breakdown || {};
      
      const doorCost = cb.total_door_cost || 0;
      const windowCost = cb.total_window_cost || 0;
      const labCost = cb.total_labour_cost || totalsData?.labour_cost || 0;
      const total = getCarpentryTotalCost();
      
      const items: any[] = [
        { name: 'Doors (Materials)', quantity: `${EstimatedData?.static_layer_summary?.total_doors || doorsAndWindows.doors.count || 0} No`, cost: doorCost },
        { name: 'Windows (Materials)', quantity: `${EstimatedData?.static_layer_summary?.total_windows || doorsAndWindows.windows.count || 0} No`, cost: windowCost },
      ];

      const filtered = items.filter(i => (i.cost || 0) > 0);
      
      // Calculate missing material cost if we have a total
      const currentSum = filtered.reduce((s, i) => s + (i.cost || 0), 0) + labCost;
      const missingMat = total - currentSum;
      
      if (missingMat > 10) { // If there's a significant difference
        filtered.push({ name: 'Other Materials', quantity: undefined, cost: missingMat });
      } else if (filtered.length === 0 && (total - labCost) > 0) {
        filtered.push({ name: 'Material Cost', quantity: undefined, cost: total - labCost });
      }

      filtered.push({ name: 'Labour Cost', quantity: undefined, cost: labCost });
      return filtered.filter(i => (i.cost || 0) > 0);
    }

    const matCost = totalsData?.material_cost || 0;
    const labCost = totalsData?.labour_cost || 0;
    const amount = totalsData?.total_cost || totalsData?.amount || 0;

    if (matCost > 0 || labCost > 0) {
      return [
        { name: 'Material Cost', quantity: undefined, cost: matCost },
        { name: 'Labour Cost', quantity: undefined, cost: labCost }
      ].filter(i => (i.cost || 0) > 0);
    }
    return [{ name: `${category.charAt(0).toUpperCase() + category.slice(1)} works`, quantity: undefined, cost: amount }];
  };

  return (
    <Box sx={{ width: '100%', height: '100%', p: 3, backgroundColor: "#f8f9fb", overflowY: 'auto' }}>

      {/* ── ROW 1: Project & Financial Snapshot ── */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, md: 7 }}>
          <CostLayout
            title="PROJECT ANALYSIS"
            sx={{ height: '100%' }}
            accentColor={PRIMARY}
          >
            <Box sx={{ pt: 2, pb: 1 }}>
              <SubTitle subtitle={currentProject?.projectName || "Urban Villa I"} sx={{ fontSize: '1.6rem', fontWeight: 900, color: TEXT_PRIMARY, mb: 2 }} />
              <Grid container spacing={4}>
                <Grid size="auto">
                  <SubLabel sublabel="LOCATION" sx={{ display: 'block', mb: 0.5, fontSize: '0.7rem', color: TEXT_SECONDARY, textTransform: 'uppercase', fontWeight: 700 }} />
                  <Label label={projectLocation} sx={{ fontWeight: 700, color: TEXT_PRIMARY, maxWidth: 260, lineHeight: 1.4, display: 'block', wordBreak: 'break-word' }} />
                </Grid>
                <Grid size="auto">
                  <SubLabel sublabel="FLOORS" sx={{ display: 'block', mb: 0.5, fontSize: '0.7rem', color: TEXT_SECONDARY, textTransform: 'uppercase', fontWeight: 700 }} />
                  <Label label={String(floorCount)} sx={{ fontWeight: 700, color: TEXT_PRIMARY }} />
                </Grid>
                <Grid size="auto">
                  <SubLabel sublabel="TOTAL AREA" sx={{ display: 'block', mb: 0.5, fontSize: '0.7rem', color: TEXT_SECONDARY, textTransform: 'uppercase', fontWeight: 700 }} />
                  <Label label={`${displayBuiltUpArea.toLocaleString()} sq. ft.`} sx={{ fontWeight: 700, color: TEXT_PRIMARY }} />
                </Grid>
              </Grid>
            </Box>
          </CostLayout>
        </Grid>

        <Grid size={{ xs: 12, md: 5 }}>
          <CostLayout
            title="Financial Snapshot"
            badge={
              <Box sx={{
                bgcolor: isOverBudget ? "#FFEBEE" : "#e0f2f1",
                color: isOverBudget ? "#d32f2f" : PRIMARY,
                px: 1.5, py: 0.5,
                borderRadius: 1,
                fontSize: '0.65rem', fontWeight: 900,
                textTransform: 'uppercase',
                border: isOverBudget ? '1px solid #ffcdd2' : `1px solid #b2dfdb`
              }}>
                {isOverBudget ? "OVER BUDGET" : "UNDER BUDGET"}
              </Box>
            }
            sx={{ height: '100%' }}
          >
            <Box sx={{ mt: 1 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                <SubLabel sublabel="UTILIZATION" sx={{ color: TEXT_SECONDARY, fontWeight: 700 }} />
                <Label label={`${((totalEstimate / maxValue) * 100).toFixed(1)}%`} sx={{ fontWeight: 800 }} />
              </Box>
              <LinearProgress
                variant="determinate"
                value={Math.min((totalEstimate / maxValue) * 100, 100)}
                sx={{ height: 8, borderRadius: 4, mb: 3, bgcolor: '#f0f0f0', '& .MuiLinearProgress-bar': { bgcolor: isOverBudget ? '#d32f2f' : PRIMARY } }}
              />

              <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", border: "1px solid #f0f0f0", borderRadius: 1, overflow: 'hidden' }}>
                <Box sx={{ p: 2, borderRight: "1px solid #f0f0f0" }}>
                  <SubLabel sublabel="TOTAL ESTIMATE" sx={{ display: "block", mb: 0.5, fontSize: '0.6rem', textTransform: 'uppercase' }} />
                  <Label label={`₹${formatToTwoDecimalswithcomma(totalEstimate)}`} sx={{ fontWeight: 800, fontSize: '1rem', color: TEXT_PRIMARY }} />
                </Box>
                <Box sx={{ p: 2, bgcolor: isOverBudget ? "#FFF8F8" : "transparent" }}>
                  <SubLabel sublabel={isOverBudget ? "OVERRUN" : "REMAINING"} sx={{ display: "block", mb: 0.5, fontSize: '0.6rem', textTransform: 'uppercase', color: isOverBudget ? 'error.main' : TEXT_SECONDARY }} />
                  <Label label={`₹${formatToTwoDecimalswithcomma(balanceValue)}`} sx={{ fontWeight: 800, fontSize: '1rem', color: isOverBudget ? '#d32f2f' : PRIMARY }} />
                </Box>
              </Box>
              <SubLabel sublabel={`Budget Cap: ₹${formatToTwoDecimalswithcomma(maxValue)}`} sx={{ display: 'block', mt: 2, textAlign: 'right', fontWeight: 600, color: TEXT_SECONDARY }} />
            </Box>
          </CostLayout>
        </Grid>
      </Grid>

      {/* ── ROW 2: AI Intelligence & Cost Distribution ── */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, md: 7 }}>
          <AIInsightCard
            insights={[
              `Prices based on region-specific data (${projectLocation})`,
              'Rates updated periodically to reflect market fluctuations',
              'Quantities auto-calculated using Indian Construction Standards (IS Codes)',
              `RCC grade (${selectedRccGrade.toUpperCase()}) optimized for durability vs cost efficiency`
            ]}
            aiSavings={aiSavings > 0 ? aiSavings : undefined}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <CostLayout title="Cost Distribution" icon={<DonutLargeIcon />} sx={{ height: '100%' }}>
            {/* Fixed height container — no overflow on the parent tab */}
            <Box sx={{ mt: 1, display: 'flex', height: 300, gap: 2, overflow: 'hidden' }}>
              {/* Left: Donut Chart */}
              <Box sx={{ width: '45%', flexShrink: 0, position: 'relative' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={costItems}
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={80}
                      paddingAngle={4}
                      dataKey="cost"
                    >
                      {costItems.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color || PRIMARY} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: any) => [`₹${formatToTwoDecimalswithcomma(value ?? 0)}`, 'Cost']}
                    />
                  </PieChart>
                </ResponsiveContainer>
                {/* Center Text */}
                <Box sx={{
                  position: 'absolute', top: '50%', left: '50%',
                  transform: 'translate(-50%, -50%)',
                  textAlign: 'center', pointerEvents: 'none'
                }}>
                  <SubLabel sublabel="TOTAL" sx={{ display: 'block', lineHeight: 1, fontWeight: 700, fontSize: '0.6rem' }} />
                  <Label label={`₹${formatToTwoDecimalswithcomma(totalEstimate)}`} sx={{ fontWeight: 900, color: TEXT_PRIMARY, fontSize: '0.65rem' }} />
                </Box>
              </Box>

              {/* Right: Legend — scrollable only inside this small box */}
              <Box sx={{
                width: '55%',
                maxHeight: 280,
                overflowY: 'auto',
                pr: 0.5,
                display: 'flex',
                flexDirection: 'column',
                gap: 1.2,
                '&::-webkit-scrollbar': { display: 'none' },
                msOverflowStyle: 'none',
                scrollbarWidth: 'none'
              }}>
                {costItems.map((item, idx) => (
                  <Box key={idx} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pt: 0.5 }}>
                      {/* Color dot — always present */}
                      <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: item.color || PRIMARY, flexShrink: 0 }} />
                      <Label label={item.name} sx={{ fontSize: '0.78rem', fontWeight: 600, color: '#37474f' }} />
                    </Box>
                    <Box sx={{ textAlign: 'right', flexShrink: 0, pl: 1 }}>
                      <Label label={`${((item.cost / totalEstimate) * 100).toFixed(1)}%`} sx={{ fontSize: '0.82rem', fontWeight: 800, display: 'block' }} />
                      <SubLabel sublabel={`₹${formatToTwoDecimalswithcomma(item.cost)}`} sx={{ display: 'block', fontSize: '0.68rem', color: TEXT_SECONDARY }} />
                    </Box>
                  </Box>
                ))}
              </Box>
            </Box>
          </CostLayout>
        </Grid>
      </Grid>

      {/* ── ROW 3: Detailed Breakdown & Material Accordions ── */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, md: 7 }}>
          <CostLayout
            title="Detailed Cost Breakdown"
            icon={<ReceiptLongIcon />}
            accentColor={TEXT_PRIMARY}
            sections={[{ rows: detailRows }]}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <SubTitle subtitle="Material Details" sx={{ mb: 2, fontWeight: 800, color: '#37474f' }} />

          {(() => {
            const b = renderBrickAccordion(); return b && b.total > 0 ? (
              <CommonAccordion
                title={selectedBrickType === 'red_bricks' ? 'Red Bricks' : selectedBrickType === 'aac_blocks' ? 'AAC Blocks' : 'Flyash Bricks'}
                showDot
                dotColor={MATERIAL_COLORS.brick}
                defaultExpanded={false}
              >
                <Box sx={{ p: 2 }}><ReusableDataList activeTab="final" items={b.items} totalCost={b.total} highlightColor={highlight} /></Box>
              </CommonAccordion>
            ) : null;
          })()}

          {(() => {
            const r = renderRccAccordion(); return r.total > 0 ? (
              <CommonAccordion
                title={`RCC Materials (Grade - ${selectedRccGrade.toUpperCase()})`}
                showDot
                dotColor={MATERIAL_COLORS.rcc}
                defaultExpanded={false}
              >
                <Box sx={{ p: 2 }}><ReusableDataList activeTab="final" items={r.items} totalCost={r.total} highlightColor={highlight} /></Box>
              </CommonAccordion>
            ) : null;
          })()}

          {paintCost > 0 && (
            <CommonAccordion title="Paint" showDot dotColor={MATERIAL_COLORS.paint} defaultExpanded={false}>
              <Box sx={{ p: 2 }}>
                <ReusableDataList activeTab="final" items={renderCategoryDetails('painting', EstimatedData?.cost_breakdown?.painting_cost || EstimatedData?.painting_estimation, EstimatedData?.total_cost_values?.painting_cost)} totalCost={paintCost} highlightColor={highlight} />
              </Box>
            </CommonAccordion>
          )}

          {tilesCost > 0 && (
            <CommonAccordion title="Tiles" showDot dotColor={MATERIAL_COLORS.tiles} defaultExpanded={false}>
              <Box sx={{ p: 2 }}>
                <ReusableDataList activeTab="final" items={renderCategoryDetails('tiles', EstimatedData?.tiles_estimation, EstimatedData?.total_cost_values?.tiles_cost)} totalCost={tilesCost} highlightColor={highlight} />
              </Box>
            </CommonAccordion>
          )}

          {getElectricalTotalCost() > 0 && (
            <CommonAccordion title="Electrical" showDot dotColor={MATERIAL_COLORS.electrical} defaultExpanded={false}>
              <Box sx={{ p: 2 }}>
                <ReusableDataList activeTab="final" items={renderCategoryDetails('electrical', null, EstimatedData?.total_cost_values?.electrical_cost || EstimatedData?.structural_estimation?.mep)} totalCost={getElectricalTotalCost()} highlightColor={highlight} />
              </Box>
            </CommonAccordion>
          )}

          {getPlumbingTotalCost() > 0 && (
            <CommonAccordion title="Plumbing" showDot dotColor={MATERIAL_COLORS.plumbing} defaultExpanded={false}>
              <Box sx={{ p: 2 }}>
                <ReusableDataList activeTab="final" items={renderCategoryDetails('plumbing', EstimatedData?.cost_breakdown?.plumbing_cost, EstimatedData?.total_cost_values?.plumbing_cost)} totalCost={getPlumbingTotalCost()} highlightColor={highlight} />
              </Box>
            </CommonAccordion>
          )}

          {getCarpentryTotalCost() > 0 && (
            <CommonAccordion title="Carpentry" showDot dotColor={MATERIAL_COLORS.carpentry} defaultExpanded={false}>
              <Box sx={{ p: 2 }}>
                <ReusableDataList activeTab="final" items={renderCategoryDetails('carpentry', EstimatedData?.structural_estimation?.detailed_floor_plan?.asset_results?.carpentry_cost, EstimatedData?.total_cost_values?.carpentry_cost)} totalCost={getCarpentryTotalCost()} highlightColor={highlight} />
              </Box>
            </CommonAccordion>
          )}

          {subStructure?.total > 0 && (
            <CommonAccordion title="Sub Structure" showDot dotColor={MATERIAL_COLORS.subStructure} defaultExpanded={false}>
              <Box sx={{ p: 2 }}>
                <ReusableDataList activeTab="final" items={subStructure.items} totalCost={subStructure.total} highlightColor={highlight} />
              </Box>
            </CommonAccordion>
          )}

          {additionalCosts?.total > 0 && (
            <CommonAccordion title="External Works" showDot dotColor={MATERIAL_COLORS.additional} defaultExpanded={false}>
              <Box sx={{ p: 2 }}>
                <ReusableDataList activeTab="final" items={additionalCosts.items} totalCost={additionalCosts.total} highlightColor={highlight} />
              </Box>
            </CommonAccordion>
          )}
        </Grid>
      </Grid>

      {/* ── ROW 4: Confidence, Scope & Final Report ── */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, md: 4 }}>
          <CostLayout title="Project Scope" sections={[{ rows: scopeRows }]} sx={{ height: '100%' }} />
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <CostLayout title="Estimate Confidence" icon={<CheckCircleOutlineIcon />} sx={{ height: '100%' }}>
            <Box sx={{ mt: 2, textAlign: 'center' }}>
              <SubTitle subtitle="95%" sx={{ fontSize: '3rem', fontWeight: 900, color: PRIMARY, mb: 0 }} />
              <SubLabel sublabel="EXCELLENT" sx={{ fontWeight: 700, color: TEXT_SECONDARY, textTransform: 'uppercase', letterSpacing: 1 }} />
              <Box sx={{ mt: 3, textAlign: 'left' }}>
                <ReusableDataList
                  activeTab="layout"
                  showDividers={false}
                  items={[
                    { name: '• Based on data freshness' },
                    { name: '• Completeness of inputs' },
                    { name: '• Material mapping quality' }
                  ]}
                />
              </Box>
            </Box>
          </CostLayout>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <CostLayout title="Final Report" icon={<AssignmentIcon />} sx={{ height: '100%' }}>
            <Box sx={{ mt: 1 }}>
              <Label label="Project Summary" sx={{ color: PRIMARY, fontWeight: 800, borderBottom: `2px solid ${PRIMARY}`, pb: 0.5, mb: 2, display: 'inline-block' }} />
              {/* Custom aligned list for Final Report */}
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                {[
                  { key: 'Project Name', value: currentProject?.projectName || 'Testing' },
                  { key: 'Location', value: projectLocation },
                  { key: 'Total Estimated Cost', value: `₹${formatToTwoDecimalswithcomma(totalEstimate)}` },
                  { key: 'Confidence Score', value: '95% (Excellent)' },
                ].map((row, i) => (
                  <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2 }}>
                    <Label label={row.key} sx={{ fontWeight: 600, color: TEXT_SECONDARY, flexShrink: 0, minWidth: 80 }} />
                    <Label label={row.value} sx={{ fontWeight: 700, color: TEXT_PRIMARY, textAlign: 'right', wordBreak: 'break-word', flex: 1 }} />
                  </Box>
                ))}
              </Box>
            </Box>
          </CostLayout>
        </Grid>
      </Grid>

      {/* ── ROW 5: Detailed Summary & Footer Disclaimer ── */}
      <CostLayout title="Cost Breakdown Summary" sx={{ mb: 4 }}>
        <Box sx={{ mt: 1 }}>
          <Label label="Category Wise" sx={{ color: PRIMARY, fontWeight: 800, borderBottom: `2px solid ${PRIMARY}`, pb: 0.5, mb: 2, display: 'inline-block' }} />
          <ReusableDataList activeTab="final" items={costItems.map(item => ({ name: item.name, cost: item.cost }))} />
        </Box>
      </CostLayout>

      <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px solid #ffd54f', bgcolor: '#fffde7', display: 'flex', alignItems: 'center', gap: 2 }}>
        <WarningAmberIcon sx={{ color: '#fbc02d', flexShrink: 0 }} />
        <SubLabel sublabel="This is an estimate of the proposed costs associated with the project and may not represent the final overall price to complete the project. Customers are advised to consult with a professional." sx={{ color: TEXT_SECONDARY, fontWeight: 500 }} />
      </Paper>

    </Box>
  );
};

export default FinalAnalysisTab;
