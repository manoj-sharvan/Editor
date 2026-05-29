import { create } from 'zustand';
import { useBlueprintStore } from './savefloorplan';
import { useRenderStore } from './renderStore';
import { RenderService } from '../services/renderService';
import { useAuthStore } from './authStore';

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
    hideVideo: boolean;
    
    openGallery: (category?: GalleryCategory, hideVideo?: boolean) => void;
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
    hideVideo: false,

    openGallery: (category = 'all', hideVideo = false) => set({ isOpen: true, selectedCategory: category, selectedItemId: null, hideVideo }),
    closeGallery: () => set({ isOpen: false }),
    setSelectedCategory: (category) => set({ selectedCategory: category, selectedItemId: null }),
    setSelectedItemId: (id) => set({ selectedItemId: id }),
    setItems: (items) => set({ items }),
    setLoading: (loading) => set({ isLoading: loading }),

    fetchAndMapAllItems: async (projectId) => {
        set({ isLoading: true });
        try {
            const userId = useAuthStore.getState().user?.userId;

            // Fetch from stores + video API in parallel
            const videoPromise = userId
                ? RenderService.getProjectVideoUrlsByUser(userId).catch(() => null)
                : Promise.resolve(null);

            await Promise.all([
                useBlueprintStore.getState().fetchProjectBlueprints(projectId),
                useRenderStore.getState().fetchProjectGallery(projectId),
                videoPromise
            ]);

            const blueprints = useBlueprintStore.getState().projectBlueprints;
            const galleryImages = useRenderStore.getState().galleryImages;
            const videoResponse = await videoPromise;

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
                    thumbnailUrl: img.thumbnailUrl || img.imageUrl,
                    category: category,
                    name: img.renderType || 'Render',
                    timestamp: img.createdOn,
                    type: rType === 'video' ? 'video' : 'image',
                    status: img.status,
                    progress: img.progress ?? undefined
                };
            });

            // Map Video Renders to GalleryItems (filter by current project)
            const videoList = videoResponse?.videoUrls || [];
            const videos: GalleryItem[] = videoList
                .filter((vid: any) => Number(vid.projectId) === Number(projectId))
                .map((vid: any) => ({
                    id: `video-${vid.id}`,
                    url: vid.videoUrl || '',
                    thumbnailUrl: vid.thumbnailUrl || vid.videoUrl || '',
                    category: 'video_render' as GalleryCategory,
                    name: vid.projectName || 'Video Render',
                    timestamp: vid.createdOn || vid.updatedOn || '',
                    type: 'video' as const,
                    status: vid.status,
                    progress: vid.progress ?? undefined
                }));

            const combined = [...renders, ...videos, ...floorPlans].sort((a, b) => 
                new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
            );

            set({ items: combined, isLoading: false });
        } catch (error) {
            console.error('[GalleryStore] Failed to sync items:', error);
            set({ isLoading: false });
        }
    }
}));
