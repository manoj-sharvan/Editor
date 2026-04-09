import { Graphics, Container, Text, TextStyle } from 'pixi.js';
import type { Item } from '../models/Item';

/**
 * A PixiJS-based 2D asset representation for layer items.
 * Manages its own Container (group) and redraws on demand.
 */
export class Asset2D {
    public container: Container;
    public item: Item;
    private body: Graphics;
    private label: Text;

    constructor(item: Item) {
        this.item = item;
        this.container = new Container();
        this.container.label = `asset-2d-${item.id}`;
        this.container.eventMode = 'static';
        this.container.cursor = 'pointer';

        this.body = new Graphics();
        this.label = new Text({
            text: item.name ?? (item.mounting_type === 'wall_mount' || item.mounting_type === 'wall_mounted' ? 'Line Mounted' : 'Layer Item'),
            style: new TextStyle({
                fontSize: 14,
                fill: 0x000000,
                fontFamily: 'Inter, sans-serif',
                wordWrap: true,
                wordWrapWidth: (item.properties?.width?.length ?? 1000) - 10,
                align: 'center'
            }),
        });
        this.label.anchor.set(0.5);

        this.container.addChild(this.body);
        this.container.addChild(this.label);

        this.drawBody();
        this.updateTransform();
    }

    private drawBody() {
        const props = this.item.properties;
        const w = props?.width?.length ?? 1000;
        const d = props?.depth?.length ?? 600;

        this.body.clear();
        this.body
            .roundRect(-w / 2, -d / 2, w, d, 2)
            .fill({ color: 0xa7d7c5, alpha: 0.8 })
            .stroke({ color: 0x24866b, width: 2 });

        // Label positioning - since anchor is 0.5, we just set it to 0,0 locally
        this.label.x = 0;
        this.label.y = 0;
    }

    public setSelected(selected: boolean) {
        this.body.clear();
        const props = this.item.properties;
        const w = props?.width?.length ?? 1000;
        const d = props?.depth?.length ?? 600;

        this.body
            .roundRect(-w / 2, -d / 2, w, d, 2)
            .fill({ color: selected ? 0xffffff : 0xa7d7c5, alpha: selected ? 0.9 : 0.8 })
            .stroke({ color: selected ? 0x24866b : 0x24866b, width: selected ? 4 : 2 });
    }

    public updateTransform() {
        this.container.position.set(this.item.x ?? 0, this.item.y ?? 0);
        this.container.rotation = this.item.rotation ?? 0;

        // Redraw placeholder if dimensions changed
        this.drawBody();
    }

    public destroy() {
        this.container.destroy({ children: true });
    }
}
