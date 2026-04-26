// --- Types ---
export interface RoomData {
    id: string;
    name: string;
    type: string;
    area_sqm: number | string;
    true_direction: string;
    placement_status: string;
    vastu_compliance?: Record<string, any>;
    recommendations?: string[];
    geometry?: {
        points: string;
        cx: number;
        cy: number;
    };
    element?: string;
}

export interface VastuReportData {
    input_summary: {
        project_name: string;
        project_location: string;
        total_rooms: number;
        total_area_sqm: number;
        floors: number;
        coordinates: { latitude: number; longitude: number };
        directionangle?: number;
    };
    vastu_scores: {
        final_score: number;
        rating: string;
        entrance_score?: number;
        placement_score?: number;
        element_score?: number;
    };
    rooms_analysis: RoomData[];
    elemental_balance: any;
    recommendations: string[];
    summary: any;
}

// --- Constants ---
export const VASTU_COLORS = {
    teal: '#00A99D',
    tealDark: '#013237',
    ideal: '#10b981',
    good: '#3b82f6',
    warning: '#f59e0b',
    error: '#ef4444',
    neutral: '#94a3b8',
    water: '#0ea5e9',
    fire: '#f43f5e',
    earth: '#d97706',
    air: '#22c55e',
    space: '#8b5cf6',
    background: '#f8fafc',
    paper: '#ffffff',
    text: '#1e293b',
    textSecondary: '#64748b',
    border: '#e2e8f0',
};

export const VASTU_THEME = {
    ...VASTU_COLORS,
    primary: VASTU_COLORS.teal,
    success: VASTU_COLORS.ideal,
    successBg: '#d1fae5',
    warningBg: '#fef3c7',
    errorBg: '#fee2e2',
    headerBg: `linear-gradient(90deg, #0f172a 0%, ${VASTU_COLORS.teal} 100%)`,
};

export const ELEMENT_COLORS: Record<string, string> = {
    Earth: VASTU_COLORS.earth,
    Water: VASTU_COLORS.water,
    Fire: VASTU_COLORS.fire,
    Air: VASTU_COLORS.air,
    Space: VASTU_COLORS.space,
};

// --- Helper Functions ---

/**
 * Returns a color based on the score value.
 */
export const getScoreColor = (score: number) => {
    if (score >= 80) return VASTU_THEME.success;
    if (score >= 50) return VASTU_THEME.warning;
    return VASTU_THEME.error;
};

/**
 * Returns UI styles for a given placement status.
 */
export const getStatusStyle = (status: string) => {
    switch (status?.toLowerCase()) {
        case 'ideal': return { bg: VASTU_THEME.successBg, color: VASTU_THEME.success, label: 'Ideal' };
        case 'good': return { bg: '#eff6ff', color: '#2563eb', label: 'Good' }; 
        case 'neutral': return { bg: '#f1f5f9', color: VASTU_THEME.neutral, label: 'Neutral' };
        case 'avoid': return { bg: VASTU_THEME.errorBg, color: VASTU_THEME.error, label: 'Avoid' };
        default: return { bg: '#f1f5f9', color: VASTU_THEME.neutral, label: status || 'Unknown' };
    }
};

/**
 * Returns an emoji symbol for a room type.
 */
export const getRoomSymbol = (type: string) => {
    const t = (type || '').toLowerCase();
    if (t.includes('living')) return '🛋️';
    if (t.includes('bedroom')) return '🛏️';
    if (t.includes('kitchen')) return '🍳';
    if (t.includes('bathroom') || t.includes('toilet')) return '🚽';
    if (t.includes('pooja')) return '🕉️';
    if (t.includes('parking')) return '🚗';
    if (t.includes('stairs')) return '⇅';
    return '🏠';
};

/**
 * Returns an emoji symbol for an element.
 */
