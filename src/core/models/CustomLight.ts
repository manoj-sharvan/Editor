export type LightCategory = 'basic' | 'ies';
export type BasicLightType = 'spot' | 'omni' | 'area_rect' | 'area_circle';

export interface CustomLight {
    id: string;               // UUID
    name: string;             // "SpotLight 1"
    category: LightCategory;
    lightType: BasicLightType | string; // ies profile name for IES
    // Position (mm, in scene space)
    x: number;
    y: number;
    altitude: number;         // mm from floor
    // Orientation
    rotationY: number;        // radians — horizontal aim
    tiltAngle: number;        // degrees — 0 = straight down, 90 = horizontal
    // Cone / spread
    coneAngle: number;        // degrees (spot only, default 45)
    // Visual properties
    color: string;            // hex "#FFEECC"
    colorTemp: number;        // Kelvin 2700–6500
    brightness: number;       // % 0–2000
    isOn: boolean;
    castShadow?: boolean;
    iesProfileUrl?: string;   // URL for IES, null for basic
}
