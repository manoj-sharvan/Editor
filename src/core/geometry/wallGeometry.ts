import type { Line, Vertex, Layer, Hole } from '../models/Scene';
import { v4 as uuid } from 'uuid';
import RBush from 'rbush';

export interface Pt { x: number; y: number; }

/** 2D cross product magnitude of vectors (o→a) and (o→b) */
export function cross(o: Pt, a: Pt, b: Pt): number {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

export function dist2(a: Pt, b: Pt): number {
    return Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
}

export function wallDir(a: Pt, b: Pt) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.001) return { ux: 1, uy: 0, nx: 0, ny: 1, len: 0 };
    return { ux: dx / len, uy: dy / len, nx: -dy / len, ny: dx / len, len };
}

export function rayIsect(p: Pt, ux: number, uy: number, q: Pt, vx: number, vy: number): Pt | null {
    const c = ux * vy - uy * vx;
    if (Math.abs(c) < 1e-9) return null;
    const dx = q.x - p.x, dy = q.y - p.y;
    const t = (dx * vy - dy * vx) / c;
    return { x: p.x + t * ux, y: p.y + t * uy };
}

export function segmentIntersection(p1: Pt, p2: Pt, p3: Pt, p4: Pt, epsTol = 4): Pt | null {
    const dx1 = p2.x - p1.x, dy1 = p2.y - p1.y;
    const dx2 = p4.x - p3.x, dy2 = p4.y - p3.y;
    const denom = dx1 * dy2 - dy1 * dx2;
    if (Math.abs(denom) < 1e-9) return null;

    const t = ((p3.x - p1.x) * dy2 - (p3.y - p1.y) * dx2) / denom;
    const u = ((p3.x - p1.x) * dy1 - (p3.y - p1.y) * dx1) / denom;

    const len1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
    const len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
    const et1 = epsTol / len1;
    const et2 = epsTol / len2;

    if (t > et1 && t < 1 - et1 && u > et2 && u < 1 - et2) {
        return { x: p1.x + t * dx1, y: p1.y + t * dy1 };
    }
    return null;
}

export function pointOnSegment(p: Pt, a: Pt, b: Pt, tol = 4): number | null {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.001) return null;
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (len * len);
    if (t <= tol / len || t >= 1 - tol / len) return null;
    const px = a.x + t * dx, py = a.y + t * dy;
    const perp = Math.sqrt((p.x - px) ** 2 + (p.y - py) ** 2);
    return perp < tol ? t : null;
}

export function isCollinear(v1: Pt, v2: Pt, v3: Pt, tol = 1.0): boolean {
    const len = dist2(v1, v2);
    if (len < 0.001) return false;
    return Math.abs(cross(v1, v2, v3)) / len < tol;
}

export interface WallBox { minX: number; minY: number; maxX: number; maxY: number; wallId: string; }

export function buildWallIndex(layer: Layer): RBush<WallBox> {
    const tree = new RBush<WallBox>();
    const items: WallBox[] = [];
    for (const [wid, wall] of Object.entries(layer.lines)) {
        const va = layer.vertices[wall.vertices[0]], vb = layer.vertices[wall.vertices[1]];
        if (!va || !vb) continue;
        items.push({
            minX: Math.min(va.x, vb.x),
            minY: Math.min(va.y, vb.y),
            maxX: Math.max(va.x, vb.x),
            maxY: Math.max(va.y, vb.y),
            wallId: wid,
        });
    }
    tree.load(items);
    return tree;
}

export function reassignHoles(layer: Layer, oldWall: Line, newWallIds: string[]) {
    if (!oldWall.holes || oldWall.holes.length === 0) return;

    const v0 = layer.vertices[oldWall.vertices[0]];
    const v1 = layer.vertices[oldWall.vertices[1]];
    if (!v0 || !v1) return;
    const oldDir = { x: v1.x - v0.x, y: v1.y - v0.y };
    const oldLen = Math.hypot(oldDir.x, oldDir.y);
    const ux = oldLen > 0 ? oldDir.x / oldLen : 0;
    const uy = oldLen > 0 ? oldDir.y / oldLen : 0;

    for (const holeId of oldWall.holes) {
        const hole = layer.holes[holeId];
        if (!hole) continue;

        const hx = v0.x + ux * hole.offset;
        const hy = v0.y + uy * hole.offset;

        let bestWallId: string | null = null;
        let bestOffset = 0;
        let bestDist = Infinity;

        for (const nwId of newWallIds) {
            const nw = layer.lines[nwId];
            if (!nw) continue;
            const nv0 = layer.vertices[nw.vertices[0]];
            const nv1 = layer.vertices[nw.vertices[1]];
            if (!nv0 || !nv1) continue;

            const ndx = nv1.x - nv0.x;
            const ndy = nv1.y - nv0.y;
            const nLen = Math.hypot(ndx, ndy);
            if (nLen < 1) continue;

            const nux = ndx / nLen;
            const nuy = ndy / nLen;

            const px = hx - nv0.x;
            const py = hy - nv0.y;
            const proj = px * nux + py * nuy;

            const closestX = nv0.x + nux * Math.max(0, Math.min(nLen, proj));
            const closestY = nv0.y + nuy * Math.max(0, Math.min(nLen, proj));
            const dist = Math.hypot(hx - closestX, hy - closestY);

            if (dist < 10 && proj >= -10 && proj <= nLen + 10) {
                if (dist < bestDist) {
                    bestDist = dist;
                    bestWallId = nwId;
                    bestOffset = Math.max(0, Math.min(nLen, proj));
                }
            }
        }

        if (bestWallId) {
            // Check if the new wall's direction is reversed compared to the old wall.
            // If reversed, the door's visual orientation (hinge side, swing direction)
            // must be compensated by toggling flipZ.
            const nw = layer.lines[bestWallId];
            const nv0 = layer.vertices[nw.vertices[0]];
            const nv1 = layer.vertices[nw.vertices[1]];
            let flipX = hole.flipX ?? false;
            let flipZ = hole.flipZ ?? false;
            if (nv0 && nv1) {
                const ndx = nv1.x - nv0.x;
                const ndy = nv1.y - nv0.y;
                const dot = ux * ndx + uy * ndy; // positive = same dir, negative = reversed
                if (dot < 0) {
                    // Wall direction reversed — toggle both flips to preserve visual orientation
                    flipX = !flipX;
                    flipZ = !flipZ;
                }
            }
            // Replace the hole object (don't mutate) so computeFloorDelta
            // sees a new reference and includes the change in the delta patch.
            layer.holes[holeId] = { ...hole, line: bestWallId, offset: bestOffset, flipX, flipZ };
            const targetWall = layer.lines[bestWallId];
            if (!targetWall.holes.includes(holeId)) {
                targetWall.holes.push(holeId);
            }
        } else {
             delete layer.holes[holeId];
        }
    }
}

/**
 * Repair inconsistent hole↔wall references.
 *
 * Fixes three classes of corruption:
 * 1. hole.line points to a wall that no longer exists
 * 2. Multiple walls list the same hole in their holes[] array
 * 3. A wall lists a hole that doesn't exist in layer.holes
 *
 * After this function, every hole belongs to exactly one wall,
 * hole.line matches that wall's ID, and hole.offset is clamped
 * to the wall's length.
 */
