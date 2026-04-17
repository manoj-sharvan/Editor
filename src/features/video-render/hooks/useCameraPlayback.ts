/**
 * useCameraPlayback.ts
 * ---------------------------------------------------------------------------
 * RAF-based animation loop for playing back camera lens paths.
 *
 * On each frame the hook:
 *   1. Calculates elapsed wall-clock time -> normalized t.
 *   2. Calls getCameraStateAtT() to interpolate the camera along the lens
 *      sequence.
 *   3. Pushes the resulting camera state to the 3D render worker via
 *      RenderWorkerManager.updateCameraStudioState().
 *   4. Writes currentTime + currentCameraState into uiStore so the UI
 *      (timeline scrubber, 3D preview indicator, etc.) stays in sync.
 *
 * All mutable state used inside the RAF callback is kept in refs so the
 * animation loop never triggers React re-renders.
 */

import { useRef, useCallback, useEffect, useState } from 'react';
import { useUIStore } from '../../../store/uiStore';
import type { CameraState } from '../types/cameraTypes';
import { getCameraStateAtT, getTotalDuration } from '../utils/cameraPathUtils';
import { RenderWorkerManager } from '../../../renderer/3d/core/RenderWorkerManager';
import { getEditor2DWorker } from '../../../renderer/2d/canvas/editor2dWorkerRef';
import { CANVAS_TO_WORLD_SCALE } from '../utils/cameraConstants';

export interface CameraPlaybackControls {
  play: () => void;
  pause: () => void;
  reset: () => void;
  scrubTo: (normalizedT: number) => void;
  isPlaying: boolean;
}

