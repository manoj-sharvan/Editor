import axios, { type AxiosInstance, type AxiosError, type InternalAxiosRequestConfig, type AxiosResponse } from 'axios';
import { getCookie, useAuthStore } from '../store/authStore';


// Create an Axios instance with base configuration
const api: AxiosInstance = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL || 'https://api.zlendo.com/v1',
    timeout: 30000,
    withCredentials: true, // Crucial for cross-subdomain cookie synchronization
    headers: {
        'Content-Type': 'application/json',
    },
});

// Request Interceptor: Attach tokens and log requests if necessary
api.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
        const token = getCookie('accessToken') || useAuthStore.getState().accessToken;

        if (token && config.headers) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        return config;
    },
    (error: AxiosError) => {
        console.error('API Request Error:', error);
        return Promise.reject(error);
    }
);

let isRefreshing = false;
let failedQueue: Array<{ resolve: (value?: any) => void; reject: (reason?: any) => void }> = [];

const processQueue = (error: any, token: string | null = null) => {
    failedQueue.forEach((prom) => {
        if (error) {
            prom.reject(error);
        } else {
            prom.resolve(token);
        }
    });

    failedQueue = [];
};

// Response Interceptor: Centralized error handling and flattening response data
api.interceptors.response.use(
    (response: AxiosResponse) => {
        // Directly return the data payload instead of the full Axios response object
        return response.data;
    },
    async (error: AxiosError) => {
        const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

        if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
            if (isRefreshing) {
                return new Promise(function (resolve, reject) {
                    failedQueue.push({ resolve, reject });
                })
                    .then((token) => {
                        originalRequest.headers.Authorization = `Bearer ${token}`;
                        return api(originalRequest);
                    })
                    .catch((err) => Promise.reject(err));
            }

            originalRequest._retry = true;
            isRefreshing = true;

            try {
                // 1. Re-read cookies from the browser IMMEDIATELY before refreshing.
                // This handles cases where another subdomain (like the main app) refreshed 
                // the token while this tab was waiting.
                const freshAccess = getCookie('accessToken');
                const freshRefresh = getCookie('refreshToken');
                const store = useAuthStore.getState();

                if (freshAccess && freshAccess !== store.accessToken) {
                    console.info('[axiosConfig] Token was already refreshed by another tab. Syncing...');
                    store.setTokens(freshAccess, freshRefresh || store.refreshToken || '');
                    originalRequest.headers.Authorization = `Bearer ${freshAccess}`;
                    isRefreshing = false;
                    processQueue(null, freshAccess);
                    return api(originalRequest);
                }

                const refreshToken = freshRefresh || store.refreshToken;
                if (!refreshToken) throw new Error('No refresh token available');

                // 2. Call the refresh API with the latest available refresh token
                const response = await axios.post(`${api.defaults.baseURL}/Login/RefreshToken`,
                    { refreshToken },
                    { withCredentials: true } // Ensure cookies are sent/received
                );
                const newAccessToken = response.data.accessToken;
                const newRefreshToken = response.data.refreshToken || refreshToken;

                useAuthStore.getState().setTokens(newAccessToken, newRefreshToken);
                api.defaults.headers.common['Authorization'] = `Bearer ${newAccessToken}`;
                originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;

                processQueue(null, newAccessToken);
                return api(originalRequest);
            } catch (err) {
                processQueue(err, null);
                useAuthStore.getState().logout();
                return Promise.reject(err);
            } finally {
                isRefreshing = false;
            }
        }

        // Global status code handlers
        if (error.response) {
            console.error(`API Error [${error.response.status}]:`, error.response.data);
            switch (error.response.status) {
                case 401:
                    console.warn('Unauthorized access');
                    // useAuthStore.getState().logout();
                    break;
                case 403:
                    console.warn('Forbidden access');
                    break;
                case 404:
                    console.warn('Resource not found');
                    break;
                case 500:
                    console.error('Internal Server Error. Please contact support.');
                    break;
            }
        } else if (error.request) {
            console.error('API Network Error: No response received from server', error.request);
        } else {
            console.error('API Setup Error:', error.message);
        }

        return Promise.reject(error);
    }
);

export default api;