export function sanitizeHoles(layer: Layer): void {
    // Pass 1: Build authoritative wall→holes map from wall.holes arrays.
    // If multiple walls claim a hole, pick the one whose geometry best
    // matches the hole's offset (or the first one if we can't tell).
    const holeOwner = new Map<string, string>(); // holeId → wallId

    for (const [wid, wall] of Object.entries(layer.lines)) {
        if (!wall.holes || wall.holes.length === 0) continue;
        const cleanHoles: string[] = [];
        for (const hid of wall.holes as string[]) {
            const hole = layer.holes[hid];
            if (!hole) continue; // wall references non-existent hole — skip

            const existing = holeOwner.get(hid);
            if (!existing) {
                holeOwner.set(hid, wid);
                cleanHoles.push(hid);
            } else {
                // Duplicate: pick the wall where offset fits best
                const existingWall = layer.lines[existing];
                if (existingWall) {
                    const ev0 = layer.vertices[existingWall.vertices[0]];
                    const ev1 = layer.vertices[existingWall.vertices[1]];
                    const eLen = (ev0 && ev1) ? Math.hypot(ev1.x - ev0.x, ev1.y - ev0.y) : 0;
                    const cv0 = layer.vertices[wall.vertices[0]];
                    const cv1 = layer.vertices[wall.vertices[1]];
                    const cLen = (cv0 && cv1) ? Math.hypot(cv1.x - cv0.x, cv1.y - cv0.y) : 0;

                    // If the hole's offset fits within this wall but not the existing owner, swap
                    const fitsExisting = hole.offset >= 0 && hole.offset <= eLen;
                    const fitsCurrent = hole.offset >= 0 && hole.offset <= cLen;

                    if (fitsCurrent && !fitsExisting) {
                        // Remove from previous owner
                        const prevWall = layer.lines[existing];
                        if (prevWall) {
                            prevWall.holes = (prevWall.holes as string[]).filter(h => h !== hid);
                        }
                        holeOwner.set(hid, wid);
                        cleanHoles.push(hid);
                    }
                    // else keep existing owner — don't add to this wall
                } else {
                    // Previous owner wall was deleted — take ownership
                    holeOwner.set(hid, wid);
                    cleanHoles.push(hid);
                }
            }
        }
        wall.holes = cleanHoles;
    }

    // Pass 2: Fix holes whose .line points to a deleted/wrong wall
    // Replace hole objects (don't mutate) so computeFloorDelta detects changes.
    for (const [hid, hole] of Object.entries(layer.holes)) {
        const owner = holeOwner.get(hid);
        if (!owner) {
            // No wall claims this hole — try to find the nearest wall
            const bestWall = findNearestWallForHole(layer, hole);
            if (bestWall) {
                layer.holes[hid] = { ...hole, line: bestWall.wallId, offset: bestWall.offset };
                const w = layer.lines[bestWall.wallId];
                if (w && !(w.holes as string[]).includes(hid)) {
                    (w.holes as string[]).push(hid);
                }
            } else {
                delete layer.holes[hid];
            }
            continue;
        }

        // Update hole.line and clamp offset — build replacement if anything changed
        let newLine = hole.line;
        let newOffset = hole.offset;
        if (hole.line !== owner) {
            newLine = owner;
        }
        const w = layer.lines[owner];
        if (w) {
            const wv0 = layer.vertices[w.vertices[0]];
            const wv1 = layer.vertices[w.vertices[1]];
            if (wv0 && wv1) {
                const wLen = Math.hypot(wv1.x - wv0.x, wv1.y - wv0.y);
                const hw = (hole.properties?.width?.length ?? 900) / 2;
                newOffset = Math.max(hw, Math.min(wLen - hw, newOffset));
            }
        }
        if (newLine !== hole.line || newOffset !== hole.offset) {
            layer.holes[hid] = { ...hole, line: newLine, offset: newOffset };
        }
    }
}

/** Find the wall whose centerline is closest to the hole's approximate world position. */
function findNearestWallForHole(layer: Layer, hole: any): { wallId: string; offset: number } | null {
    // We don't know the hole's world position since its line is invalid.
    // Try all walls and pick the one where projecting the hole's offset makes sense.
    let bestWallId: string | null = null;
    let bestOffset = 0;
    let bestDist = Infinity;

    for (const [wid, w] of Object.entries(layer.lines)) {
        const v0 = layer.vertices[w.vertices[0]];
        const v1 = layer.vertices[w.vertices[1]];
        if (!v0 || !v1) continue;
        const wLen = Math.hypot(v1.x - v0.x, v1.y - v0.y);
        if (wLen < 1) continue;

        // Check if hole offset is in range for this wall
        const hw = (hole.properties?.width?.length ?? 900) / 2;
        if (hole.offset >= hw && hole.offset <= wLen - hw) {
            // Hole fits within this wall — prefer walls with matching thickness
            const thickMatch = Math.abs(
                (w.properties?.thickness?.length ?? 200) -
                (hole.properties?.thickness?.length ?? 200)
            );
            if (thickMatch < bestDist) {
                bestDist = thickMatch;
                bestWallId = wid;
                bestOffset = hole.offset;
            }
        }
    }

    return bestWallId ? { wallId: bestWallId, offset: bestOffset } : null;
}

/**
 * Merges collinear adjacent wall pairs.
 *
 * @param targetVertIds - When provided, ONLY checks these specific vertex IDs for
 *   mergeability. This is O(k) where k = number of lines per vertex (usually 2).
 *   When omitted, falls back to a full O(n) layer scan (used on import/undo).
 */
export function runCollinearMerge(layer: Layer, targetVertIds?: string[]): void {
    let changed = true;
    while (changed) {
        changed = false;

        // Build vertex→lines map — scoped to targetVertIds if provided
        const vWalls = new Map<string, Line[]>();

        if (targetVertIds && targetVertIds.length > 0) {
            // Targeted: only look at lines that touch the specified vertices
            const targetSet = new Set(targetVertIds);
            for (const wall of Object.values(layer.lines)) {
                for (const vid of wall.vertices) {
                    if (targetSet.has(vid)) {
                        if (!vWalls.has(vid)) vWalls.set(vid, []);
                        vWalls.get(vid)!.push(wall);
                    }
                }
            }
        } else {
            // Full scan fallback (import / undo paths)
            for (const wall of Object.values(layer.lines)) {
                for (const vid of wall.vertices) {
                    if (!vWalls.has(vid)) vWalls.set(vid, []);
                    vWalls.get(vid)!.push(wall);
                }
            }
        }

        for (const [vid, lines] of vWalls) {
            if (lines.length !== 2) continue;
            const [w1, w2] = lines;
            const a1 = layer.vertices[w1.vertices[0]], a2 = layer.vertices[w1.vertices[1]];
            const b1 = layer.vertices[w2.vertices[0]], b2 = layer.vertices[w2.vertices[1]];
            if (!a1 || !a2 || !b1 || !b2) continue;

            if (isCollinear(a1, a2, b1) && isCollinear(a1, a2, b2)) {
                const pts = [a1, a2, b1, b2];
                // Compute dominant axis from all four points' bounding box
                const allXs = pts.map(p => p.x), allYs = pts.map(p => p.y);
                const dx = Math.max(...allXs) - Math.min(...allXs);
                const dy = Math.max(...allYs) - Math.min(...allYs);
                pts.sort((a, b) => dx >= dy ? a.x - b.x : a.y - b.y);
                const unique = Array.from(new Set(pts.map(p => p.id)));

                const mid = uuid();
                const defaultMat = {
                    code: 'DEFAULT',
                    color: w1.properties.color,
                    roughness: 0.8,
                    metalness: 0,
                    repeatX: 0,
                    repeatY: 0,
                };
                layer.lines[mid] = {
                    id: mid,
                    type: 'wall',
                    visible: true,
                    selected: false,
                    prototype: 'wall',
                    vertices: [unique[0], unique[unique.length - 1]],
                    holes: [],
                    properties: {
                        thickness: { length: w1.properties.thickness.length },
                        height: { length: w1.properties.height.length },
                        bearingType: w1.properties.bearingType,
                        color: w1.properties.color,
                        alignment: w1.properties.alignment,
                        materialType: w1.properties.materialType ?? 'brickwork'
                    },
                    outer_properties: w1.outer_properties ?? { material: { ...defaultMat } },
                    inner_properties: w1.inner_properties ?? { material: { ...defaultMat } }
                };
                delete layer.lines[w1.id];
                delete layer.lines[w2.id];
                reassignHoles(layer, w1, [mid]);
                reassignHoles(layer, w2, [mid]);
                if (!Object.values(layer.lines).some(w => w.vertices.includes(vid))) {
                    delete layer.vertices[vid];
                }
                // After a merge, both the new wall's vertices become candidates
                if (targetVertIds) {
                    targetVertIds.push(...unique.filter(id => id !== vid));
                }
                changed = true;
                break;
            }
        }
    }
}


