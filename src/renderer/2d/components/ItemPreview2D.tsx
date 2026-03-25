import { Graphics } from 'pixi.js';

export interface ItemPreview2DParams {
    x: number;
    y: number;
    rotation: number;
    width: number;
    depth: number;
    valid: boolean;
    mounting_type?: string;
    zoom: number;
    gfx: Graphics;
}

/**
 * Draws the ghost preview of an item being placed.
 * The gfx object is assumed to be translated to the item's target (x,y) by the caller.
 * Therefore, draw around the origin (0, 0) if params.x and params.y are meant to be 0
 * relative to the translation.
 */
export function drawItemPreview2D(params: ItemPreview2DParams): void {
    const { gfx, width, depth, valid, zoom } = params;
    
    // Screenshot matches: fill with pale green if valid, red if invalid
    const color = valid ? 0xa7d7c5 : 0xff7675;
    const strokeColor = valid ? 0x24866b : 0xff7675;

    const hw = width / 2;
    const hd = depth / 2;

    gfx.roundRect(params.x - hw, params.y - hd, width, depth, 0)
        .fill({ color, alpha: 0.6 })
        .stroke({ color: strokeColor, width: 2 / zoom, alpha: 1.0 });

    // If invalid, draw a dashed-look X
    if (!valid) {
        gfx
            .moveTo(params.x - hw, params.y - hd).lineTo(params.x + hw, params.y + hd)
            .moveTo(params.x + hw, params.y - hd).lineTo(params.x - hw, params.y + hd)
            .stroke({ color: 0xff7675, width: 2 / zoom, alpha: 0.6 });
    }
}

