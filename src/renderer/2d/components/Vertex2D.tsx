import { Graphics } from 'pixi.js';
import type { Vertex } from '../../../core/models/Scene';

interface Vertex2DParams {
    v: Vertex;
    zoom: number;
    isSelected: boolean;
    isWallSelected?: boolean;
    isSnapTarget: boolean;
}

/**
 * Draws a single vertex dot onto a PixiJS Graphics object.
 */
export function drawVertex2D(gfx: Graphics, params: Vertex2DParams): void {
    const { v, zoom, isSelected, isWallSelected, isSnapTarget } = params;

    const isHighlighted = isSelected || isWallSelected;

    // Only show vertices when: they belong to a selected wall, they ARE the selected
    // vertex, or they are an active snap target. Never show all vertices blanket-style.
    if (!isHighlighted && !isSnapTarget) {
        gfx.clear();
        return;
    }

    const radius = isSnapTarget ? 8 / zoom : 4 / zoom;
    const fillColor = isHighlighted ? 0x00d4ff : 0x546e7a;
    const strokeColor = 0xffd93d;
    const sw = isSnapTarget ? 2 / zoom : (isHighlighted ? 1 / zoom : 0);

    gfx.clear();
    gfx.circle(v.x, v.y, radius).fill({ color: fillColor });
    if (sw > 0) {
        gfx.circle(v.x, v.y, radius).stroke({ color: strokeColor, width: sw });
    }
}
