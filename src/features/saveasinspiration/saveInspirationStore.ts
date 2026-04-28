import { create } from 'zustand';

interface SaveInspirationStore {
    isSaveInspirationOpen: boolean;
    saveInspirationAreaId: string | null;
    openSaveInspiration: (areaId: string) => void;
    closeSaveInspiration: () => void;
}

export const useSaveInspirationStore = create<SaveInspirationStore>((set) => ({
    isSaveInspirationOpen: false,
    saveInspirationAreaId: null,
    openSaveInspiration: (areaId) => set({ isSaveInspirationOpen: true, saveInspirationAreaId: areaId }),
    closeSaveInspiration: () => set({ isSaveInspirationOpen: false, saveInspirationAreaId: null }),
}));
