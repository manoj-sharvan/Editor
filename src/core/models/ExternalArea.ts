import type { BaseElement } from "./BaseElement";



export interface ExternalAreaMaterialConfig {
    roughness?: number;
    metalness?: number;
    opacity?: number;
    color?: string; // hex string, e.g., "8c6969"

    textureId?: number | null;
    mapUrl?: string | null;

    repeat?: [number, number];
    rotation?: number;
    flipY?: boolean;
}


export interface ExternalAreaProperties extends Record<string, any> {
    height: { length: number };
    thickness: { length: number };
    type: 'room' | 'balcony' | 'corridor' | 'patio';
    label: string;
}

export interface ExternalArea extends BaseElement {
    vertices: string[]; // enclosing vertex ids (polygon points)
    closed?: boolean; // Whether the polygon is closed (default: true)
    isLock?: boolean;
    properties: ExternalAreaProperties;
    material: ExternalAreaMaterialConfig; // Single material for the external area surface
}