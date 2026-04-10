import { create } from 'zustand';
import { inspirationService, type Inspiration, type InspirationCategory, type RoomType } from '../services/inspirationService';

interface InspirationStoreState {
    categories: InspirationCategory[];
    isCategoriesLoading: boolean;

    roomTypes: RoomType[];
    isRoomTypesLoading: boolean;
    
    allGlobalInspirations: Inspiration[];
    allMyInspirations: Inspiration[];
    
    // Displayed inspirations (filtered/paginated)
    inspirations: Inspiration[];
    isInspirationsLoading: boolean;
    totalInspirations: number;

    // Filters & Pagination
    selectedSection: 'global' | 'my';
    selectedCategoryId: number | null;
    searchQuery: string;
    selectedRoom: string; // "All" or category/room type
    currentPage: number;
    perPage: number;

    // Actions
    loadCategories: () => Promise<void>;
    loadRoomTypes: () => Promise<void>;
    loadInspirations: () => Promise<void>;
    setSelectedSection: (section: 'global' | 'my') => void;
    setSelectedCategory: (id: number | null) => void;
    setSearchQuery: (query: string) => void;
    setSelectedRoom: (room: string) => void;
    setPage: (page: number) => void;
}

export const useInspirationStore = create<InspirationStoreState>((set, get) => ({
    categories: [],
    isCategoriesLoading: false,

    roomTypes: [],
    isRoomTypesLoading: false,
    
    allGlobalInspirations: [],
    allMyInspirations: [],
    
    inspirations: [],
    isInspirationsLoading: false,
    totalInspirations: 0,

    selectedSection: 'global',
    selectedCategoryId: null,
    searchQuery: '',
    selectedRoom: 'All',
    currentPage: 1,
    perPage: 12,

    loadCategories: async () => {
        set({ isCategoriesLoading: true });
        try {
            const data = await inspirationService.fetchCategories();
            set({ categories: data, isCategoriesLoading: false });
        } catch (error) {
            console.error('Failed to fetch inspiration categories:', error);
            set({ isCategoriesLoading: false });
        }
    },

    loadRoomTypes: async () => {
        set({ isRoomTypesLoading: true });
        try {
            const data = await inspirationService.fetchRoomTypes();
            set({ roomTypes: data, isRoomTypesLoading: false });
        } catch (error) {
            console.error('Failed to fetch room types:', error);
            set({ isRoomTypesLoading: false });
        }
    },

    loadInspirations: async () => {
        const { 
            selectedSection, 
            selectedCategoryId, 
            searchQuery, 
            selectedRoom,
            currentPage, 
            perPage, 
            allGlobalInspirations,
            allMyInspirations
        } = get();
        
        try {
            let activeList = selectedSection === 'global' ? allGlobalInspirations : allMyInspirations;
            
            // Initial fetch if empty
            if (activeList.length === 0) {
                set({ isInspirationsLoading: true });
                if (selectedSection === 'global') {
                    activeList = await inspirationService.fetchGlobalInspirations();
                    set({ allGlobalInspirations: activeList });
                } else {
                    activeList = await inspirationService.fetchMyInspirations();
                    set({ allMyInspirations: activeList });
                }
            }

            // Client side filtering
            let filtered = activeList.filter(i => i.isActive);

            if (selectedCategoryId) {
                filtered = filtered.filter(i => i.categoryId === selectedCategoryId);
            }

            if (selectedRoom !== 'All') {
                filtered = filtered.filter(i => i.roomType === selectedRoom);
            }

            if (searchQuery) {
                const lowerQ = searchQuery.toLowerCase();
                filtered = filtered.filter(i => 
                    i.inspirationName?.toLowerCase().includes(lowerQ) ||
                    i.description?.toLowerCase().includes(lowerQ)
                );
            }

            const total = filtered.length;
            const endIndex = currentPage * perPage;
            const paginated = filtered.slice(0, endIndex);

            set({ inspirations: paginated, totalInspirations: total, isInspirationsLoading: false });
        } catch (error) {
            console.error('Failed to load inspirations:', error);
            set({ isInspirationsLoading: false });
        }
    },

    setSelectedSection: (section) => {
        set({ selectedSection: section, currentPage: 1, selectedCategoryId: null });
        get().loadInspirations();
    },

    setSelectedCategory: (id) => {
        set({ selectedCategoryId: id, currentPage: 1 });
        get().loadInspirations();
    },

    setSearchQuery: (query) => {
        set({ searchQuery: query, currentPage: 1 });
        get().loadInspirations();
    },

    setSelectedRoom: (room) => {
        set({ selectedRoom: room, currentPage: 1 });
        get().loadInspirations();
    },

    setPage: (page) => {
        set({ currentPage: page });
        get().loadInspirations();
    }
}));
