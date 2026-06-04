import { Graphics, Text, TextStyle, Container } from 'pixi.js';
import type { Line, Vertex, Area } from '../../../core/models/Scene';
import { getHatchTexture, getHatchMatrix } from './HatchPatterns';
import { computeWallRender, lOff, rOff } from '../../../core/geometry/wallGeometry';
import type { HoleRender } from '../../../core/geometry/wallGeometry';
import { drawHole2D } from './Hole2D';
import { formatDimension, type Unit } from '../../../core/utils/units';

interface Wall2DParams {
    wall: Line;
    vertices: Record<string, Vertex>;
    allWalls: Record<string, Line>;
    joins: Map<string, any>;
    allHoles: Record<string, any>;
    isSelected: boolean;
    isInSelectedArea?: boolean;
    showDimensions: boolean;
    zoom: number;
    unit: Unit;
    vertexWallCount: Map<string, number>;
}

/**
 * Draws a wall (with holes) onto a PixiJS Graphics object.
 * Uses separate fill + edge lines approach (mirroring ZRealty3DEditor),
 * so miter corners at junctions are clean and selection is clearly visible.
 */
export function drawWall2D(gfx: Graphics, params: Wall2DParams): void {
    const { wall, vertices, allWalls, joins, allHoles, isSelected, isInSelectedArea, zoom, vertexWallCount } = params;

    const rd = computeWallRender(wall, vertices, allWalls, joins, allHoles);

    // Combined: wall is highlighted if directly selected OR part of selected area
    const shouldHighlight = isSelected || isInSelectedArea;

    // ── Color scheme (same palette as ZRealty3DEditor reference) ──────────
    // Selected  → green fill + dark green edges
    // Visible   → material color fill + grey edges
    // Hidden    → near-transparent fill + very dim edges
    let fillColor: string;
    let edgeColor: string;
    if (wall.visible === false) {
        fillColor = '#b0bec5';
        edgeColor = shouldHighlight ? '#00805040' : '#f8f5f505';
    } else if (shouldHighlight) {
        fillColor = '#00B368';
        edgeColor = '#014b30';
    } else {
        //fillColor = wall.outer_properties?.material?.color || '#1e2a38';
        fillColor = '#b0bec5';
        edgeColor = '#546e7a';
    }

    const edgeSW = Math.min(20, (shouldHighlight ? 1.5 : 0.8) / zoom);

    gfx.clear();
    gfx.alpha = wall.visible === false ? 0.25 : 1;

    // ── Determine when to draw cap lines ─────────────────────────────────────
    // Free end (vertexWallCount=1): always draw cap.
    // T-junction end (this wall terminates into a through-wall): also draw cap.
    // L-corner / 4-way: square cuts leave a small gap — covered by junction fill below.

    const startFree = (vertexWallCount.get(wall.vertices[0]) ?? 0) <= 1;
    const endFree = (vertexWallCount.get(wall.vertices[1]) ?? 0) <= 1;

    const materialType = wall.properties?.materialType || 'brickwork';
    const hatchTex = getHatchTexture(materialType, 'section');
    const hatchMatrix = hatchTex ? getHatchMatrix(materialType, 'section') : null;
    const hatchAlpha = shouldHighlight ? 0.35 : 1.0;


    for (let ci = 0; ci < rd.chunks.length; ci++) {
        const p = rd.chunks[ci].pts;
        // pts layout (from computeWallRender):
        //   [0,1] = startLeft   [2,3] = endLeft
        //   [4,5] = endRight    [6,7] = startRight

        // Actual topology vertex centers — needed to close junction gaps.
        const v0 = vertices[wall.vertices[0]];
        const v1 = vertices[wall.vertices[1]];

        // ── 1. Fill polygon ───────────────────────────────────────────────
        // Draw the wall body as a clean quadrilateral (mitered corners).
        const startWallCount = vertexWallCount.get(wall.vertices[0]) ?? 0;
        const endWallCount = vertexWallCount.get(wall.vertices[1]) ?? 0;

        gfx.moveTo(p[0], p[1]);   // startLeft
        gfx.lineTo(p[6], p[7]);   // startRight
        gfx.lineTo(p[4], p[5]);   // endRight
        gfx.lineTo(p[2], p[3]);   // endLeft
        gfx.closePath().fill({ color: fillColor });

        if (wall.visible !== false && hatchTex && hatchMatrix) {
            gfx.moveTo(p[0], p[1]);
            gfx.lineTo(p[6], p[7]);
            gfx.lineTo(p[4], p[5]);
            gfx.lineTo(p[2], p[3]);
            gfx.closePath().fill({ texture: hatchTex, matrix: hatchMatrix, alpha: hatchAlpha });
        }

        // ── 1b. Junction fill triangles ──────────────────────────────────
        // At junction vertices (2+ walls), draw a triangle from the wall's
        // mitered edge through the vertex center.  This covers the geometric
        // gap between adjacent wall fills.
        if (ci === 0 && startWallCount >= 2 && v0) {
            gfx.moveTo(p[0], p[1]);    // startLeft
            gfx.lineTo(v0.x, v0.y);    // vertex center
            gfx.lineTo(p[6], p[7]);    // startRight
            gfx.closePath().fill({ color: fillColor });

            if (wall.visible !== false && hatchTex && hatchMatrix) {
                gfx.moveTo(p[0], p[1]);
                gfx.lineTo(v0.x, v0.y);
                gfx.lineTo(p[6], p[7]);
                gfx.closePath().fill({ texture: hatchTex, matrix: hatchMatrix, alpha: hatchAlpha });
            }
        }
        if (ci === rd.chunks.length - 1 && endWallCount >= 2 && v1) {
            gfx.moveTo(p[2], p[3]);    // endLeft
            gfx.lineTo(v1.x, v1.y);    // vertex center
            gfx.lineTo(p[4], p[5]);    // endRight
            gfx.closePath().fill({ color: fillColor });

            if (wall.visible !== false && hatchTex && hatchMatrix) {
                gfx.moveTo(p[2], p[3]);
                gfx.lineTo(v1.x, v1.y);
                gfx.lineTo(p[4], p[5]);
                gfx.closePath().fill({ texture: hatchTex, matrix: hatchMatrix, alpha: hatchAlpha });
            }
        }

        // ── 2. Left edge line  startLeft → endLeft ───────────────────────
        gfx
            .moveTo(p[0], p[1])
            .lineTo(p[2], p[3])
            .stroke({ color: edgeColor, width: edgeSW });

        // ── 3. Right edge line startRight → endRight ─────────────────────
        gfx
            .moveTo(p[6], p[7])
            .lineTo(p[4], p[5])
            .stroke({ color: edgeColor, width: edgeSW });

        // ── 4. Start cap — ONLY at free ends (dead ends) ──────────────────
        // At junctions the center-vertex fill polygon already closes the gap.
        // Drawing a cap stroke there creates a visible "cut" line.
        if (ci === 0 && startFree) {
            gfx
                .moveTo(p[0], p[1])
                .lineTo(p[6], p[7])
                .stroke({ color: edgeColor, width: edgeSW });
        }

        // ── 5. End cap — ONLY at free ends ────────────────────────────────
        if (ci === rd.chunks.length - 1 && endFree) {
            gfx
                .moveTo(p[2], p[3])
                .lineTo(p[4], p[5])
                .stroke({ color: edgeColor, width: edgeSW });
        }
    }

    // Draw holes
    for (const h of rd.holes as HoleRender[]) {
        drawHole2D(gfx, { ...h, zoom });
    }
}


