/**
 * InstanceRecord.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Pure data model for the Hybrid Instance System.
 *
 * An InstanceRecord tracks every placed item and records:
 *   - Whether it lives in an InstancedMesh (INSTANCED) or standalone LOD (UNIQUE)
 *   - Its group key (for batch lookup)
 *   - Its slot index within the InstancedMesh
 *   - The full WireItem snapshot for re-batching / re-adding after mode switches
 *
 * NO THREE.js imports here — this file must stay serialisable and dependency-free
 * so it can be tested in isolation and potentially sent across worker boundaries.
 */

import type * as THREE from 'three';
import type { WireItem } from '../../protocol';

// ── Mode ─────────────────────────────────────────────────────────────────────

/**
 * INSTANCED  →  this item is represented as a slot in a THREE.InstancedMesh.
 *              Fast path. Cannot have per-instance material overrides.
 *
 * UNIQUE     →  this item has its own standalone THREE.LOD in the scene.
 *              Fallback path. Supports full per-instance customisation.
 */
export type InstanceMode = 'INSTANCED' | 'UNIQUE';

// ── Group Key ────────────────────────────────────────────────────────────────

/**
 * Stable string key used to group instances into a shared InstancedMesh.
 * Format: `${assetId}::LOD${lodLevel}::${materialHash}`
 *
 * Items sharing the same key share geometry+material and can be batched.
 */
export type InstanceGroupKey = string;

/**
 * Compute a stable InstanceGroupKey from components.
 */
export function computeGroupKey(
    assetId: string,
    lodLevel: number,
    matHash: string,
): InstanceGroupKey {
    return `${assetId}::LOD${lodLevel}::${matHash}`;
}

// ── Material Hash ─────────────────────────────────────────────────────────────

/**
 * Compute a deterministic hash string from WireItem.materials.
 * Returns 'default' when no overrides exist — this is the INSTANCED fast path.
 *
 * Stable across calls with the same logical overrides (keys sorted).
 */
export function computeMaterialHash(
    materials: WireItem['materials'],
): string {
    if (!materials || Object.keys(materials).length === 0) return 'default';
    const keys = Object.keys(materials).sort();
    return keys.map(k => `${k}:${JSON.stringify((materials as Record<string, unknown>)[k])}`).join('|');
}

// ── InstanceRecord ─────────────────────────────────────────────────────────────

export interface InstanceRecord {
    /** The WireItem id */
    id: string;

    /** Canonical asset URL (= WireItem.glbUrl) */
    assetId: string;

    /** Full WireItem snapshot — needed for re-adding after mode switches */
    wireData: WireItem;

    /** Current rendering mode */
    mode: InstanceMode;

    // ── INSTANCED path ────────────────────────────────────────────────────────

    /** Group key identifying the InstancedMesh bucket */
    groupKey: InstanceGroupKey | null;

    /** Slot index inside the InstancedMesh (-1 = not yet placed) */
    slotIndex: number;

    // ── UNIQUE path ───────────────────────────────────────────────────────────

    /**
     * The standalone THREE.LOD object in the scene.
     * Present ONLY when mode === 'UNIQUE'.
     * Typed as any to keep this file import-free.
     */
    lodObject: THREE.LOD | null;

    // ── Dirty flags (used by the flush loop) ──────────────────────────────────

    /** Matrix needs upload to InstancedMesh this frame */
    matrixDirty: boolean;

    /** Material state changed, needs re-evaluation */
    materialDirty: boolean;
}
