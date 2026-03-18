import { Container } from 'pixi.js';
import { Asset2D } from './Asset2D';
import type { Item } from '../models/Item';

/**
 * PixiJS-based 2D renderer for layer items.
 * Manages a PixiJS Container layer and syncs items from the Zustand store.
 */
export class Renderer2D {
    private layer: Container;
    private assets: Map<string, Asset2D> = new Map();
    private onSelect?: (id: string | null) => void;
    private onUpdate?: (id: string, updates: Partial<Item>) => void;
    private zoom: number = 1;

    constructor(
        layer: Container,
        onSelect?: (id: string | null) => void,
        onUpdate?: (id: string, updates: Partial<Item>) => void
    ) {
        this.layer = layer;
        this.onSelect = onSelect;
        this.onUpdate = onUpdate;
    }

    public setZoom(zoom: number): void {
        this.zoom = zoom;
    }

    public getAsset(id: string): Asset2D | undefined {
        return this.assets.get(id);
    }

    public addItem(item: Item): void {
        if (this.assets.has(item.id)) return;

        const asset = new Asset2D(item);
        this.assets.set(item.id, asset);
        this.layer.addChild(asset.container);

        // Click to select
        asset.container.on('pointerdown', (e) => {
            e.stopPropagation();
            this.onSelect?.(item.id);
        });

        // Drag support
        let dragging = false;
        let dragStart = { x: 0, y: 0 };
        let origPos = { x: 0, y: 0 };

        asset.container.on('pointerdown', (e) => {
            dragging = true;
            const pt = e.global;
            dragStart = { x: pt.x, y: pt.y };
            origPos = { x: asset.container.x, y: asset.container.y };
            asset.container.zIndex = 100;
        });

        // Use global pointermove/pointerup to handle drag outside the element
        const onMove = (e: PointerEvent) => {
            if (!dragging) return;
            const dx = (e.clientX - dragStart.x) / this.zoom;
            const dy = (e.clientY - dragStart.y) / this.zoom;
            asset.container.position.set(origPos.x + dx, origPos.y + dy);
        };

        const onUp = () => {
            if (!dragging) return;
            dragging = false;
            asset.container.zIndex = 0;
            this.onUpdate?.(item.id, {
                x: asset.container.x,
                y: asset.container.y,
            });
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);

        // Store cleanup reference on the container
        (asset.container as any).__cleanup = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
    }

    public removeItem(id: string): void {
        const asset = this.assets.get(id);
        if (asset) {
            const cleanup = (asset.container as any).__cleanup;
            if (cleanup) cleanup();
            asset.destroy();
            this.assets.delete(id);
        }
    }

    public updateItem(id: string, item: Item): void {
        const asset = this.assets.get(id);
        if (asset) {
            asset.item = item;
            asset.updateTransform();
        }
    }

    public setSelected(selectedId: string | null): void {
        for (const [id, asset] of this.assets) {
            asset.setSelected(id === selectedId);
        }
    }

    public sync(items: Item[]): void {
        const currentIds = new Set(items.map((i) => i.id));

        // Remove stale
        for (const id of this.assets.keys()) {
            if (!currentIds.has(id)) {
                this.removeItem(id);
            }
        }

        // Add or update
        for (const item of items) {
            if (this.assets.has(item.id)) {
                this.updateItem(item.id, item);
            } else {
                this.addItem(item);
            }
        }
    }

    public destroy(): void {
        for (const id of [...this.assets.keys()]) {
            this.removeItem(id);
        }
        this.assets.clear();
    }
}
