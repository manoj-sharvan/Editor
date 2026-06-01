import { create } from 'zustand';
import { RenderService } from '../services/renderService';

export type RenderType = 'REALISTIC' | 'AI';
export type RenderStatus = 'IDLE' | 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface GalleryImage {
    id: number;
    projectId: number;
    imageUrl: string;
    thumbnailUrl?: string | null;
    renderType: string;
    status: string;
    statusMessage: string;
    progress: number | null;
    createdOn: string;
    projectName: string;
}

export interface GalleryResponse {
    id: number;
    imageUrls: GalleryImage[];
    totalCount: number;
}

interface RenderJob {
    id: string;
    type: RenderType;
    status: RenderStatus;
    thumbnail?: string;
    progress: number;
    createdAt: string;
}

interface RenderStore {
    jobs: RenderJob[];
    galleryImages: GalleryImage[];
    isRendering: boolean;
    currentJobId: string | null;
    galleryLoading: boolean;

    addJob: (job: RenderJob) => void;
    updateJobStatus: (id: string, status: RenderStatus, progress?: number) => void;
    setIsRendering: (v: boolean) => void;
    setCurrentJobId: (id: string | null) => void;
    fetchProjectGallery: (projectId: string | number) => Promise<void>;
}

/**
 * renderStore.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Global state management for rendering sessions and history.
 */
export const useRenderStore = create<RenderStore>((set) => ({
    jobs: [],
    galleryImages: [],
    isRendering: false,
    currentJobId: null,
    galleryLoading: false,

    addJob: (job) => set((s) => ({ 
        jobs: [job, ...s.jobs],
        isRendering: true,
        currentJobId: job.id
    })),

    updateJobStatus: (id, status, progress) => set((s) => ({
        jobs: s.jobs.map(j => j.id === id ? { ...j, status, progress: progress ?? j.progress } : j),
        isRendering: status === 'COMPLETED' || status === 'FAILED' ? false : s.isRendering
    })),

    setIsRendering: (v) => set({ isRendering: v }),
    setCurrentJobId: (id) => set({ currentJobId: id }),

    fetchProjectGallery: async (projectId) => {
        set({ galleryLoading: true });
        try {
            const response = await RenderService.getProjectGallery(projectId);
            // Handle both response object with imageUrls or raw array
            const images = response?.imageUrls || (Array.isArray(response) ? response : []);
            set({ galleryImages: images, galleryLoading: false });
        } catch (error) {
            console.error('[RenderStore] Fetch Gallery failed:', error);
            set({ galleryLoading: false });
        }
    }
}));
