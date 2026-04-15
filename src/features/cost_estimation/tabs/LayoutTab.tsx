import React, { useMemo } from 'react';
import { Box } from '@mui/material';
import CostLayout from '../CostLayout';
import Label from '../../../components/CommonLabel';
import { ReusableDataList } from '../CostEstimationComponents';
import { parseDetailedFloorPlan, calculateAreas, getScopeRows, formatToTwoDecimals, COST_LABELS } from '../FullCostEditUtils';

interface LayoutTabProps {
  showChanges: boolean;
  isDynamicDataActive: boolean;
  dynamicEstimatedData: any;
  EstimatedData: any;
  selectedRccGrade: string;
  selectedBrickType: string;
  selectedTileQuality: "normal" | "budget" | "premium";
  selectedPaintingQuality: "normal" | "budget" | "premium";
  propertyDirection: string;
  floorCount: number;
  totalAreaSqft: number;
  totalsummary_cost_List: any[];
  getTilesTotalCost: (quality: any) => number;
  getPaintingTotalCost: (quality: any) => number;
  getPlumbingTotalCost: () => number;
  getCarpentryTotalCost: () => number;
  getElectricalTotalCost: () => number;
  doorsAndWindows: any;
  subStructure: any;
  additionalCosts: any;
}

// ── Local Render Helpers ─────────────────────────────────────────────────────

const renderBrickMaterial = (data: any, type: 'red' | 'aac' | 'flyash') => {
  if (!data) return null;
  const bricks_Name = type === 'aac' ? COST_LABELS.BRICKS.AAC : type === 'flyash' ? COST_LABELS.BRICKS.FLYASH : COST_LABELS.BRICKS.DEFAULT;
  const mb = data.material_breakdown || {};
  const b_mb = mb.bricks || mb.aac_blocks || mb.flyash_bricks || {};
  const s_mb = mb.sand || {};
  const c_mb = mb.cement || {};

  // Rule #2: Brick Count Priority
  const b_count = b_mb.quantity ?? data.n_bricks ?? data.aac_blocks_count ?? data.flyash_bricks_count ?? 0;
  const b_qty = `${formatToTwoDecimals(b_count)} ${b_mb.unit || COST_LABELS.UNIT.NO}`;

  // Rule #2: Sand Volume Priority
  const s_vol = s_mb.quantity ?? data.sand_m3 ?? data.aac_sand_m3 ?? data.flyash_sand_m3 ?? 0;
  const s_qty = `${formatToTwoDecimals(s_vol)} ${s_mb.unit || COST_LABELS.UNIT.M3}`;

  // Rule #2: Cement Bags Priority
  const c_bags = c_mb.quantity ?? data.cement_bags_mortar ?? data.aac_cement_bags ?? data.flyash_cement_bags ?? 0;
  const c_qty = `${formatToTwoDecimals(c_bags)} ${c_mb.unit || COST_LABELS.UNIT.NO}`;

  const items = [
    { name: bricks_Name, quantity: b_qty },
    { name: COST_LABELS.BRICKS.SAND, quantity: s_qty },
    { name: COST_LABELS.BRICKS.CEMENT, quantity: c_qty },
    ...(data.plastering_total_cost > 0 ? [{ name: 'Plastering Works', quantity: `${formatToTwoDecimals(data.plastering_cement_bags || 0)} bag` }] : []),
  ];
  return <ReusableDataList items={items} activeTab="layout" />;
};

const renderRccMaterial = (data: any, selectedRccGrade: string) => {
  if (!data) return null;
  const mb = data.material_breakdown || {};
  const steel = mb.steel || {};
  const concrete = mb.concrete || {};
  const cement = mb.cement || {};

  // Rule #3: RCC Material Priority
  const steel_qty = steel.quantity_kg ?? steel.quantity ?? data.total_steel_kg ?? 0;
  const concrete_qty = concrete.quantity_m3 ?? concrete.quantity ?? data.total_concrete_m3 ?? 0;
  const cement_qty = cement.quantity_bags ?? cement.quantity ?? data.total_cement_bags ?? 0;

  const items = [
    { name: COST_LABELS.RCC.STEEL, quantity: `${formatToTwoDecimals(steel_qty)} ${COST_LABELS.UNIT.KG}` },
    { 
      name: COST_LABELS.RCC.CONCRETE, 
      quantity: `${formatToTwoDecimals(concrete_qty)} ${COST_LABELS.UNIT.M3}`
    },
    { name: COST_LABELS.RCC.CEMENT, quantity: `${formatToTwoDecimals(cement_qty)} ${COST_LABELS.UNIT.NO}` },
    { name: COST_LABELS.RCC.GRADE, quantity: selectedRccGrade.toUpperCase() },
  ];
  return <ReusableDataList items={items} activeTab="layout" />;
};

