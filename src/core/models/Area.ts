import type { MaterialType } from '../constants/areaConstants';
import type { BaseElement } from './BaseElement';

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

export type PavingPattern = 'none' | 'grid' | 'brickwork' | 'stagger' | 'herringbone' | 'chevron';

export type PavingGapMode = 'false' | 'real';
export type PavingGapColorMode = 'custom' | 'material';

export interface PavingConfig {
    pattern: PavingPattern;
    /** 'false' = visual seam only (gap rendered at 0); 'real' = mortar gap of width gapMm */
    gapMode?: PavingGapMode;
    /** Gap width in scene units (mm). 0 = no visible gap. */
    gapMm?: number;
    /** Whether the gap color comes from a user-picked custom color or from the floor material */
    gapColorMode?: PavingGapColorMode;
    /** Hex color used when gapColorMode === 'custom' */
    gapColor?: string;
}

/** A custom shape drawn on a floor or ceiling surface */
export interface CustomShape {
    id: string;
    points: { x: number; y: number }[];
    material?: AreaMaterialConfig;
    /** True when this shape was created by splitting the base floor polygon */
    isBaseFloorSplit?: boolean;
    /** Geometric primitive this shape was drawn as. Absent for free polygons / base splits. */
    shapeKind?: CustomShapeKind;
    /** Per-shape paving configuration. Independent of the parent area's paving. */
    paving?: PavingConfig;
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
        paving?: PavingConfig;
        materialType?: MaterialType;
    };
}
