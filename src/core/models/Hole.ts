import type { BaseElement } from './BaseElement';

export interface HoleMaterialConfig {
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

export interface HoleMaterials {
    [materialName: string]: HoleMaterialConfig;
}

export interface HoleProperties extends Record<string, any> {
    width: { length: number };
    height: { length: number };
    altitude: { length: number };
    thickness: { length: number };
}

export interface Hole extends BaseElement {
    line: string; // parent line id
    offset: number; // 0..1 position along the line
    flipX: boolean;  // ✅ No horizontal flip
    flipZ: boolean;  // ✅ Vertical flip (mirror up/down)
    properties: HoleProperties;
    is_maindoor?: boolean;
    asset_urls?: {
        assetId_3D?: number;
        SVG_URL?: string | null;
        GLB_File_URL: string | null;
    };
    materials?: HoleMaterials;
    isLock?: boolean;
}
