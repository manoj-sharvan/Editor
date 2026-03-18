import type { Vertex, Floor, Wall } from '../models/Scene';
import { dist } from '../utils/math';

export type SnapType = 'vertex' | 'midpoint' | 'edge-center' | 'edge-left' | 'edge-right' | 'extension-x' | 'extension-y' | 'grid' | 'none';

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
    floor: Floor,
    gridSize: number,
    snapGrid: boolean,
    snapVertex: boolean,
    zoom: number,
    excludeIds?: string[],
    /** Pre-filtered walls from a spatial index query. When provided, the internal
     *  O(n) bounding-box scan is skipped entirely.  Pass undefined to keep the
     *  existing fallback behaviour (backward compatible). */
    preFilteredWalls?: Wall[],
    snapMagnetic: boolean = true
): SnapResult {
    const threshold = 16 / zoom;

    // 1. Vertex snap (endpoint snap) & Magnetic Extension Snap
    if (snapVertex) {
        let nearest: Vertex | null = null;
        let nearestD = threshold;
        
        let nearestExtX: Vertex | null = null;
        let nearestExtXD = threshold;
        
        let nearestExtY: Vertex | null = null;
        let nearestExtYD = threshold;

        for (const v of Object.values(floor.vertices)) {
            if (excludeIds?.includes(v.id)) continue;
            
            // Exact vertex distance
            const d = dist(raw, v);
            if (d < nearestD) { nearestD = d; nearest = v; }
            
            // X-axis alignment (vertical line from vertex v to raw y)
            const dx = Math.abs(raw.x - v.x);
            if (dx < nearestExtXD && d > threshold) { // Don't trigger extension if we're basically AT the vertex
                nearestExtXD = dx;
                nearestExtX = v;
            }
            
            // Y-axis alignment (horizontal line from vertex v to raw x)
            const dy = Math.abs(raw.y - v.y);
            if (dy < nearestExtYD && d > threshold) {
                nearestExtYD = dy;
                nearestExtY = v;
            }
        }
        
        // Prioritize exact vertex snap over extension
        if (nearest && nearestD < threshold) {
             return { x: nearest.x, y: nearest.y, snappedVertexId: nearest.id };
        }
        
        // If no exact vertex snap, try extending from a nearby axis
        if (snapMagnetic) {
            if (nearestExtX && nearestExtY && nearestExtXD < threshold && nearestExtYD < threshold) {
                // Snapped to both X and Y extensions of two different (or same) vertices
                // A precise corner intersection of two magnetic lines
                return {
                    x: nearestExtX.x,
                    y: nearestExtY.y,
                    guide: {
                        type: 'extension-x', // Dual-guide representation isn't fully robust in single guide obj, so pick closest 
                        wallId: '',
                        start: { x: nearestExtX.x, y: nearestExtX.y },
                        end: { x: nearestExtX.x, y: nearestExtY.y },
                        point: { x: nearestExtX.x, y: nearestExtY.y }
                    }
                };
            } else if (nearestExtX && nearestExtXD < threshold) { // Vertical magnetic guide
                return {
                    x: nearestExtX.x,
                    y: raw.y,
                    guide: {
                        type: 'extension-x',
                        wallId: '', // extensions don't belong to a wall
                        start: { x: nearestExtX.x, y: nearestExtX.y },
                        end: { x: nearestExtX.x, y: raw.y },
                        point: { x: nearestExtX.x, y: raw.y }
                    }
                };
            } else if (nearestExtY && nearestExtYD < threshold) { // Horizontal magnetic guide
                return {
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

    // Use pre-filtered walls from the spatial index when provided.
    // Otherwise fall back to the manual O(n) AABB filter for backward compat.
    let nearbyWalls: Wall[];
    if (preFilteredWalls) {
        nearbyWalls = preFilteredWalls;
    } else {
        const walls = Object.values(floor.walls);
        nearbyWalls = walls.filter(w => {
            const va = floor.vertices[w.vertices[0]];
            const vb = floor.vertices[w.vertices[1]];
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
        const v1 = floor.vertices[wall.vertices[0]];
        const v2 = floor.vertices[wall.vertices[1]];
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
        const v1 = floor.vertices[wall.vertices[0]];
        const v2 = floor.vertices[wall.vertices[1]];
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
            if (min === dCenter) {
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

    // 4. Grid snap
    if (snapGrid) {
        return {
            x: Math.round(raw.x / gridSize) * gridSize,
            y: Math.round(raw.y / gridSize) * gridSize,
        };
    }

    return { ...raw };
}

export function snapToWallLine(point: { x: number; y: number }, wall: Wall, vertices: Record<string, Vertex>) {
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