export function addWallWithIntersections(
    layer: Layer,
    startId: string,
    endId: string,
    opts: { thickness: number; height: number; color: string; alignment?: Line['properties']['alignment'] }
): void {
    // ── Snap start/end to any coincident vertex (same position, different ID) ──
    // This prevents duplicate overlapping walls when two rooms share a boundary
    // and the user re-clicks an existing vertex position without snapping to its ID.
    const VERTEX_MERGE_TOL = 8; // units: merge if within 8 scene-units
    const resolveVertex = (id: string): string => {
        const v = layer.vertices[id];
        if (!v) return id;
        for (const [otherId, ov] of Object.entries(layer.vertices)) {
            if (otherId !== id && dist2(v, ov) < VERTEX_MERGE_TOL) {
                // Merge: remap every reference to `id` → `otherId`, then delete `id`
                    for (const [wid, w] of Object.entries(layer.lines)) {
                        const v0 = w.vertices[0] === id ? otherId : w.vertices[0];
                        const v1 = w.vertices[1] === id ? otherId : w.vertices[1];
                        if (v0 !== w.vertices[0] || v1 !== w.vertices[1]) {
                            layer.lines[wid] = { ...w, vertices: [v0, v1] };
                        }
                    }
                delete layer.vertices[id];
                return otherId;
            }
        }
        return id;
    };
    startId = resolveVertex(startId);
    endId = resolveVertex(endId);

    const vStart = layer.vertices[startId], vEnd = layer.vertices[endId];
    if (!vStart || !vEnd || startId === endId || dist2(vStart, vEnd) < 2) return;

    const tree = buildWallIndex(layer);
    // Search bbox expanded by max expected wall half-thickness (200 units)
    // so that walls whose centerline lies up to that far from the endpoint
    // are included as T-junction candidates.
    const SEARCH_PAD = 200;
    const candidates = tree.search({
        minX: Math.min(vStart.x, vEnd.x) - SEARCH_PAD,
        minY: Math.min(vStart.y, vEnd.y) - SEARCH_PAD,
        maxX: Math.max(vStart.x, vEnd.x) + SEARCH_PAD,
        maxY: Math.max(vStart.y, vEnd.y) + SEARCH_PAD,
    });

    const newPts = [{ id: startId, t: 0 }, { id: endId, t: 1 }];
    // Use a Map keyed by wallId to avoid duplicate split jobs on the same wall
    const splitJobMap = new Map<string, { splitVid: string; t: number }[]>();

    for (const { wallId } of candidates) {
        const wall = layer.lines[wallId];
        if (!wall) continue;
        const wa = layer.vertices[wall.vertices[0]], wb = layer.vertices[wall.vertices[1]];
        if (!wa || !wb) continue;

        const ip = segmentIntersection(vStart, vEnd, wa, wb);
        if (ip) {
            let vid = Object.values(layer.vertices).find(v => dist2(v, ip) < 4)?.id;
            if (!vid) { vid = uuid(); layer.vertices[vid] = { id: vid, x: ip.x, y: ip.y }; }
            const w1a = Math.hypot(layer.vertices[vid]!.x - wa.x, layer.vertices[vid]!.y - wa.y);
            const w1b = Math.hypot(wb.x - wa.x, wb.y - wa.y);
            const wt = w1b > 0 ? w1a / w1b : 0;
            if (!splitJobMap.has(wallId)) splitJobMap.set(wallId, []);
            splitJobMap.get(wallId)!.push({ splitVid: vid, t: wt });
            
            const n1a = Math.hypot(layer.vertices[vid]!.x - vStart.x, layer.vertices[vid]!.y - vStart.y);
            const n1b = Math.hypot(vEnd.x - vStart.x, vEnd.y - vStart.y);
            const nt = n1b > 0 ? n1a / n1b : 0;
            newPts.push({ id: vid, t: nt });
        } else {
            // Use the wall's half-thickness as the perpendicular tolerance so we
            // detect T-junctions even when the endpoint snapped to a wall face
            // instead of the exact centerline (perp can be up to halfThick away).
            const wallHalfThick = (wall.properties?.thickness?.length ?? 200) / 2 + 4;
            for (const [eid, ev] of [[startId, vStart], [endId, vEnd]] as [string, Vertex][]) {
                const t = pointOnSegment(ev, wa, wb, wallHalfThick);
                if (t !== null) {
                    // Project and snap the endpoint vertex onto the wall centerline.
                    // This ensures the split vertex is exactly on the centerline,
                    // preventing mis-aligned T-junctions and gap artifacts.
                    const projX = wa.x + t * (wb.x - wa.x);
                    const projY = wa.y + t * (wb.y - wa.y);
                    layer.vertices[eid] = { ...layer.vertices[eid], x: projX, y: projY };
                    if (!splitJobMap.has(wallId)) splitJobMap.set(wallId, []);
                    splitJobMap.get(wallId)!.push({ splitVid: eid, t });
                }
            }
            // Reverse T-junction: check if existing wall endpoints lie on the new wall.
            // This handles the case where segmentIntersection rejects a crossing at the
            // endpoint of an existing wall (e.g. drawing through a corner vertex).
            const newHalfThick = opts.thickness / 2 + 4;
            for (const [evid, ev] of [[wall.vertices[0], wa], [wall.vertices[1], wb]] as [string, Vertex][]) {
                if (evid === startId || evid === endId) continue;
                const t = pointOnSegment(ev, vStart, vEnd, newHalfThick);
                if (t !== null) {
                    newPts.push({ id: evid, t });
                }
            }
        }
    }

    // Apply split jobs — each wall split once, sorted by t-param
    for (const [wallId, jobs] of splitJobMap) {
        const w = layer.lines[wallId];
        if (!w) continue;
        const allPts = [{ id: w.vertices[0], t: 0 }, { id: w.vertices[1], t: 1 }];
        for (const job of jobs) allPts.push({ id: job.splitVid, t: job.t });
        allPts.sort((a, b) => a.t - b.t);
        // Deduplicate by t (keep first)
        const dedupPts = [allPts[0]];
        for (let i = 1; i < allPts.length; i++) {
            if (allPts[i].t - dedupPts[dedupPts.length - 1].t > 0.001) dedupPts.push(allPts[i]);
        }
        delete layer.lines[wallId];
        const newSegments: string[] = [];
        for (let i = 0; i < dedupPts.length - 1; i++) {
            if (dedupPts[i].id === dedupPts[i + 1].id) continue;
            const sid = uuid();
            layer.lines[sid] = {
                ...w,
                id: sid,
                holes: [],
                vertices: [dedupPts[i].id, dedupPts[i + 1].id],
                outer_properties: { material: { ...(w.outer_properties?.material ?? { code: 'DEFAULT' }) } },
                inner_properties: { material: { ...(w.inner_properties?.material ?? { code: 'DEFAULT' }) } }
            };
            newSegments.push(sid);
        }
        reassignHoles(layer, w, newSegments);
    }

    const sortedNew = newPts.sort((a, b) => a.t - b.t).filter((p, i, a) => i === 0 || Math.abs(p.t - a[i - 1].t) > 0.001);
    for (let i = 0; i < sortedNew.length - 1; i++) {
        const sid = sortedNew[i].id, eid = sortedNew[i + 1].id;
        if (sid === eid) continue;
        const dup = Object.values(layer.lines).some(w =>
            (w.vertices[0] === sid && w.vertices[1] === eid) ||
            (w.vertices[0] === eid && w.vertices[1] === sid)
        );
        if (!dup) {
            const wid = uuid();
            const defaultMat = {
                code: 'DEFAULT',
                color: opts.color,
                roughness: 0.8,
                metalness: 0,
                repeatX: 0,
                repeatY: 0,
            };
            layer.lines[wid] = {
                id: wid,
                type: 'wall',
                visible: true,
                selected: false,
                prototype: 'wall',
                vertices: [sid, eid],
                holes: [],
                properties: {
                    thickness: { length: opts.thickness },
                    height: { length: opts.height },
                    bearingType: false,
                    color: opts.color,
                    alignment: opts.alignment ?? 'center',
                    materialType: 'brickwork'
                },
                outer_properties: { material: { ...defaultMat } },
                inner_properties: { material: { ...defaultMat } },
            };
        }
    }
    // Scope collinear merge to only vertices involved in this operation
    const involvedVertIds = sortedNew.map(p => p.id);
    for (const jobs of splitJobMap.values()) {
        for (const job of jobs) involvedVertIds.push(job.splitVid);
    }
    runCollinearMerge(layer, involvedVertIds);

    // Repair any inconsistent hole↔wall references from splits/merges
    sanitizeHoles(layer);

    // Safety net: fresh object references for delta detection (see resolveWallIntersections)
    for (const [wid, w] of Object.entries(layer.lines)) {
        layer.lines[wid] = { ...w, vertices: [...w.vertices], holes: [...(w.holes || [])] };
    }
    for (const [vid, v] of Object.entries(layer.vertices)) {
        layer.vertices[vid] = { ...v };
    }
}

