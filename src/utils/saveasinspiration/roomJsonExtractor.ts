import type { Project, Vertex, Line, Hole, Area, Item, Structure } from '../../core/models/Scene';

/**
 * Utility to extract and serialize a specific room's JSON data for AI Room Inspiration.
 * Adapted from the old editor to work with the new SceneStore structure (mm to cm conversion).
 */

/**
 * Helper function to check if point is inside polygon
 */
function isPointInPolygon(point: { x: number; y: number }, polygon: { x: number; y: number }[]): boolean {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        if (
            ((polygon[i].y > point.y) !== (polygon[j].y > point.y)) &&
            point.x < ((polygon[j].x - polygon[i].x) * (point.y - polygon[i].y)) / (polygon[j].y - polygon[i].y) + polygon[i].x
        ) {
            inside = !inside;
        }
    }
    return inside;
}

/**
 * Helper to ensure mm -> cm conversion and float precision
 */
function toCm(val: number): number {
    return parseFloat((val / 10).toFixed(4));
}

/**
 * Helper function to ensure float precision and coordinate conversion for all numeric values
 */
function processGeometry(obj: any): any {
    if (obj === null || obj === undefined) return obj;
    if (typeof obj === 'number') {
        return toCm(obj);
    }
    if (Array.isArray(obj)) return obj.map(processGeometry);
    if (typeof obj === 'object') {
        const result: any = {};
        for (const [key, value] of Object.entries(obj)) {
            // Only convert x, y, z, offset, lengths etc if they represent dimensions in mm
            if (['x', 'y', 'z', 'offset', 'width', 'height', 'depth', 'thickness', 'length', 'altitude'].includes(key) && typeof value === 'number') {
                result[key] = toCm(value);
            } else if (typeof value === 'object') {
                result[key] = processGeometry(value);
            } else {
                result[key] = value;
            }
        }
        return result;
    }
    return obj;
}

/**
 * Helper to get overlapping wall holes from neighbor rooms
 */
function getOverlappingWallHoles(
    currentWall: Line,
    allWalls: Line[],
    allVertices: Record<string, Vertex>,
    allHoles: Record<string, Hole>
): Hole[] {
    const v1 = allVertices[currentWall.vertices[0]];
    const v2 = allVertices[currentWall.vertices[1]];
    if (!v1 || !v2) return [];

    const dx1 = v2.x - v1.x;
    const dy1 = v2.y - v1.y;
    const len1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
    if (len1 < 0.001) return [];

    const dir1x = dx1 / len1;
    const dir1y = dy1 / len1;

    const EPS = 0.001;
    const overlappingWall = allWalls.find((w) => {
        if (w.id === currentWall.id) return false;
        const wa1 = allVertices[w.vertices[0]];
        const wa2 = allVertices[w.vertices[1]];
        if (!wa1 || !wa2) return false;

        const dx2 = wa2.x - wa1.x;
        const dy2 = wa2.y - wa1.y;
        const len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
        if (len2 < 0.001) return false;

        const dir2x = dx2 / len2;
        const dir2y = dy2 / len2;

        const dot = dir1x * dir2x + dir1y * dir2y;
        if (Math.abs(dot) < 0.9999) return false;

        const distToLine = Math.abs(
            (v2.y - v1.y) * wa1.x - (v2.x - v1.x) * wa1.y + v2.x * v1.y - v2.y * v1.x
        ) / len1;

        // Use a threshold relative to thickness
        const MAX_DISTANCE_MM = currentWall.properties?.thickness?.length ?? 50;
        if (distToLine > MAX_DISTANCE_MM) return false;

        const projectPointToLine = (baseX: number, baseY: number, dirX: number, dirY: number, vx: number, vy: number) =>
            dirX * (vx - baseX) + dirY * (vy - baseY);

        const a0 = 0;
        const a1 = len1;
        const b0 = projectPointToLine(v1.x, v1.y, dir1x, dir1y, wa1.x, wa1.y);
        const b1 = projectPointToLine(v1.x, v1.y, dir1x, dir1y, wa2.x, wa2.y);
        const minA = Math.min(a0, a1);
        const maxA = Math.max(a0, a1);
        const minB = Math.min(b0, b1);
        const maxB = Math.max(b0, b1);
        const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
        return overlap > EPS;
    });

    if (!overlappingWall) return [];

    const overlapHoleIds = overlappingWall.holes || [];
    if (overlapHoleIds.length === 0) return [];

    const o1 = allVertices[overlappingWall.vertices[0]];
    const o2 = allVertices[overlappingWall.vertices[1]];
    if (!o1 || !o2) return [];

    const dx2 = o2.x - o1.x;
    const dy2 = o2.y - o1.y;
    const len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
    const dir2x = dx2 / len2;
    const dir2y = dy2 / len2;

    const mirroredHoles: Hole[] = [];

    for (const holeId of overlapHoleIds) {
        const hole = allHoles[holeId];
        if (!hole) continue;

        const offsetDistance = (hole.offset ?? 0);
        const holePosX = o1.x + dir2x * offsetDistance;
        const holePosY = o1.y + dir2y * offsetDistance;

        const relativeOffsetX = holePosX - v1.x;
        const relativeOffsetY = holePosY - v1.y;
        const projection = relativeOffsetX * dir1x + relativeOffsetY * dir1y;
        const absoluteOffsetInWall = projection;

        if (absoluteOffsetInWall >= 0 && absoluteOffsetInWall <= len1) {
            mirroredHoles.push({
                ...hole,
                id: `${hole.id}_mirror_${currentWall.id}`,
                line: currentWall.id,
                offset: absoluteOffsetInWall,
            });
        }
    }

    return mirroredHoles;
}

