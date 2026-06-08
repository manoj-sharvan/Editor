/**
 * protocol.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Shared message types for the OffscreenCanvas render worker.
 *
 * ALL communication between main thread and render worker MUST go through
 * these types. Nothing else is allowed across the boundary.
 *
 * Main → Worker messages: WorkerInMessage
 * Worker → Main messages: WorkerOutMessage
 */

// ── Base envelope ─────────────────────────────────────────────────────────────

export interface WorkerMessage<T = unknown> {
    type: string;
    requestId?: string;
    payload: T;
}

// ═════════════════════════════════════════════════════════════════════════════
// MAIN → WORKER  (inputs)
// ═════════════════════════════════════════════════════════════════════════════

// ── INIT ─────────────────────────────────────────────────────────────────────

export interface InitPayload {
    canvas: OffscreenCanvas;
    dpr: number;
    size: { width: number; height: number };
    antialias: boolean;
}

// ── SCENE UPDATE ──────────────────────────────────────────────────────────────

export type SceneEntityType = 'wall' | 'item' | 'area' | 'externalArea' | 'structure' | 'customLight';

/** Material config sent to the worker (serializable snapshot) */
export interface WireMatConfig {
    color?: string;
    roughness?: number;
    metalness?: number;
    opacity?: number;
    transparent?: boolean;
    mapUrl?: string | null;
    repeatX?: number; // mm
    repeatY?: number; // mm
    rotation?: number; // degrees
    flipY?: boolean;
}

/** Hole data for wall openings */
export interface WireHole {
    id: string;
    offset: number;    // mm along centre-line (pre-converted from 0–1 ratio in SceneBridge)
    width: number;     // mm
    height: number;    // mm
    altitude: number;  // mm from floor
    thickness: number; // mm — wall thickness (used as door depth)
    type: 'door' | 'window';
    glbUrl: string | null; // null = no asset assigned (wall opening still cut)
    flipX: boolean;
    flipZ: boolean;
    materials?: Record<string, WireStructureMaterial>;
    isLock?: boolean;
}

/** A custom shape painted on a wall face — UV-space coords [0..wallW, 0..wallH] in mm */
export interface WireWallCustomShape {
    id: string;
    /** Perimeter points in wall UV-space: x = 0..wallLength mm, y = 0..height mm */
    points: { x: number; y: number }[];
    material?: WireMatConfig;
}

/** Wall entity sent to the worker */
export interface WireWall {
    id: string;
    type: 'wall';
    /** 8-element flat footprint [p0x,p0y, p1x,p1y, p2x,p2y, p3x,p3y] in mm */
    footprint: number[];
    height: number;    // mm
    thickness: number; // mm
    customHeight?: {
        left: number;
        center: number;
        right: number;
        centerX?: number; // mm from left edge
    } | null;
    holes: WireHole[];
    materialOuter?: WireMatConfig;
    materialInner?: WireMatConfig;
    /** Custom shape overlays painted on the outer (left) face */
    customOuterShapes?: WireWallCustomShape[];
    /** Custom shape overlays painted on the inner (right) face */
    customInnerShapes?: WireWallCustomShape[];
    visible: boolean;
    transparent?: boolean;
    layerAltitude?: number;
}

/** Item (furniture / fixture) entity */
export interface WireItem {
    id: string;
    type: 'item';
    glbUrl: string | null;
    position: [number, number, number]; // metres
    rotation: [number, number, number]; // radians
    scale: [number, number, number];    // flip only: [±1, 1, ±1]
    visible: boolean;
    isLock?: boolean;
    /** Physical dimensions in mm — used to scale the GLB to exact size */
    itemWidth: number; // mm (x)
    itemDepth: number; // mm (z)
    itemHeight: number; // mm (y)
    materials?: Record<string, WireItemMaterialOverride>;
    layerAltitude?: number;
}