/**
 * Post-move intersection resolution.
 * After vertices have been moved, checks all walls touching those vertices for
 * new cross-intersections and T-junctions, splits walls as needed, and merges
 * coincident vertices.
 */
export function resolveWallIntersections(
    layer: Layer,
    movedVertexIds: string[],
    preserveVertexIds?: string[]
): void {
    if (!movedVertexIds.length) return;

    const movedSet = new Set(movedVertexIds);

    // Track ALL vertices created or involved in splits — these must be
    // protected from collinear merge so the topology stays intact.
    const splitVertexIds = new Set<string>();

    // 1. Vertex merge — if a moved vertex is within tolerance of another, merge them.
    //    This is a conservative safety net. The primary vertex-to-vertex snap
    //    happens in snapPoint() during drag (threshold=150). This tolerance
    //    must be SMALL to avoid accidentally merging vertices from different rooms.
    const MERGE_TOL = 8;
    for (const mid of [...movedSet]) {
        const mv = layer.vertices[mid];
        if (!mv) continue;
        for (const [otherId, ov] of Object.entries(layer.vertices)) {
            if (otherId === mid || movedSet.has(otherId)) continue;
            if (dist2(mv, ov) < MERGE_TOL) {
                // Remap all wall references from mid → otherId
                // Create new wall objects so computeFloorDelta detects the change
                for (const [wid, w] of Object.entries(layer.lines)) {
                    const v0 = w.vertices[0] === mid ? otherId : w.vertices[0];
                    const v1 = w.vertices[1] === mid ? otherId : w.vertices[1];
                    if (v0 !== w.vertices[0] || v1 !== w.vertices[1]) {
                        layer.lines[wid] = { ...w, vertices: [v0, v1] };
                    }
                }
                delete layer.vertices[mid];
                movedSet.delete(mid);
                movedSet.add(otherId);
                break;
            }
        }
    }

    // Remove degenerate walls (same start and end vertex)
    for (const [wid, w] of Object.entries(layer.lines)) {
        if (w.vertices[0] === w.vertices[1]) delete layer.lines[wid];
    }

    // Remove duplicate walls (same vertex pair in any direction), transferring holes
    removeDuplicateWalls(layer);

    // ── Iterative intersection resolution ───────────────────────────────
    // Run intersection detection + splitting in a loop. After splitting,
    // newly created segments may cross other walls that weren't candidates
    // in the previous pass. We iterate until no new splits are produced.
    const MAX_PASSES = 5;
    for (let pass = 0; pass < MAX_PASSES; pass++) {
        // 2. Find all walls touching the moved/merged vertices (first pass)
        //    or ALL walls (subsequent passes, to catch cascading splits)
        const wallsToCheck = new Set<string>();
        if (pass === 0) {
            for (const [wid, w] of Object.entries(layer.lines)) {
                if (movedSet.has(w.vertices[0]) || movedSet.has(w.vertices[1])) {
                    wallsToCheck.add(wid);
                }
            }
        } else {
            // On subsequent passes, check walls touching any split vertex
            for (const [wid, w] of Object.entries(layer.lines)) {
                if (splitVertexIds.has(w.vertices[0]) || splitVertexIds.has(w.vertices[1])) {
                    wallsToCheck.add(wid);
                }
            }
        }
        if (wallsToCheck.size === 0) break;

        // 3. Build spatial index and find intersections
        const tree = buildWallIndex(layer);
        const SEARCH_PAD = 300;
        const splitJobMap = new Map<string, { splitVid: string; t: number }[]>();

        for (const affWid of wallsToCheck) {
            const affWall = layer.lines[affWid];
            if (!affWall) continue;
            // Re-read vertex positions fresh each iteration (T-junction snaps
            // may have mutated positions in a previous candidate check)
            const va = layer.vertices[affWall.vertices[0]];
            const vb = layer.vertices[affWall.vertices[1]];
            if (!va || !vb) continue;

            const candidates = tree.search({
                minX: Math.min(va.x, vb.x) - SEARCH_PAD,
                minY: Math.min(va.y, vb.y) - SEARCH_PAD,
                maxX: Math.max(va.x, vb.x) + SEARCH_PAD,
                maxY: Math.max(va.y, vb.y) + SEARCH_PAD,
            });

            for (const { wallId: candId } of candidates) {
                if (candId === affWid) continue;
                const candWall = layer.lines[candId];
                if (!candWall) continue;
                // Skip walls that share a vertex — they are adjacent, not crossing
                const sharedVerts = new Set(affWall.vertices.filter(v => candWall.vertices.includes(v)));
                if (sharedVerts.size > 0) continue;

                // IMPORTANT: Re-read vertex positions fresh to account for
                // T-junction snaps that may have moved vertices earlier in this loop
                const currVa = layer.vertices[affWall.vertices[0]];
                const currVb = layer.vertices[affWall.vertices[1]];
                if (!currVa || !currVb) continue;
                const ca = layer.vertices[candWall.vertices[0]], cb = layer.vertices[candWall.vertices[1]];
                if (!ca || !cb) continue;

                // Cross-intersection
                const ip = segmentIntersection(currVa, currVb, ca, cb);
                if (ip) {
                    let vid = Object.values(layer.vertices).find(v => dist2(v, ip) < 4)?.id;
                    if (!vid) { vid = uuid(); layer.vertices[vid] = { id: vid, x: ip.x, y: ip.y }; }
                    splitVertexIds.add(vid);

                    // Split the affected wall
                    const d1a = Math.hypot(layer.vertices[vid]!.x - currVa.x, layer.vertices[vid]!.y - currVa.y);
                    const d1b = Math.hypot(currVb.x - currVa.x, currVb.y - currVa.y);
                    const t1 = d1b > 0 ? d1a / d1b : 0;
                    if (!splitJobMap.has(affWid)) splitJobMap.set(affWid, []);
                    splitJobMap.get(affWid)!.push({ splitVid: vid, t: t1 });

                    // Split the candidate wall
                    const d2a = Math.hypot(layer.vertices[vid]!.x - ca.x, layer.vertices[vid]!.y - ca.y);
                    const d2b = Math.hypot(cb.x - ca.x, cb.y - ca.y);
                    const t2 = d2b > 0 ? d2a / d2b : 0;
                    if (!splitJobMap.has(candId)) splitJobMap.set(candId, []);
                    splitJobMap.get(candId)!.push({ splitVid: vid, t: t2 });
                } else {
                    // T-junction: check each endpoint of one wall against the other
                    const wallHalfThick = (candWall.properties?.thickness?.length ?? 200) / 2 + 4;
                    const affHalfThick = (affWall.properties?.thickness?.length ?? 200) / 2 + 4;

                    // Check affected wall's endpoints on candidate wall
                    for (const eid of [affWall.vertices[0], affWall.vertices[1]]) {
                        const ev = layer.vertices[eid];
                        if (!ev) continue;
                        const t = pointOnSegment(ev, ca, cb, wallHalfThick);
                        if (t !== null) {
                            // Only snap non-moved vertices to the centerline.
                            // User-moved vertices stay where the user placed them
                            // so the position isn't overridden by the auto-snap.
                            if (!movedSet.has(eid)) {
                                const projX = ca.x + t * (cb.x - ca.x);
                                const projY = ca.y + t * (cb.y - ca.y);
                                layer.vertices[eid] = { ...layer.vertices[eid], x: projX, y: projY };
                            }
                            splitVertexIds.add(eid);
                            if (!splitJobMap.has(candId)) splitJobMap.set(candId, []);
                            splitJobMap.get(candId)!.push({ splitVid: eid, t });
                        }
                    }

                    // Check candidate wall's endpoints on affected wall
                    for (const eid of [candWall.vertices[0], candWall.vertices[1]]) {
                        const ev = layer.vertices[eid];
                        if (!ev) continue;
                        // Re-read affected wall vertices fresh (may have been snapped above)
                        const freshVa = layer.vertices[affWall.vertices[0]];
                        const freshVb = layer.vertices[affWall.vertices[1]];
                        if (!freshVa || !freshVb) continue;
                        const t = pointOnSegment(ev, freshVa, freshVb, affHalfThick);
                        if (t !== null) {
                            const projX = freshVa.x + t * (freshVb.x - freshVa.x);
                            const projY = freshVa.y + t * (freshVb.y - freshVa.y);
                            layer.vertices[eid] = { ...layer.vertices[eid], x: projX, y: projY };
                            splitVertexIds.add(eid);
                            if (!splitJobMap.has(affWid)) splitJobMap.set(affWid, []);
                            splitJobMap.get(affWid)!.push({ splitVid: eid, t });
                        }
                    }
                }
            }
        }

        // 4. Apply split jobs
        if (splitJobMap.size === 0) break; // No more intersections — done

        for (const [wallId, jobs] of splitJobMap) {
            const w = layer.lines[wallId];
            if (!w) continue;
            const wa = layer.vertices[w.vertices[0]], wb = layer.vertices[w.vertices[1]];
            if (!wa || !wb) continue;

            const allPts = [{ id: w.vertices[0], t: 0 }, { id: w.vertices[1], t: 1 }];
            for (const job of jobs) {
                // Recompute t-param from actual positions for consistency
                const sv = layer.vertices[job.splitVid];
                if (!sv) continue;
                const d1 = Math.hypot(sv.x - wa.x, sv.y - wa.y);
                const d2 = Math.hypot(wb.x - wa.x, wb.y - wa.y);
                const t = d2 > 0 ? d1 / d2 : 0;
                allPts.push({ id: job.splitVid, t });
            }
            allPts.sort((a, b) => a.t - b.t);
            // Deduplicate by t
            const dedupPts = [allPts[0]];
            for (let i = 1; i < allPts.length; i++) {
                if (allPts[i].t - dedupPts[dedupPts.length - 1].t > 0.001) dedupPts.push(allPts[i]);
            }
            if (dedupPts.length < 3) continue; // no actual splits needed

            delete layer.lines[wallId];
            const newSegments: string[] = [];
            for (let i = 0; i < dedupPts.length - 1; i++) {
                if (dedupPts[i].id === dedupPts[i + 1].id) continue;
                // Skip if this sub-segment already exists
                const existingWall = Object.values(layer.lines).find(existing =>
                    (existing.vertices[0] === dedupPts[i].id && existing.vertices[1] === dedupPts[i + 1].id) ||
                    (existing.vertices[0] === dedupPts[i + 1].id && existing.vertices[1] === dedupPts[i].id)
                );
                if (existingWall) {
                    newSegments.push(existingWall.id);
                    continue;
                }
                const sid = uuid();
                layer.lines[sid] = {
                    ...w,
                    id: sid,
                    vertices: [dedupPts[i].id, dedupPts[i + 1].id],
                    holes: [],
                    outer_properties: { material: { ...(w.outer_properties?.material ?? { code: 'DEFAULT' }) } },
                    inner_properties: { material: { ...(w.inner_properties?.material ?? { code: 'DEFAULT' }) } }
                };
                newSegments.push(sid);
            }
            reassignHoles(layer, w, newSegments);
        }

        // 5. Clean up degenerate + duplicate walls after this pass
        for (const [wid, w] of Object.entries(layer.lines)) {
            if (w.vertices[0] === w.vertices[1]) delete layer.lines[wid];
        }
        removeDuplicateWalls(layer);
    } // end iteration loop

    // 6. Targeted collinear merge
    // Protect: user-specified preserveVertexIds AND all split-created vertices.
    // Split vertices are junction points in the planar graph — merging them
    // would collapse the topology and cause missing walls / dirty areas.
    const preserveSet = new Set<string>(preserveVertexIds ?? []);
    for (const vid of splitVertexIds) preserveSet.add(vid);

    const mergeTargets = [...movedSet].filter(vid => !preserveSet.has(vid));
    if (mergeTargets.length > 0) {
        runCollinearMerge(layer, mergeTargets);
    }

    // 7. Final global cleanup — remove any remaining degenerate/duplicate walls
    for (const [wid, w] of Object.entries(layer.lines)) {
        if (w.vertices[0] === w.vertices[1]) delete layer.lines[wid];
    }
    removeDuplicateWalls(layer);

    // 8. Repair any inconsistent hole↔wall references from splits/merges
    sanitizeHoles(layer);

    // ── SAFETY NET ──────────────────────────────────────────────────────
    // computeFloorDelta compares wall/vertex objects by REFERENCE.  Any
    // in-place mutation (vertex remap, hole push, property edit, etc.)
    // leaves the reference unchanged, so the delta won't see the change
    // and the worker won't re-render the wall → "missing wall" bug.
    //
    // Instead of hunting every mutation site, we create fresh objects for
    // ALL walls and vertices here.  The cost is one shallow copy per wall
    // (~100-500 walls in a typical scene) — negligible vs. the rendering
    // work it triggers.
    for (const [wid, w] of Object.entries(layer.lines)) {
        layer.lines[wid] = {
            ...w,
            vertices: [...w.vertices],
            holes: [...(w.holes || [])],
        };
    }
    for (const [vid, v] of Object.entries(layer.vertices)) {
        layer.vertices[vid] = { ...v };
    }
}

