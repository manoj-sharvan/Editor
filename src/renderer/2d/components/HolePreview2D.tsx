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
}

/**
 * Draws the ghost/preview of a hole being placed onto a PixiJS Graphics object.
 */
export function drawHolePreview2D(gfx: Graphics, params: HolePreview2DParams): void {
    const { type, valid, angle, width, hinge, topL, topR, botL, botR, zoom } = params;
    const color = valid ? (type === 'door' ? 0x55efc4 : 0xa29bfe) : 0xff7675;
    const alpha = 0.6;
    const sw = 2 / zoom;

    // Bounding outline (dashed if invalid — approximated via short segments)
    const outlinePoints = [topL, topR, botR, botL];
    for (let i = 0; i < outlinePoints.length; i++) {
        const a = outlinePoints[i];
        const b = outlinePoints[(i + 1) % outlinePoints.length];
        gfx.moveTo(a.x, a.y).lineTo(b.x, b.y);
    }
    gfx.stroke({ color, width: sw, alpha });

    if (type === 'door') {
        // Door swing arc
        const steps = 12;
        const startAngle = angle;
        const endAngle = angle + Math.PI / 2;
        for (let i = 0; i < steps; i++) {
            const a0 = startAngle + (endAngle - startAngle) * (i / steps);
            const a1 = startAngle + (endAngle - startAngle) * ((i + 1) / steps);
            if (i === 0) gfx.moveTo(hinge.x + Math.cos(a0) * width, hinge.y + Math.sin(a0) * width);
            gfx.lineTo(hinge.x + Math.cos(a1) * width, hinge.y + Math.sin(a1) * width);
        }
        gfx.stroke({ color, width: 1 / zoom, alpha: alpha * 0.7 });
    }
}
