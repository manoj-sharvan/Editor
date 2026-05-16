/**
 * polygonUtils.ts
 * Pure geometry utilities for floor polygon operations:
 * - Point-in-polygon testing
 * - Closest point on segment / polygon edge
 * - Polygon area (Shoelace) and perimeter
 * - Polygon splitting by a line
 * - Inner polygon (inset by per-edge wall thickness)
 */

export interface Point2D {
    x: number;
    y: number;
}

// ── Point-in-polygon (ray casting) ──────────────────────────────────────────

export function isPointInPolygon(pt: Point2D, polygon: Point2D[]): boolean {
    const n = polygon.length;
    let inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = polygon[i].x, yi = polygon[i].y;
        const xj = polygon[j].x, yj = polygon[j].y;
        if (((yi > pt.y) !== (yj > pt.y)) &&
            (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi)) {
            inside = !inside;
        }
    }
    return inside;
}

const BOUNDARY_EPS = 0.5;

export function isPointInOrOnPolygon(pt: Point2D, polygon: Point2D[]): boolean {
    if (isPointInPolygon(pt, polygon)) return true;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[j], b = polygon[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const lenSq = dx * dx + dy * dy;
        if (lenSq === 0) continue;
        let t = ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq;
        t = Math.max(0, Math.min(1, t));
        const projX = a.x + t * dx, projY = a.y + t * dy;
        const dist = Math.sqrt((pt.x - projX) ** 2 + (pt.y - projY) ** 2);
        if (dist <= BOUNDARY_EPS) return true;
    }
    return false;
}

// ── Closest point on a line segment ─────────────────────────────────────────

export function closestPointOnSegment(
    pt: Point2D,
    a: Point2D,
    b: Point2D,
): { point: Point2D; t: number; distance: number } {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) {
        const d = Math.sqrt((pt.x - a.x) ** 2 + (pt.y - a.y) ** 2);
        return { point: { ...a }, t: 0, distance: d };
    }
    let t = ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const closest = { x: a.x + t * dx, y: a.y + t * dy };
    const d = Math.sqrt((pt.x - closest.x) ** 2 + (pt.y - closest.y) ** 2);
    return { point: closest, t, distance: d };
}

// ── Polygon area (Shoelace formula) ─────────────────────────────────────────

export function polygonArea(pts: Point2D[]): number {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        sum += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
    }
    return Math.abs(sum) / 2;
}

// ── Polygon splitting by a line ─────────────────────────────────────────────

/**
 * Split a convex or simple polygon by a line defined by two points.
 * Returns two polygons if the line crosses the polygon boundary, else null.
 *
 * Uses LEFT/RIGHT side classification with cross-product.
 */
export function splitPolygonByLine(
    polygon: Point2D[],
    lineA: Point2D,
    lineB: Point2D,
): [Point2D[], Point2D[]] | null {
    const n = polygon.length;
    const EPSILON = 1e-4;

    // Line direction
    const lineDir = { x: lineB.x - lineA.x, y: lineB.y - lineA.y };

    function getSide(p: Point2D): -1 | 0 | 1 {
        const c = lineDir.x * (p.y - lineA.y) - lineDir.y * (p.x - lineA.x);
        if (c > EPSILON) return 1;
        if (c < -EPSILON) return -1;
        return 0;
    }

    const sides = polygon.map(getSide);
    const hasLeft = sides.some(s => s === 1);
    const hasRight = sides.some(s => s === -1);
    if (!hasLeft || !hasRight) return null;

    const leftPoly: Point2D[] = [];
    const rightPoly: Point2D[] = [];

    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const p1 = polygon[i];
        const p2 = polygon[j];
        const side1 = sides[i];
        const side2 = sides[j];

        if (side1 === 1 || side1 === 0) leftPoly.push({ ...p1 });
        if (side1 === -1 || side1 === 0) rightPoly.push({ ...p1 });

        if ((side1 === 1 && side2 === -1) || (side1 === -1 && side2 === 1)) {
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const denom = lineDir.y * dx - lineDir.x * dy;
            if (Math.abs(denom) > 1e-8) {
                const t = (lineDir.x * (p1.y - lineA.y) - lineDir.y * (p1.x - lineA.x)) / denom;
                const intersect = { x: p1.x + t * dx, y: p1.y + t * dy };
                leftPoly.push({ ...intersect });
                rightPoly.push({ ...intersect });
            }
        }
    }

    if (leftPoly.length < 3 || rightPoly.length < 3) return null;
    if (polygonArea(leftPoly) < 1 || polygonArea(rightPoly) < 1) return null;

    return [leftPoly, rightPoly];
}

