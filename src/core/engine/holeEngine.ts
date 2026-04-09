import { v4 as uuid } from 'uuid';
import type { Layer } from '../models/Scene';
import type { Hole, HoleMaterialConfig } from '../models/Hole';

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

    /** Copy a hole on the same wall, placing it adjacent with overlap checking */
    copyHole: (layer: Layer, holeId: string, gapMM = 200): string | null => {
        const hole = layer.holes[holeId];
        if (!hole) return null;

        const wall = layer.lines[hole.line];
        if (!wall) return null;

        const va = layer.vertices[wall.vertices[0]];
        const vb = layer.vertices[wall.vertices[1]];
        if (!va || !vb) return null;

        const wallLen = Math.sqrt((vb.x - va.x) ** 2 + (vb.y - va.y) ** 2);
        if (wallLen === 0) return null;

        const holeWidth = hole.properties.width.length;

        const isOverlap = (offset: number): boolean => {
            const start = offset - holeWidth / 2;
            const end = offset + holeWidth / 2;
            if (start < 0 || end > wallLen) return true;

            return wall.holes.some(hid => {
                const h = layer.holes[hid];
                if (!h) return false;
                const hStart = h.offset - h.properties.width.length / 2;
                const hEnd = h.offset + h.properties.width.length / 2;
                return Math.max(start, hStart) < Math.min(end, hEnd) - 0.001;
            });
        };

        // Try right of original, then left
        const rightOffset = hole.offset + holeWidth + gapMM;
        const leftOffset = hole.offset - holeWidth - gapMM;
        let finalOffset: number;

        if (!isOverlap(rightOffset)) {
            finalOffset = rightOffset;
        } else if (!isOverlap(leftOffset)) {
            finalOffset = leftOffset;
        } else {
            return null; // No space available
        }

        const newId = uuid();
        layer.holes[newId] = {
            ...hole,
            id: newId,
            offset: finalOffset,
            line: hole.line,
            selected: false,
        };
        layer.lines[hole.line] = {
            ...wall,
            holes: [...wall.holes, newId],
        };
        return newId;
    },

    /** Update a specific material override on a hole */
    updateMaterialOverride: (layer: Layer, holeId: string, meshName: string, config: Partial<HoleMaterialConfig>) => {
        const hole = layer.holes[holeId];
        if (!hole) return;

        const updated = { ...hole };
        if (!updated.materials) {
            updated.materials = {};
        }
        updated.materials[meshName] = { ...updated.materials[meshName], ...config } as HoleMaterialConfig;
        layer.holes[holeId] = updated;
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
