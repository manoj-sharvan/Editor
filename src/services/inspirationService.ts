import api from '../api/axiosConfig';
import { API_ENDPOINTS } from '../api/endpoints';

export interface InspirationCategory {
    categoryId: number;
    categoryName: string;
    parentCategoryId: number;
    categoryLevel: string;
    isActive: boolean;
    type: 'global' | 'my';
}

export interface Inspiration {
    inspirationId: number;
    inspirationName: string;
    categoryId: number;
    imageUrl: string;
    roomType: string;
    description: string;
    isActive: boolean;
    data: any; // Design JSON or parameters to apply
}

export interface RoomType {
    roomTypeId: number;
    roomTypeName: string;
}

export const inspirationService = {
    fetchCategories: async (): Promise<InspirationCategory[]> => {
        try {
            const response = await api.get<any, any>(API_ENDPOINTS.INSPIRATIONS.GET_CATEGORIES);
            return Array.isArray(response) ? response : response.data || [];
        } catch (error) {
            throw error;
        }
    },

    fetchRoomTypes: async (): Promise<RoomType[]> => {
        try {
            const response = await api.get<any, any>(API_ENDPOINTS.INSPIRATIONS.GET_ROOM_TYPES);
            return Array.isArray(response) ? response : response.data || [];
        } catch (error) {
            throw error;
        }
    },

    fetchGlobalInspirations: async (): Promise<Inspiration[]> => {
        try {
            const response = await api.get<any, any>(API_ENDPOINTS.INSPIRATIONS.GET_GLOBAL);
            return response.data || response || [];
        } catch (error) {
            throw error;
        }
    },

    fetchMyInspirations: async (): Promise<Inspiration[]> => {
        try {
            const response = await api.get<any, any>(API_ENDPOINTS.INSPIRATIONS.GET_MY);
            return response.data || response || [];
        } catch (error) {
            throw error;
        }
    }
};
