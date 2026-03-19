import { Graphics } from 'pixi.js';
import type { Vertex } from '../../../core/models/Scene';

interface Vertex2DParams {
    v: Vertex;
    zoom: number;
    isSelected: boolean;
    isWallSelected?: boolean;
    isSnapTarget: boolean;
    /** True when the cursor is hovering near this vertex during active drawing (pre-snap). */
    isHovered?: boolean;
}

/**
 * Draws a single vertex dot onto a PixiJS Graphics object.
 */
export function drawVertex2D(gfx: Graphics, params: Vertex2DParams): void {
    const { v, zoom, isSelected, isWallSelected, isSnapTarget, isHovered } = params;

    const isHighlighted = isSelected || isWallSelected;

    // Show vertices when: selected/snap-target (existing), OR hovered near during drawing.
    // Never show all vertices blanket-style.
    if (!isHighlighted && !isSnapTarget && !isHovered) {
        gfx.clear();
        return;
    }

    // Size/style priority: snapTarget > hovered > highlighted > default
    const radius = isSnapTarget ? 8 / zoom : isHovered ? 6 / zoom : 4 / zoom;
    const fillColor = isHighlighted ? 0x00d4ff : isHovered ? 0x90caf9 : 0x546e7a;
    const strokeColor = isSnapTarget ? 0xffd93d : isHovered ? 0x00d4ff : 0xffd93d;
    const sw = isSnapTarget ? 2 / zoom : isHovered ? 1.5 / zoom : (isHighlighted ? 1 / zoom : 0);

    gfx.clear();
    gfx.circle(v.x, v.y, radius).fill({ color: fillColor });
    if (sw > 0) {
        gfx.circle(v.x, v.y, radius).stroke({ color: strokeColor, width: sw });
    }
}
