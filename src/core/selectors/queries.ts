import type { Floor, Wall, Vertex } from '../models/Scene';
import { distToSegment } from '../utils/math';

export function findWallAtPoint(
    pos: { x: number; y: number },
    floor: Floor,
    threshold: number
): string | null {
    for (const [id, wall] of Object.entries(floor.walls)) {
        const a = floor.vertices[wall.vertices[0]];
        const b = floor.vertices[wall.vertices[1]];
        if (!a || !b) continue;
        if (distToSegment(pos, a, b) <= threshold) return id;
    }
    return null;
}

export function projectOntoWall(
    pos: { x: number; y: number },
    wall: Wall,
    vertices: Record<string, Vertex>
): number {
    const a = vertices[wall.vertices[0]], b = vertices[wall.vertices[1]];
    if (!a || !b) return 0;
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return 0;
    const t = ((pos.x - a.x) * dx + (pos.y - a.y) * dy) / len2;
    return Math.max(0, Math.min(1, t)) * Math.sqrt(len2);
}
