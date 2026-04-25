import type { Project, Layer } from '../models/Scene';
const EDITORVERSION = import.meta.env.VITE_EDITOR_VERSION || '2.0.0';
/**
 * unitConversion.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Utility for synchronizing physical dimensions between legacy (CM) 
 * and modern (MM) project formats.
 */

export const UnitConverter = {
    /**
     * Converts an entire project from Centimetres to Millimetres.
     * This is typically used when importing legacy project files.
     */
    convertCmToMm: (project: Project): Project => {
        // if (project.unit !== 'cm' || !project.version || project.version <= EDITORVERSION) return project;
        // if (project.version && project.version == EDITORVERSION) return project;
        return project;

        const scale = 10;
        Object.values(project.layers).forEach(layer => {
            UnitConverter.processLayer(layer, scale, true);
        });

        project.unit = 'mm';
        project.version = project.version || EDITORVERSION;
        console.log(`[UnitConverter] Project '${project.name}' converted from CM to MM`);
        return project;
    },

    /**
     * Converts an entire project from Millimetres to Centimetres.
     */
    convertMmToCm: (project: Project): Project => {
        if (project.unit !== 'mm') return project;

        const scale = 0.1;
        Object.values(project.layers).forEach(layer => {
            UnitConverter.processLayer(layer, scale, false);
        });

        console.log(`[UnitConverter] Project '${project.name}' converted from MM to CM`);
        return project;
    },

    /**
     * Converts a single layer's dimensions by a specific scale factor.
     * @param layer The target layer to mutate
     * @param scale The multiplication factor (e.g. 10 for cm -> mm)
     * @param convertRotation Whether to convert legacy degrees to radians for items
     */
    processLayer: (layer: Layer, scale: number, convertRotation: boolean = false) => {
        // 1. Floor Altitude
        layer.altitude *= scale;

        // 2. Vertices
        Object.values(layer.vertices).forEach(v => {
            v.x *= scale;
            v.y *= scale;
        });

        // 3. Walls (Lines)
        Object.values(layer.lines).forEach(wall => {
            if (wall.properties?.height) wall.properties.height.length *= scale;
            if (wall.properties?.thickness) wall.properties.thickness.length *= scale;
        });

        // 4. Areas (Rooms)
        Object.values(layer.areas).forEach(area => {
            if (area.properties?.height) area.properties.height.length *= scale;

            if (area.floor_properties) {
                if (area.floor_properties.thickness) area.floor_properties.thickness *= scale;
                if (area.floor_properties.height) area.floor_properties.height *= scale;
            }
            if (area.ceiling_properties) {
                if (area.ceiling_properties.thickness) area.ceiling_properties.thickness *= scale;
                if (area.ceiling_properties.height) area.ceiling_properties.height *= scale;
            }
        });

        // 5. Items (Furniture / Assets)
        Object.values(layer.items).forEach(item => {
            item.x *= scale;
            item.y *= scale;

            // Legacy projects stored rotation in degrees (0-360). 
            // The modern editor uses Radians (0-2PI).
            if (convertRotation && typeof item.rotation === 'number') {
                item.rotation = (item.rotation * Math.PI) / 180;
            }

            if (item.properties) {
                if (item.properties.width) item.properties.width.length *= scale;
                if (item.properties.depth) item.properties.depth.length *= scale;
                if (item.properties.height) item.properties.height.length *= scale;
                if (item.properties.altitude) item.properties.altitude.length *= scale;
            }
        });

        // 6. Holes (Windows / Doors)
        Object.values(layer.holes).forEach(hole => {
            // Logic for offset: handle 0..1 ratio vs absolute cm
            if (hole.offset <= 1.0) {
                const wall = layer.lines[hole.line];
                if (wall) {
                    const v0 = layer.vertices[wall.vertices[0]];
                    const v1 = layer.vertices[wall.vertices[1]];
                    if (v0 && v1) {
                        const wallLen = Math.sqrt((v1.x - v0.x) ** 2 + (v1.y - v0.y) ** 2);
                        hole.offset *= wallLen;
                    }
                }
            } else {
                // Was already an absolute CM coordinate
                hole.offset *= scale;
            }

            if (hole.properties) {
                if (hole.properties.width) hole.properties.width.length *= scale;
                if (hole.properties.height) hole.properties.height.length *= scale;
                if (hole.properties.altitude) hole.properties.altitude.length *= scale;
                if (hole.properties.thickness) hole.properties.thickness.length *= scale;
            }
        });

        // 7. Structures (Columns / Beams / Stairs / Ramps / etc)
        if (layer.structures) {
            Object.values(layer.structures).forEach(s => {
                s.x *= scale;
                s.y *= scale;
                if (s.properties) {
                    if (s.properties.width) s.properties.width.length *= scale;
                    if (s.properties.depth) s.properties.depth.length *= scale;
                    if (s.properties.height) s.properties.height.length *= scale;
                    if (s.properties.altitude) s.properties.altitude.length *= scale;

                    // 7a. Ramp specific
                    if (s.properties.run_length) s.properties.run_length.length *= scale;

                    // 7b. False Ceiling specific
                    if (s.properties.drop_height) s.properties.drop_height.length *= scale;

                    // 7c. Staircase specific (Modern parametric system)
                    if (s.properties.stair) {
                        const stair = s.properties.stair;
                        if (stair.total_height) stair.total_height *= scale;
                        if (stair.width) stair.width *= scale;
                        if (stair.spiral_radius) stair.spiral_radius *= scale;
                        if (stair.center) {
                            stair.center.x *= scale;
                            stair.center.y *= scale;
                        }
                        if (stair.flights) {
                            stair.flights.forEach(f => {
                                if (f.riser_height) f.riser_height *= scale;
                                if (f.tread_depth) f.tread_depth *= scale;
                                if (f.width) f.width *= scale;
                                if (f.landing_length) f.landing_length *= scale;
                            });
                        }
                    }
                }
            });
        }

         // 8. External Areas (Balconies / Patios)
        if (layer.externalAreas) {
            Object.values(layer.externalAreas).forEach(ea => {
                if (ea.properties) {
                    if (ea.properties.height) ea.properties.height.length *= scale;
                    if (ea.properties.thickness) ea.properties.thickness.length *= scale;
                }
            });
        }
    }
};
