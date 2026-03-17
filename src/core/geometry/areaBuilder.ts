import type { Wall, Vertex, Area } from '../models/Scene';

function buildAdjacency(walls: Record<string, Wall>): Map<string, string[]> {
    const adj = new Map<string, string[]>();
    for (const wall of Object.values(walls)) {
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

function stableId(vertexIds: string[]): string {
    const minIdx = vertexIds.reduce((bestIdx, vid, i) => (vid < vertexIds[bestIdx] ? i : bestIdx), 0);
    const canonical = [...vertexIds.slice(minIdx), ...vertexIds.slice(0, minIdx)].join(',');
    let hash = 5381;
    for (let i = 0; i < canonical.length; i++) {
        hash = ((hash << 5) + hash) ^ canonical.charCodeAt(i);
        hash |= 0;
    }
    return `auto_${Math.abs(hash)}`;
}

const ROOM_COLOURS = ['#112233', '#1a1a3a', '#0d2233', '#192233', '#0a1a2a', '#131a2e', '#1e2a3a', '#0e1f33', '#162030', '#1a2535'];

export function detectRooms(walls: Record<string, Wall>, vertices: Record<string, Vertex>, existingAreas: Record<string, Area> = {}): Record<string, Area> {
    const validWalls = Object.values(walls).filter(w => vertices[w.vertices[0]] && vertices[w.vertices[1]]);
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
    for (const area of Object.values(existingAreas)) {
        if (area.properties?.label?.startsWith('Room ')) {
            const num = parseInt(area.properties.label.replace('Room ', ''), 10);
            if (!isNaN(num) && num > maxRoomNum) {
                maxRoomNum = num;
            }
        }
    }
    let nextRoomNum = maxRoomNum + 1;
    let nextColorIdx = maxRoomNum; // rough approximation for color variation

    detected.forEach(({ vertexIds }) => {
        const id = stableId(vertexIds);
        if (existingAreas[id]) {
            result[id] = existingAreas[id];
        } else {
            result[id] = {
                id,
                type: 'area',
                visible: true,
                selected: false,
                prototype: 'area',
                vertices: vertexIds,
                holes: [],
                properties: {
                    height: { length: 2800 },
                    type: 'room',
                    label: `Room ${nextRoomNum++}`,
                },
                ceiling_properties: {
                    isvisible: true,
                    thickness: 152.4, // 6 inch
                    material: { color: '#ffffff', roughness: 0.8, metalness: 0, mapUrl: "textures/LowResolution/Wood/Wood%20floor%20/Wood091A_4K-PNG_LR_Color.jpg" }
                },
                floor_properties: {
                    isvisible: true,
                    thickness: 20,
                    material: { color: ROOM_COLOURS[nextColorIdx++ % ROOM_COLOURS.length], roughness: 0.8, metalness: 0, mapUrl: "textures/LowResolution/Wood/Wood%20floor%20/Wood091A_4K-PNG_LR_Color.jpg" }
                }
            };
        }
    });
    return result;
}
