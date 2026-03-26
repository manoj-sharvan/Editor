import { create } from 'zustand';
import { type Category, type ModelItem, modelService } from '../services/modelService';

interface ModelStoreState {
    categories: Category[];
    isCategoriesLoading: boolean;
    allModels: ModelItem[];
    models: ModelItem[];
    isModelsLoading: boolean;
    totalModels: number;

    // Filters & Pagination
    selectedCategoryId: string | null;
    searchQuery: string;
    currentPage: number;
    perPage: number;
    sortBy: string;

    // Actions
    loadCategories: () => Promise<void>;
    loadModels: () => Promise<void>;
    setSelectedCategory: (id: string | null) => void;
    setSearchQuery: (query: string) => void;
    setPage: (page: number) => void;
    setSortBy: (sort: string) => void;
}

export const useModelStore = create<ModelStoreState>((set, get) => ({
    categories: [],
    isCategoriesLoading: false,
    allModels: [],
    models: [],
    isModelsLoading: false,
    totalModels: 0,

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
        const { selectedCategoryId, searchQuery, currentPage, perPage, sortBy, allModels } = get();
        
        try {
            let currentAllModels = allModels;
            if (currentAllModels.length === 0) {
                set({ isModelsLoading: true });
                currentAllModels = await modelService.fetchModels();
                set({ allModels: currentAllModels });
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
