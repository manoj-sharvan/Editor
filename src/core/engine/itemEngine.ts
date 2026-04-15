import { v4 as uuid } from 'uuid';
import type { Layer, Item } from '../models/Scene';
import type { MaterialConfig } from '../models/Item';

export const itemEngine = {
    addItem: (layer: Layer, item: Omit<Item, 'id'>) => {
        const id = uuid();
        layer.items[id] = { ...item, id } as Item;
        return id;
    },

    deleteItem: (layer: Layer, id: string) => {
        delete layer.items[id];
    },

    updateItem: (layer: Layer, id: string, updates: Partial<Item>) => {
        const item = layer.items[id];
        if (!item) return;

        const updated = { ...item };

        // Deep-merge properties (prevents losing depth/height/altitude when only width is updated)
        if (updates.properties) {
            updated.properties = { ...item.properties, ...updates.properties };
        }

        // Deep-merge materials
        if (updates.materials) {
            updated.materials = { ...item.materials, ...updates.materials };
        }

        // The rest can be shallow-assigned, excluding already-merged keys
        const { properties, materials, ...rest } = updates;

        // Normalize rotation to [0, 2*PI)
        if (rest.rotation !== undefined) {
            const TWO_PI = Math.PI * 2;
            rest.rotation = ((rest.rotation % TWO_PI) + TWO_PI) % TWO_PI;
        }

        Object.assign(updated, rest);

        layer.items[id] = updated;
    },

    /** Copy an item with an offset */
    copyItem: (layer: Layer, itemId: string, offsetX = 500, offsetY = 500): string | null => {
        const item = layer.items[itemId];
        if (!item) return null;

        const newId = uuid();
        layer.items[newId] = {
            ...item,
            id: newId,
            x: item.x + offsetX,
            y: item.y + offsetY,
            isLock: false,
            selected: false,
        };
        return newId;
    },

    /** Mirror an item (create a flipped copy) */
    mirrorItem: (layer: Layer, itemId: string): string | null => {
        const item = layer.items[itemId];
        if (!item) return null;

        const newId = uuid();
        layer.items[newId] = {
            ...item,
            id: newId,
            x: item.x + 500,
            y: item.y,
            flipX: !item.flipX,
            isLock: false,
            selected: false,
        };
        return newId;
    },

    /** Update a specific material override on an item (replaces editorStore.updateMaterialOverride) */
    updateMaterialOverride: (layer: Layer, itemId: string, meshName: string, config: Partial<MaterialConfig>) => {
        const item = layer.items[itemId];
        if (!item) return;

        const updated = { ...item };

        if (!updated.materials) {
            updated.materials = {};
        }
        updated.materials[meshName] = { ...updated.materials[meshName], ...config } as MaterialConfig;

        layer.items[itemId] = updated;
    },
};
