import { create } from 'zustand';
import { useBlueprintStore } from './savefloorplan';
import { useRenderStore } from './renderStore';

export type GalleryCategory = 'screenshot' | 'image_render' | 'ai_render' | 'video_render' | 'walkthrough' | 'floor_plan' | 'all';

export interface GalleryItem {
    id: string;
    url: string;
    thumbnailUrl: string;
    category: GalleryCategory;
    name: string;
    timestamp: string;
    resolution?: string;
    room?: string;
    type: 'image' | 'video';
    status?: string;
    progress?: number;
}

interface GalleryStore {
    isOpen: boolean;
    selectedCategory: GalleryCategory;
    selectedItemId: string | null;
    items: GalleryItem[];
    isLoading: boolean;
    
    openGallery: (category?: GalleryCategory) => void;
    closeGallery: () => void;
    setSelectedCategory: (category: GalleryCategory) => void;
    setSelectedItemId: (id: string | null) => void;
    setItems: (items: GalleryItem[]) => void;
    setLoading: (loading: boolean) => void;
    fetchAndMapAllItems: (projectId: string | number) => Promise<void>;
}

export const useGalleryStore = create<GalleryStore>((set) => ({
    isOpen: false,
    selectedCategory: 'all',
    selectedItemId: null,
    items: [],
    isLoading: false,

    openGallery: (category = 'all') => set({ isOpen: true, selectedCategory: category, selectedItemId: null }),
    closeGallery: () => set({ isOpen: false }),
    setSelectedCategory: (category) => set({ selectedCategory: category, selectedItemId: null }),
    setSelectedItemId: (id) => set({ selectedItemId: id }),
    setItems: (items) => set({ items }),
    setLoading: (loading) => set({ isLoading: loading }),

    fetchAndMapAllItems: async (projectId) => {
        set({ isLoading: true });
        try {
            // Fetch from both stores in parallel
            await Promise.all([
                useBlueprintStore.getState().fetchProjectBlueprints(projectId),
                useRenderStore.getState().fetchProjectGallery(projectId)
            ]);

            const blueprints = useBlueprintStore.getState().projectBlueprints;
            const galleryImages = useRenderStore.getState().galleryImages;

            // Map Blueprints to GalleryItems
            const floorPlans: GalleryItem[] = blueprints.map(bp => ({
                id: `fp-${bp.id}`,
                url: bp.imageUrl,
                thumbnailUrl: bp.imageUrl,
                category: 'floor_plan',
                name: bp.bluePrintName || 'Floor Plan',
                timestamp: bp.createdOn,
                type: 'image'
            }));

            // Map Renders/Screenshots to GalleryItems
            const renders: GalleryItem[] = galleryImages.map(img => {
                let category: GalleryCategory = 'image_render';
                
                // Map API renderType to our GalleryCategory
                const rType = img.renderType?.toLowerCase();
                if (rType === 'screenshot') category = 'screenshot';
                else if (rType === 'realistic' ) category = 'image_render';
                else if (rType === 'nightconversion') category = 'ai_render';
                else if (rType === 'walkthrough') category = 'walkthrough';
                else if (rType === 'video') category = 'video_render';

                return {
                    id: `render-${img.id}`,
                    url: img.imageUrl,
                    thumbnailUrl: img.imageUrl,
                    category: category,
                    name: img.renderType || 'Render',
                    timestamp: img.createdOn,
                    type: rType === 'video' ? 'video' : 'image',
                    status: img.status,
                    progress: img.progress ?? undefined
                };
            });

            const combined = [...renders, ...floorPlans].sort((a, b) => 
                new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
            );

            set({ items: combined, isLoading: false });
        } catch (error) {
            console.error('[GalleryStore] Failed to sync items:', error);
            set({ isLoading: false });
        }
    }
}));