/** Custom Light symbol entity */
export interface WireCustomLight {
    id: string;
    type: 'customLight';
    lightType: string;
    x: number;
    y: number;
    altitude: number; // mm
    rotationY: number; // radians
    tiltAngle: number; // degrees
    coneAngle: number; // degrees
    color: string;
    brightness: number;
    isOn: boolean;
    castShadow?: boolean;
    layerAltitude?: number;
}

/** Custom shape drawn on a floor or ceiling surface */
export interface WireCustomShape {
    id: string;
    /** Perimeter vertices in mm [x0,y0, x1,y1 …] */
    perimeter: number[];
    material?: WireMatConfig;
}

/** Paving pattern config for floor surfaces */
export interface WirePavingConfig {
    pattern: 'none' | 'grid' | 'brickwork' | 'stagger' | 'herringbone' | 'chevron';
    /** Gap width in mm (0 = no visible gap) */
    gapMm?: number;
    /** Hex gap/grout color */
    gapColor?: string;
}

/** Area (floor/ceiling slab) entity */
export interface WireArea {
    id: string;
    type: 'area' | 'externalArea';
    /** Perimeter vertices in mm [x0,y0, x1,y1 …] */
    perimeter: number[];
    floorThickness: number;     // mm
    ceilingThickness: number;   // mm
    roomHeight: number;         // mm
    visible: boolean;
    floorVisible?: boolean;
    ceilVisible?: boolean;
    floorMaterial?: any;
    ceilMaterial?: any;
    customFloorShapes?: WireCustomShape[];
    customCeilShapes?: WireCustomShape[];
    floorHoles?: number[][]; // Array of hole perimeters [x0,y0, x1,y1 ...] in mm
    ceilHoles?: number[][];
    layerAltitude?: number;
    showAllFloors?: boolean;
    /** Paving pattern config for the floor surface */
    floorPaving?: WirePavingConfig;
}

/** Structure material config */
export interface WireStructureMaterial {
    color?: string;
    roughness?: number;
    metalness?: number;
    opacity?: number;
    mapUrl?: string | null;
    repeatX?: number;   // mm
    repeatY?: number;   // mm
    rotation?: number;  // degrees
    flipY?: boolean;
}

/** StairFlight wire format */
export interface WireStairFlight {
    step_count: number;
    riser_height: number;   // mm
    tread_depth: number;    // mm
    has_landing?: boolean;
    landing_length?: number; // mm
}

/** Structure entity sent to the worker — all dimensions in mm */
export interface WireStructure {
    id: string;
    type: 'structure';
    structure_type: string;
    // Position in mm (scene X/Y)
    x: number;  // mm
    y: number;  // mm
    altitude: number;         // mm
    layerAltitude?: number;   // mm (layer base height, for multi-floor)
    rotation: number;         // radians (Y-axis)
    /** X-axis rotation (pitch) in radians — optional, from gizmo ROT_X */
    rotationX?: number;
    /** Z-axis rotation (roll) in radians — optional, from gizmo ROT_Z */
    rotationZ?: number;
    flipX?: boolean;
    flipZ?: boolean;
    // Dimensions mm
    width: number;
    depth: number;
    height: number;
    // Stair-specific
    stairType?: string;
    stairFlights?: WireStairFlight[];
    stairTurnDir?: string;
    stairBottomType?: string;
    customStairDef?: any;
    // Ramp
    slope?: number;
    runLength?: number; // mm
    // False ceiling
    dropHeight?: number;    // mm
    patternType?: string;
    // Materials keyed by part name
    materials?: Record<string, WireStructureMaterial>;
    visible: boolean;
}

// ── MATERIAL EDITOR TYPES ────────────────────────────────────────────────────

export interface WireTextureThumbnail {
    dataUrl: string | null;   // 128×128 JPEG data URL from OffscreenCanvas
    repeatX: number;
    repeatY: number;
    flipY: boolean;
}

export interface WireMasterMaterial {
    name: string;
    color: string;           // hex string
    metalness: number;
    roughness: number;
    emissive: string;
    opacity: number;
    transparent: boolean;
    map: WireTextureThumbnail | null;
    normalMap: WireTextureThumbnail | null;
    roughnessMap: WireTextureThumbnail | null;
    metalnessMap: WireTextureThumbnail | null;
    aoMap: WireTextureThumbnail | null;
    displacementMap: WireTextureThumbnail | null;
    emissiveMap: WireTextureThumbnail | null;
}

