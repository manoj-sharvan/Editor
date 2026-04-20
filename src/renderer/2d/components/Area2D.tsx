import { Graphics, Text, TextStyle, Container } from 'pixi.js';
import type { Area, Vertex, Line } from '../../../core/models/Scene';
import { findPolygonVisualCenter } from '../../../utils/geometry';
import { formatArea, formatDimension, type Unit } from '../../../core/utils/units';

interface Area2DParams {
    area: Area;
    vertices: Record<string, Vertex>;
    lines: Record<string, Line>;
    isSelected: boolean;
    zoom: number;
    editor2DMode?: 'draw' | 'presentation';
    textureApplied?: boolean;
}

/**
 * Draws a single area polygon onto a PixiJS Graphics object.
 *
 * Uses the OUTER polygon (vertex centerline positions) directly for the fill.
 * Walls render on top of areas in the z-order (wallsC > areasC), so wall
 * bodies fully cover the edge overlap — eliminating all gap and triangle
 * artifacts that inner-polygon offset approaches produce at T-junctions
 * and acute angles.
 */
export function drawArea2D(gfx: Graphics, params: Area2DParams): boolean {
    const { area, vertices, isSelected, zoom, editor2DMode, textureApplied } = params;

    const pts = area.vertices
        .map((vid) => vertices[vid])
        .filter(Boolean) as Vertex[];

    if (pts.length < 3) return false;

    // ── Validate outer polygon is non-self-intersecting ──────────────
    if (!isSimplePolygon(pts)) return false;

    gfx.clear();

    const baseColorStr = editor2DMode === 'presentation'
        ? (area.floor_properties?.material?.color || area.properties?.areaColor || '#1a2a4a')
        : (area.properties?.areaColor || area.floor_properties?.material?.color || '#1a2a4a');
    const fillColor = parseInt(baseColorStr.replace('#', ''), 16);
    const strokeColor = isSelected ? 0x00d4ff : 0x2a4a6a;
    const sw = (isSelected ? 3 : 1) / zoom;
    const isVisible = area.floor_properties?.isvisible ?? true;

    gfx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
    gfx.closePath();

    if (isVisible) {
        gfx.fill({ color: fillColor, alpha: textureApplied ? 0 : 0.53 });
        if (isSelected) {
            gfx.fill({ color: 0x00d4ff, alpha: 0.2 });
        }
    } else {
        if (isSelected) {
            gfx.fill({ color: 0x00d4ff, alpha: 0.12 });
        } else {
            gfx.fill({ color: fillColor, alpha: 0 });
        }
    }

    gfx.stroke({ color: strokeColor, width: sw });
    return true;
}

/**
 * Checks if a polygon is simple (non-self-intersecting).
 * Uses O(n²) edge-pair comparison — fine for room polygons (3-20 verts).
 */
function isSimplePolygon(pts: Array<{x: number; y: number}>): boolean {
    const n = pts.length;
    if (n < 3) return false;
    for (let i = 0; i < n; i++) {
        const a1 = pts[i], a2 = pts[(i + 1) % n];
        for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1) continue; // adjacent edges share a vertex
            const b1 = pts[j], b2 = pts[(j + 1) % n];
            if (segmentsIntersect(a1, a2, b1, b2)) return false;
        }
    }
    return true;
}

function segmentsIntersect(
    a1: {x: number; y: number}, a2: {x: number; y: number},
    b1: {x: number; y: number}, b2: {x: number; y: number}
): boolean {
    const d1x = a2.x - a1.x, d1y = a2.y - a1.y;
    const d2x = b2.x - b1.x, d2y = b2.y - b1.y;
    const cross = d1x * d2y - d1y * d2x;
    if (Math.abs(cross) < 1e-10) return false; // parallel
    const dx = b1.x - a1.x, dy = b1.y - a1.y;
    const t = (dx * d2y - dy * d2x) / cross;
    const u = (dx * d1y - dy * d1x) / cross;
    // Strict interior intersection (exclude endpoints to avoid false positives at shared vertices)
    return t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999;
}

/**
 * Updates the area label position and text.
 * Area is always computed from the vertex (centerline) polygon via Shoelace —
 * this ensures the area is alignment-independent (a 10×10 room = 100 sqft
 * regardless of whether walls use internal, center, or external alignment).
 */
export function updateAreaLabel(
    labelContainer: Container,
    area: Area,
    vertices: Record<string, Vertex>,
    _lines: Record<string, Line>,
    areaVis: 'area' | 'length-width',
    unit: Unit
): void {
    const verts = area.vertices.map((vid) => vertices[vid]).filter(Boolean) as Vertex[];
    if (verts.length < 1) return;
    const nameLabel = labelContainer.children[0] as Text;

    // Uses pole of inaccessibility to guarantee label is inside concave/L-shaped rooms
    const c = findPolygonVisualCenter(verts);

    let textStr = area.properties?.label || '';
    if (textStr) textStr += '\n';

    if (areaVis === 'area') {
        // Shoelace area on vertex (centerline) polygon — alignment-independent
        let rawArea = 0;
        for (let i = 0; i < verts.length; i++) {
            const j = (i + 1) % verts.length;
            rawArea += verts[i].x * verts[j].y;
            rawArea -= verts[j].x * verts[i].y;
        }
        const areaMm2 = Math.abs(rawArea / 2);
        textStr += formatArea(areaMm2, unit);
    } else if (areaVis === 'length-width') {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        verts.forEach(v => {
            if (v.x < minX) minX = v.x;
            if (v.y < minY) minY = v.y;
            if (v.x > maxX) maxX = v.x;
            if (v.y > maxY) maxY = v.y;
        });
        const wMm = maxX - minX;
        const hMm = maxY - minY;
        textStr += `${formatDimension(wMm, unit)} x ${formatDimension(hMm, unit)}`;
    }

    nameLabel.text = textStr;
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
