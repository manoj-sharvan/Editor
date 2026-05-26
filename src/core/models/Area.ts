import type { BaseElement } from './BaseElement';
import type { MaterialType } from './Line';

export interface AreaMaterialConfig {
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
    opacity?: number;
    repeatX?: number;
    repeatY?: number;
    rotation?: number;
    flipY?: boolean;
}

export type CustomShapeKind = 'rectangle' | 'circle' | 'hexagon';

/** A custom shape drawn on a floor or ceiling surface */
export interface CustomShape {
    id: string;
    points: { x: number; y: number }[];
    material?: AreaMaterialConfig;
    /** True when this shape was created by splitting the base floor polygon */
    isBaseFloorSplit?: boolean;
    /** Geometric primitive this shape was drawn as. Absent for free polygons / base splits. */
    shapeKind?: CustomShapeKind;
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
    misc: {};
    ceiling_properties: {
        isvisible: boolean;
        thickness?: number;
        height?: number;
        material: AreaMaterialConfig;
        customShapes?: CustomShape[];
        materialType?: MaterialType;
    };
    floor_properties: {
        isvisible: boolean;
        thickness?: number;
        height?: number;
        material: AreaMaterialConfig;
        customShapes?: CustomShape[];
        materialType?: MaterialType;
    };
}
