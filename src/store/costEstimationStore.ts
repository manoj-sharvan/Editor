import { create } from 'zustand';
import costEstimationService from '../services/costEstimationService';
import type {
  CostEstimationRequest,
  CostEstimationData,
  ProjectHistoryResponse,
  DynamicCostEstimationRequest,
  DynamicCostBusinessRequest,
  GenerateReportRequest,
  GenerateReportResponse
} from '../services/costEstimationService';

/** 
 * ─────────────────────────────────────────────────────────────────────────────
 * STATE INTERFACE
 * ─────────────────────────────────────────────────────────────────────────────
 */

interface CostEstimationState {
  // Static Baseline Data
  data: CostEstimationData | null;
  loading: boolean;
  error: string | null;

  // Dynamic Calculation Overlay
  dynamicData: CostEstimationData | null;
  isDynamicActive: boolean;
  dynamicLoading: boolean;

  // Project History
  projectHistoryData: ProjectHistoryResponse | null;
  projectHistoryLoading: boolean;
  projectHistoryError: string | null;

  // Global Selections (Reactive)
  selectedBrickType: string;
  selectedRccGrade: string;
  selectedTileQuality: string;
  selectedPaintingQuality: string;
  selectedQualityTier: string;
  selectedTargetCostSqft: number;
  
  // Report Generation Overlay
  generateReportLoading: boolean;
  generateReportSuccess: boolean;
  generateReportError: string | null;
  generatedReportData: GenerateReportResponse | string | null;
  fullEditModeOpen: boolean;
}

interface CostEstimationActions {
  // Actions
  getCostEstimation: (payload: CostEstimationRequest) => Promise<void>;
  fetchProjectHistory: (projectId: string | number) => Promise<void>;
  clearStatus: () => void;
  clearEstimationData: () => void;

  // Dynamic Recalculation Actions
  setDynamicActive: (active: boolean) => void;
  setEstimationData: (data: CostEstimationData | null) => void;
  setLoading: (loading: boolean) => void;
  getDynamicTier: (params: DynamicCostEstimationRequest) => Promise<void>;
  getGranularRecalculation: (payload: DynamicCostBusinessRequest) => Promise<void>;
  clearDynamicCostState: () => void;

  // Selection Setters
  setSelections: (selections: Partial<{
    selectedBrickType: string;
    selectedRccGrade: string;
    selectedTileQuality: string;
    selectedPaintingQuality: string;
    selectedQualityTier: string;
    selectedTargetCostSqft: number;
  }>) => void;

  // Report Actions
  generateAdvancedReport: (payload: GenerateReportRequest) => Promise<void>;
  clearGenerateReportState: () => void;
  setFullEditModeOpen: (open: boolean) => void;
}

/** 
 * ─────────────────────────────────────────────────────────────────────────────
 * STORE IMPLEMENTATION
 * ─────────────────────────────────────────────────────────────────────────────
 */

