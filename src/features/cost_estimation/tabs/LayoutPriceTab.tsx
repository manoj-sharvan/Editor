import React, { useMemo } from 'react';
import { Box } from '@mui/material';
import Label from '../../../components/CommonLabel';
import CostLayout from '../CostLayout';
import CommonComponentCard from '../../../components/CommonCardComponent';
import CommonSelect from '../../../components/CommonSelect';
import { ReusableDataList, BudgetProgress } from '../CostEstimationComponents';
import { formatToTwoDecimalswithcomma, formatToTwoDecimals, parseDetailedFloorPlan, calculateAreas, getScopeRows, COST_LABELS } from '../FullCostEditUtils';

interface LayoutPriceTabProps {
  showChanges: boolean;
  selectedQuality: string;
  setSelectedQuality: (q: any) => void;
  costPerSqFt: string;
  selectedBrickType: string;
  setSelectedBrickType: (type: any) => void;
  selectedRccGrade: string;
  setSelectedRccGrade: (grade: any) => void;
  isDynamicDataActive: boolean;
  dynamicEstimatedData: any;
  EstimatedData: any;
  selectedTileQuality: "normal" | "budget" | "premium";
  setSelectedTileQuality: (quality: any) => void;
  selectedPaintingQuality: "normal" | "budget" | "premium";
  setSelectedPaintingQuality: (quality: any) => void;
  getCarpentryTotalCost: () => number;
  getPlumbingTotalCost: () => number;
  getTilesTotalCost: (quality: any) => number;
  getPaintingTotalCost: (quality: any) => number;
  getElectricalTotalCost: () => number;
  maxValue: number;
  total: number;
  totalsummary_cost_List: any[];
  propertyDirection: string;
  floorCount: number;
  totalAreaSqft: number;
  doorsAndWindows: { doors: { count: number; cost: number }; windows: { count: number; cost: number }; totalCost: number };
  subStructure: any;
  additionalCosts: any;
  isDynamicLoading?: boolean;
  bricksTotal: number;
  rccTotal: number;
  otherStructural: number;
  selectedSubStructureQuality: "normal" | "budget" | "premium";
  setSelectedSubStructureQuality: (q: any) => void;
  selectedExternalWorksQuality: "normal" | "budget" | "premium";
  setSelectedExternalWorksQuality: (q: any) => void;
  selectedMEPQuality: "normal" | "budget" | "premium";
  setSelectedMEPQuality: (q: any) => void;
}

// ── Local Render Helpers ─────────────────────────────────────────────────────