/** Remove duplicate walls (same vertex pair), transferring holes to survivor */
function removeDuplicateWalls(layer: Layer): void {
    const seenPairs = new Set<string>();
    const wallByPair = new Map<string, Line>();
    for (const [wid, w] of Object.entries(layer.lines)) {
        const key = [w.vertices[0], w.vertices[1]].sort().join('|');
        if (seenPairs.has(key)) {
            const survivor = wallByPair.get(key);
            if (survivor && w.holes?.length) {
                for (const hid of w.holes) {
                    if (!(survivor.holes as string[]).includes(hid)) {
                        (survivor.holes as string[]).push(hid);
                        if (layer.holes[hid]) {
                            layer.holes[hid] = { ...layer.holes[hid], line: survivor.id };
                        }
                    }
                }
            }
            delete layer.lines[wid];
        } else {
            seenPairs.add(key);
            wallByPair.set(key, w);
        }
    }
}

export function lOff(w: Line) {
    const base = w.properties.alignment === 'left' ? w.properties.thickness.length
        : w.properties.alignment === 'right' ? 0
            : w.properties.thickness.length / 2;
    return base + (w.properties.lineOffset ?? 0);
}

export function rOff(w: Line) {
    const base = w.properties.alignment === 'left' ? 0
        : w.properties.alignment === 'right' ? w.properties.thickness.length
            : w.properties.thickness.length / 2;
    return base - (w.properties.lineOffset ?? 0);
}

