import { v4 as uuid } from 'uuid';
import type { Layer } from '../models/Scene';
import type { Hole } from '../models/Hole';

export const holeEngine = {
    addHole: (layer: Layer, wallId: string, hole: Omit<Hole, 'id'>) => {
        const wall = layer.lines[wallId];
        if (!wall) return null;

        const id = uuid();
        const newHole = { ...hole, id } as Hole;

        // Store in global layer record
        layer.holes[id] = newHole;

        // Clone wall and add ID to wall
        layer.lines[wallId] = { ...wall, holes: [...wall.holes, id] };

        return id;
    },

    updateHole: (layer: Layer, id: string, updates: Partial<Hole>) => {
        const hole = layer.holes[id];
        if (!hole) return;

        const updated = { ...hole };

        if (updates.properties) {
            updated.properties = { ...hole.properties, ...updates.properties };
        }
        if (updates.asset_urls) {
            updated.asset_urls = { ...hole.asset_urls, ...updates.asset_urls };
        }
        if (updates.materials) {
            updated.materials = { ...hole.materials, ...updates.materials };
        }

        const { properties, asset_urls, materials, ...rest } = updates;
        Object.assign(updated, rest);

        layer.holes[id] = updated;
    },

    deleteHole: (layer: Layer, wallId: string, holeId: string) => {
        // Remove from layer global record
        delete layer.holes[holeId];

        // Remove from wall lookup immutably
        const wall = layer.lines[wallId];
        if (wall) {
            layer.lines[wallId] = { ...wall, holes: wall.holes.filter((id) => id !== holeId) };
        }
    },
};
