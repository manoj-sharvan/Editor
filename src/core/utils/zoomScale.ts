/**
 * zoomScale.ts — Single source of truth for zoom calibration.
 *
 * The 2D canvas stores everything in millimetres.  At the mathematically
 * "natural" zoom of 1.0 one mm maps to one pixel, which is far too large
 * for a floor-plan editor (a 6 m room would be 6 000 px wide).
 *
 * BASE_ZOOM is the internal zoom value that corresponds to the user-facing
 * "100 %" zoom level — i.e., the comfortable default view where a typical
 * apartment plan (~10 m wide) fits neatly inside the canvas.
 *
 *   BASE_ZOOM = 0.05  →  1 mm = 0.05 px
 *                     →  6 000 mm room = 300 px  ✅
 *                     →  228 mm wall   =  11 px  ✅
 *
 * Conversion helpers:
 *   internalToDisplay(zoom) → percentage shown to the user
 *   displayToInternal(pct)  → raw zoom value stored in the store
 */

export const BASE_ZOOM = 0.05;

/** Internal zoom → user-facing percentage (e.g. 0.05 → 100, 0.10 → 200) */
export function internalToDisplay(internalZoom: number): number {
    return Math.round((internalZoom / BASE_ZOOM) * 100);
}

/** User-facing percentage → internal zoom (e.g. 100 → 0.05, 50 → 0.025) */
export function displayToInternal(displayPct: number): number {
    return (displayPct / 100) * BASE_ZOOM;
}

/** Minimum internal zoom (user sees ~20%) */
export const MIN_INTERNAL_ZOOM = displayToInternal(20);   // 0.01

/** Maximum internal zoom (user sees 1 600%) */
export const MAX_INTERNAL_ZOOM = displayToInternal(1600); // 0.80
