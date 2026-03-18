import { v4 as uuid } from 'uuid';
import type { Layer, Vertex, Line } from '../models/Scene';

export function generateStressTestFloor(numWalls: number = 5000): Layer {
    const floorId = uuid();
    const vertices: Record<string, Vertex> = {};
    const lines: Record<string, Line> = {};

    const gridSize = Math.ceil(Math.sqrt(numWalls));
    const spacing = 500; // mm

    let wallCount = 0;

    for (let i = 0; i < gridSize; i++) {
        for (let j = 0; j < gridSize; j++) {
            if (wallCount >= numWalls) break;

            const v1Id = uuid();
            const v2Id = uuid();

            vertices[v1Id] = { id: v1Id, x: i * spacing, y: j * spacing };
            vertices[v2Id] = { id: v2Id, x: i * spacing + spacing, y: j * spacing };

            const wallId = uuid();
            lines[wallId] = {
                id: wallId,
                type: 'wall',
                selected: false,
                prototype: '',
                vertices: [v1Id, v2Id],
                visible: true,
                holes: [],
                properties: {
                    thickness: { length: 20 },
                    height: { length: 2800 },
                    bearingType: false,
                    alignment: 'center',
                    color: '#dddddd',
                },
                outer_properties: {
                    material: { code: 'DEFAULT', color: '#cccccc' },
                },
                inner_properties: {
                    material: { code: 'DEFAULT', color: '#ffffff' },
                }
            };

            wallCount++;
        }
    }

    return {
        id: floorId,
        name: 'Stress Test Layer',
        altitude: 0,
        visible: true,
        locked: false,
        color: '#00d4ff',
        vertices,
        lines,
        areas: {},
        items: {},
        holes: {},
        externalAreas: {},
        structures: {},
        order: 0,
        opacity: 1,
    };
}
