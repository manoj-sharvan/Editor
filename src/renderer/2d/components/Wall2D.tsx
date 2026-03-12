import { Graphics, Text, TextStyle } from 'pixi.js';
import type { Wall, Vertex } from '../../../core/models/Scene';
import { computeWallRender } from '../../../core/geometry/wallGeometry';
import type { HoleRender } from '../../../core/geometry/wallGeometry';
import { drawHole2D } from './Hole2D';
import { formatDimension, type Unit } from '../../../core/utils/units';

interface Wall2DParams {
    wall: Wall;
    vertices: Record<string, Vertex>;
    allWalls: Record<string, Wall>;
    joins: Map<string, any>;
    allHoles: Record<string, any>;
    isSelected: boolean;
    showDimensions: boolean;
    zoom: number;
    unit: Unit;
}

/**
 * Draws a wall (with holes) onto a PixiJS Graphics object.
 */
export function drawWall2D(gfx: Graphics, params: Wall2DParams): void {
    const { wall, vertices, allWalls, joins, allHoles, isSelected, zoom } = params;

    const rd = computeWallRender(wall, vertices, allWalls, joins, allHoles);
    const fill = isSelected ? 0x1a3a5a : 0x1e2a38;
    const stroke = isSelected ? 0x00d4ff : 0x546e7a;
    const sw = (isSelected ? 1.5 : 0.8) / zoom;

    gfx.clear();

    const opacity = wall.visible === false ? 0.3 : 1;
    gfx.alpha = opacity;

    for (const chunk of rd.chunks) {
        const p = chunk.pts;
        gfx
            .moveTo(p[0], p[1])
            .lineTo(p[2], p[3])
            .lineTo(p[4], p[5])
            .lineTo(p[6], p[7])
            .closePath()
            .fill({ color: fill })
            .stroke({ color: stroke, width: sw });
    }

    // Draw holes
    for (const h of rd.holes as HoleRender[]) {
        drawHole2D(gfx, { ...h, zoom });
    }
}

/**
 * Creates or updates the dimension label for a wall.
 */
export function makeDimensionLabel(): Text {
    const label = new Text({
        text: '',
        style: new TextStyle({
            fontSize: 10,
            fill: 0x8899bb,
            fontFamily: 'JetBrains Mono, monospace',
        }),
    });
    label.alpha = 0.6;
    return label;
}

export function updateDimensionLabel(
    label: Text,
    wall: Wall,
    vertices: Record<string, Vertex>,
    zoom: number,
    unit: Unit
): void {
    const va = vertices[wall.vertices[0]];
    const vb = vertices[wall.vertices[1]];
    if (!va || !vb) { label.visible = false; return; }

    const dist = Math.sqrt((vb.x - va.x) ** 2 + (vb.y - va.y) ** 2);
    label.text = formatDimension(dist, unit);
    label.style.fontSize = 10 / zoom;
    label.position.set((va.x + vb.x) / 2, (va.y + vb.y) / 2);
    label.rotation = Math.atan2(vb.y - va.y, vb.x - va.x);
    label.anchor.set(0.5, 1);
    label.pivot.y = 12 / zoom;
    label.visible = true;
}
