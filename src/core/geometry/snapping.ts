import type { Vertex, Layer, Line } from '../models/Scene';
import { dist } from '../utils/math';
import type { Point2D } from './polygonUtils';
import { closestPointOnSegment as closestPointOnSegmentPoly } from './polygonUtils';

export type SnapType = 'vertex' | 'midpoint' | 'edge-center' | 'edge-left' | 'edge-right' | 'extension-x' | 'extension-y' | 'intersection' | 'grid' | 'none';

export interface SnapGuide {
    type: SnapType;
    wallId: string;
    start: { x: number; y: number };
    end: { x: number; y: number };
    point?: { x: number; y: number };
    normal?: { x: number; y: number };
}

export interface SnapResult {
    x: number;
    y: number;
    snappedVertexId?: string;
    guide?: SnapGuide;
    guides?: SnapGuide[];
}

function getMidPoint(a: { x: number; y: number }, b: { x: number; y: number }) {
    return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
    };
}

function closestPointOnSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
    const ab = { x: b.x - a.x, y: b.y - a.y };
    const len2 = ab.x * ab.x + ab.y * ab.y;
    if (len2 === 0) return a;
    const t = ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / len2;
    const clamped = Math.max(0, Math.min(1, t));
    return {
        x: a.x + ab.x * clamped,
        y: a.y + ab.y * clamped,
    };
}

function getNormal(a: { x: number; y: number }, b: { x: number; y: number }) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    return {
        x: -dy / len,
        y: dx / len,
    };
}