const renderPaintingMaterial = (quality: string, EstimatedData: any) => {
  const staticPd = EstimatedData?.cost_breakdown?.painting_cost?.quality_options?.[quality] || 
                   EstimatedData?.painting_estimation?.painting_estimation?.quality_options?.[quality] ||
                   EstimatedData?.painting_estimation?.quality_options?.[quality];

  const qt = staticPd?.quantities || {};
  const putty = qt.putty_kg || staticPd?.putty_kg || 0;
  const primer = qt.primer_l || staticPd?.primer_l || 0;
  const iPaint = qt.interior_paint_l || EstimatedData?.painting_estimation?.interior_paint_l || 0;
  const ePaint = qt.exterior_paint_l || EstimatedData?.painting_estimation?.exterior_paint_l || 0;

  const items = [
    { name: COST_LABELS.FINISHING.PRIMER, quantity: `${formatToTwoDecimals(primer)} ${COST_LABELS.UNIT.LITRE}` },
    { name: COST_LABELS.FINISHING.PAINT, quantity: `${formatToTwoDecimals(iPaint + ePaint)} ${COST_LABELS.UNIT.LITRE}` },
    { name: COST_LABELS.FINISHING.PUTTY, quantity: `${formatToTwoDecimals(putty)} kg` },
  ];
  return <ReusableDataList items={items} activeTab="layout" />;
};

const renderTilesMaterial = (quality: string, EstimatedData: any) => {
  const staticTd = EstimatedData?.tiles_estimation?.tiles_estimation?.quality_options?.[quality] || EstimatedData?.tiles_estimation?.quality_options?.[quality];
  const qtyData = staticTd?.tile_quantities || {};
  const items = [
    { name: 'Floor Tile Size', quantity: qtyData.floor_tile_size_mm || '600 x 600 mm' },
    { name: 'Floor Tile No', quantity: formatToTwoDecimals(qtyData.floor_tile_count || 0) },
    ...((qtyData.wall_tile_count || 0) > 0 ? [
      { name: 'Wall Tile Size', quantity: qtyData.wall_tile_size_mm || '300 x 600 mm' },
      { name: 'Wall Tile No', quantity: formatToTwoDecimals(qtyData.wall_tile_count || 0) },
    ] : []),
  ];
  return <ReusableDataList items={items} activeTab="layout" />;
};

const renderDoorsWindowsMaterial = (doorsAndWindows: any) => {
  const items = [
    ...(doorsAndWindows.doors.count > 0 ? [{ 
      name: 'Doors', 
      quantity: `${doorsAndWindows.doors.count} No`,
      cost: doorsAndWindows.doors.cost 
    }] : []),
    ...(doorsAndWindows.windows.count > 0 ? [{ 
      name: 'Windows', 
      quantity: `${doorsAndWindows.windows.count} No`,
      cost: doorsAndWindows.windows.cost 
    }] : []),
  ];
  if (items.length === 0) return null;
  return <ReusableDataList items={items} activeTab="layout" />;
};

const renderPlumbingMaterial = (EstimatedData: any) => {
  const pipes = EstimatedData?.cost_breakdown?.plumbing_cost_by_tier?.premium?.pipe_summary?.internal_pipes;
  if (!pipes) return null;

  const items = [
    { name: 'Cold Water Pipes', quantity: `${pipes.cold_m} m` },
    { name: 'Hot Water Pipes', quantity: `${pipes.hot_m} m` },
    { name: 'Drainage Pipes', quantity: `${pipes.dwv_m} m` },
  ];
  return <ReusableDataList items={items} activeTab="layout" />;
};

const renderElectricalMaterial = (EstimatedData: any) => {
  const points = EstimatedData?.electrical_estimation?.electrical_estimation?.electrical_points?.total_points;
  if (!points || points.total_points === undefined) return null;

  const items = [
    { name: 'Electrical Points', quantity: `${points.total_points || 0} Nos` },
  ];
  return <ReusableDataList items={items} activeTab="layout" />;
};

const renderSubStructureMaterial = (subStructure: any) => {
  const items = subStructure?.items?.map((it: any) => ({ name: it.name, quantity: it.quantity })) || [];
  if (items.length === 0) return null;
  return <ReusableDataList items={items} activeTab="layout" />;
};


// ── Component ────────────────────────────────────────────────────────────────

