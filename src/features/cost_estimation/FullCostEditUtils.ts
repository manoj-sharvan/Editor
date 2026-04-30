import { useState, useEffect, useMemo, useRef, useCallback } from 'react';

import { useAuthStore } from '../../store/authStore';
import { useSceneStore } from '../../store/sceneStore';
import { useCostEstimationStore } from '../../store/costEstimationStore';
import { useNotificationStore } from '../../store/notificationStore';

export const emptyArray: any[] = [];
import costEstimationService from '../../services/costEstimationService';
import type { GenerateReportResponse } from '../../services/costEstimationService';
import { fetchBlobUrl } from '../../core/utils/fetchBlobUrl';

/**
 * val: Helper to parse numeric values from strings or numbers safely.
 */
export const val = (v: any) => typeof v === 'string' ? parseFloat(v.replace(/,/g, '')) || 0 : (typeof v === 'number' ? v : 0);

/**
 * isPointInPolygon: Ray-casting algorithm for room detection.
 */
export const isPointInPolygon = (point: { x: number; y: number }, polygon: { x: number; y: number }[]): boolean => {
  let isInside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x, yi = polygon[i].y;
    const xj = polygon[j].x, yj = polygon[j].y;
    const intersect = ((yi > point.y) !== (yj > point.y)) &&
      (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi);
    if (intersect) isInside = !isInside;
  }
  return isInside;
};

/**
 * processAssets: Aggregates furniture and carpentry costs.
 */
export const processAssets = (assets: any[], assetResults?: any, rooms: any[] = [], EstimatedData?: any) => {
  let dCost = val(assetResults?.door_material_cost || assetResults?.carpentry_cost?.cost_breakdown?.total_door_cost);
  let wCost = val(assetResults?.window_material_cost || assetResults?.carpentry_cost?.cost_breakdown?.total_window_cost);

  let furnitureTotal = val(assetResults?.asset_count_summary?.total_cost_summary?.grand_total);
  let dC = val(assetResults?.asset_count_summary?.by_asset_type?.Door || assetResults?.carpentry_cost?.summary?.total_doors || rooms.reduce((s: number, r: any) => s + (r.doors_count || 0), 0));
  let wC = val(assetResults?.asset_count_summary?.by_asset_type?.Window || assetResults?.carpentry_cost?.summary?.total_windows || rooms.reduce((s: number, r: any) => s + (r.windows_count || 0), 0));

  if (furnitureTotal > 0) {
    furnitureTotal = Math.max(0, furnitureTotal - (dCost + wCost));
  }

  if (furnitureTotal === 0 && Array.isArray(assets)) {
    assets.forEach((a: any) => {
      const item = a?.asset || a;
      const nameStr = String(item?.name || "").toLowerCase();
      const name3DStr = String(item?.asset3D_Name || "").toLowerCase();
      const isOpening = (item?.source_type === "hole" && item?.is_opening === true) || nameStr.includes("opening");
      const isDoor = nameStr.includes("door") || name3DStr.includes("door");
      const isWindow = nameStr.includes("window") || name3DStr.includes("window") || (isOpening && !isDoor);
      const cost = item?.properties?.cost || item?.cost || item?.selling_Price || 0;

      if (isDoor) {
        if (dCost === 0) { dC++; dCost += cost; }
      } else if (isWindow) {
        if (wCost === 0) { wC++; wCost += cost; }
      } else if (item?.source_type !== "hole") {
        furnitureTotal += cost;
      }
    });
  }

  if (dC === 0) dC = (EstimatedData as any)?.input_summary?.total_rooms || 0;
  if (wC === 0) wC = ((EstimatedData as any)?.input_summary?.total_rooms * 2) || 0;

  return { doors: { count: dC, cost: dCost }, windows: { count: wC, cost: wCost }, totalCost: dCost + wCost, furnitureTotal };
};





/**
 * COST_LABELS: Centralized source of truth for all cost estimation UI text.
 * Makes it easy to change labels like "Bricks", "Concrete Grade", etc. in one place.
 */
export const COST_LABELS = {
  BRICKS: {
    DEFAULT: 'Bricks',
    RED: 'Red Bricks',
    AAC: 'AAC Blocks',
    FLYASH: 'Flyash Bricks',
    SAND: 'Sand',
    CEMENT: 'Cement',
  },
  RCC: {
    STEEL: 'Steel',
    CONCRETE: 'Concrete',
    CEMENT: 'Cement',
    GRADE: 'Concrete Grade',
  },
  FINISHING: {
    PRIMER: 'Primer',
    PAINT: 'Paint',
    PUTTY: 'Putty',
  },
  UNIT: {
    KG: 'Kg',
    M3: 'm³',
    NO: 'No',
    LITRE: 'litre',
  },
  LEVELS: {
    budget: 'Economical',
    normal: 'Premium',
    premium: 'Luxury'
  }
};

/**
 * calculateProjectTotals: Shared engine for computing consistent costs.
 */
export const calculateProjectTotals = (params: {
  validEstimatedData: any;
  dynamicCostStart: any;
  materials: any;
  rccMaterials: any;
  labour: any;
  finishes: any;
  plumbing: any;
  electrical: any;
  openings: any;
  subStructure: any;
  additionalCosts: any;
  totalAreaSqft: number;
  customPerSqft: number | null;
  discount: any;
  hasEdited: boolean;
  initialProps: any;
  modifiedSections: Set<string>;
  tileQuality?: string;
  paintingQuality?: string;
  brickType?: string;
  rccGrade?: string;
}) => {
  const {
    validEstimatedData, dynamicCostStart, materials, rccMaterials, labour,
    finishes, plumbing, electrical, openings, subStructure,
    additionalCosts, totalAreaSqft, customPerSqft, discount, hasEdited, initialProps, modifiedSections,
    tileQuality = 'normal', paintingQuality = 'normal', brickType = 'red_bricks', rccGrade = 'm20'
  } = params;

  let sMat = 0, sRcc = 0, sLab = 0, sTile = 0, sPai = 0, sPlu = 0, sEle = 0, sBor = 0, sCar = 0, sOpen = 0, sFurn = 0;
  let sSubVal = 0, sAddVal = 0;

  if (validEstimatedData) {
    const se = validEstimatedData.structural_estimation || {};
    const cb = se.cost_breakdown || {};
    const sl = se.material_based_totals?.[rccGrade]?.[brickType] || se.material_based_totals?.[rccGrade]?.['red'] || se.material_based_totals?.['m20']?.['red_bricks'] || {};

    const getBottomUpTotal = (bd: any, key: 'bricks' | 'rcc') => {
      if (!bd) return 0;
      const mb = bd.material_breakdown || {};
      if (key === 'bricks') {
        const b_cost = (materials.brick.qty > 0 && materials.brick.rate > 0) ? (materials.brick.qty * materials.brick.rate) : (bd.bricks_cost || mb.bricks?.value || mb.aac_blocks?.value || mb.flyash_bricks?.value || 0);
        const s_cost = (materials.sand.vol > 0 && materials.sand.rate > 0) ? (materials.sand.vol * materials.sand.rate) : (bd.sand_cost || mb.sand?.value || 0);
        const c_cost = (materials.cement.bags > 0 && materials.cement.rate > 0) ? (materials.cement.bags * materials.cement.rate) : (bd.mortar_cement_cost || mb.cement?.value || 0);
        const p_cost = bd.plastering_total_cost || 0;
        return b_cost + s_cost + c_cost + p_cost;
      }
      const steelCost = (rccMaterials.steel.qty > 0 && rccMaterials.steel.rate > 0) ? (rccMaterials.steel.qty * rccMaterials.steel.rate) : (bd.total_steel_cost || bd.steel_cost || mb.steel?.total_cost || mb.steel?.value || 0);
      const concreteCost = (rccMaterials.concrete?.vol > 0 && rccMaterials.concrete?.rate > 0) ? (rccMaterials.concrete.vol * rccMaterials.concrete.rate) : (bd.concrete_cost || bd.total_concrete_cost || (mb.concrete?.value || 0) + (mb.sand?.value || 0) + (mb.aggregate?.value || 0));
      const cementCost = (rccMaterials.cement.bags > 0 && rccMaterials.cement.rate > 0) ? (rccMaterials.cement.bags * rccMaterials.cement.rate) : (bd.total_cement_cost || bd.cement_cost || mb.cement?.total_cost || mb.cement?.value || 0);
      return steelCost + concreteCost + cementCost;
    };

    sMat = getBottomUpTotal(sl?.bricks_details || se.bricks_mortar || validEstimatedData.bricks_mortar, 'bricks');
    sRcc = getBottomUpTotal(sl?.rcc_details || se.rcc_details || se.rcc || (validEstimatedData as any)?.rcc_details, 'rcc');

    if (labour.calculationType === 'sqft') {
      sLab = val(labour.ratePerSqft) * (totalAreaSqft || 0);
    } else {
      sLab = (val(labour.skilled) + val(labour.unskilled) || (val(validEstimatedData?.total_cost_values?.structural_labour_cost?.amount) || val(se.labor?.labor_cost)));
    }

    sBor = val(cb.borewell) || val(se.borewell_cost);

    const te = validEstimatedData.tiles_estimation || {};
    const pe = validEstimatedData.painting_estimation || (validEstimatedData as any)?.cost_breakdown?.painting_cost || {};
    const tCosts = te.quality_options?.[tileQuality] || te.tiles_estimation?.quality_options?.[tileQuality] || te.quality_options?.['normal'] || {};
    const pCosts = pe.quality_options?.[paintingQuality] || pe.painting_estimation?.quality_options?.[paintingQuality] || pe.quality_options?.['normal'] || {};
    const pCostVals = pCosts.costs || pCosts;

    sTile = (val(finishes.tiles?.floorQty) * val(finishes.tiles?.floorRate)) + (val(finishes.tiles?.wallQty) * val(finishes.tiles?.wallRate));
    if (sTile < 1000 && !modifiedSections.has('finishes')) {
      const tc = tCosts.costs || tCosts;
      sTile = (val(tc.material_cost) + val(tc.labour_cost)) || val(tc.total_cost || tc.amount);
    }
    if (sTile === 0) {
      sTile = (val(finishes.tiles?.rate) + val(finishes.tiles?.labour)) * (totalAreaSqft || 0);
    }

    sPai = (val(finishes.painting?.labour) * (totalAreaSqft || 0)) +
      (val(finishes.painting?.puttyRate) * (val(finishes.painting?.primerQty) || 0));
    if (sPai < 10000 && !modifiedSections.has('finishes')) {
      sPai = (val(pCostVals.material_cost) + val(pCostVals.labour_cost)) || val(pCostVals.total_cost || pCostVals.amount || pCosts.total_cost);
    }

    const detailed = validEstimatedData.detailed_floor_plan || se.detailed_floor_plan || {};
    const assetsResult = detailed.asset_results || validEstimatedData.asset_results || {};

    // Process assets to get refined Carpentry and Furniture totals
    const processed = processAssets([], assetsResult, detailed?.floor_plans?.[0]?.rooms || []);
    sCar = val(assetsResult.carpentry_cost?.total_carpentry_cost || assetsResult.carpentry_cost?.amount || (processed.doors.cost + processed.windows.cost));
    sFurn = processed.furnitureTotal;

    const eleItems = [
      electrical?.ceilingLights, electrical?.fans, electrical?.tubeWallLights,
      electrical?.switchboards, electrical?.socket5A
    ];
    const eleItemsTotal = eleItems.reduce((acc, item) => acc + (val(item?.count) * val(item?.rate)), 0);
    sEle = eleItemsTotal + val(electrical?.labour);
    const elecBase = validEstimatedData.total_cost_values?.electrical_cost || validEstimatedData.cost_breakdown?.electrical_cost || {};
    if (sEle < 10000 && !modifiedSections.has('electrical')) {
      sEle = (val(elecBase.material_cost) + val(elecBase.labour_cost)) || val(elecBase.total_cost || elecBase.amount || (elecBase as any).total_inr);
    }

    sPlu = (val(plumbing.coldPipes) * val(plumbing.coldRate)) +
      (val(plumbing.hotPipes) * val(plumbing.hotRate)) +
      (val(plumbing.drainagePipes) * val(plumbing.dwvRate)) +
      val(plumbing.tankTotal) + val(plumbing.labour);
    const pluBase = validEstimatedData.total_cost_values?.plumbing_cost || validEstimatedData.cost_breakdown?.plumbing_cost || {};
    if (sPlu < 10000 && !modifiedSections.has('plumbing')) {
      sPlu = (val(pluBase.material_cost) + val(pluBase.labour_cost)) || val(pluBase.total_cost || pluBase.amount || (pluBase as any).total_inr);
    }

    sOpen = val(openings.material) + val(openings.labour);
    if (sOpen === 0 && !hasEdited) sOpen = processed.doors.cost + processed.windows.cost;

    if (sFurn === 0) sFurn = initialProps?.totalInteriorCost || 0;

    // Backend nests sub_structure and additional_construction_cost under 'rcc'
    const rawSubJSON = se.rcc?.sub_structure || se.sub_structure || validEstimatedData.sub_structure || {};
    const subItems = rawSubJSON.pcc_detail || rawSubJSON.excavation_cost || rawSubJSON.formwork_detail;
    const computedSubTotal = subItems ? (
      (val(rawSubJSON.pcc_detail?.cost) || 0) +
      (val(rawSubJSON.excavation_cost?.cost || rawSubJSON.excavation_cost?.details?.cost) || 0) +
      (val(rawSubJSON.formwork_detail?.cost) || 0) +
      (val(rawSubJSON.soling_detail?.cost) || 0) +
      (val(rawSubJSON.plinth_filling_detail?.cost) || 0)
    ) : 0;
    sSubVal = subStructure.total > 0 ? subStructure.total : val(rawSubJSON.total || rawSubJSON.total_sub_structure_cost || rawSubJSON.amount) || computedSubTotal || 0;

    const rawAddJSON = se.rcc?.additional_construction_cost || se.additional_construction_details || se.additional_construction_cost || validEstimatedData.additional_construction_cost || {};
    sAddVal = additionalCosts.total > 0 ? additionalCosts.total : val(rawAddJSON.total_additional_cost || rawAddJSON.total || rawAddJSON.amount) || 0;

    const boreValBase = validEstimatedData.total_cost_values?.borewell_cost || {};
    const boreValFallback = val(cb.borewell || cb.borewell_cost || se.borewell_cost || boreValBase.total_cost || boreValBase.amount);
    sBor = val(boreValFallback);
  }

  let dMat = 0, dRcc = 0, dLab = 0, dTile = 0, dPai = 0, dPlu = 0, dEle = 0, dBor = 0, dCar = 0, dOpen = 0, dSub = 0, dAdd = 0;
  const useDynamic = !!dynamicCostStart?.cost_result;
  if (useDynamic) {
    const bd = dynamicCostStart.cost_result.breakdown || {};
    const ust = dynamicCostStart.updated_section_totals || {};

    // Prioritize updated_section_totals if available and > 0
    dMat = val(ust.materials) > 0 ? val(ust.materials) : val(bd.structural?.bricks_mortar?.total_cost || bd.bricks_mortar?.total_cost);
    dRcc = val(ust.rcc) > 0 ? val(ust.rcc) : val(bd.structural?.rcc?.total_cost || bd.rcc?.total_cost);
    dLab = val(ust.labour) > 0 ? val(ust.labour) : val(bd.structural?.labour_portion);

    // For finishes, if ust.finishes exists but tiles/painting are 0, we trust the breakdown or split if needed
    // But usually we prefer the granular ust.tiles / ust.painting if they are > 0
    dTile = val(ust.tiles) > 0 ? val(ust.tiles) : val(bd.tiles?.dynamic_total);
    dPai = val(ust.painting) > 0 ? val(ust.painting) : val(bd.painting?.dynamic_total);

    dPlu = val(ust.plumbing) > 0 ? val(ust.plumbing) : val(bd.plumbing?.dynamic_total);
    dEle = val(ust.electrical) > 0 ? val(ust.electrical) : val(bd.electrical?.dynamic_total);
    dBor = val(ust.borewell) > 0 ? val(ust.borewell) : val(bd.borewell?.dynamic_total || bd.structural?.borewell);
    dCar = val(ust.carpentry) > 0 ? val(ust.carpentry) : val(bd.carpentry?.dynamic_total);
    dOpen = val(ust.openings) > 0 ? val(ust.openings) : val(bd.openings?.dynamic_total || bd.openings?.total_cost);
    dSub = val(ust.sub_structure) > 0 ? val(ust.sub_structure) : val(bd.sub_structure?.dynamic_total || bd.sub_structure?.total_cost);
    dAdd = val(ust.additional) > 0 ? val(ust.additional) : val(bd.additional?.dynamic_total || bd.additional?.total_cost);
  }




  // --- DIRECT ASSIGNMENT WHEN DYNAMIC DATA IS PRESENT ---
  // When the backend has returned updated_section_totals, read from it directly.
  // Do NOT go through getFinalVal or sMat/sRcc etc. as those can include static-layer
  // artifacts (e.g. plastering_total_cost) that inflate the values.
  let matTotal: number, rccTotal: number, labourTotal: number, tilesTotal: number,
    paintTotal: number, plumbingTotal: number, electricalTotal: number, borewellTotal: number,
    carpentryTotal: number, openingsTotal: number, subStructureTotal: number, additionalTotal: number;

  if (useDynamic) {
    const ust = dynamicCostStart.updated_section_totals || {};
    const bd = dynamicCostStart.cost_result?.breakdown || {};
    matTotal = val(ust.materials) > 0 ? val(ust.materials) : val(bd.structural?.bricks_mortar?.total_cost || bd.bricks_mortar?.total_cost || dMat);
    rccTotal = val(ust.rcc) > 0 ? val(ust.rcc) : val(bd.structural?.rcc?.total_cost || dRcc);
    labourTotal = val(ust.labour) > 0 ? val(ust.labour) : val(bd.structural?.labour_portion || dLab);
    tilesTotal = val(ust.tiles) > 0 ? val(ust.tiles) : val(bd.tiles?.dynamic_total || dTile);
    paintTotal = val(ust.painting) > 0 ? val(ust.painting) : val(bd.painting?.dynamic_total || dPai);
    plumbingTotal = val(ust.plumbing) > 0 ? val(ust.plumbing) : val(bd.plumbing?.dynamic_total || dPlu);
    electricalTotal = val(ust.electrical) > 0 ? val(ust.electrical) : val(bd.electrical?.dynamic_total || dEle);
    borewellTotal = val(ust.borewell) > 0 ? val(ust.borewell) : val(bd.borewell?.dynamic_total || dBor);
    carpentryTotal = val(ust.carpentry) !== undefined ? val(ust.carpentry) : val(bd.carpentry?.dynamic_total || dCar);
    openingsTotal = val(ust.openings) !== undefined ? val(ust.openings) : val(dOpen);
    subStructureTotal = val(ust.sub_structure) > 0 ? val(ust.sub_structure) : (dSub > 0 ? dSub : sSubVal);
    additionalTotal = val(ust.additional) > 0 ? val(ust.additional) : (dAdd > 0 ? dAdd : sAddVal);
  } else {
    // Static/manual mode: use the getFinalVal chain which respects user edits
    const getFinalVal = (calculated: number, initialKey: string, sectionKey: string) => {
      if (modifiedSections.has(sectionKey)) return calculated;
      if (initialProps?.totals && initialProps.totals[initialKey] !== undefined) {
        return initialProps.totals[initialKey];
      }
      return calculated;
    };
    matTotal = initialProps?.initialTotals?.bricks !== undefined ? initialProps.initialTotals.bricks : getFinalVal(sMat, 'bricksTotal', 'materials');
    rccTotal = initialProps?.initialTotals?.rcc !== undefined ? initialProps.initialTotals.rcc : getFinalVal(sRcc, 'rccTotal', 'rcc');
    labourTotal = initialProps?.initialTotals?.labour !== undefined ? initialProps.initialTotals.labour : getFinalVal(sLab, 'labourTotal', 'labour');
    tilesTotal = initialProps?.initialTotals?.tiles !== undefined ? initialProps.initialTotals.tiles : getFinalVal(sTile, 'tilesTotal', 'finishes');
    paintTotal = initialProps?.initialTotals?.painting !== undefined ? initialProps.initialTotals.painting : getFinalVal(sPai, 'paintTotal', 'finishes');
    plumbingTotal = initialProps?.initialTotals?.plumbing !== undefined ? initialProps.initialTotals.plumbing : getFinalVal(sPlu, 'plumbingTotal', 'plumbing');
    electricalTotal = initialProps?.initialTotals?.electrical !== undefined ? initialProps.initialTotals.electrical : getFinalVal(sEle, 'electricalTotal', 'electrical');
    borewellTotal = initialProps?.initialTotals?.borewell !== undefined ? initialProps.initialTotals.borewell : getFinalVal(sBor, 'borewellTotal', 'materials');
    carpentryTotal = initialProps?.initialTotals?.carpentry !== undefined ? initialProps.initialTotals.carpentry : getFinalVal(sCar, 'carpentryTotal', 'carpentry');
    openingsTotal = initialProps?.initialTotals?.openings !== undefined ? initialProps.initialTotals.openings : getFinalVal(sOpen, 'openingsTotal', 'openings');
    subStructureTotal = initialProps?.initialTotals?.subStructure !== undefined ? initialProps.initialTotals.subStructure : getFinalVal(sSubVal, 'subStructureTotal', 'subStructure');
    additionalTotal = initialProps?.initialTotals?.additional !== undefined ? initialProps.initialTotals.additional : getFinalVal(sAddVal, 'additionalTotal', 'additionalCosts');
  }

  const furnitureTotal = sFurn;

  const rawSub = matTotal + rccTotal + labourTotal + tilesTotal + paintTotal + plumbingTotal + electricalTotal + borewellTotal + carpentryTotal + openingsTotal + subStructureTotal + additionalTotal;
  const area = totalAreaSqft || 1;
  const currentRate = (rawSub + furnitureTotal) / area;
  // When dynamic data is present, backend already provides correctly computed section totals.
  // Applying sf on top would cause double-scaling. Only scale in pure static/manual mode.
  const sf = (!useDynamic && customPerSqft && hasEdited) ? (customPerSqft / currentRate) : 1;
  const s = (v: number) => Math.round(v * sf);

  const subTotalConstruction =
    subStructureTotal +
    s(matTotal) +
    s(rccTotal) +
    s(labourTotal) +
    s(tilesTotal) +
    s(paintTotal) +
    s(electricalTotal) +
    s(plumbingTotal) +
    s(openingsTotal) +
    s(carpentryTotal) +
    additionalTotal +
    s(borewellTotal);

  const discountAmount = Math.round(discount.type === 'percent' ? (subTotalConstruction * (val(discount.value) || 0) / 100) : (val(discount.value) || 0));
  const grandTotal = (subTotalConstruction - discountAmount) + furnitureTotal;

  const headerGrandTotal = !hasEdited && initialProps?.totalEstimate > 0 ? initialProps?.totalEstimate : grandTotal;
  const headerCostPerSqft = !hasEdited && initialProps?.costPerSqft > 0 ? initialProps?.costPerSqft : (customPerSqft || Math.round(subTotalConstruction / area));

  return {
    grandTotal: headerGrandTotal,
    matTotal: s(matTotal),
    rccTotal: s(rccTotal),
    labourTotal: s(labourTotal),
    tilesTotal: s(tilesTotal),
    paintTotal: s(paintTotal),
    plumbingTotal: s(plumbingTotal),
    electricalTotal: s(electricalTotal),
    openingsTotal: s(openingsTotal),
    borewellTotal: s(borewellTotal),
    carpentryTotal: s(carpentryTotal),
    subStructureTotal: subStructureTotal,
    additionalTotal: additionalTotal,
    furnitureTotal,
    assetsTotal: furnitureTotal,
    subTotalExclFurniture: subTotalConstruction,
    discountAmount,
    markupAmount: 0,
    costPerSqft: headerCostPerSqft,
    isOverBudget: false,
    maxBudget: 5000000
  };
};

