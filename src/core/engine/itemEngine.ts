import { v4 as uuid } from 'uuid';
import type { Floor, Item } from '../models/Scene';
import type { MaterialConfig } from '../models/Item';

export const itemEngine = {
    addItem: (floor: Floor, item: Omit<Item, 'id'>) => {
        const id = uuid();
        floor.items[id] = { ...item, id } as Item;
        return id;
    },

    deleteItem: (floor: Floor, id: string) => {
        delete floor.items[id];
    },

    updateItem: (floor: Floor, id: string, updates: Partial<Item>) => {
        const item = floor.items[id];
        if (!item) return;

        // Deep-merge properties (prevents losing depth/height/altitude when only width is updated)
        if (updates.properties) {
            item.properties = { ...item.properties, ...updates.properties };
        }

        // Deep-merge materials
        if (updates.materials) {
            item.materials = { ...item.materials, ...updates.materials };
        }

        // The rest can be shallow-assigned, excluding already-merged keys
        const { properties, materials, ...rest } = updates;
        Object.assign(item, rest);
    },

    /** Update a specific material override on an item (replaces editorStore.updateMaterialOverride) */
    updateMaterialOverride: (floor: Floor, itemId: string, meshName: string, config: Partial<MaterialConfig>) => {
        const item = floor.items[itemId];
        if (!item) return;

        if (!item.materials) {
            item.materials = {};
        }
        item.materials[meshName] = { ...item.materials[meshName], ...config } as MaterialConfig;
    },
};
