/**
 * AssetLODManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Manages the LOD state for every 3D asset in the scene.
 *
 * LOD LEVELS
 * ──────────
 *  LOD 0  →  Proxy box      (instant, always ready)
 *  LOD 1  →  Low-res GLB    (< 150ms target, loaded first)
 *  LOD 2  →  High-res GLB   (loaded async in background)
 *
 * SWITCHING LOGIC
 * ───────────────
 *  Per-frame distance check drives upgrades/downgrades:
 *   distance < NEAR_M  → request LOD 2 (high)
 *   distance < MID_M   → request LOD 1 (low)
 *   distance >= MID_M  → keep proxy / LOD 1 — don't load high
 *
 *  An upgrade only fires when the higher LOD is already in cache.
 *  A downgrade is instant (drop model, show lower LOD mesh).
 *
 * INTEGRATION
 * ───────────
 *  Called from Renderer3D.updateLOD(camera) (runs inside useFrame).
 *  State lives here; Three.js mutations go back to Asset3D.
 *
 * RULES:
 *  ✅ No React, no hooks
 *  ✅ No new Promise inside render loop
 *  ✅ Pure bookkeeping — Asset3D owns the mesh
 */

export type LODLevel = 0 | 1 | 2; // 0=proxy, 1=low, 2=high

export const LOD_NEAR_M = 20;   // < 8 m  → want HIGH LOD
export const LOD_MID_M  = 40;  // < 20 m → want LOW LOD
// >= 20 m → proxy is fine

export interface LODState {
    itemId:       string;
    currentLOD:   LODLevel;
    targetLOD:    LODLevel;
    lowUrl:       string | null;
    highUrl:      string | null;
    lowLoaded:    boolean;
    highLoaded:   boolean;
}

class AssetLODManager {
    private states = new Map<string, LODState>();

    // ── Register / unregister ────────────────────────────────────────────

    register(itemId: string, lowUrl: string | null, highUrl: string | null): void {
        if (this.states.has(itemId)) return;
        this.states.set(itemId, {
            itemId,
            currentLOD: 0,
            targetLOD:  0,
            lowUrl,
            highUrl,
            lowLoaded:  false,
            highLoaded: false,
        });
    }

    unregister(itemId: string): void {
        this.states.delete(itemId);
    }

    getState(itemId: string): LODState | undefined {
        return this.states.get(itemId);
    }

    // ── Mark a LOD as loaded ─────────────────────────────────────────────

    markLowLoaded(itemId: string): void {
        const s = this.states.get(itemId);
        if (s) s.lowLoaded = true;
    }

    markHighLoaded(itemId: string): void {
        const s = this.states.get(itemId);
        if (s) s.highLoaded = true;
    }

    // ── Per-item distance → decide target LOD ────────────────────────────

    /**
     * Called every frame per-item with its current camera distance.
     * Returns the LOD level that SHOULD be shown (not necessarily current).
     * Caller compares against currentLOD to decide if a swap is needed.
     */
    computeTargetLOD(itemId: string, distanceMetres: number): LODLevel {
        const s = this.states.get(itemId);
        if (!s) return 0;

        let desired: LODLevel;
        if (distanceMetres < LOD_NEAR_M) {
            desired = s.highLoaded ? 2 : (s.lowLoaded ? 1 : 0);
        } else if (distanceMetres < LOD_MID_M) {
            desired = s.lowLoaded ? 1 : 0;
        } else {
            desired = s.lowLoaded ? 1 : 0; // Keep low LOD if already loaded (no downgrade cost)
        }

        s.targetLOD = desired;
        return desired;
    }

    /**
     * Called after a successful swap to record the current displayed level.
     */
    setCurrentLOD(itemId: string, lod: LODLevel): void {
        const s = this.states.get(itemId);
        if (s) s.currentLOD = lod;
    }

    // ── Priority for stream queue ────────────────────────────────────────

    /**
     * Returns { lowPriority, highPriority } for queue enqueueing
     * based on camera distance.
     */
    getPriorities(distanceMetres: number): { low: 1 | 2 | 3; high: 1 | 2 | 3 } {
        if (distanceMetres < LOD_NEAR_M) return { low: 1, high: 1 };
        if (distanceMetres < LOD_MID_M)  return { low: 2, high: 3 };
        return { low: 3, high: 3 };
    }

    // ── URL helpers ──────────────────────────────────────────────────────

    getLowUrl(itemId: string): string | null {
        return this.states.get(itemId)?.lowUrl ?? null;
    }

    getHighUrl(itemId: string): string | null {
        return this.states.get(itemId)?.highUrl ?? null;
    }

    clear(): void {
        this.states.clear();
    }
}

export const assetLODManager = new AssetLODManager();