/** Returns the 6 key face-anchor positions for a wall.
 *  These are NOT topology vertices — they are computed from lOff/rOff + lineOffset
 *  and represent the actual rendered face positions used for display and snapping. */
export function getFaceAnchors(w: Line, vertices: Record<string, { x: number; y: number }>) {
    const va = vertices[w.vertices[0]], vb = vertices[w.vertices[1]];
    if (!va || !vb) return null;
    const dx = vb.x - va.x, dy = vb.y - va.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1) return null;
    const nx = -dy / len, ny = dx / len;
    const lo = lOff(w), ro = rOff(w);
    return {
        refStart: { x: va.x, y: va.y },
        refEnd: { x: vb.x, y: vb.y },
        leftStart: { x: va.x + nx * lo, y: va.y + ny * lo },
        leftEnd: { x: vb.x + nx * lo, y: vb.y + ny * lo },
        rightStart: { x: va.x - nx * ro, y: va.y - ny * ro },
        rightEnd: { x: vb.x - nx * ro, y: vb.y - ny * ro },
    };
}


export function computeJoins(
    lines: Record<string, Line>,
    vertices: Record<string, Vertex>
): Map<string, { start: { left: Pt; right: Pt }; end: { left: Pt; right: Pt }; startIsTee: boolean; endIsTee: boolean }> {
    const res = new Map<string, { start: { left: Pt; right: Pt }; end: { left: Pt; right: Pt }; startIsTee: boolean; endIsTee: boolean }>();

    // ── Direct port of reference helper functions ─────────────────────────────
    const normalize = (v: Pt): Pt => {
        const l = Math.sqrt(v.x * v.x + v.y * v.y);
        if (l < 0.0001) return { x: 1, y: 0 };
        return { x: v.x / l, y: v.y / l };
    };
    const leftNormal = (d: Pt): Pt => ({ x: -d.y, y: d.x });
    const rightNormal = (d: Pt): Pt => ({ x: d.y, y: -d.x });
    const lineIsect = (p1: Pt, d1: Pt, p2: Pt, d2: Pt): Pt | null => {
        const den = d1.x * d2.y - d1.y * d2.x;
        // Tolerate up to ~3 degrees of misalignment (sin(3) ≈ 0.05) to prevent
        // tiny outward spikes/notches when drawing "straight" multi-segment walls.
        if (Math.abs(den) < 0.05) return null;
        const dx = p2.x - p1.x, dy = p2.y - p1.y;
        const t = (dx * d2.y - dy * d2.x) / den;
        return { x: p1.x + t * d1.x, y: p1.y + t * d1.y };
    };

    // ── Build vertex → wall list ─────────────────────────────────────────────
    const vMap = new Map<string, string[]>();
    for (const w of Object.values(lines)) {
        // Invisible walls should not participate in joint cuts or miter with visible walls
        if (w.visible === false) continue;
        
        for (const vid of w.vertices) {
            if (!vMap.has(vid)) vMap.set(vid, []);
            vMap.get(vid)!.push(w.id);
        }
    }

    // ── Get connected neighbors with wall-alignment offsets ──────────────────
    const getMiterInfo = (vid: string, wallId: string) => {
        const v = vertices[vid];
        const wids = vMap.get(vid);
        if (!v || !wids) return { count: 0, canApply: false, left: null as any, right: null as any };

        const connected = wids.map(wid => lines[wid]).filter(Boolean);
        if (connected.length < 1) return { count: 0, canApply: false, left: null, right: null };

        const lineArms = connected.map(line => {
            const isFlipped = line.vertices[0] !== vid;
            const otherId = isFlipped ? line.vertices[0] : line.vertices[1];
            const otherV = vertices[otherId];
            if (!otherV) return { line, angle: 0, otherV: { x: 0, y: 0 }, lo: 0, ro: 0 };

            // "Away" direction from the corner
            return {
                line,
                angle: Math.atan2(otherV.y - v.y, otherV.x - v.x),
                otherV: { x: otherV.x, y: otherV.y },
                // If the arm points v1->v0 (flipped), the left side relative to the *arm*
                // is the right side of the *wall*.
                lo: isFlipped ? rOff(line) : lOff(line),
                ro: isFlipped ? lOff(line) : rOff(line)
            };
        });

        lineArms.sort((a, b) => a.angle - b.angle);

        const currentIndex = lineArms.findIndex(item => item.line.id === wallId);
        if (currentIndex === -1) return { count: connected.length, canApply: false, left: null, right: null };

        const count = lineArms.length;
        const leftItem = lineArms[(currentIndex + 1) % count];
        const rightItem = lineArms[(currentIndex - 1 + count) % count];

        return {
            count,
            canApply: true,
            left: { vertex: leftItem.otherV, lo: leftItem.lo, ro: leftItem.ro },
            right: { vertex: rightItem.otherV, lo: rightItem.lo, ro: rightItem.ro }
        };
    };

    // ── Compute Start Corner Miter (corner = v0) ─────────────────────────────
    const computeStartMiter = (
        corner: Pt, next: Pt, lo: number, ro: number,
        miter: { canApply: boolean; left: any; right: any }
    ) => {
        const outDir = normalize({ x: next.x - corner.x, y: next.y - corner.y });
        const lN = leftNormal(outDir);
        const rN = rightNormal(outDir);

        const defLeft: Pt = { x: corner.x + lN.x * lo, y: corner.y + lN.y * lo };
        const defRight: Pt = { x: corner.x + rN.x * ro, y: corner.y + rN.y * ro };

        let left = defLeft, right = defRight;
        const maxExt = Math.max(lo, ro, (miter.left?.ro || 20), (miter.right?.lo || 20)) * 1000;

        // Left miter — meets left neighbor's RIGHT edge
        if (miter.left) {
            const nDir = normalize({ x: miter.left.vertex.x - corner.x, y: miter.left.vertex.y - corner.y });
            const nRN = rightNormal(nDir);
            const nEdge: Pt = { x: corner.x + nRN.x * miter.left.ro, y: corner.y + nRN.y * miter.left.ro };
            const hit = lineIsect(defLeft, outDir, nEdge, nDir);
            if (hit) {
                const d = Math.hypot(hit.x - corner.x, hit.y - corner.y);
                if (d <= maxExt) left = hit;
                else {
                    const s = maxExt / d;
                    left = { x: corner.x + (hit.x - corner.x) * s, y: corner.y + (hit.y - corner.y) * s };
                }
            }
        }

        // Right miter — meets right neighbor's LEFT edge
        if (miter.right) {
            const nDir = normalize({ x: miter.right.vertex.x - corner.x, y: miter.right.vertex.y - corner.y });
            const nLN = leftNormal(nDir);
            const nEdge: Pt = { x: corner.x + nLN.x * miter.right.lo, y: corner.y + nLN.y * miter.right.lo };
            const hit = lineIsect(defRight, outDir, nEdge, nDir);
            if (hit) {
                const d = Math.hypot(hit.x - corner.x, hit.y - corner.y);
                if (d <= maxExt) right = hit;
                else {
                    const s = maxExt / d;
                    right = { x: corner.x + (hit.x - corner.x) * s, y: corner.y + (hit.y - corner.y) * s };
                }
            }
        }

        return { left, right };
    };

    // ── Compute End Corner Miter (corner = v1) ───────────────────────────────
    // Note: inDir here is va->vb (points FROM prev TO corner). We compute the forward
    // normals and then intersect with the neighbor (which points AWAY from corner).
    const computeEndMiter = (
        prev: Pt, corner: Pt, lo: number, ro: number,
        miter: { canApply: boolean; left: any; right: any }
    ) => {
        const inDir = normalize({ x: corner.x - prev.x, y: corner.y - prev.y });
        const lN = leftNormal(inDir);
        const rN = rightNormal(inDir);

        const defLeft: Pt = { x: corner.x + lN.x * lo, y: corner.y + lN.y * lo };
        const defRight: Pt = { x: corner.x + rN.x * ro, y: corner.y + rN.y * ro };

        let left = defLeft, right = defRight;
        const maxExt = Math.max(lo, ro, (miter.left?.ro || 20), (miter.right?.lo || 20)) * 1000;

        // Left miter — connects to RIGHT neighbor, meets RIGHT neighbor's LEFT edge
        if (miter.right) {
            const nDir = normalize({ x: miter.right.vertex.x - corner.x, y: miter.right.vertex.y - corner.y });
            const nLN = leftNormal(nDir);
            const nEdge: Pt = { x: corner.x + nLN.x * miter.right.lo, y: corner.y + nLN.y * miter.right.lo };
            const hit = lineIsect(defLeft, inDir, nEdge, nDir);
            if (hit) {
                const d = Math.hypot(hit.x - corner.x, hit.y - corner.y);
                if (d <= maxExt) left = hit;
                else {
                    const s = maxExt / d;
                    left = { x: corner.x + (hit.x - corner.x) * s, y: corner.y + (hit.y - corner.y) * s };
                }
            }
        }

        // Right miter — connects to LEFT neighbor, meets LEFT neighbor's RIGHT edge
        if (miter.left) {
            const nDir = normalize({ x: miter.left.vertex.x - corner.x, y: miter.left.vertex.y - corner.y });
            const nRN = rightNormal(nDir);
            const nEdge: Pt = { x: corner.x + nRN.x * miter.left.ro, y: corner.y + nRN.y * miter.left.ro };
            const hit = lineIsect(defRight, inDir, nEdge, nDir);
            if (hit) {
                const d = Math.hypot(hit.x - corner.x, hit.y - corner.y);
                if (d <= maxExt) right = hit;
                else {
                    const s = maxExt / d;
                    right = { x: corner.x + (hit.x - corner.x) * s, y: corner.y + (hit.y - corner.y) * s };
                }
            }
        }

        return { left, right };
    };

    // ── Per-wall computation ──────────────────────────────────────────────────
    for (const wall of Object.values(lines)) {
        const va = vertices[wall.vertices[0]], vb = vertices[wall.vertices[1]];
        if (!va || !vb) continue;

        const lo = lOff(wall);
        const ro = rOff(wall);

        const sMiter = getMiterInfo(wall.vertices[0], wall.id);
        const eMiter = getMiterInfo(wall.vertices[1], wall.id);

        const dir = normalize({ x: vb.x - va.x, y: vb.y - va.y });
        const lN = leftNormal(dir);
        const rN = rightNormal(dir);

        let start = {
            left: { x: va.x + lN.x * lo, y: va.y + lN.y * lo },
            right: { x: va.x + rN.x * ro, y: va.y + rN.y * ro }
        };
        let end = {
            left: { x: vb.x + lN.x * lo, y: vb.y + lN.y * lo },
            right: { x: vb.x + rN.x * ro, y: vb.y + rN.y * ro }
        };

        if (sMiter.canApply) {
            start = computeStartMiter(va, vb, lo, ro, sMiter);
        }
        if (eMiter.canApply) {
            end = computeEndMiter(va, vb, lo, ro, eMiter);
        }

        res.set(wall.id, {
            start,
            end,
            startIsTee: sMiter.count >= 3,
            endIsTee: eMiter.count >= 3,
        });
    }


    return res;
}

