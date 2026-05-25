import { create } from 'zustand';
import type { TextureCategory, TextureLibraryItem } from '../features/editors/shared/editorTypes';
import axios from '../api/axiosConfig';

interface TextureState {
    categories: TextureCategory[];
    categoriesLoading: boolean;
    categoriesLoaded: boolean;

    libraryItems: TextureLibraryItem[];
    libraryLoading: boolean;
    selectedCategoryId: number | null;

    allData: TextureLibraryItem[];
    allDataLoading: boolean;

    fetchCategories: () => Promise<void>;
    fetchLibraryByCategory: (categoryId: number) => Promise<void>;
    fetchAllData: (categories: TextureCategory[]) => Promise<void>;
    clearLibrary: () => void;
}

/**
 * NOTE: Our axiosConfig interceptor already returns `response.data`,
 * so `res` below IS the data payload — NOT a raw AxiosResponse.
 */
export const useTextureStore = create<TextureState>((set, get) => ({
    categories: [],
    categoriesLoading: false,
    categoriesLoaded: false,

    libraryItems: [],
    libraryLoading: false,
    selectedCategoryId: null,

    allData: [],
    allDataLoading: false,

    fetchCategories: async () => {
        if (get().categoriesLoaded || get().categoriesLoading) return;
        set({ categoriesLoading: true });
        try {
            const res: any = await axios.get('/TextureMaster/GetAllTextureCategories');
            // res is already response.data (interceptor unwraps).
            // API may return: array directly, { result: [...] }, or { data: [...] }
            const raw = Array.isArray(res) ? res
                : Array.isArray(res?.result) ? res.result
                : Array.isArray(res?.data) ? res.data
                : [];
            const sorted = (raw as TextureCategory[])
                .filter(c => c.isActive)
                .sort((a, b) => a.displayOrder - b.displayOrder);

            set({
                categories: sorted,
                categoriesLoaded: true,
                categoriesLoading: false,
            });

            // Auto-select the first category so textures appear immediately
            if (sorted.length > 0) {
                get().fetchLibraryByCategory(sorted[0].textureCategory_Id);
            }
        } catch (e) {
            console.error('[TextureStore] Failed to fetch categories', e);
            set({ categoriesLoading: false });
        }
    },

    fetchLibraryByCategory: async (categoryId: number) => {
        if (get().selectedCategoryId === categoryId && get().libraryItems.length > 0) return;
        set({ libraryLoading: true, selectedCategoryId: categoryId });
        try {
            const res: any = await axios.get(
                `/TextureMaster/GetAllTextureLibraryByCategory?TextureCategoryId=${categoryId}`
            );
            // Same unwrap logic — res is already the data payload
            const raw = Array.isArray(res) ? res
                : Array.isArray(res?.result) ? res.result
                : Array.isArray(res?.data) ? res.data
                : [];

            if (get().selectedCategoryId !== categoryId) return;

            set({
                libraryItems: (raw as TextureLibraryItem[]).filter(t => t.isActive !== false),
                libraryLoading: false,
            });
        } catch (e) {
            console.error('[TextureStore] Failed to fetch library', e);
            if (get().selectedCategoryId === categoryId) {
                set({ libraryLoading: false, libraryItems: [] });
            }
        }
    },

    fetchAllData: async (categories: TextureCategory[]) => {
        if (categories.length === 0 || get().allData.length > 0 || get().allDataLoading) return;
        set({ allDataLoading: true });
        try {
            const promises = categories.map(c => 
                axios.get(`/TextureMaster/GetAllTextureLibraryByCategory?TextureCategoryId=${c.textureCategory_Id}`)
            );
            const results = await Promise.all(promises);
            let combined: any[] = [];
            results.forEach(res => {
                const resVal = res as any;
                const raw = Array.isArray(resVal) ? resVal
                    : Array.isArray(resVal?.result) ? resVal.result
                    : Array.isArray(resVal?.data) ? resVal.data
                    : [];
                combined = combined.concat(raw);
            });
            set({
                allData: (combined as TextureLibraryItem[]).filter(t => t.isActive !== false),
                allDataLoading: false,
            });
        } catch (e) {
            console.error('[TextureStore] Failed to fetch all libraries', e);
            set({ allDataLoading: false });
        }
    },

    clearLibrary: () => set({ libraryItems: [], selectedCategoryId: null, allData: [] }),
}));
