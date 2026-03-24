import axios, { type AxiosInstance, type AxiosError, type InternalAxiosRequestConfig, type AxiosResponse } from 'axios';


const localToken = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJodHRwOi8vc2NoZW1hcy54bWxzb2FwLm9yZy93cy8yMDA1LzA1L2lkZW50aXR5L2NsYWltcy9uYW1lIjoiSmlubyB4IiwiaHR0cDovL3NjaGVtYXMueG1sc29hcC5vcmcvd3MvMjAwNS8wNS9pZGVudGl0eS9jbGFpbXMvZW1haWxhZGRyZXNzIjoiYXJhMTEwNWRoYW5hQGdtYWlsLmNvbSIsImh0dHA6Ly9zY2hlbWFzLm1pY3Jvc29mdC5jb20vd3MvMjAwOC8wNi9pZGVudGl0eS9jbGFpbXMvcm9sZSI6IlVzZXIiLCJqdGkiOiIzNTI4ZDFjMC1mMzgxLTQ2NTItYjcyZC1kZmE0Y2E5Yjk5NjUiLCJpYXQiOjE3NzQzMjc4NTcsIm5iZiI6MTc3NDMyNzg1NywiZXhwIjoxNzc0MzMxNDU3LCJpc3MiOiJodHRwczovLzIxNi40OC4xODIuMjQ6NDA1MSIsImF1ZCI6Imh0dHBzOi8vMjE2LjQ4LjE4Mi4yNDo0MDUyIn0.Lxeu4ZghMFO1hztDt39X_M-kSLo-LRAEAtMc31Yr0HQ";

// Create an Axios instance with base configuration
const api: AxiosInstance = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL || 'https://api.zlendo.com/v1',
    timeout: 30000,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Request Interceptor: Attach tokens and log requests if necessary
api.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
        // e.g. Retrieve token from local storage or Zustand store securely
        const token = localStorage.getItem('authToken') || localToken;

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

// Response Interceptor: Centralized error handling and flattening response data
api.interceptors.response.use(
    (response: AxiosResponse) => {
        // Directly return the data payload instead of the full Axios response object
        return response.data;
    },
    (error: AxiosError) => {

        // Handle server-side errors
        if (error.response) {
            console.error(`API Error [${error.response.status}]:`, error.response.data);

            // Global status code handlers
            switch (error.response.status) {
                case 401:
                    console.warn('Unauthorized access - Attempting to refresh token or redirect');
                    // e.g. useUIStore.getState().logout() or similar action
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
                default:
                    console.error('An unexpected API error occurred.');
            }
        }
        // Handle network errors (no response received)
        else if (error.request) {
            console.error('API Network Error: No response received from server', error.request);
        }
        // Handle setup errors
        else {
            console.error('API Setup Error:', error.message);
        }

        return Promise.reject(error);
    }
);

export default api;