/**
 * useFullCostEditValues: Logic and state management for FullCostEditMode.
 * Consolidation of hook logic into a single source of truth.
 */
export const useFullCostEditValues = (open: boolean, onClose: () => void, initialProps: any = {}) => {
  // Zustand Stores
  const currentUser = useAuthStore(s => s.user);
  const authProject = useAuthStore(s => s.projectBasicDetails);
  const plannerProject = useSceneStore(s => s.project);
  const showNotification = useNotificationStore(s => s.showNotification);

  const EstimatedData = useCostEstimationStore(s => s.data);
  const dynamicCostStart = useCostEstimationStore(s => s.dynamicData);
  const generateReportLoading = useCostEstimationStore(s => s.generateReportLoading);
  const generateReportSuccess = useCostEstimationStore(s => s.generateReportSuccess);
  const generateReportError = useCostEstimationStore(s => s.generateReportError);
  const generatedReportData = useCostEstimationStore(s => s.generatedReportData);
  const clearGenerateReportState = useCostEstimationStore(s => s.clearGenerateReportState);
  const generateAdvancedReport = useCostEstimationStore(s => s.generateAdvancedReport);
  const getGranularRecalculation = useCostEstimationStore(s => s.getGranularRecalculation);
  const clearDynamicCostState = useCostEstimationStore(s => s.clearDynamicCostState);

  // Normalized Context
  const userId = (currentUser as any)?.userId || (currentUser as any)?.id || 0;
  const projectId = initialProps?.projectId || authProject?.projectId || (plannerProject as any)?.projectId || (plannerProject as any)?.id || 0;
  const location = useMemo(() => {
    const ed = EstimatedData as any;
    return authProject?.projectLocation ||
      (plannerProject as any)?.projectLocation ||
      (plannerProject as any)?.location ||
      ed?.structural_estimation?.location_analysis?.detected_location ||
      ed?.structural_estimation?.detailed_floor_plan?.projectLocation ||
      ed?.input_summary?.location ||
      ed?.project_details?.location ||
      ed?.location ||
      "General India";
  }, [EstimatedData, plannerProject, authProject]);

  const projectIdForGallery = projectId;

  const [activeTab, setActiveTab] = useState(0);
  const [hasEdited, setHasEdited] = useState(false);
  const [discount, setDiscount] = useState<{ type: 'percent' | 'flat', value: number }>({ type: 'flat', value: 0 });
  const [customPerSqft, setCustomPerSqft] = useState<number | null>(null);
  const [modifiedSections, setModifiedSections] = useState<Set<string>>(new Set());

  // Mode & Preview State
  const [reportMode, setReportMode] = useState<'full' | 'single'>('full');
  const previewMode = 'a4';

  // Cost Data State
  const [materials, setMaterials] = useState<any>({ brick: { type: 'red_bricks', qty: 0, rate: 0 }, sand: { vol: 0, rate: 0 }, cement: { bags: 0, rate: 0 } });
  const [rccMaterials, setRccMaterials] = useState<any>({ steel: { qty: 0, rate: 0 }, cement: { bags: 0, rate: 0 }, concrete: { vol: 0, rate: 0, grade: 'm20' } });
  const [structureDetails, setStructureDetails] = useState<any>({ foundation: { type: 'Isolated', depth: 0 }, columns: { count: 0, size: '' }, slab: { thickness: 0 }, beams: { count: 0, size: '' } });
  const [labour, setLabour] = useState<any>({ calculationType: 'sqft', ratePerSqft: 500, skilled: 0, unskilled: 0 });
  const [finishes, setFinishes] = useState<any>({
    tiles: { floorRate: 0, floorQty: 0, wallRate: 0, wallQty: 0, size: '2x2', rate: 0, labour: 0 },
    painting: {}
  });
  const [plumbing, setPlumbing] = useState<any>({ coldPipes: 0, hotPipes: 0, drainagePipes: 0, tankTotal: 0, labour: 0 });
  const [electrical, setElectrical] = useState<any>({ ceilingLights: { count: 0, rate: 0 }, fans: { count: 0, rate: 0 }, tubeWallLights: { count: 0, rate: 0 }, switchboards: { count: 0, rate: 0 }, socket5A: { count: 0, rate: 0 }, labour: 0 });
  const [openings, setOpenings] = useState<any>({ totalCost: 0, items: [], material: 0, labour: 0 });
  const [carpentry, setCarpentry] = useState<any>({ total: 0 });
  const [subStructure, setSubStructure] = useState<any>({ items: [], total: 0 });
  const [additionalCosts, setAdditionalCosts] = useState<any>({ items: [], total: 0 });

  const [selectedReports, setSelectedReports] = useState<any>({
    cover: true,
    executiveSummary: true,
    quotation: true,
    milestones: true,
    boq: true,
    budgetAnalysis: true,
    managementSummary: true,
    safety: true,
    final: true,
    floorPlans: true,
    renderGallery: true
  });
  const [singleReportConfig, setSingleReportConfig] = useState<any>({ type: 'boq', name: 'BOQ', template: 1, theme: 'Professional Classic', showFooter: true });
  const [branding, setBranding] = useState<any>({ theme: 'client_presentation', language: 'English', coverImage: '', backgroundPattern: '', renderUrl: '', planUrl: '' });
  const [companyDetails, setCompanyDetails] = useState<any>(initialProps?.companyDetails || {
    name: currentUser?.userName || 'ZLENDEO REALTY',
    address: '',
    phone: currentUser?.phoneNumber || '',
    email: currentUser?.emailId || '',
    logo: '',
    website: '',
  });
  const [clientDetails, setClientDetails] = useState<any>(initialProps?.clientDetails || {
    name: '', // Maps to Client Name in UI
    projectName: authProject?.projectName || (plannerProject as any)?.projectName || (plannerProject as any)?.name || 'URBAN VILLA PROJECT',
    location: authProject?.projectLocation || location,
    date: new Date().toLocaleDateString(),
    phone: (plannerProject as any)?.clientPhone || '',
    email: (plannerProject as any)?.clientEmail || ''
  });
  const [pageOverrides, setPageOverrides] = useState<Set<string>>(new Set());
  const [milestones, setMilestones] = useState<any[]>([]);
  const [customNotes, setCustomNotes] = useState<any>({ intro: '', disclaimer: '', terms: '', declaration: '', management_summary: '' });
  const [imageBlobs, setImageBlobs] = useState<Record<string, string>>({});
  const [selectedRenders, setSelectedRenders] = useState<string[]>([]);
  const [selected2DLayouts, setSelected2DLayouts] = useState<string[]>([]);
  const [layoutTitles, setLayoutTitles] = useState<Record<string, string>>({});
  const [layoutAlignments, setLayoutAlignments] = useState<Record<string, string>>({});
  const [renderAlignments, setRenderAlignments] = useState<Record<string, string>>({});
  const [renderTitles, setRenderTitles] = useState<Record<string, string>>({});
  const [userOverridesMapping, setUserOverridesMapping] = useState<Record<string, any>>({});
  const [reportTypesOrder, setReportTypesOrder] = useState<string[]>(['cover', 'executiveSummary', 'quotation', 'milestones', 'boq', 'budgetAnalysis', 'managementSummary', 'safety', 'final']);
  const [quotationDetails, setQuotationDetails] = useState<any>({ number: '', terms: '', date: new Date().toLocaleDateString() });

  const [reportSettingsOpen, setReportSettingsOpen] = useState(false);
  const [settingsDialogMode, setSettingsDialogMode] = useState<'SETTINGS' | 'CONTENT'>('SETTINGS');
  const [activeSettingsTab, setActiveSettingsTab] = useState('BRANDING');
  const [activeSlide, setActiveSlide] = useState(0);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  // Sync details when authStore or plannerProject updates
  useEffect(() => {
    if (currentUser) {
      setCompanyDetails((prev: any) => ({
        ...prev,
        name: prev.name === 'ZLENDEO REALTY' ? (currentUser.userName || prev.name) : prev.name,
        phone: !prev.phone ? (currentUser.phoneNumber || prev.phone) : prev.phone,
        email: !prev.email ? (currentUser.emailId || prev.email) : prev.email,
      }));
    }
  }, [currentUser]);

  useEffect(() => {
    if (authProject) {
      setClientDetails((prev: any) => ({
        ...prev,
        projectName: (prev.projectName === 'URBAN VILLA PROJECT' || !prev.projectName) ? (authProject.projectName || prev.projectName) : prev.projectName,
        location: (prev.location === 'General India' || !prev.location || prev.location === 'Unknown') ? (authProject.projectLocation || prev.location) : prev.location
      }));
    } else if (plannerProject) {
      setClientDetails((prev: any) => ({
        ...prev,
        projectName: (prev.projectName === 'URBAN VILLA PROJECT' || !prev.projectName) ? ((plannerProject as any).projectName || (plannerProject as any).name || prev.projectName) : prev.projectName
      }));
    }
  }, [authProject, plannerProject]);
  const [isSharing, setIsSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [reportPollingStatus, setReportPollingStatus] = useState<'idle' | 'pending' | 'processing' | 'completed' | 'error'>('idle');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const pollingTimerRef = useRef<number | null>(null);
  const wasSavedRef = useRef(false);
  const isPollingRef = useRef(false);
  const isUserInitiatedRef = useRef(false);



  const validEstimatedData = useMemo(() => {
    const currentProjectId = plannerProject?.id;
    const estimatedDataProjectId = EstimatedData?.project_details?.id || EstimatedData?.id;
    if (currentProjectId && estimatedDataProjectId && String(currentProjectId) !== String(estimatedDataProjectId)) return null;
    return EstimatedData;
  }, [EstimatedData, plannerProject]);

  const totalAreaSqft = useMemo(() => {
    let detailed = (validEstimatedData as any)?.detailed_floor_plan || (validEstimatedData as any)?.structural_estimation?.detailed_floor_plan;
    if (typeof detailed === 'string') {
      try { detailed = JSON.parse(detailed); } catch (e) { detailed = null; }
    }
    if (detailed?.floor_plans && Array.isArray(detailed.floor_plans) && detailed.floor_plans.length > 0) {
      return Math.round(detailed.floor_plans.reduce((sum: number, fp: any) => sum + (fp.total_area_sqft || fp.built_up_area_sqft || fp.area_sqft || 0), 0));
    }
    return Math.round((EstimatedData as any)?.input_summary?.total_area_sqft || ((EstimatedData as any)?.input_analysis?.processed_total_area_m2 || 0) * 10.7639 || 2000);
  }, [EstimatedData, validEstimatedData]);

  const floorCount = useMemo(() => {
    let detailed = (validEstimatedData as any)?.detailed_floor_plan || (validEstimatedData as any)?.structural_estimation?.detailed_floor_plan;
    if (typeof detailed === 'string') {
      try { detailed = JSON.parse(detailed); } catch (e) { detailed = null; }
    }
    if (detailed?.floor_plans && Array.isArray(detailed.floor_plans) && detailed.floor_plans.length > 0) return detailed.floor_plans.length;
    if (detailed?.floors) return detailed.floors;
    if ((validEstimatedData as any)?.input_summary?.total_floors) return (validEstimatedData as any).input_summary.total_floors;
    return (plannerProject as any)?.noOfFloor || 1;
  }, [validEstimatedData, plannerProject]);

  const projectType = `Residential${floorCount > 1 ? ` / G+${floorCount - 1}` : ""}`;

  const savedReduxEdits: any = null; // useAppSelector placeholder
  const isDynamicLoading = useCostEstimationStore(s => s.dynamicLoading);
  const dynamicCostBusinessLoading = isDynamicLoading;

  // Initialization from JSON
  useEffect(() => {
    if (validEstimatedData && !hasEdited) {
      const se = validEstimatedData.structural_estimation || {};
      // 1. Materials (Brick, Sand, Cement for Masonry)
      const bm = se.bricks_mortar || se.material_based_totals?.["m20"]?.["red_bricks"]?.bricks_mortar || {};
      const bQty = val(bm.n_bricks || bm.bricks_count || bm.material_breakdown?.bricks?.quantity);
      const sVol = val(bm.sand_m3 || bm.material_breakdown?.sand?.quantity);
      const cBags = val(bm.cement_bags_mortar || bm.material_breakdown?.cement?.quantity);

      setMaterials({
        brick: {
          type: (bm.brick_type || 'red_bricks') as any,
          qty: bQty,
          rate: val(bm.bricks_rate || bm.material_breakdown?.bricks?.rate || (val(bm.bricks_cost || bm.material_breakdown?.bricks?.value) / (bQty || 1)))
        },
        sand: {
          vol: sVol,
          rate: val(bm.sand_rate || bm.material_breakdown?.sand?.rate || (val(bm.sand_cost || bm.material_breakdown?.sand?.value) / (sVol || 1)))
        },
        cement: {
          bags: cBags,
          rate: val(bm.cement_rate || bm.material_breakdown?.cement?.rate || (val(bm.mortar_cement_cost || bm.material_breakdown?.cement?.value) / (cBags || 1)))
        }
      });

      // 2. RCC Materials
      const rcc_direct = se.rcc || se.rcc_details || {};
      const rcc_from_grade = se.material_based_totals?.["m20"]?.["red_bricks"]?.rcc_details || {};
      const final_st = se.steel || rcc_direct?.steel || rcc_from_grade?.steel || rcc_direct;
      const final_cm = se.cement || rcc_direct?.cement || rcc_from_grade?.cement || rcc_direct;

      const stQty = val(final_st?.total_steel_kg || final_st?.steel_qty || final_st?.material_breakdown?.steel?.quantity);
      const stRate = val(final_st?.steel_rate || final_st?.material_breakdown?.steel?.rate || (val(final_st?.total_steel_cost || final_st?.steel_cost || final_st?.material_breakdown?.steel?.value) / (stQty || 1)));
      const ceBags = val(final_cm?.total_cement_bags_rcc || final_cm?.total_cement_bags || final_cm?.cement_bags || final_cm?.material_breakdown?.cement?.quantity);
      const ceRate = val(final_cm?.cement_rate || final_cm?.material_breakdown?.cement?.rate || (val(final_cm?.total_cement_cost_rcc || final_cm?.cement_cost || final_cm?.material_breakdown?.cement?.value) / (ceBags || 1)));

      const coVol = val(rcc_direct?.total_concrete_m3 || rcc_from_grade?.total_concrete_m3 || rcc_direct?.material_breakdown?.concrete?.quantity || rcc_direct?.material_breakdown?.aggregate?.quantity);
      const coRate = val(rcc_direct?.concrete_rate || rcc_from_grade?.concrete_rate || rcc_direct?.material_breakdown?.concrete?.rate || (val(rcc_direct?.total_concrete_cost || rcc_direct?.concrete_cost) / (coVol || 1)));

      setRccMaterials({
        steel: { qty: stQty, rate: stRate },
        cement: { bags: ceBags, rate: ceRate },
        concrete: { vol: coVol, rate: coRate, grade: (se.rcc_grade || 'm20') as any }
      });

      // 3. Labour
      const lb = se.labor || se.labour_details || {};
      const lbRate = val(lb.labor_rate_per_sqft);
      setLabour({
        calculationType: 'sqft', // Default to Sqft based on user preference
        ratePerSqft: lbRate > 0 ? lbRate : 500,
        skilled: val(lb.skilled_rate || 650), // Provide market defaults if missing
        unskilled: val(lb.unskilled_rate || 450),
        days: 0
      });

      // 4. Finishes (Painting & Tiles)
      const te_raw = validEstimatedData.tiles_estimation?.tiles_estimation || validEstimatedData.tiles_estimation || {};
      const tQuality = initialProps?.initialTileQuality || 'normal';
      const tNormal = te_raw.quality_options?.[tQuality] || te_raw.quality_options?.normal || te_raw.normal || {};
      const tQuant = tNormal.tile_quantities?.normal || tNormal.tile_quantities || tNormal.quantities || {};
      const tRates = tNormal.rates_used || tNormal.costs || {};
      const tCosts = tNormal.costs || {};

      const pQuality = initialProps?.initialPaintingQuality || 'normal';
      const pe_raw = validEstimatedData.painting_estimation?.painting_estimation || validEstimatedData.painting_estimation || {};
      const pData = pe_raw.quality_options?.[pQuality] || pe_raw.quality_options?.normal || {};
      const pCosts = pData.costs || pe_raw.costs || {};
      const pQtys = pData.quantities || pe_raw.quantities || {};

      setFinishes({
        tiles: {
          floorRate: val(tRates.floor_tile_rate || tCosts.material_rate || 90),
          floorQty: val(tQuant.floor_tile_count || tQuant.floor_tiles_qty || 0),
          wallRate: val(tRates.wall_tile_rate || 65),
          wallQty: val(tQuant.wall_tile_count || tQuant.wall_tiles_qty || 0),
          size: '2x2',
          rate: val(tCosts.material_rate) || 0,
          labour: val(tCosts.labor_rate) || 0
        },
        painting: {
          coats: 2,
          puttyRate: val(pCosts.putty_rate) || 45,
          primerRate: val(pCosts.primer_rate) || 220,
          interiorPaintRate: val(pCosts.interior_paint_rate) || 330,
          exteriorPaintRate: val(pCosts.exterior_paint_rate) || 280,
          labour: val(pCosts.labor_rate) || 18,
          primerQty: val(pQtys.primer_l || pe_raw.cost_breakdown?.painting_cost?.primer_liter) || 0,
          paintQty: val(pQtys.interior_paint_l || pe_raw.cost_breakdown?.painting_cost?.paint_liter) || 0
        }
      });

      // 5. MEP (Plumbing & Electrical)
      const tcv = validEstimatedData.total_cost_values || {};
      const cb = validEstimatedData.cost_breakdown || {};
      const plumb = tcv.plumbing_cost || cb.plumbing || {};
      const elec = tcv.electrical_cost || cb.electrical || {};

      const pe_obj = validEstimatedData.plumbing_estimation?.plumbing_estimation || validEstimatedData.plumbing_estimation || {};
      const pe_nest = pe_obj.tier_summary?.premium?.pipe_summary?.internal_pipes || pe_obj.pipe_summary?.internal_pipes || {};

      setPlumbing({
        coldPipes: val(pe_nest.cold_m || pe_nest.cold_pipes_m || plumb.cold_pipes_m || 0),
        hotPipes: val(pe_nest.hot_m || pe_nest.hot_pipes_m || plumb.hot_pipes_m || 0),
        drainagePipes: val(pe_nest.dwv_m || pe_nest.drainage_pipes_m || plumb.drainage_pipes_m || 0),
        coldRate: val(plumb.cold_pipes_rate || 200),
        hotRate: val(plumb.hot_pipes_rate || 200),
        dwvRate: val(plumb.drainage_pipes_rate || 120),
        tankTotal: val(plumb.tank_system_total || 3500),
        labour: val(plumb.labour_portion || plumb.labour_cost || plumb.labor_cost) || 0
      });

      setElectrical({
        ceilingLights: { count: val(elec.ceilingLights?.count || 4), rate: val(elec.ceilingLights?.rate || 250) },
        fans: { count: val(elec.fans?.count || 1), rate: val(elec.fans?.rate || 1800) },
        tubeWallLights: { count: val(elec.tubeWallLights?.count || 2), rate: val(elec.tubeWallLights?.rate || 450) },
        switchboards: { count: val(elec.switchboards?.count || 4), rate: val(elec.switchboards?.rate || 1200) },
        socket5A: { count: val(elec.socket5A?.count || 1), rate: val(elec.socket5A?.rate || 150) },
        labour: val(elec.labour_portion || elec.labour_cost || elec.labor_cost) || 0
      });

      // 6. Sub-Structure & Additional Site Works
      if (subStructure.items.length === 0) {
        const structuralEst = validEstimatedData.structural_estimation || {};
        const rawSub = structuralEst.rcc?.sub_structure || structuralEst.sub_structure || validEstimatedData.sub_structure || {};
        const details = rawSub.details || rawSub;
        const subItems: any[] = [];

        // Extract Excavation
        const ex = details.excavation_details || details.excavation_cost || details.excavation || {};
        if (Object.keys(ex).length > 0 || details.excavation_cost !== undefined) {
          subItems.push({
            name: 'Excavation',
            quantity: `${ex.volume_m3 || 0} m³`,
            cost: val(ex.cost || ex.total_cost || details.excavation_cost?.cost)
          });
        }

        // Extract PCC
        const pcc = details.pcc_detail || details.pcc || {};
        if (Object.keys(pcc).length > 0 || details.pcc_detail !== undefined) {
          subItems.push({
            name: 'PCC Base',
            quantity: `${pcc.volume_m3 || 0} m³`,
            cost: val(pcc.cost || details.pcc_detail?.cost)
          });
        }

        // Extract Formwork
        const fw = details.formwork_detail || details.formwork || {};
        if (Object.keys(fw).length > 0 || details.formwork_detail !== undefined) {
          subItems.push({
            name: 'Formwork',
            quantity: `${fw.area_sqm || 0} m²`,
            cost: val(fw.cost || details.formwork_detail?.cost)
          });
        }

        // Extract Soling
        if (details.soling_detail) {
          subItems.push({
            name: 'Soling',
            quantity: `${details.soling_detail.volume_m3 || 0} m³`,
            cost: val(details.soling_detail.cost)
          });
        }

        // Extract Plinth Filling
        if (details.plinth_filling_detail) {
          subItems.push({
            name: 'Plinth Filling',
            quantity: `${details.plinth_filling_detail.volume_m3 || 0} m³`,
            cost: val(details.plinth_filling_detail.cost)
          });
        }

        if (Array.isArray(rawSub.items)) {
          rawSub.items.forEach((it: any) => {
            if (!subItems.find(i => i.name === (it.name || it.item))) {
              subItems.push({ name: it.name || it.item, quantity: it.quantity || it.qty, cost: it.cost || it.amount });
            }
          });
        }

        const baseSubTotal = initialProps?.totals?.subStructureTotal || val(rawSub.total || rawSub.total_sub_structure_cost || rawSub.amount);
        setSubStructure({
          items: subItems,
          total: baseSubTotal || subItems.reduce((s, i) => s + (val(i.cost) || 0), 0)
        });
      }

      if (additionalCosts.items.length === 0) {
        const structuralEst = validEstimatedData.structural_estimation || {};
        const rawAdd = structuralEst.rcc?.additional_construction_cost || structuralEst.additional_construction_cost || validEstimatedData.additional_construction_cost || {};
        const addItems: any[] = [];

        const staircase = rawAdd.staircase || rawAdd.details?.staircase || {};
        const staircaseCost = val(rawAdd.staircase_cost || staircase.cost || rawAdd.details?.staircase_cost);
        if (staircaseCost > 0) addItems.push({ name: 'Staircase Work', cost: staircaseCost });

        const tank = rawAdd.overhead_tank_pump || rawAdd.details?.overhead_tank_pump || {};
        const tankCost = val(rawAdd.overhead_tank_and_pump_cost || rawAdd.overhead_tank_pump_cost || tank.cost || rawAdd.details?.overhead_tank_and_pump_cost);
        if (tankCost > 0) addItems.push({ name: 'Overhead Tank & Pump', cost: tankCost });

        const septic = rawAdd.septic_tank_drainage || rawAdd.details?.septic_tank_drainage || {};
        const septicCost = val(rawAdd.septic_tank_and_drainage_cost || rawAdd.septic_tank_and_drainage?.cost || rawAdd.septic_tank_drainage_cost || septic.cost || rawAdd.details?.septic_tank_and_drainage_cost);
        if (septicCost > 0) addItems.push({ name: 'Septic Tank & Drainage', cost: septicCost });

        if (val(rawAdd.compound_wall_cost) > 0) addItems.push({ name: 'Compound Wall', cost: val(rawAdd.compound_wall_cost) });

        if (Array.isArray(rawAdd.items)) {
          rawAdd.items.forEach((it: any) => {
            if (!addItems.find(i => i.name === (it.name || it.item))) {
              addItems.push({ name: it.name || it.item, quantity: it.quantity || it.qty, cost: it.cost || it.amount });
            }
          });
        }

        const baseAddTotal = initialProps?.totals?.additionalTotal || val(rawAdd.total || rawAdd.total_additional_cost || rawAdd.amount);
        setAdditionalCosts({
          items: addItems,
          total: baseAddTotal || addItems.reduce((s, i) => s + (val(i.cost) || 0), 0)
        });
      }

      // 7. Structural Details (Foundation, Columns, Beams, Slab)
      const layoutAnalysis = validEstimatedData.layout_analysis || se.layout_analysis || {};
      const structuralSummary = se.structural_summary || {};

      setStructureDetails({
        foundation: {
          type: structuralSummary.foundation_type || 'Isolated',
          depth: val(structuralSummary.foundation_depth || structuralSummary.depth_ft || 5)
        },
        columns: {
          count: val(layoutAnalysis.column_count || layoutAnalysis.columns?.length || structuralSummary.n_columns || 12),
          size: structuralSummary.column_size || '230 x 450'
        },
        slab: {
          thickness: val(structuralSummary.slab_thickness_mm || structuralSummary.slab_thickness || 125)
        },
        beams: {
          count: val(layoutAnalysis.beam_count || structuralSummary.n_beams || 16),
          size: structuralSummary.beam_size || '230 x 300'
        }
      });

      // Pre-populate company/client if available
      setCompanyDetails((prev: any) => ({
        ...prev,
        projectName: (plannerProject as any)?.projectName || (validEstimatedData as any)?.project_details?.name || "New Project"
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validEstimatedData, hasEdited]);

  const totals = useMemo(() => calculateProjectTotals({
    validEstimatedData, dynamicCostStart, materials, rccMaterials, labour,
    finishes, plumbing, electrical, openings, subStructure,
    additionalCosts, totalAreaSqft, customPerSqft, discount, hasEdited, initialProps, modifiedSections,
    tileQuality: initialProps?.initialTileQuality || 'normal',
    paintingQuality: initialProps?.initialPaintingQuality || 'normal',
    brickType: initialProps?.initialBrickType || 'red_bricks',
    rccGrade: initialProps?.initialRccGrade || 'm20'
  }), [
    validEstimatedData, dynamicCostStart, customPerSqft, discount, materials, rccMaterials,
    labour, finishes, plumbing, electrical, openings, carpentry, subStructure, additionalCosts,
    initialProps?.totalEstimate, initialProps?.costPerSqft, initialProps?.totals?.maxBudget,
    initialProps?.initialTotals, modifiedSections
  ]);


  const onInputChange = useCallback((section: string, field: string | null, sub: string | null, value: any) => {
    setHasEdited(true); setModifiedSections(prev => new Set(prev).add(section));
    let parsedValue = value;
    if (typeof value === 'string') {
      if (value.trim() === '') parsedValue = 0;
      else if (!isNaN(Number(value))) {
        parsedValue = parseFloat(value);
        if (parsedValue === Math.floor(parsedValue)) parsedValue = Math.floor(parsedValue);
      }
    }
    if (typeof parsedValue === 'number' && isNaN(parsedValue)) parsedValue = 0;

    if (section === 'materials') setMaterials((p: any) => sub ? { ...p, [field!]: { ...p[field!], [sub]: parsedValue } } : { ...p, [field!]: parsedValue });
    else if (section === 'rcc') setRccMaterials((p: any) => sub ? { ...p, [field!]: { ...p[field!], [sub]: parsedValue } } : { ...p, [field!]: parsedValue });
    else if (section === 'structure') setStructureDetails((p: any) => sub ? { ...p, [field!]: { ...p[field!], [sub]: parsedValue } } : { ...p, [field!]: parsedValue });
    else if (section === 'labour') setLabour((p: any) => sub ? { ...p, [field!]: { ...p[field!], [sub]: parsedValue } } : { ...p, [field!]: parsedValue });
    else if (section === 'finishes') setFinishes((p: any) => sub ? { ...p, [field!]: { ...p[field!], [sub]: parsedValue } } : { ...p, [field!]: parsedValue });
    else if (section === 'plumbing') setPlumbing((p: any) => sub ? { ...p, [field!]: { ...p[field!], [sub]: parsedValue } } : { ...p, [sub || field!]: parsedValue });
    else if (section === 'electrical') setElectrical((p: any) => sub ? { ...p, [field || sub!]: { ...(p as any)[field || sub!], [sub]: parsedValue } } : { ...p, [field!]: parsedValue });
    else if (section === 'openings') setOpenings((p: any) => sub ? { ...p, [field!]: { ...p[field!], [sub]: parsedValue } } : { ...p, [field!]: parsedValue });
    else if (section === 'subStructure') setSubStructure((p: any) => sub === 'items' ? { ...p, items: value, total: value.reduce((acc: number, curr: any) => acc + (val(curr.cost) || 0), 0) } : { ...p, total: parsedValue });
    else if (section === 'additionalCosts') setAdditionalCosts((p: any) => sub === 'items' ? { ...p, items: value, total: value.reduce((acc: number, curr: any) => acc + (val(curr.cost) || 0), 0) } : { ...p, total: parsedValue });
    else if (section === 'discount') setDiscount((p: any) => ({ ...p, [field!]: parsedValue }));
  }, []);

  const handleRecalculate = useCallback(() => {
    if (!validEstimatedData?.estimate_id) return;
    const { material, rcc, finishing, days, ...cleanLabour } = labour as any;

    // Dynamically grab the exact values that were overridden
    const sectionMap: Record<string, any> = {
      materials,
      rcc: rccMaterials,
      structure: structureDetails,
      labour: cleanLabour,
      finishes,
      plumbing,
      electrical,
      subStructure,
      additionalCosts
    };

    const overrideValues: any = {};
    Array.from(modifiedSections).forEach(sec => {
      if (sectionMap[sec]) {
        overrideValues[sec] = sectionMap[sec];
      }
    });

    const payload = {
      estimate_id: validEstimatedData.estimate_id || validEstimatedData.id || (validEstimatedData as any).EstimateId,
      projectId: projectIdForGallery || 0,
      materials,
      structural: { ...rccMaterials, ...structureDetails, labour: cleanLabour },
      painting: finishes.painting,
      tiles: finishes.tiles,
      plumbing,
      electrical,
      carpentry_other: carpentry,
      sub_structure: subStructure,
      additional_construction_cost: additionalCosts,
      assets: { material: (openings.material || 0) + (totals.furnitureTotal || 0), labour: openings.labour },
      userId: Number(currentUser?.userId),
      user_overrides: {
        modified_sections: Array.from(modifiedSections),
        values: overrideValues,
        note: "These sections contain user-overridden values that should supersede database defaults"
      },
      section_totals: {
        materials: totals.matTotal,
        rcc: totals.rccTotal,
        labour: totals.labourTotal,
        finishes: totals.tilesTotal + totals.paintTotal,
        tiles: totals.tilesTotal,
        painting: totals.paintTotal,
        plumbing: totals.plumbingTotal,
        electrical: totals.electricalTotal,
        sub_structure: totals.subStructureTotal,
        additional: totals.additionalTotal,
        borewell: totals.borewellTotal,
        openings: totals.openingsTotal,
        carpentry: totals.carpentryTotal,
        grand_total: totals.grandTotal
      }
    };
    getGranularRecalculation(payload);
  }, [validEstimatedData, labour, projectIdForGallery, materials, rccMaterials, structureDetails, finishes, plumbing, electrical, carpentry, subStructure, additionalCosts, openings, totals.furnitureTotal, currentUser, getGranularRecalculation]);

  // --- PERSISTENCE LOGIC (ZLESTORE) ---
  const STORAGE_KEY = `zlestore_cost_edit_${projectIdForGallery}`;

  const handleSave = useCallback(() => {
    // Final persistence to ZLESTORE before exiting
    const finalState = {
      materials, rccMaterials, structureDetails, labour, finishes, plumbing, electrical,
      carpentry, subStructure, additionalCosts, openings,
      modifiedSections: Array.from(modifiedSections),
      discount, customPerSqft, hasEdited: true,
      branding, companyDetails, clientDetails, customNotes, milestones,
      reportTypesOrder, selectedReports, userOverridesMapping, singleReportConfig,
      lastSaved: new Date().toISOString()
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(finalState));

    showNotification("Changes Saved!", 'success');
    onClose();
  }, [STORAGE_KEY, materials, rccMaterials, structureDetails, finishes, plumbing, electrical, carpentry, subStructure, additionalCosts, openings, modifiedSections, discount, customPerSqft, branding, companyDetails, clientDetails, customNotes, milestones, reportTypesOrder, selectedReports, userOverridesMapping, singleReportConfig, showNotification, onClose]);

  const handleFullReset = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(`${STORAGE_KEY}_temp`);
    clearDynamicCostState();
    setHasEdited(false);
    setDiscount({ type: 'flat', value: 0 });
    setCustomPerSqft(null);
    setModifiedSections(new Set());
    showNotification('Reset to Defaults', 'info');
  }, [STORAGE_KEY, clearDynamicCostState, showNotification]);

  // Auto-save to Temporary Store (ZLESTORE) on any change
  useEffect(() => {
    if (hasEdited) {
      const tempState = {
        materials, rccMaterials, structureDetails, labour, finishes, plumbing, electrical,
        carpentry, subStructure, additionalCosts, openings,
        modifiedSections: Array.from(modifiedSections),
        discount, customPerSqft, hasEdited: true,
        branding, companyDetails, clientDetails, customNotes, milestones,
        reportTypesOrder, selectedReports, userOverridesMapping, singleReportConfig
      };
      localStorage.setItem(`${STORAGE_KEY}_temp`, JSON.stringify(tempState));
    }
  }, [materials, rccMaterials, structureDetails, finishes, plumbing, electrical, carpentry, subStructure, additionalCosts, openings, modifiedSections, discount, customPerSqft, hasEdited, branding, companyDetails, clientDetails, customNotes, milestones, reportTypesOrder, selectedReports, userOverridesMapping, singleReportConfig, STORAGE_KEY]);

  // Load from ZLESTORE on mount
  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(`${STORAGE_KEY}_temp`);
    if (stored && !hasEdited) {
      try {
        const p = JSON.parse(stored);
        if (p.materials) setMaterials(p.materials);
        if (p.rccMaterials) setRccMaterials(p.rccMaterials);
        if (p.structureDetails) setStructureDetails(p.structureDetails);
        if (p.labour) setLabour(p.labour);
        if (p.finishes) setFinishes(p.finishes);
        if (p.plumbing) setPlumbing(p.plumbing);
        if (p.electrical) setElectrical(p.electrical);
        if (p.carpentry) setCarpentry(p.carpentry);
        if (p.subStructure) setSubStructure(p.subStructure);
        if (p.additionalCosts) setAdditionalCosts(p.additionalCosts);
        if (p.openings) setOpenings(p.openings);
        if (p.modifiedSections) setModifiedSections(new Set(p.modifiedSections));
        if (p.discount) setDiscount(p.discount);
        if (p.customPerSqft) setCustomPerSqft(p.customPerSqft);
        if (p.branding) setBranding(p.branding);
        if (p.companyDetails) setCompanyDetails(p.companyDetails);
        if (p.clientDetails) setClientDetails(p.clientDetails);
        if (p.customNotes) setCustomNotes(p.customNotes);
        if (p.milestones) setMilestones(p.milestones);
        if (p.reportTypesOrder) setReportTypesOrder(p.reportTypesOrder);
        if (p.selectedReports) setSelectedReports(p.selectedReports);
        if (p.userOverridesMapping) setUserOverridesMapping(p.userOverridesMapping);
        if (p.singleReportConfig) setSingleReportConfig(p.singleReportConfig);
        setHasEdited(true);
      } catch (e) {
        console.error("Failed to restore from ZLESTORE", e);
      }
    }
  }, [STORAGE_KEY, hasEdited]);

  const handleResetSection = useCallback((section: string) => {
    if (!validEstimatedData) return;
    setModifiedSections(prev => {
      const next = new Set(prev);
      next.delete(section);
      return next;
    });

    const se = validEstimatedData.structural_estimation || {};
    const bm = se.bricks_mortar || (se.material_based_totals?.["m20"]?.["red_bricks"]?.bricks_mortar);
    const lb = se.labor || se.labour_details;

    const rcc_from_grade = se.material_based_totals?.["m20"]?.["red_bricks"]?.rcc_details;
    const rcc_direct = se.rcc || se.rcc_details;
    const final_st = se.steel || rcc_direct?.steel || rcc_from_grade?.steel || rcc_direct;
    const final_cm = se.cement || rcc_direct?.cement || rcc_from_grade?.cement || rcc_direct;

    if (section === 'materials' && bm) {
      const bQty = val(bm.n_bricks || bm.bricks_count || bm.material_breakdown?.bricks?.quantity);
      const bCost = val(bm.bricks_cost || bm.material_breakdown?.bricks?.value);
      const sQty = val(bm.sand_m3 || bm.material_breakdown?.sand?.quantity);
      const sCost = val(bm.sand_cost || bm.material_breakdown?.sand?.value);
      const cQty = val(bm.cement_bags_mortar || bm.material_breakdown?.cement?.quantity);
      const cCost = val(bm.mortar_cement_cost || bm.material_breakdown?.cement?.value);

      setMaterials({
        brick: { type: (bm.brick_type || 'red_bricks') as any, qty: bQty, rate: bCost / (bQty || 1) },
        sand: { vol: sQty, rate: sCost / (sQty || 1) },
        cement: { bags: cQty, rate: cCost / (cQty || 1) },
      });
    }
    if (section === 'rcc' && (final_st || final_cm)) {
      const steelQty = val(final_st?.total_steel_kg || final_st?.steel_qty || final_st?.material_breakdown?.steel?.quantity);
      const steelCost = val(final_st?.total_steel_cost || final_st?.steel_cost || final_st?.material_breakdown?.steel?.value);
      const cementQty = val(final_cm?.total_cement_bags_rcc || final_cm?.cement_bags || final_cm?.material_breakdown?.cement?.quantity);
      const cementCost = val(final_cm?.total_cement_cost_rcc || final_cm?.cement_cost || final_cm?.material_breakdown?.cement?.value);

      setRccMaterials({
        steel: { qty: steelQty, rate: steelCost / (steelQty || 1) },
        cement: { bags: cementQty, rate: cementCost / (cementQty || 1) },
        concrete: { vol: 0, rate: 0, grade: 'm20' }
      });

      const layoutAnalysis = validEstimatedData.layout_analysis || se.layout_analysis || {};
      const structuralSummary = se.structural_summary || {};
      setStructureDetails({
        foundation: {
          type: structuralSummary.foundation_type || 'Isolated',
          depth: val(structuralSummary.foundation_depth || structuralSummary.depth_ft || 5)
        },
        columns: {
          count: val(layoutAnalysis.column_count || layoutAnalysis.columns?.length || structuralSummary.n_columns || 12),
          size: structuralSummary.column_size || '230 x 450'
        },
        slab: {
          thickness: val(structuralSummary.slab_thickness_mm || structuralSummary.slab_thickness || 125)
        },
        beams: {
          count: val(layoutAnalysis.beam_count || structuralSummary.n_beams || 16),
          size: structuralSummary.beam_size || '230 x 300'
        }
      });
    }
    if (section === 'labour' && lb) {
      setLabour((prev: any) => ({ ...prev, calculationType: 'sqft', ratePerSqft: val(lb.labor_rate_per_sqft) || 500 }));
    }
    if (section === 'finishes') {
      const te = validEstimatedData.tiles_estimation || {};
      const tQuality = initialProps?.initialTileQuality || 'normal';
      const tNormal = te.quality_options?.[tQuality] || te.normal || {};
      const tQuant = tNormal.tile_quantities?.normal || tNormal.tile_quantities || {};
      const tRates = tNormal.rates_used || {};
      const tCosts = tNormal.costs || {};

      const pQuality = initialProps?.initialPaintingQuality || 'normal';
      const pe = validEstimatedData.painting_estimation || (validEstimatedData as any)?.cost_breakdown?.painting_cost || {};
      const pData = pe.quality_options?.[pQuality] || pe.painting_estimation?.quality_options?.[pQuality] || {};
      const pCosts = pData.costs || {};

      setFinishes({
        tiles: {
          floorRate: val(tRates.floor_tile_rate || tCosts.material_rate),
          floorQty: val(tQuant.floor_tile_count),
          wallRate: val(tRates.wall_tile_rate),
          wallQty: val(tQuant.wall_tile_count),
          size: '2x2',
          rate: val(tCosts.material_rate) || 90,
          labour: val(tCosts.labor_rate) || 35
        },
        painting: {
          coats: 2,
          puttyRate: val(pCosts.putty_rate) || 45,
          primerRate: val(pCosts.primer_rate) || 220,
          interiorPaintRate: val(pCosts.interior_paint_rate) || 330,
          exteriorPaintRate: val(pCosts.exterior_paint_rate) || 280,
          labour: val(pCosts.labor_rate) || 18,
          primerQty: val(pData.quantities?.primer_l || validEstimatedData.cost_breakdown?.painting_cost?.primer_liter) || 26.02,
          paintQty: val(pData.quantities?.interior_paint_l || validEstimatedData.cost_breakdown?.painting_cost?.paint_liter) || 50.96
        },
      });
    }
    if (section === 'plumbing') {
      const tcv = validEstimatedData.total_cost_values || {};
      const cb_p = validEstimatedData.cost_breakdown || {};
      const plumb = tcv.plumbing_cost || cb_p.plumbing || {};
      const pe_nest = validEstimatedData.plumbing_estimation?.plumbing_estimation?.tier_summary?.premium?.pipe_summary?.internal_pipes || {};

      setPlumbing({
        coldPipes: val(pe_nest.cold_m || plumb.cold_pipes_m || 47),
        hotPipes: val(pe_nest.hot_m || plumb.hot_pipes_m || 42),
        drainagePipes: val(pe_nest.dwv_m || plumb.drainage_pipes_m || 23),
        coldRate: val(plumb.cold_pipes_rate || 200),
        hotRate: val(plumb.hot_pipes_rate || 200),
        dwvRate: val(plumb.drainage_pipes_rate || 120),
        tankTotal: val(plumb.tank_system_total || 3500),
        labour: val(plumb.labour_portion || plumb.labour_cost || plumb.labor_cost) || 45000
      });
    }
    if (section === 'electrical') {
      const tcv = validEstimatedData.total_cost_values || {};
      const cb_e = validEstimatedData.cost_breakdown || {};
      const elec = tcv.electrical_cost || cb_e.electrical || {};
      setElectrical({
        ceilingLights: { count: val(elec.ceilingLights?.count || 4), rate: val(elec.ceilingLights?.rate || 250) },
        fans: { count: val(elec.fans?.count || 1), rate: val(elec.fans?.rate || 1800) },
        tubeWallLights: { count: val(elec.tubeWallLights?.count || 2), rate: val(elec.tubeWallLights?.rate || 450) },
        switchboards: { count: val(elec.switchboards?.count || 4), rate: val(elec.switchboards?.rate || 1200) },
        socket5A: { count: val(elec.socket5A?.count || 1), rate: val(elec.socket5A?.rate || 150) },
        labour: val(elec.labour_portion || elec.labour_cost || elec.labor_cost) || 35000
      });
    }

    if (section === 'subStructure') {
      const se2 = validEstimatedData.structural_estimation || {};
      const rawSub = se2.rcc?.sub_structure || se2.sub_structure || validEstimatedData.sub_structure || {};
      const subItems: any[] = [];
      if (rawSub.excavation_cost) subItems.push({ name: 'Excavation', quantity: `${rawSub.excavation_cost.volume_m3 || rawSub.excavation_cost.details?.volume_m3 || 0} m³`, cost: val(rawSub.excavation_cost.cost || rawSub.excavation_cost.details?.cost) });
      if (rawSub.pcc_detail) subItems.push({ name: 'PCC Base', quantity: `${rawSub.pcc_detail.volume_m3 || 0} m³`, cost: val(rawSub.pcc_detail.cost) });
      if (rawSub.formwork_detail) subItems.push({ name: 'Formwork', quantity: `${rawSub.formwork_detail.area_sqm || 0} m²`, cost: val(rawSub.formwork_detail.cost) });
      if (rawSub.soling_detail) subItems.push({ name: 'Soling', quantity: `${rawSub.soling_detail.volume_m3 || 0} m³`, cost: val(rawSub.soling_detail.cost) });
      if (rawSub.plinth_filling_detail) subItems.push({ name: 'Plinth Filling', quantity: `${rawSub.plinth_filling_detail.volume_m3 || 0} m³`, cost: val(rawSub.plinth_filling_detail.cost) });
      setSubStructure({
        items: subItems as any,
        total: subItems.reduce((acc: number, curr: any) => acc + val(curr.cost), 0)
      });
    }
    if (section === 'additionalCosts') {
      const se2 = validEstimatedData.structural_estimation || {};
      const rawAdd = se2.rcc?.additional_construction_cost || se2.additional_construction_cost || validEstimatedData.additional_construction_cost || {};
      const addItems: any[] = [];
      const staircaseCost = val(rawAdd.staircase_cost || rawAdd.staircase?.cost);
      if (staircaseCost > 0) addItems.push({ name: 'Staircase Work', cost: staircaseCost });
      const tankCost = val(rawAdd.overhead_tank_and_pump_cost || rawAdd.overhead_tank_pump?.cost);
      if (tankCost > 0) addItems.push({ name: 'Overhead Tank & Pump', cost: tankCost });
      const septicCost = val(rawAdd.septic_tank_and_drainage_cost || rawAdd.septic_tank_drainage?.cost);
      if (septicCost > 0) addItems.push({ name: 'Septic Tank & Drainage', cost: septicCost });
      setAdditionalCosts({
        items: addItems as any,
        total: val(rawAdd.total_additional_cost || rawAdd.total || rawAdd.amount) || addItems.reduce((acc: number, curr: any) => acc + val(curr.cost), 0)
      });
    }
    showNotification(`${section.toUpperCase()} reset to original estimate`, 'info');
  }, [validEstimatedData, showNotification]);

  const projectData = useMemo(() => {
    const additionalConfig: any = {};
    if (selectedReports['milestones'] && milestones.length > 0) additionalConfig.milestone_details = milestones;

    const getFullPayloadUrl = (path: string) => {
      if (!path) return '';
      if (path.startsWith('http') || path.startsWith('data:') || path.startsWith('blob:')) {
        // If it's already a full URL from our blob but missing the SAS token, add it
        const blobBase = (import.meta.env.VITE_COST_ESTIMATION_BLOB_CONTAINER_URL || '').replace(/"/g, '').trim();
        const sasToken = (import.meta.env.VITE_BLOB_KEY || '').replace(/"/g, '').trim();
        if (blobBase && path.startsWith(blobBase) && !path.includes('sig=') && sasToken) {
          const sep = path.includes('?') ? '&' : '?';
          return `${path}${sep}${sasToken}`;
        }
        return path;
      }
      // Resolve relative gallery paths
      const baseUrl = (import.meta.env.VITE_COST_ESTIMATION_BLOB_CONTAINER_URL || '').replace(/"/g, '').trim();
      const key = (import.meta.env.VITE_BLOB_KEY || '').replace(/"/g, '').trim();
      const separator = path.includes('?') ? '&' : '?';
      return `${baseUrl}${path}${separator}${key}`;
    };

    return {
      ...customNotes,
      discount: discount,
      report_visuals: {
        coverImage: getFullPayloadUrl(branding.coverImage),
        backgroundImage: getFullPayloadUrl(branding.backgroundPattern || branding.backgroundImage || ''),
        render_titles: renderTitles,
        render_alignments: renderAlignments,
        selectedRenderImages: selectedRenders.map(blobUrl => {
          const relPath = Object.keys(imageBlobs).find(key => imageBlobs[key] === blobUrl) || blobUrl;
          return getFullPayloadUrl(relPath);
        }),
        renderUrl: getFullPayloadUrl(branding.renderUrl)
      },
      floor_plan_layouts: {
        layout_titles: layoutTitles,
        layout_alignments: layoutAlignments,
        selected2DLayoutImages: selected2DLayouts.map(originalUrl => ({
          url: originalUrl,
          name: layoutTitles[originalUrl] || 'Floor Plan',
          blob_url: getFullPayloadUrl(originalUrl)
        })),
        planUrl: getFullPayloadUrl(branding.planUrl)
      },
      business_insights: [
        { label: "Market Competitiveness", value: "Optimized design achieving 12% higher efficiency than regional benchmarks." },
        { label: "Asset Appreciation", value: "Strategic material selection projected to enhance resale value by ~15%." },
        { label: "Construction Speed", value: "Engineered structural solutions reducing civil work duration by 18-22 days." },
        { label: "Sustainability", value: "Eco-conscious material mapping reducing long-term maintenance costs by 10%." }
      ],
      cost_summary: {
        furniture_interiors: totals.furnitureTotal,
        current_total: totals.grandTotal,
        grand_total: totals.grandTotal,
        sub_total: totals.subTotalExclFurniture,
        discount_amount: totals.discountAmount || 0,
        discount_type: discount.type,
        discount_value: discount.value,
        rcc_total: totals.rccTotal || 0,
        masonry_total: totals.matTotal || 0,
        tiles_total: totals.tilesTotal || 0,
        paint_total: totals.paintTotal || 0,
        electrical_total: totals.electricalTotal || 0,
        plumbing_total: totals.plumbingTotal || 0,
        carpentry_total: totals.carpentryTotal || 0,
        openings_total: totals.openingsTotal || 0,
        borewell_total: totals.borewellTotal || 0,
        labour_total: totals.labourTotal || 0,
        structure_total: (totals.matTotal || 0) + (totals.rccTotal || 0),
        finishing_total: (totals.paintTotal || 0) + (totals.tilesTotal || 0),
        mep_total: (totals.plumbingTotal || 0) + (totals.electricalTotal || 0) + (totals.borewellTotal || 0),
        carpentry_openings_total: (totals.carpentryTotal || 0) + (totals.openingsTotal || 0),
        area_sqft: totalAreaSqft || 0,
        cost_per_sqft: totals.costPerSqft || 0
      },
      page_cost_data: {
        cover: { grand_total: totals.grandTotal, area_sqft: totalAreaSqft || 0, cost_per_sqft: totals.costPerSqft || 0 },
        executiveSummary: { grand_total: totals.grandTotal, sub_total: totals.subTotalExclFurniture, furniture_interiors: totals.furnitureTotal, discount_amount: totals.discountAmount || 0, structure_total: (totals.matTotal || 0) + (totals.rccTotal || 0), finishing_total: (totals.paintTotal || 0) + (totals.tilesTotal || 0), mep_total: (totals.plumbingTotal || 0) + (totals.electricalTotal || 0) + (totals.borewellTotal || 0), carpentry_openings_total: (totals.carpentryTotal || 0) + (totals.openingsTotal || 0), labour_total: totals.labourTotal || 0, area_sqft: totalAreaSqft || 0, cost_per_sqft: totals.costPerSqft || 0 },
        boq: { rcc_total: totals.rccTotal || 0, masonry_total: totals.matTotal || 0, tiles_total: totals.tilesTotal || 0, paint_total: totals.paintTotal || 0, structure_subtotal: (totals.matTotal || 0) + (totals.rccTotal || 0) },
        budgetAnalysis: { grand_total: totals.grandTotal, structure_total: (totals.matTotal || 0) + (totals.rccTotal || 0), finishing_total: (totals.paintTotal || 0) + (totals.tilesTotal || 0), mep_total: (totals.plumbingTotal || 0) + (totals.electricalTotal || 0) + (totals.borewellTotal || 0), carpentry_openings_total: (totals.carpentryTotal || 0) + (totals.openingsTotal || 0), labour_total: totals.labourTotal || 0, furniture_interiors: totals.furnitureTotal, area_sqft: totalAreaSqft || 0, cost_per_sqft: totalAreaSqft ? Math.round((totals.grandTotal || 0) / totalAreaSqft) : 0 },
        milestones: { grand_total: totals.grandTotal, area_sqft: totalAreaSqft || 0 },
        managementSummary: { grand_total: totals.grandTotal, structure_total: (totals.matTotal || 0) + (totals.rccTotal || 0), finishing_total: (totals.paintTotal || 0) + (totals.tilesTotal || 0), mep_total: (totals.plumbingTotal || 0) + (totals.electricalTotal || 0) + (totals.borewellTotal || 0), carpentry_openings_total: (totals.carpentryTotal || 0) + (totals.openingsTotal || 0), labour_total: totals.labourTotal || 0, area_sqft: totalAreaSqft || 0, cost_per_sqft: totalAreaSqft ? Math.round((totals.grandTotal || 0) / totalAreaSqft) : 0 },
        quotation: { grand_total: totals.grandTotal, sub_total: totals.subTotalExclFurniture, discount_amount: totals.discountAmount || 0, furniture_interiors: totals.furnitureTotal, rcc_total: totals.rccTotal || 0, masonry_total: totals.matTotal || 0, tiles_total: totals.tilesTotal || 0, paint_total: totals.paintTotal || 0, electrical_total: totals.electricalTotal || 0, plumbing_total: totals.plumbingTotal || 0, carpentry_total: totals.carpentryTotal || 0, openings_total: totals.openingsTotal || 0, borewell_total: totals.borewellTotal || 0, labour_total: totals.labourTotal || 0, area_sqft: totalAreaSqft || 0, cost_per_sqft: totalAreaSqft ? Math.round((totals.grandTotal || 0) / totalAreaSqft) : 0 },
        safety: { grand_total: totals.grandTotal, area_sqft: totalAreaSqft || 0 },
        brandVision: { grand_total: totals.grandTotal, area_sqft: totalAreaSqft || 0 },
        final: { grand_total: totals.grandTotal, area_sqft: totalAreaSqft || 0 }
      },
      additional_config: Object.keys(additionalConfig).length > 0 ? additionalConfig : undefined,
      company_details: {
        company_name: companyDetails.name,
        company_logo_url: companyDetails.logo || '/Zrealty_logo.svg',
        company_email: companyDetails.email,
        company_phone: companyDetails.phone,
        company_address: companyDetails.address,
        website: companyDetails.website,
        project_name: companyDetails.projectName || clientDetails.projectName
      },
      client_details: {
        client_name: clientDetails.clientName,
        location: clientDetails.location,
        phone: clientDetails.phone,
        email: clientDetails.email
      }
    };
  }, [customNotes, discount, branding, renderTitles, renderAlignments, selectedRenders, imageBlobs, layoutTitles, layoutAlignments, selected2DLayouts, totals, totalAreaSqft, selectedReports, milestones, companyDetails, clientDetails, currentUser]);



  const handleTriggerGeneration = useCallback(() => {
    const estimateId = EstimatedData?.estimate_id || EstimatedData?.id || (EstimatedData as any)?.EstimateId;
    if (!estimateId) {
      showNotification("No valid estimate session found.", 'error');
      return;
    }

    clearGenerateReportState();
    isPollingRef.current = false;
    isUserInitiatedRef.current = true;
    setReportPollingStatus('pending');

    const reportTypes = reportTypesOrder.filter(t => selectedReports[t]);

    // Automatic Floor Plan insertion if selected
    if (selected2DLayouts.length > 0 && !reportTypes.includes('floorPlans')) {
      const coverIdx = reportTypes.indexOf('cover');
      if (coverIdx !== -1) {
        reportTypes.splice(coverIdx + 1, 0, 'floorPlans');
      } else {
        reportTypes.unshift('floorPlans');
      }
    }

    const getFullPayloadUrl = (path: string) => {
      if (!path) return '';
      if (path.startsWith('http') || path.startsWith('data:') || path.startsWith('blob:')) {
        const blobBase = (import.meta.env.VITE_COST_ESTIMATION_BLOB_CONTAINER_URL || '').replace(/"/g, '').trim();
        const sasToken = (import.meta.env.VITE_BLOB_KEY || '').replace(/"/g, '').trim();
        if (blobBase && path.startsWith(blobBase) && !path.includes('sig=') && sasToken) {
          const sep = path.includes('?') ? '&' : '?';
          return `${path}${sep}${sasToken}`;
        }
        return path;
      }
      const baseUrl = (import.meta.env.VITE_COST_ESTIMATION_BLOB_CONTAINER_URL || '').replace(/"/g, '').trim();
      const key = (import.meta.env.VITE_BLOB_KEY || '').replace(/"/g, '').trim();
      const separator = path.includes('?') ? '&' : '?';
      return `${baseUrl}${path}${separator}${key}`;
    };

    const finalPayload: any = {
      estimate_id: estimateId,
      projectId: projectId || 0,
      userId: Number(userId || 0),
      user_overrides_mapping: userOverridesMapping[reportMode] || {},
      company_details: companyDetails,
      client_details: clientDetails,
      branding: {
        ...branding,
        coverImage: getFullPayloadUrl(branding.coverImage),
        backgroundImage: getFullPayloadUrl(branding.backgroundPattern || branding.backgroundImage || ''),
        planUrl: getFullPayloadUrl(branding.planUrl),
        renderUrl: getFullPayloadUrl(branding.renderUrl)
      },
      report_visuals: {
        coverImage: getFullPayloadUrl(branding.coverImage),
        backgroundImage: getFullPayloadUrl(branding.backgroundPattern || branding.backgroundImage || ''),
        selectedRenderImages: selectedRenders.map((url, idx) => ({
          name: renderTitles[url] || `3D Render ${idx + 1}`,
          blob_url: getFullPayloadUrl(url)
        }))
      },
      floor_plan_layouts: {
        selected2DLayoutImages: selected2DLayouts.map((url, idx) => ({
          name: `Floor Plan ${idx + 1}`,
          blob_url: getFullPayloadUrl(url)
        }))
      },
      details: projectData
    };

    const getThemeDisplay = (id: string) => {
      const map: any = {
        'client_presentation': 'Client Presentation',
        'professional_classic': 'Professional Classic',
        'executive_premium': 'Executive Premium',
        'modern_minimal': 'Modern Minimal'
      };
      return map[id] || id;
    };

    if (reportMode === 'single') {
      finalPayload.report_type = singleReportConfig.type;
      finalPayload.template = singleReportConfig.template;
      finalPayload.theme = singleReportConfig.theme;
      finalPayload.show_footer = singleReportConfig.showFooter;
      finalPayload.preview_format = 'a4';
    } else {
      finalPayload.report_types = reportTypes;
      finalPayload.theme = getThemeDisplay(branding.theme || 'client_presentation');
    }

    generateAdvancedReport(finalPayload);
  }, [clearGenerateReportState, reportTypesOrder, selectedReports, selected2DLayouts, EstimatedData, projectId || 0, userId || 0, userOverridesMapping, reportMode, companyDetails, clientDetails, branding, projectData, generateAdvancedReport, singleReportConfig]);

  const handleFetchPreview = useCallback(async () => {
    const estimateId = EstimatedData?.estimate_id;
    if (!estimateId || isPreviewLoading || !open) return;
    setIsPreviewLoading(true);

    const payload: any = {
      estimate_id: estimateId,
      theme: reportMode === 'single' ? singleReportConfig.theme : (branding.theme || "client_presentation"),
      language: branding.language || "English",
      details: projectData, // Use the same project data structure as generation
      preview_format: previewMode
    };

    const getThemeDisplay = (id: string) => {
      const map: any = {
        'client_presentation': 'Client Presentation',
        'professional_classic': 'Professional Classic',
        'executive_premium': 'Executive Premium',
        'modern_minimal': 'Modern Minimal'
      };
      return map[id] || id;
    };

    if (reportMode === 'single') {
      payload.report_type = singleReportConfig.type;
      payload.template = singleReportConfig.template;
      payload.theme = singleReportConfig.theme;
      payload.accent_color = singleReportConfig.accentColor;
      payload.table_style = singleReportConfig.tableStyle;
      payload.show_header = singleReportConfig.showHeader;
      payload.show_footer = singleReportConfig.showFooter;
    } else {
      payload.report_types = reportTypesOrder.filter(t => selectedReports[t]);
      payload.theme = getThemeDisplay(branding.theme || 'client_presentation');
      payload.branding = branding;
    }

    try {
      const response = await costEstimationService.getReportPreviewService({
        userId: Number(currentUser?.userId || 0),
        reportConfig: payload
      });
      if (response && response.html) {
        setPreviewHtml(response.html);
      } else if (typeof response === 'string' && response.trim().startsWith('<')) {
        setPreviewHtml(response);
      } else {
        console.warn("Report preview response missing valid HTML content", response);
      }
    } catch (error) {
      console.error("Preview endpoint error:", error);
    } finally {
      setIsPreviewLoading(false);
    }

  }, [
    EstimatedData, branding, reportMode, singleReportConfig,
    projectData, previewMode,
    companyDetails, currentUser, open
  ]);

  const handleDownloadPdf = useCallback(async () => {
    const directLink = (generatedReportData as GenerateReportResponse)?.link;
    const report = (generatedReportData as GenerateReportResponse)?.report || (generatedReportData as GenerateReportResponse)?.data?.report;

    if (!report && !directLink) {
      showNotification("Report file not found. Please regenerate.", 'error');
      return;
    }
    setIsDownloadingPdf(true);
    const blobBaseUrl = import.meta.env.VITE_COST_ESTIMATION_BLOB_CONTAINER_URL || "";
    let downloadUrl = directLink || report?.url || "";

    if (blobBaseUrl && (report?.blob_path || typeof generatedReportData === 'string') && !directLink) {
      const baseUrl = blobBaseUrl.endsWith('/') ? blobBaseUrl : `${blobBaseUrl}/`;
      const blobPath = report?.blob_path || (generatedReportData as string);
      const path = blobPath.startsWith('/') ? blobPath.substring(1) : blobPath;
      downloadUrl = `${baseUrl}${path}`;
    }

    const sasToken = import.meta.env.VITE_BLOB_KEY;
    if (sasToken && !downloadUrl.includes('sig=')) {
      const separator = downloadUrl.includes('?') ? '&' : '?';
      downloadUrl = `${downloadUrl}${separator}${sasToken}`;
    }

    try {
      const response = await fetch(downloadUrl);
      if (!response.ok) throw new Error("Failed to fetch file");
      const blob = await response.blob();

      const projectName = (plannerProject as any)?.projectName || (plannerProject as any)?.name || "Project";
      const sanitizedProjectName = projectName.replace(/[^a-zA-Z0-9]/g, '_');

      // Detect file type from URL
      const isPpt = downloadUrl.toLowerCase().includes('.ppt');
      const extension = isPpt ? 'pptx' : 'pdf';
      const mimeType = isPpt ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : 'application/pdf';

      const fileName = `${sanitizedProjectName}_Professional_Construction_Estimate.${extension}`;
      const file = new File([blob], fileName, { type: mimeType, lastModified: Date.now() });
      const url = window.URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      link.parentNode?.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.warn("Direct download failed, falling back to window.open", error);
      window.open(downloadUrl, '_blank');
    } finally {
      setIsDownloadingPdf(false);
    }
  }, [generatedReportData, showNotification, plannerProject]);

  const handleShare = useCallback(() => {
    if (!generateReportSuccess || !generatedReportData) {
      showNotification("Please generate the report first to share.", 'warning');
      return;
    }
    setIsSharing(true);
    setShareModalOpen(true);
    try {
      const report = (generatedReportData as GenerateReportResponse)?.report || (generatedReportData as GenerateReportResponse)?.data?.report;
      if (report) {
        const blobBaseUrl = import.meta.env.VITE_COST_ESTIMATION_BLOB_CONTAINER_URL || "";
        let downloadUrl = report.url || "";
        if (blobBaseUrl && report.blob_path) {
          const baseUrl = blobBaseUrl.endsWith('/') ? blobBaseUrl : `${blobBaseUrl}/`;
          const path = report.blob_path.startsWith('/') ? report.blob_path.substring(1) : report.blob_path;
          downloadUrl = `${baseUrl}${path}`;
        }
        const sasToken = import.meta.env.VITE_BLOB_KEY;
        if (sasToken) {
          const separator = downloadUrl.includes('?') ? '&' : '?';
          downloadUrl = `${downloadUrl}${separator}${sasToken}`;
        }
        const publicViewerUrl = `${window.location.origin}/shared-report?url=${encodeURIComponent(downloadUrl)}`;
        setShareUrl(publicViewerUrl);
      }
    } catch (error) {
      console.error("Error generating share link", error);
      showNotification("Error generating share link", 'error');
    } finally {
      setIsSharing(false);
    }
  }, [generateReportSuccess, generatedReportData, showNotification]);

  const handleSaveTextOverride = useCallback((pageId: string, selector: string, data: any, applyToAll: boolean) => {
    setUserOverridesMapping(prev => {
      const next = { ...prev };
      const currentModeMapping = { ...next[reportMode] };

      if (applyToAll) {
        // Apply to a special/global key or every section in current mode
        if (reportMode === 'single') {
          // In single report, global might just mean same for this report type
          const sectionKey = singleReportConfig.type;
          if (!currentModeMapping[sectionKey]) currentModeMapping[sectionKey] = {};
          currentModeMapping[sectionKey][selector] = { ...data };
        } else {
          // Full report - apply to all types in the order
          reportTypesOrder.forEach(tId => {
            if (!currentModeMapping[tId]) currentModeMapping[tId] = {};
            currentModeMapping[tId][selector] = { ...data };
          });
        }
      } else {
        // Targeted override
        const sectionKey = reportMode === 'single' ? singleReportConfig.type : (pageId || 'global');
        if (!currentModeMapping[sectionKey]) currentModeMapping[sectionKey] = {};
        currentModeMapping[sectionKey][selector] = { ...data };
      }

      next[reportMode] = currentModeMapping;
      return next;
    });
  }, [reportMode, singleReportConfig.type, reportTypesOrder]);



  const checkReportStatus = async (jobId: string) => {
    try {
      generateAdvancedReport({
        userId: Number(currentUser?.userId || 0),
        job_id: jobId
      });
    } catch (error) {
      console.error("Polling error:", error);
    }
  };

  /**
   * handleImageUrlInput: Fetches a remote URL, converts to a file, 
   * and uploads to Azure storage to ensure it's "saved" and accessible for PDF generation.
   */
  const handleImageUrlInput = useCallback(async (url: string, type: 'cover' | 'background' | 'plan' | 'render') => {
    if (!url || typeof url !== 'string' || !url.trim().startsWith('http')) return;

    setIsPreviewLoading(true);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch image from URL");
      const blob = await response.blob();
      const file = new File([blob], `external_${type}_${Date.now()}.png`, { type: blob.type || 'image/png' });

      const uploadedUrl = await costEstimationService.uploadImageToBlob(file);

      if (type === 'cover') setBranding((prev: any) => ({ ...prev, coverImage: uploadedUrl }));
      else if (type === 'background') setBranding((prev: any) => ({ ...prev, backgroundImage: uploadedUrl }));
      else if (type === 'plan') setBranding((prev: any) => ({ ...prev, planUrl: uploadedUrl }));
      else if (type === 'render') setBranding((prev: any) => ({ ...prev, renderUrl: uploadedUrl }));

      showNotification(`${capitalize(type)} image URL processed!`, 'success');
    } catch (e) {
      console.error(`Error processing ${type} image URL:`, e);
      showNotification(`Failed to process ${type} image URL`, 'error');
    } finally {
      setIsPreviewLoading(false);
    }
  }, [showNotification]);

  const handleCopyPayload = useCallback(() => {
    const reportTypes = reportTypesOrder.filter(t => selectedReports[t]);
    const payload = {
      estimate_id: EstimatedData?.estimate_id || "EST_UNKNOWN",
      projectId: projectIdForGallery || 0,
      userId: Number(currentUser?.userId || 0),
      user_overrides_mapping: userOverridesMapping[reportMode] || {},
      company_details: companyDetails,
      client_details: clientDetails,
      branding: branding,
      details: projectData,
      report_types: reportMode === 'full' ? reportTypes : undefined,
      report_type: reportMode === 'single' ? singleReportConfig.type : undefined,
      theme: branding.theme
    };

    navigator.clipboard.writeText(JSON.stringify(payload, null, 2)).then(() => {
      showNotification("Payload JSON copied!", 'success');
    });
  }, [reportTypesOrder, selectedReports, EstimatedData, projectIdForGallery, currentUser, userOverridesMapping, reportMode, companyDetails, clientDetails, branding, projectData, singleReportConfig.type, showNotification]);

  // Effects
  // PRIMARY: Detect synchronous completion — API returns report.url directly (no job_id polling needed)
  useEffect(() => {
    if (!generatedReportData) return;

    const directLink = (generatedReportData as GenerateReportResponse)?.link;
    const report = (generatedReportData as GenerateReportResponse)?.report || (generatedReportData as GenerateReportResponse)?.data?.report;
    const status = (generatedReportData as GenerateReportResponse)?.status;

    if (directLink || report?.url || report?.blob_path || status === 'success' || typeof generatedReportData === 'string') {
      // Report is ready! Automate download if this is a fresh generation
      if (reportPollingStatus !== 'completed') {
        setReportPollingStatus('completed');
        if (pollingTimerRef.current) {
          clearInterval(pollingTimerRef.current);
          pollingTimerRef.current = null;
        }

        showNotification("Report Exported!", "success");

        // Auto-trigger the download
        setTimeout(() => {
          handleDownloadPdf();
        }, 500); // slight delay to ensure state settles
      }
    } else if ((generatedReportData as GenerateReportResponse)?.job_id && reportPollingStatus !== 'completed') {
      // Async job — start polling

      setReportPollingStatus('processing');
      if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
      pollingTimerRef.current = setInterval(() => {
        checkReportStatus((generatedReportData as GenerateReportResponse).job_id!);
      }, 30000);
    }
    return () => {
      if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generatedReportData]);

  // Effect to reset "Modified" badges after a successful recalculation
  useEffect(() => {
    if (dynamicCostStart?.cost_result) {
      setModifiedSections(new Set());
      showNotification("Cost estimation recalculated!", "success");
    }
  }, [dynamicCostStart, showNotification]);

  useEffect(() => {
    if (!open && !wasSavedRef.current) clearDynamicCostState();
    if (!open) wasSavedRef.current = false;
  }, [open, clearDynamicCostState]);

  useEffect(() => {
    if (generateReportError) {
      const isQuotaError = generateReportError.toLowerCase().includes('quota') ||
        generateReportError.toLowerCase().includes('limit');
      if (isQuotaError) {
        showNotification("Estimation limit reached for your current plan.", 'warning');
      } else {
        showNotification(generateReportError, 'error');
      }
      setReportPollingStatus('error');
      clearGenerateReportState();
    }
  }, [generateReportError, showNotification, clearGenerateReportState]);


  useEffect(() => {
    if (open && projectIdForGallery) {
      // Gallery/Blueprints fetch - removed legacy dispatch
    }
  }, [open, projectIdForGallery]);

  useEffect(() => {
    if (open && savedReduxEdits) {
      setMaterials(savedReduxEdits.materials || materials);
      setRccMaterials(savedReduxEdits.rccMaterials || rccMaterials);
      setStructureDetails(savedReduxEdits.structureDetails || structureDetails);
      setLabour(savedReduxEdits.labour || labour);
      setFinishes(savedReduxEdits.finishes || finishes);
      setPlumbing(savedReduxEdits.plumbing || plumbing);
      setElectrical(savedReduxEdits.electrical || electrical);
      setSubStructure(savedReduxEdits.subStructure || subStructure);
      setAdditionalCosts(savedReduxEdits.additionalCosts || additionalCosts);
      setPageOverrides(savedReduxEdits.pageOverrides || {});
      setDiscount(savedReduxEdits.discount || { type: 'flat', value: 0 });
      setCustomPerSqft(savedReduxEdits.customPerSqft || null);
      if (savedReduxEdits.branding) setBranding(savedReduxEdits.branding);
      if (savedReduxEdits.companyDetails) setCompanyDetails(savedReduxEdits.companyDetails);
      if (savedReduxEdits.clientDetails) setClientDetails(savedReduxEdits.clientDetails);
      if (savedReduxEdits.userOverridesMapping) setUserOverridesMapping(savedReduxEdits.userOverridesMapping);
      setHasEdited(true);
      if (savedReduxEdits.dynamicCostData) {
        // Redux action fulfilled mock - not needed for Zustand
      }
    }
  }, [open, savedReduxEdits]);

  const returnValue = useMemo(() => ({
    activeTab, setActiveTab, totals, formatCurrency, materials, setMaterials,
    rccMaterials, setRccMaterials, structureDetails, setStructureDetails,
    labour, setLabour, finishes, setFinishes, plumbing, setPlumbing,
    electrical, setElectrical, openings, setOpenings, carpentry, setCarpentry,
    subStructure, setSubStructure, additionalCosts, setAdditionalCosts,
    discount, setDiscount, customPerSqft, setCustomPerSqft, selectedReports,
    setSelectedReports, reportTypesOrder, setReportTypesOrder, pageOverrides,
    setPageOverrides, branding, setBranding, companyDetails, setCompanyDetails,
    clientDetails, setClientDetails, quotationDetails, setQuotationDetails, customNotes, setCustomNotes, milestones,
    setMilestones, onInputChange, handleRecalculate, handleSave, handleFullReset,
    handleTriggerGeneration, handleDownloadPdf, handleShare, hasEdited,
    setHasEdited, modifiedSections, dynamicCostBusinessLoading,
    generateReportLoading, generateReportSuccess, generateReportError,
    generatedReportData, imageBlobs, setImageBlobs, selectedRenders,
    setSelectedRenders, selected2DLayouts, setSelected2DLayouts, layoutTitles,
    setLayoutTitles, layoutAlignments, setLayoutAlignments, renderAlignments,
    setReportPollingStatus, reportPollingStatus,
    setRenderAlignments, renderTitles, setRenderTitles, reportSettingsOpen,
    setReportSettingsOpen, settingsDialogMode, setSettingsDialogMode,
    activeSettingsTab, setActiveSettingsTab, activeSlide, setActiveSlide,
    shareModalOpen, setShareModalOpen, isSharing, setIsSharing, shareUrl,
    setShareUrl, previewImage, setPreviewImage, isDownloadingPdf,
    setIsDownloadingPdf, EstimatedData, validEstimatedData, location,
    totalAreaSqft, projectIdForGallery, currentUser, previewMode,
    isPollingRef, isUserInitiatedRef, savedReduxEdits,
    handleResetSection, projectType, previewHtml, setPreviewHtml,
    isPreviewLoading, setIsPreviewLoading, handleFetchPreview, handleSaveTextOverride,
    reportMode, setReportMode,
    singleReportConfig, setSingleReportConfig, floorPlanBluePrints: emptyArray, displayImages: emptyArray,
    userOverridesMapping, setUserOverridesMapping, handleImageUrlInput, handleCopyPayload
  }), [
    activeTab, totals, materials, rccMaterials, structureDetails,
    labour, finishes, plumbing, electrical, openings, carpentry,
    subStructure, additionalCosts, discount, customPerSqft, selectedReports,
    reportTypesOrder, pageOverrides, branding, companyDetails,
    clientDetails, quotationDetails, customNotes, milestones, hasEdited,
    modifiedSections, dynamicCostBusinessLoading, generateReportLoading,
    generateReportSuccess, generateReportError, generatedReportData,
    imageBlobs, selectedRenders, selected2DLayouts, layoutTitles,
    layoutAlignments, renderAlignments, reportPollingStatus, renderTitles,
    reportSettingsOpen, settingsDialogMode, activeSettingsTab, activeSlide,
    shareModalOpen, isSharing, shareUrl, previewImage, isDownloadingPdf,
    EstimatedData, validEstimatedData, location, totalAreaSqft,
    projectIdForGallery, currentUser, previewMode, savedReduxEdits,
    projectType, previewHtml, isPreviewLoading, reportMode,
    singleReportConfig, userOverridesMapping, onInputChange, handleRecalculate,
    handleSave, handleFullReset, handleTriggerGeneration, handleDownloadPdf,
    handleShare, handleResetSection, handleFetchPreview, handleSaveTextOverride,
    handleImageUrlInput, handleCopyPayload
  ]);

  return returnValue;
};

export const formatCurrency = (amount: number): string => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
export const formatINR = formatCurrency;
export function formatToTwoDecimalswithcomma(value: number | string): string {
  const numValue = typeof value === "string" ? parseFloat(value) : value;
  if (isNaN(numValue)) return "0";
  return numValue.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

export function formatToTwoDecimals(value: number | string, decimals: number = 0): string {
  const num = typeof value === "string" ? parseFloat(value) : value;
  if (isNaN(num)) return "0";
  return num.toFixed(decimals);
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const getQualityLabel = (quality: string) => {
  const labels: Record<string, string> = { budget: "Economical", normal: "Premium", premium: "Luxury" };
  return labels[quality] || quality;
};

export const parseDetailedFloorPlan = (EstimatedData: any) => {
  let d = EstimatedData?.structural_estimation?.detailed_floor_plan || EstimatedData?.detailed_floor_plan;
  if (typeof d === 'string') {
    try { return JSON.parse(d); } catch { return null; }
  }
  return d;
};

export const calculateAreas = (detailed: any, totalAreaSqft: number) => {
  const floorPlans = detailed?.floor_plans || [];
  const displayBuiltUpArea = (floorPlans.length > 0)
    ? floorPlans.reduce((sum: number, fp: any) => sum + (fp.total_area_sqft || fp.built_up_area_sqft || fp.area_sqft || 0), 0)
    : ((detailed?.built_up_area_sqft && detailed.built_up_area_sqft !== 0) ? detailed.built_up_area_sqft : totalAreaSqft);
  const displayPlotArea = (detailed?.plot_area_sqft && detailed.plot_area_sqft !== 0) ? detailed.plot_area_sqft : (displayBuiltUpArea * 1.4);
  return { floorPlans, displayBuiltUpArea, displayPlotArea };
};

export const getScopeRows = (params: {
  floorCount: number;
  displayBuiltUpArea: number;
  displayPlotArea: number;
  floorPlans: any[];
  propertyDirection: string;
  costPerSqFt?: string | number;
  includePlotArea?: boolean;
}) => {
  const { floorCount, displayBuiltUpArea, displayPlotArea, floorPlans, propertyDirection, costPerSqFt, includePlotArea = true } = params;
  const rows: any[] = [
    { label: 'Number of Floor', value: floorCount },
    { label: 'Built-up Area in Sqft', value: Math.round(displayBuiltUpArea).toLocaleString() },
  ];
  if (includePlotArea) rows.push({ label: 'Plot Area in Sqft', value: Math.round(displayPlotArea).toLocaleString() });
  if (floorPlans.length > 0) {
    floorPlans.forEach((fp: any, idx: number) => {
      rows.push({
        label: `${fp.floor_number === 1 ? 'First' : fp.floor_number === 2 ? 'Second' : fp.floor_number || (idx + 1)} Floor Area Sqft`,
        value: `${Math.round(fp.total_area_sqft || fp.built_up_area_sqft || fp.area_sqft || 0).toLocaleString()}`,
      });
    });
  } else {
    rows.push({ label: 'Ground Floor Area Sqft', value: `${Math.round(displayBuiltUpArea).toLocaleString()}` });
  }
  rows.push({ label: 'Property Direction', value: propertyDirection, dividerBefore: true });
  if (costPerSqFt !== undefined) {
    const formattedCost = typeof costPerSqFt === 'number'
      ? `\u20B9${costPerSqFt.toLocaleString('en-IN')}`
      : costPerSqFt.startsWith('\u20B9') ? costPerSqFt : `\u20B9${costPerSqFt}`;
    rows.push({ label: 'Cost per Sq. Ft', value: formattedCost, highlightValue: true, boldLabel: true, dividerBefore: true });
  }
  return rows;
};

const extractSiteDirection = (buildingLayoutJson: string): string => {
  try {
    const layoutData = JSON.parse(buildingLayoutJson);
    const map: Record<string, string> = { n: 'North', e: 'East', w: 'West', s: 'South', N: 'North', E: 'East', W: 'West', S: 'South', North: 'North', East: 'East', West: 'West', South: 'South' };
    return map[layoutData?.direction] || 'North';
  } catch { return 'North'; }
};

export const dispatchCostEstimation = async (buildingLayout: any, latitude: number = 22.5726, longitude: number = 88.3639): Promise<any> => {
  const storeProject = useAuthStore.getState().projectBasicDetails;
  const currentUser = useAuthStore.getState().user;

  if (!storeProject) throw new Error('No project metadata found in store');
  if (!currentUser) throw new Error('No authenticated user found');

  const buildingLayoutJson = typeof buildingLayout === 'string' ? buildingLayout : JSON.stringify(buildingLayout);
  const siteDirection = extractSiteDirection(buildingLayoutJson);

  const projectBasicDetails: any = {
    ...storeProject,
    buildingLayoutJson: buildingLayoutJson,
    siteDirection: siteDirection,
  };

  const payload: any = {
    Latitude: latitude,
    Longitude: longitude,
    UserId: currentUser.userId,
    projectBasicDetails: projectBasicDetails
  };

  try {

    return await costEstimationService.getCostEstimationService(payload);
  } catch (error: any) {
    console.error('Cost estimation API call failed:', error);
    throw error;
  }
};



/**
 * ── BUSINESS LOGIC HOOK ──
 */




export const useCostValues = () => {
  // Zustand Handles
  const currentUser = useAuthStore((s: any) => s.user);
  const plannerProject = useSceneStore((s: any) => s.project);

  const EstimatedData = useCostEstimationStore((s: any) => s.data);
  const dynamicEstimatedData = useCostEstimationStore((s: any) => s.dynamicData);
  const isDynamicLoading = useCostEstimationStore((s: any) => s.dynamicLoading);
  const clearDynamicCostState = useCostEstimationStore((s: any) => s.clearDynamicCostState);
  const getDynamicTier = useCostEstimationStore((s: any) => s.getDynamicTier);



  const [selectedBrickType, setSelectedBrickType] = useState<"red_bricks" | "aac_blocks" | "flyash_bricks">("red_bricks");
  const [selectedRccGrade, setSelectedRccGrade] = useState<"m20" | "m25" | "m30">("m20");
  const [selectedTileQuality, setSelectedTileQuality] = useState<"budget" | "normal" | "premium">("normal");
  const [selectedPaintingQuality, setSelectedPaintingQuality] = useState<"budget" | "normal" | "premium">("normal");
  const [selectedSubStructureQuality, setSelectedSubStructureQuality] = useState<"budget" | "normal" | "premium">("normal");
  const [selectedExternalWorksQuality, setSelectedExternalWorksQuality] = useState<"budget" | "normal" | "premium">("normal");
  const [selectedMEPQuality, setSelectedMEPQuality] = useState<"budget" | "normal" | "premium">("normal");

  const getQualityMultiplier = (q: string) => {
    if (q === 'budget') return 0.85;
    if (q === 'premium') return 1.15;
    return 1.0; // normal / premium label
  };

  // Requirement #1 & #2: Header Controls
  const [selectedQuality, setSelectedQuality] = useState<"budget" | "normal" | "premium" | "luxury">("normal");
  const [showChanges, setShowChanges] = useState<boolean>(false);
  const [costPerSqFt, setCostPerSqFt] = useState<string>("");

  // Requirement #6: Source Switching Logic
  const isDynamicDataActive = useMemo(() => showChanges && !!dynamicEstimatedData, [showChanges, dynamicEstimatedData]);

  const detailedFloorPlan = useMemo(() => parseDetailedFloorPlan(isDynamicDataActive ? dynamicEstimatedData : EstimatedData), [EstimatedData, dynamicEstimatedData, isDynamicDataActive]);
  const { floorPlans, displayBuiltUpArea } = useMemo(() => calculateAreas(detailedFloorPlan, 0), [detailedFloorPlan]);

  const totalAreaSqft = useMemo(() => {
    const ed = EstimatedData as any;
    if (displayBuiltUpArea > 0) return displayBuiltUpArea;
    return ed?.input_summary?.total_area_sqft || (ed?.input_analysis?.processed_total_area_m2 ? Math.round(ed.input_analysis.processed_total_area_m2 * 10.7639) : 0) || 0;
  }, [EstimatedData, displayBuiltUpArea]);

  const staticTotalAreaSqft = useMemo(() => {
    const ed = EstimatedData as any;
    const staticFloorPlan = parseDetailedFloorPlan(ed);
    const { displayBuiltUpArea: sArea } = calculateAreas(staticFloorPlan, 0);
    if (sArea > 0) return sArea;
    return ed?.input_summary?.total_area_sqft || (ed?.input_analysis?.processed_total_area_m2 ? Math.round(ed.input_analysis.processed_total_area_m2 * 10.7639) : 0) || 0;
  }, [EstimatedData]);

  const projectLocation = useMemo(() => {
    const ed = EstimatedData as any;
    return (plannerProject as any)?.projectLocation ||
      (plannerProject as any)?.location ||
      ed?.structural_estimation?.location_analysis?.detected_location ||
      ed?.structural_estimation?.detailed_floor_plan?.projectLocation ||
      ed?.input_summary?.location ||
      ed?.project_details?.location ||
      ed?.location ||
      "General India";
  }, [EstimatedData, plannerProject]);

  const floorCount = useMemo(() => {
    const ed = EstimatedData as any;
    if (floorPlans?.length > 0) return floorPlans.length;
    return (detailedFloorPlan?.floors || ed?.input_summary?.total_floors || (ed?.floor_plans && ed.floor_plans.length) || ed?.input_analysis?.floors_count || (plannerProject as any)?.noOfFloor || 1);
  }, [floorPlans, detailedFloorPlan, EstimatedData, plannerProject]);

  const propertyDirection = useMemo(() => {
    const rawDir = (plannerProject as any)?.direction || (EstimatedData as any)?.direction || "N";
    const map: Record<string, string> = {
      'N': 'North', 'S': 'South', 'E': 'East', 'W': 'West',
      'NE': 'North East', 'NW': 'North West', 'SE': 'South East', 'SW': 'South West'
    };
    return map[rawDir.toUpperCase()] || rawDir;
  }, [plannerProject, EstimatedData]);

  // Requirement #7: Dynamic Response Mapping Rules
  const getSubcategoryCost = useCallback((dynamicPath: string, staticPath: any, quality?: string) => {
    // If dynamic active, use 'dynamic_total' for overrides
    if (isDynamicDataActive && dynamicEstimatedData?.cost_breakdown?.[dynamicPath]) {
      return dynamicEstimatedData.cost_breakdown[dynamicPath].dynamic_total || 0;
    }

    if (quality) {
      const qd = staticPath?.quality_options?.[quality];
      if (!qd?.costs) return 0;
      return (qd.costs.material_cost || 0) + (EstimatedData?.total_cost_values?.[`${dynamicPath}_cost`]?.labour_cost || qd.costs.labour_cost || 0);
    }
    const pc = staticPath || {};
    return (pc.material_cost || 0) + (pc.labour_cost || 0) || pc.amount || pc.total_cost || parseFloat(pc.total_inr || "0");
  }, [isDynamicDataActive, dynamicEstimatedData, EstimatedData]);

  const getPlumbingTotalCost = useCallback(() => {
    // Priority 1: Dynamic response cost_breakdown.plumbing.dynamic_total (includes material + labour)
    if (isDynamicDataActive && val(dynamicEstimatedData?.cost_breakdown?.plumbing?.dynamic_total) > 0) {
      return val(dynamicEstimatedData.cost_breakdown.plumbing.dynamic_total);
    }
    if (isDynamicDataActive && val(dynamicEstimatedData?.updated_section_totals?.plumbing) > 0) {
      return val(dynamicEstimatedData.updated_section_totals.plumbing);
    }
    const base = getSubcategoryCost('plumbing', EstimatedData?.total_cost_values?.plumbing_cost || EstimatedData?.cost_breakdown?.plumbing_cost);
    return base * getQualityMultiplier(selectedMEPQuality);
  }, [getSubcategoryCost, EstimatedData, isDynamicDataActive, dynamicEstimatedData, selectedMEPQuality]);

  const getCarpentryTotalCost = useCallback(() => {
    // ⚠️ Doors & Windows always use STATIC values (not dynamic - these are fixed infrastructure costs)
    const assetRes = EstimatedData?.structural_estimation?.detailed_floor_plan?.asset_results || EstimatedData?.structural_estimation?.asset_results || EstimatedData?.asset_results || {};
    const brTotal = assetRes?.carpentry_cost?.cost_breakdown?.total_carpentry_cost;
    if (brTotal !== undefined) return brTotal;
    return getSubcategoryCost('carpentry', EstimatedData?.total_cost_values?.carpentry_cost || assetRes.carpentry_cost);
  }, [isDynamicDataActive, dynamicEstimatedData, getSubcategoryCost, EstimatedData]);

  const getElectricalTotalCost = useCallback(() => {
    // Priority 1: Dynamic response cost_breakdown.electrical.dynamic_total (includes material + labour)
    if (isDynamicDataActive && val(dynamicEstimatedData?.cost_breakdown?.electrical?.dynamic_total) > 0) {
      return val(dynamicEstimatedData.cost_breakdown.electrical.dynamic_total);
    }
    if (isDynamicDataActive && val(dynamicEstimatedData?.updated_section_totals?.electrical) > 0) {
      return val(dynamicEstimatedData.updated_section_totals.electrical);
    }
    const base = getSubcategoryCost('electrical', EstimatedData?.total_cost_values?.electrical_cost || EstimatedData?.cost_breakdown?.electrical_cost);
    return base * getQualityMultiplier(selectedMEPQuality);
  }, [getSubcategoryCost, EstimatedData, isDynamicDataActive, dynamicEstimatedData, selectedMEPQuality]);

  const getTilesTotalCost = useCallback((_q: string) => {
    // Priority 1: Dynamic response cost_breakdown.tiles.dynamic_total (includes material + labour)
    if (isDynamicDataActive && val(dynamicEstimatedData?.cost_breakdown?.tiles?.dynamic_total) > 0) {
      return val(dynamicEstimatedData.cost_breakdown.tiles.dynamic_total);
    }
    if (isDynamicDataActive && val(dynamicEstimatedData?.updated_section_totals?.tiles) > 0) {
      return val(dynamicEstimatedData.updated_section_totals.tiles);
    }
    return getSubcategoryCost('tiles', EstimatedData?.tiles_estimation?.tiles_estimation || EstimatedData?.tiles_estimation, _q);
  }, [getSubcategoryCost, EstimatedData, isDynamicDataActive, dynamicEstimatedData]);

  const getPaintingTotalCost = useCallback((_q: string) => {
    // Priority 1: Dynamic response cost_breakdown.painting.dynamic_total (includes material + labour)
    if (isDynamicDataActive && val(dynamicEstimatedData?.cost_breakdown?.painting?.dynamic_total) > 0) {
      return val(dynamicEstimatedData.cost_breakdown.painting.dynamic_total);
    }
    if (isDynamicDataActive && val(dynamicEstimatedData?.updated_section_totals?.painting) > 0) {
      return val(dynamicEstimatedData.updated_section_totals.painting);
    }

    const qd = EstimatedData?.cost_breakdown?.painting_cost?.quality_options?.[_q] ||
      EstimatedData?.painting_estimation?.painting_estimation?.quality_options?.[_q] ||
      EstimatedData?.painting_estimation?.quality_options?.[_q];

    if (!qd) return 0;
    const ct = qd.costs || {};
    const matCost = ct.material_cost || (ct.putty_cost || 0) + (ct.primer_cost || 0) + (ct.interior_paint_cost || 0) + (ct.exterior_paint_cost || 0);
    const labCost = EstimatedData?.total_cost_values?.painting_cost?.labour_cost || ct.labour_cost || 0;
    return matCost + labCost;
  }, [isDynamicDataActive, dynamicEstimatedData, EstimatedData]);

  const assetMetrics = useMemo(() => {
    // ⚠️ Doors & Windows always use STATIC EstimatedData (fixed infrastructure cost)
    const assetRes = EstimatedData?.structural_estimation?.detailed_floor_plan?.asset_results ||
      EstimatedData?.structural_estimation?.asset_results ||
      EstimatedData?.asset_results || {};
    const assets = assetRes?.assets || detailedFloorPlan?.asset_results?.assets || detailedFloorPlan?.assets || [];
    return processAssets(assets, assetRes);
  }, [EstimatedData, detailedFloorPlan]);

  const doorsAndWindows = assetMetrics;
  const furnitureTotal = assetMetrics.furnitureTotal;

  // 🛠️ NEW: Centralized Grand Totals for Absolute Sync
  const brickData = useMemo(() => {
    const data = isDynamicDataActive ? dynamicEstimatedData : EstimatedData;
    // Dynamic: cost_breakdown.structural.bricks_mortar (has total_cost, material_cost, labour_cost)
    if (isDynamicDataActive) {
      const dynStructural = data?.cost_breakdown?.structural || data?.structural_estimation || {};
      return dynStructural?.bricks_mortar || null;
    }
    const se = data?.structural_estimation || {};
    const sl = se.material_based_totals?.[selectedRccGrade]?.[selectedBrickType];
    return sl?.bricks_details || se.bricks_mortar || sl?.cost_breakdown?.bricks_mortar || (data as any)?.bricks_mortar;
  }, [isDynamicDataActive, dynamicEstimatedData, EstimatedData, selectedRccGrade, selectedBrickType]);

  const rccData = useMemo(() => {
    const data = isDynamicDataActive ? dynamicEstimatedData : EstimatedData;
    // Dynamic: cost_breakdown.structural.rcc (has total_cost, material_cost, labour_cost)
    if (isDynamicDataActive) {
      const dynStructural = data?.cost_breakdown?.structural || data?.structural_estimation || {};
      return dynStructural?.rcc || null;
    }
    const se = data?.structural_estimation || {};
    const sl = se.material_based_totals?.[selectedRccGrade]?.[selectedBrickType];
    return sl?.rcc_details || sl?.cost_breakdown?.rcc || se.rcc_details || se.rcc || (data as any)?.rcc;
  }, [isDynamicDataActive, dynamicEstimatedData, EstimatedData, selectedRccGrade, selectedBrickType]);

  const bricksTotal = useMemo(() => {
    // Priority 1: updated_section_totals
    const ust = isDynamicDataActive ? dynamicEstimatedData?.updated_section_totals : (EstimatedData as any)?.updated_section_totals;
    if (ust && val(ust.materials) > 0) {
      return val(ust.materials);
    }

    if (!brickData) return 0;

    // Priority 2: Generic total fields at the root of brickData
    const rootTotal = val(brickData.total_masonry_cost || brickData.total_cost || brickData.amount || brickData.dynamic_total);
    if (rootTotal > 0 && isDynamicDataActive) return rootTotal;

    const mb = brickData.material_breakdown || {};

    let b_cost = 0;
    let s_cost = 0;
    let c_cost = 0;

    if (selectedBrickType === 'red_bricks') {
      b_cost = val(brickData.bricks_cost || brickData.red_bricks_total_cost || mb.bricks?.value || mb.bricks?.cost);
      s_cost = val(brickData.sand_cost || mb.sand?.value || mb.sand?.cost);
      c_cost = val(brickData.mortar_cement_cost || mb.cement?.value || mb.cement?.cost);
    } else if (selectedBrickType === 'aac_blocks') {
      b_cost = val(brickData.aac_blocks_cost || brickData.aac_total_cost || mb.aac_blocks?.value || mb.aac_blocks?.cost);
      s_cost = val(brickData.aac_sand_cost || mb.sand?.value || mb.sand?.cost);
      c_cost = val(brickData.aac_mortar_cement_cost || mb.cement?.value || mb.cement?.cost);
    } else if (selectedBrickType === 'flyash_bricks') {
      b_cost = val(brickData.flyash_bricks_cost || brickData.flyash_total_cost || mb.flyash_bricks?.value || mb.flyash_bricks?.cost);
      s_cost = val(brickData.flyash_sand_cost || mb.sand?.value || mb.sand?.cost);
      c_cost = val(brickData.flyash_mortar_cement_cost || mb.cement?.value || mb.cement?.cost);
    }

    const p_cost = val(brickData.plastering_total_cost);
    return b_cost + s_cost + c_cost + p_cost;
  }, [brickData, selectedBrickType, isDynamicDataActive, dynamicEstimatedData, EstimatedData]);

  const rccTotal = useMemo(() => {
    // Priority 1: updated_section_totals
    const ust = isDynamicDataActive ? dynamicEstimatedData?.updated_section_totals : (EstimatedData as any)?.updated_section_totals;
    if (ust && val(ust.rcc) > 0) {
      return val(ust.rcc);
    }

    if (!rccData) return 0;

    // Priority 2: Generic total fields
    const rootTotal = val(rccData.total_rcc_cost || rccData.total_cost || rccData.amount || rccData.dynamic_total);
    if (rootTotal > 0 && isDynamicDataActive) return rootTotal;

    const mb = rccData.material_breakdown || {};
    const steelCost = val(rccData.total_steel_cost || mb.steel?.total_cost || mb.steel?.value);
    const concreteCost = val(rccData.concrete_cost || rccData.total_concrete_cost || (mb.sand?.value || 0) + (mb.aggregate?.value || 0));
    const cementCost = val(rccData.total_cement_cost || mb.cement?.total_cost || mb.cement?.value);
    return steelCost + concreteCost + cementCost;
  }, [rccData, isDynamicDataActive, dynamicEstimatedData, EstimatedData]);

  // Requirement #7: Masonry and RCC Override Source
  const totalsummary_cost_List = useMemo(() => {
    const data = (isDynamicDataActive && dynamicEstimatedData) ? dynamicEstimatedData : EstimatedData;
    const se = data?.structural_estimation || data?.cost_breakdown?.structural || {};
    const sl = isDynamicDataActive ? se : se.material_based_totals?.[selectedRccGrade]?.[selectedBrickType];

    // Static Ground-truth fallback for borewell/labour if missing in dynamic
    const staticSe = EstimatedData?.structural_estimation || EstimatedData?.cost_breakdown?.structural || {};
    const staticSl = staticSe.material_based_totals?.[selectedRccGrade]?.[selectedBrickType];

    // ⚠️ Bore Well always uses STATIC value (fixed infrastructure cost that doesn't change with quality tier)
    const staticSe2 = EstimatedData?.structural_estimation || EstimatedData?.cost_breakdown?.structural || {};
    const staticSl2 = staticSe2.material_based_totals?.[selectedRccGrade]?.[selectedBrickType];
    const borewellCost = val(
      staticSl2?.cost_breakdown?.borewell || staticSl2?.bore_well ||
      staticSe2.borewell?.total_cost || staticSe2.bore_well?.cost ||
      staticSe2.borewell_cost?.total_inr ||
      EstimatedData?.structural_estimation?.borewell?.total_cost
    );

    // Dynamic: structural labour from total_cost_values.structural_labour_cost.amount
    const labourCost = isDynamicDataActive
      ? (val(dynamicEstimatedData?.total_cost_values?.structural_labour_cost?.amount) || val(dynamicEstimatedData?.updated_section_totals?.labour))
      : (val(data?.total_cost_values?.structural_labour_cost?.amount || sl?.cost_breakdown?.labor || se.labor?.labor_cost || data?.labor?.labor_cost) || val(EstimatedData?.total_cost_values?.structural_labour_cost?.amount || staticSl?.cost_breakdown?.labor || staticSe.labor?.labor_cost));

    return [
      { name: 'Bricks & Mortar', cost: bricksTotal },
      { name: 'RCC Material', cost: rccTotal },
      { name: 'Bore Well', cost: borewellCost },
      { name: 'Structural Labour', cost: labourCost },
    ];
  }, [EstimatedData, dynamicEstimatedData, isDynamicDataActive, selectedBrickType, selectedRccGrade, bricksTotal, rccTotal]);

  const otherStructural = useMemo(() => {
    return totalsummary_cost_List
      .filter(it => it.name !== 'Bricks & Mortar' && it.name !== 'RCC Material')
      .reduce((s, i) => s + (i.cost || 0), 0);
  }, [totalsummary_cost_List]);

  const subStructure = useMemo(() => {
    const data = isDynamicDataActive ? dynamicEstimatedData : EstimatedData;
    const raw = data?.structural_estimation?.rcc?.sub_structure ||
      data?.structural_estimation?.sub_structure ||
      data?.sub_structure ||
      data?.cost_breakdown?.sub_structure ||
      data?.total_cost_values?.sub_structure_cost || {};

    const items: any[] = [];
    const details = raw.details || raw;

    const extractSubItems = (source: any) => {
      if (!source || !Array.isArray(source.materials)) return undefined;
      return source.materials.map((m: any) => ({
        name: m.material || m.item || 'Material',
        quantity: m.qty !== undefined ? `${m.qty} ${m.unit || ''}` : undefined,
        cost: m.cost
      }));
    };

    if (details.excavation_cost || details.excavation_details || details.excavation !== undefined) {
      const ex = details.excavation_details || details.excavation_cost?.details || details.excavation_cost || {};
      const qty = ex.volume_m3 || ex.volume || 0;
      items.push({
        name: 'Excavation',
        quantity: qty > 0 ? `${qty} m³` : undefined,
        cost: details.excavation ?? (details.excavation_cost?.cost || details.excavation_cost?.excavation_cost || details.excavation_cost?.total_cost || 0),
        subItems: extractSubItems(ex)
      });
    }
    if (details.pcc_detail || details.pcc !== undefined) {
      const pcc = details.pcc_detail || {};
      const qty = pcc.volume_m3 || pcc.volume || 0;
      items.push({
        name: pcc.item || 'PCC Base',
        quantity: qty > 0 ? `${qty} m³` : undefined,
        cost: details.pcc ?? (details.pcc_detail?.cost || details.pcc_detail?.pcc_cost || 0),
        subItems: extractSubItems(pcc)
      });
    }
    if (details.formwork_detail || details.formwork !== undefined) {
      const fw = details.formwork_detail || {};
      const qty = fw.area_sqm || fw.area || 0;
      items.push({
        name: 'Formwork',
        quantity: qty > 0 ? `${qty} m²` : undefined,
        cost: details.formwork ?? (details.formwork_detail?.cost || details.formwork_detail?.formwork_cost || 0),
        subItems: extractSubItems(fw)
      });
    }
    if (details.soling_detail) {
      const sol = details.soling_detail;
      items.push({
        name: sol.item || 'Soling',
        quantity: sol.volume_m3 ? `${sol.volume_m3} m³` : undefined,
        cost: sol.cost,
        subItems: extractSubItems(sol)
      });
    }
    if (details.plinth_filling_detail) {
      const pf = details.plinth_filling_detail;
      items.push({
        name: pf.item || 'Plinth Filling',
        quantity: pf.volume_m3 ? `${pf.volume_m3} m³` : undefined,
        cost: pf.cost,
        subItems: extractSubItems(pf)
      });
    }

    if (Array.isArray(raw.items)) {
      raw.items.forEach((item: any) => {
        if (!items.find(i => i.name === item.name || i.name === item.item)) {
          items.push({
            name: item.name || item.item,
            quantity: item.quantity || item.qty,
            cost: item.cost || item.amount || 0,
            subItems: extractSubItems(item)
          });
        }
      });
    }

    // Dynamic: use cost_breakdown.sub_structure.dynamic_total as primary source
    const dynSubStructTotal = isDynamicDataActive
      ? (val(dynamicEstimatedData?.cost_breakdown?.sub_structure?.dynamic_total) || val(dynamicEstimatedData?.updated_section_totals?.sub_structure))
      : 0;
    const total = dynSubStructTotal > 0 ? dynSubStructTotal : val((raw as any)?.dynamic_total || raw.total || raw.total_sub_structure_cost || raw.amount || items.reduce((s, i) => s + (i.cost || 0), 0));
    const finalTotal = total * getQualityMultiplier(selectedSubStructureQuality);
    return { items, total: finalTotal };
  }, [EstimatedData, dynamicEstimatedData, isDynamicDataActive, selectedSubStructureQuality]);

  const additionalCosts = useMemo(() => {
    const data = (isDynamicDataActive && dynamicEstimatedData) ? dynamicEstimatedData : EstimatedData;

    const raw = data?.total_cost_values?.additional_construction_cost ||
      data?.additional_construction_details ||
      data?.cost_breakdown?.additional ||
      data?.structural_estimation?.additional_construction_cost ||
      data?.structural_estimation?.rcc?.additional_construction_cost || {};

    const extractSubItems = (source: any) => {
      if (!source) return undefined;
      const sub: any[] = [];
      if (Array.isArray(source.materials)) {
        source.materials.forEach((m: any) => sub.push({
          name: m.material || m.item || 'Material',
          quantity: m.qty !== undefined ? `${m.qty} ${m.unit || ''}` : undefined,
          cost: m.cost
        }));
      }
      // Specific logic for Overhead Tank if materials not present
      if (source.item?.includes('Overhead Tank') || source.tank_only) {
        if (source.tank_only) sub.push({ name: 'Tank Only', cost: source.tank_only });
        if (source.pump_plus_fitting) sub.push({ name: 'Pump & Fittings', cost: source.pump_plus_fitting });
        if (source.capacity_liters) sub.push({ name: 'Capacity', quantity: `${source.capacity_liters} L` });
      }
      // Specific logic for Septic Tank if materials not present
      if (source.item?.includes('Septic') || source.septic_tank) {
        if (source.septic_tank) sub.push({ name: 'Septic Tank', cost: source.septic_tank });
        if (source.drainage_lines) sub.push({ name: 'Drainage Lines', cost: source.drainage_lines });
      }
      return sub.length > 0 ? sub : undefined;
    };

    const staircase = raw.staircase || raw.details?.staircase || {};
    const staircaseCost = val(raw.staircase_cost || staircase.cost || raw.details?.staircase_cost);

    const tank = raw.overhead_tank_pump || raw.details?.overhead_tank_pump || {};
    const tankCost = val(raw.overhead_tank_and_pump_cost || raw.overhead_tank_pump_cost || tank.cost || raw.details?.overhead_tank_and_pump_cost);

    const septic = raw.septic_tank_drainage || raw.details?.septic_tank_drainage || {};
    const septicCost = val(raw.septic_tank_and_drainage_cost || raw.septic_tank_and_drainage?.cost || raw.septic_tank_drainage_cost || septic.cost || raw.details?.septic_tank_and_drainage_cost);

    const items = [
      ...(tankCost > 0 ? [{
        name: tank.item || 'Overhead Tank & Pump',
        cost: tankCost,
        subItems: extractSubItems(tank)
      }] : []),
      ...(septicCost > 0 ? [{
        name: septic.item || 'Septic Tank & Drainage',
        cost: septicCost,
        subItems: extractSubItems(septic)
      }] : []),
      ...(staircaseCost > 0 ? [{
        name: staircase.item || 'Staircase Work',
        cost: staircaseCost,
        subItems: extractSubItems(staircase)
      }] : []),
      ...(val(raw.compound_wall_cost) > 0 ? [{ name: 'Compound Wall', cost: val(raw.compound_wall_cost) }] : []),
    ];

    // Dynamic: use cost_breakdown.additional.dynamic_total as primary source
    const dynAdditionalTotal = isDynamicDataActive
      ? (val(dynamicEstimatedData?.cost_breakdown?.additional?.dynamic_total) || val(dynamicEstimatedData?.updated_section_totals?.additional))
      : 0;
    const total = dynAdditionalTotal > 0 ? dynAdditionalTotal : val((raw as any).dynamic_total || (raw as any).total_additional_cost || raw.total || raw.amount || items.reduce((s, i) => s + (i.cost || 0), 0));
    const finalTotal = total * getQualityMultiplier(selectedExternalWorksQuality);

    return { total: finalTotal, items };
  }, [EstimatedData, dynamicEstimatedData, isDynamicDataActive, selectedExternalWorksQuality]);

  // const totalEstimate = useMemo(() => {
  //   // 🛠️ Requirement: Header must match Layout Grand Total from Detailed Pricing + Furniture
  //   // Calculate Layout Grand Total (mirroring LayoutPriceTab logic)
  //   const bricksCost = totalsummary_cost_List.find(i => i.name === 'Bricks & Mortar')?.cost || 0;
  //   const rccCost = totalsummary_cost_List.find(i => i.name === 'RCC Material')?.cost || 0;
  //   const layoutGrandTotal = 
  //     bricksCost + 
  //     rccCost + 
  //     getPaintingTotalCost(selectedPaintingQuality) +
  //     getTilesTotalCost(selectedTileQuality) +
  //     getPlumbingTotalCost() +
  //     getElectricalTotalCost() +
  //     getCarpentryTotalCost() +
  //     assetMetrics.totalCost +
  //     (subStructure?.total || 0) +
  //     (additionalCosts?.total || 0);

  //   // Final Header Total = Layout Tab's Grand Total + Furniture
  //   return layoutGrandTotal + (assetMetrics.furnitureTotal || 0);
  // }, [totalsummary_cost_List, selectedPaintingQuality, selectedTileQuality, assetMetrics, getPaintingTotalCost, getTilesTotalCost, getPlumbingTotalCost, getElectricalTotalCost, getCarpentryTotalCost, subStructure, additionalCosts]);
  // 🛠️ FINAL REQUIREMENT: Aggressively Recalculated Grand Total
  // This ensures the header matches the LayoutPriceTab detailed list exactly from the start.
  const totalEstimate = useMemo(() => {
    // 1. Core Structural (Already recalculated bottom-up in bricksTotal/rccTotal)
    // 2. Extra Structural (Borewell, Labour, etc. from the parsed list - using separate memo)

    // 3. Finishing & MEP (Calculated bottom-up via helper functions)
    const finishesTotal = getPaintingTotalCost(selectedPaintingQuality) + getTilesTotalCost(selectedTileQuality);
    const mepTotal = getPlumbingTotalCost() + getElectricalTotalCost();

    // 4. Fittings, Carpentry, Sub-Structure & Site Works
    const fittingsTotal = doorsAndWindows.totalCost + getCarpentryTotalCost();
    const siteWorksTotal = (subStructure?.total || 0) + (additionalCosts?.total || 0);

    // 5. CALCULATE ENGINE TOTAL
    const layoutGrandTotal = (Number(bricksTotal) || 0) + (Number(rccTotal) || 0) + (Number(otherStructural) || 0) + (Number(finishesTotal) || 0) +
      (Number(mepTotal) || 0) + (Number(fittingsTotal) || 0) + (Number(siteWorksTotal) || 0);

    // 6. HEADER TOTAL = Layout + Pure Furniture Asset Total
    return (Number(layoutGrandTotal) || 0) + (Number(furnitureTotal) || 0);

  }, [
    bricksTotal, rccTotal, totalsummary_cost_List,
    selectedPaintingQuality, selectedTileQuality,
    getPlumbingTotalCost, getElectricalTotalCost, getCarpentryTotalCost, getPaintingTotalCost, getTilesTotalCost,
    doorsAndWindows?.totalCost, subStructure?.total, additionalCosts?.total, furnitureTotal
  ]);
  const maxValue = 5000000;
  const defaultCostPerSqFt = useMemo(() => (totalAreaSqft > 0 ? (totalEstimate / totalAreaSqft).toFixed(0) : "0"), [totalAreaSqft, totalEstimate]);

  // ✅ Prevent infinite loop: Only initialize once from baseline
  const isInitializedRef = useRef(false);
  const lastEstimateIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (EstimatedData?.estimate_id !== lastEstimateIdRef.current) {
      isInitializedRef.current = false;
      lastEstimateIdRef.current = EstimatedData?.estimate_id || null;
    }
  }, [EstimatedData?.estimate_id]);

  useEffect(() => {
    if (!isInitializedRef.current && defaultCostPerSqFt !== "0" && !costPerSqFt) {
      setCostPerSqFt(defaultCostPerSqFt);
      isInitializedRef.current = true;
    }
  }, [defaultCostPerSqFt, costPerSqFt]);

  // Requirement #3: Dropdown Trigger Logic (Reset/Preset Squft)
  // ✅ Prevent infinite loop: Only update costPerSqFt when quality or showChanges changes explicitly
  useEffect(() => {
    if (showChanges) {
      let nextBase = "";
      if (selectedQuality === 'budget') nextBase = "1650";
      else if (selectedQuality === 'premium') nextBase = "2450";
      else if (selectedQuality === 'luxury') nextBase = "3050";
      else if (selectedQuality === 'normal' && isInitializedRef.current) {
        nextBase = (staticTotalAreaSqft > 0 ? ((EstimatedData as any)?.grand_total_inr / staticTotalAreaSqft).toFixed(0) : "0");
      }

      if (nextBase && nextBase !== costPerSqFt) {
        setCostPerSqFt(nextBase);
      }
    }
  }, [selectedQuality, showChanges, staticTotalAreaSqft, EstimatedData, costPerSqFt]);

  // ✅ Requirement #4: Prevent duplicate API triggers
  const lastDynamicParamsRef = useRef<string>("");

  // Requirement #3 & #4: API Trigger
  useEffect(() => {
    const timer = setTimeout(() => {
      if (showChanges && typeof getDynamicTier === 'function') {
        if (selectedQuality === 'normal') {
          if (typeof clearDynamicCostState === 'function') clearDynamicCostState();
          lastDynamicParamsRef.current = "";
          return;
        }
        const effectiveUserId = currentUser?.userId || currentUser?.id || currentUser?.user_id || 16631;
        const targetCostNum = Math.round(parseFloat(costPerSqFt || "0"));
        const qualityStr = selectedQuality.charAt(0).toUpperCase() + selectedQuality.slice(1);

        // Construct a unique key for the current request
        const currentEstimateId = EstimatedData?.estimate_id || EstimatedData?.id || (EstimatedData as any)?.EstimateId;
        const currentParamKey = `${effectiveUserId}-${currentEstimateId}-${qualityStr}-${targetCostNum}`;

        if (effectiveUserId && currentEstimateId && targetCostNum > 0 && !isDynamicLoading) {
          if (currentParamKey !== lastDynamicParamsRef.current) {
            lastDynamicParamsRef.current = currentParamKey;
            getDynamicTier({
              UserId: Number(effectiveUserId),
              EstimateId: currentEstimateId,
              QualityTier: qualityStr,
              TargetCostSqft: targetCostNum
            });
          }
        }
      } else if (!showChanges && typeof clearDynamicCostState === 'function') {
        lastDynamicParamsRef.current = "";
        clearDynamicCostState();
      }
    }, 800); // 800ms debounce to prevent rapid fire

    return () => clearTimeout(timer);
  }, [showChanges, EstimatedData?.estimate_id, costPerSqFt, selectedQuality, clearDynamicCostState, currentUser, getDynamicTier]);

  const allLayers = useMemo(() => Object.values(plannerProject?.layers || {}), [plannerProject]);

  const allItems = useMemo(() => {
    const items: any[] = [];
    allLayers.forEach((layer: any) => {
      if (layer.items) {
        Object.entries(layer.items).forEach(([id, it]: [string, any]) => {
          items.push({ ...it, id, layerId: layer.id });
        });
      }
    });
    return items;
  }, [allLayers]);

  const allAreasWithPolygons = useMemo(() => {
    const areas: any[] = [];
    allLayers.forEach((layer: any) => {
      if (layer.areas && layer.vertices) {
        Object.entries(layer.areas).forEach(([id, a]: [string, any]) => {
          const poly = (a.vertices || []).map((vId: string) => layer.vertices?.[vId]).filter((v: any) => v).map((v: any) => ({ x: v.x, y: v.y }));
          if (poly.length >= 3) {
            areas.push({ ...a, id, layerId: layer.id, poly });
          }
        });
      }
    });
    return areas;
  }, [allLayers]);

  const outdoorItems = useMemo(() => {
    return allItems.filter((it: any) => {
      if (it.x === undefined) return false;
      const layerAreas = allAreasWithPolygons.filter(a => a.layerId === it.layerId);
      return !layerAreas.some(area => isPointInPolygon({ x: it.x, y: it.y }, area.poly));
    });
  }, [allItems, allAreasWithPolygons]);

  const hasOutdoorCosts = useMemo(() => {
    const assets = detailedFloorPlan?.asset_results?.assets || [];
    return outdoorItems.some((it: any) => (assets.find((a: any) => a?.asset?.id === it.id)?.asset?.properties?.cost || 0) > 0);
  }, [outdoorItems, detailedFloorPlan]);

  const objectTypes = useMemo(() => {
    const areaList = allAreasWithPolygons.map(a => {
      const formatRoomType = (type: string) => {
        if (!type) return null;
        return type.replace(/([A-Z])/g, ' $1').replace(/^./, (str) => str.toUpperCase());
      };

      const name = a.displayName || a.name || a.properties?.roomName || a.properties?.name || a.properties?.label || formatRoomType(a.type) || `Room ${a.id.substring(0, 4)}`;

      const layer: any = allLayers.find((l: any) => l.id === a.layerId);
      const displayName = (allLayers.length > 1 && layer?.name) ? `${layer.name} - ${name}` : name;

      return { id: a.id, name, displayName, layerId: a.layerId };
    });

    const list = [{ id: "all", name: "All", displayName: "All" }];
    if (hasOutdoorCosts || outdoorItems.length > 0) {
      list.push({ id: "outdoor", name: "Outdoor", displayName: "Outdoor" });
    }
    return [...list, ...areaList];
  }, [allAreasWithPolygons, allLayers, hasOutdoorCosts, outdoorItems]);

  const [selectedObject, setSelectedObject] = useState("all");
  const [selectedMaterial, setSelectedMaterial] = useState<string | null>(null);
  const [thumbnailBlobUrls, setThumbnailBlobUrls] = useState<Record<string, string>>({});
  const itemsInSelectedArea = useMemo(() => {
    if (selectedObject === "all") return allItems;
    if (selectedObject === "outdoor") return outdoorItems;

    const targetArea = allAreasWithPolygons.find(a => a.id === selectedObject);
    if (!targetArea) return [];

    return allItems.filter(it => it.layerId === targetArea.layerId && isPointInPolygon({ x: it.x, y: it.y }, targetArea.poly));
  }, [selectedObject, allItems, outdoorItems, allAreasWithPolygons]);

  const selectedRoomName = useMemo(() => objectTypes.find(o => o.id === selectedObject)?.displayName || "Room", [selectedObject, objectTypes]);
  const assetMap = useMemo(() => new Map<string, any>((detailedFloorPlan?.asset_results?.assets || []).map((a: any) => [String(a?.asset?.id), a?.asset])), [detailedFloorPlan]);
  const assetNameMap = useMemo(() => {
    const map = new Map<string, any>();
    const assetRes = (isDynamicDataActive ? dynamicEstimatedData : EstimatedData)?.structural_estimation?.detailed_floor_plan?.asset_results ||
      (isDynamicDataActive ? dynamicEstimatedData : EstimatedData)?.structural_estimation?.asset_results ||
      EstimatedData?.asset_results || {};

    const normalize = (s: string) => s?.toLowerCase().replace(/[\s_-]/g, '') || "";

    // Primary Source: asset3D_details from asset_count_summary
    const details = assetRes?.asset3D_details || assetRes?.asset_count_summary?.asset3D_details || {};
    Object.entries(details).forEach(([id, data]: [string, any]) => {
      // Map by ID (e.g. "184")
      map.set(String(id), { ...data, id: String(id), cost: data.selling_Price || data.cost });
      // Map by Name (e.g. "Country_bed" -> "countrybed")
      if (data.asset3D_Name) {
        map.set(data.asset3D_Name, { ...data, id: String(id), cost: data.selling_Price || data.cost });
        map.set(normalize(data.asset3D_Name), { ...data, id: String(id), cost: data.selling_Price || data.cost });
      }
    });

    // Secondary Source: carpentry_cost (for doors/windows)
    const carpItems = [
      ...(assetRes?.carpentry_cost?.item_details?.doors || []),
      ...(assetRes?.carpentry_cost?.item_details?.windows || []),
      ...(assetRes?.carpentry_cost?.item_details?.gates || [])
    ];
    carpItems.forEach((it: any) => {
      if (it.type) {
        map.set(it.type, it);
        map.set(normalize(it.type), it);
      }
    });

    return map;
  }, [EstimatedData, dynamicEstimatedData, isDynamicDataActive]);

  useEffect(() => {
    const normalize = (s: string) => s?.toLowerCase().replace(/[\s_-]/g, '') || "";
    itemsInSelectedArea.forEach(async (it: any) => {
      if (thumbnailBlobUrls[it.id]) return;

      const assetId3D = String(it.assetId_3D || it.properties?.assetId_3D || it.properties?.assetId3D || it.properties?.assetId || "");
      const a = assetMap.get(assetId3D);
      const match = assetNameMap.get(assetId3D) || assetNameMap.get(a?.asset3D_Name || it.name) || assetNameMap.get(normalize(a?.asset3D_Name || it.name));

      const url = a?.thumbnail_url || a?.thumbnail_Url || a?.blob_url || it.properties?.thumbnail_url || it.properties?.thumbnail_Url || it.thumbnail_url || it.thumbnail_Url || match?.thumbnail_url || match?.thumbnail_Url || match?.blob_url || match?.thumbnailUrl;

      if (url) {
        try {
          const bUrl = await fetchBlobUrl(url);
          if (bUrl) setThumbnailBlobUrls(prev => ({ ...prev, [it.id]: bUrl }));
        } catch (e) {
          console.error("Failed to fetch blob for", it.id, e);
          // Still store the raw URL as fallback so the image can render if it's public
          setThumbnailBlobUrls(prev => ({ ...prev, [it.id]: url }));
        }
      }
    });
  }, [itemsInSelectedArea, assetMap, assetNameMap, thumbnailBlobUrls]);

  const itemsWithCosts = useMemo(() => {
    const normalize = (s: string) => s?.toLowerCase().replace(/[\s_-]/g, '') || "";
    return itemsInSelectedArea.map((it: any) => {
      const assetId3D = String(it.assetId_3D || it.properties?.assetId_3D || it.properties?.assetId3D || it.properties?.assetId || "");
      const a = assetMap.get(assetId3D);
      const name = a?.asset3D_Name || a?.name || it.name || "Interior Item";

      const match = assetNameMap.get(assetId3D) || assetNameMap.get(name) || assetNameMap.get(normalize(name));

      const cost = a?.properties?.cost || a?.cost || a?.selling_Price || match?.selling_Price || match?.cost || match?.total_cost || 0;
      const thumb = a?.thumbnail_url || a?.thumbnail_Url || a?.asset?.thumbnail_url || a?.asset?.thumbnail_Url || it.properties?.thumbnail_url || it.properties?.thumbnail_Url || it.thumbnail_url || it.thumbnail_Url || match?.thumbnail_url || match?.thumbnail_Url || match?.thumbnailUrl;

      return {
        id: it.id,
        name,
        type: it.type || "Interior Item",
        cost,
        thumbnailUrl: thumb,
        asset3DName: name === "Interior Item" ? null : name,
        assetId3D
      };
    }).filter((it: any) => {
      const type = it.type?.toLowerCase() || "";
      const isExcluded = type.includes("door") || type.includes("window") || type.includes("gate");
      return !isExcluded && (it.cost > 0 || it.name) && it.asset3DName !== "Unknown Asset";
    });
  }, [itemsInSelectedArea, assetMap, assetNameMap]);

  const itemsGroupedByRoom = useMemo(() => {
    if (selectedObject !== "all") return [];
    const groups: Record<string, any[]> = {};
    itemsWithCosts.forEach((it: any) => {
      let rName = "Outdoor";
      const targetArea = allAreasWithPolygons.find(area => area.layerId === it.layerId && isPointInPolygon({ x: it.x, y: it.y }, area.poly));
      if (targetArea) {
        const roomObj = objectTypes.find(o => o.id === targetArea.id);
        rName = roomObj?.displayName || targetArea.displayName || targetArea.name || "Unnamed Room";
      }

      if (!groups[rName]) groups[rName] = [];
      groups[rName].push(it);
    });
    return Object.entries(groups).map(([roomName, items]) => ({ roomName, items }));
  }, [selectedObject, itemsWithCosts, allAreasWithPolygons, objectTypes]);

  const allRoomsWithCosts = useMemo(() => {
    if (allLayers.length === 0) return [];

    return objectTypes.filter(r => r.name !== "All").map(room => {
      let total = 0;
      let its: any[] = [];

      if (room.id === "outdoor") {
        its = outdoorItems;
      } else {
        const targetArea = allAreasWithPolygons.find(a => a.id === room.id);
        if (targetArea) {
          its = allItems.filter(it => it.layerId === targetArea.layerId && isPointInPolygon({ x: it.x, y: it.y }, targetArea.poly));
        }
      }

      its.forEach((it: any) => {
        const type = it.type?.toLowerCase() || "";
        if (type.includes("door") || type.includes("window") || type.includes("gate")) return;

        const assetId3D = String(it.assetId_3D || it.properties?.assetId_3D || it.properties?.assetId3D || it.properties?.assetId || "");
        const a = assetMap.get(assetId3D);
        const name = a?.asset3D_Name || a?.name || it.name || "Interior Item";
        const match = assetNameMap.get(assetId3D) || assetNameMap.get(name) || assetNameMap.get(name?.toLowerCase().replace(/[\s_-]/g, '') || "");

        const cost = a?.properties?.cost || a?.cost || a?.selling_Price || match?.selling_Price || match?.cost || match?.total_cost || 0;
        if (name !== "Unknown Asset") {
          total += cost;
        }
      });
      return { ...room, totalCost: total };
    }).filter(r => r.totalCost > 0);
  }, [objectTypes, outdoorItems, allAreasWithPolygons, allItems, assetMap, assetNameMap, allLayers]);

  return useMemo(() => ({
    selectedBrickType, setSelectedBrickType, selectedRccGrade, setSelectedRccGrade, selectedTileQuality, setSelectedTileQuality, selectedPaintingQuality, setSelectedPaintingQuality,
    selectedSubStructureQuality, setSelectedSubStructureQuality, selectedExternalWorksQuality, setSelectedExternalWorksQuality, selectedMEPQuality, setSelectedMEPQuality,
    selectedQuality, setSelectedQuality,
    showChanges, setShowChanges, costPerSqFt, setCostPerSqFt, isDynamicDataActive, totalAreaSqft, projectLocation, floorCount, propertyDirection,
    getPlumbingTotalCost, getCarpentryTotalCost, getElectricalTotalCost, getTilesTotalCost, getPaintingTotalCost,
    doorsAndWindows, totalsummary_cost_List, furnitureTotal, totalEstimate,
    bricksTotal, rccTotal, otherStructural, // 🛠️ Exported for Absolute Sync
    calculatedLayoutTotal: totalEstimate - (furnitureTotal || 0),
    maxValue, subStructure, additionalCosts,
    selectedObject, setSelectedObject, selectedMaterial, setSelectedMaterial, objectTypes, itemsInSelectedArea, selectedRoomName, itemsGroupedByRoom, itemsWithCosts, allRoomsWithCosts,
    isDynamicLoading, thumbnailBlobUrls
  }), [
    selectedBrickType, selectedRccGrade, selectedTileQuality, selectedPaintingQuality, selectedSubStructureQuality, selectedExternalWorksQuality, selectedMEPQuality, selectedQuality,
    showChanges, costPerSqFt, isDynamicDataActive, totalAreaSqft, projectLocation, floorCount, propertyDirection,
    getPlumbingTotalCost, getCarpentryTotalCost, getElectricalTotalCost, getTilesTotalCost, getPaintingTotalCost,
    doorsAndWindows, totalsummary_cost_List, furnitureTotal, totalEstimate, bricksTotal, rccTotal, otherStructural,
    subStructure, additionalCosts,
    selectedObject, setSelectedObject, selectedMaterial, setSelectedMaterial, objectTypes, itemsInSelectedArea, selectedRoomName, itemsGroupedByRoom, itemsWithCosts, allRoomsWithCosts,
    isDynamicLoading, thumbnailBlobUrls
  ]);
};