export type WireMasterMaterialsMap = Record<string, WireMasterMaterial>;

export interface WireItemMaterialOverride {
    color?: string;
    roughness?: number;
    metalness?: number;
    opacity?: number;
    isColorEdited?: boolean;
    mapUrl?: string | null;
    normalUrl?: string | null;
    roughnessUrl?: string | null;
    metalnessUrl?: string | null;
    aoUrl?: string | null;
    emissionUrl?: string | null;
    displacementUrl?: string | null;
    repeat?: [number, number];
    rotation?: number;
    flipY?: boolean;
}

/** Partial update — only the changed fields */
export interface WireEntityUpdate {
    id: string;
    changes: Partial<WireWall> | Partial<WireItem> | Partial<WireArea> | Partial<WireStructure> | Partial<WireCustomLight>;
}

export interface SceneUpdatePayload {
    adds?: Array<WireWall | WireItem | WireArea | WireStructure | WireCustomLight>;
    updates?: WireEntityUpdate[];
    removes?: string[];   // ids
    /** Whole-scene transparency toggle */
    wallTransparency?: boolean;
    /** Whether to clear all existing entities before applying adds */
    clearAll?: boolean;
    /** List of entity IDs that belong to the active layer (for filtering interactions) */
    activeEntityIds?: string[];
}

// ── CAMERA UPDATE ─────────────────────────────────────────────────────────────

export type InteractionMode3D = 'EDIT' | 'WALK' | 'PANORAMA' | 'RENDER';
export type CameraType = 'PERSPECTIVE' | 'WALK' | 'TOP';

export interface CameraUpdatePayload {
    position?: [number, number, number];
    target?: [number, number, number];
    fov?: number;
    mode?: InteractionMode3D;
    cameraType?: CameraType;       // view configuration type (PERSPECTIVE / WALK / TOP)
    clipping?: number;             // near clip distance in mm
    tilt?: number;                 // vertical angle in degrees (UI panel)
    correction?: boolean;          // 2-point perspective lens shift
    height?: number;               // camera altitude in mm (UI panel)
}

// ── LIGHTING UPDATE ───────────────────────────────────────────────────────────

export interface AssetLightMetaWire {
    id: string;
    x: number;
    y: number;
    z: number;
}

export interface LightingUpdatePayload {
    mode?: InteractionMode3D;
    lightingMode?: 'day' | 'night';
    theme?: 'light' | 'dark';
    quality?: 'LOW' | 'HIGH';
    performanceMode?: 'LOW' | 'BALANCED' | 'HIGH';
    assetLightMetas?: AssetLightMetaWire[];
    sunAzimuth?: number;
    sunAltitude?: number;
    nightLightOn?: boolean;
    assetLightIntensity?: number;
    assetLightTemperature?: number;
    envUrl?: string;
    envEnabled?: boolean;
    envBackground?: boolean;
    realisticLightPreview?: boolean;
}

// ── ASSET LOAD ────────────────────────────────────────────────────────────────

export interface AssetLoadPayload {
    id: string;
    url: string;
    draco?: boolean;
}

// ── PLACEMENT (Main → Worker) ──────────────────────────────────────────────────

/**
 * Activate / deactivate / change the placement ghost.
 * mode=null  → deactivate
 */
export interface PlacementModePayload {
    mode: 'item' | 'hole' | 'structure' | 'customLight' | null;
    glbUrl?: string | null;
    width?: number;           // mm
    depth?: number;           // mm
    height?: number;          // mm
    altitude?: number;        // mm  (item/structure altitude)
    holeType?: 'door' | 'window';
    structure_type?: string;
    lightType?: string;
    layerAltitude?: number;   // mm  (layer base height)
    // Stair-specific (for correct multi-flight wall snap footprint)
    stairType?: string;
    stairFlights?: Array<{ step_count: number; riser_height: number; tread_depth: number; landing_length?: number }>;
    stairTurnDir?: string;
}

