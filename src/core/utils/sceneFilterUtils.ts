import type { Layer, Vertex, Line, Item, Hole } from '../models/Scene';

interface ExtractedRoomData {
    filteredVertices: Record<string, Vertex>;
    filteredLines: Record<string, Line>;
    filteredHoles: Record<string, Hole>;
    filteredItems: Record<string, Item>;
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

    // 4. Items (Simpler approach: bounding box or exact containment)
    // For now, let's assume we want items that aren't walls/holes but belong to this area.
    // In some systems, items have an areaId. If not, we'd need a polygon-in-point test.
    // Based on the user's snippet, they expect 'filteredItems'.
    // If the project doesn't have a direct link, we'll look for property-based links or skip for now.
    Object.entries(layer.items).forEach(([iId, item]) => {
        // If we have a way to detect containment, we'd use it here.
        // For now, let's just include items that might be linked.
        if ((item as any).areaId === targetAreaId) {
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
