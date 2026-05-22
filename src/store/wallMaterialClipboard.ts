/**
 * wallMaterialClipboard.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Universal surface material clipboard for copy/paste across walls, floors,
 * ceilings, and external areas.
 *
 * Lightweight module-level reactive store (same pattern as wallSelectState.ts).
 * Zero Zustand overhead — pure useSyncExternalStore for React reactivity.
 *
 * Usage:
 *   copySurfaceMaterial(...)    → snapshots the material from any surface
 *   pasteSurfaceMaterial(...)   → applies clipboard material to any surface
 *   clearMaterialClipboard()   → resets
 */

import { useSyncExternalStore } from 'react';
import { useSceneStore } from './sceneStore';

// ── Shared material shape ────────────────────────────────────────────────────
// LineMaterial, AreaMaterialConfig, ExternalAreaMaterialConfig all share
// the same core fields. We store a normalised snapshot.

export interface ClipboardMaterial {
    code: string;
    color?: string;
    mapUrl?: string;
    normalUrl?: string;
    roughnessUrl?: string;
    metalnessUrl?: string;
    aoUrl?: string;
    emissionUrl?: string;
    displacementUrl?: string;
    roughness?: number;
    metalness?: number;
    repeatX?: number;
    repeatY?: number;
    opacity?: number;
    rotation?: number;
    flipY?: boolean;
}

export type SurfaceKind = 'wall_inner' | 'wall_outer' | 'floor' | 'ceiling' | 'external_area';

// ── State ────────────────────────────────────────────────────────────────────

export interface MaterialClipboardState {
    material: ClipboardMaterial | null;
    sourceKind: SurfaceKind | null;
    sourceId: string | null;
}

let _state: MaterialClipboardState = {
    material: null,
    sourceKind: null,
    sourceId: null,
};

const _listeners = new Set<() => void>();
function _notify() { _listeners.forEach((l) => l()); }

// ── Copy ─────────────────────────────────────────────────────────────────────

/**
 * Copy the material from any surface into the clipboard.
 * @returns true if material was copied
 */
export function copySurfaceMaterial(
    kind: SurfaceKind,
    entityId: string,
): boolean {
    const layer = useSceneStore.getState().activeLayer;
    if (!layer) return false;

    let mat: Record<string, any> | undefined;

    switch (kind) {
        case 'wall_inner': {
            const wall = layer.lines?.[entityId];
            mat = wall?.inner_properties?.material;
            break;
        }
        case 'wall_outer': {
            const wall = layer.lines?.[entityId];
            mat = wall?.outer_properties?.material;
            break;
        }
        case 'floor': {
            const area = layer.areas?.[entityId];
            mat = area?.floor_properties?.material;
            break;
        }
        case 'ceiling': {
            const area = layer.areas?.[entityId];
            mat = area?.ceiling_properties?.material;
            break;
        }
        case 'external_area': {
            const ea = layer.externalAreas?.[entityId];
            mat = ea?.material;
            break;
        }
    }

    if (!mat) return false;

    // Deep clone to prevent reference sharing
    _state = {
        material: JSON.parse(JSON.stringify(mat)),
        sourceKind: kind,
        sourceId: entityId,
    };
    _notify();
    return true;
}

// ── Paste ────────────────────────────────────────────────────────────────────

/**
 * Paste the clipboard material onto any surface.
 * Preserves customShapes and other non-material properties.
 * @returns true if pasted
 */
export function pasteSurfaceMaterial(
    kind: SurfaceKind,
    entityId: string,
): boolean {
    if (!_state.material) return false;

    // Deep clone so clipboard survives multiple pastes
    const mat: ClipboardMaterial = JSON.parse(JSON.stringify(_state.material));
    const store = useSceneStore.getState();
    const layer = store.activeLayer;
    if (!layer) return false;

    switch (kind) {
        case 'wall_inner': {
            const wall = layer.lines?.[entityId];
            if (!wall) return false;
            store.updateWall(entityId, {
                inner_properties: {
                    ...wall.inner_properties,
                    material: mat,
                },
            });
            return true;
        }
        case 'wall_outer': {
            const wall = layer.lines?.[entityId];
            if (!wall) return false;
            store.updateWall(entityId, {
                outer_properties: {
                    ...wall.outer_properties,
                    material: mat,
                },
            });
            return true;
        }
        case 'floor': {
            const area = layer.areas?.[entityId];
            if (!area) return false;
            store.updateArea(entityId, {
                floor_properties: {
                    ...area.floor_properties,
                    material: mat,
                },
            } as any);
            return true;
        }
        case 'ceiling': {
            const area = layer.areas?.[entityId];
            if (!area) return false;
            store.updateArea(entityId, {
                ceiling_properties: {
                    ...area.ceiling_properties,
                    material: mat,
                },
            } as any);
            return true;
        }
        case 'external_area': {
            const ea = layer.externalAreas?.[entityId];
            if (!ea) return false;
            store.updateExternalArea(entityId, {
                material: mat,
            } as any);
            return true;
        }
    }

    return false;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Clear the clipboard. */
export function clearMaterialClipboard(): void {
    _state = { material: null, sourceKind: null, sourceId: null };
    _notify();
}

/** Check if the clipboard has a material. */
export function hasMaterialClipboard(): boolean {
    return _state.material !== null;
}

// ── Wall-specific helpers (backward compat) ──────────────────────────────────

/**
 * Copy from a wall face.
 * @param face  'left' (= inner_properties) or 'right' (= outer_properties)
 */
export function copyWallFaceMaterial(wallId: string, face: 'left' | 'right'): boolean {
    return copySurfaceMaterial(face === 'left' ? 'wall_inner' : 'wall_outer', wallId);
}

/**
 * Paste onto a wall face.
 * @param face  'left' (= inner_properties) or 'right' (= outer_properties)
 */
export function pasteWallFaceMaterial(wallId: string, face: 'left' | 'right'): boolean {
    return pasteSurfaceMaterial(face === 'left' ? 'wall_inner' : 'wall_outer', wallId);
}

// ── React hook ───────────────────────────────────────────────────────────────

export function useMaterialClipboard(): MaterialClipboardState {
    return useSyncExternalStore(
        (cb) => { _listeners.add(cb); return () => _listeners.delete(cb); },
        () => _state,
    );
}
