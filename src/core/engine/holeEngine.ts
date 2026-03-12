import { v4 as uuid } from 'uuid';
import type { Floor } from '../models/Scene';
import type { Hole } from '../models/Hole';

export const holeEngine = {
    addHole: (floor: Floor, wallId: string, hole: Omit<Hole, 'id'>) => {
        const wall = floor.walls[wallId];
        if (!wall) return null;

        const id = uuid();
        const newHole = { ...hole, id } as Hole;

        // Store in global floor record
        floor.holes[id] = newHole;

        // Add ID to wall
        wall.holes.push(id);

        return id;
    },

    updateHole: (floor: Floor, id: string, updates: Partial<Hole>) => {
        const hole = floor.holes[id];
        if (!hole) return;

        if (updates.properties) {
            hole.properties = { ...hole.properties, ...updates.properties };
        }
        if (updates.asset_urls) {
            hole.asset_urls = { ...hole.asset_urls, ...updates.asset_urls };
        }
        if (updates.materials) {
            hole.materials = { ...hole.materials, ...updates.materials };
        }

        const { properties, asset_urls, materials, ...rest } = updates;
        Object.assign(hole, rest);
    },

    deleteHole: (floor: Floor, wallId: string, holeId: string) => {
        // Remove from floor global record
        delete floor.holes[holeId];

        // Remove from wall lookup
        const wall = floor.walls[wallId];
        if (wall) {
            wall.holes = wall.holes.filter((id) => id !== holeId);
        }
    },
};
