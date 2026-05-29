import type { Line, Vertex, Area, Hole, Item, ExternalArea, Structure, Group } from '../../../core/models/Scene';
import type { SelectionType } from '../../../store/uiStore';

// ─── Inbound (Main → Worker) ──────────────────────────────────────────────────
export type WorkerMessageType =
    | 'INIT'
    | 'DOM_EVENT'
    | 'PATCH_FLOOR'    // replaces STATE_SYNC — delta only
    | 'PATCH_UI'       // tool / zoom / pan / theme updates (separate from layer)
    | 'PATCH_REFERENCE_FLOOR' // previous floor outline for reference rendering
    | 'RESIZE'
    | 'DRAW_START'
    | 'CANCEL_DRAW'
    | 'FORCE_RENDER'
    | 'ESCAPE_KEY'
    | 'DELETE_KEY'
    | 'PAN_BY_KEY'
    | 'CONFIRM_DIMENSION_EDIT'   // main → worker: user confirmed new wall dimension
    | 'CONFIRM_HOLE_DIMENSION_EDIT' // main → worker: user confirmed new hole dimension
    | 'CONFIRM_DRAWING_LENGTH'
    | 'DROP_ITEM'  // main → worker: dropped natively on canvas
    | 'GRID_LINE_DELETE_BY_ID'   // main → worker: delete a grid line by id
    | 'DIMENSION_DELETE_BY_ID'  // main → worker: delete a dimension annotation by id
    | 'CONFIRM_DIMENSION_ANNOTATION_EDIT' // main → worker: user confirmed new dimension annotation length
    | 'UNDO_OVERLAY'   // main → worker: undo last grid-line / dimension action
    | 'REDO_OVERLAY'   // main → worker: redo last undone grid-line / dimension action
    | 'LOAD_OVERLAY_DATA'  // main → worker: load saved grid lines + dimensions from project
    | 'IMAGE_LOADED'
    | 'IMAGE_ERROR'
    // Camera Studio (Video Render)
    | 'ENTER_CAMERA_STUDIO'     // main → worker: enable camera path overlay mode
    | 'EXIT_CAMERA_STUDIO'      // main → worker: disable camera path overlay mode
    | 'CAMERA_PATH_UPDATE'          // main → worker: update lens paths to draw
    | 'CAMERA_INDICATOR_UPDATE'   // main → worker: fast camera indicator position update
    | 'FIT_TO_VIEW'             // main → worker: center plan in viewport
    | 'SET_PREVIEW_MODE';       // main → worker: 2D canvas is in docked-preview (small) — hide labels