const LayoutTab: React.FC<LayoutTabProps> = ({
  showChanges,
  isDynamicDataActive,
  dynamicEstimatedData,
  EstimatedData,
  selectedRccGrade,
  selectedBrickType,
  selectedTileQuality,
  selectedPaintingQuality,
  propertyDirection,
  floorCount,
  totalAreaSqft,
  totalsummary_cost_List,
  getTilesTotalCost,
  getPaintingTotalCost,
  getPlumbingTotalCost,
  getCarpentryTotalCost,
  getElectricalTotalCost,
  doorsAndWindows,
  subStructure,
  additionalCosts,
}) => {
  const detailed = useMemo(() => parseDetailedFloorPlan(EstimatedData), [EstimatedData]);
  const { floorPlans, displayBuiltUpArea, displayPlotArea } = useMemo(() => calculateAreas(detailed, totalAreaSqft), [detailed, totalAreaSqft]);

  const layoutTotalCost = useMemo(() => (
    totalsummary_cost_List.reduce((sum, item) => sum + (item.cost || 0), 0) +
    getTilesTotalCost(selectedTileQuality) +
    getPaintingTotalCost(selectedPaintingQuality) +
    getPlumbingTotalCost() +
    getElectricalTotalCost() +
    doorsAndWindows.totalCost +
    (subStructure?.total || 0) +
    (additionalCosts?.total || 0)
  ), [totalsummary_cost_List, getTilesTotalCost, selectedTileQuality, getPaintingTotalCost, selectedPaintingQuality, getPlumbingTotalCost, getCarpentryTotalCost, getElectricalTotalCost, doorsAndWindows, subStructure, additionalCosts]);

  const layoutCostPerSqFt = displayBuiltUpArea > 0 ? Math.round(layoutTotalCost / displayBuiltUpArea) : 0;

  const scopeRows = useMemo(() => getScopeRows({
    floorCount, displayBuiltUpArea, displayPlotArea, floorPlans, propertyDirection, costPerSqFt: layoutCostPerSqFt
  }), [floorCount, displayBuiltUpArea, displayPlotArea, floorPlans, propertyDirection, layoutCostPerSqFt]);

  const brickLabel = showChanges ? 'Bricks'
    : selectedBrickType === 'red_bricks' ? 'Red Bricks'
      : selectedBrickType === 'aac_blocks' ? 'AAC Blocks'
        : 'Flyash Bricks';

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

  return (
    <Box sx={{ width: '100%', display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 3, mt: 1 }}>
      {/* ── Sidebar: Project Scope ── */}
      <Box sx={{ width: { xs: '100%', md: '20%' } }}>
        <CostLayout title="Project Scope" sections={[{ rows: scopeRows }]} sx={{ height: '100%' }} />
      </Box>

      {/* ── Main Content: Material Quantity ── */}
      <Box sx={{ flex: 1 }}>
        <CostLayout title="Material Quantity" sections={[]}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 3, pt: 1 }}>
            
            <Box sx={{ flex: '1 1 45%', minWidth: '280px', pr: 3, borderRight: '1px solid #f0f0f0' }}>
              <Box sx={{ mb: 3 }}>
                <Label label={brickLabel} sx={{ fontWeight: 700, mb: 1, color: '#3D3D3D', display: 'block' }} />
                {renderBrickMaterial(brickData, brickType)}
              </Box>

              <Box sx={{ mb: 3 }}>
                <Label label="RCC Materials" sx={{ fontWeight: 700, mb: 1, color: '#3D3D3D', display: 'block' }} />
                {renderRccMaterial(rccData, selectedRccGrade)}
              </Box>

              {subStructure?.total > 0 && (
                <Box sx={{ mb: 3 }}>
                  <Label label="Sub Structure" sx={{ fontWeight: 700, mb: 1, color: '#3D3D3D', display: 'block' }} />
                  {renderSubStructureMaterial(subStructure)}
                </Box>
              )}

            </Box>

            <Box sx={{ flex: '1 1 45%', minWidth: '280px' }}>
              <Box sx={{ mb: 3 }}>
                <Label label="Painting" sx={{ fontWeight: 700, mb: 1, color: '#3D3D3D', display: 'block' }} />
                {renderPaintingMaterial(selectedPaintingQuality, EstimatedData)}
              </Box>

              <Box sx={{ mb: 3 }}>
                <Label label="Tiles" sx={{ fontWeight: 700, mb: 1, color: '#3D3D3D', display: 'block' }} />
                {renderTilesMaterial(selectedTileQuality, EstimatedData)}
              </Box>

              { (doorsAndWindows.doors.count > 0 || doorsAndWindows.windows.count > 0) && (
                <Box sx={{ mb: 3 }}>
                  <Label label="Doors & Windows" sx={{ fontWeight: 700, mb: 1, color: '#3D3D3D', display: 'block' }} />
                  {renderDoorsWindowsMaterial(doorsAndWindows)}
                </Box>
              )}

              {(getPlumbingTotalCost() > 0 || getElectricalTotalCost() > 0) && (
                <Box sx={{ mb: 3 }}>
                  <Label label="Plumbing & Electrical (MEP)" sx={{ fontWeight: 700, mb: 1, color: '#3D3D3D', display: 'block' }} />
                  {getPlumbingTotalCost() > 0 && (
                    <Box sx={{ mb: 1.5 }}>
                      <Label label="Plumbing" sx={{ fontWeight: 600, mb: 0.5, fontSize: '0.85rem', color: '#666' }} />
                      {renderPlumbingMaterial(EstimatedData)}
                    </Box>
                  )}
                  {getElectricalTotalCost() > 0 && (
                    <Box>
                      <Label label="Electrical" sx={{ fontWeight: 600, mb: 0.5, fontSize: '0.85rem', color: '#666' }} />
                      {renderElectricalMaterial(EstimatedData)}
                    </Box>
                  )}
                </Box>
              )}

            </Box>

          </Box>
        </CostLayout>
      </Box>
    </Box>
  );
};

export default LayoutTab;
