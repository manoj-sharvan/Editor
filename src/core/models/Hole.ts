import type { BaseElement } from './BaseElement';

export interface HoleProperties extends Record<string, any> {
    width: { length: number };
    height: { length: number };
    altitude: { length: number };
    thickness: { length: number };
}

export interface Materials extends Record<string, any> { }

export interface Hole extends BaseElement {
    line: string; // parent line id
    offset: number; // 0..1 position along the line
    flipX: boolean;  // ✅ No horizontal flip
    flipZ: boolean;  // ✅ Vertical flip (mirror up/down)
    properties: HoleProperties;
    asset_urls?: {
        assetId_3D?: number;
        SVG_URL?: string | null;
        GLB_File_URL: string | null;
    };
    materials?: Materials;
}
