import api from '../api/axiosConfig';
import { API_ENDPOINTS } from '../api/endpoints';
import { UnitConverter } from '../core/utils/unitConversion';
import { useAuthStore, type ProjectBasicDetails } from '../store/authStore';

const ENDPOINTS_VASTU = API_ENDPOINTS.VASTU;

export interface VastuCheckPayload {
    userId: number;
    latitude: number;
    longitude: number;
    projectBasicDetails: ProjectBasicDetails;
}

export const checkVastuService = async (payload: VastuCheckPayload): Promise<any> => {
    try {
        const { userId, latitude, longitude, projectBasicDetails } = payload;
        const formData = new FormData();

        // 1. Create a deep copy of project details
        const updatedDetails = { ...projectBasicDetails };

        // 2. Process BuildingLayoutJson: ALWAYS scale to CM (0.1 multiplier)
        try {
            if (updatedDetails.buildingLayoutJson) {
                let rawLayout = JSON.parse(updatedDetails.buildingLayoutJson);
                
                // --- SCHEMA ENFORCEMENT: Wrap raw layer into Project State hierarchy ---
                let projectState: any;
                if (rawLayout.layers && rawLayout.layers['layer-1']) {
                    projectState = rawLayout;
                } else {
                    console.log("[VastuService] Enforcing Project State schema for Backend...");
                    projectState = {
                        unit: rawLayout.unit || 'cm',
                        layers: {
                            'layer-1': rawLayout 
                        },
                        grids: [],
                        selectedLayer: 'layer-1',
                        groups: {},
                        meta: { version: '1.0', lastUpdated: new Date().toISOString() },
                        undoStack: [],
                        redoStack: []
                    };
                }

                const activeLayerData = projectState.layers['layer-1'];

                console.log("[VastuService] Enforcing CM units (scaling by 0.1) for Backend...");
                UnitConverter.processLayer(activeLayerData, 0.1, false);
                
                activeLayerData.unit = 'cm';
                projectState.unit = 'cm';

                // 3. Ensure "Main Door" logic
                const holes = Object.values(activeLayerData.holes || {});
                const hasMainDoor = holes.some((h: any) => 
                    h.is_maindoor === true || 
                    h.name?.toLowerCase().includes('main door')
                );

                if (!hasMainDoor && holes.length > 0) {
                    const firstDoor = holes.find((h: any) => h.type === 'door');
                    if (firstDoor) {
                        (firstDoor as any).is_maindoor = true;
                        (firstDoor as any).name = "Main Door";
                    }
                }

                updatedDetails.buildingLayoutJson = JSON.stringify(projectState);
            }
        } catch (e) {
            console.warn("[VastuService] Layout JSON processing failed", e);
        }

        // 3. Construct RequestBody metadata
        const numericProjectId = (!isNaN(Number(updatedDetails.projectId)) && updatedDetails.projectId !== null) 
            ? Number(updatedDetails.projectId) 
            : 3254;

        const requestBody = {
            ...updatedDetails,
            projectId: numericProjectId,
            latitude: Math.round(Number(latitude || 0)),
            longitude: Math.round(Number(longitude || 0)), // Internal logic uses correct spelling
            userId: Number(userId || 0)
        };

        // --- BACKEND FIELD MAPPING: Use keys discovered in Swagger ---
        formData.append('UserId', userId.toString());
        formData.append('Latitude', Math.round(Number(latitude || 0)).toString());
        formData.append('Longtitude', Math.round(Number(longitude || 0)).toString()); // Note the 't' in Longtitude
        formData.append('RequestBody', JSON.stringify(requestBody)); // Use RequestBody instead of ProjectJson

        console.log("[VastuService] Dispatching Vastu payload:", requestBody);

        const response = await api.post(ENDPOINTS_VASTU.CHECK, formData, {
            headers: {
                'Content-Type': 'multipart/form-data',
                'Authorization': `Bearer ${useAuthStore.getState().accessToken}`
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
