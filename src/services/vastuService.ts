import api from '../api/axiosConfig';
import { API_ENDPOINTS } from '../api/endpoints';

const ENDPOINTS_VASTU = API_ENDPOINTS.VASTU;

export interface VastuCheckPayload {
    projectId: number;
    projectName: string;
    projectLocation: string;
    projectTypeId: number;
    constructionTypeId: number;
    projectType: string;
    constructionType: string;
    siteArea: number;
    noOfFloor: number;
    budgetRange: string;
    buildingLayoutJson: string;
    latitude?: number;
    longitude?: number;
    userId?: number;
}

export const checkVastuService = async (payload: VastuCheckPayload): Promise<any> => {
    try {
        const formData = new FormData();

        // Append fields for multipart/form-data
        formData.append('ProjectId', payload.projectId.toString());
        formData.append('UserId', (payload.userId || 0).toString());
        formData.append('Latitude', (payload.latitude || 0).toString());
        formData.append('Longitude', (payload.longitude || 0).toString());
        
        // Construct the RequestBody object that the backend expects as a JSON string
        const requestBody = {
            projectName: payload.projectName,
            projectLocation: payload.projectLocation,
            projectTypeId: payload.projectTypeId,
            constructionTypeId: payload.constructionTypeId,
            projectType: payload.projectType,
            constructionType: payload.constructionType,
            siteArea: payload.siteArea,
            noOfFloor: payload.noOfFloor,
            budgetRange: payload.budgetRange,
            buildingLayoutJson: payload.buildingLayoutJson
        };
        
        formData.append('RequestBody', JSON.stringify(requestBody));

        const response = await api.post(ENDPOINTS_VASTU.CHECK, formData, {
            headers: {
                'Content-Type': 'multipart/form-data',
            },
        });
        
        return response.data;
    } catch (error) {
        console.error('Error in checkVastuService:', error);
        throw error;
    }
};

export const improveVastuService = async (payload: any): Promise<any> => {
    try {
        const response = await api.post(ENDPOINTS_VASTU.IMPROVE, payload);
        return response.data;
    } catch (error) {
        console.error('Error in improveVastuService:', error);
        throw error;
    }
};

const vastuService = {
    checkVastuService,
    improveVastuService,
};

export default vastuService;
