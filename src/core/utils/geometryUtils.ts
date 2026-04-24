import type { Layer } from '../models/Scene';

export interface BoundingBox {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    centerX: number;
    centerY: number;
    width: number;
    height: number;
}

/**
 * Calculates the bounding box of all vertices in a layer.
 */
export function getLayerBoundingBox(layer: Layer): BoundingBox | null {
    const vertices = layer.vertices;
    const ids = Object.keys(vertices);
    if (ids.length === 0) return null;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const id of ids) {
        const v = vertices[id];
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
    }

    // Handle structures/items if they extend beyond vertices?
    // Usually vertices define the walls which are the main focus.
    
    // Also check structures
    if (layer.structures) {
        for (const s of Object.values(layer.structures)) {
            const hw = (s.properties?.width?.length || 0) / 2;
            const hd = (s.properties?.depth?.length || 0) / 2;
            if (s.x - hw < minX) minX = s.x - hw;
            if (s.x + hw > maxX) maxX = s.x + hw;
            if (s.y - hd < minY) minY = s.y - hd;
            if (s.y + hd > maxY) maxY = s.y + hd;
        }
    }

    // Also check items
    if (layer.items) {
        for (const i of Object.values(layer.items)) {
            const hw = (i.properties?.width?.length || 0) / 2;
            const hd = (i.properties?.depth?.length || 0) / 2;
            if (i.x - hw < minX) minX = i.x - hw;
            if (i.x + hw > maxX) maxX = i.x + hw;
            if (i.y - hd < minY) minY = i.y - hd;
            if (i.y + hd > maxY) maxY = i.y + hd;
        }
    }

    if (minX === Infinity) return null;

    return {
        minX,
        maxX,
        minY,
        maxY,
        centerX: (minX + maxX) / 2,
        centerY: (minY + maxY) / 2,
        width: maxX - minX,
        height: maxY - minY
    };
}
