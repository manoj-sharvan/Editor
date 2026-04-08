import api from '../api/axiosConfig';

export const ProjectService = {
    /**
     * Fetch project details by design/project ID
     * @param designId - The identifier for the project
     * @returns The project details setup required for editor initialization
     */
    getProjectDetails: async (designId: string) => {
        const response: any = await api.get(`/project/${designId}`);
        return response?.data || response;
    },
    saveProject: async (project: any) => {
        const response: any = await api.post(`/project/save`, project);
        return response?.data || response;
    }
};
