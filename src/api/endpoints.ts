export const API_ENDPOINTS = {
    MODELS: {
        GET_CATEGORIES: '/CategoryMaster/GetAllCategories',
        GET_MODELS: '/AssetMaster/GetAllActiveAssetMapping',
    },
    // Add other module endpoints here
    AUTH: {
        LOGIN: '/auth/login',
        LOGOUT: '/auth/logout',
    },
    CostEstimation: {
        GET_COST_ESTIMATION: "/Project/getCostEstimation",
        GET_DYNAMIC_COST_ESTIMATION: "/Project/getDynamicCostEstimation",
        GET_ROOM_COST_BY_ESTIMATION: "/CostEstimation/getRoomCostByEstimateId",
        GET_DYNAMIC_COST_FOR_BUSINESS: "/CostEstimation/getDynamicCostForBusiness",
        UPDATE_ROOM_COST_BY_ID: "/CostEstimation/updateRoomCostById",
        GENERATE_ADVANCED_REPORT: "/CostEstimation/generate-advanced-report",
        GET_PROJECT_HISTORY: "/Project/projectHistory",
        GET_VERSION_DETAILS: "/Project/versionDetails",
        REPORT_PREVIEW: "/CostEstimation/report/preview",
    },
    VASTU: {
        CHECK: "/Vastu/vastu-analyze",
        IMPROVE: "/Vastu/vastu-improve",
    }
};
