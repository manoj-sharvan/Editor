import api from '../api/axiosConfig';

export const AuthService = {
    /**
     * Fetch basic user details using an authentication token
     * @param userToken - Authentication token (typically a JWT)
     * @returns The user details payload along with access and refresh tokens
     */
    getUserDetailsByToken: async (userToken: string) => {
        const response: any = await api.post('/Login/GetUserDetailsByToken', { userToken });
        // Handle nested response data gracefully if interceptor mapping doesn't fully unwrap it
        return response?.data || response;
    }
};
