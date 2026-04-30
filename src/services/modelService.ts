import api from '../api/axiosConfig';
import { API_ENDPOINTS } from '../api/endpoints';

export interface Category {
    categoryId: number;
    categoryName: string;
    parentCategoryId: number;
    categoryLevel: string;
    isActive: boolean;
    subCategories: Category[] | null;
}

export interface Asset3D {
    asset3D_Id: number;
    asset3D_Name: string;
    asset_Type: string;
    categoryId: number;
    glb_Url: string;
    svg_Url: string;
    thumbnail_Url: string;
    lowPoly_Glb?: string;
    highPoly_Glb?: string;
    mounting_Type: string;
    is_Default: boolean;
    slug: string;
    label: string;
    width: number;
    height: number;
    thickness: number;
    altitude: number;
    selling_Price: number;
    accessType: string;
    description: string;
    glbProcessStatus: number;
    failureReason: string | null;
    isActive: boolean;
}

export interface ModelItem {
    assetMappingId: number;
    vendorId: number;
    vendorName: string;
    vendorProductId: number;
    vendorProductName: string;
    mainCategoryId: number;
    subCategoryId_I: number;
    subCategoryId_II: number;
    asset3DId: number;
    asset3D: Asset3D;
    isActive: boolean;
    slug: string;
    displayOrder?: number;
}

export const modelService = {
    /**
     * Fetch hierarchical categories using Axios interceptor directly.
     * Response payload is naturally unwrapped by the interceptor.
     */
    fetchCategories: async (): Promise<Category[]> => {
        try {
            // Note: type assertion because our axios interceptor returns response.data
            const response = await api.get<any, any>(API_ENDPOINTS.MODELS.GET_CATEGORIES);
            // Assumes backend returns an array or an object like { data: Category[] }
            return Array.isArray(response) ? response : response.data || [];
        } catch (error) {
            // Error is already globally logged by the interceptor, re-throw if local specific handling is required
            throw error;
        }
    },

    /**
     * Fetch all models temporarily since we will filter them client-side based on mainCategoryId/subCategoryId
     */
    fetchModels: async (): Promise<ModelItem[]> => {
        try {
            const response = await api.get<any, any>(API_ENDPOINTS.MODELS.GET_MODELS);
            // return response.data || response || [];
            return response.data?.assetMappingList || response?.assetMappingList || [];
        } catch (error) {
            throw error;
        }
    },

    fetchMyModels: async (userId: number): Promise<ModelItem[]> => {
        try {
            const response = await api.get<any, any>(API_ENDPOINTS.MODELS.GET_MY_MODELS(userId));
            return response.data?.assetMappingList || response?.assetMappingList || response.data || response || [];
        } catch (error) {
            throw error;
        }
    }
};
