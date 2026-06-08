import type { Line, Vertex, Area, Layer } from '../models/Scene';

function buildAdjacency(lines: Record<string, Line>): Map<string, string[]> {
    const adj = new Map<string, string[]>();
    for (const wall of Object.values(lines)) {
        const v0 = wall.vertices[0], v1 = wall.vertices[1];
        if (!adj.has(v0)) adj.set(v0, []);
        if (!adj.has(v1)) adj.set(v1, []);
        adj.get(v0)!.push(v1);
        adj.get(v1)!.push(v0);
    }
    return adj;
}

function sortNeighborsByAngle(adj: Map<string, string[]>, vertices: Record<string, Vertex>): void {
    adj.forEach((neighbors, vid) => {
        const v = vertices[vid];
        if (!v) return;
        neighbors.sort((a, b) => {
            const va = vertices[a], vb = vertices[b];
            if (!va || !vb) return 0;
            return Math.atan2(va.y - v.y, va.x - v.x) - Math.atan2(vb.y - v.y, vb.x - v.x);
        });
        const seen = new Set<string>();
        const deduped: string[] = [];
        for (const n of neighbors) { if (!seen.has(n)) { seen.add(n); deduped.push(n); } }
        neighbors.length = 0; neighbors.push(...deduped);
    });
}

function walkFace(startFrom: string, startTo: string, adj: Map<string, string[]>, visited: Set<string>): string[] {
    const face: string[] = [];
    let current = startFrom, next = startTo;
    for (let i = 0; i < 500; i++) {
        const edgeKey = `${current}->${next}`;
        if (visited.has(edgeKey)) break;
        visited.add(edgeKey);
        face.push(current);
        const neighbors = adj.get(next);
        if (!neighbors || neighbors.length === 0) break;
        const idx = neighbors.indexOf(current);
        if (idx === -1) break;
        const nextIdx = (idx - 1 + neighbors.length) % neighbors.length;
        const newNext = neighbors[nextIdx];
        current = next; next = newNext;
        if (current === startFrom) break;
    }
    return face;
}

function signedArea(vertexIds: string[], vertices: Record<string, Vertex>): number {
    let area = 0;
    const n = vertexIds.length;
    for (let i = 0; i < n; i++) {
        const vi = vertices[vertexIds[i]], vj = vertices[vertexIds[(i + 1) % n]];
        if (!vi || !vj) return 0;
        area += vi.x * vj.y - vj.x * vi.y;
    }
    return area / 2;
}

export function stableId(vertexIds: string[]): string {
    const minIdx = vertexIds.reduce((bestIdx, vid, i) => (vid < vertexIds[bestIdx] ? i : bestIdx), 0);
    const canonical = [...vertexIds.slice(minIdx), ...vertexIds.slice(0, minIdx)].join(',');
    let hash = 5381;
    for (let i = 0; i < canonical.length; i++) {
        hash = ((hash << 5) + hash) ^ canonical.charCodeAt(i);
        hash |= 0;
    }
    return `auto_${Math.abs(hash)}`;
}

/**
 * Generate a unique room color using golden-ratio hue rotation in HSL space.
 * Produces visually distinct dark colors that maintain the professional aesthetic.
 */
function generateRoomColor(index: number): string {
    // Golden ratio conjugate (~0.618) maximizes hue distance between successive indices
    const hue = (index * 137.508) % 360;
    const saturation = 20 + (index % 3) * 5; // 20-30%
    const lightness = 13 + (index % 4) * 2;  // 13-19%
    return hslToHex(hue, saturation, lightness);
}

