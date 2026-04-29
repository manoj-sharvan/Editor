
import axios from "axios";
import api from '../api/axiosConfig';
import { API_ENDPOINTS } from '../api/endpoints';
import { UnitConverter } from '../core/utils/unitConversion'; // Ensure this path is correct

const ENDPOINTS_COST_ESTIMATION = API_ENDPOINTS.CostEstimation;

/** 
 * ─────────────────────────────────────────────────────────────────────────────
 * INTERFACES & TYPES
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { type ProjectBasicDetails } from '../store/authStore';

export interface CostEstimationRequest {
  Latitude: number;
  Longitude: number;
  UserId: number;
  projectBasicDetails: ProjectBasicDetails;
}

export interface DynamicCostEstimationRequest {
  UserId: number;
  EstimateId: string;
  QualityTier?: string;
  TargetCostSqft?: number;
}

export interface CostEstimationResponse {
  json: string;
}

export interface CostEstimationData {
  location_analysis: {
    coordinates: string;
    detected_location: string;
    state: string | null;
    seismic_zone: string;
    seismic_factor: number;
    soil_type: string;
    clay_percentage: number;
    sand_percentage: number;
    bearing_capacity: string;
    expansive_soil: boolean;
    water_depth_m: number;
    water_quality: string;
    soil_source: string;
    seismic_source: string;
  };
  structural_design: {
    building_type: string;
    foundation_type: string;
    foundation_depth_m: number;
    slab_thickness_m: number;
    column_size_m: number;
    beam_depth_m: number;
    seismic_base_shear_kn: number;
  };
  borewell: {
    depth_m: number;
    water_depth_m: number;
    yield_lpm: number;
    water_quality: string;
    primary_sand_type: string;
    secondary_sand_type: string;
    sand_quality: string;
    cost: number;
    location: string;
    groundwater_source: string;
    groundwater_calculation_method: string;
    sand_info: {
      primary: string;
      secondary: string;
      quality: string;
      determination_method: string;
      soil_type_used: string;
      location: string;
    };
    interpolation_details: {
      method: string;
      stations_used: number;
      avg_distance_km: number;
      power_parameter: number;
    };
  };
  bricks_mortar: {
    n_bricks: number;
    cement_bags_mortar: number;
    sand_m3: number;
    bricks_cost: number;
    mortar_cement_cost: number;
    sand_cost: number;
    location: string;
  };
  rcc: {
    total_concrete_m3: number;
    total_steel_kg: number;
    total_cement_bags: number;
    total_steel_cost: number;
    total_cement_cost: number;
    seismic_base_shear: {
      base_shear_kn: number;
      design_acceleration: number;
      natural_period_s: number;
      seismic_zone_factor: number;
      importance_factor: number;
      response_reduction_factor: number;
      spectrum_acceleration: number;
      calculation_standard: string;
    };
    building_weight_kn: number;
    slab_design: {
      thickness_mm: number;
      effective_depth_mm: number;
      reinforcement: {
        direction_x: {
          ast_mm2_per_m: number;
          bar_diameter_mm: number;
          spacing_mm: number;
        };
        direction_y: {
          ast_mm2_per_m: number;
          bar_diameter_mm: number;
          spacing_mm: number;
        };
      };
      bending_moments: {
        mux_knm_per_m: number;
        muy_knm_per_m: number;
      };
      design_standard: string;
    };
    beam_design: {
      section: {
        width_mm: number;
        depth_mm: number;
        effective_depth_mm: number;
      };
      reinforcement: {
        longitudinal: {
          num_bars: number;
          bar_diameter_mm: number;
          ast_mm2: number;
          layers: number;
        };
        transverse: {
          diameter_mm: number;
          spacing_mm: number;
          type: string;
        };
      };
      bending_moment_knm: number;
      design_standard: string;
    };
    column_design: {
      section: {
        size_mm: number;
        shape: string;
        effective_depth_mm: number;
      };
      reinforcement: {
        longitudinal: {
          num_bars: number;
          bar_diameter_mm: number;
          ast_mm2: number;
          arrangement: string;
        };
        transverse: {
          diameter_mm: number;
          spacing_mm: number;
          type: string;
        };
      };
      axial_load_kn: number;
      steel_percentage: number;
      design_standard: string;
    };
    structural_grid: {
      beams: {
        count: number;
        avg_length_m: number;
        total_length_m: number;
      };
      columns: {
        count: number;
        height_m: number;
        grid_spacing_m: number;
      };
      slabs: {
        count: number;
        avg_area_m2: number;
        total_area_m2: number;
      };
      generation_method: string;
    };
    concrete_grade: string;
    steel_grade: string;
    calculation_standard: string;
    design_method: string;
    location: string;
  };
  labor: {
    labor_cost: number;
    location: string;
  };
  total_cement_bags: number;
  grand_total_inr: number;
  data_sources: {
    location: string;
    soil: string;
    seismic: string;
    groundwater: string;
    pricing: string;
  };
  calculation_standards: {
    steel: string;
    seismic: string;
    concrete: string;
  };
  input_analysis: {
    processed_rooms_count: number;
    processed_total_area_m2: number;
    input_format: string;
  };
  input_summary?: {
    total_area_sqft: number;
    total_area_m2: number;
    rooms_count: number;
  };
  total_overall_combinations_detailed?: any;
  estimate_id: string;
  input_file: string;
  input_coordinates: {
    latitude: number;
    longitude: number;
  };
  total_overall_cost: string;
  plumbing_cost_by_tier?: {
    cold_pipes_m: number;
    hot_pipes_m: number;
    drainage_pipes_m: number;
    tank_system_total: number;
    detailed_breakdown?: any;
    [key: string]: any;
  };
  structural_estimation?: any;
  painting_estimation?: any;
  tiles_estimation?: any;
  cost_breakdown?: any;
  asset_results?: any;
  [key: string]: any;
}

export interface DynamicCostBusinessRequest {
  estimate_id: string;
  projectId?: number | string;
  userId?: number;
  materials?: any;
  structural?: any;
  painting?: any;
  tiles?: any;
  plumbing?: any;
  electrical?: any;
  carpentry?: any;
  carpentry_other?: any;
  sub_structure?: any;
  additional_construction_cost?: any;
  assets?: any;
  user_overrides?: any;
  section_totals?: any;
}

export interface GenerateReportRequest {
  estimate_id?: string;
  projectId?: number | string;
  userId: number;
  report_types?: string[];
  company_details?: any;
  client_details?: any;
  branding?: any;
  custom_notes?: any;
  user_overrides_mapping?: Record<string, Record<string, string>>;
  job_id?: string;
}

export interface GenerateReportResponse {
  status: string;
  estimate_id?: string;
  report_sections?: string[];
  report?: {
    filename: string;
    url: string;
    blob_path: string;
    local_path: string;
  };
  data?: {
    report?: {
      filename: string;
      url: string;
      blob_path: string;
      local_path: string;
    };
  };
  link?: string;
  job_id?: string;
  message?: string;
}

export interface ProjectHistoryItem {
  version: number;
  version_label: string;
  created_at: string;
  total_cost: number;
  report_link?: string;
  report_id?: string;
  change_type?: 'increase' | 'decrease' | 'none';
  delta_cost?: number;
  delta_percent?: number;
  triggered_by?: string;
  metadata?: any;
}

export interface ProjectHistoryResponse {
  history: ProjectHistoryItem[];
  project_id: string | number;
}

export interface ReportPreviewRequest {
  userId: number;
  reportConfig: {
    theme: string;
    estimate_id: string;
    details: any;
    report_type?: string;
    template?: number;
    accent_color?: string;
    table_style?: string;
    show_header?: boolean;
    show_footer?: boolean;
    language?: string;
    preview_format?: string;
    output_format?: string;
    branding?: any;
  };
}

export interface ProjectVersionDetailsRequest {
  project_id: string;
  version: number;
  details: string;
}

export interface ProjectVersionDetailsResponse {
  report: {
    pdf_blob_url: string;
  };
}

/** 
 * ─────────────────────────────────────────────────────────────────────────────
 * SERVICE IMPLEMENTATION
 * ─────────────────────────────────────────────────────────────────────────────
 */

