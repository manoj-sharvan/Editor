/**
 * wallSelectState.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Reactive module-level store bridging R3F (SceneAdapter) → DOM (WallFaceTooltip).
 *
 * "Face select" = single click → highlight only the clicked face
 * "Full select"  = Ctrl+click → highlight entire wall box
 */

import { useSyncExternalStore } from 'react';

export type WallSelectMode = 'face' | 'full' | null;

export interface WallFaceNormal { x: number; y: number; z: number }
export interface WallFacePoint  { x: number; y: number; z: number }

export interface WallSelectState {
    wallId:     string | null;
    mode:       WallSelectMode;
    faceNormal: WallFaceNormal | null;
    /** World-space centre of the selected face (for tooltip projection) */
    faceCenter: WallFacePoint  | null;
    /** Track the currently hovered wall ID so we only show the tooltip on hover */
    hoveredWallId: string | null;
}

// ── Store ────────────────────────────────────────────────────────────────────

let _state: WallSelectState = {
    wallId: null, mode: null, faceNormal: null, faceCenter: null, hoveredWallId: null,
};

const _listeners = new Set<() => void>();

function _notify() { _listeners.forEach((l) => l()); }

export function setWallSelectState(patch: Partial<WallSelectState>): void {
    _state = { ..._state, ...patch };
    _notify();
}

export function clearWallSelectState(): void {
    _state = { wallId: null, mode: null, faceNormal: null, faceCenter: null, hoveredWallId: null };
    _notify();
}

export function getWallSelectState(): WallSelectState { return _state; }

// ── React hook ───────────────────────────────────────────────────────────────

export function useWallSelectState(): WallSelectState {
    return useSyncExternalStore(
        (cb) => { _listeners.add(cb); return () => _listeners.delete(cb); },
        getWallSelectState,
    );
}
