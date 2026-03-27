import React, { useRef, useEffect, memo } from 'react';
import type { Vertex } from '../../../core/models/Vertex';
import type { Line } from '../../../core/models/Line';
import type { Area } from '../../../core/models/Area';

interface FloorPlanPreviewProps {
    vertices: Record<string, Vertex>;
    lines: Record<string, Line>;
    areas: Record<string, Area>;
    width?: number;
    height?: number;
}

export const FloorPlanPreview: React.FC<FloorPlanPreviewProps> = memo(({
    vertices,
    lines,
    areas,
    width = 260,
    height = 160,
}) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, width, height);

        const verts = Object.values(vertices);
        if (verts.length === 0) {
            ctx.fillStyle = '#9CA3AF';
            ctx.font = '11px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('No geometry', width / 2, height / 2);
            return;
        }

        // Calculate bounds
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const v of verts) {
            if (v.x < minX) minX = v.x;
            if (v.y < minY) minY = v.y;
            if (v.x > maxX) maxX = v.x;
            if (v.y > maxY) maxY = v.y;
        }

        const padding = 20;
        const rangeX = maxX - minX || 1;
        const rangeY = maxY - minY || 1;
        const scale = Math.min((width - padding * 2) / rangeX, (height - padding * 2) / rangeY);
        const offsetX = (width - rangeX * scale) / 2;
        const offsetY = (height - rangeY * scale) / 2;

        const tx = (x: number) => (x - minX) * scale + offsetX;
        const ty = (y: number) => (y - minY) * scale + offsetY;

        // Draw areas as filled polygons
        for (const area of Object.values(areas)) {
            if (!area.vertices || area.vertices.length < 3) continue;
            const pts = area.vertices.map(id => vertices[id]).filter(Boolean);
            if (pts.length < 3) continue;

            ctx.beginPath();
            ctx.moveTo(tx(pts[0].x), ty(pts[0].y));
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(tx(pts[i].x), ty(pts[i].y));
            }
            ctx.closePath();
            ctx.fillStyle = 'rgba(41, 176, 161, 0.08)';
            ctx.fill();
        }

        // Draw walls
        ctx.strokeStyle = '#374151';
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        for (const line of Object.values(lines)) {
            if (!line.vertices || line.vertices.length < 2) continue;
            const a = vertices[line.vertices[0]];
            const b = vertices[line.vertices[1]];
            if (!a || !b) continue;

            ctx.beginPath();
            ctx.moveTo(tx(a.x), ty(a.y));
            ctx.lineTo(tx(b.x), ty(b.y));
            ctx.stroke();
        }
    }, [vertices, lines, areas, width, height]);

    return (
        <canvas
            ref={canvasRef}
            style={{ width, height, borderRadius: 8, background: '#fafafa' }}
        />
    );
});

FloorPlanPreview.displayName = 'FloorPlanPreview';
