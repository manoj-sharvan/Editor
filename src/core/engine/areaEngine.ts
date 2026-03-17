import type { Floor, Area } from '../models/Scene';
import { detectRooms } from '../geometry/areaBuilder';
import { v4 as uuid } from 'uuid';

export const areaEngine = {
    recomputeAreas: (floor: Floor) => {
        const detected = detectRooms(floor.walls, floor.vertices, floor.areas);
        const manual = Object.fromEntries(
            Object.entries(floor.areas).filter(([id]) => !id.startsWith('auto_'))
        );
        floor.areas = { ...detected, ...manual };
    },

    addArea: (floor: Floor, vertexIds: string[], type: Area['properties']['type'], label = 'Room') => {
        const id = uuid();
        floor.areas[id] = {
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
                    mapUrl: "textures/LowResolution/Wood/Wood%20floor%20/Wood091A_4K-PNG_LR_Color.jpg"
                }
            },
            floor_properties: {
                isvisible: true,
                thickness: 20,
                material: {
                    color: '#ffffff',
                    roughness: 0.8,
                    metalness: 0,
                    mapUrl: "textures/LowResolution/Wood/Wood%20floor%20/Wood091A_4K-PNG_LR_Color.jpg"
                }
            }
        };
        return id;
    },

    deleteArea: (floor: Floor, id: string) => {
        delete floor.areas[id];
    },

    updateArea: (floor: Floor, id: string, updates: Partial<Area>) => {
        const area = floor.areas[id];
        if (!area) return;

        if (updates.properties) {
            area.properties = { ...area.properties, ...updates.properties };
        }
        if (updates.ceiling_properties) {
            area.ceiling_properties = {
                ...area.ceiling_properties,
                ...updates.ceiling_properties,
                material: { ...area.ceiling_properties.material, ...(updates.ceiling_properties.material || {}) }
            };
        }
        if (updates.floor_properties) {
            area.floor_properties = {
                ...area.floor_properties,
                ...updates.floor_properties,
                material: { ...area.floor_properties.material, ...(updates.floor_properties.material || {}) }
            };
        }

        const { properties, ceiling_properties, floor_properties, ...rest } = updates;
        Object.assign(area, rest);
    },
};