// ─── Outbound (Worker → Main) ─────────────────────────────────────────────────
export type WorkerOutboundType =
    | 'COMMIT_WALL'         // replaces COMMIT_WALL_SEGMENT — triggered on pointerdown only
    | 'COMMIT_HOLE'
    | 'COMMIT_ITEM'
    | 'COMMIT_ITEM_MOVE'
    | 'COMMIT_PAN'
    | 'COMMIT_ZOOM'
    | 'COMMIT_VERTEX_MOVE'
    | 'COMMIT_LINE_MOVE'    // line/wall drag — moves both vertices together
    | 'SELECT_ENTITY'
    | 'SHOW_FLOATING_TOOLBAR'
    | 'CLEAR_SELECTION'
    | 'CANCEL_DRAW'         // right-click cancel signal to main thread
    | 'END_CHAIN'
    | 'DIMENSION_EDIT_REQUEST'   // user clicked a dimension label
    | 'DRAWING_DIMENSION_UPDATE' // drawing segment info for floating input
    | 'DRAWING_DIMENSION_CLEAR'  // drawing stopped, clear floating input
    | 'LOAD_IMAGE_URL'
    | 'HOLE_DIMENSION_EDIT_REQUEST'  // user clicked a hole dimension label
    | 'COMMIT_EXTERNAL_AREA'
    | 'COMMIT_EXTERNAL_AREA_MOVE'
    | 'COMMIT_HOLE_MOVE'
    | 'COMMIT_STRUCTURE'
    | 'COMMIT_STRUCTURE_MOVE'
    | 'COMMIT_HOLE_WALL_TRANSFER'
    | 'GRID_LINE_CONTEXT_MENU'     // worker → main: show context menu for grid line
    | 'GRID_LINE_DELETE'           // worker → main: grid line was deleted (from worker)
    | 'DIMENSION_TOOL_INPUT_UPDATE'  // worker → main: live dimension preview label during drawing
    | 'DIMENSION_TOOL_INPUT_CLEAR'  // worker → main: clear dimension preview label
    | 'DIMENSION_CONTEXT_MENU'     // worker → main: show context menu for dimension annotation
    | 'DIMENSION_ANNOTATION_EDIT_REQUEST'  // worker → main: user clicked dim label, show editable input
    | 'OVERLAY_ACTION_PUSHED'  // worker → main: overlay undo stack was pushed (for unified action ordering)
    | 'SYNC_OVERLAY_DATA'  // worker → main: sync grid lines + dimensions data for project save
    // Camera Studio (Video Render)
    | 'CAMERA_STUDIO_CLICK'     // worker → main: user clicked on canvas in camera studio mode
    | 'CAMERA_STUDIO_HOVER'    // worker → main: user moved cursor in camera studio mode
    // Grouping system
    | 'MULTI_SELECT_ENTITY'    // worker → main: Shift+click adds/removes entity from selection
    | 'COMMIT_GROUP_MOVE'      // worker → main: group drag completed
    | 'COMMIT_GROUP_ROTATE'    // worker → main: group rotation completed
    | 'COMMIT_MULTI_MOVE'      // worker → main: multi-selection drag completed
    | 'ENTER_GROUP_EDIT'       // worker → main: double-click on group
    | 'EXIT_GROUP_EDIT';       // worker → main: ESC/click-outside in group edit mode

// ─── Shared ───────────────────────────────────────────────────────────────────
export interface WorkerMessage {
    type: WorkerMessageType;
    payload?: any;
}

// ─── Init ─────────────────────────────────────────────────────────────────────
export interface InitPayload {
    canvas: OffscreenCanvas;
    width: number;
    height: number;
    resolution: number;
    theme: 'dark' | 'light';
    zoom?: number;
    panX?: number;
    panY?: number;
    defaultWallThickness?: number;
    defaultWallHeight?: number;
    defaultWallColor?: string;
    defaultWallAlignment?: 'center' | 'left' | 'right';
    editor2DMode?: 'draw' | 'presentation';
}

// ─── DOM Events ───────────────────────────────────────────────────────────────
export interface DomEventPayload {
    type: string;
    clientX: number;
    clientY: number;
    deltaY?: number;
    button?: number;
    pointerId?: number;
    shiftKey?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
    key?: string;       // keyboard key for digit forwarding
}

// ─── Dimension Edit Payloads ──────────────────────────────────────────────────
export interface DimensionEditRequestPayload {
    wallId: string;
    currentLengthMm: number;
    v0Id: string;
    v1Id: string;
    screenX: number;    // screen-space X for overlay positioning
    screenY: number;    // screen-space Y for overlay positioning
    wallAngle: number;  // degrees
}

export interface DrawingDimensionUpdatePayload {
    lengthMm: number;
    screenMidX: number;
    screenMidY: number;
    wallAngle: number;
    drawStartX: number;
    drawStartY: number;
    drawEndX: number;
    drawEndY: number;
}

export interface HoleDimensionEditRequestPayload {
    holeId: string;
    segmentType: 'start' | 'width' | 'end';
    currentLengthMm: number;
    wallId: string;
    wallAngle: number;
    screenX: number;
    screenY: number;
}

// ─── Delta Patches (Main → Worker) ───────────────────────────────────────────
/**
 * PatchFloorPayload: only the entities that actually changed.
 * The worker merges this into its local layer copy.
 * Geometry (computeJoins) is only rerun if lines/vertices changed.
 */
