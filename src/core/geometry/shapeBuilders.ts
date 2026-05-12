/**
 * shapeBuilders.ts
 * Pure geometry helpers for drawing primitive custom shapes (rectangle, circle, hexagon)
 * inside the floor material editor. All functions return points in CCW order
 * (matching the convention used by polygonUtils).
 */

import type { Point2D } from './polygonUtils';
import type { CustomShape, CustomShapeKind } from '../models/Area';

export const CIRCLE_SEGMENTS = 64;

/** Polygon centroid (vertex average — fine for the regular/axis-aligned primitives we produce here). */
export function centroidOf(points: Point2D[]): Point2D {
    if (points.length === 0) return { x: 0, y: 0 };
    let cx = 0, cy = 0;
    for (const p of points) { cx += p.x; cy += p.y; }
    return { x: cx / points.length, y: cy / points.length };
}

/** Axis-aligned rectangle from two opposite corners. Output: CCW starting at bottom-left. */
export function buildRectanglePoints(p1: Point2D, p2: Point2D): Point2D[] {
    const xMin = Math.min(p1.x, p2.x);
    const xMax = Math.max(p1.x, p2.x);
    const yMin = Math.min(p1.y, p2.y);
    const yMax = Math.max(p1.y, p2.y);
    return [
        { x: xMin, y: yMin },
        { x: xMax, y: yMin },
        { x: xMax, y: yMax },
        { x: xMin, y: yMax },
    ];
}

/** Regular hexagon, flat-top orientation, centered at `center`, circumradius `radius`. */
export function buildHexagonPoints(center: Point2D, radius: number): Point2D[] {
    const r = Math.max(radius, 0);
    const pts: Point2D[] = [];
    for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i;
        pts.push({
            x: center.x + r * Math.cos(angle),
            y: center.y + r * Math.sin(angle),
        });
    }
    return pts;
}

/** Circle approximated as an N-segment polygon. */
export function buildCirclePoints(center: Point2D, radius: number, segments = CIRCLE_SEGMENTS): Point2D[] {
    const r = Math.max(radius, 0);
    const n = Math.max(3, Math.floor(segments));
    const pts: Point2D[] = [];
    for (let i = 0; i < n; i++) {
        const angle = (2 * Math.PI * i) / n;
        pts.push({
            x: center.x + r * Math.cos(angle),
            y: center.y + r * Math.sin(angle),
        });
    }
    return pts;
}

/**
 * Interpret a click-drag from `start` → `end` into a primitive polygon.
 *  - Rectangle: two diagonal corners.
 *  - Circle / Hexagon: `start` is center, |end - start| is radius.
 */
export function buildShapeFromDrag(kind: CustomShapeKind, start: Point2D, end: Point2D): Point2D[] {
    if (kind === 'rectangle') {
        return buildRectanglePoints(start, end);
    }
    const radius = Math.hypot(end.x - start.x, end.y - start.y);
    if (kind === 'circle') return buildCirclePoints(start, radius);
    return buildHexagonPoints(start, radius);
}

/** Width/depth bounding box of the drag (in mm). */
export function sizeFromDrag(kind: CustomShapeKind, start: Point2D, end: Point2D): { width: number; depth: number } {
    if (kind === 'rectangle') {
        return {
            width: Math.abs(end.x - start.x),
            depth: Math.abs(end.y - start.y),
        };
    }
    const radius = Math.hypot(end.x - start.x, end.y - start.y);
    if (kind === 'hexagon') {
        // Flat-top regular hexagon: bbox width = 2r, bbox height = √3 · r.
        return { width: radius * 2, depth: radius * Math.sqrt(3) };
    }
    // Circle: square bbox.
    return { width: radius * 2, depth: radius * 2 };
}

/**
 * Rebuild a primitive shape's `points` around its current centroid with the given size.
 * For circle, `width` is taken as diameter and depth is forced to match.
 * For hexagon, `width` is taken as the bbox width (= 2 * circumradius); depth follows from regular hex geometry.
 */
export function recomputePointsForSize(
    shape: CustomShape,
    newWidthMm: number,
    newDepthMm: number,
): Point2D[] {
    const center = centroidOf(shape.points);
    const w = Math.max(newWidthMm, 1);
    const d = Math.max(newDepthMm, 1);
    switch (shape.shapeKind) {
        case 'rectangle': {
            const half = { x: w / 2, y: d / 2 };
            return buildRectanglePoints(
                { x: center.x - half.x, y: center.y - half.y },
                { x: center.x + half.x, y: center.y + half.y },
            );
        }
        case 'circle': {
            const radius = w / 2;
            return buildCirclePoints(center, radius);
        }
        case 'hexagon': {
            // Flat-top hexagon: bbox width = 2 * circumradius.
            const radius = w / 2;
            return buildHexagonPoints(center, radius);
        }
        default:
            return shape.points;
    }
}
