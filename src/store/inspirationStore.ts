import { create } from 'zustand';
import { inspirationService, type InspirationStyle, type RoomType } from '../services/inspirationService';
import { useAuthStore } from './authStore';

interface InspirationStoreState {
    roomTypes: RoomType[];
    isRoomTypesLoading: boolean;

    allGlobalInspirations: InspirationStyle[];
    allMyInspirations: any[];
    
    // Displayed inspirations (filtered/paginated)
    inspirations: InspirationStyle[];
    isInspirationsLoading: boolean;
    totalInspirations: number;

    // Filters & Pagination
    selectedSection: 'global' | 'my';
    selectedRoomTypeId: number | null;
    targetAreaId: string | null; // The specific area in the scene to apply inspiration to
    searchQuery: string;
    currentPage: number;
    perPage: number;

    // Actions
    loadRoomTypes: () => Promise<void>;
    loadInspirations: () => Promise<void>;
    setSelectedSection: (section: 'global' | 'my') => void;
    setSelectedRoomType: (id: number | null) => void;
    setTargetAreaId: (id: string | null) => void;
    setSearchQuery: (query: string) => void;
    setPage: (page: number) => void;
}

export const useInspirationStore = create<InspirationStoreState>((set, get) => ({
    roomTypes: [],
    isRoomTypesLoading: false,
    
    allGlobalInspirations: [],
    allMyInspirations: [],
    
    inspirations: [],
    isInspirationsLoading: false,
    totalInspirations: 0,

    selectedSection: 'global',
    selectedRoomTypeId: null,
    targetAreaId: null,
    searchQuery: '',
    currentPage: 1,
    perPage: 12,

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
        // Read state FRESH inside the function — not at call time — so we always see
        // the latest selectedSection / allMyInspirations after setSelectedSection clears them.
        const getState = () => get();

        try {
            const {
                selectedSection,
                selectedRoomTypeId,
                searchQuery,
                currentPage,
                perPage,
                allGlobalInspirations,
                allMyInspirations,
            } = getState();

            let activeList: any[] = selectedSection === 'global' ? allGlobalInspirations : allMyInspirations;

            // Fetch from API if the active list is empty
            if (activeList.length === 0) {
                set({ isInspirationsLoading: true });
                if (selectedSection === 'global') {
                    activeList = await inspirationService.fetchGlobalInspirations();
                    set({ allGlobalInspirations: activeList });
                } else {
                    const user = useAuthStore.getState().user;
                    if (user?.userId) {
                        activeList = await inspirationService.fetchMyInspirations(user.userId);
                        set({ allMyInspirations: activeList });
                    } else {
                        set({ inspirations: [], allMyInspirations: [], totalInspirations: 0, isInspirationsLoading: false });
                        return;
                    }
                }
            }

            // isActive filter only for global — user's own designs don't need this gate
            let filtered: any[] = selectedSection === 'global'
                ? activeList.filter(i => i.isActive)
                : [...activeList];

            if (selectedRoomTypeId) {
                filtered = filtered.filter(i =>
                    i.rules?.some((r: any) => r.room_id === selectedRoomTypeId)
                );
            }

            if (searchQuery) {
                const lowerQ = searchQuery.toLowerCase();
                filtered = filtered.filter(i =>
                    i.name?.toLowerCase().includes(lowerQ) ||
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
        // Immediately clear the displayed list + set loading so UI doesn't show stale results
        if (section === 'my') {
            set({
                selectedSection: section,
                currentPage: 1,
                selectedRoomTypeId: null,
                allMyInspirations: [],   // force re-fetch
                inspirations: [],        // clear stale global items immediately
                isInspirationsLoading: true,
            });
        } else {
            set({
                selectedSection: section,
                currentPage: 1,
                selectedRoomTypeId: null,
                inspirations: [],
                isInspirationsLoading: true,
            });
        }
        get().loadInspirations();
    },

    setSelectedRoomType: (id) => {
        set({ selectedRoomTypeId: id, currentPage: 1 });
        get().loadInspirations();
    },

    setTargetAreaId: (id) => {
        set({ targetAreaId: id });
    },

    setSearchQuery: (query) => {
        set({ searchQuery: query, currentPage: 1 });
        get().loadInspirations();
    },

    setPage: (page) => {
        set({ currentPage: page });
        get().loadInspirations();
    }
}));
