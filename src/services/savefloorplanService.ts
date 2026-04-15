import api from '../api/axiosConfig';
import { API_ENDPOINTS } from '../api/endpoints';

export interface CreateBluePrintPayload {
    ProjectId: string | number;
    UserId: number;
    BluePrintName: string;
    ImageUrl: File;
    IsActive: boolean;
    ModuleName: string;
    Activity: string;
}

export const BlueprintService = {
    /**
     * Save a floor plan blueprint
     * @param data - The blueprint payload
     * @returns The server response
     */
    createBlueprint: async (data: CreateBluePrintPayload) => {
        const formData = new FormData();

        Object.keys(data).forEach((key) => {
            const value = data[key as keyof CreateBluePrintPayload];
            if (value !== null && value !== undefined) {
                if (key === "ImageUrl" && value instanceof File) {
                    formData.append(key, value);
                } else if (typeof value === "boolean") {
                    formData.append(key, value.toString());
                } else {
                    formData.append(key, String(value));
                }
            }
        });

        const response: any = await api.post(
            API_ENDPOINTS.BLUEPRINTS.CREATE,
            formData,
            {
                headers: {
                    "Content-Type": "multipart/form-data",
                },
            }
        );
        return response;
    },

    /**
     * Fetch blueprints for a specific project
     * @param projectId - The project identifier
     */
    getBlueprintsByProject: async (projectId: string | number) => {
        const response: any = await api.get(
            API_ENDPOINTS.BLUEPRINTS.GET_BY_PROJECT(projectId)
        );
        return response;
    },

    /**
     * Fetch all blueprints
     */
    getAllBlueprints: async () => {
        const response: any = await api.get(API_ENDPOINTS.BLUEPRINTS.GET_ALL);
        return response;
    }
};
