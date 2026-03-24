import { Graphics } from 'pixi.js';
import type { Pt } from '../../../core/geometry/wallGeometry';

interface Hole2DParams {
    type: 'door' | 'window';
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
 * Draws a door or window hole onto a PixiJS Graphics object.
 */
export function drawHole2D(gfx: Graphics, params: Hole2DParams): void {
    const { type, angle, width, topL, topR, botL, botR, zoom, flipX = false, flipZ = false } = params;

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

    if (type === 'door') {
        const leafThickness = 4 / zoom;
        const arcFillColor = 0xf5faf9;
        const arcStrokeColor = 0xD0D0D0;

        // Determine hinge position based on flipX
        let actualHinge = flipX ? topR : topL;
        
        // If flipZ is true, hinge is on the "bottom" side of the wall
        if (flipZ) {
            actualHinge = flipX ? botR : botL;
        }

        // Determine swing direction relative to the wall angle
        let swingStartAngle = angle;
        let swingEndAngle = angle;

        // Math.PI / 2 is 90 degrees.
        // If flipX is FALSE (hinge on left), the door swings OUT to the right.
        // If flipZ is FALSE (swing "down" / +y direction), angle increases by 90 deg.
        if (!flipX) {
            if (!flipZ) {
                swingStartAngle = angle;
                swingEndAngle = angle + Math.PI / 2;
            } else {
                swingStartAngle = angle - Math.PI / 2;
                swingEndAngle = angle;
            }
        } else {
            // flipX = TRUE (hinge on right), door swings OUT to the left.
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
        // The door leaf points towards the fully open position
        let doorAngle = flipZ ? angle - Math.PI / 2 : angle + Math.PI / 2;
        
        const doorNx = Math.cos(doorAngle);
        const doorNy = Math.sin(doorAngle);
        // The door leaf's thickness vector is perpendicular
        const leafPx = -doorNy;
        const leafPy = doorNx;

        const leafHalf = leafThickness / 2;
        // Direction to offset depends on which side we're swinging to keep it visually correct
        const tSign = (!flipX && !flipZ) || (flipX && flipZ) ? 1 : -1;
        
        const leafP1 = { 
            x: actualHinge.x - leafPx * leafHalf * tSign, 
            y: actualHinge.y - leafPy * leafHalf * tSign 
        };
        const leafP2 = { 
            x: actualHinge.x + leafPx * leafHalf * tSign, 
            y: actualHinge.y + leafPy * leafHalf * tSign 
        };
        
        // Extrude along the swinging door's length
        // Note: For flipX, the door angle points "inward", so we might need to reverse the extrusion vector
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

    } else if (type === 'window') {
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
}
