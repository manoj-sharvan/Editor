// ============================================================================
// CAMERA RIG CONSTRAINTS
// ============================================================================

// Field of View
export const DEFAULT_FOV = 60; // degrees
export const MIN_FOV = 15;
export const MAX_FOV = 120;

// Height Constraints
export const FLOOR_HEIGHT = 0; // meters
export const CEILING_HEIGHT = 3; // meters
export const MIN_HEIGHT = 0.5; // meters

// Video Constraints
export const MAX_VIDEO_DURATION = 30; // seconds
export const DEFAULT_LENS_DURATION = 5; // seconds

// Camera Behavior
export const LOOK_AHEAD_DISTANCE = 3.0; // meters
export const FOV_VISUALIZATION_DISTANCE = 80; // pixels on canvas

// Scale Conversions
// The 2D canvas stores coordinates in millimeters.
// The 3D scene converts mm to meters via (1/1000).
// So camera studio needs the same: mm * 0.001 = meters.
export const CANVAS_TO_WORLD_SCALE = 0.001; // 1000 mm = 1 meter
export const PIXELS_TO_CM = 1;
export const CAMERA_CM_TO_M = 0.01;
export const EYE_HEIGHT = 1.8; // meters (default camera height)
export const EXPORT_SCALE = 100; // meters to centimeters for backend
export const EXPORT_FPS = 30;

// Lens Colors
export const STRAIGHT_LENS_COLOR = '#2196F3'; // Blue
export const CURVED_LENS_COLOR = '#14b8a6'; // Teal
export const VERTICAL_LENS_COLOR = '#E91E63'; // Pink
export const FOV_CONE_COLOR = '#FFD700'; // Gold
export const VIEW_BOUNDS_COLOR = '#2196F3'; // Blue
export const DRAFT_PATH_COLOR = '#9E9E9E'; // Grey

// Handle Sizes
export const HANDLE_RADIUS = 8;
export const CAMERA_INDICATOR_SIZE = 12;
