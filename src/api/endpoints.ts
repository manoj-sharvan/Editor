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
<<<<<<< HEAD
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
=======
    INSPIRATIONS: {
        GET_ROOM_TYPES: '/RoomMaster/GetActiveRoomType',
        GET_STYLES: '/StyleMaster/GetAllStyleByAdmin',
        GET_GLOBAL: '/Inspiration/GetAllActiveInspirations',
        GET_MY: '/Inspiration/GetMyInspirations',
        APPLY_DYNAMIC: 'RoomInspirations/getDynamicRoomInspiration' // Based on user description
    },
    SUBSCRIPTION: {
        GET_USER_FEATURES: (userId: number) => `/UserSubscription/user-subscriptions/${userId}/features`
    },
    PROJECT: {
        UPLOAD_GALLERY: '/Project/UploadProjectGallery',
        AI_RENDER: '/Project/ProjectImageAIRender',
        REALISTIC_RENDER: '/Project/generate4KRendering'
    },
    BLUEPRINTS: {
        CREATE: '/Project/CreateFloorPlanBluePrint',
        GET_BY_PROJECT: (projectId: string | number) => `/Project/GetAllFloorPlanBluePrintsByProject?ProjectId=${projectId}`,
        GET_ALL: '/Project/GetAllFloorPlanBluePrints',
>>>>>>> b00be3a640f658cd9da6acb8a329899f552a1d13
    }
};
