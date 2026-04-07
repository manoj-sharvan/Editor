import type { BaseElement } from './BaseElement';

export interface AreaMaterialConfig {
    roughness?: number;
    metalness?: number;
    opacity?: number;
    color?: string; // hex string, e.g., "8c6969"

    textureId?: number | null;
    mapUrl?: string | null;
    normalUrl?: string | null;
    roughnessUrl?: string | null;
    metalnessUrl?: string | null;
    aoUrl?: string | null;
    emissionUrl?: string | null;
    displacementUrl?: string | null;

    repeat?: [number, number];
    rotation?: number;
    flipY?: boolean;
}

export interface AreaProperties extends Record<string, any> {
    height: { length: number };
    type: 'room' | 'balcony' | 'corridor' | 'patio';
    label: string;
    areaColor?: string; // use for draw mode and export plan
}

export interface Area extends BaseElement {
    vertices: string[]; // enclosing vertex ids
    holes: string[];
    properties: AreaProperties;

    ceiling_properties: {
        isvisible: boolean;
        thickness?: number;
        height?: number;
        material: AreaMaterialConfig;
    };
    floor_properties: {
        isvisible: boolean;
        thickness?: number;
        height?: number;
        material: AreaMaterialConfig;
    };
}
