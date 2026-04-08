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

// ─── Ceiling Overlay (2D) ────────────────────────────────────────────────────
/** Fill color for the ceiling overlay in 2D when placementMode is CEILING */
export const CEILING_OVERLAY_FILL_COLOR = 0xffffff;

/** Fill opacity for the ceiling overlay in 2D */
export const CEILING_OVERLAY_FILL_ALPHA = 0.4;

/** Stroke width for the ceiling overlay polygon edges (in scene units) */
export const CEILING_OVERLAY_STROKE_WIDTH = 0.1;

/** Stroke color for the ceiling overlay polygon edges */
export const CEILING_OVERLAY_STROKE_COLOR = 0xcccccc;

/** z-index for the ceiling overlay container (above areas, below walls) */
export const CEILING_OVERLAY_ZINDEX = 2.5;

/** Default ceiling height in mm (10 feet) — used as fallback when room walls are not found */
export const DEFAULT_CEILING_HEIGHT = 3048;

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