/**
 * Primary Estimation Service.
 * Always converts layouts to Centimeters (CM) for the backend.
 */
export const getCostEstimationService = async (payload: CostEstimationRequest): Promise<CostEstimationResponse> => {
  const { projectBasicDetails, Latitude, Longitude, UserId } = payload;

  // 1. Create a deep copy of project details to avoid mutating the original store state
  const updatedProjectDetails = { ...projectBasicDetails };

  try {
    // 2. Process layout: ALWAYS scale to CM (0.1 multiplier)
    if (updatedProjectDetails.buildingLayoutJson) {
      const layoutData = JSON.parse(updatedProjectDetails.buildingLayoutJson);

      console.log("[Service] Normalizing layout to CM for Backend...");
      UnitConverter.processLayer(layoutData, 0.1, false);
      layoutData.unit = 'cm';

      updatedProjectDetails.buildingLayoutJson = JSON.stringify(layoutData);
    }
  } catch (error) {
    console.error("[Service] Unit conversion failed:", error);
  }

  const formData = new FormData();
  formData.append('Latitude', Latitude.toString());
  formData.append('Longitude', Longitude.toString());
  formData.append('UserId', UserId.toString());
  if (updatedProjectDetails.projectId) {
    formData.append('ProjectId', updatedProjectDetails.projectId.toString());
  }

  // The backend expects ProjectJson to contain the full project metadata object
  formData.append('ProjectJson', JSON.stringify(updatedProjectDetails));

  return await api.post(ENDPOINTS_COST_ESTIMATION.GET_COST_ESTIMATION, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000 // 120 seconds timeout for structural calculations
  });
};

