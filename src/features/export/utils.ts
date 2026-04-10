import { computeWallRender, computeJoins } from '../../core/geometry/wallGeometry';
import { findPolygonVisualCenter } from '../../utils/geometry';
import type { Vertex, Line, Hole } from '../../core/models/Scene';
import {
    formatDimension,
    formatAreaByKey,
    renderDoorSVG,
    renderWindowSVG,
    renderAreaDimensions,
    renderExteriorDimensions,
    type LengthUnit,
    type AreaUnitKey,
    type AreaDimVisibilityMode,
    type StyleConfig
} from './renderUtils';

/**
 * Main Floorplan SVG Generator
 * Assembles rooms, walls, openings, furniture, and dimensions into a single SVG string.
 */
export function generateSVG(
    layer: any,
    lengthUnit: LengthUnit,
    areaUnit: AreaUnitKey,
    style: StyleConfig,
    showDoors: boolean,
    showFurniture: boolean,
    showDimensions: boolean,
    transparentBackground: boolean = false,
    options: { dimVisibilityMode?: AreaDimVisibilityMode } = {},
): string {
    const { lines, vertices, areas, holes, items } = layer;
    const joins = computeJoins(lines as Record<string, Line>, vertices as Record<string, Vertex>);

    // Compute bounding box
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const vList = Object.values(vertices) as Vertex[];
    if (vList.length === 0) {
        return `<svg viewBox="0 0 800 600" xmlns="http://www.w3.org/2000/svg"><rect width="800" height="600" fill="${style.background}"/><text x="400" y="300" text-anchor="middle" font-family="Arial" font-size="32" fill="#aaa">No floor plan drawn yet</text></svg>`;
    }
    vList.forEach((v) => {
        minX = Math.min(minX, v.x); minY = Math.min(minY, v.y);
        maxX = Math.max(maxX, v.x); maxY = Math.max(maxY, v.y);
    });

    const maxDim = Math.max(maxX - minX, maxY - minY);
    const padding = Math.max(2000, maxDim * 0.25);
    const floorMinX = minX - padding, floorMinY = minY - padding;
    const floorMaxX = maxX + padding, floorMaxY = maxY + padding;
    const floorWidth = floorMaxX - floorMinX, floorHeight = floorMaxY - floorMinY;

    let svg = `<svg viewBox="${floorMinX} ${floorMinY} ${floorWidth} ${floorHeight}" xmlns="http://www.w3.org/2000/svg">`;
    svg += `<defs><pattern id="hatchPattern" width="40" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="40" stroke="#ccc" stroke-width="2"/></pattern><pattern id="wallHatch" width="30" height="30" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="30" stroke="#444" stroke-width="1.5"/></pattern></defs>`;

    if (!transparentBackground) svg += `<rect x="${floorMinX}" y="${floorMinY}" width="${floorWidth}" height="${floorHeight}" fill="${style.background}"/>`;

    if (style.id === 'blueprint') {
        const gs = 1000;
        svg += `<g stroke="${style.dimColor}" stroke-width="8" opacity="0.15">`;
        for (let gx = Math.floor(floorMinX / gs) * gs; gx <= floorMaxX; gx += gs) svg += `<line x1="${gx}" y1="${floorMinY}" x2="${gx}" y2="${floorMaxY}"/>`;
        for (let gy = Math.floor(floorMinY / gs) * gs; gy <= floorMaxY; gy += gs) svg += `<line x1="${floorMinX}" y1="${gy}" x2="${floorMaxX}" y2="${gy}"/>`;
        svg += `</g>`;
    }

    // --- Rooms Render ---
    Object.values(areas as Record<string, any>).forEach((area, idx) => {
        const pts = area.vertices.map((vid: string) => vertices[vid]).filter(Boolean);
        if (pts.length < 3) return;
        const d = pts.map((p: any, i: number) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z';
        const fill = style.areaFill === 'colored' ? (style.roomColors?.[idx % (style.roomColors?.length || 1)] || '#eee') : (style.areaFill || 'transparent');
        svg += `<path d="${d}" fill="${fill}" opacity="${(style.id === 'blueprint' || style.id === 'technical') ? 0.2 : 0.8}" stroke="${style.areaStroke || 'none'}" stroke-width="15"/>`;
    });

    // --- Walls and Openings ---
    Object.values(lines as Record<string, any>).forEach((wall) => {
        if (!wall.visible) return;
        const lineHoles: Record<string, Hole> = {};
        if (showDoors && holes) Object.entries(holes as Record<string, Hole>).forEach(([hid, h]) => { if (h.line === wall.id) lineHoles[hid] = h; });
        const rd = computeWallRender(wall as Line, vertices, lines as Record<string, Line>, joins, lineHoles);
        rd.chunks.forEach((chunk) => {
            const p = chunk.pts;
            svg += `<path d="M ${p[0]} ${p[1]} L ${p[2]} ${p[3]} L ${p[4]} ${p[5]} L ${p[6]} ${p[7]} Z" fill="${style.wallFill}" stroke="${style.wallStroke || 'none'}" stroke-width="15"/>`;
        });
        if (showDoors) {
            rd.holes.forEach((h: any) => {
                const originalHole = holes?.[h.id], cx = (h.topL.x + h.topR.x) / 2, cy = (h.topL.y + h.topR.y) / 2;
                const holeThickness = Math.hypot(h.topL.x - h.botL.x, h.topL.y - h.botL.y);
                const isWindow = originalHole?.type?.toLowerCase().includes('window') || originalHole?.name?.toLowerCase().includes('window');
                svg += `<g data-hole-id="${h.id}" style="cursor: pointer; pointer-events: all;" transform="translate(${cx}, ${cy}) rotate(${(h.angle * 180) / Math.PI})">`;
                svg += isWindow ? renderWindowSVG({ ...h, thickness: holeThickness, originalHole }, style) : renderDoorSVG({ ...h, thickness: holeThickness, originalHole }, style);
                svg += `</g>`;
            });
        }
    });

    svg += `<g fill="${style.wallFill}">`;
    Object.keys(vertices).forEach(vid => {
        const conns = Object.values(lines as Record<string, any>).filter((w) => w.visible && w.vertices.includes(vid));
        if (conns.length < 2) return;
        const th = conns.reduce((acc, w) => acc + (w.properties?.thickness?.length ?? 200), 0) / conns.length;
        svg += `<circle cx="${vertices[vid].x}" cy="${vertices[vid].y}" r="${th / 1.9}"/>`;
    });
    svg += `</g>`;

    // --- Furniture Render ---
    if (showFurniture && items) {
        Object.values(items as Record<string, any>).forEach((item) => {
            if (!item.x && !item.y) return;
            const w = item.properties?.width?.length ?? 500, d = item.properties?.depth?.length ?? 500, rot = (item.rotation ?? 0) * (180 / Math.PI);
            const svgUrl = item.asset_urls?.SVG_URL || item.asset_urls?.svg_Url || '';
            svg += `<g transform="rotate(${rot} ${item.x} ${item.y})">`;
            if (svgUrl) svg += `<image x="${item.x - w / 2}" y="${item.y - d / 2}" width="${w}" height="${d}" href="${svgUrl}" preserveAspectRatio="xMidYMid meet" opacity="${style.furnitureOpacity || 0.85}" crossOrigin="anonymous"/>`;
            else svg += `<rect x="${item.x - w / 2}" y="${item.y - d / 2}" width="${w}" height="${d}" fill="${style.furnitureFill || '#bbb'}" stroke="${style.furnitureStroke || '#777'}" stroke-width="15" opacity="${style.furnitureOpacity || 0.55}" rx="20"/>`;
            svg += `</g>`;
        });
    }

    const dimVisibilityMode = options.dimVisibilityMode || 'area';
    const ls = Math.max(0.35, Math.min(1.0, maxDim / 11000)), dimFS = 300 * ls, placedLabels: any[] = [];
    Object.values(areas as Record<string, any>).forEach((area) => {
        const pts = area.vertices.map((vid: string) => vertices[vid]).filter(Boolean);
        if (pts.length < 3) return;
        const center = findPolygonVisualCenter(pts);

        let raw = 0; for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; raw += pts[i].x * pts[j].y - pts[j].x * pts[i].y; }
        const areaVal = Math.abs(raw / 2);
        const label = (area.properties?.label || 'ROOM').toUpperCase();

        // Calculate LxW label if needed
        let subLabel = '';
        if (dimVisibilityMode === 'l_x_w') {
            let aMinX = Infinity, aMinY = Infinity, aMaxX = -Infinity, aMaxY = -Infinity;
            pts.forEach((v: any) => {
                aMinX = Math.min(aMinX, v.x); aMinY = Math.min(aMinY, v.y);
                aMaxX = Math.max(aMaxX, v.x); aMaxY = Math.max(aMaxY, v.y);
            });
            const w = aMaxX - aMinX, h = aMaxY - aMinY;
            subLabel = `${formatDimension(w, lengthUnit)} x ${formatDimension(h, lengthUnit)}`;
        } else {
            subLabel = formatAreaByKey(areaVal, areaUnit);
        }

        // Adjusted for mm units (approx 10x reference)
        const scaleFactor = Math.min(1.2, Math.max(0.65, Math.sqrt(areaVal) / 450));
        const nameFontSize = 300 * scaleFactor;
        const areaFontSize = 270 * scaleFactor;
        const orangeColor = '#FF510E';

        if (areaVal < 100000 && scaleFactor < 0.6) return;
        if (placedLabels.some(pl => pl.text === label && Math.hypot(pl.x - center.x, pl.y - center.y) < 800)) return;
        placedLabels.push({ x: center.x, y: center.y, text: label });

        svg += `<text x="${center.x}" y="${center.y - 50 * scaleFactor}" font-family='"Times New Roman", serif' font-size="${nameFontSize}" font-weight="800" fill="${orangeColor}" text-anchor="middle">${label}</text>`;
        svg += `<text x="${center.x}" y="${center.y + (nameFontSize / 1.5) + (120 * scaleFactor)}" font-family='"Times New Roman", serif' font-size="${areaFontSize}" font-weight="750" fill="${orangeColor}" text-anchor="middle">${subLabel}</text>`;
    });

    if (showDimensions) {
        Object.values(areas).forEach(area => { svg += renderAreaDimensions(area, vertices, lines, holes, style.dimColor, ls, dimFS, lengthUnit); });
        svg += renderExteriorDimensions(vertices, lines, holes, areas, style.dimColor, ls, dimFS, lengthUnit);
    }

    return svg + '</svg>';
}

export { STYLES, computeTotalArea } from './renderUtils';
export type { FloorplanStyle, LengthUnit, AreaUnitKey, StyleConfig } from './renderUtils';