function getMeasurementSide(
    wall: Line,
    areas?: Record<string, Area>
): null | 'inner' | 'outer' | 'shared' {
    if (!areas) return null;
    const sharingAreas = Object.values(areas).filter((a) =>
        a.vertices.includes(wall.vertices[0]) && a.vertices.includes(wall.vertices[1])
    );

    if (sharingAreas.length === 0) return null;
    if (sharingAreas.length > 1) return 'shared';
    return 'outer';
}

function createDimSet(container: Container) {
    const lines = new Graphics();
    const bg = new Graphics();
    container.addChild(lines, bg);
    return { lines, bg, label: null };
}

export function makeDimensionLabel(): Container {
    const container = new Container();
    (container as any).set1 = createDimSet(container);
    (container as any).set2 = createDimSet(container);
    return container;
}

export function updateDimensionLabel(
    container: Container,
    wall: Line,
    vertices: Record<string, Vertex>,
    allWalls: Record<string, Line>,
    areas: Record<string, Area>,
    joins: Map<string, any>,
    zoom: number,
    unit: Unit,
    lineVis: 'inline-only' | 'outline-only' | 'mid' | 'both' | 'none',
    compCenter?: { cx: number, cy: number }
): void {
    const dimensionLineColor = 0x999999
    const dimensionLabelColor = 0x999999
    const v0 = vertices[wall.vertices[0]];
    const v1 = vertices[wall.vertices[1]];
    if (!v0 || !v1 || zoom < 0.05) { container.visible = false; return; }

    const set1 = (container as any).set1;
    const set2 = (container as any).set2;
    if (set1.label) set1.label.visible = false;
    set1.lines.clear(); set1.bg.clear();

    if (set2.label) set2.label.visible = false;
    set2.lines.clear(); set2.bg.clear();

    const dx = v1.x - v0.x;
    const dy = v1.y - v0.y;
    const len = Math.hypot(dx, dy);
    if (len < 5) return;

    let ddx = -dy / len;
    let ddy = dx / len;

    const measurementSide = getMeasurementSide(wall, areas);

    let innerSign = 1;
    if (measurementSide) {
        const wallAreas = Object.values(areas).filter(a =>
            a.vertices.includes(wall.vertices[0]) && a.vertices.includes(wall.vertices[1])
        );
        if (wallAreas.length > 0) {
            let cx = 0, cy = 0;
            const areaVerts = wallAreas[0].vertices.map(vid => vertices[vid]);
            areaVerts.forEach(v => { cx += v.x; cy += v.y; });
            cx /= areaVerts.length; cy /= areaVerts.length;
            const mx = (v0.x + v1.x) / 2;
            const my = (v0.y + v1.y) / 2;
            const vcx = cx - mx;
            const vcy = cy - my;
            const dot = vcx * ddx + vcy * ddy;
            innerSign = dot > 0 ? 1 : -1;
        }
    } else {
        if (ddy < -0.01 || (Math.abs(ddy) <= 0.01 && ddx < 0)) {
            ddx = -ddx;
            ddy = -ddy;
        }
    }
    // Use mitered join corners to calculate true inner/outer lengths
    const jd = joins.get(wall.id);
    let innerStart: { x: number, y: number } = v0;
    let innerEnd: { x: number, y: number } = v1;
    let outerStart: { x: number, y: number } = v0;
    let outerEnd: { x: number, y: number } = v1;

    let innerDist = len;
    let outerDist = len;

    if (jd && measurementSide) {
        // innerSign positive means inner face is on the RIGHT side of the wallDir vector (v0->v1).
        // innerSign negative means inner face is on the LEFT side.
        const leftP0 = jd.start.left;
        const leftP1 = jd.end.left;
        const rightP0 = jd.start.right;
        const rightP1 = jd.end.right;

        const leftLen = Math.hypot(leftP1.x - leftP0.x, leftP1.y - leftP0.y);
        const rightLen = Math.hypot(rightP1.x - rightP0.x, rightP1.y - rightP0.y);

        if (innerSign > 0) {
            innerStart = leftP0;
            innerEnd = leftP1;
            innerDist = leftLen;
            outerStart = rightP0;
            outerEnd = rightP1;
            outerDist = rightLen;
        } else {
            innerStart = rightP0;
            innerEnd = rightP1;
            innerDist = rightLen;
            outerStart = leftP0;
            outerEnd = leftP1;
            outerDist = leftLen;
        }
    }

    if (lineVis === 'none') {
        container.visible = false;
        return;
    }

    if (measurementSide) {
        // set1 = OUTER label (outside the area), set2 = INNER label (inside the area).
        // Using consistent sets ensures 'both' shows two distinct labels on opposite sides
        // of the wall — not duplicates stacked on the same side.
        if (lineVis === 'both' || lineVis === 'outline-only') {
            drawDimensionLayer(set1, outerStart, outerEnd, outerDist, ddx, ddy, zoom, unit, 300 * -innerSign, dimensionLineColor, dimensionLabelColor, false);
        }
        if (lineVis === 'both' || lineVis === 'inline-only') {
            drawDimensionLayer(set2, innerStart, innerEnd, innerDist, ddx, ddy, zoom, unit, 300 * innerSign, dimensionLineColor, dimensionLabelColor, false);
        }
    }

    if (lineVis === 'mid') {
        // Draw standard centerline label directly on top of wall (equivalent to legacy 'mid' setting)
        drawDimensionLayer(set1, v0, v1, len, ddx, ddy, zoom, unit, 0, dimensionLineColor, dimensionLabelColor, false);
    } else if (!measurementSide && (lineVis === 'both' || lineVis === 'outline-only')) {
        let localCx = 0, localCy = 0;

        if (compCenter) {
            localCx = compCenter.cx;
            localCy = compCenter.cy;
        } else {
            const visitedWalls = new Set<string>();
            const visitedVerts = new Set<string>();
            const queue: string[] = [wall.id];

            // Build vertex-to-walls map for fast traversal
            const vMap = new Map<string, string[]>();
            for (const w of Object.values(allWalls)) {
                for (const vid of w.vertices) {
                    if (!vMap.has(vid)) vMap.set(vid, []);
                    vMap.get(vid)!.push(w.id);
                }
            }

            while (queue.length > 0) {
                const currId = queue.shift()!;
                if (visitedWalls.has(currId)) continue;
                visitedWalls.add(currId);

                const w = allWalls[currId];
                if (!w) continue;

                for (const vid of w.vertices) {
                    visitedVerts.add(vid);
                    const neighbors = vMap.get(vid) || [];
                    for (const nWid of neighbors) {
                        if (!visitedWalls.has(nWid)) queue.push(nWid);
                    }
                }
            }

            visitedVerts.forEach(vid => {
                const v = vertices[vid];
                if (v) { localCx += v.x; localCy += v.y; }
            });

            if (visitedVerts.size > 0) {
                localCx /= visitedVerts.size;
                localCy /= visitedVerts.size;
            }
        }

        const mx = (v0.x + v1.x) / 2;
        const my = (v0.y + v1.y) / 2;
        const vcx = localCx - mx;
        const vcy = localCy - my;
        // The normal vector (ddx, ddy) points left of the line's travel direction.
        // If it points toward the scene's center of mass, the 'outside' of the structure is on the right.
        const dot = vcx * ddx + vcy * ddy;
        const offsetDist = dot > 0 ? -(rOff(wall) + 300) : (lOff(wall) + 300);

        // Fallback for lines without valid areas (no inner/outer logic), draw single outer label
        // drawDimensionLayer(set1, v0, v1, len, ddx, ddy, zoom, unit, halfThick + 200, dimensionLineColor, dimensionLabelColor, false);
        drawDimensionLayer(set1, v0, v1, len, ddx, ddy, zoom, unit, offsetDist, dimensionLineColor, dimensionLabelColor, true);
    }

    (container as any).wallLength = len;
    const MIN_THRESHOLD_AT_LOW_ZOOM = 550;

    // BASE_ZOOM = 0.05 (= 100% UI zoom). Hide only when truly zoomed way out.
    const isZoomTooSmall = zoom < 0.02;
    container.visible = !isZoomTooSmall && len >= Math.max(0, MIN_THRESHOLD_AT_LOW_ZOOM * (1 - zoom));
}

