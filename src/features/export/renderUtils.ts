import { formatDimension } from '../../core/utils/units';
export { formatDimension };
import type { Unit } from '../../core/utils/units';
import type { Vertex, Line, Hole, Area } from '../../core/models/Scene';

export type FloorplanStyle = 'classic' | 'blueprint' | 'technical' | 'modern' | 'colored' | 'presentation' | 'cad' | 'schematic';
export type LengthUnit = Unit;
export type AreaUnitKey = 'mm2' | 'cm2' | 'm2' | 'ft2' | 'in2';
export type AreaDimVisibilityMode = 'area' | 'l_x_w';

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
        background: '#e1e4e6', labelColor: '#000000', dimColor: '#333', borderColor: '#000000',
        areaFill: '#ffffff', areaStroke: 'none', furnitureStroke: 'rgb(0, 0, 0)', furnitureOpacity: 0.5
    },
    {
        id: 'technical', name: 'Technical', description: 'Detailed technical drawing with hatching',
        wallFill: '#404040', wallStroke: '#303030', windowColor: '#505050', doorColor: '#505050',
        background: '#e1e4e6', labelColor: '#000000', dimColor: '#111', borderColor: '#000000',
        areaFill: 'transparent', areaStroke: '#a0a090', furnitureFill: 'url(#hatchPattern)', furnitureStroke: '#707070', furnitureOpacity: 0.5
    },
    {
        id: 'modern', name: 'Modern', description: 'Clean minimalist with accent colors',
        wallFill: '#1a1a2e', wallStroke: '#0f0f1f', windowColor: '#00d9ff', doorColor: '#e94560',
        background: '#e1e4e6', labelColor: '#000000', dimColor: '#111', borderColor: '#000000',
        areaFill: '#fafafa', areaStroke: 'none', furnitureFill: '#f8f8f8', furnitureStroke: '#e94560', furnitureOpacity: 0.5
    },
    {
        id: 'colored', name: 'Colored', description: 'Color-coded rooms for presentations',
        wallFill: '#343a40', wallStroke: '#212529', windowColor: '#0dcaf0', doorColor: '#6c757d',
        background: '#e1e4e6', labelColor: '#000000', dimColor: '#333', borderColor: '#343a40',
        areaFill: 'colored', areaStroke: '#adb5bd', furnitureFill: '#fff3cd', furnitureStroke: '#856404', furnitureOpacity: 0.5,
        roomColors: ['#cce5ff', '#d4edda', '#fff3cd', '#f8d7da', '#e2d5f1', '#d1ecf1', '#ffeeba', '#c3e6cb']
    },
    {
        id: 'presentation', name: 'Presentation', description: 'High contrast for slides and prints',
        wallFill: '#000000', wallStroke: '#000000', windowColor: '#000', doorColor: '#000',
        background: '#e1e4e6', labelColor: '#000', dimColor: '#000', borderColor: '#000',
        areaFill: '#f0f0f0', areaStroke: 'none', furnitureFill: '#e0e0e0', furnitureStroke: '#000', furnitureOpacity: 0.5
    },
    {
        id: 'cad', name: 'CAD View', description: 'Professional high-contrast CAD style (B&W)',
        wallFill: 'transparent', wallStroke: '#000000', windowColor: '#000000', doorColor: '#000000',
        background: '#e1e4e6', labelColor: '#000', dimColor: '#000', borderColor: '#000',
        areaFill: 'transparent', areaStroke: 'none', furnitureFill: 'none', furnitureStroke: '#333', furnitureOpacity: 0.5
    },
    {
        id: 'schematic', name: 'Schematic', description: 'Architectural drafting style with hatched walls',
        wallFill: 'url(#wallHatch)', wallStroke: '#111111', windowColor: '#111111', doorColor: '#111111',
        background: '#e1e4e6', labelColor: '#111111', dimColor: '#111', borderColor: '#111',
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
    showExtensions: boolean = true, extOrigin?: { x: number; y: number; x2: number; y2: number },
    isInner: boolean = false
): string {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    if (len < 10) return '';
    const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    const tickLen = 100 * labelScale, textPadding = 120 * labelScale;
    let svg = '';
    if (showExtensions && extOrigin) {
        svg += `<line x1="${extOrigin.x}" y1="${extOrigin.y}" x2="${x1}" y2="${y1}" stroke="${color}" stroke-width="${4 * labelScale}" opacity="0.5"/>`;
        svg += `<line x1="${extOrigin.x2}" y1="${extOrigin.y2}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${4 * labelScale}" opacity="0.5"/>`;
    }
    svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${10 * labelScale}"/>`;
    const tx = ux * 15 * labelScale, ty = uy * 15 * labelScale;
    svg += `<line x1="${x1 - tickLen * nx - tx}" y1="${y1 - tickLen * ny - ty}" x2="${x1 + tickLen * nx + tx}" y2="${y1 + tickLen * ny + ty}" stroke="${color}" stroke-width="${15 * labelScale}" transform="rotate(45 ${x1} ${y1})"/>`;
    svg += `<line x1="${x2 - tickLen * nx - tx}" y1="${y2 - tickLen * ny - ty}" x2="${x2 + tickLen * nx + tx}" y2="${y2 + tickLen * ny + ty}" stroke="${color}" stroke-width="${15 * labelScale}" transform="rotate(45 ${x2} ${y2})"/>`;
    const midX = (x1 + x2) / 2, midY = (y1 + y2) / 2;
    const rot = Math.atan2(dy, dx) * (180 / Math.PI);
    const textRot = (rot > 90 || rot < -90) ? rot + 180 : rot;

    // Define the push direction: outer dimensions are pushed away (1), 
    // inner dimensions are placed in the gap between wall and line (-1)
    const pushDir = isInner ? -1 : 1;

    let txtX = midX, txtY = midY;
    const pushDist = textPadding + fontSize * 0.35;

    if (showExtensions && extOrigin) {
        const evx = x1 - extOrigin.x, evy = y1 - extOrigin.y;
        const elen = Math.hypot(evx, evy);

        // If inner, we want to center the text in the gap closer to the dimension line
        // Pushing back by about 30% of elen ensures a safe distance from the wall face
        const effectivePushDist = isInner ? (elen * 0.30) : pushDist;

        if (elen > 0.1) {
            txtX = midX + (evx / elen) * effectivePushDist * pushDir;
            txtY = midY + (evy / elen) * effectivePushDist * pushDir;
        }
    } else {
        const rad = textRot * Math.PI / 180;
        txtX = midX + Math.sin(rad) * pushDist * pushDir;
        txtY = midY - Math.cos(rad) * pushDist * pushDir;
    }

    const labelText = formatDimension(lenMm, unit);
    svg += `<text x="${txtX}" y="${txtY}" font-family='"Times New Roman", serif' font-size="${fontSize}" font-weight="600" fill="${color}" text-anchor="middle" dominant-baseline="central" transform="rotate(${textRot} ${txtX} ${txtY})">${labelText}</text>`;
    return svg;
}
export function renderAreaDimensions(area: any, vertices: Record<string, Vertex>, lines: Record<string, Line>, holes: Record<string, Hole>, color: string, labelScale: number, fontSize: number, unit: LengthUnit): string {
    const pts = (area.vertices || []).map((vid: string) => vertices[vid]).filter(Boolean);
    if (pts.length < 3) return '';
    const centroid = getPolygonCentroid(pts);
    let svg = '';

    for (let i = 0; i < pts.length; i++) {
        const p1 = pts[i], p2 = pts[(i + 1) % pts.length], dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy);

        // Find the line for this segment to get its thickness
        const matchingLine = Object.values(lines).find(l =>
            (l.vertices[0] === p1.id && l.vertices[1] === p2.id) ||
            (l.vertices[1] === p1.id && l.vertices[0] === p2.id)
        );

        // INTERIOR CALCULATION: Subtract half thickness of adjacent walls at corners
        // For simplicity and matching 2D editor behavior, we use half thickness of the CURRENT wall 
        // at each vertex if it's a standard joint.
        const currentThickness = matchingLine?.properties?.thickness?.length ?? 200;

        // In the 2D editor, for rectangular rooms, interior = center_len - wall_thickness
        // We achieve this by subtracting half thickness from each end.
        const intLen = len - currentThickness;

        const lineHoles = matchingLine ? Object.values(holes).filter(h => h.line === matchingLine.id) : [];
        const holeData = lineHoles.map(h => {
            const wa = vertices[matchingLine!.vertices[0]];
            const wb = vertices[matchingLine!.vertices[1]];
            const dx_w = wb.x - wa.x, dy_w = wb.y - wa.y;
            const len_w = Math.hypot(dx_w, dy_w);
            return {
                x: wa.x + (dx_w / len_w) * h.offset,
                y: wa.y + (dy_w / len_w) * h.offset,
                width: h.properties?.width?.length ?? 1000
            };
        });

        // Split by holes but use the interior length for the label
        // We calculate the inner segment boundaries
        const ux = dx / len, uy = dy / len;
        const innerP1 = { x: p1.x + ux * (currentThickness / 2), y: p1.y + uy * (currentThickness / 2) };
        const innerP2 = { x: p2.x - ux * (currentThickness / 2), y: p2.y - uy * (currentThickness / 2) };

        const segments = splitSegmentByHoles(innerP1, innerP2, holeData, 0);
        const { nx, ny } = getSegmentNormal(p1, p2);
        const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
        const side = ((centroid.x - midX) * nx + (centroid.y - midY) * ny) > 0 ? 1 : -1;
        // SIGNIFICANTLY INCREASED OFFSET: Architectural mm-labels (e.g., '12345 mm') are quite wide.
        // We need a large gap (1100mm+ at 1:1) to ensure the text fits between the wall and line.
        const offset = (currentThickness / 2) + Math.max(500 * labelScale, 300 * (labelScale > 1 ? 1 : labelScale));
        const ox = nx * side * offset, oy = ny * side * offset;

        segments.forEach(seg => {
            const segUx = (innerP2.x - innerP1.x) / intLen;
            const segUy = (innerP2.y - innerP1.y) / intLen;
            const sp1x = innerP1.x + segUx * seg.start, sp1y = innerP1.y + segUy * seg.start;
            const sp2x = innerP1.x + segUx * seg.end, sp2y = innerP1.y + segUy * seg.end;

            svg += renderDimLineHelper(
                sp1x + ox, sp1y + oy,
                sp2x + ox, sp2y + oy,
                seg.end - seg.start,
                color, labelScale, fontSize * 0.85, unit, // Slightly smaller for interior
                false, { x: sp1x, y: sp1y, x2: sp2x, y2: sp2y },
                true
            );
        });
    }
    return svg;
}
export function renderExteriorDimensions(vertices: Record<string, Vertex>, lines: Record<string, Line>, _holes: Record<string, Hole>, areas: Record<string, Area>, color: string, labelScale: number, fontSize: number, unit: LengthUnit): string {
    const lineUsage: Record<string, number> = {};
    Object.values(areas).forEach(area => {
        const vids = area.vertices || [];
        for (let i = 0; i < vids.length; i++) {
            const matchingLine = Object.values(lines).find(l => (l.vertices[0] === vids[i] && l.vertices[1] === vids[(i + 1) % vids.length]) || (l.vertices[1] === vids[i] && l.vertices[0] === vids[(i + 1) % vids.length]));
            if (matchingLine) lineUsage[matchingLine.id] = (lineUsage[matchingLine.id] || 0) + 1;
        }
    });
    const boundaryLines = Object.values(lines).filter(l => (lineUsage[l.id] || 0) < 2);
    if (!boundaryLines.length) return '';
    const vList = Object.values(vertices);
    const minX = Math.min(...vList.map(v => v.x)), maxX = Math.max(...vList.map(v => v.x));
    const minY = Math.min(...vList.map(v => v.y)), maxY = Math.max(...vList.map(v => v.y));
    const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
    let svg = '';
    boundaryLines.forEach(line => {
        const v1 = vertices[line.vertices[0]], v2 = vertices[line.vertices[1]];
        if (!v1 || !v2) return;
        const dx = v2.x - v1.x, dy = v2.y - v1.y, len = Math.hypot(dx, dy);
        const { nx, ny } = getSegmentNormal(v1, v2);
        const centerX_line = centerX, centerY_line = centerY;
        const side = ((centerX_line - (v1.x + v2.x) / 2) * nx + (centerY_line - (v1.y + v2.y) / 2) * ny) <= 0 ? 1 : -1;

        const currentThickness = line.properties?.thickness?.length ?? 200;
        const offset = (currentThickness / 2) + (600 * labelScale);

        // EXTERIOR CALCULATION: Add half thickness of adjacent walls
        const extLen = len + currentThickness;
        const ux = dx / len, uy = dy / len;

        // Extend endpoints by half thickness to show full building boundary
        const extP1 = { x: v1.x - ux * (currentThickness / 2), y: v1.y - uy * (currentThickness / 2) };
        const extP2 = { x: v2.x + ux * (currentThickness / 2), y: v2.y + uy * (currentThickness / 2) };

        svg += renderDimLineHelper(
            extP1.x + nx * side * offset, extP1.y + ny * side * offset,
            extP2.x + nx * side * offset, extP2.y + ny * side * offset,
            extLen,
            color, labelScale, fontSize, unit,
            false, { x: v1.x, y: v1.y, x2: v2.x, y2: v2.y }
        );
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
export function renderDoorSVG(h: any, styleConfig: StyleConfig): string {
    const archStyle = getHoleArchitecturalStyle(h);
    const halfWidth = h.width / 2, thickness = h.thickness || 200, halfThick = thickness / 2;
    const flipZ = h.originalHole?.flipZ ?? h.flipZ ?? false, flipX = h.originalHole?.flipX ?? h.flipX ?? false;
    const hingeY = flipZ ? -halfThick : halfThick;
    const lineStroke = "#000000"; // Forced thick dark black

    let svg = `<rect x="${-halfWidth}" y="${-halfThick - 1}" width="${h.width}" height="${thickness + 2}" fill="${styleConfig.background}" stroke="none" />`;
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
            svg += `<rect x="${-halfWidth}" y="${-halfThick}" width="${halfWidth}" height="${thickness}" fill="none" stroke="${lineStroke}" stroke-width="6" stroke-dasharray="30,20" />`;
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
export function renderWindowSVG(h: any, styleConfig: StyleConfig): string {
    const archStyle = getHoleArchitecturalStyle(h);
    const halfWidth = h.width / 2, thickness = h.thickness || 200, halfThick = thickness / 2;
    const inset = Math.max(8, thickness * 0.2);
    const winColor = "#000000"; // Forced thick dark black

    let svg = `<rect x="${-halfWidth}" y="${-halfThick - 1}" width="${h.width}" height="${thickness + 2}" fill="${styleConfig.background}" stroke="none" />`;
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