const renderBrickMaterial = (data: any, type: 'red' | 'aac' | 'flyash') => {
  if (!data) return null;
  const bricks_Name = type === 'aac' ? COST_LABELS.BRICKS.AAC : type === 'flyash' ? COST_LABELS.BRICKS.FLYASH : COST_LABELS.BRICKS.DEFAULT;
  const mb = data.material_breakdown || {};
  const b_mb = type === 'aac' ? (mb.aac_blocks || {}) : type === 'flyash' ? (mb.flyash_bricks || {}) : (mb.bricks || {});
  const s_mb = mb.sand || {};
  const c_mb = mb.cement || {};
  const p_cost = data.plastering_total_cost || 0;

  let b_cost = 0;
  let s_cost = 0;
  let c_cost = 0;
  let b_qty_val = 0;
  let s_qty_val = 0;
  let c_qty_val = 0;

  if (type === 'aac') {
    b_cost = data.aac_blocks_cost || data.aac_total_cost || b_mb.value || b_mb.cost || 0;
    s_cost = data.aac_sand_cost || s_mb.value || s_mb.cost || 0;
    c_cost = data.aac_mortar_cement_cost || data.aac_cement_cost || c_mb.value || c_mb.cost || 0;
    b_qty_val = data.aac_blocks_count || b_mb.quantity || 0;
    s_qty_val = data.aac_sand_m3 || s_mb.quantity || 0;
    c_qty_val = data.aac_cement_bags || c_mb.quantity || 0;
  } else if (type === 'flyash') {
    b_cost = data.flyash_bricks_cost || data.flyash_total_cost || b_mb.value || b_mb.cost || 0;
    s_cost = data.flyash_sand_cost || s_mb.value || s_mb.cost || 0;
    c_cost = data.flyash_mortar_cement_cost || data.flyash_cement_cost || c_mb.value || c_mb.cost || 0;
    b_qty_val = data.flyash_bricks_count || b_mb.quantity || 0;
    s_qty_val = data.flyash_sand_m3 || s_mb.quantity || 0;
    c_qty_val = data.flyash_cement_bags || c_mb.quantity || 0;
  } else {
    b_cost = data.bricks_cost || data.red_bricks_total_cost || b_mb.value || b_mb.cost || 0;
    s_cost = data.sand_cost || s_mb.value || s_mb.cost || 0;
    c_cost = data.mortar_cement_cost || c_mb.value || c_mb.cost || 0;
    b_qty_val = data.n_bricks || b_mb.quantity || 0;
    s_qty_val = data.sand_m3 || s_mb.quantity || 0;
    c_qty_val = data.cement_bags_mortar || c_mb.quantity || 0;
  }

  const b_qty = `${formatToTwoDecimals(b_qty_val)} ${b_mb.unit || COST_LABELS.UNIT.NO}`;
  const s_qty = `${formatToTwoDecimals(s_qty_val)} ${s_mb.unit || COST_LABELS.UNIT.M3}`;
  const c_qty = `${formatToTwoDecimals(c_qty_val)} ${c_mb.unit || COST_LABELS.UNIT.NO}`;

  const items = [
    { name: bricks_Name, quantity: b_qty, cost: b_cost },
    { name: COST_LABELS.BRICKS.SAND, quantity: s_qty, cost: s_cost },
    { name: COST_LABELS.BRICKS.CEMENT, quantity: c_qty, cost: c_cost },
    ...(p_cost > 0 ? [{ name: 'Plastering Works', quantity: `${formatToTwoDecimals(data.plastering_cement_bags || 0)} bag`, cost: p_cost }] : []),
  ];

  const currentTotal = b_cost + s_cost + c_cost + p_cost;
  const highlight = (data as any)?.source === 'dynamic' || (data as any)?.is_override ? '#29B0A1' : undefined;
  return <ReusableDataList items={items} activeTab="layoutPrice" totalCost={currentTotal} highlightColor={highlight} />;
};

const renderRccMaterial = (data: any) => {
  if (!data) return null;
  const mb = data.material_breakdown || {};
  const steel = mb.steel || {};
  const concrete = mb.concrete || {};
  const cement = mb.cement || {};

  const items = [
    { name: COST_LABELS.RCC.STEEL, quantity: `${formatToTwoDecimals(data.total_steel_kg || steel.quantity_kg || steel.quantity || 0)} ${COST_LABELS.UNIT.KG}`, cost: data.steel_cost || data.total_steel_cost || steel.total_cost || steel.value || 0 },
    {
      name: COST_LABELS.RCC.CONCRETE,
      quantity: `${formatToTwoDecimals(data.total_concrete_m3 || concrete.quantity_m3 || concrete.quantity || mb.aggregate?.quantity || 0)} ${COST_LABELS.UNIT.M3}`,
      cost: data.concrete_cost || data.total_concrete_cost || (mb.sand?.value || 0) + (mb.aggregate?.value || 0) || 0
    },
    { name: COST_LABELS.RCC.CEMENT, quantity: `${formatToTwoDecimals(data.total_cement_bags || cement.quantity_bags || cement.quantity || 0)} ${COST_LABELS.UNIT.NO}`, cost: data.cement_cost || data.total_cement_cost || cement.total_cost || cement.value || 0 },
  ];

  const currentTotal = items.reduce((sum, it) => sum + (it.cost || 0), 0);
  const highlight = (data as any)?.source === 'dynamic' || (data as any)?.is_override ? '#29B0A1' : undefined;
  return <ReusableDataList items={items} activeTab="layoutPrice" totalCost={currentTotal} highlightColor={highlight} />;
};