function drawDimensionLayer(
    drawSet: any,
    v0: { x: number, y: number }, v1: { x: number, y: number },
    distance: number,
    ddx: number, ddy: number,
    zoom: number, unit: Unit,
    offsetDist: number,
    lineColor: number, textColor: number, background: boolean
) {
    const { lines, bg } = drawSet;
    const distanceStr = formatDimension(distance, unit);

    // Angle along the WALL (parallel to the dimension line), not the perpendicular.
    // This ensures labels on horizontal lines stay horizontal,
    // and labels on vertical lines rotate 90° (readable from the right).
    const wallDx = v1.x - v0.x;
    const wallDy = v1.y - v0.y;
    const centerDist = Math.hypot(wallDx, wallDy);
    let angle = Math.atan2(wallDy, wallDx);
    // Keep text right-side up (flip if label would be upside-down)
    if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI;

    // Perpendicular offset applied to both endpoints
    const ox = ddx * offsetDist;
    const oy = ddy * offsetDist;

    // Dimension line endpoints (offset from wall vertices)
    const p1x = v0.x + ox; const p1y = v0.y + oy;
    const p2x = v1.x + ox; const p2y = v1.y + oy;

    // Midpoint of the dimension line
    const midX = (p1x + p2x) / 2;
    const midY = (p1y + p2y) / 2;

    // Unit vector along the wall  
    const lnx = wallDx / centerDist;
    const lny = wallDy / centerDist;

    // Use ZRealty3DEditor scalable threshold to hide small measurements when zoomed out
    const MIN_THRESHOLD_AT_LOW_ZOOM = 550; // pixels
    const hideLabel = zoom < 0.02 || distance < Math.max(0, MIN_THRESHOLD_AT_LOW_ZOOM * (1 - zoom));

    // Lazy instantiate Text to save VRAM and load time
    if (!hideLabel && !drawSet.label) {
        drawSet.label = new Text({
            text: '',
            style: new TextStyle({ fontSize: 64, fill: 0x333333, fontFamily: 'Nunito, sans-serif', fontWeight: '600' }),
        });
        drawSet.label.anchor.set(0.5);
        drawSet.lines.parent.addChild(drawSet.label);
    }

    if (drawSet.label) {
        drawSet.label.text = distanceStr;
        drawSet.label.style.fill = textColor;
        // Transform the 64px font rather than reallocating textures every zoom tick
        const targetSize = Math.min(500, 13 / zoom);
        drawSet.label.scale.set(targetSize / 64);
        drawSet.label.position.set(midX, midY);
        drawSet.label.rotation = angle;
        drawSet.label.visible = !hideLabel;
    }

    // Use the label's actual width to compute gap so it's truly centered
    // label.width is already in scene-space (fontSize is set in scene units)
    let halfGap = 0;
    if (!hideLabel && drawSet.label) {
        halfGap = ((drawSet.label.width || (distanceStr.length * 5 / zoom)) + 6 / zoom) / 2;
    }
    const gapX = lnx * halfGap;
    const gapY = lny * halfGap;


    // Draw dimension line (with gap for label) — clean open ends, no end ticks
    lines.beginPath();
    lines.moveTo(p1x, p1y);
    if (!hideLabel) {
        lines.lineTo(midX - gapX, midY - gapY);
        lines.moveTo(midX + gapX, midY + gapY);
    }
    lines.lineTo(p2x, p2y);
    lines.stroke({ color: lineColor, width: 1.2 / zoom, alpha: 0.95 });

    // Witness (extension) lines: DASHED from wall vertex corner to the dimension line
    const extGap = 8 / zoom;   // small gap before the witness line starts
    const extLen = Math.abs(offsetDist) - extGap;
    if (extLen > 0) {
        const dashLen = 4 / zoom;
        const gapLen = 3 / zoom;

        const drawDashedLine = (sx: number, sy: number, ex: number, ey: number) => {
            const segDist = Math.hypot(ex - sx, ey - sy);
            if (segDist < 0.001) return;
            const nx = (ex - sx) / segDist;
            const ny = (ey - sy) / segDist;
            let p = 0;
            let drawing = true;
            lines.moveTo(sx, sy);
            while (p < segDist) {
                p += drawing ? dashLen : gapLen;
                if (p > segDist) p = segDist;
                const px = sx + nx * p;
                const py = sy + ny * p;
                if (drawing) lines.lineTo(px, py); else lines.moveTo(px, py);
                drawing = !drawing;
            }
        };

        lines.beginPath();
        drawDashedLine(v0.x + ddx * extGap, v0.y + ddy * extGap, p1x, p1y);
        drawDashedLine(v1.x + ddx * extGap, v1.y + ddy * extGap, p2x, p2y);
        lines.stroke({ color: lineColor, width: 0.7 / zoom, alpha: 0.6 });
    }

    // Background pill behind the label
    if (background && !hideLabel && drawSet.label) {
        // label.width is in scene-space (fontSize is already scene-scaled)
        // Add padding in scene-space units (8/zoom)
        const tw = (drawSet.label.width || (distanceStr.length * 7 / zoom)) + 8 / zoom;
        const th = 16 / zoom;
        bg.position.set(midX, midY);
        bg.rotation = angle;
        bg.roundRect(-tw / 2, -th / 2, tw, th, 3 / zoom)
            .fill({ color: 0xFFFFFF, alpha: 0.95 })
            .stroke({ color: lineColor, width: 0.5 / zoom });
    }
}

