/**
 * useLensManagement.ts
 * ---------------------------------------------------------------------------
 * CRUD operations for camera lenses stored in the uiStore's cameraStudio
 * slice. All mutations go through Zustand setters so the rest of the UI
 * reacts automatically.
 *
 * Total video duration is capped at MAX_VIDEO_DURATION (30 s). When adding
 * or updating a lens would exceed the cap, the lens duration is clamped.
 */

import { useCallback } from 'react';
import { useUIStore } from '../../../store/uiStore';
import type { Lens } from '../types/cameraTypes';
import { MAX_VIDEO_DURATION } from '../utils/cameraConstants';

export interface LensManagementActions {
  addLens: (lens: Lens) => void;
  deleteLens: (id: string) => void;
  updateLens: (id: string, changes: Partial<Lens>) => void;
  reorderLenses: (fromIndex: number, toIndex: number) => void;
  updateLensFOV: (id: string, fov: number) => void;
  updateLensHeight: (id: string, startHeight: number, endHeight: number) => void;
  updateLensDuration: (id: string, duration: number) => void;
  updateLensRotation: (id: string, rotation: number) => void;
  updateLensPitch: (id: string, pitch: number) => void;
  updateLensPath: (id: string, path: any) => void;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Sum of durations of all lenses, optionally excluding one by id. */
function totalDurationExcluding(lenses: Lens[], excludeId?: string): number {
  return lenses.reduce(
    (sum, l) => sum + (l.id === excludeId ? 0 : l.duration),
    0,
  );
}

/** Clamp a lens duration so the total sequence stays within MAX_VIDEO_DURATION. */
function clampDuration(desired: number, othersDuration: number): number {
  const remaining = Math.max(0, MAX_VIDEO_DURATION - othersDuration);
  return Math.max(0.1, Math.min(desired, remaining)); // at least 0.1 s
}

// ── Hook ────────────────────────────────────────────────────────────────────

export function useLensManagement(): LensManagementActions {
  // Zustand setters (stable refs — safe to use without selector deps).
  const setLenses = useUIStore(s => s.setCameraStudioLenses);
  const setSelectedLens = useUIStore(s => s.setCameraStudioSelectedLens);

  // ── Add ───────────────────────────────────────────────────────────────

  const addLens = useCallback(
    (lens: Lens) => {
      const { lenses } = useUIStore.getState().cameraStudio;
      const othersDuration = totalDurationExcluding(lenses);

      if (othersDuration >= MAX_VIDEO_DURATION) {
        // Already at the cap — cannot add.
        return;
      }

      const clampedDuration = clampDuration(lens.duration, othersDuration);
      const newLens: Lens = { ...lens, duration: clampedDuration } as Lens;

      setLenses([...lenses, newLens]);
      setSelectedLens(newLens.id);
    },
    [setLenses, setSelectedLens],
  );

  // ── Delete ────────────────────────────────────────────────────────────

  const deleteLens = useCallback(
    (id: string) => {
      const { lenses, selectedLensId } = useUIStore.getState().cameraStudio;
      const next = lenses.filter(l => l.id !== id);
      setLenses(next);

      if (selectedLensId === id) {
        setSelectedLens(null);
      }
    },
    [setLenses, setSelectedLens],
  );

  // ── Partial update ────────────────────────────────────────────────────

  const updateLens = useCallback(
    (id: string, changes: Partial<Lens>) => {
      const { lenses } = useUIStore.getState().cameraStudio;
      const next = lenses.map(l => {
        if (l.id !== id) return l;

        // If the caller is changing duration, enforce the cap.
        if (changes.duration !== undefined) {
          const othersDuration = totalDurationExcluding(lenses, id);
          changes = {
            ...changes,
            duration: clampDuration(changes.duration, othersDuration),
          };
        }

        return { ...l, ...changes } as Lens;
      });
      setLenses(next);
    },
    [setLenses],
  );

  // ── Reorder (drag-and-drop) ───────────────────────────────────────────

  const reorderLenses = useCallback(
    (fromIndex: number, toIndex: number) => {
      const { lenses } = useUIStore.getState().cameraStudio;
      if (
        fromIndex < 0 ||
        fromIndex >= lenses.length ||
        toIndex < 0 ||
        toIndex >= lenses.length ||
        fromIndex === toIndex
      ) {
        return;
      }

      const next = [...lenses];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      setLenses(next);
    },
    [setLenses],
  );

  // ── Convenience shortcuts ─────────────────────────────────────────────

  const updateLensFOV = useCallback(
    (id: string, fov: number) => updateLens(id, { fov }),
    [updateLens],
  );

  const updateLensHeight = useCallback(
    (id: string, startHeight: number, endHeight: number) =>
      updateLens(id, { startHeight, endHeight } as Partial<Lens>),
    [updateLens],
  );

  const updateLensDuration = useCallback(
    (id: string, duration: number) => {
      const { lenses } = useUIStore.getState().cameraStudio;
      const othersDuration = totalDurationExcluding(lenses, id);
      const clamped = clampDuration(duration, othersDuration);
      updateLens(id, { duration: clamped });
    },
    [updateLens],
  );

  const updateLensRotation = useCallback(
    (id: string, rotation: number) =>
      updateLens(id, { rotation } as Partial<Lens>),
    [updateLens],
  );

  const updateLensPitch = useCallback(
    (id: string, pitch: number) =>
      updateLens(id, { pitch } as Partial<Lens>),
    [updateLens],
  );

  const updateLensPath = useCallback(
    (id: string, path: any) => {
      const { lenses } = useUIStore.getState().cameraStudio;
      const next = lenses.map(l => {
        if (l.id !== id) return l;
        return { ...l, path } as Lens;
      });
      setLenses(next);
    },
    [setLenses],
  );

  return {
    addLens,
    deleteLens,
    updateLens,
    reorderLenses,
    updateLensFOV,
    updateLensHeight,
    updateLensDuration,
    updateLensRotation,
    updateLensPitch,
    updateLensPath,
  };
}