const renderCategoryBreakdown = (
  category: string,
  isDynamic: boolean,
  dynamicData: any,
  staticPath: any,
  customItems?: any[]
) => {
  const dd = isDynamic && dynamicData?.cost_breakdown?.[category] ? dynamicData.cost_breakdown[category] : null;
  const sc = staticPath || {};

  let items: any[] = customItems || [];

  if (dd && !customItems) {
    const mb = dd.material_breakdown;
    if (mb) {
      items = Object.keys(mb).map(k => ({
        name: k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' '),
        quantity: mb[k].quantity ? `${formatToTwoDecimals(mb[k].quantity)} ${mb[k].unit || ''}` : undefined,
        cost: mb[k].value || mb[k].amount
      }));
      // Add Labour Cost if present in dynamic breakdown, fallback to static if missing
      const labCost = dd.labour_portion || dd.labour_cost || sc.labour_cost || sc.labour_portion || 0;
      if (labCost > 0) {
        items.push({ name: 'Labour Cost', cost: labCost });
      }
    } else {
      items = [
        { name: 'Material Cost', cost: dd.material_portion || dd.material_cost || sc.material_cost || dd.amount * 0.7 },
        { name: 'Labour Cost', cost: dd.labour_portion || dd.labour_cost || sc.labour_cost || sc.labour_portion || dd.amount * 0.3 },
      ].filter(i => (i.cost || 0) > 0);
    }
  } else if (!customItems) {
    const matCost = sc.material_cost || sc.material_portion || 0;
    const labCost = sc.labour_cost || sc.labour_portion || 0;
    const total = (matCost + labCost) || sc.total_cost || sc.amount || 0;

    items = total > 0 ? [
      { name: 'Material Cost', cost: matCost },
      { name: 'Labour Cost', cost: labCost },
    ].filter(i => (i.cost || 0) > 0) : [];
  }

  const total = dd?.dynamic_total || dd?.amount || sc?.total_cost || sc?.amount ||
    items.reduce((s, it) => s + (it.cost || 0), 0);

  const highlight = isDynamic && dd ? '#29B0A1' : undefined;

  return <ReusableDataList items={items} activeTab="layoutPrice" totalCost={total} highlightColor={highlight} />;
};

const renderPaintingMaterial = (quality: string, isDynamicDataActive: boolean, dynamicEstimatedData: any, EstimatedData: any) => {
  const staticPd = EstimatedData?.cost_breakdown?.painting_cost?.quality_options?.[quality] ||
    EstimatedData?.painting_estimation?.painting_estimation?.quality_options?.[quality] ||
    EstimatedData?.painting_estimation?.quality_options?.[quality];

  const qt = staticPd?.quantities || {};
  const ct = staticPd?.costs || {};

  const puttyQty = qt.putty_kg || staticPd?.putty_kg || 0;
  const primerQty = qt.primer_l || staticPd?.primer_l || 0;
  const iPaintQty = qt.interior_paint_l || EstimatedData?.painting_estimation?.interior_paint_l || 0;
  const ePaintQty = qt.exterior_paint_l || EstimatedData?.painting_estimation?.exterior_paint_l || 0;

  const puttyCost = ct.putty_cost || 0;
  const primerCost = ct.primer_cost || 0;
  const paintCost = (ct.interior_paint_cost || 0) + (ct.exterior_paint_cost || 0);
  const labCost = EstimatedData?.total_cost_values?.painting_cost?.labour_cost || ct.labour_cost || 0;

  let customItems: any[] | undefined;
  if (!isDynamicDataActive) {
    customItems = [
      { name: 'Putty', quantity: `${formatToTwoDecimals(puttyQty)} kg`, cost: puttyCost },
      { name: 'Primer', quantity: `${formatToTwoDecimals(primerQty)} litre`, cost: primerCost },
      { name: 'Paint', quantity: `${formatToTwoDecimals(iPaintQty + ePaintQty)} litre`, cost: paintCost },
      { name: 'Labour Cost', cost: labCost },
    ];
  }
  return renderCategoryBreakdown('painting', isDynamicDataActive, dynamicEstimatedData, staticPd, customItems);
};

const renderTilesMaterial = (quality: string, isDynamicDataActive: boolean, dynamicEstimatedData: any, EstimatedData: any) => {
  const staticTd = EstimatedData?.tiles_estimation?.tiles_estimation?.quality_options?.[quality] || EstimatedData?.tiles_estimation?.quality_options?.[quality];
  const labCost = EstimatedData?.total_cost_values?.tiles_cost?.labour_cost || staticTd?.costs?.labour_cost || 0;

  let customItems: any[] | undefined;
  if (!isDynamicDataActive) {
    const qtyData = staticTd?.tile_quantities || {};
    customItems = [
      { name: 'Floor Tiles', quantity: `${formatToTwoDecimals(qtyData.floor_tile_count || 0)} No`, cost: staticTd?.costs?.floor_material_cost },
      ...((qtyData.wall_tile_count || 0) > 0 ? [{ name: 'Wall Tiles', quantity: `${formatToTwoDecimals(qtyData.wall_tile_count || 0)} No`, cost: staticTd?.costs?.wall_material_cost }] : []),
      { name: 'Labour Cost', cost: labCost },
    ];
  }
  return renderCategoryBreakdown('tiles', isDynamicDataActive, dynamicEstimatedData, staticTd, customItems);
};



