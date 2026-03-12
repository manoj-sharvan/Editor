import { Graphics, Container, Text, TextStyle } from 'pixi.js';
import type { Item } from '../models/Item';

/**
 * A PixiJS-based 2D asset representation for floor items.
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
            text: item.assetId ?? 'Item',
            style: new TextStyle({
                fontSize: 10,
                fill: 0x00d4ff,
                fontFamily: 'Inter, sans-serif',
            }),
        });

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
            .roundRect(-w / 2, -d / 2, w, d, 8)
            .fill({ color: 0x00d4ff, alpha: 0.3 })
            .stroke({ color: 0x00d4ff, width: 2 });

        // Label positioning
        this.label.x = -this.label.width / 2;
        this.label.y = -this.label.height / 2;
    }

    public setSelected(selected: boolean) {
        this.body.clear();
        const props = this.item.properties;
        const w = props?.width?.length ?? 1000;
        const d = props?.depth?.length ?? 600;

        this.body
            .roundRect(-w / 2, -d / 2, w, d, 8)
            .fill({ color: selected ? 0xffffff : 0x00d4ff, alpha: selected ? 0.2 : 0.3 })
            .stroke({ color: selected ? 0xffffff : 0x00d4ff, width: selected ? 3 : 2 });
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
