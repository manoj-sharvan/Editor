import api from '../api/axiosConfig';
import { API_ENDPOINTS } from '../api/endpoints';

/**
 * RenderService.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles all backend communication for photorealistic and AI-assisted rendering.
 */
export const RenderService = {
    /**
     * Trigger a high-fidelity realistic cloud render using JSON scene data.
     */
    startRealisticRender: async (projectId: string, userId: number, sceneData: any, params: { renderType?: string, renderQuality?: number } = {}) => {
        try {
            const formData = new FormData();
            formData.append('ProjectId', projectId.toString());
            formData.append('UserId', userId.toString());
            formData.append('Id', '0');
            formData.append('ProjectJson', JSON.stringify(sceneData));

            if (params.renderType) {
                formData.append('RenderType', params.renderType);
            }
            if (params.renderQuality !== undefined) {
                formData.append('RenderQuality', params.renderQuality.toString());
            }

            const response: any = await api.post(API_ENDPOINTS.PROJECT.REALISTIC_RENDER, formData, {
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
            });
            return response?.data || response;
        } catch (error) {
            console.error('[RenderService] Realistic Render failed:', error);
            throw error;
        }
    },

    /**
     * Trigger an AI-enhanced stylized render using FormData.
     */
    startAIRender: async (projectId: string, userId: number, imageData: string, params: { renderType?: string, renderQuality?: number } = {}) => {
        try {
            const blob = await dataURLToBlob(imageData);
            const fileName = `zrealty-ai-${Date.now()}.png`;

            // Create FormData for AI Render
            const formData = new FormData();
            formData.append('ProjectId', projectId.toString());
            formData.append('UserId', userId.toString());
            formData.append('Id', '0');
            formData.append('UploadImage', blob, fileName);
            if (params.renderType) {
                formData.append('RenderType', params.renderType);
            }
            if (params.renderQuality !== undefined) {
                formData.append('RenderQuality', params.renderQuality.toString());
            }

            const response: any = await api.post(API_ENDPOINTS.PROJECT.AI_RENDER, formData, {
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
            });

            return response?.data || response;
        } catch (error) {
            console.error('[RenderService] AI Render failed:', error);
            throw error;
        }
    },

    /**
     * Fetch current render status or history.
     */
    getRenderStatus: async (renderId: string) => {
        const response: any = await api.get(`/render/status/${renderId}`);
        return response?.data || response;
    },

    /**
     * Trigger a 4K video rendering using camera animation data.
     */
    generate4KVideoRendering: async (projectId: string, userId: number, exportData: any, params: { renderType?: string, renderQuality?: number } = {}) => {
        try {
            const formData = new FormData();
            formData.append('ProjectId', projectId.toString());
            formData.append('UserId', userId.toString());
            formData.append('Id', '0');
            formData.append('ProjectJson', JSON.stringify(exportData));

            if (params.renderType) {
                formData.append('RenderType', params.renderType);
            }
            if (params.renderQuality !== undefined) {
                formData.append('RenderQuality', params.renderQuality.toString());
            }

            const response: any = await api.post(API_ENDPOINTS.PROJECT.GENERATE_4K_VIDEO, formData, {
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
            });
            return response?.data || response;
        } catch (error) {
            console.error('[RenderService] 4K Video Rendering failed:', error);
            throw error;
        }
    },

    /**
     * Get rendered video URLs by project ID.
     */
    getProjectVideoUrlsById: async (projectId: string) => {
        try {
            const response: any = await api.get(`${API_ENDPOINTS.PROJECT.GET_VIDEO_URLS_BY_ID}?projectId=${projectId}`);
            return response?.data || response;
        } catch (error) {
            console.error('[RenderService] Get video URLs failed:', error);
            throw error;
        }
    },

    /**
     * Upload a high-resolution screenshot to the project gallery.
     */
    uploadScreenshot: async (projectId: string, userId: number, imageData: string , params: { renderType?: string, renderQuality?: number }) => {
        try {
            const blob = await dataURLToBlob(imageData);
            const fileName = `zrealty-render-${Date.now()}.png`;

            // Create FormData as per backend requirement
            const formData = new FormData();
            formData.append('ProjectId', projectId.toString());
            formData.append('UserId', userId.toString());
            formData.append('Id', '0');
            formData.append('UploadImage', blob, fileName);

             if (params.renderType) {
                formData.append('RenderType', params.renderType);
            }
            if (params.renderQuality !== undefined) {
                formData.append('RenderQuality', params.renderQuality.toString());
            }

            // POST to the dedicated gallery upload endpoint
            const response: any = await api.post(API_ENDPOINTS.PROJECT.UPLOAD_GALLERY, formData, {
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
            });

            return response?.data || response;
        } catch (error) {
            console.error('[RenderService] Global upload failed:', error);
            throw error;
        }
    },

    /**
     * Fetch all gallery images for a project (renders, screenshots, etc.)
     */
    getProjectGallery: async (projectId: string | number) => {
        try {
            const response: any = await api.get(API_ENDPOINTS.PROJECT.GET_PROJECT_GALLERY(projectId));
            return response?.data || response;
        } catch (error) {
            console.error('[RenderService] Failed to fetch project gallery:', error);
            throw error;
        }
    },

    /**
     * Fetch all video render URLs for a given user.
     */
    getProjectVideoUrlsByUser: async (userId: number, pageNumber = 1, pageSize = 100) => {
        try {
            const response: any = await api.get(`${API_ENDPOINTS.PROJECT.GET_VIDEO_URLS_BY_USER}?userId=${userId}&PageNumber=${pageNumber}&PageSize=${pageSize}`);
            return response?.data || response;
        } catch (error) {
            console.error('[RenderService] Get video URLs by user failed:', error);
            throw error;
        }
    }
};


/**
 * Convert dataURL to Blob
 * @param dataURL - The data URL string
 * @returns Promise<Blob>
 */
function dataURLToBlob(dataURL: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      // Extract the base64 data from the dataURL
      const base64Data = dataURL.split(',')[1];
      const mimeType = dataURL.split(',')[0].split(':')[1].split(';')[0];
      
      // Convert base64 to binary
      const byteCharacters = atob(base64Data);
      const byteNumbers = new Array(byteCharacters.length);
      
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: mimeType });
      
      resolve(blob);
    } catch (error) {
      reject(error);
    }
  });
}
