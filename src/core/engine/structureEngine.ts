import { v4 as uuid } from 'uuid';
import type { Layer } from '../models/Scene';
import type { Structure, StructureMaterialConfig } from '../models/Structure';

const defaultStructureMaterialProperty: StructureMaterialConfig = {
    roughness: 0.7,
    metalness: 0.1,
    opacity: 1,
    color: '#cccccc',
    textureId: null,
    mapUrl: null,
    normalUrl: null,
    roughnessUrl: null,
    metalnessUrl: null,
    aoUrl: null,
    emissionUrl: null,
    displacementUrl: null,
    repeat: [1, 1],
    rotation: 0,
    flipY: false,
};

export const structureEngine = {
    addStructure: (layer: Layer, structure: Omit<Structure, 'id'>) => {
        const id = uuid();
        layer.structures[id] = { ...structure, id } as Structure;
        return id;
    },

    deleteStructure: (layer: Layer, id: string) => {
        delete layer.structures[id];
    },

    updateStructure: (layer: Layer, id: string, updates: Partial<Structure>) => {
        const structure = layer.structures[id];
        if (!structure) return;

        const updated = { ...structure };

        if (updates.properties) {
            updated.properties = { ...structure.properties, ...updates.properties };
        }

        if (updates.materials) {
            updated.materials = { ...structure.materials, ...updates.materials };
        }

        const { properties, materials, ...rest } = updates;
        
        // Normalize rotation to [0, 2*PI)
        if (rest.rotation !== undefined) {
            const TWO_PI = Math.PI * 2;
            rest.rotation = ((rest.rotation % TWO_PI) + TWO_PI) % TWO_PI;
        }

        Object.assign(updated, rest);

        layer.structures[id] = updated;
    },

    copyStructure: (layer: Layer, id: string, offsetX = 500, offsetY = 500): string | null => {
        const structure = layer.structures[id];
        if (!structure) return null;

        const newId = uuid();
        layer.structures[newId] = {
            ...structure,
            id: newId,
            x: structure.x + offsetX,
            y: structure.y + offsetY,
            isLock: false,
        };
        return newId;
    },

    defaultStructureMaterialProperty,
};