/**
 * Move the placement ghost to the current cursor position.
 * Sent on every POINTER_MOVE when a placement tool is active.
 */
export interface PlacementMovePayload {
    x: number;           // canvas-relative cursor X
    y: number;           // canvas-relative cursor Y
    canvasWidth: number;
    canvasHeight: number;
    canvasLeft: number;
    canvasTop: number;
}

// ── PLACEMENT (Worker → Main) ──────────────────────────────────────────────────

/**
 * Worker emits this after the user commits a placement (click).
 * Main thread calls addItem / addHole / addStructure.
 */
export interface PlacementResultPayload {
    mode: 'item' | 'hole' | 'structure' | 'customLight';
    /** World X in mm (= 2D plan x) */
    x: number;
    /** World Y (depth) in mm (= 2D plan y) */
    y: number;
    /** Rotation in radians */
    rotation: number;
    /** Altitude in mm */
    altitude: number;
    /** For holes: the wall id to attach to */
    wallId?: string;
    /** For holes: distance in mm along wall centre-line from vertex[0] */
    offset?: number;
}

// ── RENDER CONTROL ────────────────────────────────────────────────────────────

export interface RenderControlPayload {
    action: 'start' | 'stop' | 'resize' | 'preview' | 'screenshot' | 'render_data';
    size?: { width: number; height: number };
    dpr?: number;
    renderParams?: {
        width: number;
        height: number;
        aspectRatio: number;
        clearAreaPercentage?: number;
    };
}

// ── INPUT EVENTS ──────────────────────────────────────────────────────────────

export type InputEventType =
    | 'POINTER_MOVE'
    | 'POINTER_DOWN'
    | 'POINTER_UP'
    | 'CLICK'
    | 'CONTEXT_MENU'
    | 'WHEEL'
    | 'KEY_DOWN'
    | 'KEY_UP'
    | 'GIZMO_DRAG_START'   // item selected → start gizmo drag
    | 'GIZMO_DRAG'         // ongoing gizmo drag (move / rotate)
    | 'GIZMO_DRAG_END';    // pointer released — commit transform to store


export interface InputEventPayload {
    eventType: InputEventType;
    x?: number;           // clientX
    y?: number;           // clientY
    button?: number;      // which button triggered the event (unreliable on MOVE)
    buttons?: number;     // bitmask of ALL currently pressed buttons (1=left, 2=right, 4=middle)
    ctrlKey?: boolean;
    metaKey?: boolean;
    shiftKey?: boolean;
    deltaY?: number;      // wheel
    key?: string;
    canvasWidth?: number;
    canvasHeight?: number;
    canvasLeft?: number;
    canvasTop?: number;
    /** Gizmo-specific fields */
    gizmoItemId?: string;           // id of item or light being dragged
    gizmoMode?: 'translate' | 'rotate'; // current mode
    /** Axis constraint for the current gizmo op.
     *  Translate: 'X' | 'Z' | 'XZ' | 'Y' | 'FREE'
     *  Rotate:    'ROT_X' | 'ROT_Y' | 'ROT_Z' | 'ROT_FREE'
     */
    gizmoAxis?: 'X' | 'Z' | 'XZ' | 'Y' | 'FREE' | 'ROT_X' | 'ROT_Y' | 'ROT_Z' | 'ROT_FREE';
}

// ── CAMERA STUDIO (Video Render) ─────────────────────────────────────────────

export interface CameraStudioUpdatePayload {
    position: [number, number, number];
    lookAt: [number, number, number];
    fov: number;
    isPlayback?: boolean;
}

export interface SelectionUpdatePayload {
    selectedId: string | null;
    selectedType: string | null;
    multiSelection: Array<{ id: string; type: string | null }>;
    highlightEntities: Array<{ id: string; type: string }>;
    groupX?: number;
    groupY?: number;
    groupAltitude?: number;
    groupRotation?: number;
    groupChildren?: Array<{
        id: string;
        type: 'item' | 'structure';
        offsetX: number;
        offsetY: number;
        originalRotation: number;
    }>;
}

