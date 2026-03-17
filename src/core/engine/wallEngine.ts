import { v4 as uuid } from 'uuid';
import type { Floor, Wall } from '../models/Scene';
import { addWallWithIntersections, runCollinearMerge } from '../geometry/wallGeometry';

export const wallEngine = {
    /** Add a basic wall segment between two vertices */
    addWall: (floor: Floor, startId: string, endId: string, opts: Partial<Wall> = {}) => {
        if (startId === endId) return null;
        const id = uuid();

        const thickness = opts.properties?.thickness?.length ?? 200;
        const height = opts.properties?.height?.length ?? 2800;
        const color = opts.properties?.color ?? '#b0bec5';
        const alignment = opts.properties?.alignment ?? 'center';
        const bearingType = opts.properties?.bearingType ?? false;

        const defaultMat = { code: 'DEFAULT', color, roughness: 0.8, metalness: 0, map: "textures/LowResolution/Wood/Wood%20floor%20/Wood091A_4K-PNG_LR_Color.jpg" };

        floor.walls[id] = {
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
                alignment
            },
            outer_properties: opts.outer_properties ?? { material: { ...defaultMat } },
            inner_properties: opts.inner_properties ?? { material: { ...defaultMat } }
        };
        return id;
    },

    /** Add a wall with automatic splitting and intersection handling */
    addWallSmart: (floor: Floor, startId: string, endId: string, opts: Partial<Wall> = {}) => {
        addWallWithIntersections(floor, startId, endId, {
            thickness: opts.properties?.thickness?.length ?? 200,
            height: opts.properties?.height?.length ?? 2800,
            color: opts.properties?.color ?? '#b0bec5',
            alignment: opts.properties?.alignment ?? 'center',
        });
    },

    /** Delete a wall and clean up orphaned vertices */
    deleteWall: (floor: Floor, id: string) => {
        const w = floor.walls[id];
        if (!w) return;
        // Capture vertex IDs before deleting — these are the only vertices
        // that could become collinear-mergeable after this wall is removed.
        const affectedVerts = [...w.vertices];
        delete floor.walls[id];
        const usedVerts = new Set(Object.values(floor.walls).flatMap((w) => w.vertices));
        for (const vid of affectedVerts) {
            if (!usedVerts.has(vid)) delete floor.vertices[vid];
        }
        // Targeted O(k) merge — only check the 2 affected vertices
        runCollinearMerge(floor, affectedVerts.filter(vid => floor.vertices[vid]));
    },

    /** Apply updates to an existing wall */
    updateWall: (floor: Floor, id: string, updates: Partial<Wall>) => {
        const wall = floor.walls[id];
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

        floor.walls[id] = updated;
    },
};