export function snapPoint(
    raw: { x: number; y: number },
    layer: Layer,
    gridSize: number,
    snapGrid: boolean,
    snapVertex: boolean,
    zoom: number,
    excludeIds?: string[],
    /** Pre-filtered lines from a spatial index query. When provided, the internal
     *  O(n) bounding-box scan is skipped entirely.  Pass undefined to keep the
     *  existing fallback behaviour (backward compatible). */
    preFilteredWalls?: Line[],
    snapMagnetic: boolean = true,
    /** Pre-filtered nearby vertices from a spatial index query.
     *  When provided, the O(N) vertex scan is skipped. */
    preFilteredVertices?: Vertex[]
): SnapResult {
    // Cap the threshold so it represents at most ~20 screen pixels at any zoom.
    // Without the cap, at low zoom the threshold grows too large which makes
    // snapping feel very "sticky" and causes the wall endpoint to appear far
    // from the cursor position visible to the user.
    const threshold = Math.min(20 / zoom, 60);
    let magneticResult: SnapResult | null = null;

    // 1. Vertex snap (endpoint snap) & Magnetic Extension Snap
    if (snapVertex) {
        let nearest: Vertex | null = null;
        let nearestD = threshold;

        let nearestExtX: Vertex | null = null;
        let nearestExtXD = threshold;
        let nearestExtXDy = Infinity;

        let nearestExtY: Vertex | null = null;
        let nearestExtYD = threshold;
        let nearestExtYDx = Infinity;

        // Use pre-filtered vertices (O(1..k)) when provided, else fall back to full O(N) scan
        const vertexIterable: Iterable<Vertex> = preFilteredVertices
            ? preFilteredVertices
            : Object.values(layer.vertices) as Vertex[];

        for (const v of vertexIterable) {
            if (excludeIds?.includes(v.id)) continue;

            // Exact vertex distance
            const d = dist(raw, v);
            if (d < nearestD) { nearestD = d; nearest = v; }

            const dx = Math.abs(raw.x - v.x);
            const dy = Math.abs(raw.y - v.y);

            // X-axis alignment (vertical line from vertex v to raw y)
            if (dx < threshold && d > threshold) { // Don't trigger extension if we're basically AT the vertex
                if (dx < nearestExtXD - 1e-6 || (Math.abs(dx - nearestExtXD) <= 1e-6 && dy < nearestExtXDy)) {
                    nearestExtXD = dx;
                    nearestExtXDy = dy;
                    nearestExtX = v;
                }
            }

            // Y-axis alignment (horizontal line from vertex v to raw x)
            if (dy < threshold && d > threshold) {
                if (dy < nearestExtYD - 1e-6 || (Math.abs(dy - nearestExtYD) <= 1e-6 && dx < nearestExtYDx)) {
                    nearestExtYD = dy;
                    nearestExtYDx = dx;
                    nearestExtY = v;
                }
            }
        }

        // Prioritize exact vertex snap over extension
        if (nearest && nearestD < threshold) {
            return { x: nearest.x, y: nearest.y, snappedVertexId: nearest.id };
        }

        // Calculate magnetic extensions, but defer returning them until AFTER we check midpoints and edges
        if (snapMagnetic) {
            if (nearestExtX && nearestExtY && nearestExtXD < threshold && nearestExtYD < threshold && nearestExtX.id !== nearestExtY.id) {
                magneticResult = {
                    x: nearestExtX.x,
                    y: nearestExtY.y,
                    guide: {
                        type: 'intersection',
                        wallId: '',
                        start: { x: nearestExtX.x, y: nearestExtY.y },
                        end: { x: nearestExtX.x, y: nearestExtY.y },
                        point: { x: nearestExtX.x, y: nearestExtY.y }
                    },
                    guides: [
                        {
                            type: 'extension-x',
                            wallId: '',
                            start: { x: nearestExtX.x, y: nearestExtX.y },
                            end: { x: nearestExtX.x, y: nearestExtY.y },
                            point: { x: nearestExtX.x, y: nearestExtY.y }
                        },
                        {
                            type: 'extension-y',
                            wallId: '',
                            start: { x: nearestExtY.x, y: nearestExtY.y },
                            end: { x: nearestExtX.x, y: nearestExtY.y },
                            point: { x: nearestExtX.x, y: nearestExtY.y }
                        }
                    ]
                };
            } else if (nearestExtX && nearestExtXD < threshold) {
                magneticResult = {
                    x: nearestExtX.x,
                    y: raw.y,
                    guide: {
                        type: 'extension-x',
                        wallId: '',
                        start: { x: nearestExtX.x, y: nearestExtX.y },
                        end: { x: nearestExtX.x, y: raw.y },
                        point: { x: nearestExtX.x, y: raw.y }
                    }
                };
            } else if (nearestExtY && nearestExtYD < threshold) {
                magneticResult = {
                    x: raw.x,
                    y: nearestExtY.y,
                    guide: {
                        type: 'extension-y',
                        wallId: '',
                        start: { x: nearestExtY.x, y: nearestExtY.y },
                        end: { x: raw.x, y: nearestExtY.y },
                        point: { x: raw.x, y: nearestExtY.y }
                    }
                };
            }
        }
    }

    // Use pre-filtered lines from the spatial index when provided.
    // Otherwise fall back to the manual O(n) AABB filter for backward compat.
    let nearbyWalls: Line[];
    if (preFilteredWalls) {
        nearbyWalls = preFilteredWalls;
    } else {
        const lines = Object.values(layer.lines);
        nearbyWalls = lines.filter(w => {
            const va = layer.vertices[w.vertices[0]];
            const vb = layer.vertices[w.vertices[1]];
            if (!va || !vb) return false;

            const half = w.properties.thickness.length / 2 + threshold;
            const minX = Math.min(va.x, vb.x) - half;
            const minY = Math.min(va.y, vb.y) - half;
            const maxX = Math.max(va.x, vb.x) + half;
            const maxY = Math.max(va.y, vb.y) + half;

            return raw.x >= minX - threshold && raw.x <= maxX + threshold &&
                raw.y >= minY - threshold && raw.y <= maxY + threshold;
        });
    }

    // 2. Midpoint snap
    for (const wall of nearbyWalls) {
        const v1 = layer.vertices[wall.vertices[0]];
        const v2 = layer.vertices[wall.vertices[1]];
        if (!v1 || !v2) continue;

        const mid = getMidPoint(v1, v2);
        const d = dist(raw, mid);

        if (d < threshold) {
            return {
                x: mid.x,
                y: mid.y,
                guide: {
                    type: 'midpoint',
                    wallId: wall.id,
                    start: v1,
                    end: v2,
                    point: mid
                }
            };
        }
    }

    // 3. Line edge snap (center/left/right)
    for (const wall of nearbyWalls) {
        const v1 = layer.vertices[wall.vertices[0]];
        const v2 = layer.vertices[wall.vertices[1]];
        if (!v1 || !v2) continue;

        const centerPoint = closestPointOnSegment(raw, v1, v2);
        const normal = getNormal(v1, v2);
        const half = wall.properties.thickness.length / 2;

        const leftEdge = {
            x: centerPoint.x + normal.x * half,
            y: centerPoint.y + normal.y * half,
        };

        const rightEdge = {
            x: centerPoint.x - normal.x * half,
            y: centerPoint.y - normal.y * half,
        };

        const dCenter = dist(raw, centerPoint);
        const dLeft = dist(raw, leftEdge);
        const dRight = dist(raw, rightEdge);

        const min = Math.min(dCenter, dLeft, dRight);

        if (min < threshold) {
            let snapType: SnapType = 'none';
            let res = centerPoint;

            // When drawing walls (snapMagnetic), always snap to the wall
            // centerline so new vertices land on the topology reference
            // line — preventing spikes from offset face positions.
            if (snapMagnetic) {
                snapType = 'edge-center';
                res = centerPoint;
            } else if (min === dCenter) {
                snapType = 'edge-center';
                res = centerPoint;
            } else if (min === dLeft) {
                snapType = 'edge-left';
                res = leftEdge;
            } else if (min === dRight) {
                snapType = 'edge-right';
                res = rightEdge;
            }

            return {
                x: res.x,
                y: res.y,
                guide: {
                    type: snapType,
                    wallId: wall.id,
                    start: v1,
                    end: v2,
                    point: res,
                    normal: normal
                }
            };
        }
    }

    // 4. Return magnetic extensions if they existed and we got here
    if (magneticResult) return magneticResult;

    // 5. Grid snap
    if (snapGrid) {
        return {
            x: Math.round(raw.x / gridSize) * gridSize,
            y: Math.round(raw.y / gridSize) * gridSize,
        };
    }

    return { ...raw };
}

