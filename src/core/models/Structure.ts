import type { BaseElement } from "./BaseElement";

export type structureType =
    | "squarecolumn"
    | "circlecolumn"
    | "beam"
    | "sunshade"
    | "flooropening"
    | "niche"
    | "staircase"
    | "ramp"
    | "falseceiling"
    | "flue"
    | "partitionwall"
    | "baywindowsill"
    | "step";


export type StairType =
    | "straight"
    | "l_shaped"
    | "u_shaped"
    | "spiral"
    | "winder"
    | "custom";

export type StairNodeType = "start" | "turn" | "end";

export interface StairNode {
    id: string;
    x: number;
    y: number;
    nodeType: StairNodeType;
    turnMode?: "landing" | "winder";
    landingWidth?: number;
    landingDepth?: number;
    label?: string;
}

export interface CustomStairDefinition {
    version: number;
    nodes: StairNode[];
    stairWidth: number;
    floorHeight: number;
    riserHeight: number;
    treadDepth: number;
    bottomType: "flat" | "stepped";
    defaultTurnMode: "landing" | "winder";
    hasTopLanding?: boolean;
}

export interface StairFlight {
    id: string;

    step_count: number;
    riser_height: number;
    tread_depth: number;

    width: number;

    // Direction for layout
    direction: "forward" | "left" | "right" | "back";

    // Optional landing after this flight
    has_landing?: boolean;
    landing_length?: number;

    // Winder support
    is_winder?: boolean;
    winder_steps?: number;
}
export interface StairProperties {
    total_height: number; // layer-to-layer

    stair_type: StairType;

    width: number;

    // Spiral only
    spiral_radius?: number;
    center?: { x: number; y: number };

    // Multi-flight system
    flights: StairFlight[];

    // Global controls
    auto_calculate_steps?: boolean;
    minimum_headroom?: number;

    // Turn direction for multi-flight stairs (L-shaped, U-shaped, Winder)
    turn_direction?: "left" | "right";

    // Bottom soffit style: "flat" = single sloped plane, "stepped" = stacked boxes (default)
    bottom_type?: "flat" | "stepped";

    // Custom path-based stair definition
    custom_stair?: CustomStairDefinition;
}


export interface StructureMaterialConfig {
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


export interface StructureMaterials {
    [materialName: string]: StructureMaterialConfig;
}

export interface Structure extends BaseElement {
    x: number;
    y: number;
    offset: number;
    /** Y-axis rotation in degrees (negated convention: sceneStore = -threejsRotY deg) */
    rotation: number;
    /** X-axis rotation (pitch) in radians — reserved for future gizmo ROT_X support */
    rotationX?: number;
    /** Z-axis rotation (roll) in radians — reserved for future gizmo ROT_Z support */
    rotationZ?: number;
    structure_type: structureType;
    parentId?: string; // Reference to Line (Line) or Layer (Area)
    mounting_type?: string;
    isLock?: boolean;
    flipX: boolean;  // ✅ No horizontal flip
    flipZ: boolean;  // ✅ Vertical flip (mirror up/down)
    properties: {
        depth: { length: number };
        width: { length: number };
        height: { length: number };
        altitude: { length: number };
        // Stairs
        stair?: StairProperties;
        // Ramp
        slope?: number;
        run_length?: { length: number };
        // False Ceiling
        drop_height?: { length: number };
        pattern_type?: "coffered" | "plain";
    };

    materials?: StructureMaterials;
    groupId?: string;
}