/**
 * Custom JSON serialization to preserve decimal places and ensure all coordinates are processed
 */
function customStringify(obj: any): string {
    const processedObj = processGeometry(obj);
    return JSON.stringify(processedObj);
}

/**
 * Processes an area and its properties
 */
function processArea(areaObj: Area): any {
    const processed = { ...areaObj } as any;

    if (!processed.misc) {
        processed.misc = {};
    }

    if (processed.properties) {
        processed.properties = { ...processed.properties };
    }

    if (processed.floor_properties && processed.floor_properties.material) {
        if (processed.floor_properties.material.mapUrl) {
            processed.floor_properties.texture_url = processed.floor_properties.material.mapUrl;
        }
    }

    if (processed.ceiling_properties && processed.ceiling_properties.material) {
        if (processed.ceiling_properties.material.mapUrl) {
            processed.ceiling_properties.texture_url = processed.ceiling_properties.material.mapUrl;
        }
    }

    return processed;
}

/**
 * Main function to extract room JSON for AI API
 */
export function extractRoomJson(project: Project, areaId: string): string {
    // Find the layer that contains this area
    let layerId = project.selectedLayer;
    let layer = project.layers[layerId];

    if (!layer?.areas?.[areaId]) {
        // Search in other layers
        const foundLayerId = Object.keys(project.layers).find(id => project.layers[id].areas?.[areaId]);
        if (foundLayerId) {
            layerId = foundLayerId;
            layer = project.layers[layerId];
        }
    }

    if (!layer || !layer.areas?.[areaId]) return '';

    const area = layer.areas[areaId];
    if (!area) return '';

    const areaVertexIds = area.vertices || [];

    const filteredVertices: Record<string, Vertex> = {};
    areaVertexIds.forEach(vertexId => {
        if (layer.vertices[vertexId]) {
            filteredVertices[vertexId] = layer.vertices[vertexId];
        }
    });

    const filteredLines: Record<string, Line> = {};
    Object.values(layer.lines || {}).forEach((line: Line) => {
        if (line.vertices && line.vertices.length === 2) {
            const [v1, v2] = line.vertices;
            if (areaVertexIds.includes(v1) && areaVertexIds.includes(v2)) {
                filteredLines[line.id] = line;
            }
        }
    });

    const filteredHoles: Record<string, Hole> = {};
    const allWallsArray = Object.values(layer.lines || {});
    const filteredLineIds = new Set(Object.keys(filteredLines));

    Object.values(filteredLines).forEach((line: Line) => {
        if (line.holes && line.holes.length > 0) {
            line.holes.forEach((holeId: string) => {
                if (layer.holes[holeId]) {
                    filteredHoles[holeId] = layer.holes[holeId];
                }
            });
        }

        const neighborHoles = getOverlappingWallHoles(
            line,
            allWallsArray,
            layer.vertices,
            layer.holes
        );

        neighborHoles.forEach((mirroredHole: Hole) => {
            filteredHoles[mirroredHole.id] = mirroredHole;
        });
    });

    Object.values(layer.holes || {}).forEach((hole: Hole) => {
        if (hole && hole.line && filteredLineIds.has(hole.line)) {
            if (!filteredHoles[hole.id]) {
                filteredHoles[hole.id] = hole;
            }
        }
    });

    // Post-process holes for backend compatibility
    const processedHoles: Record<string, any> = {};
    Object.entries(filteredHoles).forEach(([hId, hole]) => {
        const processedHole = { ...hole } as any;

        // 1. Ensure assetId_3D is in asset_urls
        if (!processedHole.asset_urls) {
            processedHole.asset_urls = {};
        }
        if (processedHole.assetId && !processedHole.asset_urls.assetId_3D) {
            processedHole.asset_urls.assetId_3D = Number(processedHole.assetId);
        } else if (processedHole.asset_urls.assetId_3D === undefined) {
            processedHole.asset_urls.assetId_3D = null;
        }

        // 2. Convert offset to ratio
        if (processedHole.line && filteredLines[processedHole.line]) {
            const line = filteredLines[processedHole.line];
            const v1 = layer.vertices[line.vertices[0]];
            const v2 = layer.vertices[line.vertices[1]];
            if (v1 && v2) {
                const dx = v2.x - v1.x;
                const dy = v2.y - v1.y;
                const len = Math.sqrt(dx * dx + dy * dy);
                if (len > 0) {
                    processedHole.offset = (processedHole.offset ?? 0) / len;
                }
            }
        }
        processedHoles[hId] = processedHole;
    });

    const polygon = areaVertexIds.map(vertexId => ({
        x: layer.vertices[vertexId]?.x || 0,
        y: layer.vertices[vertexId]?.y || 0
    }));

    const filteredItems: Record<string, Item> = {};
    Object.values(layer.items || {}).forEach((item: Item) => {
        if (item.x !== undefined && item.y !== undefined) {
            const isInside = isPointInPolygon({ x: item.x, y: item.y }, polygon);
            if (isInside) {
                const processedItem = { ...item };
                if (typeof processedItem.rotation === 'number') {
                    processedItem.rotation = processedItem.rotation * (180 / Math.PI);
                }
                filteredItems[processedItem.id] = processedItem;
            }
        }
    });

    const filteredStructures: Record<string, Structure> = {};
    Object.values(layer.structures || {}).forEach((s: Structure) => {
        if (s.x !== undefined && s.y !== undefined) {
            const isInside = isPointInPolygon({ x: s.x, y: s.y }, polygon);
            if (isInside) {
                const processedStructure = { ...s };
                if (typeof processedStructure.rotation === 'number') {
                    processedStructure.rotation = processedStructure.rotation * (180 / Math.PI);
                }
                filteredStructures[processedStructure.id] = processedStructure;
            }
        }
    });

    const areaData = {
        unit: 'm', // Match old editor unit to prevent backend validation failure
        layers: {
            [layerId]: {
                ...layer,
                vertices: filteredVertices,
                lines: filteredLines,
                holes: processedHoles,
                items: filteredItems,
                structures: filteredStructures,
                areas: {
                    [areaId]: processArea(area)
                }
            }
        },
        selectedLayer: layerId,
        meta: {
            export_timestamp: new Date().toISOString(),
            format_version: "2.1",
            generated_by: "Zlendo_Updated_Editor_v2.0",
            session_id: Date.now()
        }
    };

    return customStringify(areaData);
}