// ── Inner polygon (inset by per-edge thickness) ──────────────────────────────

/**
 * Calculate inner polygon by offsetting each edge inward by its individual thickness.
 * Uses line-intersection approach at each vertex (proper miter corners).
 *
 * @param outerVertices - The wall-centerline polygon vertices
 * @param edgeThicknesses - Per-edge inset distance (one per edge, edge i = vertex i → vertex i+1)
 * @returns The inset (inner) polygon points
 */
export function calculateInnerPolygon(
    outerVertices: Point2D[],
    edgeThicknesses: number[],
): Point2D[] {
    const n = outerVertices.length;
    if (n < 3) return outerVertices;
    if (edgeThicknesses.length !== n) {
        // Fallback: uniform average
        const avg = edgeThicknesses.length > 0
            ? edgeThicknesses.reduce((a, b) => a + b, 0) / edgeThicknesses.length
            : 5;
        return calculateInnerPolygon(outerVertices, Array(n).fill(avg));
    }

    // Determine winding order (signed area)
    let signedArea = 0;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        signedArea += outerVertices[i].x * outerVertices[j].y - outerVertices[j].x * outerVertices[i].y;
    }
    const isClockwise = signedArea > 0;

    const innerPoints: Point2D[] = [];

    for (let i = 0; i < n; i++) {
        const prev = outerVertices[(i - 1 + n) % n];
        const curr = outerVertices[i];
        const next = outerVertices[(i + 1) % n];

        const prevEdgeThickness = edgeThicknesses[(i - 1 + n) % n]; // edge prev→curr
        const currEdgeThickness = edgeThicknesses[i]; // edge curr→next

        // Edge directions
        const dx1 = curr.x - prev.x;
        const dy1 = curr.y - prev.y;
        const len1 = Math.hypot(dx1, dy1);

        const dx2 = next.x - curr.x;
        const dy2 = next.y - curr.y;
        const len2 = Math.hypot(dx2, dy2);

        if (len1 === 0 || len2 === 0) {
            innerPoints.push({ x: curr.x, y: curr.y });
            continue;
        }

        const dir1 = { x: dx1 / len1, y: dy1 / len1 };
        const dir2 = { x: dx2 / len2, y: dy2 / len2 };

        // Inward perpendiculars
        let perp1 = { x: dir1.y, y: -dir1.x };
        let perp2 = { x: dir2.y, y: -dir2.x };
        if (isClockwise) {
            perp1 = { x: -dir1.y, y: dir1.x };
            perp2 = { x: -dir2.y, y: dir2.x };
        }

        // Offset lines
        const p1_offset = { x: prev.x + perp1.x * prevEdgeThickness, y: prev.y + perp1.y * prevEdgeThickness };
        const p2_offset = { x: curr.x + perp2.x * currEdgeThickness, y: curr.y + perp2.y * currEdgeThickness };

        // Intersection of: L1 = p1_offset + t*dir1, L2 = p2_offset + u*dir2
        const det = dir1.x * dir2.y - dir1.y * dir2.x;

        if (Math.abs(det) < 0.1) {
            // Nearly parallel — average offset
            const avgThick = (prevEdgeThickness + currEdgeThickness) / 2;
            innerPoints.push({
                x: curr.x + perp1.x * avgThick,
                y: curr.y + perp1.y * avgThick,
            });
        } else {
            const ddx = p2_offset.x - p1_offset.x;
            const ddy = p2_offset.y - p1_offset.y;
            const u = (ddx * dir1.y - ddy * dir1.x) / det;
            innerPoints.push({
                x: p2_offset.x + u * dir2.x,
                y: p2_offset.y + u * dir2.y,
            });
        }
    }

    return innerPoints;
}

