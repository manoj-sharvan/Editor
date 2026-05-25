import type { BaseElement } from "./BaseElement";
import type { PavingConfig } from "./Area";



export interface ExternalAreaMaterialConfig {
    code?: string;
    color?: string; // hex string, e.g., "#8c6969"
    mapUrl?: string | null;
    normalUrl?: string;
    roughnessUrl?: string;
    metalnessUrl?: string;
    aoUrl?: string;
    emissionUrl?: string;
    displacementUrl?: string;
    roughness?: number;
    metalness?: number;
    opacity?: number;
    repeatX?: number;
    repeatY?: number;
    rotation?: number;
    flipY?: boolean;

    // Legacy fields (kept for backward compat with older data)
    textureId?: number | null;
    repeat?: [number, number];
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
    paving?: PavingConfig;
}