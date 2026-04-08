import { create } from 'zustand';

export type RenderType = 'REALISTIC' | 'AI';
export type RenderStatus = 'IDLE' | 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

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
    isRendering: boolean;
    currentJobId: string | null;

    addJob: (job: RenderJob) => void;
    updateJobStatus: (id: string, status: RenderStatus, progress?: number) => void;
    setIsRendering: (v: boolean) => void;
    setCurrentJobId: (id: string | null) => void;
}

/**
 * renderStore.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Global state management for rendering sessions and history.
 */
export const useRenderStore = create<RenderStore>((set) => ({
    jobs: [],
    isRendering: false,
    currentJobId: null,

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
    setCurrentJobId: (id) => set({ currentJobId: id })
}));
