import { computeWallRender, computeJoins } from '../../core/geometry/wallGeometry';
import { getFullImageUrl } from '../../core/utils/imageUtils';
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
 * Cache for raw SVG content (fetched once per URL)
 */
const svgContentCache = new Map<string, Promise<string | null>>();

/**
 * Cache for processed SVG data URLs (svgUrl + style combo)
 */
const svgDataUrlCache = new Map<string, Promise<string | null>>();

/**
 * Create a cache key from SVG URL and style properties
 */
function getCacheKey(svgUrl: string, style: StyleConfig, itemColor?: string): string {
    return `${svgUrl}:${style.id}:${style.furnitureFill}:${style.furnitureStroke}:${itemColor || ''}`;
}

/**
 * Fetch raw SVG content with caching to avoid duplicate requests
 */
function fetchSvgContent(svgUrl: string): Promise<string | null> {
    if (!svgUrl) return Promise.resolve(null);

    const resolvedUrl = getFullImageUrl(svgUrl);

    // Return cached promise to deduplicate in-flight requests
    if (svgContentCache.has(resolvedUrl)) {
        return svgContentCache.get(resolvedUrl)!;
    }

    const fetchPromise = (async () => {
        try {
            const response = await fetch(resolvedUrl);
            return response.text();
        } catch (e) {
            console.error('Failed to fetch SVG:', resolvedUrl, e);
            return null;
        }
    })();

    svgContentCache.set(resolvedUrl, fetchPromise);
    return fetchPromise;
}

/**
 * Apply color transformations and viewBox fixing to SVG content
 */
function transformSvg(svgContent: string, style: StyleConfig, itemColor?: string): string {
    if (!svgContent) return '';

    // Color transformation (preserving none, transparent, and url references)
    let modifiedSvg = svgContent
        .replace(/fill="(?!none|transparent|url)([^"]*)"/gi, `fill="${itemColor || style.furnitureFill || '#bbb'}"`)
        .replace(/stroke="(?!none|transparent|url)([^"]*)"/gi, `stroke="${style.furnitureStroke || '#777'}"`);

    // ViewBox fix
    if (!modifiedSvg.includes('viewBox')) {
        const wMatch = modifiedSvg.match(/width="([^"]+)"/);
        const hMatch = modifiedSvg.match(/height="([^"]+)"/);
        if (wMatch && hMatch) {
            modifiedSvg = modifiedSvg.replace('<svg', `<svg viewBox="0 0 ${wMatch[1]} ${hMatch[1]}"`);
        }
    }

    return modifiedSvg;
}

/**
 * Convert SVG string to data URL
 */
function svgToDataUrl(svgContent: string): Promise<string> {
    return new Promise((resolve) => {
        const blob = new Blob([svgContent], { type: 'image/svg+xml' });
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(blob);
    });
}

/**
 * Process SVG URL with full caching - raw fetch + transformed data URL
 * Caches both raw SVG and final data URLs to avoid re-processing on style changes
 */
async function processSvgUrl(style: StyleConfig, svgUrl: string, itemColor?: string): Promise<string | null> {
    if (!svgUrl) return null;

    const resolvedUrl = getFullImageUrl(svgUrl);
    const cacheKey = getCacheKey(resolvedUrl, style, itemColor);

    // Return cached promise for this specific style combination
    if (svgDataUrlCache.has(cacheKey)) {
        return svgDataUrlCache.get(cacheKey)!;
    }

    const processPromise = (async () => {
        try {
            // Fetch raw content (cached if already loaded)
            const rawSvg = await fetchSvgContent(resolvedUrl);
            if (!rawSvg) return null;

            // Transform colors
            const transformedSvg = transformSvg(rawSvg, style, itemColor);

            // Convert to data URL
            return await svgToDataUrl(transformedSvg);
        } catch (e) {
            console.error('Failed to process SVG:', resolvedUrl, e);
            return null;
        }
    })();

    svgDataUrlCache.set(cacheKey, processPromise);
    return processPromise;
}

