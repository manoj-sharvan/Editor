import { create } from 'zustand';
import {
    systemNotificationService,
    type SystemNotification,
    type MarkAsReadPayload,
    type MarkAllAsReadPayload,
} from '../services/systemNotificationService';

// ─── State Interface ──────────────────────────────────────────────────────────

interface SystemNotificationState {
    notifications: SystemNotification[];
    isLoading: boolean;
    error: string | null;

    // Computed (derived)
    unreadCount: () => number;

    // Actions
    fetchAll: (userId: number) => Promise<void>;
    markAsRead: (payload: MarkAsReadPayload) => Promise<void>;
    markAllAsRead: (payload: MarkAllAsReadPayload) => Promise<void>;
    reset: () => void;
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useSystemNotificationStore = create<SystemNotificationState>((set, get) => ({
    notifications: [],
    isLoading: false,
    error: null,

    /** Derived: count of unread items from current state — no extra API call needed */
    unreadCount: () => get().notifications.filter((n) => !n.isRead).length,

    /** Load all notifications for the authenticated user */
    fetchAll: async (userId: number) => {
        set({ isLoading: true, error: null });
        try {
            const data = await systemNotificationService.fetchAll(userId);
            set({ notifications: data, isLoading: false });
        } catch (error: any) {
            console.error('[SystemNotificationStore] fetchAll failed:', error);
            set({ isLoading: false, error: error?.message ?? 'Failed to load notifications' });
        }
    },

    /** Optimistically mark one notification as read, then confirm with API */
    markAsRead: async (payload: MarkAsReadPayload) => {
        // Optimistic UI update
        set((state) => ({
            notifications: state.notifications.map((n) =>
                n.notificationId === payload.notificationId ? { ...n, isRead: true } : n
            ),
        }));
        try {
            await systemNotificationService.markAsRead(payload);
        } catch (error: any) {
            console.error('[SystemNotificationStore] markAsRead failed:', error);
            // Revert on failure
            set((state) => ({
                notifications: state.notifications.map((n) =>
                    n.notificationId === payload.notificationId ? { ...n, isRead: false } : n
                ),
            }));
        }
    },

    /** Optimistically mark all notifications as read, then confirm with API */
    markAllAsRead: async (payload: MarkAllAsReadPayload) => {
        // Optimistic UI update
        set((state) => ({
            notifications: state.notifications.map((n) => ({ ...n, isRead: true })),
        }));
        try {
            await systemNotificationService.markAllAsRead(payload);
        } catch (error: any) {
            console.error('[SystemNotificationStore] markAllAsRead failed:', error);
            // Re-fetch to restore correct server state
            await get().fetchAll(payload.userId);
        }
    },

    reset: () => set({ notifications: [], isLoading: false, error: null }),
}));