export interface WallChunk { pts: number[]; }
export interface HoleRender { id: string; type: 'door' | 'window' | 'sliding' | 'opening'; angle: number; width: number; hinge: Pt; topL: Pt; topR: Pt; botL: Pt; botR: Pt; flipX: boolean; flipZ: boolean; name?: string; }
export interface WallRender { chunks: WallChunk[]; holes: HoleRender[]; }

/** Resolve hole subtype from type+name strings, matching existing project logic */
function resolveHoleType(h: Hole): HoleRender['type'] {
    const t = `${h.type || ''} ${h.name || ''}`.toLowerCase();
    if (t.includes('opening')) return 'opening';
    if (t.includes('sliding')) return 'sliding';
    if (t.includes('window') || (h.properties.height.length > 0 && h.properties.altitude.length > 30)) {
        if (!t.includes('opening')) return 'window';
    }
    if (t.includes('door') || (h.properties.height.length >= 180 && h.properties.altitude.length <= 30)) {
        return 'door';
    }
    // Fallback: use stored type
    if (h.type === 'window') return 'window';
    return 'door';
}

export function computeWallRender(
    wall: Line,
    vertices: Record<string, Vertex>,
    allWalls: Record<string, Line>,
    providedJoins?: Map<string, any>,
    allHoles?: Record<string, Hole>
): WallRender {
    const va = vertices[wall.vertices[0]], vb = vertices[wall.vertices[1]];
    if (!va || !vb) return { chunks: [], holes: [] };

    const { ux, uy, nx, ny, len } = wallDir(va, vb);
    if (len < 1) return { chunks: [], holes: [] };

    const joins = providedJoins ?? computeJoins(allWalls, vertices);
    const jd = joins.get(wall.id);

    // Fallback if joins not computed or wall missing
    const sc = jd?.start ?? { left: { x: va.x + nx * lOff(wall), y: va.y + ny * lOff(wall) }, right: { x: va.x - nx * rOff(wall), y: va.y - ny * rOff(wall) } };
    const ec = jd?.end ?? { left: { x: vb.x + nx * lOff(wall), y: vb.y + ny * lOff(wall) }, right: { x: vb.x - nx * rOff(wall), y: vb.y - ny * rOff(wall) } };

    const lo = lOff(wall), ro = rOff(wall);
    const leftAt = (t: number): Pt => ({ x: va.x + ux * t + nx * lo, y: va.y + uy * t + ny * lo });
    const rightAt = (t: number): Pt => ({ x: va.x + ux * t - nx * ro, y: va.y + uy * t - ny * ro });

    // Handle holes within the wall segments (look up from record)
    const wallHoles = wall.holes
        .map(hid => allHoles?.[hid])
        .filter((h): h is Hole => !!h)
        .sort((a, b) => a.offset - b.offset)
        .filter(h => h.offset - h.properties.width.length / 2 >= 0 && h.offset + h.properties.width.length / 2 <= len);

    const segs: { t1: number; t2: number }[] = [];
    const EPS = 0.1;
    let cur = 0;
    for (const h of wallHoles) {
        if (h.offset - h.properties.width.length / 2 > cur + 0.1) {
            segs.push({ t1: cur, t2: h.offset - h.properties.width.length / 2 });
        }
        cur = h.offset + h.properties.width.length / 2;
    }
    if (cur < len - EPS) segs.push({ t1: cur, t2: len });

    const chunks = segs.map(({ t1, t2 }) => {
        const p1L = t1 === 0 ? sc.left : leftAt(t1);
        const p1R = t1 === 0 ? sc.right : rightAt(t1);
        const p2L = t2 === len ? ec.left : leftAt(t2);
        const p2R = t2 === len ? ec.right : rightAt(t2);

        return {
            pts: [p1L.x, p1L.y, p2L.x, p2L.y, p2R.x, p2R.y, p1R.x, p1R.y]
        };
    });

    const angle = Math.atan2(uy, ux);
    return {
        chunks,
        holes: wallHoles.map(h => ({
            id: h.id, type: resolveHoleType(h), angle, width: h.properties.width.length,
            hinge: leftAt(h.offset - h.properties.width.length / 2),
            topL: leftAt(h.offset - h.properties.width.length / 2),
            topR: leftAt(h.offset + h.properties.width.length / 2),
            botL: rightAt(h.offset - h.properties.width.length / 2),
            botR: rightAt(h.offset + h.properties.width.length / 2),
            flipX: h.flipX ?? false,
            flipZ: h.flipZ ?? false,
            name: h.name,
        }))
    };
}