export const getDynamicCostEstimationService = async (payload: DynamicCostEstimationRequest): Promise<CostEstimationResponse> => {
  const params = new URLSearchParams();
  params.append('UserId', payload.UserId.toString());
  params.append('EstimateId', payload.EstimateId);
  if (payload.QualityTier) params.append('QualityTier', payload.QualityTier);
  if (payload.TargetCostSqft) params.append('TargetCostSqft', payload.TargetCostSqft.toString());

  return await api.get(`${ENDPOINTS_COST_ESTIMATION.GET_DYNAMIC_COST_ESTIMATION}?${params.toString()}`);
};

export const getDynamicCostBusinessService = async (payload: DynamicCostBusinessRequest): Promise<CostEstimationResponse> => {
  const { userId, ...jsonPayload } = payload;
  const formData = new FormData();
  if (userId) formData.append('UserId', userId.toString());
  formData.append('RequestJson', JSON.stringify(jsonPayload));

  return await api.post(ENDPOINTS_COST_ESTIMATION.GET_DYNAMIC_COST_FOR_BUSINESS, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 90000 // 90 seconds timeout for business logic
  });
};

export const generateAdvancedReportService = async (payload: GenerateReportRequest): Promise<GenerateReportResponse> => {
  const { userId, ...reportConfig } = payload;
  const formData = new FormData();
  formData.append('UserId', userId.toString());
  formData.append('RequestBody', JSON.stringify(reportConfig));

  const data: any = await api.post(ENDPOINTS_COST_ESTIMATION.GENERATE_ADVANCED_REPORT, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 180000 // 180 seconds timeout for report generation
  });

  let result = data;
  if (typeof result === 'string') {
    try { result = JSON.parse(result); } catch (e) { console.error(e); }
  }
  if (result && typeof result === 'object' && 'link' in result) {
    try { result = JSON.parse(result.link); } catch (e) { console.error(e); }
  }
  return result;
};

export const getProjectHistoryService = async (projectId: string | number): Promise<ProjectHistoryResponse> => {
  const payload = {
    project_id: projectId.toString(),
    estimation_id: "",
    files: {
      include_pdf: true,
      include_ppt: false,
      include_excel: false
    },
    usage: "history_view"
  };
  const rawData: any = await api.post(ENDPOINTS_COST_ESTIMATION.GET_PROJECT_HISTORY, payload);
  let parsedData = rawData;
  if (parsedData && typeof parsedData.json === 'string') {
    try { parsedData = JSON.parse(parsedData.json); } catch (e) { console.error(e); }
  }

  const historyItems: ProjectHistoryItem[] = (parsedData.report_history || []).map((report: any) => {
    const costItem = (parsedData.cost_history || []).find((c: any) => c.created_at === report.created_at);
    return {
      version: Number(report.version),
      version_label: report.version_report || `R${report.version}`,
      created_at: report.created_at,
      total_cost: report.total_cost,
      report_link: report.pdf_url,
      report_id: report.report_id,
      change_type: 'none',
      metadata: costItem ? {
        estimate_id: costItem.estimate_id,
        structural_cost: costItem.structural_cost,
        finishes_cost: (costItem.electrical_cost || 0) + (costItem.painting_cost || 0) + (costItem.tiles_cost || 0) + (costItem.plumbing_cost || 0) + (costItem.carpentry_cost || 0)
      } : { note: 'Detailed breakdown not available' }
    };
  });

  historyItems.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return { history: historyItems, project_id: parsedData.project_id || projectId };
};

