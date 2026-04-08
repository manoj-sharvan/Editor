import { create } from 'zustand';

export type NotificationType = 'success' | 'error' | 'warning' | 'info';

interface NotificationState {
    open: boolean;
    message: string;
    type: NotificationType;
    duration: number;
    showNotification: (message: string, type?: NotificationType, duration?: number) => void;
    hideNotification: () => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
    open: false,
    message: '',
    type: 'info',
    duration: 8000,
    showNotification: (message, type = 'info', duration = 8000) => {
        set({ open: true, message, type, duration });
    },
    hideNotification: () => set({ open: false }),
}));
