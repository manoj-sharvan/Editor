import type { PavingPattern } from '../models/Area';

export interface PavingBounds {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

export interface PavingLine {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

/**
 * A single tile/plank in a paving pattern. The polygon defines the tile
 * boundary in scene units; (cx, cy) is the tile center; `angle` (radians)
 * is the orientation the texture should be drawn at so the grain follows
 * the tile's long axis.
 */
export interface PavingTile {
    polygon: { x: number; y: number }[];
    cx: number;
    cy: number;
    angle: number;
}

export function getPavingTiles(
    pattern: PavingPattern,
    bounds: PavingBounds,
    tileW: number,
    tileH: number,
): PavingTile[] {
    if (pattern === 'none') return [];
    if (!Number.isFinite(tileW) || tileW <= 0) return [];
    if (!Number.isFinite(tileH) || tileH <= 0) return [];

    switch (pattern) {
        case 'grid':       return gridTiles(bounds, tileW, tileH);
        case 'brickwork':  return brickTiles(bounds, tileW, tileH, 0.5);
        case 'stagger':    return brickTiles(bounds, tileW, tileH, 1 / 3);
        case 'herringbone':return herringboneTiles(bounds, tileW, tileH);
        case 'chevron':    return chevronTiles(bounds, tileW, tileH);
        default: return [];
    }
}

function gridTiles(b: PavingBounds, tw: number, th: number): PavingTile[] {
    const tiles: PavingTile[] = [];
    for (let y = b.minY; y < b.maxY; y += th) {
        for (let x = b.minX; x < b.maxX; x += tw) {
            tiles.push({
                polygon: [
                    { x, y }, { x: x + tw, y },
                    { x: x + tw, y: y + th }, { x, y: y + th },
                ],
                cx: x + tw / 2, cy: y + th / 2, angle: 0,
            });
        }
    }
    return tiles;
}

function brickTiles(b: PavingBounds, tw: number, th: number, offsetFrac: number): PavingTile[] {
    const tiles: PavingTile[] = [];
    let row = 0;
    for (let y = b.minY; y < b.maxY; y += th) {
        const shift = ((row * offsetFrac) % 1) * tw;
        for (let x = b.minX - tw + shift; x < b.maxX; x += tw) {
            tiles.push({
                polygon: [
                    { x, y }, { x: x + tw, y },
                    { x: x + tw, y: y + th }, { x, y: y + th },
                ],
                cx: x + tw / 2, cy: y + th / 2, angle: 0,
            });
        }
        row++;
    }
    return tiles;
}

/**
 * Herringbone: pairs of perpendicular planks tile the plane in an L-shape.
 * The whole field is rotated 45° around the polygon center for the
 * classic herringbone look.
 */
function herringboneTiles(b: PavingBounds, tw: number, th: number): PavingTile[] {
    const tiles: PavingTile[] = [];
    const cx0 = (b.minX + b.maxX) / 2;
    const cy0 = (b.minY + b.maxY) / 2;
    const diag = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) + tw + th;

    const cosR = Math.SQRT1_2;
    const sinR = Math.SQRT1_2;