const renderPlumbingCost = (isDynamicDataActive: boolean, dynamicEstimatedData: any, EstimatedData: any) =>
  renderCategoryBreakdown('plumbing', isDynamicDataActive, dynamicEstimatedData,
    EstimatedData?.total_cost_values?.plumbing_cost || EstimatedData?.cost_breakdown?.plumbing_cost);

const renderElectricalCost = (isDynamicDataActive: boolean, dynamicEstimatedData: any, EstimatedData: any) =>
  renderCategoryBreakdown('electrical', isDynamicDataActive, dynamicEstimatedData,
    EstimatedData?.total_cost_values?.electrical_cost || EstimatedData?.cost_breakdown?.electrical_cost);

const renderDoorsWindowsMaterial = (doorsAndWindows: any, EstimatedData: any, carpTotal: number) => {
  const items = [
    ...(doorsAndWindows.doors.count > 0 ? [{ name: `Doors Material`, quantity: `${doorsAndWindows.doors.count} No`, cost: doorsAndWindows.doors.cost }] : []),
    ...(doorsAndWindows.windows.count > 0 ? [{ name: `Windows Material`, quantity: `${doorsAndWindows.windows.count} No`, cost: doorsAndWindows.windows.cost }] : []),
    ...(carpTotal > 0 ? [{ name: `Carpentry Cost (Fittings & Labour)`, cost: carpTotal }] : []),
  ];
  if (items.length === 0) return null;
  const highlight = (EstimatedData?.asset_results?.source === 'dynamic' || (EstimatedData as any)?.is_override) ? '#29B0A1' : undefined;
  return <ReusableDataList items={items} activeTab="layoutPrice" totalCost={doorsAndWindows.totalCost + carpTotal} highlightColor={highlight} />;
};

const renderSubStructure = (subStructure: any, isDynamic: boolean) => {
  const allItems = subStructure?.items || [];
  const allowed = ['excavation', 'formwork', 'pcc'];
  
  const items = allItems
    .filter((it: any) => allowed.some(a => it.name.toLowerCase().includes(a)))
    .map((it: any) => ({ ...it, subItems: undefined }));

  if (items.length === 0) return null;
  const highlight = isDynamic && subStructure?.source === 'dynamic' ? '#29B0A1' : undefined;
  return (
    <Box>
      <Label label="Foundation & Earthwork" sx={{ fontWeight: 700, mb: 1.5, color: '#3D3D3D', display: 'block' }} />
      <ReusableDataList items={items} activeTab="layoutPrice" totalCost={subStructure.total} highlightColor={highlight} />
    </Box>
  );
};

const renderAdditionalCosts = (additionalCosts: any, isDynamic: boolean) => {
  const items = additionalCosts?.items || [];
  if (items.length === 0) return null;
  const highlight = isDynamic && additionalCosts?.source === 'dynamic' ? '#29B0A1' : undefined;
  return (
    <Box>
      <Label label="External Works" sx={{ fontWeight: 700, mb: 1.5, color: '#3D3D3D', display: 'block' }} />
      <ReusableDataList items={items} activeTab="layoutPrice" totalCost={additionalCosts.total} highlightColor={highlight} />
    </Box>
  );
};

// ── Component ────────────────────────────────────────────────────────────────

