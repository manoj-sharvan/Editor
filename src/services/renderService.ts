import api from '../api/axiosConfig';

/**
 * RenderService.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles all backend communication for photorealistic and AI-assisted rendering.
 */
export const RenderService = {
    /**
     * Trigger a high-fidelity realistic cloud render.
     */
    startRealisticRender: async (projectId: string, sceneData: any) => {
        const response: any = await api.post(`/render/realistic`, {
            projectId,
            scene: sceneData,
            timestamp: new Date().toISOString()
        });
        return response?.data || response;
    },

    /**
     * Trigger an AI-enhanced stylized render.
     */
    startAIRender: async (projectId: string, sceneData: any, aiParams: any = {}) => {
        const response: any = await api.post(`/render/ai`, {
            projectId,
            scene: sceneData,
            params: aiParams,
            timestamp: new Date().toISOString()
        });
        return response?.data || response;
    },

    /**
     * Fetch current render status or history.
     */
    getRenderStatus: async (renderId: string) => {
        const response: any = await api.get(`/render/status/${renderId}`);
        return response?.data || response;
    },

    /**
     * Upload a high-resolution screenshot to the project gallery.
     */
    uploadScreenshot: async (projectId: string, screenshotData: { imageData: string, timestamp: string, [key: string]: any }) => {
        const response: any = await api.post(`/project/${projectId}/screenshot`, screenshotData);
        return response?.data || response;
    }
};