// ── DISCRIMINATED UNION (Main → Worker) ──────────────────────────────────────

export type WorkerInMessage =
    | { type: 'INIT'; payload: InitPayload }
    | { type: 'SCENE_UPDATE'; payload: SceneUpdatePayload }
    | { type: 'CAMERA_UPDATE'; payload: CameraUpdatePayload }
    | { type: 'LIGHTING_UPDATE'; payload: LightingUpdatePayload }
    | { type: 'ASSET_LOAD'; payload: AssetLoadPayload }
    | { type: 'RENDER_CONTROL'; payload: RenderControlPayload }
    | { type: 'INPUT_EVENT'; payload: InputEventPayload }
    | { type: 'PLACEMENT_MODE'; payload: PlacementModePayload }
    | { type: 'PLACEMENT_MOVE'; payload: PlacementMovePayload }
    | { type: 'PLACEMENT_ROTATE'; payload: { deltaRad: number } }
    | { type: 'PLACEMENT_COMMIT'; payload: Record<string, never> }
    | { type: 'PLACEMENT_CANCEL'; payload: Record<string, never> }
    | { type: 'ENTER_MATERIAL_EDITOR'; payload: EnterMaterialEditorPayload }
    | { type: 'MATERIAL_OVERRIDE'; payload: MaterialOverridePayload }
    | { type: 'COMMIT_MATERIAL_EDIT'; payload: CommitMaterialEditPayload }
    | { type: 'EXIT_MATERIAL_EDITOR'; payload: ExitMaterialEditorPayload }
    | { type: 'HIGHLIGHT_MESH'; payload: HighlightMeshPayload }
    | { type: 'ENTER_CAMERA_STUDIO'; payload: Record<string, never> }
    | { type: 'EXIT_CAMERA_STUDIO'; payload: Record<string, never> }
    | { type: 'CAMERA_STUDIO_UPDATE'; payload: CameraStudioUpdatePayload }
    | { type: 'SELECTION_UPDATE'; payload: SelectionUpdatePayload }
    ;

// ── MATERIAL EDITOR INBOUND PAYLOADS ─────────────────────────────────────────

export interface EnterMaterialEditorPayload { entityId: string; entityType: 'item' | 'hole' | 'structure' }
export interface MaterialOverridePayload { meshName: string; override: WireItemMaterialOverride }
export interface CommitMaterialEditPayload { entityId: string; entityType: 'item' | 'hole' | 'structure'; overrides: Record<string, WireItemMaterialOverride> }
export interface ExitMaterialEditorPayload { }
export interface HighlightMeshPayload { meshName: string | null }

// ═════════════════════════════════════════════════════════════════════════════
// WORKER → MAIN  (outputs)
// ═════════════════════════════════════════════════════════════════════════════

export interface ReadyPayload {
    version: string;
}

export interface RaycastHitPayload {
    wallId: string | null;
    holeId: string | null;   // door / window GLB that was clicked
    itemId: string | null;
    structureId?: string | null;
    customLightId?: string | null;
    /** Area (floor / ceiling slab) that was clicked */
    areaId?: string;
    /** true = floor face, false = ceiling face */
    isFloor?: boolean;
    point: [number, number, number];
    faceNormal: [number, number, number] | null;
    faceGroup?: number;
    screenX: number;
    screenY: number;
    ctrlKey: boolean;
    shiftKey: boolean;
    isClick: boolean;
    /** Wall, hole, item, or area face center for property panel positioning */
    wallFaceCenter?: [number, number]; // screen coords
}

export interface CameraSyncPayload {
    position: [number, number, number];
    target: [number, number, number];
    fov: number;
    rotationY: number;
}

export interface ErrorPayload {
    message: string;
    context?: string;
}

export interface AssetLoadedPayload {
    id: string;
    url: string;
}

