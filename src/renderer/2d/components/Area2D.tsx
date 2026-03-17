import { Graphics, Text, TextStyle, Container } from 'pixi.js';
import type { Area, Vertex } from '../../../core/models/Scene';
import { centroid } from '../../../core/utils/math';

interface Area2DParams {
    area: Area;
    vertices: Record<string, Vertex>;
    isSelected: boolean;
    zoom: number;
}

/**
 * Draws a single area polygon onto a PixiJS Graphics object.
 * Returns null if the area has fewer than 2 vertex pairs.
 */
export function drawArea2D(gfx: Graphics, params: Area2DParams): boolean {
    const { area, vertices, isSelected, zoom } = params;

    const pts = area.vertices
        .map((vid) => vertices[vid])
        .filter(Boolean) as Vertex[];

    if (pts.length < 2) return false;

    gfx.clear();

    const fillColor = isSelected ? 0x00d4ff : parseInt((area.floor_properties.material.color || '#1a2a4a').replace('#', ''), 16);
    const strokeColor = isSelected ? 0x00d4ff : 0x2a4a6a;
    const sw = 1 / zoom;

    gfx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
    gfx.closePath();
    gfx.fill({ color: fillColor, alpha: isSelected ? 0.12 : 0.53 });
    gfx.stroke({ color: strokeColor, width: sw });
    return true;
}

/**
 * Updates the area label position and text.
 */
export function updateAreaLabel(
    labelContainer: Container,
    area: Area,
    vertices: Record<string, Vertex>
): void {
    const verts = area.vertices.map((vid) => vertices[vid]).filter(Boolean) as Vertex[];
    if (verts.length < 1) return;
    const nameLabel = labelContainer.children[0] as Text;
    
    const c = centroid(verts);
    nameLabel.text = area.properties?.label || '';
    nameLabel.position.set(c.x, c.y);
    nameLabel.anchor.set(0.5);
}

/**
 * Creates a Container label for an area holding name and dimensions.
 */
export function makeAreaLabel(zoom: number): Container {
    const container = new Container();
    
    const nameLabel = new Text({
        text: '',
        style: new TextStyle({
            fontSize: 14 / zoom,
            fill: 0x00d4ff,
            fontFamily: 'Inter, sans-serif',
        }),
    });
    nameLabel.alpha = 0.6;
    
    container.addChild(nameLabel);
    return container;
}
