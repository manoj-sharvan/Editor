import type { Layer, Area, ExternalArea } from '../models/Scene';
import { detectRooms } from '../geometry/areaBuilder';
import { v4 as uuid } from 'uuid';
import { wallEngine } from './wallEngine';

export const areaEngine = {
    recomputeAreas: (layer: Layer, allLayers?: Record<string, Layer>) => {
        const detected = detectRooms(layer.lines, layer.vertices, layer.areas, allLayers, layer.isBasement, layer.basementHeight);

        // Build a set of vertex-set signatures for all detected rooms so we can
        // identify legacy (non-auto_) areas that represent the same polygon.
        // Without this, importing a project whose rooms have UUID IDs would
        // produce duplicates: the old UUID room is kept as "manual" AND a new
        // auto_ room is created for the same polygon.
        const detectedVertSigs = new Set<string>();
        for (const area of Object.values(detected)) {
            const sig = [...area.vertices].sort().join(',');
            detectedVertSigs.add(sig);
        }

        const manual = Object.fromEntries(
            Object.entries(layer.areas).filter(([id, area]) => {
                if (id.startsWith('auto_')) return false; // handled by detected
                // Skip legacy UUID areas whose vertex polygon matches a detected room
                const sig = [...area.vertices].sort().join(',');
                return !detectedVertSigs.has(sig);
            })
        );
        layer.areas = { ...detected, ...manual };
    },

    addArea: (layer: Layer, vertexIds: string[], type: Area['properties']['type'], label = 'Room') => {
        const id = uuid();
        layer.areas[id] = {
            id,
            type: 'area',
            visible: true,
            selected: false,
            prototype: 'area',
            vertices: vertexIds,
            holes: [],
            misc: {},
            properties: {
                height: { length: 3048 },
                type,
                label,
                areaColor: '#ffffff',
            },
            ceiling_properties: {
                isvisible: true,
                thickness: 152.4, // 6 inch
                material: {
                    code: 'DEFAULT',
                    color: '#ffffff',
                    roughness: 0.8,
                    metalness: 0,
                    repeatX: 304.8,
                    repeatY: 304.8,
                },
                materialType: 'concrete'
            },
            floor_properties: {
                isvisible: true,
                thickness: 20,
                material: {
                    code: 'DEFAULT',
                    color: '#ffffff',
                    roughness: 0.8,
                    metalness: 0,
                    repeatX: 304.8,
                    repeatY: 304.8,
                    mapUrl: "textures/LowResolution/Wood/Wood%20floor%20/Wood091A_4K-PNG_LR_Color.jpg",
                },
                materialType: 'stone'
            }
        };
        return id;
    },

    deleteArea: (layer: Layer, id: string) => {
        const area = layer.areas[id];
        if (area && area.vertices) {
            const areaVerts = new Set(area.vertices);

            // Build vertex sets for all OTHER areas so we can detect shared boundary walls.
            // A wall whose vertices are claimed by another area must not be deleted.
            const otherAreaVertSets = Object.entries(layer.areas)
                .filter(([aid]) => aid !== id)
                .map(([, a]) => new Set<string>(a.vertices));

            const wallsToDelete: string[] = [];
            for (const wid of Object.keys(layer.lines)) {
                const wall = layer.lines[wid];
                const wallVerts = wall.vertices;
                if (wallVerts.every(v => areaVerts.has(v))) {
                    // Skip walls that are shared with another area (boundary walls).
                    const sharedByOther = otherAreaVertSets.some(s => wallVerts.every(v => s.has(v)));
                    if (sharedByOther) continue;
                    wallsToDelete.push(wid);
                }
            }
            for (const wid of wallsToDelete) {
                wallEngine.deleteWall(layer, wid);
            }
        }
        delete layer.areas[id];
    },

    updateArea: (layer: Layer, id: string, updates: Partial<Area>) => {
        const area = layer.areas[id];
        if (!area) return;

        const updated = { ...area };

        if (updates.properties) {
            updated.properties = { ...area.properties, ...updates.properties };
        }
        if (updates.ceiling_properties) {
            updated.ceiling_properties = {
                ...area.ceiling_properties,
                ...updates.ceiling_properties,
                material: { ...area.ceiling_properties.material, ...(updates.ceiling_properties.material || {}) }
            };
        }
        if (updates.floor_properties) {
            updated.floor_properties = {
                ...area.floor_properties,
                ...updates.floor_properties,
                material: { ...area.floor_properties.material, ...(updates.floor_properties.material || {}) }
            };
        }

        const { properties, ceiling_properties, floor_properties, ...rest } = updates;
        Object.assign(updated, rest);

        layer.areas[id] = updated;
    },

    /**
     * Copy an area with all its walls, holes, and vertices at an offset.
     */
    copyArea: (layer: Layer, areaId: string, offsetX = 500, offsetY = 500): string | null => {
        const original = layer.areas[areaId];
        if (!original) return null;

        const areaVertSet = new Set(original.vertices);

        // Step 1: Copy vertices
        const vertexMapping: Record<string, string> = {};
        for (const vid of original.vertices) {
            const v = layer.vertices[vid];
            if (!v) continue;
            const newVid = uuid();
            layer.vertices[newVid] = { ...v, id: newVid, x: v.x + offsetX, y: v.y + offsetY };
            vertexMapping[vid] = newVid;
        }

        // Step 2: Copy walls whose both vertices belong to this area
        const lineMapping: Record<string, string> = {};
        for (const [lid, line] of Object.entries(layer.lines)) {
            const [v0, v1] = line.vertices;
            if (!areaVertSet.has(v0) || !areaVertSet.has(v1)) continue;
            const newLid = uuid();
            lineMapping[lid] = newLid;
            layer.lines[newLid] = {
                ...line,
                id: newLid,
                vertices: [vertexMapping[v0], vertexMapping[v1]],
                holes: [], // populated in step 3
                selected: false,
            };
        }

        // Step 3: Copy holes on copied walls
        const newHoleIds: string[] = [];
        for (const [, hole] of Object.entries(layer.holes)) {
            const newLineId = lineMapping[hole.line];
            if (!newLineId) continue;
            const newHid = uuid();
            newHoleIds.push(newHid);
            layer.holes[newHid] = {
                ...hole,
                id: newHid,
                line: newLineId,
                selected: false,
            };
            layer.lines[newLineId].holes.push(newHid);
        }

        // Step 4: Create new area
        const newAreaId = uuid();
        const newVertexIds = original.vertices.map(vid => vertexMapping[vid]);
        layer.areas[newAreaId] = {
            ...original,
            id: newAreaId,
            name: `${original.name ?? 'Room'} Copy`,
            vertices: newVertexIds,
            holes: newHoleIds,
            selected: false,
        };

        return newAreaId;
    },

    addExternalArea: (layer: Layer, vertexIds: string[], properties?: Partial<ExternalArea['properties']>) => {
        const id = uuid();
        if (!layer.externalAreas) layer.externalAreas = {};
        layer.externalAreas[id] = {
            id,
            type: 'external_area',
            visible: true,
            selected: false,
            prototype: 'external_area',
            vertices: vertexIds,
            closed: true,
            properties: {
                height: { length: 0 },
                thickness: { length: 20 },
                type: 'patio',
                label: 'Site Area',
                ...properties
            },
            material: {
                color: '#8B9A46',
                roughness: 0.8,
                metalness: 0,
            }
        };
        return id;
    },

    updateExternalArea: (layer: Layer, id: string, updates: Partial<ExternalArea>) => {
        if (!layer.externalAreas) return;
        const area = layer.externalAreas[id];
        if (!area) return;

        const updated = { ...area };

        if (updates.properties) {
            updated.properties = { ...area.properties, ...updates.properties };
        }
        if (updates.material) {
            updated.material = { ...area.material, ...updates.material };
        }

        const { properties, material, ...rest } = updates;
        Object.assign(updated, rest);

        layer.externalAreas[id] = updated;
    },

    /** Copy an external area with offset */
    copyExternalArea: (layer: Layer, areaId: string, offsetX = 500, offsetY = 500): string | null => {
        if (!layer.externalAreas) return null;
        const original = layer.externalAreas[areaId];
        if (!original) return null;

        const newVertexIds: string[] = [];
        for (const vid of original.vertices) {
            const v = layer.vertices[vid];
            if (!v) continue;
            const newVid = uuid();
            layer.vertices[newVid] = { ...v, id: newVid, x: v.x + offsetX, y: v.y + offsetY };
            newVertexIds.push(newVid);
        }

        const newId = uuid();
        layer.externalAreas[newId] = {
            ...original,
            id: newId,
            vertices: newVertexIds,
            isLock: false,
            selected: false,
        };
        return newId;
    },

    deleteExternalArea: (layer: Layer, id: string) => {
        if (!layer.externalAreas) return;
        delete layer.externalAreas[id];
    },

    moveExternalArea: (layer: Layer, id: string, dx: number, dy: number) => {
        if (!layer.externalAreas) return;
        const area = layer.externalAreas[id];
        if (!area || area.isLock) return;

        area.vertices.forEach(vid => {
            const v = layer.vertices[vid];
            if (v) {
                v.x += dx;
                v.y += dy;
            }
        });
    },
};
