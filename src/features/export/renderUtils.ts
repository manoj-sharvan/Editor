import { formatDimension } from '../../core/utils/units';
export { formatDimension };
import type { Unit } from '../../core/utils/units';
import type { Vertex, Line, Hole, Area } from '../../core/models/Scene';

export type FloorplanStyle = 'classic' | 'blueprint' | 'technical' | 'modern' | 'colored' | 'presentation' | 'cad' | 'schematic';
export type LengthUnit = Unit;
export type AreaUnitKey = 'mm2' | 'cm2' | 'm2' | 'ft2' | 'in2';
export type AreaDimVisibilityMode = 'area' | 'l_x_w';

export function isPointInPolygon(point: { x: number, y: number }, vs: { x: number, y: number }[]): boolean {
    let x = point.x, y = point.y;
    let inside = false;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        let xi = vs[i].x, yi = vs[i].y;
        let xj = vs[j].x, yj = vs[j].y;
        let intersect = ((yi > y) != (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

export function lOff(w: Line) {
    const thickness = w.properties.thickness?.length ?? 200;
    const base = w.properties.alignment === 'left' ? thickness
        : w.properties.alignment === 'right' ? 0
            : thickness / 2;
    return base + (w.properties.lineOffset ?? 0);
}

export function rOff(w: Line) {
    const thickness = w.properties.thickness?.length ?? 200;
    const base = w.properties.alignment === 'left' ? 0
        : w.properties.alignment === 'right' ? thickness
            : thickness / 2;
    return base - (w.properties.lineOffset ?? 0);
}



export interface StyleConfig {
    id: FloorplanStyle;
    name: string;
    description: string;
    wallFill: string;
    wallStroke?: string;
    windowColor?: string;
    doorColor?: string;
    background: string;
    labelColor: string;
    dimColor: string;
    borderColor: string;
    areaFill?: string | 'colored';
    areaStroke?: string;
    furnitureStroke?: string;
    furnitureFill?: string;
    furnitureOpacity?: number;
    roomColors?: string[];
}
export const STYLES: StyleConfig[] = [
    {
        id: 'blueprint', name: 'Blueprint', description: 'Classic blue engineering blueprint',
        wallFill: '#ffffff', wallStroke: '#ffffff', windowColor: '#8ecae6', doorColor: '#ffffff',
        background: '#1e3a5f', labelColor: '#ff6b00', dimColor: '#8ecae6', borderColor: '#ffffff',
        areaFill: 'transparent', areaStroke: '#4a7a9f', furnitureStroke: '#6090b0', furnitureOpacity: 0.5
    },
    {
        id: 'classic', name: 'Classic', description: 'Traditional black on white architectural',
        wallFill: '#2c2c2c', wallStroke: '#1a1a1a', windowColor: '#333', doorColor: '#333',
        background: '#ffffff', labelColor: '#000000', dimColor: '#333', borderColor: '#000000',
        areaFill: '#ffffff', areaStroke: 'none', furnitureStroke: 'rgb(0, 0, 0)', furnitureOpacity: 0.5
    },
    {
        id: 'technical', name: 'Technical', description: 'Detailed technical drawing with hatching',
        wallFill: '#404040', wallStroke: '#303030', windowColor: '#505050', doorColor: '#505050',
        background: '#ffffff', labelColor: '#000000', dimColor: '#111', borderColor: '#000000',
        areaFill: 'transparent', areaStroke: '#a0a090', furnitureFill: 'url(#hatchPattern)', furnitureStroke: '#707070', furnitureOpacity: 0.5
    },
    {
        id: 'modern', name: 'Modern', description: 'Clean minimalist with accent colors',
        wallFill: '#1a1a2e', wallStroke: '#0f0f1f', windowColor: '#00d9ff', doorColor: '#e94560',
        background: '#fafafa', labelColor: '#000000', dimColor: '#111', borderColor: '#000000',
        areaFill: '#fafafa', areaStroke: 'none', furnitureFill: '#f8f8f8', furnitureStroke: '#e94560', furnitureOpacity: 0.5
    },
    {
        id: 'colored', name: 'Colored', description: 'Color-coded rooms for presentations',
        wallFill: '#343a40', wallStroke: '#212529', windowColor: '#0dcaf0', doorColor: '#6c757d',
        background: '#ffffff', labelColor: '#000000', dimColor: '#333', borderColor: '#343a40',
        areaFill: 'colored', areaStroke: '#adb5bd', furnitureFill: '#fff3cd', furnitureStroke: '#856404', furnitureOpacity: 0.5,
        roomColors: ['#cce5ff', '#d4edda', '#fff3cd', '#f8d7da', '#e2d5f1', '#d1ecf1', '#ffeeba', '#c3e6cb']
    },
    {
        id: 'presentation', name: 'Presentation', description: 'High contrast for slides and prints',
        wallFill: '#000000', wallStroke: '#000000', windowColor: '#000', doorColor: '#000',
        background: '#f0f0f0', labelColor: '#000', dimColor: '#000', borderColor: '#000',
        areaFill: '#f0f0f0', areaStroke: 'none', furnitureFill: '#e0e0e0', furnitureStroke: '#000', furnitureOpacity: 0.5
    },
    {
        id: 'cad', name: 'CAD View', description: 'Professional high-contrast CAD style (B&W)',
        wallFill: '#ffffff', wallStroke: '#000000', windowColor: '#000000', doorColor: '#000000',
        background: '#ffffff', labelColor: '#000000', dimColor: '#000000', borderColor: '#000000',
        areaFill: 'transparent', areaStroke: 'none', furnitureFill: 'transparent', furnitureStroke: '#000000', furnitureOpacity: 0.8
    },
    {
        id: 'schematic', name: 'Schematic', description: 'Architectural drafting style with hatched walls',
        wallFill: 'url(#wallHatch)', wallStroke: '#111111', windowColor: '#111111', doorColor: '#111111',
        background: 'colored', labelColor: '#111111', dimColor: '#111', borderColor: '#111',
        areaFill: 'colored', areaStroke: '#333333', furnitureFill: 'none', furnitureStroke: '#555555', furnitureOpacity: 0.35,
        roomColors: ['#f5f0c8', '#dde0eb', '#f9d5b5', '#c8e6c9', '#e3f2fd', '#fff3e0', '#f3e5f5', '#e8f5e9']
    }
];
export function splitSegmentByHoles(
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    lineHoles: { x: number; y: number; width: number }[],
    margin: number = 0
): { start: number; end: number }[] {
    const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy);
    if (len < 1) return [];

    const ux = dx / len;
    const uy = dy / len;

    const intervals: { s: number; e: number }[] = [];
    lineHoles.forEach(h => {
        const hdx = h.x - p1.x;
        const hdy = h.y - p1.y;
        const centerPos = hdx * ux + hdy * uy;
        const hw = h.width / 2;
        if (centerPos + hw > 0 && centerPos - hw < len) intervals.push({ s: centerPos - hw, e: centerPos + hw });
    });
    intervals.sort((a, b) => a.s - b.s);

    const segments: { start: number; end: number }[] = [];
    let current = margin;
    intervals.forEach(int => {
        const startPos = Math.max(margin, current);
        const endPos = Math.min(len - margin, int.s);
        if (endPos > startPos + 5) segments.push({ start: startPos, end: endPos });
        current = Math.max(current, int.e);
    });

    const lastStart = Math.max(margin, current);
    const lastEnd = len - margin;
    if (lastEnd > lastStart + 5) {
        segments.push({ start: lastStart, end: lastEnd });
    }
    return segments;
}
export function getPolygonCentroid(pts: { x: number; y: number }[]): { x: number; y: number } {
    let x = 0, y = 0;
    pts.forEach(p => { x += p.x; y += p.y; });
    return { x: x / pts.length, y: y / pts.length };
}
export function getSegmentNormal(p1: { x: number; y: number }, p2: { x: number; y: number }): { nx: number; ny: number } {
    const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy);
    if (len < 0.001) return { nx: 0, ny: -1 };
    return { nx: -dy / len, ny: dx / len };
}
export function renderDimLineHelper(
    x1: number, y1: number, x2: number, y2: number,
    lenMm: number, color: string, labelScale: number, fontSize: number, unit: LengthUnit,
    showExtensions: boolean = true, extOrigin?: { x: number; y: number; x2: number; y2: number }
): string {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    if (len < 5) return '';

    const ux = dx / len, uy = dy / len;

    // Architectural Tick Marks (slanted 45 degrees) - Reduced size for precision
    const tickLen = 100 * labelScale;

    let svg = '';

    // Extension (Witness) Lines: Solid and thin from structural boundary to dimension line
    if (showExtensions && extOrigin) {
        const gap = 80; // Larger air gap for better separation from wall black fill
        const drawWitness = (ox: number, oy: number, tx: number, ty: number) => {
            const vx = tx - ox, vy = ty - oy, elen = Math.hypot(vx, vy);
            if (elen <= gap) return '';
            const sx = ox + (vx / elen) * gap, sy = oy + (vy / elen) * gap;
            return `<line x1="${sx}" y1="${sy}" x2="${tx}" y2="${ty}" stroke="${color}" stroke-width="${3 * labelScale}" opacity="0.6"/>`;
        };
        svg += drawWitness(extOrigin.x, extOrigin.y, x1, y1);
        svg += drawWitness(extOrigin.x2, extOrigin.y2, x2, y2);
    }

    // Label & Line Gap Logic
    const labelText = formatDimension(lenMm, unit);
    const approxTextWidth = labelText.length * fontSize * 0.65;
    const gapWidth = approxTextWidth + (120 * labelScale); // More padding for clarity

    const midX = (x1 + x2) / 2, midY = (y1 + y2) / 2;
    const rot = Math.atan2(dy, dx) * (180 / Math.PI);
    const textRot = (rot > 90 || rot < -90) ? rot + 180 : rot;

    // Draw main dimension line
    if (len > gapWidth * 1.3) {
        const hgx = (gapWidth / 2) * ux, hgy = (gapWidth / 2) * uy;
        svg += `<line x1="${x1}" y1="${y1}" x2="${midX - hgx}" y2="${midY - hgy}" stroke="${color}" stroke-width="${8 * labelScale}"/>`;
        svg += `<line x1="${midX + hgx}" y1="${midY + hgy}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${8 * labelScale}"/>`;
    } else {
        svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${8 * labelScale}"/>`;
    }

    // Slanted Ticks (Architectural style) - Reduced size and weight for precision
    const tick_dx = (tickLen / 2) / 1.414;
    svg += `<line x1="${x1 - tick_dx}" y1="${y1 + tick_dx}" x2="${x1 + tick_dx}" y2="${y1 - tick_dx}" stroke="${color}" stroke-width="${10 * labelScale}" stroke-linecap="round"/>`;
    svg += `<line x1="${x2 - tick_dx}" y1="${y2 + tick_dx}" x2="${x2 + tick_dx}" y2="${y2 - tick_dx}" stroke="${color}" stroke-width="${10 * labelScale}" stroke-linecap="round"/>`;

    // Position the label - using Bold weight and Inter font for high visibility
    let txtX = midX, txtY = midY;
    if (len <= gapWidth * 1.3) {
        const pushDist = fontSize * 1.0;
        const rad = rot * Math.PI / 180;
        txtX = midX + Math.sin(rad) * pushDist;
        txtY = midY - Math.cos(rad) * pushDist;
    }

    svg += `<text x="${txtX}" y="${txtY}" font-family='Inter, "Segoe UI", sans-serif' font-size="${fontSize}" font-weight="700" fill="${color}" text-anchor="middle" dominant-baseline="central" transform="rotate(${textRot} ${txtX} ${txtY})" style="user-select: none;">${labelText}</text>`;

    return svg;
}

export function renderAreaDimensions(
    area: any,
    vertices: Record<string, Vertex>,
    lines: Record<string, Line>,
    holes: Record<string, Hole>,
    color: string,
    labelScale: number,
    fontSize: number,
    unit: LengthUnit,
    providedJoins?: Map<string, any>
): string {
    const pts = (area.vertices || []).map((vid: string) => vertices[vid]).filter(Boolean);
    if (pts.length < 3) return '';
    let svg = '';

    for (let i = 0; i < pts.length; i++) {
        const p1 = pts[i], p2 = pts[(i + 1) % pts.length], dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy);

        const matchingLine = Object.values(lines).find(l =>
            (l.vertices[0] === p1.id && l.vertices[1] === p2.id) ||
            (l.vertices[1] === p1.id && l.vertices[0] === p2.id)
        );

        if (!matchingLine) continue;

        const currentThickness = matchingLine.properties?.thickness?.length ?? 200;
        const intLen = len - currentThickness;
        if (intLen < 100) continue; // Skip very small segments

        const { nx, ny } = getSegmentNormal(p1, p2);
        const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
        const testP = { x: midX + nx * 5, y: midY + ny * 5 };
        const side = isPointInPolygon(testP, pts) ? 1 : -1;

        // Determine which face (left or right) is the "inner" face
        const vStart = vertices[matchingLine.vertices[0]], vEnd = vertices[matchingLine.vertices[1]];
        const vdx = vEnd.x - vStart.x, vdy = vEnd.y - vStart.y, vlen = Math.hypot(vdx, vdy);
        const lnx = -vdy/vlen, lny = vdx/vlen;
        const dot = (nx * side) * lnx + (ny * side) * lny;
        const innerFaceSide = dot > 0 ? 'left' : 'right';

        let innerP1, innerP2, faceDistance;
        const wallJoin = providedJoins?.get(matchingLine.id);

        if (wallJoin) {
            innerP1 = wallJoin.start[innerFaceSide];
            innerP2 = wallJoin.end[innerFaceSide];
            faceDistance = Math.hypot(innerP2.x - innerP1.x, innerP2.y - innerP1.y);
        } else {
            // Fallback to basic miter calculation if joins aren't provided
            const ux = vdx / vlen, uy = vdy / vlen, lnx = -uy, lny = ux;
            const myOffset = innerFaceSide === 'left' ? lOff(matchingLine) : -rOff(matchingLine);
            innerP1 = { x: vStart.x + lnx * myOffset, y: vStart.y + lny * myOffset };
            innerP2 = { x: vEnd.x + lnx * myOffset, y: vEnd.y + lny * myOffset };
            faceDistance = Math.hypot(innerP2.x - innerP1.x, innerP2.y - innerP1.y);
        }

        const ux = (innerP2.x - innerP1.x) / faceDistance;
        const uy = (innerP2.y - innerP1.y) / faceDistance;

        const lineHoles = Object.values(holes).filter(h => h.line === matchingLine.id);
        const holeData = lineHoles.map(h => {
            const wux = (vEnd.x - vStart.x) / vlen, wuy = (vEnd.y - vStart.y) / vlen;
            return {
                x: vStart.x + wux * h.offset,
                y: vStart.y + wuy * h.offset,
                width: h.properties?.width?.length ?? 1000
            };
        });

        const segments = splitSegmentByHoles(innerP1, innerP2, holeData, 0);

        // Use a consistent offset gap for both interior and exterior dimensions
        const offset = (currentThickness / 2) + (350 * labelScale);
        const ox = nx * side * offset, oy = ny * side * offset;

        segments.forEach(seg => {
            const sp1x = innerP1.x + ux * seg.start, sp1y = innerP1.y + uy * seg.start;
            const sp2x = innerP1.x + ux * seg.end, sp2y = innerP1.y + uy * seg.end;

            svg += renderDimLineHelper(
                sp1x + ox, sp1y + oy,
                sp2x + ox, sp2y + oy,
                seg.end - seg.start,
                color, labelScale * 0.8, fontSize * 0.7, unit,
                true, { x: sp1x, y: sp1y, x2: sp2x, y2: sp2y }
            );
        });
    }
    return svg;
}
export function renderExteriorDimensions(vertices: Record<string, Vertex>, lines: Record<string, Line>, holes: Record<string, Hole>, areas: Record<string, Area>, color: string, labelScale: number, fontSize: number, unit: LengthUnit, providedJoins?: Map<string, any>): string {
    const lineUsage: Record<string, number> = {};
    const lineToAreaCentroid: Record<string, { x: number, y: number }> = {};

    Object.values(areas).forEach(area => {
        const pts = (area.vertices || []).map((vid: string) => vertices[vid]).filter(Boolean);
        if (pts.length < 3) return;
        const centroid = getPolygonCentroid(pts);

        const vids = area.vertices || [];
        for (let i = 0; i < vids.length; i++) {
            const matchingLine = Object.values(lines).find(l => (l.vertices[0] === vids[i] && l.vertices[1] === vids[(i + 1) % vids.length]) || (l.vertices[1] === vids[i] && l.vertices[0] === vids[(i + 1) % vids.length]));
            if (matchingLine) {
                lineUsage[matchingLine.id] = (lineUsage[matchingLine.id] || 0) + 1;
                lineToAreaCentroid[matchingLine.id] = centroid;
            }
        }
    });

    const boundaryLines = Object.values(lines).filter(l => (lineUsage[l.id] || 0) < 2);
    if (!boundaryLines.length) return '';

    let svg = '';

    boundaryLines.forEach(line => {
        const v1 = vertices[line.vertices[0]], v2 = vertices[line.vertices[1]];
        if (!v1 || !v2) return;
        const { nx, ny } = getSegmentNormal(v1, v2);

        // Use the centroid of the room this wall belongs to to find "inside"
        const refCenter = lineToAreaCentroid[line.id];
        if (!refCenter) return;

        // Force normal to point AWAY from the room centroid
        const side = ((refCenter.x - (v1.x + v2.x) / 2) * nx + (refCenter.y - (v1.y + v2.y) / 2) * ny) <= 0 ? 1 : -1;

        const pNx = nx * side;
        const pNy = ny * side;

        const currentThickness = line.properties?.thickness?.length ?? 200;
        const offsetDist = (currentThickness / 2) + (350 * labelScale);

        // Determine which face (left or right) is the "outer" face
        const vdx = v2.x - v1.x, vdy = v2.y - v1.y, vlen = Math.hypot(vdx, vdy);
        const lnx = -vdy / vlen, lny = vdx / vlen;
        const dot = pNx * lnx + pNy * lny;
        const outerFaceSide = dot > 0 ? 'left' : 'right';

        let extP1, extP2, extLen;
        const wallJoin = providedJoins?.get(line.id);

        if (wallJoin) {
            extP1 = wallJoin.start[outerFaceSide];
            extP2 = wallJoin.end[outerFaceSide];
            extLen = Math.hypot(extP2.x - extP1.x, extP2.y - extP1.y);
        } else {
            // Fallback
            const ux = vdx / vlen, uy = vdy / vlen, lnx = -uy, lny = ux;
            const myOffset = outerFaceSide === 'left' ? lOff(line) : -rOff(line);
            extP1 = { x: v1.x + lnx * myOffset, y: v1.y + lny * myOffset };
            extP2 = { x: v2.x + lnx * myOffset, y: v2.y + lny * myOffset };
            extLen = Math.hypot(extP2.x - extP1.x, extP2.y - extP1.y);
        }

        const ux = (extP2.x - extP1.x) / extLen;
        const uy = (extP2.y - extP1.y) / extLen;

        const lineHoles = Object.values(holes).filter(h => h.line === line.id);
        const holeData = lineHoles.map(h => {
            const wux = (v2.x - v1.x) / vlen, wuy = (v2.y - v1.y) / vlen;
            return {
                x: v1.x + wux * h.offset,
                y: v1.y + wuy * h.offset,
                width: h.properties?.width?.length ?? 1000
            };
        });

        const segments = splitSegmentByHoles(extP1, extP2, holeData, 0);

        segments.forEach(seg => {
            const sp1x = extP1.x + ux * seg.start, sp1y = extP1.y + uy * seg.start;
            const sp2x = extP1.x + ux * seg.end, sp2y = extP1.y + uy * seg.end;

            svg += renderDimLineHelper(
                sp1x + pNx * offsetDist, sp1y + pNy * offsetDist,
                sp2x + pNx * offsetDist, sp2y + pNy * offsetDist,
                seg.end - seg.start,
                color, labelScale, fontSize * 0.7, unit, // Slightly larger font for exterior
                true, { x: sp1x, y: sp1y, x2: sp2x, y2: sp2y }
            );
        });
    });

    return svg;
}
export function formatAreaByKey(mm2: number, key: AreaUnitKey): string {
    switch (key) {
        case 'mm2': return `${Math.round(mm2)} mm²`;
        case 'cm2': return `${(mm2 / 100).toFixed(1)} cm²`;
        case 'm2': return `${(mm2 / 1_000_000).toFixed(2)} m²`;
        case 'ft2': return `${(mm2 / 92903.04).toFixed(1)} sq ft`;
        case 'in2': return `${(mm2 / 645.16).toFixed(1)} sq in`;
    }
}