export const getElementSymbol = (element: string) => {
    const e = (element || '').toLowerCase();
    if (e.includes('water')) return '💧';
    if (e.includes('fire')) return '🔥';
    if (e.includes('earth')) return '🟫';
    if (e.includes('air')) return '🌬️';
    if (e.includes('space')) return '◎';
    return '✨';
};

/**
 * Returns the rotation angle for a cardinal direction.
 */
export const getDirectionRotation = (direction: string) => {
    switch (direction?.toLowerCase()) {
        case 'north': return 0;
        case 'northeast': return 45;
        case 'east': return 90;
        case 'southeast': return 135;
        case 'south': return 180;
        case 'southwest': return 225;
        case 'west': return 270;
        case 'northwest': return 315;
        default: return 0;
    }
};

/**
 * Calculates the bounding box of a list of rooms.
 */
export const getBoundingBox = (rooms: any[]) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    rooms.forEach(room => {
        const pointsStr = room.geometry?.points || room.points || "";
        if (!pointsStr) return;
        
        const points = pointsStr.split(/[\s,]+/).map(Number);
        for (let i = 0; i < points.length; i += 2) {
            const x = points[i], y = points[i+1];
            if (!isNaN(x) && !isNaN(y)) {
                minX = Math.min(minX, x); minY = Math.min(minY, y);
                maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
            }
        }
    });

    if (minX === Infinity) return { x: 0, y: 0, w: 100, h: 100, cx: 50, cy: 50 };
    return { 
        x: minX, 
        y: minY, 
        w: maxX - minX, 
        h: maxY - minY, 
        cx: (minX + maxX) / 2, 
        cy: (minY + maxY) / 2 
    };
};

/**
 * Normalizes a layer object, handling both standard and nested structures.
 */
export const getNormalizedLayer = (activeLayer: any): any => {
    if (!activeLayer) return null;
    if (activeLayer.layers && activeLayer.selectedLayer) {
        return activeLayer.layers[activeLayer.selectedLayer] || activeLayer;
    }
    if (activeLayer.layers) {
        const firstKey = Object.keys(activeLayer.layers)[0];
        return activeLayer.layers[firstKey] || activeLayer;
    }
    return activeLayer;
};

/**
 * Extracts VastuReportData from an API response, handling various nesting levels and stringified JSON.
 */
export const extractVastuData = (response: any): VastuReportData | null => {
    if (!response) return null;
    
    // 1. Recursive check for 'json' field (often contains stringified payload)
    const getDeepJson = (obj: any): any => {
        if (!obj || typeof obj !== 'object') return null;
        if (obj.json) {
            const parsed = typeof obj.json === 'string' ? JSON.parse(obj.json) : obj.json;
            return parsed;
        }
        for (const key in obj) {
            const found = getDeepJson(obj[key]);
            if (found) return found;
        }
        return null;
    };

    const payload = getDeepJson(response) || response;

    // 2. Multi-level candidate search
    const findInData = (obj: any, keys: string[]): any => {
        let current = obj;
        for (const key of keys) {
            if (current && typeof current === 'object' && key in current) {
                current = current[key];
            } else {
                return undefined;
            }
        }
        return current;
    };

    const candidates = [
        findInData(payload, ['data', 'data', 'data']),
        findInData(payload, ['data', 'data']),
        findInData(payload, ['data']),
        payload
    ];

    for (const data of candidates) {
        if (data && (data.vastu_scores || data.rooms_analysis || data.vastu_id || data['vastu id'])) {
            // Normalize 'vastu id' to 'vastu_id' if needed
            if (data['vastu id'] && !data.vastu_id) data.vastu_id = data['vastu id'];
            return data as VastuReportData;
        }
    }

    return null;
};

/**
 * Hook for Vastu analysis logic.
 */
import { useVastuStore } from '../../store/vastuStore';
import { useNotificationStore } from '../../store/notificationStore';
import vastuService, { type VastuCheckPayload } from '../../services/vastuService';

