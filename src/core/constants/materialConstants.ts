/** Default repeat = 1 foot in mm (physical tile size for new textures) */
export const DEFAULT_REPEAT_MM = 304.8;

/** Default material roughness */
export const DEFAULT_ROUGHNESS = 0.8;

/** Default material metalness */
export const DEFAULT_METALNESS = 0;

/** Default wall color (hex without #) */
export const DEFAULT_WALL_COLOR = 'b0bec5';

/** Default wall color with # prefix */
export const DEFAULT_WALL_COLOR_HASH = '#b0bec5';

/** Color applied when a texture is selected (hex without #) */
export const TEXTURE_APPLIED_COLOR = 'ffffff';

/** Fallback color for 3D materials */
export const DEFAULT_MATERIAL_COLOR = '#ffffff';

/** Fallback fill color when material has no color */
export const FALLBACK_FILL_COLOR = '#b0b0b0';

/** Default material code for walls with no texture */
export const MATERIAL_CODE_DEFAULT = 'DEFAULT';

/** Material code when a texture is applied */
export const MATERIAL_CODE_TEXTURE = 'TEXTURE';

/** Default wall thickness in mm */
export const DEFAULT_WALL_THICKNESS = 200;

/** Default wall height in mm */
export const DEFAULT_WALL_HEIGHT = 2800;

/** Fallback wall width in mm (when vertices are missing) */
export const FALLBACK_WALL_WIDTH = 1000;

/** Default wall alignment */
export const DEFAULT_ALIGNMENT = 'center' as const;

/** Empty material URL properties — used when clearing textures or selecting a color */
export const EMPTY_MATERIAL_URLS = {
    mapUrl: '',
    normalUrl: '',
    roughnessUrl: '',
    metalnessUrl: '',
    aoUrl: '',
    emissionUrl: '',
    displacementUrl: '',
} as const;