    let row = 0;
    for (let v = -diag; v < diag; v += th) {
        const rowShift = ((row % 2) === 0 ? 0 : (tw + th) / 2);
        for (let u = -diag + rowShift; u < diag; u += (tw + th)) {
            pushLocalRect(tiles, u, v, u + tw, v + th, 0,            cosR, sinR, cx0, cy0);
            pushLocalRect(tiles, u + tw, v - (tw - th), u + tw + th, v + th, Math.PI / 2, cosR, sinR, cx0, cy0);
        }
        row++;
    }
    return tiles;
}

function pushLocalRect(
    out: PavingTile[],
    u0: number, v0: number, u1: number, v1: number,
    localAngle: number,
    cosR: number, sinR: number,
    cx0: number, cy0: number,
): void {
    const ucx = (u0 + u1) / 2, vcy = (v0 + v1) / 2;
    const toWorld = (u: number, v: number) => ({
        x: cx0 + u * cosR - v * sinR,
        y: cy0 + u * sinR + v * cosR,
    });
    out.push({
        polygon: [toWorld(u0, v0), toWorld(u1, v0), toWorld(u1, v1), toWorld(u0, v1)],
        cx: cx0 + ucx * cosR - vcy * sinR,
        cy: cy0 + ucx * sinR + vcy * cosR,
        angle: localAngle + Math.PI / 4,
    });
}

/**
 * Chevron: parallelogram planks with horizontal top/bottom edges and
 * 45°-slanted side edges. Adjacent rows alternate slant direction so
 * planks meet at horizontal seams forming V shapes. Tiles the plane
 * gap-free. `angle` (radians) is the grain direction along the slanted
 * side; the renderer should rotate the texture by this angle so the
 * wood grain follows the plank.
 */
function chevronTiles(b: PavingBounds, tw: number, th: number): PavingTile[] {
    const tiles: PavingTile[] = [];
    const L = tw;
    const h = th;
    let row = 0;
    for (let y = b.minY - h; y < b.maxY + h; y += h) {
        const rightSlant = (row % 2 === 0);
        for (let x = b.minX - L * 2; x < b.maxX + L; x += L) {
            let polygon: { x: number; y: number }[];
            let angle: number;
            let cx: number;
            const cy = y + h / 2;
            if (rightSlant) {
                // Top edge (x..x+L, y); bottom shifted right by h
                polygon = [
                    { x, y },
                    { x: x + L, y },
                    { x: x + L + h, y: y + h },
                    { x: x + h, y: y + h },
                ];
                cx = x + L / 2 + h / 2;
                angle = Math.PI / 4; // grain at +45°
            } else {
                // Bottom shifted left
                polygon = [
                    { x: x + h, y },
                    { x: x + L + h, y },
                    { x: x + L, y: y + h },
                    { x, y: y + h },
                ];
                cx = x + L / 2 + h / 2;
                angle = -Math.PI / 4;
            }
            tiles.push({ polygon, cx, cy, angle });
        }
        row++;
    }
    return tiles;
}

/**
 * Generate line segments for a paving pattern within an axis-aligned bounding box.
 * Each pattern uses tileW (plank length) and tileH (plank width) in scene units (mm).
 *
 * The renderer is expected to clip these lines to the actual polygon via a mask.
 * Lines are emitted slightly beyond the AABB on diagonal patterns to ensure full
 * coverage after clipping.
 */
export function getPavingLines(
    pattern: PavingPattern,
    bounds: PavingBounds,
    tileW: number,
    tileH: number,
): PavingLine[] {
    if (pattern === 'none') return [];
    if (!Number.isFinite(tileW) || tileW <= 0) return [];
    if (!Number.isFinite(tileH) || tileH <= 0) return [];

    switch (pattern) {
        case 'grid':
            return gridLines(bounds, tileW, tileH);
        case 'brickwork':
            return brickLines(bounds, tileW, tileH, 0.5);
        case 'stagger':
            return brickLines(bounds, tileW, tileH, 1 / 3);
        case 'herringbone':
            return herringboneLines(bounds, tileW, tileH);
        case 'chevron':
            return chevronLines(bounds, tileW, tileH);
        default:
            return [];
    }
}

function gridLines(b: PavingBounds, tw: number, th: number): PavingLine[] {
    const lines: PavingLine[] = [];
    for (let x = b.minX; x <= b.maxX + 1e-6; x += tw) {
        lines.push({ x1: x, y1: b.minY, x2: x, y2: b.maxY });
    }
    for (let y = b.minY; y <= b.maxY + 1e-6; y += th) {
        lines.push({ x1: b.minX, y1: y, x2: b.maxX, y2: y });
    }
    return lines;
}

/** Horizontal courses with per-row offset (0.5 = brickwork, 1/3 = stagger). */
function brickLines(b: PavingBounds, tw: number, th: number, offsetFrac: number): PavingLine[] {
    const lines: PavingLine[] = [];
    // Horizontal mortar lines (every row)
    for (let y = b.minY; y <= b.maxY + 1e-6; y += th) {
        lines.push({ x1: b.minX, y1: y, x2: b.maxX, y2: y });
    }
    // Vertical end joints — staggered per row
    let row = 0;
    for (let y = b.minY; y < b.maxY; y += th) {
        const shift = ((row * offsetFrac) % 1) * tw;
        // Start one tile before minX so partial planks are drawn at the left edge too
        for (let x = b.minX - tw + shift; x <= b.maxX + 1e-6; x += tw) {
            if (x < b.minX - 1e-6) continue;
            lines.push({ x1: x, y1: y, x2: x, y2: Math.min(y + th, b.maxY) });
        }
        row++;
    }
    return lines;
}

/**
 * Herringbone: alternating planks at +45°/-45°. Each plank is tw long × th wide.
 * We tile the plane with the herringbone unit, then emit each plank outline as
 * 4 line segments. The renderer's polygon mask clips them to the area.
 */
function herringboneLines(b: PavingBounds, tw: number, th: number): PavingLine[] {
    const lines: PavingLine[] = [];
    // Use the diagonal extent so we generate enough planks to cover the AABB after rotation.
    const diag = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) + tw + th;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;