export const useVastuAnalysis = () => {
    const { data, loading, setData, setLoading, setError } = useVastuStore();
    const showNotification = useNotificationStore(s => s.showNotification);

    const runAnalysis = async (userId: number, projectDetails: any) => {
        if (!projectDetails) return;
        setLoading(true);
        try {
            const payload: VastuCheckPayload = {
                userId,
                latitude: Math.round(parseFloat(projectDetails.latitude || projectDetails.Latitude) || 12.9716),
                longitude: Math.round(parseFloat(projectDetails.longitude || projectDetails.Longitude) || 77.5946),
                projectBasicDetails: {
                    ...projectDetails,
                    buildingLayoutJson: typeof projectDetails.buildingLayoutJson === 'string' 
                        ? projectDetails.buildingLayoutJson 
                        : JSON.stringify(projectDetails.buildingLayoutJson),
                } as any
            };
            
            const response = await vastuService.checkVastuService(payload);
            const extracted = extractVastuData(response);

            if (extracted) {
                setData(extracted);
                showNotification("Vastu analysis complete!", "success");
                return extracted;
            } else {
                throw new Error("Analysis completed, but the report structure is unrecognized.");
            }
        } catch (error: any) {
            const msg = error?.message || 'Failed to analyze floor plan';
            setError(msg);
            
            const isQuotaError = msg.toLowerCase().includes('quota') || 
                               msg.toLowerCase().includes('limit') || 
                               error?.response?.status === 429;

            if (isQuotaError) {
                showNotification("vastu analysis limit reached for your current plan.", 'warning');
            } else {
                showNotification(msg, 'error');
            }
            return null;
        } finally {
            setLoading(false);
        }
    };

    return { data, loading, runAnalysis };
};

/**
 * Enriches analytical room data with physical geometry from a scene layer.
 */
export const getEnrichedRooms = (analyticalRooms: any[], floorPlanData: any): RoomData[] => {
    const layer = getNormalizedLayer(floorPlanData);
    if (!layer || !layer.areas) return analyticalRooms;

    const areas = Object.values(layer.areas) as any[];
    return areas.map((area: any) => {
        const analyticalRoom = analyticalRooms.find((r: any) => 
            (r.id === area.id) || 
            (r.name?.toLowerCase() === area.name?.toLowerCase()) ||
            (r.type?.toLowerCase() === area.room_type?.toLowerCase())
        );
        
        const vIds = area.vertices || [];
        const points = vIds.map((vId: string) => {
            const v = layer.vertices?.[vId];
            return v ? `${v.x},${v.y}` : null;
        }).filter(Boolean).join(' ');

        let sumX = 0, sumY = 0, count = 0;
        vIds.forEach((vId: string) => {
            const v = layer.vertices?.[vId];
            if (v) { sumX += v.x; sumY += v.y; count++; }
        });

        return {
            ...analyticalRoom,
            id: area.id,
            name: area.name || area.room_type || analyticalRoom?.name || 'Space',
            type: area.room_type || analyticalRoom?.type || 'Space',
            area_sqm: area.area?.toFixed(2) || analyticalRoom?.area_sqm || '0',
            true_direction: analyticalRoom?.true_direction || 'North',
            placement_status: analyticalRoom?.placement_status || 'Neutral',
            geometry: {
                points,
                cx: sumX / (count || 1),
                cy: sumY / (count || 1)
            }
        };
    });
};

/**
 * Calculates counts of rooms per status.
 */
export const getStatusCounts = (rooms: RoomData[]) => {
    return rooms.reduce((acc, r) => {
        const s = r.placement_status;
        if (s === 'Ideal') acc.ideal++;
        else if (s === 'Good') acc.good++;
        else if (s === 'Avoid') acc.avoid++;
        else acc.neutral++;
        return acc;
    }, { ideal: 0, good: 0, avoid: 0, neutral: 0 });
};
