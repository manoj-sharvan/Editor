import { create } from 'zustand';
import { type Category, type ModelItem, modelService } from '../services/modelService';
import { useAuthStore } from './authStore';

interface ModelStoreState {
    categories: Category[];
    isCategoriesLoading: boolean;
    allModels: ModelItem[];
    allMyModels: ModelItem[];
    models: ModelItem[];
    isModelsLoading: boolean;
    totalModels: number;

    // Filters & Pagination
    selectedSection: 'global' | 'my';
    selectedCategoryId: string | null;
    searchQuery: string;
    currentPage: number;
    perPage: number;
    sortBy: string;

    // Actions
    loadCategories: () => Promise<void>;
    loadModels: () => Promise<void>;
    setSelectedSection: (section: 'global' | 'my') => void;
    setSelectedCategory: (id: string | null) => void;
    setSearchQuery: (query: string) => void;
    setPage: (page: number) => void;
    setSortBy: (sort: string) => void;
}

export const useModelStore = create<ModelStoreState>((set, get) => ({
    categories: [],
    isCategoriesLoading: false,
    allModels: [],
    allMyModels: [],
    models: [],
    isModelsLoading: false,
    totalModels: 0,

    selectedSection: 'global',
    selectedCategoryId: null,
    searchQuery: '',
    currentPage: 1,
    perPage: 15,
    sortBy: 'default',

    loadCategories: async () => {
        set({ isCategoriesLoading: true });
        try {
            const data = await modelService.fetchCategories();
            set({ categories: data, isCategoriesLoading: false });
        } catch (error) {
            console.error('Failed to fetch categories:', error);
            set({ isCategoriesLoading: false });
        }
    },

    loadModels: async () => {
        const getState = () => get();

        try {
            const {
                selectedSection,
                selectedCategoryId,
                searchQuery,
                currentPage,
                perPage,
                sortBy,
                allModels,
                allMyModels
            } = getState();

            let currentAllModels = selectedSection === 'global' ? allModels : allMyModels;

            if (currentAllModels.length === 0) {
                set({ isModelsLoading: true });
                if (selectedSection === 'global') {
                    currentAllModels = await modelService.fetchModels();
                    set({ allModels: currentAllModels });
                } else {
                    const user = useAuthStore.getState().user;
                    if (user?.userId) {
                        currentAllModels = await modelService.fetchMyModels(user.userId);
                        set({ allMyModels: currentAllModels });
                    } else {
                        set({ models: [], allMyModels: [], totalModels: 0, isModelsLoading: false });
                        return;
                    }
                }
            }

            // Client side filtering
            // Only active asset mappings and valid 3D assets
            let filtered = currentAllModels.filter(m => m.isActive && m.asset3D != null);

            // Filter by selected category (matches main category or any sub category levels)
            if (selectedCategoryId) {
                const searchCatId = Number(selectedCategoryId);
                filtered = filtered.filter(m => 
                    m.mainCategoryId === searchCatId || 
                    m.subCategoryId_I === searchCatId || 
                    m.subCategoryId_II === searchCatId
                );
            }

            // Filter by search query
            if (searchQuery) {
                const lowerQ = searchQuery.toLowerCase();
                filtered = filtered.filter(m => 
                    m.vendorProductName?.toLowerCase().includes(lowerQ) ||
                    m.asset3D?.asset3D_Name?.toLowerCase().includes(lowerQ) ||
                    m.asset3D?.label?.toLowerCase().includes(lowerQ)
                );
            }

            // Placeholder basic sort logic
            if (sortBy === 'name') {
                filtered.sort((a, b) => (a.asset3D?.label || '').localeCompare(b.asset3D?.label || ''));
            }

            // Client side infinite scroll pagination
            const total = filtered.length;
            const endIndex = currentPage * perPage;
            const paginated = filtered.slice(0, endIndex);

            set({ models: paginated, totalModels: total, isModelsLoading: false });
        } catch (error) {
            console.error('Failed to fetch models:', error);
            set({ isModelsLoading: false });
        }
    },

    setSelectedSection: (section) => {
        if (section === 'my') {
            set({
                selectedSection: section,
                currentPage: 1,
                selectedCategoryId: null,
                allMyModels: [],
                models: [],
                isModelsLoading: true,
            });
        } else {
            set({
                selectedSection: section,
                currentPage: 1,
                selectedCategoryId: null,
                models: [],
                isModelsLoading: true,
            });
        }
        get().loadModels();
    },

    setSelectedCategory: (id) => {
        set({ selectedCategoryId: id, currentPage: 1 });
        get().loadModels();
    },

    setSearchQuery: (query) => {
        set({ searchQuery: query, currentPage: 1 });
        get().loadModels();
    },

    setPage: (page) => {
        set({ currentPage: page });
        get().loadModels();
    },

    setSortBy: (sort) => {
        set({ sortBy: sort, currentPage: 1 });
        get().loadModels();
    }
}));
