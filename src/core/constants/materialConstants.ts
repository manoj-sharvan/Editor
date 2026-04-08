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

// ─── Editor Canvas Constants ────────────────────────────────────────────────

/** Accent teal color used for selection, drawing, and highlights */
export const ACCENT_TEAL = '#29B0A1';

/** Dark slate color used for dimension lines and labels */
export const DARK_SLATE = '#1E293B';

/** Canvas background color */
export const CANVAS_BG_COLOR = '#f0f0f0';

// ── Zoom / Pan ──

/** Zoom factor per mouse wheel step (in) */
export const ZOOM_WHEEL_IN_FACTOR = 0.9;

/** Zoom factor per mouse wheel step (out) */
export const ZOOM_WHEEL_OUT_FACTOR = 1.1;

/** Zoom factor per button click */
export const ZOOM_BUTTON_FACTOR = 1.15;

/** Maximum zoom level */
export const ZOOM_MAX = 5;

/** Minimum zoom level */
export const ZOOM_MIN = 0.2;

// ── Fit-to-View ──

/** Padding around geometry when fitting to viewport (px) */
export const FIT_PADDING_PX = 100;

/** Scale-down factor applied after fitting geometry to viewport */
export const FIT_SCALE_FACTOR = 0.85;

/** Horizontal padding for wall rect fitting (px) */
export const WALL_FIT_PADDING_H = 120;

/** Vertical padding for wall rect fitting (px) */
export const WALL_FIT_PADDING_V = 80;

// ── Grid ──

/** Minor grid step in pixels */
export const GRID_STEP_PX = 20;

/** Major grid line = every N minor steps */
export const GRID_MAJOR_MULTIPLIER = 5;

/** Minor grid line color */
export const GRID_MINOR_COLOR = 'rgba(255, 255, 255, 0.65)';

/** Minor grid line width */
export const GRID_MINOR_LINE_WIDTH = 0.7;

/** Major grid line color */
export const GRID_MAJOR_COLOR = 'rgba(255, 255, 255, 1.0)';

/** Major grid line width */
export const GRID_MAJOR_LINE_WIDTH = 1.2;

// ── Floor Dimension Lines ──

/** Dimension line stroke width */
export const DIM_LINE_STROKE_WIDTH = 1;

/** Dimension line offset from wall edge (screen px, divided by scale) */
export const DIM_OFFSET_PX = 20;

/** Tick mark half-length (screen px, divided by scale) */
export const DIM_TICK_SIZE_PX = 5;

/** Text offset from dimension line (screen px, divided by scale) */
export const DIM_TEXT_OFFSET_PX = 15;

/** Dimension font size (screen px, divided by scale) */
export const DIM_FONT_SIZE_PX = 10;

/** Minimum dimension font size (px) */
export const DIM_MIN_FONT_SIZE_PX = 10;

/** Text halo stroke color */
export const DIM_TEXT_HALO_COLOR = 'white';

/** Text halo stroke width */
export const DIM_TEXT_HALO_WIDTH = 3;

// ── Wall Dimension Lines ──

/** Wall dimension tick mark length (px) */
export const WALL_DIM_TICK_LEN = 6;

/** Wall dimension line color */
export const WALL_DIM_LINE_COLOR = '#9ca3af';

/** Wall dimension text color */
export const WALL_DIM_TEXT_COLOR = '#4b5563';

/** Wall dimension line offset from rect (px) */
export const WALL_DIM_OFFSET_PX = 24;

// ── Floor Polygon Rendering ──

/** Floor polygon border color */
export const FLOOR_BORDER_COLOR = '#333333';

/** Wall band fill color (between inner and outer polygon) */
export const WALL_BAND_FILL_COLOR = '#9E9E9E';

// ── Shape Rendering ──

/** Shape texture tile size in mm */
export const SHAPE_TILE_SIZE_MM = 200;

/** Shape fallback fill color (transparent teal) */
export const SHAPE_FALLBACK_FILL = 'rgba(41, 176, 161, 0.15)';

// ── Drawing Mode ──

/** Drawing segment dash pattern */
export const DRAW_SEGMENT_DASH = [8, 6];

/** Drawing segment color */
export const DRAW_SEGMENT_COLOR = '#1a1a1a';

/** Drawing segment line width */
export const DRAW_SEGMENT_WIDTH = 2.5;

/** Cursor radius when drawing (px) */
export const DRAW_CURSOR_RADIUS = 5;

// ── Snap & Close Thresholds ──

/** Snap threshold in screen pixels (divided by scale for world coords) */
export const SNAP_THRESHOLD_PX = 15;

/** Close polygon threshold in screen pixels */
export const CLOSE_THRESHOLD_PX = 12;

/** Default wall edge half-thickness fallback (mm) */
export const DEFAULT_EDGE_HALF_THICKNESS_MM = 5;

/** Safety margin added to half-wall-thickness for inner polygon inset (mm) */
export const INNER_POLYGON_SAFETY_MARGIN_MM = 0.5;

/** Minimum polygon area to be considered valid (mm²) */
export const MIN_POLYGON_AREA = 1;

/** Shape copy positional offset (mm) */
export const SHAPE_COPY_OFFSET_MM = 20;