/**
 * Main Floorplan SVG Generator
 * Assembles rooms, walls, openings, furniture, and dimensions into a single SVG string.
 */
export async function generateSVG(
    layer: any,
    lengthUnit: LengthUnit,
    areaUnit: AreaUnitKey,
    style: StyleConfig,
    showDoors: boolean,
    showFurniture: boolean,
    showDimensions: boolean,
    transparentBackground: boolean = false,
    options: { dimVisibilityMode?: AreaDimVisibilityMode } = {},
): Promise<string> {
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
        if (wall.visible === false) return;
        const lineHoles: Record<string, Hole> = {};
        if (showDoors && holes) Object.entries(holes as Record<string, Hole>).forEach(([hid, h]) => { if (h.line === wall.id) lineHoles[hid] = h; });
        const rd = computeWallRender(wall as Line, vertices, lines as Record<string, Line>, joins, lineHoles);
        rd.chunks.forEach((chunk) => {
            const p = chunk.pts;
            svg += `<path d="M ${p[0]} ${p[1]} L ${p[2]} ${p[3]} L ${p[4]} ${p[5]} L ${p[6]} ${p[7]} Z" fill="${style.wallFill || '#000'}" stroke="${style.wallStroke || 'none'}" stroke-width="${style.id === 'cad' ? 8 : 25}"/>`;
        });
        if (showDoors) {
            rd.holes.forEach((h: any) => {
                const originalHole = holes?.[h.id];
                // True centre = midpoint of all 4 corners (centred on wall thickness)
                const cx = (h.topL.x + h.topR.x + h.botL.x + h.botR.x) / 4;
                const cy = (h.topL.y + h.topR.y + h.botL.y + h.botR.y) / 4;
                const holeThickness = Math.hypot(h.topL.x - h.botL.x, h.topL.y - h.botL.y);
                const isWindow = originalHole?.type?.toLowerCase().includes('window') || originalHole?.name?.toLowerCase().includes('window');
                svg += `<g data-hole-id="${h.id}" style="cursor: pointer; pointer-events: all;" transform="translate(${cx}, ${cy}) rotate(${(h.angle * 180) / Math.PI})">`;
                svg += isWindow ? renderWindowSVG({ ...h, thickness: holeThickness, originalHole }) : renderDoorSVG({ ...h, thickness: holeThickness, originalHole });
                svg += `</g>`;
            });
        }
    });

    // --- Vertex Junction Fill (convex hull of exact miter corners) ---
    // For each vertex where 2+ walls meet, collect the actual miter corner
    // points from the joins map and fill their convex hull. This eliminates
    // white gaps at wall junctions without any circular artifacts.
    const convexHull = (pts: { x: number; y: number }[]): { x: number; y: number }[] => {
        if (pts.length < 3) return pts;
        const sorted = [...pts].sort((a, b) => a.x !== b.x ? a.x - b.x : a.y - b.y);
        const lower: { x: number; y: number }[] = [];
        for (const p of sorted) {
            while (lower.length >= 2 && ((lower[lower.length - 1].x - lower[lower.length - 2].x) * (p.y - lower[lower.length - 2].y) - (lower[lower.length - 1].y - lower[lower.length - 2].y) * (p.x - lower[lower.length - 2].x)) <= 0) lower.pop();
            lower.push(p);
        }
        const upper: { x: number; y: number }[] = [];
        for (let i = sorted.length - 1; i >= 0; i--) {
            const p = sorted[i];
            while (upper.length >= 2 && ((upper[upper.length - 1].x - upper[upper.length - 2].x) * (p.y - upper[upper.length - 2].y) - (upper[upper.length - 1].y - upper[upper.length - 2].y) * (p.x - upper[upper.length - 2].x)) <= 0) upper.pop();
            upper.push(p);
        }
        lower.pop(); upper.pop();
        return [...lower, ...upper];
    };

    svg += `<g fill="${style.wallFill || '#000000'}">`;
    Object.keys(vertices).forEach(vid => {
        const conns = Object.values(lines as Record<string, any>).filter((w) => w.visible !== false && w.vertices.includes(vid));
        if (conns.length < 2) return;

        // Collect all exact miter corner points for this vertex from the joins map
        const cornerPts: { x: number; y: number }[] = [];
        conns.forEach((w: any) => {
            const join = joins.get(w.id);
            if (!join) return;
            const isStart = w.vertices[0] === vid;
            const side = isStart ? join.start : join.end;
            cornerPts.push(side.left, side.right);
        });

        if (cornerPts.length < 3) return;

        const hull = convexHull(cornerPts);
        if (hull.length < 3) return;
        const d = hull.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z';
        svg += `<path d="${d}"/>`;
    });
    svg += `</g>`;

    function getItemSvgUrl(item: any): string | null {
        return item?.asset_urls?.SVG_URL || item?.asset_urls?.thumbnail_url || item?.asset_urls?.svg_Url || item?.svgUrl || null;
    }

    // --- Furniture Render ---
    if (showFurniture && items) {
        // Process SVGs asynchronously
        const processedSvgs = await Promise.all(
            Object.entries(items as Record<string, any>).map(async ([id, item]) => {
                const svgUrl = getItemSvgUrl(item);
                if (!svgUrl) return { id, dataUrl: null };
                const dataUrl = await processSvgUrl(style, svgUrl, item.color);
                return { id, dataUrl };
            })
        );
        const svgMap = new Map(processedSvgs.map(p => [p.id, p.dataUrl]));

        Object.entries(items as Record<string, any>).forEach(([id, item]) => {
            if (!item.x && !item.y) return;
            const w = item.properties?.width?.length ?? 500, d = item.properties?.depth?.length ?? 500, rot = (item.rotation ?? 0) * (180 / Math.PI);
            const dataUrl = svgMap.get(id);
            svg += `<g transform="rotate(${rot} ${item.x} ${item.y})">`;
            if (dataUrl) svg += `<image x="${item.x - w / 2}" y="${item.y - d / 2}" width="${w}" height="${d}" href="${dataUrl}" preserveAspectRatio="xMidYMid meet" opacity="${style.furnitureOpacity || 0.85}"/>`;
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
        const labelColor = '#FF510E';
        if (areaVal < 100000 && scaleFactor < 0.6) return;
        if (placedLabels.some(pl => pl.text === label && Math.hypot(pl.x - center.x, pl.y - center.y) < 800)) return;
        placedLabels.push({ x: center.x, y: center.y, text: label });

        svg += `<text x="${center.x}" y="${center.y - 50 * scaleFactor}" font-family='"Times New Roman", serif' font-size="${nameFontSize}" font-weight="800" fill="${labelColor}" text-anchor="middle" style="user-select: none;">${label}</text>`;
        svg += `<text x="${center.x}" y="${center.y + (nameFontSize / 1.5) + (120 * scaleFactor)}" font-family='"Times New Roman", serif' font-size="${areaFontSize}" font-weight="750" fill="${labelColor}" text-anchor="middle" style="user-select: none;">${subLabel}</text>`;
    });

    if (showDimensions) {
        Object.values(areas).forEach(area => { svg += renderAreaDimensions(area, vertices, lines, holes, style.dimColor, ls, dimFS, lengthUnit, joins); });
        svg += renderExteriorDimensions(vertices, lines, holes, areas, style.dimColor, ls, dimFS, lengthUnit, joins);
    }

    return svg + '</svg>';
}

export { STYLES, computeTotalArea } from './renderUtils';
export type { FloorplanStyle, LengthUnit, AreaUnitKey, StyleConfig } from './renderUtils';
