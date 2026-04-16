import type { Layer, Vertex, Line, Item, Hole } from '../models/Scene';

interface ExtractedRoomData {
    filteredVertices: Record<string, Vertex>;
    filteredLines: Record<string, Line>;
    filteredHoles: Record<string, Hole>;
    filteredItems: Record<string, Item>;
}

/**
 * Helper function to check if a point is inside a polygon defined by a set of vertices.
 * Uses the ray-casting algorithm.
 */
function isPointInPolygon(point: { x: number; y: number }, polygon: { x: number; y: number }[]): boolean {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i].x, yi = polygon[i].y;
        const xj = polygon[j].x, yj = polygon[j].y;

        const intersect = ((yi > point.y) !== (yj > point.y))
            && (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

/**
 * Extracts all elements associated with a specific area (room).
 * This includes enclosing walls, holes in those walls, and items inside the room.
 */
export function extractTargetRoomData(layer: Layer, targetAreaId: string): ExtractedRoomData {
    const area = layer.areas[targetAreaId];
    if (!area) {
        return { filteredVertices: {}, filteredLines: {}, filteredHoles: {}, filteredItems: {} };
    }

    const filteredVertices: Record<string, Vertex> = {};
    const filteredLines: Record<string, Line> = {};
    const filteredHoles: Record<string, Hole> = {};
    const filteredItems: Record<string, Item> = {};

    // 1. Enclosing Vertices
    area.vertices.forEach(vId => {
        if (layer.vertices[vId]) {
            filteredVertices[vId] = layer.vertices[vId];
        }
    });

    // 2. Enclosing Lines (Walls)
    Object.entries(layer.lines).forEach(([lId, line]) => {
        if (area.vertices.includes(line.vertices[0]) && area.vertices.includes(line.vertices[1])) {
            filteredLines[lId] = line;
            
            // 3. Holes on these walls
            Object.entries(layer.holes).forEach(([hId, hole]) => {
                if (hole.line === lId) {
                    filteredHoles[hId] = hole;
                }
            });
        }
    });

    // 4. Items (Spatial containment check)
    const polygon = area.vertices.map(vId => ({
        x: layer.vertices[vId]?.x || 0,
        y: layer.vertices[vId]?.y || 0
    }));

    Object.entries(layer.items).forEach(([iId, item]) => {
        // Use point-in-polygon to determine if item is inside the room
        const isInside = isPointInPolygon({ x: item.x, y: item.y }, polygon);

        if (isInside || (item as any).areaId === targetAreaId) {
            filteredItems[iId] = item;
        }
    });

    return { filteredVertices, filteredLines, filteredHoles, filteredItems };
}

/**
 * Ensures float precision by returning a copy of the vertices with rounded coordinates.
 */
export function ensureFloatPrecision(vertices: Record<string, Vertex>): Record<string, Vertex> {
    const result: Record<string, Vertex> = {};
    Object.entries(vertices).forEach(([id, v]) => {
        result[id] = {
            ...v,
            x: Number(v.x.toFixed(3)),
            y: Number(v.y.toFixed(3))
        };
    });
    return result;
}

/**
 * Custom JSON serialization to preserve exactly 3 decimal places for x and y.
 */
export function customStringify(obj: any): string {
    let jsonString = JSON.stringify(obj);

    // Replace x and y coordinate values to show as numbers with 3 decimal places
    jsonString = jsonString.replace(/"x":\s*(-?\d+(?:\.\d+)?)/g, (_match, number) => {
        const formatted = parseFloat(number).toFixed(3);
        return `"x": ${formatted}`;
    });

    jsonString = jsonString.replace(/"y":\s*(-?\d+(?:\.\d+)?)/g, (_match, number) => {
        const formatted = parseFloat(number).toFixed(3);
        return `"y": ${formatted}`;
    });

    return jsonString;
}