/** Worker → Main: item was moved/rotated by the gizmo. Main thread commits to sceneStore. */
export interface ItemTransformPayload {
    itemId: string;
    position: [number, number, number]; // metres
    rotationY: number;                  // radians (Y-axis, backward compat)
    /** Full rotation [rx, ry, rz] in radians — present when X or Z rotation is used */
    rotation?: [number, number, number];
    /** Position delta from drag origin [dx, dy, dz] in metres */
    delta?: [number, number, number];
    isDragging: boolean;                // true = preview, false = final commit
    /** Wall-snap info */
    wallSnapped: boolean;
    walls: Array<{ wallId: string; dist: number }>; // nearby walls for snap indicator
    /** Wall the item is mounted to after snap (null when off-wall). */
    parentWallId?: string | null;
    /** Side of the wall the item is mounted on (null when off-wall). */
    parentWallSide?: 'inner' | 'outer' | null;
}

export interface StructureTransformPayload {
    structureId: string;
    x: number;          // mm
    y: number;          // mm
    altitude: number;   // mm
    rotation: number;   // degrees
    /** Full rotation [rx, ry, rz] in radians — present when X or Z rotation is used */
    rotation_full?: [number, number, number];
    isDragging: boolean;
}

export interface CustomLightTransformPayload {
    lightId: string;
    x: number;          // mm
    y: number;          // mm
    altitude: number;   // mm
    rotationY: number;  // radians
    isDragging: boolean;
}

export interface GroupTransformPayload {
    groupId: string;
    x: number;          // mm
    y: number;          // mm
    altitude: number;   // mm
    rotation: number;   // radians (negated)
    isDragging: boolean;
}

export interface ScreenshotPayload {
    imageData: Uint8ClampedArray;
    width: number;
    height: number;
}

export interface RenderDataPayload {
    camera: {
        position: [number, number, number];
        rotation: [number, number, number];
        target: [number, number, number];
        fov: number;
        near: number;
        far: number;
    };
    lighting: {
        timeOfDay: 'day' | 'night';
        sunAzimuth: number;
        sunAltitude: number;
        nightLightOn: boolean;
    };
}


// ── MATERIAL EDITOR OUTBOUND PAYLOADS ────────────────────────────────────────

export interface MaterialEditorReadyPayload { masterMaterials: WireMasterMaterialsMap }
export interface MaterialEditorClosedPayload { }

export type WorkerOutMessage =
    | { type: 'READY'; payload: ReadyPayload }
    | { type: 'RAYCAST_HIT'; payload: RaycastHitPayload }
    | { type: 'CAMERA_SYNC'; payload: CameraSyncPayload }
    | { type: 'ASSET_LOADED'; payload: AssetLoadedPayload }
    | { type: 'ITEM_TRANSFORM'; payload: ItemTransformPayload }
    | { type: 'SELECT_ENTITY'; payload: { id: string; type: string; faceIndex?: number } }
    | { type: 'CLEAR_SELECTION'; payload: Record<string, never> }
    | { type: 'ERROR'; payload: ErrorPayload }
    | { type: 'SCREENSHOT_READY'; payload: ScreenshotPayload }
    | { type: 'COMPILING_START'; payload: Record<string, never> }
    | { type: 'COMPILING_END'; payload: Record<string, never> }
    | { type: 'RENDER_DATA_READY'; payload: RenderDataPayload }
    | { type: 'STRUCTURE_TRANSFORM'; payload: StructureTransformPayload }
    | { type: 'PLACEMENT_RESULT'; payload: PlacementResultPayload }
    | { type: 'MATERIAL_EDITOR_READY'; payload: MaterialEditorReadyPayload }
    | { type: 'MATERIAL_EDITOR_CLOSED'; payload: MaterialEditorClosedPayload }
    | { type: 'CAMERA_STUDIO_SCREENSHOT'; payload: ScreenshotPayload }
    | { type: 'CUSTOM_LIGHT_TRANSFORM'; payload: CustomLightTransformPayload }
    | { type: 'GROUP_TRANSFORM'; payload: GroupTransformPayload };

