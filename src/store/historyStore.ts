import type { Project } from '../core/models/Scene';

const MAX_HISTORY = 50;

/**
 * Helper for managing project history.
 * Note: structuredClone is used to ensure deep copies of the project state.
 */
export const historyStore = {
    push: (past: Project[], current: Project): Project[] => {
        try {
            const next = [...past, structuredClone(current)];
            return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
        } catch (e) {
            console.error("History push failed", e);
            return past;
        }
    },

    undo: (past: Project[], current: Project, future: Project[]) => {
        if (past.length === 0) return null;
        try {
            const prev = past[past.length - 1];
            const newFuture = [structuredClone(current), ...future].slice(0, MAX_HISTORY);
            return { project: prev, past: past.slice(0, -1), future: newFuture };
        } catch (e) {
            console.error("Undo failed", e);
            return null;
        }
    },

    redo: (past: Project[], current: Project, future: Project[]) => {
        if (future.length === 0) return null;
        try {
            const [next, ...remainingFuture] = future;
            return {
                project: next,
                past: [...past, structuredClone(current)],
                future: remainingFuture
            };
        } catch (e) {
            console.error("Redo failed", e);
            return null;
        }
    }
};
