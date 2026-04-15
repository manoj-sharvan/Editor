import { create } from 'zustand';

interface VastuStore {
    data: any | null;
    loading: boolean;
    error: string | null;
    vastuReportOpen: boolean;
    setData: (data: any) => void;
    setLoading: (loading: boolean) => void;
    setError: (error: string | null) => void;
    clearData: () => void;
    setVastuReportOpen: (open: boolean) => void;
}

export const useVastuStore = create<VastuStore>((set) => ({
    data: null,
    loading: false,
    error: null,
    vastuReportOpen: false,
    setData: (data) => set({ data, loading: false, error: null }),
    setLoading: (loading) => set({ loading }),
    setError: (error) => set({ error, loading: false }),
    clearData: () => set({ data: null, error: null, loading: false }),
    setVastuReportOpen: (open) => set({ vastuReportOpen: open }),
}));
