import { Graphics, Text, TextStyle, Container } from 'pixi.js';
import type { Area, Vertex, Line } from '../../../core/models/Scene';
import { getHatchTexture, getHatchMatrix } from './HatchPatterns';
import { findPolygonVisualCenter } from '../../../utils/geometry';
import { formatArea, formatDimension, type Unit } from '../../../core/utils/units';
import { calculateInnerPolygon, polygonArea, type Point2D } from '../../../core/geometry/polygonUtils';
import { lOff, rOff } from '../../../core/geometry/wallGeometry';

interface Area2DParams {
    area: Area;
    vertices: Record<string, Vertex>;
    lines: Record<string, Line>;
    isSelected: boolean;
    zoom: number;
    editor2DMode?: 'draw' | 'presentation';
    textureApplied?: boolean;
    placementMode?: string;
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
    const { area, vertices, isSelected, zoom, editor2DMode, textureApplied, placementMode } = params;

    const pts = area.vertices
        .map((vid) => vertices[vid])
        .filter(Boolean) as Vertex[];

    if (pts.length < 3) return false;

    // ── Validate outer polygon is non-self-intersecting ──────────────
    if (!isSimplePolygon(pts)) return false;

    gfx.clear();

    const baseColorStr = editor2DMode === 'presentation'
        ? (area.floor_properties?.material?.color || '#1a2a4a')
        : (area.properties?.areaColor || '#1a2a4a');
    const fillColor = parseInt(baseColorStr.replace('#', ''), 16);
    const strokeColor = isSelected ? 0x00d4ff : 0x2a4a6a;
    const sw = (isSelected ? 3 : 1) / zoom;
    const isVisible = area.floor_properties?.isvisible ?? true;

    const isCeiling = placementMode === 'CEILING';
    const materialType = isCeiling
        ? area.ceiling_properties?.materialType
        : area.floor_properties?.materialType;

    console.log(
        'Area Material:',
        area.id,
        area.floor_properties?.materialType
    );

    if (isVisible) {
        gfx.fill({ color: fillColor, alpha: textureApplied ? 0 : 0.15 });
        if (isSelected) {
            gfx.fill({ color: 0x00d4ff, alpha: 0.2 });
        }

        if (materialType && materialType !== 'solid_hatch' && !textureApplied && editor2DMode !== 'presentation') {
            const hatchTex = getHatchTexture(materialType, 'plan');
            if (hatchTex) {
                const hatchMatrix = getHatchMatrix(materialType, 'plan');
                gfx.moveTo(pts[0].x, pts[0].y);
                for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
                gfx.closePath();
                gfx.fill({ texture: hatchTex, matrix: hatchMatrix, alpha: 0.55 });
            }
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
 * Compute per-edge inset distances from the centerline to the inner wall face.
 * Used to build the inner polygon that represents actual usable floor space.
 */
function getInnerEdgeOffsets(
    areaVertexIds: string[],
    vertices: Record<string, Vertex>,
    lines: Record<string, Line>,
): number[] {
    const n = areaVertexIds.length;

    // Build wall lookup keyed by sorted vertex-pair
    const wallByPair = new Map<string, Line>();
    for (const wall of Object.values(lines)) {
        const [a, b] = wall.vertices;
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        wallByPair.set(key, wall);
    }

    // Determine winding: positive signed area → CW in screen coords (Y-down)
    const pts = areaVertexIds.map(id => vertices[id]).filter(Boolean);
    let signedArea = 0;
    for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        signedArea += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
    }
    const interiorIsLeft = signedArea > 0; // CW → interior on left of edge direction

    const offsets: number[] = [];
    for (let i = 0; i < n; i++) {
        const vi = areaVertexIds[i];
        const vj = areaVertexIds[(i + 1) % n];
        const key = vi < vj ? `${vi}|${vj}` : `${vj}|${vi}`;
        const wall = wallByPair.get(key);

        if (!wall) {
            offsets.push(0);
            continue;
        }

        const sameDirection = wall.vertices[0] === vi;

        // lOff = distance from centerline to LEFT face (CCW normal direction)
        // rOff = distance from centerline to RIGHT face
        // When edge matches wall direction: polygon-left = wall-left
        // When reversed: polygon-left = wall-right
        if (interiorIsLeft) {
            offsets.push(sameDirection ? lOff(wall) : rOff(wall));
        } else {
            offsets.push(sameDirection ? rOff(wall) : lOff(wall));
        }
    }
    return offsets;
}

/**
 * Updates the area label position and text.
 * Area is computed from the inner wall-face polygon (actual usable floor space)
 * so it matches the inner dimension labels displayed on the walls.
 */
export function updateAreaLabel(
    labelContainer: Container,
    area: Area,
    vertices: Record<string, Vertex>,
    lines: Record<string, Line>,
    areaVis: 'area' | 'length-width',
    unit: Unit,
    zoom?: number
): void {
    const verts = area.vertices.map((vid) => vertices[vid]).filter(Boolean) as Vertex[];
    if (verts.length < 1) return;
    const nameLabel = labelContainer.children[0] as Text;

    // Uses pole of inaccessibility to guarantee label is inside concave/L-shaped rooms
    const c = findPolygonVisualCenter(verts);

    let textStr = area.properties?.label || '';
    if (textStr) textStr += '\n';

    // Compute inner polygon (actual floor space bounded by inner wall faces)
    const outerPts: Point2D[] = verts.map(v => ({ x: v.x, y: v.y }));
    const edgeOffsets = getInnerEdgeOffsets(area.vertices, vertices, lines);
    const innerPts = calculateInnerPolygon(outerPts, edgeOffsets);

    if (areaVis === 'area') {
        const areaMm2 = polygonArea(innerPts);
        textStr += formatArea(areaMm2, unit);
    } else if (areaVis === 'length-width') {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        innerPts.forEach(v => {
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
    nameLabel.position.set(0, 0);
    nameLabel.anchor.set(0.5);
    labelContainer.position.set(c.x, c.y);

    // Counter-scale so text stays at a constant screen size while remaining
    // crisp (text is rasterized at fixed high resolution, not shrunk).
    if (zoom && zoom > 0) {
        labelContainer.scale.set(1 / zoom);
    }
}

/**
 * Creates a Container label for an area holding name and dimensions.
 */
export function makeAreaLabel(zoom: number): Container {
    const container = new Container();

    const nameLabel = new Text({
        text: '',
        resolution: 2,
        style: new TextStyle({
            fontSize: 13,
            fill: 0x171819,
            stroke: { color: 0xffffff, width: 1.3 },
            fontFamily: 'Inter, sans-serif',
            fontWeight: '400',
            align: 'center',
            lineHeight: 13 * 1.2,
        }),
    });

    container.addChild(nameLabel);
    if (zoom && zoom > 0) container.scale.set(1 / zoom);
    return container;
}
