import { create } from 'zustand';
import { BlueprintService, type CreateBluePrintPayload } from '../services/savefloorplanService';

export interface ProjectBlueprint {
    id: number;
    bluePrintName: string;
    imageUrl: string;
    projectId: number;
    projectName: string;
    userId: number;
    userName: string;
    createdBy: string;
    createdOn: string;
    updatedBy: string | null;
    updatedOn: string | null;
    isActive: boolean;
}

interface BlueprintState {
    projectBlueprints: ProjectBlueprint[];
    saveplanloading: boolean;
    error: string | null;
    success: boolean;
    successMessage: string | null;

    createBlueprint: (payload: CreateBluePrintPayload) => Promise<any>;
    fetchProjectBlueprints: (projectId: string | number) => Promise<void>;
    resetStatus: () => void;
}

export const useBlueprintStore = create<BlueprintState>()((set) => ({
    projectBlueprints: [],
    saveplanloading: false,
    error: null,
    success: false,
    successMessage: null,

    createBlueprint: async (payload: CreateBluePrintPayload) => {
        set({ saveplanloading: true, error: null, success: false });
        try {
            const response = await BlueprintService.createBlueprint(payload);
            set({ 
                saveplanloading: false, 
                success: true, 
                successMessage: response?.message || 'Floor plan saved successfully.' 
            });
            return response;
        } catch (error: any) {
            set({ 
                saveplanloading: false, 
                error: error.response?.data?.message || error.message || 'Failed to save blueprint' 
            });
            throw error;
        }
    },

    fetchProjectBlueprints: async (projectId: string | number) => {
        set({ saveplanloading: true, error: null });
        try {
            const response = await BlueprintService.getBlueprintsByProject(projectId);
            set({ saveplanloading: false, projectBlueprints: response || [] });
        } catch (error: any) {
            set({ 
                saveplanloading: false, 
                error: error.response?.data?.message || error.message || 'Failed to fetch project blueprints' 
            });
        }
    },
     
    resetStatus: () => {
        set({ saveplanloading: false, error: null, success: false, successMessage: null });
    },
}));
