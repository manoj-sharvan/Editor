import { v4 as uuid } from 'uuid';
import type { Layer, Line } from '../models/Scene';
import { addWallWithIntersections, runCollinearMerge } from '../geometry/wallGeometry';
import {
    DEFAULT_WALL_THICKNESS,
    DEFAULT_WALL_HEIGHT,
    DEFAULT_WALL_COLOR_HASH,
    DEFAULT_ALIGNMENT,
    MATERIAL_CODE_DEFAULT,
    DEFAULT_ROUGHNESS,
    DEFAULT_METALNESS,
    DEFAULT_REPEAT_MM,
    EMPTY_MATERIAL_URLS,
} from '../constants/materialConstants';

export const wallEngine = {
    /** Add a basic wall segment between two vertices */
    addWall: (layer: Layer, startId: string, endId: string, opts: Partial<Line> = {}) => {
        if (startId === endId) return null;
        const id = uuid();

        const thickness = opts.properties?.thickness?.length ?? DEFAULT_WALL_THICKNESS;
        const height = opts.properties?.height?.length ?? DEFAULT_WALL_HEIGHT;
        const color = opts.properties?.color ?? DEFAULT_WALL_COLOR_HASH;
        const alignment = opts.properties?.alignment ?? DEFAULT_ALIGNMENT;
        const bearingType = opts.properties?.bearingType ?? false;

        const defaultMat = {
            code: MATERIAL_CODE_DEFAULT,
            color,
            roughness: DEFAULT_ROUGHNESS,
            metalness: DEFAULT_METALNESS,
            repeatX: DEFAULT_REPEAT_MM,
            repeatY: DEFAULT_REPEAT_MM,
            ...EMPTY_MATERIAL_URLS,
        };

        layer.lines[id] = {
            id,
            type: 'wall',
            visible: true,
            selected: false,
            prototype: 'wall',
            vertices: [startId, endId],
            holes: [],
            properties: {
                thickness: { length: thickness },
                height: { length: height },
                bearingType,
                color,
                alignment,
                materialType: 'brickwork'
            },
            outer_properties: opts.outer_properties ?? { material: { ...defaultMat } },
            inner_properties: opts.inner_properties ?? { material: { ...defaultMat } }
        };
        return id;
    },

    /** Add a wall with automatic splitting and intersection handling */
    addWallSmart: (layer: Layer, startId: string, endId: string, opts: Partial<Line> = {}) => {
        addWallWithIntersections(layer, startId, endId, {
            thickness: opts.properties?.thickness?.length ?? DEFAULT_WALL_THICKNESS,
            height: opts.properties?.height?.length ?? DEFAULT_WALL_HEIGHT,
            color: opts.properties?.color ?? DEFAULT_WALL_COLOR_HASH,
            alignment: opts.properties?.alignment ?? DEFAULT_ALIGNMENT,
        });
    },

    /** Delete a wall and clean up orphaned vertices */
    deleteWall: (layer: Layer, id: string) => {
        const w = layer.lines[id];
        if (!w) return;

        if(w.holes && w.holes.length>0) {
            for(const holeId of w.holes) {
                delete layer.holes[holeId];
            }
        }
        // Capture vertex IDs before deleting — these are the only vertices
        // that could become collinear-mergeable after this wall is removed.
        const affectedVerts = [...w.vertices];
        delete layer.lines[id];
        const usedVerts = new Set(Object.values(layer.lines).flatMap((w) => w.vertices));
        for (const vid of affectedVerts) {
            if (!usedVerts.has(vid)) delete layer.vertices[vid];
        }
        // Targeted O(k) merge — only check the 2 affected vertices
        runCollinearMerge(layer, affectedVerts.filter(vid => layer.vertices[vid]));
    },

    /**
     * Change alignment WITHOUT moving any vertices.
     *
     * The wall body stays at its current world-space position. We store a
     * `lineOffset` on the wall so that `lOff`/`rOff` (in wallGeometry.ts) shift
     * the rendered faces accordingly — shared corner vertices are NEVER touched,
     * so adjacent walls cannot gap or distort.
     *
     * bodyCenter(align) = (lOff - rOff) / 2:
     *   center → 0  |  left → +T/2  |  right → -T/2
     * newLineOffset = existingOffset + bodyCenter(old) - bodyCenter(new)
     */
    changeAlignment: (layer: Layer, id: string, newAlignment: 'center' | 'left' | 'right') => {
        const wall = layer.lines[id];
        if (!wall) return;

        const oldAlignment = wall.properties.alignment;
        if (oldAlignment === newAlignment) return;

        const T = wall.properties.thickness.length;
        const existing = wall.properties.lineOffset ?? 0;

        const bodyCenter = (align: string): number => {
            if (align === 'left')  return  T / 2;
            if (align === 'right') return -T / 2;
            return 0;
        };

        const newLineOffset = existing + bodyCenter(oldAlignment) - bodyCenter(newAlignment);

        layer.lines[id] = {
            ...wall,
            properties: { ...wall.properties, alignment: newAlignment, lineOffset: newLineOffset }
        };
    },


    /** Split a wall at its midpoint into two segments */
    splitWall: (layer: Layer, wallId: string) => {
        const wall = layer.lines[wallId];
        if (!wall) return;

        const [startId, endId] = wall.vertices;
        const va = layer.vertices[startId];
        const vb = layer.vertices[endId];
        if (!va || !vb) return;

        // 1. Create midpoint vertex
        const midId = uuid();
        layer.vertices[midId] = {
            id: midId,
            x: (va.x + vb.x) / 2,
            y: (va.y + vb.y) / 2,
            name: 'vertex',
            type: 'vertex',
            visible: true,
            selected: false,
            prototype: 'vertex',
        };

        // 2. Create two new wall segments inheriting parent properties
        const wall1Id = uuid();
        const wall2Id = uuid();

        layer.lines[wall1Id] = {
            ...wall,
            id: wall1Id,
            vertices: [startId, midId],
            holes: [],
        };
        layer.lines[wall2Id] = {
            ...wall,
            id: wall2Id,
            vertices: [midId, endId],
            holes: [],
        };

        // 3. Redistribute holes to correct segment based on offset
        const wallLength = Math.sqrt((vb.x - va.x) ** 2 + (vb.y - va.y) ** 2);
        const halfLength = wallLength / 2;

        for (const holeId of wall.holes) {
            const hole = layer.holes[holeId];
            if (!hole) continue;

            if (hole.offset <= halfLength) {
                layer.lines[wall1Id].holes.push(holeId);
                layer.holes[holeId] = { ...hole, line: wall1Id };
            } else {
                layer.lines[wall2Id].holes.push(holeId);
                layer.holes[holeId] = { ...hole, line: wall2Id, offset: hole.offset - halfLength };
            }
        }

        // 4. Delete original wall
        delete layer.lines[wallId];

        // 5. Update area vertex lists: insert midId between startId and endId
        for (const area of Object.values(layer.areas)) {
            const si = area.vertices.indexOf(startId);
            const ei = area.vertices.indexOf(endId);
            if (si === -1 || ei === -1) continue;

            const len = area.vertices.length;
            if ((si + 1) % len === ei) {
                area.vertices = [...area.vertices];
                area.vertices.splice(si + 1, 0, midId);
            } else if ((ei + 1) % len === si) {
                area.vertices = [...area.vertices];
                area.vertices.splice(ei + 1, 0, midId);
            }
        }

        // Also update external area vertex lists
        if (layer.externalAreas) {
            for (const area of Object.values(layer.externalAreas)) {
                const si = area.vertices.indexOf(startId);
                const ei = area.vertices.indexOf(endId);
                if (si === -1 || ei === -1) continue;

                const len = area.vertices.length;
                if ((si + 1) % len === ei) {
                    area.vertices = [...area.vertices];
                    area.vertices.splice(si + 1, 0, midId);
                } else if ((ei + 1) % len === si) {
                    area.vertices = [...area.vertices];
                    area.vertices.splice(ei + 1, 0, midId);
                }
            }
        }
    },

    /** Apply updates to an existing wall */
    updateWall: (layer: Layer, id: string, updates: Partial<Line>) => {
        const wall = layer.lines[id];
        if (!wall) return;

        // Create a new wall object (so Zustand detects the change via referential equality)
        const updated = { ...wall };

        // Deep merge properties if present
        if (updates.properties) {
            updated.properties = {
                ...wall.properties,
                ...updates.properties,
                // Deep merge nested dimension objects
                ...(updates.properties.thickness ? { thickness: { ...wall.properties.thickness, ...updates.properties.thickness } } : {}),
                ...(updates.properties.height ? { height: { ...wall.properties.height, ...updates.properties.height } } : {}),
            };
        }
        if (updates.inner_properties) {
            updated.inner_properties = {
                ...wall.inner_properties,
                ...updates.inner_properties,
                material: {
                    ...(wall.inner_properties?.material || {}),
                    ...(updates.inner_properties?.material || {}),
                },
            };
        }
        if (updates.outer_properties) {
            updated.outer_properties = {
                ...wall.outer_properties,
                ...updates.outer_properties,
                material: {
                    ...(wall.outer_properties?.material || {}),
                    ...(updates.outer_properties?.material || {}),
                },
            };
        }

        // Merge any remaining top-level fields
        const { properties, inner_properties, outer_properties, ...rest } = updates;
        Object.assign(updated, rest);

        layer.lines[id] = updated;
    },
};
