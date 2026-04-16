// ============================================================================
// STRICT LENS PATH MODELS
// ============================================================================

export type Point2D = {
  x: number;
  y: number;
};

export type Point3D = {
  x: number;
  y: number;
  z: number;
};

// ============================================================================
// LENS TYPES (STRICT SEMANTICS)
// ============================================================================

export type CameraMovementDirection = 'FORWARD' | 'LATERAL' | 'FREE';
export type LookAtMode = 'DIRECTION_OF_MOTION' | 'FIXED_POINT' | 'CUSTOM' | 'CUSTOM_ANGLE';

export type StraightLens = {
  type: 'STRAIGHT';
  id: string;
  path: {
    start: Point2D;
    end: Point2D;
  };
  duration: number; // seconds
  speed?: number;
  fov: number; // degrees
  movementDirection?: CameraMovementDirection;
  lookAtMode?: LookAtMode;
  customLookAt?: Point2D;
  startHeight: number; // meters
  endHeight: number; // meters
  clipping?: number;
  rotation?: number; // degrees (Yaw)
  pitch?: number; // degrees (Vertical tilt)
};

export type TangentMode = 'AUTO' | 'MANUAL';

export type CurvedLens = {
  type: 'CURVED';
  id: string;
  path: {
    start: Point2D;
    control: Point2D;
    end: Point2D;
  };
  duration: number;
  speed?: number;
  fov: number;
  rotation?: number;
  tangentMode?: TangentMode;
  heightCurve?: number[];
  startHeight: number;
  endHeight: number;
  clipping?: number;
  pitch?: number;
  lookAt?: {
    mode: 'FIXED_POINT' | 'TANGENT' | 'FREE' | 'FOCUS_SWITCH';
    point?: Point2D;
    height?: number;
  };
};

export type VerticalLens = {
  type: 'VERTICAL';
  id: string;
  path: {
    start: Point2D;
    startHeight: number;
    endHeight: number;
  };
  duration: number;
  speed?: number;
  fov: number;
  clipping?: number;
  lookAtPoint?: Point2D;
  lookAtHeight?: number;
  tiltAngle?: number;
  startTiltAngle?: number;
  endTiltAngle?: number;
  rotation?: number;
  lookAtMode?: 'FIXED_POINT' | 'FREE';
};

export type Lens = StraightLens | CurvedLens | VerticalLens;

// ============================================================================
// CAMERA STATE (SINGLE SOURCE OF TRUTH)
// ============================================================================

export type CameraState = {
  position: Point3D;
  lookAt: Point3D;
  fov: number;
};

// ============================================================================
// AUTHORING STATE
// ============================================================================

export type AuthoringMode = null | 'STRAIGHT' | 'CURVED' | 'VERTICAL';

export type DraftPath = {
  mode: AuthoringMode;
  points: Point2D[];
  isDragging: boolean;
  previewPoint: Point2D | null;
};

// ============================================================================
// TIMELINE STATE
// ============================================================================

export type TimelineState = {
  currentTime: number; // normalized t ∈ [0, 1]
  isPlaying: boolean;
  playbackSpeed: number;
};

// ============================================================================
// CAMERA INTERPOLATION RESULT
// ============================================================================

export type CameraInterpolationResult = {
  cameraState: CameraState;
  activeLensIndex: number;
  localT: number;
};

// ============================================================================
// CANVAS TRANSFORM
// ============================================================================

export interface CanvasTransform {
  scale: number;
  rotation: number;
  offsetX: number;
  offsetY: number;
  isPanning: boolean;
}

export interface ViewTransform2D {
  scale: number;
  rotation: number;
  offset: { x: number; y: number };
  isGesturing: boolean;
}

export interface GestureState {
  isZooming: boolean;
  isRotating: boolean;
  isPanning: boolean;
  isDragging: boolean;
  lastMousePos: Point2D | null;
  startMousePos: Point2D | null;
  startRotation: number;
  startScale: number;
  startOffset: Point2D;
}

// ============================================================================
// CAMERA STUDIO STATE (for uiStore)
// ============================================================================

export interface CameraStudioState {
  lenses: Lens[];
  authoringMode: AuthoringMode;
  selectedLensId: string | null;
  currentTime: number;        // normalized t [0, 1]
  currentCameraState: CameraState | null;
  isPlaying: boolean;
  isLooping: boolean;
  isExporting: boolean;
  draftPoints: Point2D[];     // live draft path points during authoring
  draftMode: AuthoringMode;   // which mode the draft is for (or null)
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  previewOpen: boolean;
}

export const INITIAL_CAMERA_STUDIO_STATE: CameraStudioState = {
  lenses: [],
  authoringMode: null,
  selectedLensId: null,
  currentTime: 0,
  currentCameraState: null,
  isPlaying: false,
  isLooping: false,
  isExporting: false,
  draftPoints: [],
  draftMode: null,
  leftPanelOpen: true,
  rightPanelOpen: true,
  previewOpen: true,
};
