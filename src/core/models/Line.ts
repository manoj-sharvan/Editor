import type { BaseElement } from './BaseElement';

export interface LineMaterial {
    code: string;
    color?: string;
    map?: string;
    roughness?: number;
    metalness?: number;
    repeatX?: number;
    repeatY?: number;
}

export interface LineProperties extends Record<string, any> {
    height: { length: number };
    thickness: { length: number };
    bearingType: boolean;
    alignment: 'center' | 'left' | 'right';
    color: string;
}

export interface Line extends BaseElement {
    vertices: string[]; // always 2 vertex ids: [start, end]
    holes: string[];    // hole ids
    properties: LineProperties;
    inner_properties: {
        material: LineMaterial; // corresponds to right side
    };
    outer_properties: {
        material: LineMaterial; // corresponds to left side
    };
}
