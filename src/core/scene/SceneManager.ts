import type { Item } from '../models/Item';
import { resourceCache } from './ResourceCache';

export class SceneManager {
    private static instance: SceneManager;
    private items: Map<string, Item> = new Map();

    private constructor() { }

    public static getInstance(): SceneManager {
        if (!SceneManager.instance) {
            SceneManager.instance = new SceneManager();
        }
        return SceneManager.instance;
    }

    public syncItems(items: Item[]) {
        // Simple diffing could go here if needed
        this.items.clear();
        items.forEach(item => this.items.set(item.id, item));
    }

    public getItem(id: string): Item | undefined {
        return this.items.get(id);
    }

    public getAllItems(): Item[] {
        return Array.from(this.items.values());
    }

    public async ResourceCache(assetId: string) {
        return await resourceCache.loadAsset(assetId);
    }
}

export const sceneManager = SceneManager.getInstance();
