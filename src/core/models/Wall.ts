import type { BaseElement } from './BaseElement';

export interface WallMaterial {
    code: string;
    color?: string;
    map?: string;
    roughness?: number;
    metalness?: number;
    repeatX?: number;
    repeatY?: number;
}

export interface WallProperties extends Record<string, any> {
    height: { length: number };
    thickness: { length: number };
    bearingType: boolean;
    alignment: 'center' | 'left' | 'right';
    color: string;
}

export interface Wall extends BaseElement {
    vertices: string[]; // always 2 vertex ids: [start, end]
    holes: string[];    // hole ids
    properties: WallProperties;
    inner_properties: {
        material: WallMaterial; // corresponds to right side
    };
    outer_properties: {
        material: WallMaterial; // corresponds to left side
    };
}
