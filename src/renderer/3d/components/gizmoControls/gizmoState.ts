/**
 * gizmoState.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Tiny reactive store that bridges R3F-world (Items3D inside Canvas) with
 * regular DOM-world (GizmoHUD outside Canvas).
 *
 * Why: `createPortal(react-dom)` inside R3F's custom reconciler is unreliable
 * and breaks React rendering. Instead, Items3D writes to this module-level
 * store, and GizmoHUD (a normal React component outside <Canvas>) uses
 * `useSyncExternalStore` to read from it.
 */

import { useSyncExternalStore } from 'react';
import type * as THREE from 'three';
import type { GizmoDragInfo, GizmoMode, GizmoMoveAxis, GizmoRotAxis } from './GizmoOverlay';

export type { GizmoMoveAxis, GizmoRotAxis };

export interface GizmoHUDState {
    /** Container group being controlled (null when nothing selected) */
    target: THREE.Group | null;
    /** R3F camera reference (updated every frame by Items3D) */
    camera: THREE.Camera | null;
    /** Canvas DOM element for screen projection */
    canvas: HTMLElement | null;
    dragging: boolean;
    dragInfo: GizmoDragInfo | null;
    mode: GizmoMode;
    /** Move axis constraint — active during translate mode */
    moveAxis: GizmoMoveAxis;
    /** Rotate axis constraint — active during rotate mode */
    rotAxis: GizmoRotAxis;
    /** Flag: should overlay be shown */
    visible: boolean;
}

// ── Internal store ───────────────────────────────────────────────────────────

let _state: GizmoHUDState = {
    target:    null,
    camera:    null,
    canvas:    null,
    dragging:  false,
    dragInfo:  null,
    mode:      'translate',
    moveAxis:  'XZ',
    rotAxis:   'Y',
    visible:   false,
};

const _listeners = new Set<() => void>();

function _notify() {
    _listeners.forEach(l => l());
}

// ── Public API ───────────────────────────────────────────────────────────────

/** Read current state (snapshot for useSyncExternalStore) */
export function getGizmoHUDState(): GizmoHUDState {
    return _state;
}

/** Write partial state update and notify subscribers */
export function setGizmoHUDState(partial: Partial<GizmoHUDState>): void {
    _state = { ..._state, ...partial };
    _notify();
}

/** Subscribe to state changes (returns unsubscribe fn) */
export function subscribeGizmoHUD(listener: () => void): () => void {
    _listeners.add(listener);
    return () => _listeners.delete(listener);
}

/** React hook — use inside normal React components (NOT inside R3F canvas) */
export function useGizmoHUDState(): GizmoHUDState {
    return useSyncExternalStore(subscribeGizmoHUD, getGizmoHUDState);
}