export function computeTotalArea(layer: any, areaUnit: AreaUnitKey): string {
    let total = 0;
    if (!layer?.areas) return '0 ' + areaUnit;
    Object.values(layer.areas as Record<string, any>).forEach((area) => {
        const verts = area.vertices.map((vid: string) => layer.vertices[vid]).filter(Boolean);
        if (verts.length < 3) return;
        let raw = 0;
        for (let i = 0; i < verts.length; i++) {
            const j = (i + 1) % verts.length;
            raw += verts[i].x * verts[j].y - verts[j].x * verts[i].y;
        }
        total += Math.abs(raw / 2);
    });
    return formatAreaByKey(total, areaUnit);
}

export const getHoleArchitecturalStyle = (h: any) => {
    const name = (h.name || h.originalHole?.name || '').toLowerCase();
    const type = (h.type || h.originalHole?.type || '').toLowerCase();
    if (name.includes('double')) return 'double';
    if (name.includes('sliding') || type.includes('sliding')) return 'sliding';
    if (name.includes('pocket')) return 'pocket';
    if (name.includes('bifold')) return 'bifold';
    if (name.includes('french')) return 'french';
    if (name.includes('opening') || type.includes('opening')) return 'opening';
    if (name.includes('fixed') || type.includes('fixed')) return 'fixed';
    if (name.includes('double hung')) return 'double_hung';
    if (name.includes('awning')) return 'awning';
    if (name.includes('bay')) return 'bay';
    if (name.includes('casement') || type.includes('casement')) return 'casement';
    return 'single';
};
export function renderDoorSVG(h: any): string {
    const archStyle = getHoleArchitecturalStyle(h);
    const halfWidth = h.width / 2, thickness = h.thickness || 200, halfThick = thickness / 2;
    const flipZ = h.originalHole?.flipZ ?? h.flipZ ?? false, flipX = h.originalHole?.flipX ?? h.flipX ?? false;
    const hingeY = flipZ ? -halfThick : halfThick;
    const lineStroke = "#000000"; // Forced thick dark black

    let svg = '';
    svg += `<line x1="${-halfWidth}" y1="${-halfThick}" x2="${-halfWidth}" y2="${halfThick}" stroke="${lineStroke}" stroke-width="12" />`;
    svg += `<line x1="${halfWidth}" y1="${-halfThick}" x2="${halfWidth}" y2="${halfThick}" stroke="${lineStroke}" stroke-width="12" />`;

    switch (archStyle) {
        case 'opening':
            break;
        case 'double': {
            const leafDouble = h.width / 2, swingDouble = flipZ ? -leafDouble : leafDouble;
            const swpL = flipZ ? 0 : 1, swpR = flipZ ? 1 : 0;
            svg += `<g transform="translate(${-halfWidth}, ${hingeY})">
                <line x1="0" y1="0" x2="0" y2="${swingDouble}" stroke="${lineStroke}" stroke-width="15" />
                <path d="M 0 ${swingDouble} A ${leafDouble} ${leafDouble} 0 0 ${swpL} ${leafDouble} 0" fill="none" stroke="${lineStroke}" stroke-width="12" stroke-dasharray="40,30" />
            </g>`;
            svg += `<g transform="translate(${halfWidth}, ${hingeY})">
                <line x1="0" y1="0" x2="0" y2="${swingDouble}" stroke="${lineStroke}" stroke-width="15" />
                <path d="M 0 ${swingDouble} A ${leafDouble} ${leafDouble} 0 0 ${swpR} ${-leafDouble} 0" fill="none" stroke="${lineStroke}" stroke-width="12" stroke-dasharray="40,30" />
            </g>`;
            break;
        }
        case 'sliding': {
            const pW = h.width * 0.55;
            svg += `<line x1="${-halfWidth}" y1="-5" x2="${-halfWidth + pW}" y2="-5" stroke="${lineStroke}" stroke-width="12" />`;
            svg += `<line x1="${halfWidth - pW}" y1="5" x2="${halfWidth}" y2="5" stroke="${lineStroke}" stroke-width="12" />`;
            svg += `<path d="M -15 ${halfThick + 25} L 15 ${halfThick + 25} M -10 ${halfThick + 20} L -15 ${halfThick + 25} L -10 ${halfThick + 30} M 10 ${halfThick + 20} L 15 ${halfThick + 25} L 10 ${halfThick + 30}" fill="none" stroke="${lineStroke}" stroke-width="5" />`;
            break;
        }
        case 'pocket':
            svg += `<line x1="0" y1="0" x2="${halfWidth}" y2="0" stroke="${lineStroke}" stroke-width="15" />`;
            svg += `<path d="M 0 20 L 20 20 L 14 14 M 20 20 L 14 26" fill="none" stroke="${lineStroke}" stroke-width="5" />`;
            break;
        case 'bifold': {
            const sB = h.width / 4, vB = thickness * 1.5;
            svg += `<g transform="translate(${-halfWidth}, 0)"><line x1="0" y1="0" x2="${sB}" y2="${-vB}" stroke="${lineStroke}" stroke-width="10" /><line x1="${sB}" y1="${-vB}" x2="${sB * 2}" y2="0" stroke="${lineStroke}" stroke-width="10" /></g>`;
            svg += `<g transform="translate(${halfWidth}, 0)"><line x1="0" y1="0" x2="${-sB}" y2="${-vB}" stroke="${lineStroke}" stroke-width="10" /><line x1="${-sB}" y1="${-vB}" x2="${-sB * 2}" y2="0" stroke="${lineStroke}" stroke-width="10" /></g>`;
            break;
        }
        case 'french': {
            const leafF = h.width / 2, swingF = flipZ ? -leafF : leafF;
            const swpLF = flipZ ? 0 : 1, swpRF = flipZ ? 1 : 0;
            const fC = lineStroke;
            svg += `<g transform="translate(${-halfWidth}, ${hingeY})">
                <line x1="0" y1="0" x2="0" y2="${swingF}" stroke="${fC}" stroke-width="15" />
                <line x1="-10" y1="${swingF * 0.2}" x2="10" y2="${swingF * 0.2}" stroke="${fC}" stroke-width="8" />
                <line x1="-10" y1="${swingF * 0.5}" x2="10" y2="${swingF * 0.5}" stroke="${fC}" stroke-width="8" />
                <line x1="-10" y1="${swingF * 0.8}" x2="10" y2="${swingF * 0.8}" stroke="${fC}" stroke-width="8" />
                <path d="M 0 ${swingF} A ${leafF} ${leafF} 0 0 ${swpLF} ${leafF} 0" fill="none" stroke="${fC}" stroke-width="12" />
            </g>`;
            svg += `<g transform="translate(${halfWidth}, ${hingeY})">
                <line x1="0" y1="0" x2="0" y2="${swingF}" stroke="${fC}" stroke-width="15" />
                <line x1="-10" y1="${swingF * 0.2}" x2="10" y2="${swingF * 0.2}" stroke="${fC}" stroke-width="8" />
                <line x1="-10" y1="${swingF * 0.5}" x2="10" y2="${swingF * 0.5}" stroke="${fC}" stroke-width="8" />
                <line x1="-10" y1="${swingF * 0.8}" x2="10" y2="${swingF * 0.8}" stroke="${fC}" stroke-width="8" />
                <path d="M 0 ${swingF} A ${leafF} ${leafF} 0 0 ${swpRF} ${-leafF} 0" fill="none" stroke="${fC}" stroke-width="12" />
            </g>`;
            break;
        }
        default: {
            const hingeX = flipX ? halfWidth : -halfWidth;
            const swingY = flipZ ? -h.width : h.width;
            const swp = flipX ? (flipZ ? 1 : 0) : (flipZ ? 0 : 1);
            const arcX = flipX ? -h.width : h.width;
            svg += `<g transform="translate(${hingeX}, ${hingeY})">
                <path d="M ${arcX} 0 A ${h.width} ${h.width} 0 0 ${swp} 0 ${swingY}" fill="none" stroke="${lineStroke}" stroke-width="12" />
                <line x1="0" y1="0" x2="0" y2="${swingY}" stroke="${lineStroke}" stroke-width="15" />
            </g>`;
            break;
        }
    }
    if (h.is_maindoor || (h.name || '').toLowerCase().includes('entry')) {
        svg += `<g>
            <path d="M 0,-20 L 0,10 M -12,-2 L 0,10 L 12,-2" fill="none" stroke="#2e7d32" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
            <text y="-110" font-size="25" fill="#2e7d32" font-weight="900" text-anchor="middle" font-family="Inter, serif">ENTRY</text>
        </g>`;
    }

    return svg;
}
export function renderWindowSVG(h: any): string {
    const archStyle = getHoleArchitecturalStyle(h);
    const halfWidth = h.width / 2, thickness = h.thickness || 200, halfThick = thickness / 2;
    const inset = Math.max(8, thickness * 0.2);
    const winColor = "#000000"; // Forced thick dark black

    let svg = '';
    switch (archStyle) {
        case 'fixed':
            svg += `<rect x="${-halfWidth}" y="${-halfThick}" width="${h.width}" height="${thickness}" fill="none" stroke="${winColor}" stroke-width="15" />`;
            svg += `<line x1="${-halfWidth}" y1="${-halfThick + inset}" x2="${halfWidth}" y2="${-halfThick + inset}" stroke="${winColor}" stroke-width="8" />`;
            svg += `<line x1="${-halfWidth}" y1="${halfThick - inset}" x2="${halfWidth}" y2="${halfThick - inset}" stroke="${winColor}" stroke-width="8" />`;
            break;

        case 'sliding':
            svg += `<rect x="${-halfWidth}" y="${-halfThick}" width="${h.width}" height="${thickness}" fill="none" stroke="${winColor}" stroke-width="15" />`;
            svg += `<rect x="${-halfWidth + 5}" y="${-halfThick + inset}" width="${h.width * 0.52}" height="${thickness - inset * 2}" fill="none" stroke="${winColor}" stroke-width="10" />`;
            svg += `<rect x="${halfWidth - 5 - h.width * 0.52}" y="${-halfThick + inset * 1.5}" width="${h.width * 0.52}" height="${thickness - inset * 3}" fill="none" stroke="${winColor}" stroke-width="8" stroke-dasharray="20,10" />`;
            break;

        case 'double_hung':
            svg += `<rect x="${-halfWidth}" y="${-halfThick}" width="${h.width}" height="${thickness}" fill="none" stroke="${winColor}" stroke-width="15" />`;
            svg += `<rect x="${-halfWidth + 5}" y="${-halfThick + inset}" width="${h.width - 10}" height="${halfThick - inset}" fill="none" stroke="${winColor}" stroke-width="10" />`;
            svg += `<rect x="${-halfWidth + 5}" y="0" width="${h.width - 10}" height="${halfThick - inset}" fill="none" stroke="${winColor}" stroke-width="10" />`;
            break;

        case 'awning':
            svg += `<rect x="${-halfWidth}" y="${-halfThick}" width="${h.width}" height="${thickness}" fill="none" stroke="${winColor}" stroke-width="15" />`;
            svg += `<rect x="${-halfWidth + inset}" y="${-halfThick + inset}" width="${h.width - inset * 2}" height="${thickness - inset * 2}" fill="none" stroke="${winColor}" stroke-width="10" stroke-dasharray="30,20" />`;
            svg += `<line x1="${-halfWidth}" y1="${-halfThick}" x2="${halfWidth}" y2="${-halfThick}" stroke="${winColor}" stroke-width="25" />`;
            break;

        case 'bay':
            svg += `<rect x="${-halfWidth * 0.5}" y="${-halfThick}" width="${h.width * 0.5}" height="${thickness}" fill="none" stroke="${winColor}" stroke-width="15" />`;
            svg += `<path d="M ${-halfWidth} ${halfThick} L ${-halfWidth * 0.5} ${halfThick} L ${-halfWidth * 0.5} ${-halfThick} L ${-halfWidth} ${-halfThick} Z" fill="none" stroke="${winColor}" stroke-width="12" />`;
            svg += `<path d="M ${halfWidth} ${halfThick} L ${halfWidth * 0.5} ${halfThick} L ${halfWidth * 0.5} ${-halfThick} L ${halfWidth} ${-halfThick} Z" fill="none" stroke="${winColor}" stroke-width="12" />`;
            break;

        case 'casement':
        default:
            svg += `<line x1="${-halfWidth}" y1="${-halfThick}" x2="${halfWidth}" y2="${-halfThick}" stroke="${winColor}" stroke-width="15" />`;
            svg += `<line x1="${-halfWidth}" y1="${halfThick}" x2="${halfWidth}" y2="${halfThick}" stroke="${winColor}" stroke-width="15" />`;
            svg += `<line x1="${-halfWidth}" y1="0" x2="${halfWidth}" y2="0" stroke="${winColor}" stroke-width="10" />`;
            svg += `<line x1="${-halfWidth}" y1="${-halfThick}" x2="${-halfWidth}" y2="${halfThick}" stroke="${winColor}" stroke-width="15" />`;
            svg += `<line x1="${halfWidth}" y1="${-halfThick}" x2="${halfWidth}" y2="${halfThick}" stroke="${winColor}" stroke-width="15" />`;
            svg += `<circle cx="${-halfWidth}" cy="${-halfThick * 0.4}" r="15" fill="${winColor}" />`;
            svg += `<circle cx="${-halfWidth}" cy="${halfThick * 0.4}" r="15" fill="${winColor}" />`;
            break;
    }
    return svg;
}