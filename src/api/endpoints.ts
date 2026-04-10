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
        GET_CATEGORIES: '/Inspiration/GetAllCategories',
        GET_GLOBAL: '/Inspiration/GetAllActiveInspirations',
        GET_MY: '/Inspiration/GetMyInspirations',
        GET_ROOM_TYPES: '/Inspiration/GetAllRoomTypes',
    }
};
