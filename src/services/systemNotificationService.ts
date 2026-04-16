import api from '../api/axiosConfig';
import { API_ENDPOINTS } from '../api/endpoints';

export interface SystemNotification {
    notificationId: number;
    itemId: number | null;
    description: string;         // The notification body text
    module: string | null;
    action: string;              // The notification title/heading
    userId: number;
    notificationType: string | null; // API returns null — handled gracefully
    isRead: boolean;
    isActive: boolean;
    createdBy: string | null;
    createdOn: string;           // Format: "16-04-2026 07:36 AM"
    updatedBy: string | null;
    updatedOn: string | null;
}

export interface MarkAsReadPayload {
    notificationId: number;
    userId: number;
}

export interface MarkAllAsReadPayload {
    userId: number;
}

export const systemNotificationService = {
    /** Fetch ALL notifications for a user */
    fetchAll: async (userId: number): Promise<SystemNotification[]> => {
        try {
            const response = await api.get<SystemNotification[]>(
                API_ENDPOINTS.NOTIFICATION.GET_ALL(userId)
            );
            return Array.isArray(response) ? response : (response as any).data ?? [];
        } catch (error) {
            throw error;
        }
    },

    fetchUnread: async (userId: number): Promise<SystemNotification[]> => {
        try {
            const response = await api.get<SystemNotification[]>(
                API_ENDPOINTS.NOTIFICATION.GET_UNREAD(userId)
            );
            return Array.isArray(response) ? response : (response as any).data ?? [];
        } catch (error) {
            throw error;
        }
    },

    /** Mark a single notification as read */
    markAsRead: async (payload: MarkAsReadPayload): Promise<void> => {
        try {
            await api.post(API_ENDPOINTS.NOTIFICATION.MARK_AS_READ, payload);
        } catch (error) {
            throw error;
        }
    },

    /** Mark all notifications as read for a user */
    markAllAsRead: async (payload: MarkAllAsReadPayload): Promise<void> => {
        try {
            await api.post(API_ENDPOINTS.NOTIFICATION.MARK_ALL_AS_READ, payload);
        } catch (error) {
            throw error;
        }
    },
};
