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
        REALISTIC_RENDER: '/Project/generate4KRendering',
        GENERATE_4K_VIDEO: '/Project/generate4KVideoRendering',
        GET_VIDEO_URLS_BY_ID: '/Project/getProjectVideoUrlsById',
        GET_VIDEO_URLS_BY_USER: '/Project/getProjectVideoUrlsByUser',
    }
};