function hslToHex(h: number, s: number, l: number): string {
    s /= 100; l /= 100;
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => {
        const k = (n + h / 30) % 12;
        const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
        return Math.round(255 * color).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
}

export function detectRooms(lines: Record<string, Line>, vertices: Record<string, Vertex>, existingAreas: Record<string, Area> = {}, allLayers?: Record<string, Layer>, isBasement?: boolean, basementHeight?: number): Record<string, Area> {
    const validWalls = Object.values(lines).filter(w => vertices[w.vertices[0]] && vertices[w.vertices[1]]);
    if (validWalls.length < 2) return {};
    const adj = buildAdjacency(Object.fromEntries(validWalls.map(w => [w.id, w])));
    sortNeighborsByAngle(adj, vertices);
    const visited = new Set<string>(), detected: { vertexIds: string[]; area: number }[] = [];
    for (const wall of validWalls) {
        for (const [from, to] of [[wall.vertices[0], wall.vertices[1]], [wall.vertices[1], wall.vertices[0]]] as [string, string][]) {
            if (visited.has(`${from}->${to}`)) continue;
            const face = walkFace(from, to, adj, visited);
            if (face.length >= 3) {
                const area = signedArea(face, vertices);
                if (area > 1000) detected.push({ vertexIds: face, area });
            }
        }
    }
    detected.sort((a, b) => b.area - a.area);
    const result: Record<string, Area> = {};

    let maxRoomNum = 0;
    // Collect color indices already used by existing areas to avoid duplicates
    const usedColorIndices = new Set<number>();
    const areasToScan: Area[] = allLayers 
        ? Object.values(allLayers).flatMap(l => Object.values(l.areas || {}) as Area[])
        : Object.values(existingAreas);

    for (const area of areasToScan) {
        if (area.properties?.label?.startsWith('Room ')) {
            const num = parseInt(area.properties.label.replace('Room ', ''), 10);
            if (!isNaN(num) && num > maxRoomNum) {
                maxRoomNum = num;
            }
            if (!isNaN(num)) usedColorIndices.add(num - 1);
        }
    }
    let nextRoomNum = maxRoomNum + 1;
    let nextColorIdx = 0;
    // Advance to the first unused color index
    while (usedColorIndices.has(nextColorIdx)) nextColorIdx++;

    // Build a vertex-signature → existing area lookup so we can also match
    // legacy areas that have UUID IDs instead of auto_ IDs.
    // This preserves user-customised materials, labels, and colors on import.
    const existingBySig = new Map<string, Area>();
    for (const area of Object.values(existingAreas)) {
        const sig = [...area.vertices].sort().join(',');
        existingBySig.set(sig, area);
    }

    // Build a geometric signature (centroid + signed area) for every existing
    // area. When a neighbouring room is drawn that shares a wall, an extra
    // T-junction vertex is inserted into this room's `vertices[]`, which
    // changes both its `stableId` and its sorted-vertex signature — but the
    // polygon's centroid and area remain effectively identical. Matching on
    // those two scalars lets us preserve the original area's id/label/color.
    type GeomSig = { area: Area; cx: number; cy: number; signedArea: number };
    const existingGeom: GeomSig[] = [];
    for (const area of Object.values(existingAreas)) {
        const verts = area.vertices.map(vid => vertices[vid]).filter(Boolean);
        if (verts.length < 3) continue;
        let sa = 0, cx = 0, cy = 0;
        for (let i = 0; i < verts.length; i++) {
            const v0 = verts[i];
            const v1 = verts[(i + 1) % verts.length];
            const cross = v0.x * v1.y - v1.x * v0.y;
            sa += cross;
            cx += (v0.x + v1.x) * cross;
            cy += (v0.y + v1.y) * cross;
        }
        sa *= 0.5;
        if (Math.abs(sa) < 1e-3) continue;
        cx /= (6 * sa);
        cy /= (6 * sa);
        existingGeom.push({ area, cx, cy, signedArea: sa });
    }

    // Compute centroid + signed area for a detected face's vertex IDs.
    const computeGeom = (vertexIds: string[]): { cx: number; cy: number; sa: number } | null => {
        const verts = vertexIds.map(vid => vertices[vid]).filter(Boolean);
        if (verts.length < 3) return null;
        let sa = 0, cx = 0, cy = 0;
        for (let i = 0; i < verts.length; i++) {
            const v0 = verts[i];
            const v1 = verts[(i + 1) % verts.length];
            const cross = v0.x * v1.y - v1.x * v0.y;
            sa += cross;
            cx += (v0.x + v1.x) * cross;
            cy += (v0.y + v1.y) * cross;
        }
        sa *= 0.5;
        if (Math.abs(sa) < 1e-3) return null;
        return { cx: cx / (6 * sa), cy: cy / (6 * sa), sa };
    };

    // Track which existing areas have already been claimed by a detected face
    // so two faces never end up sharing the same identity.
    const claimedExistingIds = new Set<string>();

    detected.forEach(({ vertexIds }, index) => {
        const id = stableId(vertexIds);
        // Direct match by auto_ ID
        if (existingAreas[id] && !claimedExistingIds.has(id)) {
            result[id] = { ...existingAreas[id], id, vertices: vertexIds };
            claimedExistingIds.add(id);
            return;
        }

        // Fallback 1: match by vertex signature (handles legacy UUID-keyed areas).
        const sig = [...vertexIds].sort().join(',');
        const legacy = existingBySig.get(sig);
        if (legacy && !claimedExistingIds.has(legacy.id)) {
            // Migrate legacy area under the new stable ID, preserving all properties
            result[id] = { ...legacy, id, vertices: vertexIds };
            claimedExistingIds.add(legacy.id);
            return;
        }

        // Fallback 2: match by polygon geometry (centroid + signed area).
        // This handles the case where a neighbouring room insertion added a
        // T-junction vertex onto this room's shared wall — the vertex IDs no
        // longer match but the polygon footprint is essentially unchanged.
        const newGeom = computeGeom(vertexIds);
        if (newGeom) {
            // Tolerances: 1mm centroid drift, 0.1% relative area drift.
            const CENTROID_TOL = 1.0;
            const AREA_REL_TOL = 0.001;
            let bestMatch: GeomSig | null = null;
            let bestDist = Infinity;
            for (const g of existingGeom) {
                if (claimedExistingIds.has(g.area.id)) continue;
                const areaRel = Math.abs(g.signedArea - newGeom.sa) / Math.max(Math.abs(g.signedArea), 1);
                if (areaRel > AREA_REL_TOL) continue;
                const d = Math.hypot(g.cx - newGeom.cx, g.cy - newGeom.cy);
                if (d > CENTROID_TOL) continue;
                if (d < bestDist) { bestDist = d; bestMatch = g; }
            }
            if (bestMatch) {
                // Reuse the existing area's identity and properties under the new ID.
                result[id] = { ...bestMatch.area, id, vertices: vertexIds };
                claimedExistingIds.add(bestMatch.area.id);
                return;
            }
        }

        // No match — this is a genuinely new room.
        result[id] = {
                    id,
                    type: 'area',
                    visible: true,
                    selected: false,
                    prototype: 'area',
                    vertices: vertexIds,
                    holes: [],
                    misc: {},
                    properties: {
                        height: { length: isBasement && basementHeight !== undefined ? basementHeight : 3048 },
                        type: 'room',
                        label: isBasement 
                            ? (detected.length > 1 ? `Basement ${index + 1}` : 'Basement') 
                            : `Room ${nextRoomNum++}`,
                         areaColor: generateRoomColor(nextColorIdx),
                    },
                    ceiling_properties: {
                        height : isBasement && basementHeight !== undefined ? basementHeight : 3048,
                        isvisible: true,
                        thickness: 152.4, // 6 inch
                        material: { code: 'DEFAULT', color: '#ffffff', roughness: 0.8, metalness: 0, repeatX: 304.8, repeatY: 304.8 }
                    },
                    floor_properties: {
                        isvisible: true,
                        thickness: 20,
                        material: { code: 'DEFAULT', color: '#ffffff', roughness: 0.8, metalness: 0, repeatX: 304.8, repeatY: 304.8,
                            mapUrl: "textures/LowResolution/Wood/Wood%20floor%20/Wood091A_4K-PNG_LR_Color.jpg" }
                    }
                };
        // Advance to the next unused color index
        nextColorIdx++;
        while (usedColorIndices.has(nextColorIdx)) nextColorIdx++;
    });
    return result;
}
