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
    }
};