export function computeHolePoints(wall: Line, vertices: Record<string, Vertex>, offset: number, width: number) {
    const va = vertices[wall.vertices[0]], vb = vertices[wall.vertices[1]];
    if (!va || !vb) return null;
    const { ux, uy, nx, ny } = wallDir(va, vb);
    const lo = lOff(wall), ro = rOff(wall);

    const leftAt = (t: number): Pt => ({ x: va.x + ux * t + nx * lo, y: va.y + uy * t + ny * lo });
    const rightAt = (t: number): Pt => ({ x: va.x + ux * t - nx * ro, y: va.y + uy * t - ny * ro });

    return {
        topL: leftAt(offset - width / 2),
        topR: leftAt(offset + width / 2),
        botL: rightAt(offset - width / 2),
        botR: rightAt(offset + width / 2),
        hinge: leftAt(offset - width / 2),
        angle: Math.atan2(uy, ux)
    };
}

export function validateHolePlacement(wallLen: number, wallHoles: string[], offset: number, width: number, allHoles: Record<string, Hole>) {
    const halfWidth = width / 2;
    const start = offset - halfWidth;
    const end = offset + halfWidth;

    // 1. Boundary check
    if (start < 0 || end > wallLen) return false;

    // 2. Overlap check
    for (const hid of wallHoles) {
        const h = allHoles[hid];
        if (!h) continue;
        const hHalf = h.properties.width.length / 2;
        const hStart = h.offset - hHalf;
        const hEnd = h.offset + hHalf;

        // Check intersection of [start, end] and [hStart, hEnd]
        if (start < hEnd && end > hStart) {
            return false;
        }
    }

    return true;
}

export function checkItemOverlap(
    x: number, y: number, rotation: number, width: number, depth: number,
    layer: Layer,
    candidateWalls?: Line[]
): boolean {
    const halfW = width / 2;
    const halfD = depth / 2;

    const corners = [
        { x: -halfW, y: -halfD },
        { x: halfW, y: -halfD },
        { x: halfW, y: halfD },
        { x: -halfW, y: halfD }
    ].map(p => {
        const cos = Math.cos(rotation);
        const sin = Math.sin(rotation);
        return {
            x: x + p.x * cos - p.y * sin,
            y: y + p.x * sin + p.y * cos
        };
    });

    const TEST_POINTS = [...corners, { x, y }];

    // Use pre-filtered candidate lines if provided by a spatial index query,
    // otherwise fall back to full O(n) scan (backward compat).
    const lines = candidateWalls ?? Object.values(layer.lines);

    for (const wall of lines) {
        const va = layer.vertices[wall.vertices[0]];
        const vb = layer.vertices[wall.vertices[1]];
        if (!va || !vb) continue;

        const thick = wall.properties.thickness.length;
        const halfThick = thick / 2;

        for (const p of TEST_POINTS) {
            const dist = distToSegment(p, va, vb);
            if (dist < halfThick - 0.1) return true; // Overlap detected
        }
    }

    return false;
}

function distToSegment(p: Pt, v: Pt, w: Pt) {
    const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2;
    if (l2 === 0) return Math.sqrt((p.x - v.x) ** 2 + (p.y - v.y) ** 2);
    let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.sqrt((p.x - (v.x + t * (w.x - v.x))) ** 2 + (p.y - (v.y + t * (w.y - v.y))) ** 2);
}

import { snapToWallLine } from './snapping';

export function computeItemSnapping(
    rawX: number, rawY: number, rotation: number, depth: number,
    layer: Layer,
    wallMounted: boolean = false,
    candidateWalls?: Line[]
) {
    let bestSnap = { x: rawX, y: rawY, rotation, wallId: null as string | null, side: null as 'inner' | 'outer' | null };
    let minD = wallMounted ? 500 : 200; // Snap range

    // Use pre-filtered candidate lines from a spatial index query when available.
    const lines = candidateWalls ?? Object.values(layer.lines);

    for (const wall of lines) {
        const va = layer.vertices[wall.vertices[0]];
        const vb = layer.vertices[wall.vertices[1]];
        if (!va || !vb) continue;

        const snap = snapToWallLine({ x: rawX, y: rawY }, wall, layer.vertices);
        if (snap) {
            const d = Math.sqrt((snap.x - rawX) ** 2 + (snap.y - rawY) ** 2);
            if (d < minD) {
                minD = d;
                const thick = wall.properties.thickness.length;
                const wallAngle = Math.atan2(vb.y - va.y, vb.x - va.x);

                const nx = -(vb.y - va.y) / snap.wallLen;
                const ny = (vb.x - va.x) / snap.wallLen;

                const dot = (rawX - snap.x) * nx + (rawY - snap.y) * ny;
                const side = dot > 0 ? 1 : -1;

                bestSnap.x = snap.x + nx * side * (thick / 2 + depth / 2);
                bestSnap.y = snap.y + ny * side * (thick / 2 + depth / 2);

                bestSnap.rotation = wallAngle + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
                bestSnap.wallId = wall.id;
                // CCW normal (nx, ny) points to the LEFT of va→vb, which is the OUTER side
                // per Line.ts (outer_properties = left side, inner_properties = right side).
                bestSnap.side = side > 0 ? 'outer' : 'inner';
            }
        }
    }

    return bestSnap;
}
