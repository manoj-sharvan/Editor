import { Graphics } from 'pixi.js';
import type { Pt } from '../../../core/geometry/wallGeometry';

interface HolePreview2DParams {
    type: 'door' | 'window';
    valid: boolean;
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
 * Draws the ghost/preview of a hole being placed onto a PixiJS Graphics object.
 */
export function drawHolePreview2D(gfx: Graphics, params: HolePreview2DParams): void {
    const { type, valid, angle, width, topL, topR, botL, botR, zoom, flipX = false, flipZ = false } = params;

    // Base colors for preview (valid = greenish/theme, invalid = red)
    const validColor = 0x29B0A1;
    const invalidColor = 0xff7675;
    const statusColor = valid ? validColor : invalidColor;
    
    // Ghost transparency
    const alphaBase = 0.5;
    const alphaFill = 0.3;

    // 1. Base opening (Ghost white "punch out" or red if invalid)
    gfx.beginPath();
    gfx.moveTo(topL.x, topL.y);
    gfx.lineTo(topR.x, topR.y);
    gfx.lineTo(botR.x, botR.y);
    gfx.lineTo(botL.x, botL.y);
    gfx.closePath();
    gfx.fill({ color: valid ? 0xFFFFFF : invalidColor, alpha: valid ? 0.7 : 0.4 });
    gfx.stroke({ color: statusColor, width: 1 / zoom, alpha: alphaBase });

    if (type === 'door') {
        const leafThickness = 4 / zoom;
        const arcFillColor = valid ? 0xf5faf9 : invalidColor;

        let actualHinge = flipX ? topR : topL;
        if (flipZ) {
            actualHinge = flipX ? botR : botL;
        }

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
        gfx.fill({ color: arcFillColor, alpha: alphaFill });
        gfx.stroke({ color: statusColor, width: 0.8 / zoom, alpha: alphaBase });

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
        gfx.fill({ color: valid ? 0xFFFFFF : invalidColor, alpha: valid ? 0.8 : 0.5 });
        gfx.stroke({ color: statusColor, width: 0.8 / zoom, alpha: alphaBase });

    } else if (type === 'window') {
        const strokeWidth = 1 / zoom;
        const thickDx = botL.x - topL.x;
        const thickDy = botL.y - topL.y;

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

        gfx.moveTo(line1StartX, line1StartY).lineTo(line1EndX, line1EndY).stroke({ color: statusColor, width: strokeWidth, alpha: alphaBase });
        gfx.moveTo(line2StartX, line2StartY).lineTo(line2EndX, line2EndY).stroke({ color: statusColor, width: strokeWidth, alpha: alphaBase });
    }
}