    // Work in a local frame rotated 45°, then unrotate when emitting.
    // In the local frame planks are axis-aligned, alternating direction per row.
    const cos = Math.SQRT1_2;  // cos(45°)
    const sin = Math.SQRT1_2;  // sin(45°)

    // The herringbone "step" forms an L-shape: each unit advances tw+th along one axis
    // and th along the other. We sweep a region [-diag, +diag] in both local axes.
    const minU = -diag;
    const maxU = diag;
    const minV = -diag;
    const maxV = diag;

    // Each row in the local V direction has height th (perpendicular dimension)
    let row = 0;
    for (let v = minV; v < maxV; v += th) {
        // Each row alternates: horizontal plank (length tw) then vertical plank (length tw).
        // The offset along U shifts by (tw+th)/2 per row to interlock.
        const rowShift = ((row % 2) === 0 ? 0 : (tw + th) / 2);
        for (let u = minU + rowShift; u < maxU; u += (tw + th)) {
            // Horizontal plank at (u .. u+tw, v .. v+th)
            emitRectLocal(lines, u, v, u + tw, v + th, cos, sin, cx, cy);
            // Vertical plank at (u+tw .. u+tw+th, v-(tw-th) .. v+th)
            // i.e. its long side is along V
            emitRectLocal(lines, u + tw, v - (tw - th), u + tw + th, v + th, cos, sin, cx, cy);
        }
        row++;
    }
    return lines;
}

/**
 * Chevron: planks angle-cut at ±45° forming continuous V shapes.
 * Rows alternate +45°/-45°. Each row's planks meet edge-to-edge along vertical seams.
 */
function chevronLines(b: PavingBounds, tw: number, th: number): PavingLine[] {
    const lines: PavingLine[] = [];
    const cos = Math.SQRT1_2;
    const sin = Math.SQRT1_2;

    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const diag = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) + tw + th;

    // Chevron rows run horizontally in world space; each row is tw*sin45 tall.
    const rowH = tw * sin; // vertical thickness of one chevron row in world space
    const half = tw * cos; // horizontal half-span of one plank

    let row = 0;
    for (let y = b.minY - diag; y < b.maxY + diag; y += rowH) {
        const dir = (row % 2 === 0) ? 1 : -1;
        // Slope of plank centerline: y = y0 + dir * (x - x0)
        // Each plank spans horizontal width = 2*half centered on grid points
        for (let x = b.minX - diag; x < b.maxX + diag; x += 2 * half) {
            // Plank goes from (x, y) to (x + 2*half, y + dir * 2*half * sin/cos) ... actually
            // for a 45° plank with length tw, horizontal extent = tw*cos, vertical = tw*sin.
            const x0 = x;
            const y0 = y + (dir > 0 ? 0 : rowH);
            const x1 = x + 2 * half;
            const y1 = y + (dir > 0 ? rowH : 0);
            // Draw the centerline as a single line segment (chevron's signature V outline)
            // To draw plank boundaries, we emit two parallel lines offset by ±th/2 perpendicular.
            const dxN = -dir * sin; // perpendicular unit vector
            const dyN = cos;
            const ox = (th / 2) * dxN;
            const oy = (th / 2) * dyN;
            lines.push({ x1: x0 + ox, y1: y0 + oy, x2: x1 + ox, y2: y1 + oy });
            lines.push({ x1: x0 - ox, y1: y0 - oy, x2: x1 - ox, y2: y1 - oy });
            // End-cap line at the start
            lines.push({ x1: x0 + ox, y1: y0 + oy, x2: x0 - ox, y2: y0 - oy });
        }
        // Use cx/cy in a no-op to keep symmetry calculations explicit
        void cx; void cy;
        row++;
    }
    return lines;
}

/** Emit the 4 edges of an axis-aligned rectangle defined in (u,v) local frame,
 *  rotated back to world space via (cos,sin) around (cx,cy). */
function emitRectLocal(
    out: PavingLine[],
    u0: number, v0: number, u1: number, v1: number,
    cos: number, sin: number,
    cx: number, cy: number,
): void {
    const p = (u: number, v: number) => ({
        x: cx + u * cos - v * sin,
        y: cy + u * sin + v * cos,
    });
    const a = p(u0, v0);
    const b = p(u1, v0);
    const c = p(u1, v1);
    const d = p(u0, v1);
    out.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    out.push({ x1: b.x, y1: b.y, x2: c.x, y2: c.y });
    out.push({ x1: c.x, y1: c.y, x2: d.x, y2: d.y });
    out.push({ x1: d.x, y1: d.y, x2: a.x, y2: a.y });
}