const LayoutPriceTab: React.FC<LayoutPriceTabProps> = ({
  showChanges,
  selectedBrickType,
  setSelectedBrickType,
  selectedRccGrade,
  setSelectedRccGrade,
  isDynamicDataActive,
  dynamicEstimatedData,
  EstimatedData,
  selectedTileQuality,
  setSelectedTileQuality,
  selectedPaintingQuality,
  setSelectedPaintingQuality,
  getCarpentryTotalCost,
  getPlumbingTotalCost,
  getTilesTotalCost,
  getPaintingTotalCost,
  getElectricalTotalCost,
  maxValue,
  total,
  totalsummary_cost_List,
  propertyDirection,
  floorCount,
  totalAreaSqft,
  doorsAndWindows,
  subStructure,
  additionalCosts,
  isDynamicLoading,
  bricksTotal,
  rccTotal,
  otherStructural,
  costPerSqFt,
  selectedSubStructureQuality,
  setSelectedSubStructureQuality,
  selectedExternalWorksQuality,
  setSelectedExternalWorksQuality,
  selectedMEPQuality,
  setSelectedMEPQuality,
}) => {
  const se = EstimatedData?.structural_estimation || {};
  const borewell = se.additional_construction_cost?.borewell || EstimatedData?.additional_construction_cost?.borewell || se.borewell || {};
  const soilInfo = se.soil_info || se.sub_structure || EstimatedData?.sub_structure || se.location_analysis || {};
  const inputSum = EstimatedData?.input_summary || se.input_analysis || {};

  const detailed = useMemo(() => parseDetailedFloorPlan(EstimatedData), [EstimatedData]);
  const { floorPlans, displayBuiltUpArea, displayPlotArea } = useMemo(() => calculateAreas(detailed, totalAreaSqft), [detailed, totalAreaSqft]);

  const brickData = useMemo(() => {
    if (isDynamicDataActive) return dynamicEstimatedData?.cost_breakdown?.structural?.bricks_mortar;
    const sl = EstimatedData?.structural_estimation?.material_based_totals?.[selectedRccGrade]?.[selectedBrickType];
    return sl?.bricks_details || EstimatedData?.structural_estimation?.bricks_mortar || sl?.cost_breakdown?.bricks_mortar || EstimatedData?.bricks_mortar;
  }, [isDynamicDataActive, dynamicEstimatedData, EstimatedData, selectedRccGrade, selectedBrickType]);

  const rccData = useMemo(() => {
    if (isDynamicDataActive) return dynamicEstimatedData?.cost_breakdown?.structural?.rcc;
    const sl = EstimatedData?.structural_estimation?.material_based_totals?.[selectedRccGrade]?.[selectedBrickType];
    return sl?.rcc_details || sl?.cost_breakdown?.rcc || EstimatedData?.structural_estimation?.rcc_details || EstimatedData?.rcc_details || (EstimatedData as any)?.rcc;
  }, [isDynamicDataActive, dynamicEstimatedData, EstimatedData, selectedRccGrade, selectedBrickType]);

  const brickType = selectedBrickType === 'red_bricks' ? 'red' : selectedBrickType === 'aac_blocks' ? 'aac' : 'flyash';

  // ── Bottom-Up Calculation Engine (Now Centralized) ──────────────────────────

  const carpTotal = getCarpentryTotalCost();
  const plumbingTotal = getPlumbingTotalCost();
  const paintingTotal = getPaintingTotalCost(selectedPaintingQuality);
  const tilesTotal = getTilesTotalCost(selectedTileQuality);
  const elecTotal = getElectricalTotalCost();
  const subTotal = subStructure?.total || 0;
  const sitesTotal = additionalCosts?.total || 0;
  const doorsTotal = doorsAndWindows.totalCost;

  // Final Sum - Sidebar & Grand Total Source of Truth
  const calculatedLayoutTotal = bricksTotal + rccTotal + otherStructural + paintingTotal + tilesTotal + elecTotal + plumbingTotal + carpTotal + doorsTotal + subTotal + sitesTotal;

  const scopeRows = useMemo(() => getScopeRows({
    floorCount, displayBuiltUpArea, displayPlotArea, floorPlans, propertyDirection, costPerSqFt: Number(costPerSqFt)
  }), [floorCount, displayBuiltUpArea, displayPlotArea, floorPlans, propertyDirection, costPerSqFt]);

  const borewellRows = useMemo(() => {
    if (!borewell.depth && !borewell.total_cost && !borewell.cost) return [];
    const depth = borewell.depth || borewell.depth_m || 0;
    const total_cost = borewell.total_cost || borewell.cost || 0;
    const rate = borewell.cost_per_ft || (depth > 0 ? total_cost / depth : 0);

    return [
      { label: 'Borewell Depth', value: `${depth} ft`, dividerBefore: true },
      { label: 'Cost per ft', value: `₹ ${Math.round(rate)}` },
      //{ label: 'Total Cost', value: `₹ ${formatToTwoDecimalswithcomma(total_cost)}`, highlightValue: true }
    ];
  }, [borewell]);

  const soilRows = useMemo(() => {
    return [
      //{ label: 'Soil Type', value: soilInfo.soil_type || 'Hard Soil', dividerBefore: true },
      { label: 'Foundation', value: soilInfo.foundation_type || 'Isolated Footing' }
    ];
  }, [soilInfo]);

  const constructionRows = useMemo(() => {
    return [
      { label: 'Project Type', value: inputSum.project_type || 'Residential', dividerBefore: true },
      { label: 'Structure', value: inputSum.structure_type || 'RCC Frame' }
    ];
  }, [inputSum]);

  const priceSummaryRows: any[] = [
    ...(subTotal > 0 ? [{ label: 'Sub-Structure Construction', value: `₹ ${formatToTwoDecimalswithcomma(subTotal)}` }] : []),
    { label: 'Bricks & Mortar', value: `₹ ${formatToTwoDecimalswithcomma(bricksTotal)}` },
    { label: 'RCC Material', value: `₹ ${formatToTwoDecimalswithcomma(rccTotal)}` },
    ...totalsummary_cost_List.filter(it =>
      !['Bricks & Mortar', 'RCC Material', 'Structural'].includes(it.name)
    ).map((item: any) => ({
      label: item?.name,
      value: `₹ ${formatToTwoDecimalswithcomma(item?.cost)}`,
    })),
    { label: 'Tiles', value: `₹ ${formatToTwoDecimalswithcomma(tilesTotal)}` },
    { label: 'Painting', value: `₹ ${formatToTwoDecimalswithcomma(paintingTotal)}` },
    ...(elecTotal > 0 ? [{ label: 'Electrical', value: `₹ ${formatToTwoDecimalswithcomma(elecTotal)}` }] : []),
    ...(plumbingTotal > 0 ? [{ label: 'Plumbing', value: `₹ ${formatToTwoDecimalswithcomma(plumbingTotal)}` }] : []),
    ...(carpTotal > 0 ? [{ label: 'Carpentry', value: `₹ ${formatToTwoDecimalswithcomma(carpTotal)}` }] : []),
    ...(doorsAndWindows.doors.count > 0 ? [{ label: `Doors (${doorsAndWindows.doors.count})`, value: `₹ ${formatToTwoDecimalswithcomma(doorsAndWindows.doors.cost)}` }] : []),
    ...(doorsAndWindows.windows.count > 0 ? [{ label: `Windows (${doorsAndWindows.windows.count})`, value: `₹ ${formatToTwoDecimalswithcomma(doorsAndWindows.windows.cost)}` }] : []),
    ...(sitesTotal > 0 ? [{ label: 'Additional Site Works', value: `₹ ${formatToTwoDecimalswithcomma(sitesTotal)}` }] : []),
    { label: 'Total Layout Cost', value: `₹ ${formatToTwoDecimalswithcomma(calculatedLayoutTotal)}`, highlightValue: true, boldLabel: true, dividerBefore: true },
    { label: 'Grand Total', value: `₹ ${formatToTwoDecimalswithcomma(calculatedLayoutTotal)}`, highlightValue: false, boldLabel: true, dividerBefore: true, isGrandTotal: true },
  ];



  // Helper CSS to hide scrollbars on any element
  const hideScrollbar = {
    msOverflowStyle: 'none',
    scrollbarWidth: 'none',
    '&::-webkit-scrollbar': { display: 'none' },
  };

  return (
    <Box sx={{
      width: '100%',
      height: 'calc(100vh - 180px)', // Locks the page height
      display: 'flex',
      flexDirection: { xs: 'column', md: 'row' },
      gap: 2,
      p: 2,
      overflow: 'hidden' // Prevents the main window from scrolling
    }}>

      {/* ── 1ST GRID: Left Sidebar (NO SCROLLBAR) ── */}
      <Box sx={{
        width: { xs: '100%', md: '22%' },
        height: '100%',
        overflowY: 'auto', // Still allows scrolling if content is long
        ...hideScrollbar,  // But hides the bar
        pr: 1,
        pb: 5
      }}>
        <CostLayout
          title="Project Scope"
          sections={[
            { rows: scopeRows },
            ...(borewellRows.length > 0 ? [{ rows: borewellRows }] : []),
            { rows: soilRows },
            { rows: constructionRows }
          ]}
          sx={{ height: 'fit-content' }}
        />
      </Box>

      {/* ── 2ND GRID: Middle Content (CENTERED & SCROLLING & NO SCROLLBAR) ── */}
      <Box sx={{
        flex: 1,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center', // Centers cards horizontally
        overflowY: 'auto',    // The only active scroll area
        ...hideScrollbar,     // Hides the bar
        px: 2,
      }}>
        {/* Card Wrapper - adjust maxWidth to control card width */}
        <Box sx={{ width: '100%', maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 3, pb: 10 }}>
          {/* Bricks & Mortar Card */}
          <CostLayout
            title="Bricks & Mortar"
            badge={!showChanges && (
              <CommonSelect
                label=""
                value={selectedBrickType}
                onChange={(e: any) => setSelectedBrickType(e.target.value)}
                options={[
                  { value: 'red_bricks', label: 'Red Bricks', key: 'red' },
                  { value: 'aac_blocks', label: 'AAC Blocks', key: 'aac' },
                  { value: 'flyash_bricks', label: 'Flyash Bricks', key: 'flyash' }
                ]}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 0, height: 32, minWidth: 140 } }}
              />
            )}
          >
            {renderBrickMaterial(brickData, brickType)}
          </CostLayout>

          {/* RCC Materials Card */}
          <CostLayout
            title="RCC Materials"
            badge={!showChanges && (
              <CommonSelect
                label=""
                value={selectedRccGrade}
                onChange={(e: any) => setSelectedRccGrade(e.target.value)}
                options={[
                  { value: 'm20', label: 'M20', key: 'm20' },
                  { value: 'm25', label: 'M25', key: 'm25' },
                  { value: 'm30', label: 'M30', key: 'm30' }
                ]}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 0, height: 32, minWidth: 100 } }}
              />
            )}
          >
            {renderRccMaterial(rccData)}
          </CostLayout>

          {/* Sub Structure Section */}
          {subStructure?.total > 0 && (
            <CostLayout 
              title="Sub-Structure Construction" 
              sections={[]}
              badge={!showChanges && (
                <CommonSelect
                  label=""
                  value={selectedSubStructureQuality}
                  onChange={(e: any) => setSelectedSubStructureQuality(e.target.value)}
                  options={[
                    { value: 'budget', label: 'Budget', key: 'budget' },
                    { value: 'normal', label: 'Premium', key: 'normal' },
                    { value: 'premium', label: 'Luxury', key: 'premium' }
                  ]}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 0, height: 32, minWidth: 100 } }}
                />
              )}
            >
              {renderSubStructure(subStructure, isDynamicDataActive)}
            </CostLayout>
          )}

          {/* External Works Section */}
          {additionalCosts?.total >= 0 && (
            <CostLayout 
              title="External Works" 
              sections={[]}
              badge={!showChanges && (
                <CommonSelect
                  label=""
                  value={selectedExternalWorksQuality}
                  onChange={(e: any) => setSelectedExternalWorksQuality(e.target.value)}
                  options={[
                    { value: 'budget', label: 'Budget', key: 'budget' },
                    { value: 'normal', label: 'Premium', key: 'normal' },
                    { value: 'premium', label: 'Luxury', key: 'premium' }
                  ]}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 0, height: 32, minWidth: 100 } }}
                />
              )}
            >
              {renderAdditionalCosts(additionalCosts, isDynamicDataActive)}
            </CostLayout>
          )}

          {/* Painting Card */}
          <CostLayout
            title="Painting"
            badge={!showChanges && (
              <CommonSelect
                label=""
                value={selectedPaintingQuality}
                onChange={(e: any) => setSelectedPaintingQuality(e.target.value)}
                options={[
                  { value: 'budget', label: 'Economical', key: 'budget' },
                  { value: 'normal', label: 'Premium', key: 'normal' },
                  { value: 'premium', label: 'Luxury', key: 'premium' }
                ]}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 0, height: 32, minWidth: 130 } }}
              />
            )}
          >
            {renderPaintingMaterial(selectedPaintingQuality, isDynamicDataActive, dynamicEstimatedData, EstimatedData)}
          </CostLayout>

          {/* Tiles Card */}
          <CostLayout
            title="Tiles"
            badge={!showChanges && (
              <CommonSelect
                label=""
                value={selectedTileQuality}
                onChange={(e: any) => setSelectedTileQuality(e.target.value)}
                options={[
                  { value: 'budget', label: 'Economical', key: 'budget' },
                  { value: 'normal', label: 'Premium', key: 'normal' },
                  { value: 'premium', label: 'Luxury', key: 'premium' }
                ]}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 0, height: 32, minWidth: 130 } }}
              />
            )}
          >
            {renderTilesMaterial(selectedTileQuality, isDynamicDataActive, dynamicEstimatedData, EstimatedData)}
          </CostLayout>


          {/* Doors & Windows Section */}
          {doorsAndWindows.totalCost >= 0 && (doorsAndWindows.doors.count > 0 || doorsAndWindows.windows.count > 0) && (
            <CostLayout title="Doors & Windows" sections={[]}>
              {renderDoorsWindowsMaterial(doorsAndWindows, EstimatedData, carpTotal)}
            </CostLayout>
          )}

          {/* Plumbing & Electrical Section */}
          {(getPlumbingTotalCost() > 0 || getElectricalTotalCost() > 0) && (
            <CostLayout 
              title="Plumbing & Electrical (MEP)" 
              sections={[]}
              badge={!showChanges && (
                <CommonSelect
                  label=""
                  value={selectedMEPQuality}
                  onChange={(e: any) => setSelectedMEPQuality(e.target.value)}
                  options={[
                    { value: 'budget', label: 'Budget', key: 'budget' },
                    { value: 'normal', label: 'Premium', key: 'normal' },
                    { value: 'premium', label: 'Luxury', key: 'premium' }
                  ]}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 0, height: 32, minWidth: 100 } }}
                />
              )}
            >
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {getPlumbingTotalCost() > 0 && (
                  <Box>
                    <Label label="Plumbing" sx={{ fontWeight: 700, mb: 1, color: '#3D3D3D', display: 'block' }} />
                    {renderPlumbingCost(isDynamicDataActive, dynamicEstimatedData, EstimatedData)}
                  </Box>
                )}
                {getElectricalTotalCost() > 0 && (
                  <Box>
                    <Label label="Electrical" sx={{ fontWeight: 700, mb: 1, color: '#3D3D3D', display: 'block' }} />
                    {renderElectricalCost(isDynamicDataActive, dynamicEstimatedData, EstimatedData)}
                  </Box>
                )}
              </Box>
            </CostLayout>
          )}
        </Box>
      </Box>
      {/* ── 3RD GRID: Right Sidebar (FIXED HEIGHT / NO SCROLLBAR) ── */}
      <Box sx={{
        width: { xs: '100%', md: '28%' },
        height: '100%',
        overflowY: 'auto',
        ...hideScrollbar, // Hides the bar on the right sidebar
        pl: 1,
      }}>
        <Box sx={{ pb: 10 }}> {/* Content wrapper with padding for scrolling clearance */}
          <BudgetProgress max={maxValue} value={total || 0} isDynamicLoading={isDynamicLoading} />
          <Box sx={{ mt: 2 }} />

          <CommonComponentCard
            title="TOTAL LAYOUT ESTIMATE"
            value={calculatedLayoutTotal}
            countryName="India"
            items={[
              { label: "Structural", value: bricksTotal + rccTotal + subTotal, isCurrency: true },
              { label: "Finishing", value: tilesTotal + paintingTotal, isCurrency: true },
              { label: "MEP", value: plumbingTotal + elecTotal, isCurrency: true },
              ...(doorsTotal + carpTotal > 0 ? [{ label: "Fittings", value: doorsTotal + carpTotal, isCurrency: true }] : []),
              { label: "Additional", value: sitesTotal, isCurrency: true },
            ]}
            sx={{ minWidth: '100%', mb: 2 }}
          />

          <CostLayout
            title="Detailed Pricing"
            sections={[{ rows: priceSummaryRows }]}
            sharp
          />
        </Box>
      </Box>
    </Box>
  );
};

export default LayoutPriceTab;