export interface PatchFloorPayload {
    lines?: Record<string, Line>;
    vertices?: Record<string, Vertex>;
    areas?: Record<string, Area>;
    externalAreas?: Record<string, ExternalArea>;
    holes?: Record<string, Hole>;
    items?: Record<string, Item>;
    structures?: Record<string, Structure>;
    groups?: Record<string, Group>;
    /** IDs of entities that were deleted in this mutation */
    removed?: {
        lines?: string[];
        vertices?: string[];
        areas?: string[];
        externalAreas?: string[];
        holes?: string[];
        items?: string[];
        structures?: string[];
        groups?: string[];
    };
    /** Previous floor's walls for grey reference outline rendering */
    referenceFloor?: {
        lines: Record<string, Line>;
        vertices: Record<string, Vertex>;
        externalAreas?: Record<string, ExternalArea>;
    } | null;
    /** Vertices from ALL other floors for cross-floor snapping */
    crossFloorVertices?: Vertex[];
}

/**
 * ReferenceFloorPayload: the previous floor's lines + vertices
 * for grey outline reference rendering. null clears the reference.
 */
export type ReferenceFloorPayload = {
    lines: Record<string, Line>;
    vertices: Record<string, Vertex>;
    externalAreas?: Record<string, ExternalArea>;
} | null;

/**
 * PatchUIPayload: lightweight tool/settings update.
 * Does NOT trigger a full renderAll — only renderOverlay where needed.
 */
export interface PatchUIPayload {
    tool?: string;
    selectedId?: string | null;
    selectedType?: string | null;
    gridVisible?: boolean;
    snapToGrid?: boolean;
    snapToVertex?: boolean;
    showDimensions?: boolean;
    theme?: 'dark' | 'light';
    unit?: string;
    zoom?: number;
    panX?: number;
    panY?: number;
    defaultWallThickness?: number;
    defaultWallHeight?: number;
    defaultWallColor?: string;
    defaultWallAlignment?: 'center' | 'left' | 'right';
    lineVisibility?: 'inline-only' | 'outline-only' | 'mid' | 'both' | 'none';
    areaVisibility?: 'area' | 'length-width';
    editor2DMode?: 'draw' | 'presentation';
    placementMode?: 'FLOOR' | 'CEILING';
    viewMode?: '2d' | '3d';
    previewItem?: any;
    previewHole?: any;
    previewStructure?: any;
    visibilitySettings?: {
        floor: boolean;
        ceiling: boolean;
        wall: boolean;
        furniture: boolean;
        dimensions: boolean;
        externalArea: boolean;
    };
    multiSelection?: Array<{ id: string; type: SelectionType }>;
    groupEditMode?: { active: boolean; groupId: string | null };
}

// ─── Legacy (kept for type compat — remove after full migration) ──────────────
export interface StateSyncPayload {
    layer: any;
    joins: any;
    ui: PatchUIPayload & {
        tool: string;
        selectedId: string | null;
        selectedType: string | null;
        gridVisible: boolean;
        snapToGrid: boolean;
        snapToVertex: boolean;
        showDimensions: boolean;
        zoom: number;
        panX: number;
        panY: number;
        theme: 'dark' | 'light';
        unit: string;
    };
}

// ─── Camera Studio (Video Render) ────────────────────────────────────────────

export interface CameraPathLens {
    id: string;
    type: 'STRAIGHT' | 'CURVED' | 'VERTICAL';
    points: Array<{ x: number; y: number }>;
    color: string;
    selected: boolean;
    startHeight?: number;
    endHeight?: number;
}

export interface CameraPathUpdatePayload {
    lenses: CameraPathLens[];
    cameraPosition?: { x: number; y: number };
    cameraRotation?: number;
    cameraFov?: number;
    cameraHeight?: number;
    draftPoints?: Array<{ x: number; y: number }>;
    draftMode?: 'STRAIGHT' | 'CURVED' | 'VERTICAL' | null;
}

export interface CameraStudioClickPayload {
    worldX: number;
    worldY: number;
    canvasX: number;
    canvasY: number;
    hitLensId?: string;
    hitHandleType?: 'start' | 'end' | 'control';
}

export interface CameraStudioHoverPayload {
    worldX: number;
    worldY: number;
}