export function snapToWallLine(point: { x: number; y: number }, wall: Line, vertices: Record<string, Vertex>) {
    const v1 = vertices[wall.vertices[0]];
    const v2 = vertices[wall.vertices[1]];
    if (!v1 || !v2) return null;

    const ab = { x: v2.x - v1.x, y: v2.y - v1.y };
    const ap = { x: point.x - v1.x, y: point.y - v1.y };

    const abLen2 = ab.x * ab.x + ab.y * ab.y;
    if (abLen2 === 0) return null;

    let t = (ap.x * ab.x + ap.y * ab.y) / abLen2;
    // clamp inside wall
    t = Math.max(0, Math.min(1, t));

    const wallLen = Math.sqrt(abLen2);

    return {
        x: v1.x + ab.x * t,
        y: v1.y + ab.y * t,
        offset: t * wallLen,
        wallLen
    };
}

// ── Polygon snap helpers (for Material/Floor Editor) ────────────────────────

export interface PolygonSnapResult {
    point: Point2D;
    edgeIndex: number | null;   // index of the edge (i -> i+1) that was snapped to
    vertexIndex: number | null; // index of the vertex if snapped to a corner
    distance: number;
}

/**
 * Find the closest snap target on a polygon (edges + vertices).
 * Returns null if no target is within `threshold`.
 */
export function snapToPolygon(
    pt: Point2D,
    polygon: Point2D[],
    threshold: number,
): PolygonSnapResult | null {
    const n = polygon.length;
    let best: PolygonSnapResult | null = null;

    // Check edges first (includes closest-point-on-edge AND vertices)
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const { point, distance } = closestPointOnSegmentPoly(pt, polygon[i], polygon[j]);
        if (distance <= threshold && (!best || distance < best.distance)) {
            best = { point, edgeIndex: i, vertexIndex: null, distance };
        }
    }

    // Check vertices (snap to exact vertex, but still track edgeIndex)
    for (let i = 0; i < n; i++) {
        const d = Math.sqrt((pt.x - polygon[i].x) ** 2 + (pt.y - polygon[i].y) ** 2);
        if (d <= threshold && (!best || d < best.distance)) {
            best = { point: { ...polygon[i] }, edgeIndex: i, vertexIndex: i, distance: d };
        }
    }

    return best;
}

/**
 * Snap to existing shape vertices.
 */
export function snapToShapeVertices(
    pt: Point2D,
    shapes: { points: Point2D[] }[],
    threshold: number,
): { point: Point2D; distance: number } | null {
    let best: { point: Point2D; distance: number } | null = null;
    for (const shape of shapes) {
        for (const v of shape.points) {
            const d = Math.sqrt((pt.x - v.x) ** 2 + (pt.y - v.y) ** 2);
            if (d <= threshold && (!best || d < best.distance)) {
                best = { point: { ...v }, distance: d };
            }
        }
    }
    return best;
}

/**
 * Snap to axis alignment with a reference point.
 */
export function snapToAxis(
    pt: Point2D,
    reference: Point2D,
    threshold: number,
): Point2D {
    const result = { ...pt };
    if (Math.abs(pt.x - reference.x) < threshold) result.x = reference.x;
    if (Math.abs(pt.y - reference.y) < threshold) result.y = reference.y;
    return result;
}
