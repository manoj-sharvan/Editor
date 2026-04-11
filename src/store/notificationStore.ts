import { create } from 'zustand';

export type NotificationType = 'success' | 'error' | 'warning' | 'info';

interface NotificationState {
    open: boolean;
    message: string;
    type: NotificationType;
    duration: number;
    actionLabel?: string;
    onAction?: () => void;
    showNotification: (message: string, type?: NotificationType, duration?: number, actionLabel?: string, onAction?: () => void) => void;
    hideNotification: () => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
    open: false,
    message: '',
    type: 'info',
    duration: 8000,
    actionLabel: undefined,
    onAction: undefined,
    showNotification: (message, type = 'info', duration = 8000, actionLabel, onAction) => {
        set({ open: true, message, type, duration, actionLabel, onAction });
    },
    hideNotification: () => set({ open: false, onAction: undefined, actionLabel: undefined }),
}));
