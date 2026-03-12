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
}

/**
 * Draws a door or window hole onto a PixiJS Graphics object.
 */
export function drawHole2D(gfx: Graphics, params: Hole2DParams): void {
    const { type, angle, width, hinge, topL, topR, botL, botR, zoom } = params;
    const sw = 1.5 / zoom;
    const color = type === 'door' ? 0x55efc4 : 0xa29bfe;

    // Left jamb
    gfx.moveTo(topL.x, topL.y).lineTo(botL.x, botL.y).stroke({ color, width: sw });
    // Right jamb
    gfx.moveTo(topR.x, topR.y).lineTo(botR.x, botR.y).stroke({ color, width: sw });

    if (type === 'door') {
        // Arc for door swing (approximated with 12 segments)
        const arcSw = 1 / zoom;
        const steps = 12;
        const startAngle = angle;
        const endAngle = angle + Math.PI / 2;
        for (let i = 0; i < steps; i++) {
            const a0 = startAngle + (endAngle - startAngle) * (i / steps);
            const a1 = startAngle + (endAngle - startAngle) * ((i + 1) / steps);
            if (i === 0) {
                gfx.moveTo(hinge.x + Math.cos(a0) * width, hinge.y + Math.sin(a0) * width);
            }
            gfx.lineTo(hinge.x + Math.cos(a1) * width, hinge.y + Math.sin(a1) * width);
        }
        gfx.stroke({ color, width: arcSw, alpha: 0.7 });
    } else {
        // Window: filled rectangle outline
        gfx
            .moveTo(topL.x, topL.y)
            .lineTo(topR.x, topR.y)
            .lineTo(botR.x, botR.y)
            .lineTo(botL.x, botL.y)
            .closePath()
            .fill({ color, alpha: 0.06 })
            .stroke({ color, width: 1 / zoom });
    }
}
