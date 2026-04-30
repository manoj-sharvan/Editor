export const API_ENDPOINTS = {
    MODELS: {
        GET_CATEGORIES: '/CategoryMaster/GetAllCategories',
        GET_MODELS: '/AssetMaster/GetAllActiveAssetMapping?RegionId=0',
        GET_MY_MODELS: (userId: number) => `/AssetMaster/GetAllActiveAssetMapping?userId=${userId}`,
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

    },
    INSPIRATIONS: {
        GET_ROOM_TYPES: '/RoomMaster/GetActiveRoomType',
        GET_STYLES: '/StyleMaster/GetStyleByUser',
        GET_GLOBAL: '/Inspiration/GetAllActiveInspirations',
        GET_MY: (userId: number) => `/StyleMaster/GetStyleByUser?userId=${userId}`,
        APPLY_DYNAMIC: 'RoomInspirations/getDynamicRoomInspiration', // Based on user description
        CREATE_STYLE_BY_USER: '/StyleMaster/CreateStyleByUser',
        GET_STYLE_BY_USER: '/StyleMaster/GetStyleByUser',
    },
    SUBSCRIPTION: {
        GET_USER_FEATURES: (userId: number) => `/UserSubscription/user-subscriptions/${userId}/features`,
        GET_ACTIVE_SUBSCRIPTION: (userId: number) => `/UserSubscription/user-subscriptions/active/${userId}`,
        UPDATE_FEATURE_USAGE: '/UserSubscription/UpdateFeatureUsageCount'
    },
    PROJECT: {
        UPLOAD_GALLERY: '/Project/UploadProjectGallery',
        AI_RENDER: '/Project/ProjectImageAIRender',
        REALISTIC_RENDER: '/Project/generate4KRendering',
        GET_PROJECT_GALLERY: (id: string | number) => `/Project/getProjectGalleryUrlsById?id=${id}`,
        GENERATE_4K_VIDEO: '/Project/generate4KVideoRendering',
        GET_VIDEO_URLS_BY_ID: '/Project/getProjectVideoUrlsById',
        GET_VIDEO_URLS_BY_USER: '/Project/getProjectVideoUrlsByUser',
    },
    BLUEPRINTS: {
        CREATE: '/Project/CreateFloorPlanBluePrint',
        GET_BY_PROJECT: (projectId: string | number) => `/Project/GetAllFloorPlanBluePrintsByProject?ProjectId=${projectId}`,
        GET_ALL: '/Project/GetAllFloorPlanBluePrints',
    },
    NOTIFICATION: {
        GET_UNREAD: (userId: number) => `/Notification/GetUnreadNotifications/${userId}`,
        GET_ALL: (userId: number) => `/Notification/GetAllNotificationsByUserId/${userId}`,
        MARK_AS_READ: '/Notification/MarkNotificationAsRead',
        MARK_ALL_AS_READ: '/Notification/MarkAllNotificationsAsRead',
        GENERATE_4K_VIDEO: '/Project/generate4KVideoRendering',
        GET_VIDEO_URLS_BY_ID: '/Project/getProjectVideoUrlsById',
        GET_VIDEO_URLS_BY_USER: '/Project/getProjectVideoUrlsByUser',
    }
};
