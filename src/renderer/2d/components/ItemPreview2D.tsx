import { Graphics, Text, TextStyle } from 'pixi.js';

interface ItemPreview2DParams {
    x: number;
    y: number;
    rotation: number;
    width: number;
    depth: number;
    valid: boolean;
    mounting_type?: string;
    zoom: number;
    gfx: Graphics;
    labelContainer?: { text: Text | null };
}

/**
 * Draws the ghost preview of an item being placed.
 * Modifies the provided Graphics object and optionally updates a Text label.
 */
export function drawItemPreview2D(params: ItemPreview2DParams): void {
    const { gfx, width, depth, valid, zoom } = params;
    const color = valid ? 0x00d4ff : 0xff7675;

    const hw = width / 2;
    const hd = depth / 2;

    gfx.roundRect(params.x - hw, params.y - hd, width, depth, 6)
        .fill({ color, alpha: 0.4 })
        .stroke({ color, width: 2 / zoom, alpha: 0.9 });

    // If invalid, draw a dashed-look X
    if (!valid) {
        gfx
            .moveTo(params.x - hw, params.y - hd).lineTo(params.x + hw, params.y + hd)
            .moveTo(params.x + hw, params.y - hd).lineTo(params.x - hw, params.y + hd)
            .stroke({ color: 0xff7675, width: 2 / zoom, alpha: 0.6 });
    }
}

/**
 * Creates or recycles a PixiJS Text for the item preview label.
 */
export function makeItemPreviewLabel(mounting_type: string | undefined, zoom: number): Text {
    const label = new Text({
        text: mounting_type === 'wall_mounted' ? 'Wall Mounted' : 'Floor Item',
        style: new TextStyle({
            fontSize: 12 / zoom,
            fill: 0xffffff,
            fontFamily: 'Inter, sans-serif',
        }),
    });
    label.anchor.set(0.5, 0);
    return label;
}
