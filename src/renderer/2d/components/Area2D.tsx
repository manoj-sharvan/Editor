import { Graphics, Text, TextStyle, Container } from 'pixi.js';
import type { Area, Vertex, Line } from '../../../core/models/Scene';
import { findPolygonVisualCenter, calculateInnerPolygonPointsWithIndividualThicknesses } from '../../../utils/geometry';
import { lOff, rOff } from '../../../core/geometry/wallGeometry';

interface Area2DParams {
    area: Area;
    vertices: Record<string, Vertex>;
    lines: Record<string, Line>;
    isSelected: boolean;
    zoom: number;
}

/**
 * Draws a single area polygon onto a PixiJS Graphics object.
 * Returns null if the area has fewer than 2 vertex pairs.
 */
export function drawArea2D(gfx: Graphics, params: Area2DParams): boolean {
    const { area, vertices, lines, isSelected, zoom } = params;

    const pts = area.vertices
        .map((vid) => vertices[vid])
        .filter(Boolean) as Vertex[];

    if (pts.length < 3) return false;

    // ── Validate outer polygon is non-self-intersecting ──────────────
    if (!isSimplePolygon(pts)) return false;

    let signedArea = 0;
    for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        signedArea += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
    }
    const isClockwise = signedArea > 0;
    const outerAbsArea = Math.abs(signedArea / 2);

    // Calculate wall thicknesses for each edge of the area
    // Edge i connects area.vertices[i] to area.vertices[(i+1)%n]
    const edgeThicknesses = area.vertices.map((vid1, i) => {
        const vid2 = area.vertices[(i + 1) % area.vertices.length];
        const sharedWall = Object.values(lines).find(w => 
            (w.vertices[0] === vid1 && w.vertices[1] === vid2) || 
            (w.vertices[0] === vid2 && w.vertices[1] === vid1)
        );
        
        if (!sharedWall) return 10;
        
        const isForwards = sharedWall.vertices[0] === vid1;
        if (isClockwise) {
            return isForwards ? lOff(sharedWall) : rOff(sharedWall);
        } else {
            return isForwards ? rOff(sharedWall) : lOff(sharedWall);
        }
    });

    let innerPts = calculateInnerPolygonPointsWithIndividualThicknesses(pts, edgeThicknesses);

    // ── Validate inner polygon ──────────────────────────────────────
    // If inner polygon has < 3 points, is self-intersecting, or has
    // flipped winding / larger area than outer, fall back to outer pts.
    let useInner = innerPts.length >= 3;
    if (useInner) {
        let innerSigned = 0;
        for (let i = 0; i < innerPts.length; i++) {
            const j = (i + 1) % innerPts.length;
            innerSigned += innerPts[i].x * innerPts[j].y - innerPts[j].x * innerPts[i].y;
        }
        const innerAbsArea = Math.abs(innerSigned / 2);
        const innerIsClockwise = innerSigned > 0;
        // Winding flipped or inner > outer → offset produced degenerate polygon
        if (innerIsClockwise !== isClockwise || innerAbsArea > outerAbsArea * 1.1) {
            useInner = false;
        }
        // Also check for self-intersection
        if (useInner && !isSimplePolygon(innerPts)) {
            useInner = false;
        }
    }

    const drawPts = useInner ? innerPts : pts;
    if (drawPts.length < 3) return false;

    gfx.clear();

    const baseColorStr = area.floor_properties?.material?.color || '#1a2a4a';
    const fillColor = parseInt(baseColorStr.replace('#', ''), 16);
    const strokeColor = isSelected ? 0x00d4ff : 0x2a4a6a;
    const sw = (isSelected ? 3 : 1) / zoom;
    const isVisible = area.floor_properties?.isvisible ?? true;

    gfx.moveTo(drawPts[0].x, drawPts[0].y);
    for (let i = 1; i < drawPts.length; i++) gfx.lineTo(drawPts[i].x, drawPts[i].y);
    gfx.closePath();

    if (isVisible) {
        gfx.fill({ color: fillColor, alpha: 0.53 });
        if (isSelected) {
            // Draw a faint blue selection overlay on top of the original color
            gfx.fill({ color: 0x00d4ff, alpha: 0.2 });
        }
    } else {
        if (isSelected) {
            // If hidden but selected, show a faint blue bounding highlight
            gfx.fill({ color: 0x00d4ff, alpha: 0.12 });
        } else {
            // Completely transparent when hidden and not selected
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
 */
export function updateAreaLabel(
    labelContainer: Container,
    area: Area,
    vertices: Record<string, Vertex>,
    areaVis: 'area' | 'length-width'
): void {
    const verts = area.vertices.map((vid) => vertices[vid]).filter(Boolean) as Vertex[];
    if (verts.length < 1) return;
    const nameLabel = labelContainer.children[0] as Text;
    
    // Uses pole of inaccessibility to guarantee label is inside concave/L-shaped rooms
    const c = findPolygonVisualCenter(verts);

    let textStr = area.properties?.label || '';
    if (textStr) textStr += '\n';

    if (areaVis === 'area') {
        // Calculate Shoelace area (in mm², convert to m²)
        let rawArea = 0;
        for (let i = 0; i < verts.length; i++) {
            const j = (i + 1) % verts.length;
            rawArea += verts[i].x * verts[j].y;
            rawArea -= verts[j].x * verts[i].y;
        }
        const areaSqM = Math.abs(rawArea / 2) / 1_000_000;
        textStr += `${areaSqM.toFixed(2)} m²`;
    } else if (areaVis === 'length-width') {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        verts.forEach(v => {
            if (v.x < minX) minX = v.x;
            if (v.y < minY) minY = v.y;
            if (v.x > maxX) maxX = v.x;
            if (v.y > maxY) maxY = v.y;
        });
        const w = (maxX - minX) / 10; // mm -> cm
        const h = (maxY - minY) / 10;
        textStr += `${w.toFixed(1)}cm x ${h.toFixed(1)}cm`;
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
