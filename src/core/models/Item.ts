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
    rotation: number;
    mounting_type?: string;
    isLock?: boolean;
    flipX: boolean;  // ✅ Horizontal flip
    flipZ: boolean;  // ✅ Vertical flip (mirror up/down)
    assetId: string; // ✅ Reference to AssetRegistry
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
}
