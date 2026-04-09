import api from '../api/axiosConfig';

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
            '/Project/CreateBlueprint', // TODO: Move to API_ENDPOINTS later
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
            `/Project/GetBlueprintsByProject/${projectId}` // TODO: Move to API_ENDPOINTS later
        );
        return response;
    },

    /**
     * Fetch all blueprints
     */
    getAllBlueprints: async () => {
        const response: any = await api.get('/Project/GetAllBlueprints'); // TODO: Move to API_ENDPOINTS later
        return response;
    }
};
