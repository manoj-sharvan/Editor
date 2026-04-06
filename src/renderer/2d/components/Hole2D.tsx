import { Graphics } from 'pixi.js';
import type { Pt } from '../../../core/geometry/wallGeometry';

interface Hole2DParams {
    type: 'door' | 'window' | 'sliding' | 'opening';
    name?: string;
    angle: number;
    width: number;
    hinge: Pt;
    topL: Pt;
    topR: Pt;
    botL: Pt;
    botR: Pt;
    zoom: number;
    flipX?: boolean;
    flipZ?: boolean;
}

/**
 * Draws a door, window, sliding door, or opening hole onto a PixiJS Graphics object.
 */
export function drawHole2D(gfx: Graphics, params: Hole2DParams): void {
    const { type, name, angle, width, topL, topR, botL, botR, zoom, flipX = false, flipZ = false } = params;

    // Resolve effective type: check name for subtypes (matching existing project logic)
    const label = `${type || ''} ${name || ''}`.toLowerCase();
    let effectiveType = type;
    if (label.includes('opening')) effectiveType = 'opening';
    else if (label.includes('sliding')) effectiveType = 'sliding';
    else if (label.includes('window')) effectiveType = 'window';
    else if (label.includes('door')) effectiveType = 'door';

    // The perpendicular vector (normal) crossing the wall width
    const thickDx = botL.x - topL.x;
    const thickDy = botL.y - topL.y;

    // 1. Base opening (White "punch out")
    gfx.beginPath();
    gfx.moveTo(topL.x, topL.y);
    gfx.lineTo(topR.x, topR.y);
    gfx.lineTo(botR.x, botR.y);
    gfx.lineTo(botL.x, botL.y);
    gfx.closePath();
    gfx.fill({ color: 0xFFFFFF });
    gfx.stroke({ color: 0x000000, width: 0.5 / zoom });

    if (effectiveType === 'sliding') {
        // Sliding door: two overlapping rectangular panels + arrow indicator
        const strokeWidth = 0.8 / zoom;
        const thickness = Math.sqrt(thickDx * thickDx + thickDy * thickDy);
        const leafThickness = thickness / 3.5;
        const overlap = width * 0.1; // 10% overlap

        // Wall direction unit vector
        const wallDx = topR.x - topL.x;
        const wallDy = topR.y - topL.y;
        const wallLen = Math.sqrt(wallDx * wallDx + wallDy * wallDy);
        const wux = wallLen > 0 ? wallDx / wallLen : 1;
        const wuy = wallLen > 0 ? wallDy / wallLen : 0;

        // Normal direction unit vector (perpendicular into wall thickness)
        const thickLen = thickness;
        const nux = thickLen > 0 ? thickDx / thickLen : 0;
        const nuy = thickLen > 0 ? thickDy / thickLen : 0;

        // Panel 1: left half, near top edge
        const p1Start = { x: topL.x, y: topL.y };
        const p1Width = width / 2 + overlap;
        const p1x1 = p1Start.x + nux * strokeWidth;
        const p1y1 = p1Start.y + nuy * strokeWidth;
        const p1x2 = p1x1 + wux * p1Width;
        const p1y2 = p1y1 + wuy * p1Width;
        const p1x3 = p1x2 + nux * leafThickness;
        const p1y3 = p1y2 + nuy * leafThickness;
        const p1x4 = p1x1 + nux * leafThickness;
        const p1y4 = p1y1 + nuy * leafThickness;

        gfx.beginPath();
        gfx.moveTo(p1x1, p1y1);
        gfx.lineTo(p1x2, p1y2);
        gfx.lineTo(p1x3, p1y3);
        gfx.lineTo(p1x4, p1y4);
        gfx.closePath();
        gfx.fill({ color: 0xFFFFFF });
        gfx.stroke({ color: 0x000000, width: strokeWidth });

        // Panel 2: right half, near bottom edge
        const midX = (topL.x + topR.x) / 2;
        const midY = (topL.y + topR.y) / 2;
        const p2StartX = midX - wux * overlap;
        const p2StartY = midY - wuy * overlap;
        const p2x1 = p2StartX + nux * (thickness - leafThickness - strokeWidth);
        const p2y1 = p2StartY + nuy * (thickness - leafThickness - strokeWidth);
        const p2x2 = p2x1 + wux * p1Width;
        const p2y2 = p2y1 + wuy * p1Width;
        const p2x3 = p2x2 + nux * leafThickness;
        const p2y3 = p2y2 + nuy * leafThickness;
        const p2x4 = p2x1 + nux * leafThickness;
        const p2y4 = p2y1 + nuy * leafThickness;

        gfx.beginPath();
        gfx.moveTo(p2x1, p2y1);
        gfx.lineTo(p2x2, p2y2);
        gfx.lineTo(p2x3, p2y3);
        gfx.lineTo(p2x4, p2y4);
        gfx.closePath();
        gfx.fill({ color: 0xFFFFFF });
        gfx.stroke({ color: 0x000000, width: strokeWidth });

        // Arrow indicator (sliding direction)
        const arrowCx = (topL.x + topR.x + botL.x + botR.x) / 4;
        const arrowCy = (topL.y + topR.y + botL.y + botR.y) / 4;
        const arrowLen = width * 0.25;
        const arrowHeadSize = 4 / zoom;
        const arrowStartX = arrowCx;
        const arrowStartY = arrowCy;
        const arrowEndX = arrowCx + wux * arrowLen;
        const arrowEndY = arrowCy + wuy * arrowLen;

        // Arrow shaft
        gfx.moveTo(arrowStartX, arrowStartY)
            .lineTo(arrowEndX, arrowEndY)
            .stroke({ color: 0x000000, width: 1 / zoom });

        // Arrow head
        const headAngle1 = angle + Math.PI + Math.PI / 6;
        const headAngle2 = angle + Math.PI - Math.PI / 6;
        gfx.beginPath();
        gfx.moveTo(arrowEndX, arrowEndY);
        gfx.lineTo(arrowEndX + Math.cos(headAngle1) * arrowHeadSize, arrowEndY + Math.sin(headAngle1) * arrowHeadSize);
        gfx.moveTo(arrowEndX, arrowEndY);
        gfx.lineTo(arrowEndX + Math.cos(headAngle2) * arrowHeadSize, arrowEndY + Math.sin(headAngle2) * arrowHeadSize);
        gfx.stroke({ color: 0x000000, width: 1 / zoom });

    } else if (effectiveType === 'door') {
        const leafThickness = 4 / zoom;
        const arcFillColor = 0xf5faf9;
        const arcStrokeColor = 0xD0D0D0;

        const isDouble = label.includes('double');

        if (isDouble) {
            // Double door: two swing arcs from each side
            const halfWidth = width / 2;

            const hingeLeft = flipZ ? botL : topL;
            const hingeRight = flipZ ? botR : topR;

            // Left door swing
            const leftStartAngle = flipZ ? angle - Math.PI / 2 : angle;
            const leftEndAngle = flipZ ? angle : angle + Math.PI / 2;

            gfx.beginPath();
            gfx.moveTo(hingeLeft.x, hingeLeft.y);
            const steps = 16;
            for (let i = 0; i <= steps; i++) {
                const a = leftStartAngle + (leftEndAngle - leftStartAngle) * (i / steps);
                gfx.lineTo(hingeLeft.x + Math.cos(a) * halfWidth, hingeLeft.y + Math.sin(a) * halfWidth);
            }
            gfx.lineTo(hingeLeft.x, hingeLeft.y);
            gfx.closePath();
            gfx.fill({ color: arcFillColor, alpha: 0.5 });
            gfx.stroke({ color: arcStrokeColor, width: 0.8 / zoom });

            // Right door swing
            const rightStartAngle = flipZ ? angle + Math.PI : angle + Math.PI / 2;
            const rightEndAngle = flipZ ? angle + 3 * Math.PI / 2 : angle + Math.PI;

            gfx.beginPath();
            gfx.moveTo(hingeRight.x, hingeRight.y);
            for (let i = 0; i <= steps; i++) {
                const a = rightStartAngle + (rightEndAngle - rightStartAngle) * (i / steps);
                gfx.lineTo(hingeRight.x + Math.cos(a) * halfWidth, hingeRight.y + Math.sin(a) * halfWidth);
            }
            gfx.lineTo(hingeRight.x, hingeRight.y);
            gfx.closePath();
            gfx.fill({ color: arcFillColor, alpha: 0.5 });
            gfx.stroke({ color: arcStrokeColor, width: 0.8 / zoom });
        } else {
            // Single door
            // Determine hinge position based on flipX
            let actualHinge = flipX ? topR : topL;

            // If flipZ is true, hinge is on the "bottom" side of the wall
            if (flipZ) {
                actualHinge = flipX ? botR : botL;
            }

            // Determine swing direction relative to the wall angle
            let swingStartAngle = angle;
            let swingEndAngle = angle;

            if (!flipX) {
                if (!flipZ) {
                    swingStartAngle = angle;
                    swingEndAngle = angle + Math.PI / 2;
                } else {
                    swingStartAngle = angle - Math.PI / 2;
                    swingEndAngle = angle;
                }
            } else {
                if (!flipZ) {
                    swingStartAngle = angle + Math.PI / 2;
                    swingEndAngle = angle + Math.PI;
                } else {
                    swingStartAngle = angle + Math.PI;
                    swingEndAngle = angle + 3 * Math.PI / 2;
                }
            }

            // Draw Arc
            gfx.beginPath();
            gfx.moveTo(actualHinge.x, actualHinge.y);

            const steps = 16;
            for (let i = 0; i <= steps; i++) {
                const a = swingStartAngle + (swingEndAngle - swingStartAngle) * (i / steps);
                gfx.lineTo(
                    actualHinge.x + Math.cos(a) * width,
                    actualHinge.y + Math.sin(a) * width
                );
            }
            gfx.lineTo(actualHinge.x, actualHinge.y);
            gfx.closePath();
            gfx.fill({ color: arcFillColor, alpha: 0.5 });
            gfx.stroke({ color: arcStrokeColor, width: 0.8 / zoom });

            // Draw Door Leaf (Rectangle)
            let doorAngle = flipZ ? angle - Math.PI / 2 : angle + Math.PI / 2;

            const doorNx = Math.cos(doorAngle);
            const doorNy = Math.sin(doorAngle);
            const leafPx = -doorNy;
            const leafPy = doorNx;

            const leafHalf = leafThickness / 2;
            const tSign = (!flipX && !flipZ) || (flipX && flipZ) ? 1 : -1;

            const leafP1 = {
                x: actualHinge.x - leafPx * leafHalf * tSign,
                y: actualHinge.y - leafPy * leafHalf * tSign
            };
            const leafP2 = {
                x: actualHinge.x + leafPx * leafHalf * tSign,
                y: actualHinge.y + leafPy * leafHalf * tSign
            };

            const extSign = flipX ? -1 : 1;
            const leafP3 = { x: leafP2.x + doorNx * width * extSign, y: leafP2.y + doorNy * width * extSign };
            const leafP4 = { x: leafP1.x + doorNx * width * extSign, y: leafP1.y + doorNy * width * extSign };

            gfx.beginPath();
            gfx.moveTo(leafP1.x, leafP1.y);
            gfx.lineTo(leafP2.x, leafP2.y);
            gfx.lineTo(leafP3.x, leafP3.y);
            gfx.lineTo(leafP4.x, leafP4.y);
            gfx.closePath();
            gfx.fill({ color: 0xFFFFFF });
            gfx.stroke({ color: 0x000000, width: 0.8 / zoom });
        }

    } else if (effectiveType === 'window') {
        const themeColor = 0x000000;
        const strokeWidth = 0.8 / zoom;

        // Two parallel lines for window frame (at 1/3 and 2/3 of thickness)
        const t1 = 0.33;
        const t2 = 0.66;

        const line1StartX = topL.x + thickDx * t1;
        const line1StartY = topL.y + thickDy * t1;
        const line1EndX = topR.x + thickDx * t1;
        const line1EndY = topR.y + thickDy * t1;

        const line2StartX = topL.x + thickDx * t2;
        const line2StartY = topL.y + thickDy * t2;
        const line2EndX = topR.x + thickDx * t2;
        const line2EndY = topR.y + thickDy * t2;

        gfx.moveTo(line1StartX, line1StartY).lineTo(line1EndX, line1EndY).stroke({ color: themeColor, width: strokeWidth });
        gfx.moveTo(line2StartX, line2StartY).lineTo(line2EndX, line2EndY).stroke({ color: themeColor, width: strokeWidth });
    }
    // 'opening' type: just the base opening (white rect), nothing extra drawn
}
