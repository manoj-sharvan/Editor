import type { BaseElement } from './BaseElement';
import type { CustomShape } from './Area';

export interface LineMaterial {
    code: string;
    color?: string;
    mapUrl?: string;
    normalUrl?: string;
    roughnessUrl?: string;
    metalnessUrl?: string;
    aoUrl?: string;
    emissionUrl?: string;
    displacementUrl?: string;
    roughness?: number;
    metalness?: number;
    repeatX?: number;
    repeatY?: number;
    opacity?: number;
    rotation?: number;
    flipY?: boolean;
}

export type MaterialType = 'concrete' | 'brick' | 'stone' | 'wood' | 'glass' | 'metal' | 'tile' | 'other' | 'none';

export interface LineProperties extends Record<string, any> {
    height: { length: number };
    thickness: { length: number };
    bearingType: boolean;
    materialType?: MaterialType;
    alignment: 'center' | 'left' | 'right';
    /** Material-editor wall-top control values in mm. */
    customHeight?: {
        left: number;
        center: number;
        right: number;
        /** Horizontal position of center top control in mm from left edge. */
        centerX?: number;
    };
    /** Perpendicular shift (scene units, along CCW normal) applied at render time.
     *  Keeps the wall body fixed when alignment changes — no vertex movement. */
    lineOffset?: number;
    color: string;
}

export interface Line extends BaseElement {
    vertices: string[]; // always 2 vertex ids: [start, end]
    holes: string[];    // hole ids
    properties: LineProperties;
    inner_properties?: {
        material: LineMaterial; // corresponds to right side
        customShapes?: CustomShape[];
    };
    outer_properties?: {
        material: LineMaterial; // corresponds to left side
        customShapes?: CustomShape[];
    };
}
