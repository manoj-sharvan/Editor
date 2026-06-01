import type { BaseElement } from './BaseElement';

export interface MaterialConfig {
    roughness?: number;
    metalness?: number;
    opacity?: number;
    emissive?: string;
    color?: string; // hex string, e.g., "8c6969"
    isColorEdited?: boolean;
    transparent?: boolean | null;
    mapUrl?: string | null;
    normalUrl?: string | null;
    roughnessUrl?: string | null;
    metalnessUrl?: string | null;
    aoUrl?: string | null;
    emissionUrl?: string | null;
    displacementUrl?: string | null;
    code?: string | null;

    repeat?: [number, number];
    rotation: number;
    flipY: boolean;
}

export interface Materials {
    [materialName: string]: MaterialConfig;
}

export interface Item extends BaseElement {
    x: number;
    y: number;
    /** Y-axis rotation in radians (negated convention: sceneStore = -threejsRotY) */
    rotation: number;
    /** X-axis rotation (pitch) in radians — set by gizmo ROT_X handle */
    rotationX?: number;
    /** Z-axis rotation (roll) in radians — set by gizmo ROT_Z handle */
    rotationZ?: number;
    mounting_type?: string;
    isLock?: boolean;
    flipX: boolean;  // ✅ Horizontal flip
    flipZ: boolean;  // ✅ Vertical flip (mirror up/down)
    assetId: string; // ✅ Reference to AssetRegistry
    /** When set, this item is mounted on the wall with this id (wall_mount asset). */
    parent_wall_id?: string;
    /** Which face of the parent wall the item is mounted on. Defaults to 'inner' when omitted. */
    parent_wall_side?: 'inner' | 'outer';
    properties: {
        depth: { length: number };
        width: { length: number };
        height: { length: number };
        altitude: { length: number };
    };
    asset_urls?: {
        assetId_3D?: number;
        SVG_URL?: string | null;
        GLB_File_URL: string | null;
        thumbnail_url?: string | null;
    };
    materials?: Materials;
    groupId?: string;
}