export function useCameraPlayback(): CameraPlaybackControls {
  // ── Local state exposed to the component tree ───────────────────────────
  const [isPlaying, setIsPlaying] = useState(false);

  // ── Refs – mutable values read inside the RAF loop ──────────────────────
  const rafId = useRef<number | null>(null);
  const startWallTime = useRef<number>(0);
  const pausedElapsed = useRef<number>(0);
  const playingRef = useRef(false);
  const lastUIUpdateRef = useRef<number>(0); // throttle zustand writes during playback

  // ── Helpers to read store without subscribing ───────────────────────────

  /** Push interpolated camera state to 3D worker + store.
   *  During playback, zustand writes are throttled to ~5fps to avoid
   *  expensive React re-renders that starve the RAF loop.
   *  The worker messages (3D + 2D) are always sent at full speed. */
  const sendCameraState = useCallback((cameraState: CameraState, isPlayback = false) => {
    const payload = {
      position: [cameraState.position.x, cameraState.position.y, cameraState.position.z] as [number, number, number],
      lookAt: [cameraState.lookAt.x, cameraState.lookAt.y, cameraState.lookAt.z] as [number, number, number],
      fov: cameraState.fov,
      isPlayback,
    };
    // Always send to 3D worker at full speed
    RenderWorkerManager.updateCameraStudioState(payload);

    // Always send camera indicator position to 2D worker at full speed
    // so the indicator animates smoothly along the path during playback.
    const editor2D = getEditor2DWorker();
    if (editor2D) {
      const dx3d = cameraState.lookAt.x - cameraState.position.x;
      const dz3d = cameraState.lookAt.z - cameraState.position.z;
      editor2D.postMessage({
        type: 'CAMERA_INDICATOR_UPDATE',
        payload: {
          cameraPosition: {
            x: cameraState.position.x / CANVAS_TO_WORLD_SCALE,
            y: cameraState.position.z / CANVAS_TO_WORLD_SCALE,
          },
          cameraRotation: Math.atan2(dz3d, dx3d),
          cameraFov: cameraState.fov,
          cameraHeight: cameraState.position.y,
        },
      });
    }

    // Throttle zustand/React updates during playback (~5fps = 200ms)
    if (isPlayback) {
      const now = performance.now();
      if (now - lastUIUpdateRef.current < 200) return;
      lastUIUpdateRef.current = now;
    }
    useUIStore.getState().setCameraStudioCameraState(cameraState);
  }, []);

  // ── Animation frame callback ────────────────────────────────────────────

  const tick = useCallback(() => {
    if (!playingRef.current) return;

    const store = useUIStore.getState();
    const { lenses, isLooping } = store.cameraStudio;

    if (lenses.length === 0) {
      // Nothing to play – auto-pause.
      playingRef.current = false;
      setIsPlaying(false);
      useUIStore.getState().setCameraStudioPlaying(false);
      return;
    }

    const totalDuration = getTotalDuration(lenses);
    if (totalDuration <= 0) {
      playingRef.current = false;
      setIsPlaying(false);
      useUIStore.getState().setCameraStudioPlaying(false);
      return;
    }

    const now = performance.now() / 1000; // seconds
    const elapsed = pausedElapsed.current + (now - startWallTime.current);
    let normalizedT = elapsed / totalDuration;

    if (normalizedT >= 1) {
      if (isLooping) {
        // Wrap around and keep playing.
        pausedElapsed.current = 0;
        startWallTime.current = performance.now() / 1000;
        normalizedT = 0;
      } else {
        // Clamp to end and stop.
        normalizedT = 1;
        const { cameraState } = getCameraStateAtT(lenses, 1);
        sendCameraState(cameraState, true);
        useUIStore.getState().setCameraStudioTime(1);

        playingRef.current = false;
        setIsPlaying(false);
        useUIStore.getState().setCameraStudioPlaying(false);
        return;
      }
    }

    const { cameraState } = getCameraStateAtT(lenses, normalizedT);
    sendCameraState(cameraState, true);

    // Throttle timeline UI update — only write when sendCameraState already
    // updated zustand (i.e. when the 200ms window allowed it).
    const now2 = performance.now();
    if (now2 - lastUIUpdateRef.current < 10) {
      // sendCameraState just wrote to zustand, piggyback the time update
      useUIStore.getState().setCameraStudioTime(normalizedT);
    }

    rafId.current = requestAnimationFrame(tick);
  }, [sendCameraState]);

  // ── Public controls ─────────────────────────────────────────────────────

  const play = useCallback(() => {
    if (playingRef.current) return;

    const { lenses, currentTime } = useUIStore.getState().cameraStudio;
    if (lenses.length === 0) return;

    // If we were at the end, restart from the beginning.
    const totalDuration = getTotalDuration(lenses);
    if (currentTime >= 1) {
      pausedElapsed.current = 0;
    } else {
      pausedElapsed.current = currentTime * totalDuration;
    }

    // Pre-seed: push the current camera state to the 3D worker immediately
    // before the RAF loop starts, to avoid a one-frame flash.
    const startT = currentTime >= 1 ? 0 : currentTime;
    const { cameraState: startState } = getCameraStateAtT(lenses, startT);
    sendCameraState(startState, true);

    startWallTime.current = performance.now() / 1000;
    playingRef.current = true;

    // Start the RAF loop IMMEDIATELY, before triggering React state updates.
    // setCameraStudioPlaying & setIsPlaying cause expensive re-renders (~700ms)
    // that would delay the first animation frame if called synchronously.
    rafId.current = requestAnimationFrame(tick);

    // Defer React state updates so the RAF loop is already running
    queueMicrotask(() => {
      setIsPlaying(true);
      useUIStore.getState().setCameraStudioPlaying(true);
    });
  }, [tick, sendCameraState]);

  const pause = useCallback(() => {
    if (!playingRef.current) return;

    // Capture how far we got so we can resume from here.
    const now = performance.now() / 1000;
    pausedElapsed.current += now - startWallTime.current;

    playingRef.current = false;
    setIsPlaying(false);
    useUIStore.getState().setCameraStudioPlaying(false);

    if (rafId.current !== null) {
      cancelAnimationFrame(rafId.current);
      rafId.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    // Stop if playing.
    playingRef.current = false;
    setIsPlaying(false);
    useUIStore.getState().setCameraStudioPlaying(false);

    if (rafId.current !== null) {
      cancelAnimationFrame(rafId.current);
      rafId.current = null;
    }

    pausedElapsed.current = 0;
    startWallTime.current = 0;

    const { lenses } = useUIStore.getState().cameraStudio;
    if (lenses.length > 0) {
      const { cameraState } = getCameraStateAtT(lenses, 0);
      sendCameraState(cameraState);
    }
    useUIStore.getState().setCameraStudioTime(0);
  }, [sendCameraState]);

  const scrubTo = useCallback(
    (normalizedT: number) => {
      const t = Math.max(0, Math.min(1, normalizedT));

      // If playing, pause first so the loop does not fight the scrub.
      if (playingRef.current) {
        playingRef.current = false;
        setIsPlaying(false);
        useUIStore.getState().setCameraStudioPlaying(false);

        if (rafId.current !== null) {
          cancelAnimationFrame(rafId.current);
          rafId.current = null;
        }
      }

      const { lenses } = useUIStore.getState().cameraStudio;
      const totalDuration = getTotalDuration(lenses);
      pausedElapsed.current = t * totalDuration;

      if (lenses.length > 0) {
        const { cameraState } = getCameraStateAtT(lenses, t);
        sendCameraState(cameraState);
      }
      useUIStore.getState().setCameraStudioTime(t);
    },
    [sendCameraState],
  );

  // ── Cleanup on unmount ──────────────────────────────────────────────────

  useEffect(() => {
    return () => {
      if (rafId.current !== null) {
        cancelAnimationFrame(rafId.current);
        rafId.current = null;
      }
      playingRef.current = false;
    };
  }, []);

  return { play, pause, reset, scrubTo, isPlaying };
}
