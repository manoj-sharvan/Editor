import api from '../api/axiosConfig';
import { API_ENDPOINTS } from '../api/endpoints';

export interface RoomType {
    roomTypeId: number;
    roomTypeName: string;
    isActive: boolean;
    createdBy: string;
    createdOn: string;
}

export interface InspirationStyle {
    style_Id: number;
    name: string;
    description: string;
    thumbnail_Url: string;
    isActive: boolean;
    texture_Rules: any[];
    mandatory_Assets: any[];
    optional_Assets: any[];
    rules: any[];
    dynamicStyleId?: number;
}

export const inspirationService = {
    fetchRoomTypes: async (): Promise<RoomType[]> => {
        try {
            const response = await api.get<RoomType[]>(API_ENDPOINTS.INSPIRATIONS.GET_ROOM_TYPES);
            return Array.isArray(response) ? response : (response as any).data || [];
        } catch (error) {
            throw error;
        }
    },

    fetchStylesByAdmin: async (page: number, pageSize: number , RegionId? : number): Promise<InspirationStyle[]> => {
        try {
            const response = await api.get<InspirationStyle[]>(API_ENDPOINTS.INSPIRATIONS.GET_STYLES, {
                params: { page, pageSize , RegionId : RegionId || 0 }
            });
            // return Array.isArray(response) ? response : (response as any)?.data || [];
            return Array.isArray(response) ? response : (response as any)?.styleList || [];
        } catch (error) {
            throw error;
        }
    },

    fetchGlobalInspirations: async (): Promise<InspirationStyle[]> => {
        return inspirationService.fetchStylesByAdmin(1, 100);
    },

    fetchMyInspirations: async (userId: number): Promise<InspirationStyle[]> => {
        try {
            const response = await api.get<any>(API_ENDPOINTS.INSPIRATIONS.GET_MY(userId));
            return response.data || response || [];
        } catch (error) {
            throw error;
        }
    },

    applyDynamicRoomInspiration: async (data: {
        UserId: number;
        ProjectId: number;
        RoomStyleId: number;
        RoomType: string;
        AdditionalProp: string;
    }): Promise<any> => {
        try {
            const formData = new FormData();
            formData.append('UserId', data.UserId.toString());
            formData.append('ProjectId', data.ProjectId.toString());

            let roomJson: any = {};
            try {
                roomJson = JSON.parse(data.AdditionalProp);
            } catch (error) {
                roomJson = {};
            }

            const requestJson = {
                room_json: roomJson,
                style_id: data.RoomStyleId,
                room_type: data.RoomType,
            };

            formData.append('RequestJson', JSON.stringify(requestJson));

            const response = await api.post(API_ENDPOINTS.INSPIRATIONS.APPLY_DYNAMIC, formData, {
                headers: {
                    'Content-Type': 'multipart/form-data'
                }
            });
            return response;
        } catch (error) {
            throw error;
        }
    }
};
