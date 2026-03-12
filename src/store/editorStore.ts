import { create } from 'zustand';
import type { Item, MaterialConfig } from '../core/models/Item';
import { v4 as uuid } from 'uuid';
import { AssetRegistry } from '../core/scene/AssetRegistry';

interface EditorState {
    items: Record<string, Item>;
    selectedItemId: string | null;

    // Actions
    addItem: (assetId: string, position?: { x: number; y: number; z: number }) => void;
    updateItem: (id: string, updates: Partial<Item>) => void;
    deleteItem: (id: string) => void;

    selectItem: (id: string | null) => void;

    updateMaterialOverride: (itemId: string, meshName: string, config: MaterialConfig) => void;
}

export const useEditorStore = create<EditorState>((set) => ({
    items: {},
    selectedItemId: null,

    addItem: (assetId, position = { x: 0, y: 0, z: 0 }) => {
        const id = uuid();
        const def = AssetRegistry[assetId];
        const newItem: Item = {
            id,
            assetId,
            x: position.x,
            y: position.z, // Map 3D plane XZ to 2D XY
            rotation: 0,
            flipX: false,
            flipZ: false,
            type: 'item',
            visible: true,
            selected: false,
            prototype: 'item',
            properties: {
                width: { length: def?.defaultSize.w ?? 1000 },
                depth: { length: def?.defaultSize.d ?? 600 },
                height: { length: def?.defaultSize.h ?? 800 },
                altitude: { length: position.y }
            },
            materials: {}
        };

        set((state) => ({
            items: { ...state.items, [id]: newItem },
            selectedItemId: id // Auto-select new item
        }));
    },

    updateItem: (id, updates) => {
        set((state) => {
            if (!state.items[id]) return state;

            return {
                items: {
                    ...state.items,
                    [id]: { ...state.items[id], ...updates }
                }
            };
        });
    },

    deleteItem: (id) => {
        set((state) => {
            const newItems = { ...state.items };
            delete newItems[id];
            return {
                items: newItems,
                selectedItemId: state.selectedItemId === id ? null : state.selectedItemId
            };
        });
    },

    selectItem: (id) => set({ selectedItemId: id }),

    updateMaterialOverride: (itemId, meshName, config) => {
        set((state) => {
            const item = state.items[itemId];
            if (!item) return state;

            const materials = { ...item.materials };
            materials[meshName] = { ...materials[meshName], ...config };

            return {
                items: {
                    ...state.items,
                    [itemId]: { ...item, materials }
                }
            };
        });
    }
}));