export const useCostEstimationStore = create<CostEstimationState & CostEstimationActions>((set, get) => ({
  // Initial State
  data: null,
  loading: false,
  error: null,

  dynamicData: null,
  isDynamicActive: false,
  dynamicLoading: false,

  projectHistoryData: null,
  projectHistoryLoading: false,
  projectHistoryError: null,

  selectedBrickType: '',
  selectedRccGrade: '',
  selectedTileQuality: '',
  selectedPaintingQuality: '',
  selectedQualityTier: '',
  selectedTargetCostSqft: 0,

  generateReportLoading: false,
  generateReportSuccess: false,
  generateReportError: null,
  generatedReportData: null,
  fullEditModeOpen: false,

  /**
   * Fetch primary estimation. Includes automatic local fallback logic.
   */
  getCostEstimation: async (payload: CostEstimationRequest) => {
    set({ loading: true, error: null });
    try {
      const resp = await costEstimationService.getCostEstimationService(payload);
      if (resp?.json) {
        const parsed = costEstimationService.parseCostEstimationData(resp.json);
        set({ data: parsed, loading: false });
      } else {
        throw new Error('Invalid response structure');
      }
    } catch (err: any) {
      console.warn("Cost Estimation API failed.", err);
      const msg = err?.response?.data?.message || err?.message || 'Estimation retrieval failed.';
      set({ error: msg, loading: false });
    }
  },

  /**
   * Fetch historical records for the project.
   */
  fetchProjectHistory: async (projectId) => {
    set({ projectHistoryLoading: true, projectHistoryError: null });
    try {
      const resp = await costEstimationService.getProjectHistoryService(projectId);
      set({ projectHistoryData: resp, projectHistoryLoading: false });
    } catch (err: any) {
      set({ projectHistoryError: err.message, projectHistoryLoading: false });
    }
  },

  clearStatus: () => set({ error: null }),
  
  clearEstimationData: () => set({ data: null, dynamicData: null, isDynamicActive: false, error: null }),

  setEstimationData: (data) => set({ data }),
  setLoading: (loading) => set({ loading }),

  /**
   * Dynamic Toggle
   */
  setDynamicActive: (active) => set({ isDynamicActive: active }),

  /**
   * Tiered Scaling (Budget/Premium/Luxury)
   */
  getDynamicTier: async (params) => {
    set({ dynamicLoading: true });
    try {
      const resp = await costEstimationService.getDynamicCostEstimationService(params);
      const parsed = costEstimationService.parseCostEstimationData(resp.json || resp);
      set({ dynamicData: parsed, isDynamicActive: true, dynamicLoading: false });
    } catch (err: any) {
      set({ dynamicLoading: false });
      console.error("Dynamic tier API failed.", err);
    }
  },

  clearDynamicCostState: () => set({ dynamicData: null, isDynamicActive: false }),

  /**
   * Granular Material Override Calculations
   */
  getGranularRecalculation: async (payload) => {
    set({ dynamicLoading: true });
    try {
      const resp: any = await costEstimationService.getDynamicCostBusinessService(payload);
      // The backend returns the full JSON result for business dynamic calls
      let businessResult = resp;
      if (typeof businessResult === 'string') {
        businessResult = JSON.parse(businessResult);
      }
      if (businessResult && businessResult.json) {
        businessResult = JSON.parse(businessResult.json);
      }

      if (businessResult?.cost_result) {
        const base = get().data;
        // Merge the FULL businessResult so that updated_section_totals,
        // cost_result, grand_total, and all sub-fields are available to
        // useCostValues in FullCostEditUtils. Previously only cost_breakdown
        // was merged, causing updated_section_totals.materials to be ignored.
        const merged = {
          ...base,
          // Carry over the entire recalculation response fields
          ...businessResult,
          // Ensure cost_breakdown is a deep merge (not overwritten wholesale)
          cost_breakdown: {
            ...base?.cost_breakdown,
            ...businessResult.cost_result.breakdown
          },
          total_overall_cost: businessResult.cost_result.grand_total,
          // Explicitly preserve updated_section_totals from the new result
          updated_section_totals: businessResult.updated_section_totals || base?.updated_section_totals,
        } as CostEstimationData;
        set({ dynamicData: merged, isDynamicActive: true, dynamicLoading: false });
      }
    } catch (err) {
      set({ dynamicLoading: false });
      console.error("Granular recalculation error", err);
    }
  },

  /**
   * Bulk Selections Setter
   */
  setSelections: (selections) => set((state) => ({ ...state, ...selections })),

  /**
   * Report Generation
   */
  generateAdvancedReport: async (payload) => {
    set({ generateReportLoading: true, generateReportSuccess: false, generateReportError: null });
    try {
      const resp = await costEstimationService.generateAdvancedReportService(payload);
      if (!resp) {
        throw new Error('Report generation returned empty data');
      }
      set({ 
        generatedReportData: resp, 
        generateReportSuccess: true, 
        generateReportLoading: false 
      });
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Report generation failed';
      set({ 
        generateReportError: msg, 
        generateReportLoading: false 
      });
    }
  },

  clearGenerateReportState: () => set({ 
    generateReportError: null,
    generateReportLoading: false
  }),

  setFullEditModeOpen: (open) => set({ fullEditModeOpen: open }),
}));