export const getProjectVersionDetailsService = async (payload: ProjectVersionDetailsRequest): Promise<ProjectVersionDetailsResponse> => {
  const data: any = await api.post(ENDPOINTS_COST_ESTIMATION.GET_VERSION_DETAILS, payload);
  let result = data;
  if (typeof result === 'string') {
    try { result = JSON.parse(result); } catch (e) { console.error(e); }
  }
  if (result && typeof result.json === 'string') {
    try { result = JSON.parse(result.json); } catch (e) { console.error(e); }
  }
  return result;
};

export const getReportPreviewService = async (payload: ReportPreviewRequest): Promise<any> => {
  const { userId, reportConfig } = payload;
  const formData = new FormData();
  formData.append('UserId', userId.toString());
  formData.append('RequestBody', JSON.stringify(reportConfig));

  const data: any = await api.post(ENDPOINTS_COST_ESTIMATION.REPORT_PREVIEW, formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });

  let result = data;
  if (typeof result === 'string') {
    try { result = JSON.parse(result); } catch (e) { console.error(e); }
  }
  if (result && typeof result.json === 'string') {
    try { result = JSON.parse(result.json); } catch (e) { console.error(e); }
  }
  return result;
};

const BLOB_BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BLOB_BASE_URL) || 'https://zrealtystoragedev.blob.core.windows.net/';
const SAS_TOKEN = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BLOB_KEY) || 'sv=2022-11-02&ss=bfqt&srt=sco&sp=rwdlacupiytfx&se=2026-04-10T23:59:59Z&st=2024-04-10T00:00:00Z&spr=https&sig=...'; // Fallback if env is missing
const CONTAINER_PATH = 'costestiamtion/image/';

export const uploadImageToBlob = async (file: File): Promise<string> => {
  const sanitizedFileName = file.name.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '');
  const timestamp = new Date().getTime();
  const finalFileName = `${timestamp}_${sanitizedFileName}`;
  
  const base = BLOB_BASE_URL.endsWith('/') ? BLOB_BASE_URL : `${BLOB_BASE_URL}/`;
  const blobUrl = `${base}${CONTAINER_PATH}${finalFileName}`;
  
  // Clean SAS token (ensure no leading ?)
  const cleanSas = SAS_TOKEN.startsWith('?') ? SAS_TOKEN.substring(1) : SAS_TOKEN;
  const uploadUrl = `${blobUrl}?${cleanSas}`;

  await axios.put(uploadUrl, file, {
    headers: { 'x-ms-blob-type': 'BlockBlob', 'Content-Type': file.type }
  });
  return blobUrl;
};

export const parseCostEstimationData = (input: any): CostEstimationData => {
  try {
    let result = input;
    if (typeof result === 'string') {
      try { result = JSON.parse(result); } catch (e) { /* ignore */ }
    }
    if (result && typeof result === 'object') {
      if (typeof result.json === 'string') {
        try { result = JSON.parse(result.json); } catch (e) { /* ignore */ }
      } else if (typeof result.link === 'string') {
        try { result = JSON.parse(result.link); } catch (e) { /* ignore */ }
      }
    }
    return result;
  } catch (error) {
    console.error("Error parsing cost estimation data:", error);
    return input;
  }
};

const costEstimationService = {
  getCostEstimationService,
  parseCostEstimationData,
  getDynamicCostEstimationService,
  getDynamicCostBusinessService,
  generateAdvancedReportService,
  getProjectHistoryService,
  getProjectVersionDetailsService,
  getReportPreviewService,
  uploadImageToBlob
};

export default costEstimationService;