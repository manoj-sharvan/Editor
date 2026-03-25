import type { Layer, Area } from '../models/Scene';
import { detectRooms } from '../geometry/areaBuilder';
import { v4 as uuid } from 'uuid';
import { wallEngine } from './wallEngine';

export const areaEngine = {
    recomputeAreas: (layer: Layer) => {
        const detected = detectRooms(layer.lines, layer.vertices, layer.areas);
        const manual = Object.fromEntries(
            Object.entries(layer.areas).filter(([id]) => !id.startsWith('auto_'))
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
            properties: {
                height: { length: 2800 },
                type,
                label,
            },
            ceiling_properties: {
                isvisible: true,
                thickness: 152.4, // 6 inch
                material: {
                    color: '#ffffff',
                    roughness: 0.8,
                    metalness: 0,
                    //mapUrl: "textures/LowResolution/Wood/Wood%20floor%20/Wood091A_4K-PNG_LR_Color.jpg"
                }
            },
            floor_properties: {
                isvisible: true,
                thickness: 20,
                material: {
                    color: '#ffffff',
                    roughness: 0.8,
                    metalness: 0,
                    //mapUrl: "textures/LowResolution/Wood/Wood%20floor%20/Wood091A_4K-PNG_LR_Color.jpg"
                }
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
};
