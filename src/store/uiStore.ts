import { create } from 'zustand';
import { type Unit } from '../core/utils/units';
import type { AssetLightMetaWire as AssetLightMeta, CameraType } from '../renderer/3d/worker/protocol';
export type { AssetLightMeta, CameraType };
import { BASE_ZOOM, MIN_INTERNAL_ZOOM, MAX_INTERNAL_ZOOM } from '../core/utils/zoomScale';
import type { CameraStudioState, AuthoringMode, CameraState, Lens, Point2D } from '../features/video-render/types/cameraTypes';
import { INITIAL_CAMERA_STUDIO_STATE } from '../features/video-render/types/cameraTypes';

export type Tool2D = 'select' | 'wall' | 'area' | 'external_area' | 'door' | 'window' | 'item' | 'structure' | 'custom_stair' | 'customLight' | 'measure' | 'gridLine' | 'dimension' | 'pan' | 'erase';
export type SelectionType = 'vertex' | 'wall' | 'area' | 'external_area' | 'item' | 'structure' | 'customLight' | 'face' | 'hole' | 'group' | null;
export type ThemeMode = 'dark' | 'light';
export type InteractionMode3D = 'EDIT' | 'WALK' | 'PANORAMA' | 'RENDER';
export type PerformanceMode = 'LOW' | 'BALANCED' | 'HIGH';
export type PlacementMode = 'FLOOR' | 'CEILING';
export type Editor2DMode = 'draw' | 'presentation';
export type FloatingToolbarType = 'wall' | 'floor' | 'area' | 'item' | 'structure' | 'hole' | 'group' | 'external_area' | 'multi_selection' | null;
export type EditorDialogType = 'wall_editor' | 'floor_editor' | 'ceiling_editor' | 'material_editor' | 'structure_editor' | 'replace_model' | 'external_area_editor' | 'mirror_popup' | null;
export type SaveStatus = 'SAVED' | 'DIRTY' | 'SAVING' | 'ERROR';

export interface RenderLoaderState {
    loading: boolean;
    type: 'REALISTIC' | 'AI';
    step: 'SCREENSHOT' | 'RENDER' | 'AI_RENDER';
}

export interface EditorDialogState {
    type: EditorDialogType;
    entityId: string | null;
    side: 'inner' | 'outer' | null;
}

export interface VisibilitySettings {
    floor: boolean;
    ceiling: boolean;
    wall: boolean;
    furniture: boolean;
    dimensions: boolean;
    externalArea: boolean;
}

export interface Cooldowns {
    screenshot: number; // seconds remaining
    draft: number;      // seconds remaining
}

interface UIStore {
    viewMode: '2d' | '3d';
    interactionMode3D: InteractionMode3D;
    performanceMode: PerformanceMode;
    theme: ThemeMode;
    lightingMode: 'day' | 'night';
    _savedLightingMode: 'day' | 'night' | null;
    unit: Unit;
    tool: Tool2D;
    selectedId: string | null;
    selectedType: SelectionType;
    selectedFace: 'left' | 'right' | null;
    gridVisible: boolean;
    snapToGrid: boolean;
    snapToVertex: boolean;
    showDimensions: boolean;
    zoom: number;
    panX: number;
    panY: number;
    realisticLightPreview: boolean;

    defaultWallThickness: number;
    defaultWallHeight: number;
    defaultWallColor: string;
    defaultWallAlignment: 'center' | 'left' | 'right';

    wallTransparency: boolean;
    hideCeilingFromAbove: boolean;
    showFloorList: boolean;
    rightPanelOpen: boolean;
    leftPanelOpen: boolean;
    previewExpanded: boolean;
    previewHeight: number;
    previewWidth: number;

    previewHole: {
        wallId: string | null;
        offset: number;
        valid: boolean;
        type: 'door' | 'window' | 'sliding' | 'opening';
        width: number;
        height: number;
        thickness: number;
        angle: number;
        wallLen: number;
        assetId?: string;
        name?: string;
        asset_urls?: {
            SVG_URL?: string | null;
            GLB_File_URL: string | null;
            thumbnail_url?: string | null;
        };
        altitude?: number;
    } | null;

    activePopoverId: string | null;
    isDraggingModel: boolean;

    previewItem: {
        x: number;
        y: number;
        rotation: number;
        width: number;
        depth: number;
        height: number;
        altitude: number;
        mounting_type?: string;
        assetId?: string;
        name?: string;
        valid: boolean;
        asset_urls?: {
            SVG_URL?: string | null;
            GLB_File_URL: string | null;
            thumbnail_url?: string | null;
        },
        slug: string;
    } | null;

    previewStructure: {
        x: number;
        y: number;
        rotation: number;
        width: number;
        depth: number;
        height: number;
        altitude: number;
        structure_type: string;
        stair_subtype?: string;
        properties?: any;
        valid: boolean;
    } | null;

    previewCustomLight: {
        x: number;
        y: number;
        altitude: number;
        lightType: string;
    } | null;

    // Asset Light metadata (serializable, no THREE objects)
    assetLightMetas: AssetLightMeta[];

    placementMode: PlacementMode;
    visibilitySettings: VisibilitySettings;

    lineVisibility: 'inline-only' | 'outline-only' | 'mid' | 'both' | 'none';
    areaVisibility: 'area' | 'length-width';
    editor2DMode: Editor2DMode;

    // Floating toolbar state
    floatingToolbar: {
        type: FloatingToolbarType;
        position: { x: number; y: number } | null;
        entityId: string | null;
    };

    // Multi-selection state (for grouping)
    multiSelection: Array<{ id: string; type: SelectionType }>;
    groupEditMode: { active: boolean; groupId: string | null };

    // Camera properties (UI panel controls)
    cameraFOV: number;
    cameraClipping: number;
    cameraHeight: number;
    cameraTilt: number;
    cameraProjection: 'perspective' | 'orthogonal';
    cameraCorrection: boolean;
    // Render mode camera type selection (PERSPECTIVE / WALK / TOP)
    renderCameraType: CameraType;

    setCameraFOV: (v: number) => void;
    setCameraClipping: (v: number) => void;
    setCameraHeight: (v: number) => void;
    setCameraTilt: (v: number) => void;
    setCameraProjection: (v: 'perspective' | 'orthogonal') => void;
    setCameraCorrection: (v: boolean) => void;
    setRenderCameraType: (v: CameraType) => void;

    // Advanced Lighting & Render Settings
    sunAzimuth: number;    // 0 to 360 degrees
    sunAltitude: number;   // 0 to 90 degrees
    nightLightOn: boolean;
    renderAspectRatio: '16:9' | '4:3' | '3:4' | '1:1';
    renderResolution: 'Draft' | '1K' | '2K' | '4K' | '8K';
    // Artificial light settings
    assetLightIntensity: number;   // 0 to 2
    assetLightTemperature: number; // Kelvin (2000 to 7500)
    envUrl: string;
    envEnabled: boolean;
    envBackground: boolean;

    setSunAzimuth: (v: number) => void;
    setSunAltitude: (v: number) => void;
    setNightLightOn: (v: boolean) => void;
    setAssetLightIntensity: (v: number) => void;
    setAssetLightTemperature: (v: number) => void;
    setRenderAspectRatio: (v: '16:9' | '4:3' | '3:4' | '1:1') => void;
    setRenderResolution: (v: 'Draft' | '1K' | '2K' | '4K' | '8K') => void;
    setEnvUrl: (v: string) => void;
    setEnvEnabled: (v: boolean) => void;
    setEnvBackground: (v: boolean) => void;

    // Editor dialog state
    editorDialog: EditorDialogState;

    // Project saving state
    saveStatus: SaveStatus;
    setSaveStatus: (v: SaveStatus) => void;

    // 3D Scene intensive tasks (Shader compilation, heavy sync)
    is3DSyncing: boolean;
    set3DSyncing: (v: boolean) => void;

    // Render Loader state
    renderLoader: RenderLoaderState;
    setRenderLoader: (v: Partial<RenderLoaderState>) => void;
    lightingDebug: {
        edit: { ambientIntensity: number; dir1Intensity: number; dir2Intensity: number; };
        real: {
            sunIntensity: number; sunColor: string;
            hemiSkyColor: string; hemiGroundColor: string; hemiIntensity: number;
            ambientColor: string; ambientIntensity: number;
            exposure: number; fogColor: string; fogNear: number; fogFar: number;
        };
    };
    setLightingDebug: (path: string, value: any) => void;

    // Actions
    setViewMode: (m: '2d' | '3d') => void;
    setInteractionMode3D: (m: InteractionMode3D) => void;
    setPerformanceMode: (m: PerformanceMode) => void;
    setTheme: (t: ThemeMode) => void;
    toggleTheme: () => void;
    toggleLightingMode: () => void;
    setUnit: (u: Unit) => void;
    setTool: (t: Tool2D) => void;
    select: (type: SelectionType, id: string | null) => void;
    selectFace: (id: string | null, face: 'left' | 'right' | null) => void;
    clearSelection: () => void;
    toggleGrid: () => void;
    toggleSnapGrid: () => void;
    toggleSnapVertex: () => void;
    toggleDimensions: () => void;
    toggleWallTransparency: () => void;
    toggleCeilingHideFromAbove: () => void;
    toggleFloorList: () => void;
    toggleRightPanel: () => void;
    toggleLeftPanel: () => void;
    togglePreviewExpanded: () => void;
    setPreviewHeight: (h: number) => void;
    setPreviewWidth: (w: number) => void;
    setZoom: (z: number) => void;
    setRealisticLightPreview: (enabled: boolean) => void;
    setPan: (x: number, y: number) => void;
    setDefaultWallThickness: (v: number) => void;
    setDefaultWallHeight: (v: number) => void;
    setDefaultWallColor: (v: string) => void;
    setDefaultWallAlignment: (v: 'center' | 'left' | 'right') => void;
    setPreviewHole: (p: UIStore['previewHole']) => void;
    setActivePopoverId: (id: string | null) => void;
    setIsDraggingModel: (v: boolean) => void;
    setPreviewItem: (p: UIStore['previewItem']) => void;
    setPreviewItemAndTool: (p: UIStore['previewItem']) => void;
    setPreviewStructure: (p: UIStore['previewStructure']) => void;
    setPreviewStructureAndTool: (structureType: string, stairSubtype?: string) => void;
    setPreviewCustomLight: (p: UIStore['previewCustomLight']) => void;
    setPreviewCustomLightAndTool: (lightType: string) => void;
    setAssetLightMetas: (metas: AssetLightMeta[]) => void;
    setLineVisibility: (v: UIStore['lineVisibility']) => void;
    setAreaVisibility: (v: UIStore['areaVisibility']) => void;
    setPlacementMode: (m: PlacementMode) => void;
    toggleVisibility: (key: keyof VisibilitySettings) => void;
    setEditor2DMode: (m: Editor2DMode) => void;
    showFloatingToolbar: (type: FloatingToolbarType, entityId: string | null, position: { x: number; y: number } | null) => void;
    hideFloatingToolbar: () => void;

    // Multi-selection / Group edit mode actions
    addToSelection: (type: SelectionType, id: string) => void;
    removeFromSelection: (id: string) => void;
    clearMultiSelection: () => void;
    enterGroupEditMode: (groupId: string) => void;
    exitGroupEditMode: () => void;
    openEditorDialog: (type: UIStore['editorDialog']['type'], entityId: string, side?: 'inner' | 'outer') => void;
    closeEditorDialog: () => void;

    // Replace model panel state (floating, not an editor dialog)
    replaceModelPanel: { open: boolean; holeId: string | null };
    openReplaceModelPanel: (holeId: string) => void;
    closeReplaceModelPanel: () => void;

    // Material editor closing transition state
    materialEditorClosing: boolean;
    setMaterialEditorClosing: (v: boolean) => void;

    // Camera Studio (Video Render)
    isCameraStudioOpen: boolean;
    cameraStudio: CameraStudioState;
    enterCameraStudio: () => void;
    exitCameraStudio: () => void;
    setCameraStudioLenses: (lenses: Lens[]) => void;
    setCameraStudioAuthoringMode: (mode: AuthoringMode) => void;
    setCameraStudioSelectedLens: (id: string | null) => void;
    setCameraStudioTime: (t: number) => void;
    setCameraStudioCameraState: (state: CameraState | null) => void;
    setCameraStudioPlaying: (v: boolean) => void;
    setCameraStudioLooping: (v: boolean) => void;
    setCameraStudioExporting: (v: boolean) => void;
    setCameraStudioDraft: (points: Point2D[], mode: AuthoringMode) => void;
    setCameraStudioLeftPanel: (open: boolean) => void;
    setCameraStudioRightPanel: (open: boolean) => void;
    setCameraStudioPreviewOpen: (open: boolean) => void;

    // Cooldowns
    cooldowns: Cooldowns;
    startCooldown: (type: 'screenshot' | 'draft', onComplete?: () => void) => void;
}

/**
 * Returns default dimensions (in MM) for each structure type.
 * Existing project stores in CM; updated editor uses MM (×10).
 */
function getStructureDefaults(type: string, _subtype?: string) {
    switch (type) {
        case 'squarecolumn': return { width: 500, depth: 500, height: 3048, altitude: 0 };
        case 'circlecolumn': return { width: 400, depth: 500, height: 3048, altitude: 0 };
        case 'beam': return { width: 3000, depth: 200, height: 200, altitude: 2700 };
        case 'sunshade': return { width: 2000, depth: 400, height: 50, altitude: 2090.928 }; // 6.86 ft
        case 'staircase': return { width: 1000, depth: 2000, height: 3048, altitude: 0 };
        case 'step': return { width: 1000, depth: 1000, height: 750, altitude: 0 };
        case 'ramp': return { width: 1000, depth: 2000, height: 500, altitude: 0 };
        case 'falseceiling': return { width: 2000, depth: 2000, height: 100, altitude: 2900 };
        case 'flooropening': return { width: 1000, depth: 1000, height: 100, altitude: 0 };
        case 'flue': return { width: 500, depth: 500, height: 3048, altitude: 0 };
        default: return { width: 500, depth: 500, height: 3048, altitude: 0 };
    }
}

export const useUIStore = create<UIStore>((set) => ({
    viewMode: '2d',
    lightingDebug: {
        edit: { ambientIntensity: 0.7, dir1Intensity: 1.0, dir2Intensity: 0.6 },
        real: {
            sunIntensity: 5.0, sunColor: '#fff1d6', hemiSkyColor: '#cae9ff', hemiGroundColor: '#444455',
            hemiIntensity: 0.25, ambientColor: '#ffffff', ambientIntensity: 0.4, exposure: 0.95,
            fogColor: '#d0d0d0', fogNear: 20, fogFar: 55
        }
    },
    setLightingDebug: (path, value) => set((s) => {
        const parts = path.split('.');
        const next = JSON.parse(JSON.stringify(s.lightingDebug));
        let curr = next;
        for (let i = 0; i < parts.length - 1; i++) {
            if (!curr[parts[i]]) curr[parts[i]] = {};
            curr = curr[parts[i]];
        }
        curr[parts[parts.length - 1]] = value;
        return { lightingDebug: next };
    }),
    interactionMode3D: 'EDIT',
    performanceMode: 'BALANCED',
    theme: 'light',
    lightingMode: 'day',
    _savedLightingMode: null,
    unit: 'ft',
    tool: 'select',
    selectedId: null,
    selectedType: null,
    selectedFace: null,
    gridVisible: true,
    snapToGrid: true,
    snapToVertex: true,
    showDimensions: true,
    placementMode: 'FLOOR',
    visibilitySettings: {
        floor: true,
        ceiling: true,
        wall: true,
        furniture: true,
        dimensions: true,
        externalArea: true,
    },
    lineVisibility: 'both',
    areaVisibility: 'area',
    editor2DMode: 'draw',
    floatingToolbar: {
        type: null,
        position: null,
        entityId: null,
    },
    multiSelection: [],
    groupEditMode: { active: false, groupId: null },
    editorDialog: {
        type: null,
        entityId: null,
        side: null,
    },
    zoom: BASE_ZOOM,
    panX: 0,
    panY: 0,
    defaultWallThickness: 228.6,
    defaultWallHeight: 3048,
    defaultWallColor: '#b0bec5',
    defaultWallAlignment: 'center',
    wallTransparency: false,
    hideCeilingFromAbove: true,
    showFloorList: true,
    rightPanelOpen: false,
    leftPanelOpen: true,
    previewExpanded: true,
    previewHeight: 260,
    previewWidth: 290,
    previewHole: null,
    previewItem: null,
    previewStructure: null,
    previewCustomLight: null,
    activePopoverId: null,
    isDraggingModel: false,
    assetLightMetas: [],
    cameraFOV: 60,
    cameraClipping: 100,
    cameraHeight: 2808,
    cameraTilt: 10,
    cameraProjection: 'perspective',
    cameraCorrection: false,
    renderCameraType: 'PERSPECTIVE',

    sunAzimuth: 225,
    sunAltitude: 45,
    nightLightOn: true,
    assetLightIntensity: 1.0,
    assetLightTemperature: 3000,
    renderAspectRatio: '16:9',
    renderResolution: 'Draft',
    envUrl: '',
    envEnabled: false,
    envBackground: false,
    realisticLightPreview: false,
    saveStatus: 'SAVED',
    renderLoader: {
        loading: false,
        type: 'REALISTIC',
        step: 'SCREENSHOT'
    },

    setCameraFOV: (v) => set({ cameraFOV: v }),
    setCameraClipping: (v) => set({ cameraClipping: v }),
    setCameraHeight: (v) => set({ cameraHeight: v }),
    setCameraTilt: (v) => set({ cameraTilt: v }),
    setCameraProjection: (v) => set({ cameraProjection: v }),
    setCameraCorrection: (v) => set({ cameraCorrection: v }),
    setRenderCameraType: (v) => set({ renderCameraType: v }),

    setSunAzimuth: (v) => set({ sunAzimuth: v }),
    setSunAltitude: (v) => set({ sunAltitude: v }),
    setNightLightOn: (v) => set({ nightLightOn: v }),
    setAssetLightIntensity: (v) => set({ assetLightIntensity: v }),
    setAssetLightTemperature: (v) => set({ assetLightTemperature: v }),
    setRenderAspectRatio: (v) => set({ renderAspectRatio: v }),
    setRenderResolution: (v) => set({ renderResolution: v }),
    setEnvUrl: (v) => set({ envUrl: v }),
    setEnvEnabled: (v) => set({ envEnabled: v }),
    setEnvBackground: (v) => set({ envBackground: v }),

    setViewMode: (m) => set({ viewMode: m }),
    setInteractionMode3D: (m) => set((s) => {
        if (m === 'WALK' && s.interactionMode3D !== 'WALK') {
            return { interactionMode3D: m, cameraHeight: 1720, cameraFOV: 65, cameraTilt: 0 };
        }
        return { interactionMode3D: m };
    }),
    setPerformanceMode: (m) => set({ performanceMode: m }),
    setTheme: (t) => set({ theme: t }),
    toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
    toggleLightingMode: () => set((s) => ({ lightingMode: s.lightingMode === 'day' ? 'night' : 'day' })),
    setUnit: (u) => set({ unit: u }),
    setTool: (t) => set((s) => ({
        tool: t,
        previewHole: (t === 'door' || t === 'window') ? s.previewHole : null,
        previewItem: t === 'item' ? s.previewItem : null,
        previewStructure: t === 'structure' ? s.previewStructure : null,
        previewCustomLight: t === 'customLight' ? s.previewCustomLight : null,
    })),
    select: (type, id) => set({ selectedType: type, selectedId: id, selectedFace: null, multiSelection: [], floatingToolbar: { type: null, position: null, entityId: null }, ...(id ? { rightPanelOpen: true } : {}) }),
    selectFace: (id, face) => set({ selectedId: id, selectedType: face ? 'face' : null, selectedFace: face, multiSelection: [], floatingToolbar: { type: null, position: null, entityId: null }, ...(id ? { rightPanelOpen: true } : {}) }),
    clearSelection: () => set({ selectedId: null, selectedType: null, selectedFace: null, multiSelection: [], floatingToolbar: { type: null, position: null, entityId: null } }),
    toggleGrid: () => set((s) => ({ gridVisible: !s.gridVisible })),
    toggleSnapGrid: () => set((s) => ({ snapToGrid: !s.snapToGrid })),
    toggleSnapVertex: () => set((s) => ({ snapToVertex: !s.snapToVertex })),
    toggleDimensions: () => set((s) => ({ showDimensions: !s.showDimensions })),
    toggleWallTransparency: () => set((s) => ({ wallTransparency: !s.wallTransparency })),
    toggleCeilingHideFromAbove: () => set((s) => ({ hideCeilingFromAbove: !s.hideCeilingFromAbove })),
    toggleFloorList: () => set((s) => ({ showFloorList: !s.showFloorList })),
    toggleRightPanel: () => set((s) => ({ rightPanelOpen: !s.rightPanelOpen })),
    toggleLeftPanel: () => set((s) => ({ leftPanelOpen: !s.leftPanelOpen })),
    togglePreviewExpanded: () => set((s) => ({ previewExpanded: !s.previewExpanded })),
    setPreviewHeight: (h) => set({ previewHeight: Math.max(100, Math.min(1200, h)) }),
    setPreviewWidth: (w) => set({ previewWidth: Math.max(290, Math.min(1200, w)) }),
    setZoom: (z) => set({ zoom: Math.min(Math.max(z, MIN_INTERNAL_ZOOM), MAX_INTERNAL_ZOOM) }),
    setPan: (x, y) => set({ panX: x, panY: y }),
    setDefaultWallThickness: (v) => set({ defaultWallThickness: v }),
    setDefaultWallHeight: (v) => set({ defaultWallHeight: v }),
    setDefaultWallColor: (v) => set({ defaultWallColor: v }),
    setDefaultWallAlignment: (v) => set({ defaultWallAlignment: v }),
    setPreviewHole: (p) => set({ previewHole: p }),
    setActivePopoverId: (id) => set({ activePopoverId: id }),
    setIsDraggingModel: (v) => set({ isDraggingModel: v }),
    setPreviewItem: (p) => set({ previewItem: p }),
    setPreviewItemAndTool: (p) =>
        set(() => {
            if (p && p.slug === "hole") {
                // Robust hole detection matching existing editor (HoleShapes.tsx lines 31-37).
                // Uses both name AND physical dimensions to classify the hole type.
                const nameLabel = `${p.name || ""}`.toLowerCase();
                const height = p.height ?? 0; // mm
                const altitude = p.altitude ?? 0; // mm

                const isOpening = nameLabel.includes("opening");
                const isSlidingDoor = nameLabel.includes("sliding");
                const isWindow =
                    (nameLabel.includes("window") || (height > 0 && altitude > 300)) &&
                    !isOpening;
                const isDoorPhysical = height >= 1800 && altitude <= 300;
                const isDoor =
                    (nameLabel.includes("door") || isDoorPhysical) &&
                    !isOpening &&
                    !isSlidingDoor &&
                    !nameLabel.includes("window");

                const isActualHole = isOpening || isSlidingDoor || isWindow || isDoor;

                if (isActualHole) {
                    let holeType: "door" | "window" | "sliding" | "opening" = "door";
                    let toolType: Tool2D = "door";
                    if (isOpening) {
                        holeType = "opening";
                        toolType = "door";
                    } else if (isSlidingDoor) {
                        holeType = "sliding";
                        toolType = "door";
                    } else if (isWindow) {
                        holeType = "window";
                        toolType = "window";
                    } else {
                        holeType = "door";
                        toolType = "door";
                    }
                    return {
                        previewItem: null,
                        tool: toolType,
                        previewHole: {
                            wallId: null,
                            offset: 0,
                            valid: true,
                            type: holeType,
                            width: p.width,
                            height: p.height,
                            thickness: p.depth,
                            angle: 0,
                            wallLen: 0,
                            assetId: p.assetId,
                            name: p.name,
                            asset_urls: p.asset_urls,
                            altitude: p.altitude,
                        },
                    };
                }
            }
            // Non-hole items (furniture, fixtures, bathroom, ventilator, etc.)
            return { previewItem: p, tool: "item", previewHole: null };
        }),
    setPreviewStructure: (p) => set({ previewStructure: p }),
    setPreviewStructureAndTool: (structureType, stairSubtype) => {
        // Build default dimensions based on structure type
        const defaults = getStructureDefaults(structureType, stairSubtype);
        const properties: any = {
            width: { length: defaults.width },
            depth: { length: defaults.depth },
            height: { length: defaults.height },
            altitude: { length: defaults.altitude },
        };

        if (structureType === 'staircase') {
            const isMultiFlight = stairSubtype && ['l_shaped', 'u_shaped', 'winder'].includes(stairSubtype);
            
            if (stairSubtype === 'custom') {
                set({
                    tool: 'custom_stair' as Tool2D,
                    previewStructure: null,
                    previewItem: null,
                    previewHole: null,
                    selectedId: null,
                    selectedType: null,
                    activePopoverId: null
                });
                return;
            } else {
                properties.stair = {
                    total_height: 3048,
                    stair_type: stairSubtype || 'straight',
                    width: defaults.width,
                    flights: isMultiFlight ? [
                        { id: 'flight-1', step_count: 6, riser_height: 152.4, tread_depth: 254, width: defaults.width, direction: 'forward' },
                        { id: 'flight-2', step_count: 6, riser_height: 152.4, tread_depth: 254, width: defaults.width, direction: 'left' },
                    ] : [
                        { id: 'flight-1', step_count: 12, riser_height: 152.4, tread_depth: 254, width: defaults.width, direction: 'forward' },
                    ],
                    auto_calculate_steps: true,
                    bottom_type: 'stepped',
                    turn_direction: 'left',
                };
            }
        }

        if (structureType === 'step') {
            properties.stair = {
                total_height: 750,
                stair_type: 'straight',
                width: defaults.width,
                flights: [
                    { id: 'flight-1', step_count: 5, riser_height: 150, tread_depth: 250, width: defaults.width, direction: 'forward' },
                ],
                auto_calculate_steps: true,
            };
        }

        if (structureType === 'ramp') {
            properties.slope = 10;
            properties.run_length = { length: 2000 };
        }

        if (structureType === 'falseceiling') {
            properties.drop_height = { length: 200 };
            properties.pattern_type = 'coffered';
        }

        set({
            tool: 'structure' as Tool2D,
            previewStructure: {
                x: 0, y: 0, rotation: 0,
                width: defaults.width,
                depth: defaults.depth,
                height: defaults.height,
                altitude: defaults.altitude,
                structure_type: structureType,
                stair_subtype: stairSubtype,
                properties,
                valid: true,
            },
            previewItem: null,
            previewHole: null,
            previewCustomLight: null,
        });
    },
    setPreviewCustomLight: (p) => set({ previewCustomLight: p }),
    setPreviewCustomLightAndTool: (lightType) => {
        set({
            tool: 'customLight' as Tool2D,
            previewCustomLight: { x: 0, y: 0, altitude: 2000, lightType },
            previewItem: null,
            previewHole: null,
            previewStructure: null,
        });
    },
    setRealisticLightPreview: (enabled) => set({ realisticLightPreview: enabled }),
    setAssetLightMetas: (metas) => set({ assetLightMetas: metas }),
    setLineVisibility: (v) => set({ lineVisibility: v }),
    setAreaVisibility: (v) => set({ areaVisibility: v }),
    setPlacementMode: (m) => set({ placementMode: m }),
    toggleVisibility: (key) => set((s) => ({
        visibilitySettings: { ...s.visibilitySettings, [key]: !s.visibilitySettings[key] }
    })),
    setEditor2DMode: (m) => set({ editor2DMode: m }),
    showFloatingToolbar: (type, entityId, position) => set({
        floatingToolbar: { type, entityId, position }
    }),
    hideFloatingToolbar: () => set({
        floatingToolbar: { type: null, position: null, entityId: null }
    }),

    // Multi-selection / Group edit mode
    addToSelection: (type, id) => set((s) => {
        const exists = s.multiSelection.some(e => e.id === id);
        if (exists) {
            const next = s.multiSelection.filter(e => e.id !== id);
            return { multiSelection: next };
        }
        // If first multi-select and there's already a single selection, include it only if it is groupable
        const next = [...s.multiSelection];
        if (next.length === 0 && s.selectedId && s.selectedType && (s.selectedType === 'item' || s.selectedType === 'structure' || s.selectedType === 'group')) {
            next.push({ id: s.selectedId, type: s.selectedType });
        }
        next.push({ id, type });
        return { multiSelection: next, selectedId: null, selectedType: null };
    }),
    removeFromSelection: (id) => set((s) => ({
        multiSelection: s.multiSelection.filter(e => e.id !== id)
    })),
    clearMultiSelection: () => set({ multiSelection: [] }),
    enterGroupEditMode: (groupId) => set({
        groupEditMode: { active: true, groupId },
        selectedId: null, selectedType: null, multiSelection: [],
        floatingToolbar: { type: null, position: null, entityId: null },
    }),
    exitGroupEditMode: () => set({
        groupEditMode: { active: false, groupId: null },
        selectedId: null, selectedType: null, multiSelection: [],
        floatingToolbar: { type: null, position: null, entityId: null },
    }),
    openEditorDialog: (type, entityId, side) => set({
        editorDialog: { type, entityId, side: side ?? null },
        // Clear selection UI so toolbars/panels don't linger behind the editor overlay
        selectedId: null,
        selectedType: null,
        selectedFace: null,
        floatingToolbar: { type: null, position: null, entityId: null },
    }),
    closeEditorDialog: () => set({
        editorDialog: { type: null, entityId: null, side: null }
    }),
    replaceModelPanel: { open: false, holeId: null },
    openReplaceModelPanel: (holeId) => set({
        replaceModelPanel: { open: true, holeId },
        // Clear selection UI so toolbars don't linger
        floatingToolbar: { type: null, position: null, entityId: null },
    }),
    closeReplaceModelPanel: () => set({ replaceModelPanel: { open: false, holeId: null } }),

    materialEditorClosing: false,
    setMaterialEditorClosing: (v) => set({ materialEditorClosing: v }),
    setSaveStatus: (v) => set({ saveStatus: v }),

    // Camera Studio (Video Render)
    isCameraStudioOpen: false,
    cameraStudio: INITIAL_CAMERA_STUDIO_STATE,
    enterCameraStudio: () => set((s) => ({
        isCameraStudioOpen: true,
        cameraStudio: INITIAL_CAMERA_STUDIO_STATE,
        _savedLightingMode: s.lightingMode,
        // Clear any active selection / wall editor so they don't persist
        selectedId: null,
        selectedType: null,
        selectedFace: null,
        floatingToolbar: { type: null, position: null, entityId: null },
        editorDialog: { type: null, entityId: null, side: null },
    })),
    exitCameraStudio: () => set((s) => ({
        isCameraStudioOpen: false,
        cameraStudio: INITIAL_CAMERA_STUDIO_STATE,
        lightingMode: s._savedLightingMode ?? s.lightingMode,
        _savedLightingMode: null,
    })),
    setCameraStudioLenses: (lenses) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, lenses },
    })),
    setCameraStudioAuthoringMode: (mode) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, authoringMode: mode },
    })),
    setCameraStudioSelectedLens: (id) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, selectedLensId: id, currentCameraState: null, currentTime: 0 },
    })),
    setCameraStudioTime: (t) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, currentTime: t },
    })),
    setCameraStudioCameraState: (state) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, currentCameraState: state },
    })),
    setCameraStudioPlaying: (v) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, isPlaying: v },
    })),
    setCameraStudioLooping: (v) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, isLooping: v },
    })),
    setCameraStudioExporting: (v) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, isExporting: v },
    })),
    setCameraStudioDraft: (points, mode) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, draftPoints: points, draftMode: mode },
    })),
    setCameraStudioLeftPanel: (open) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, leftPanelOpen: open },
    })),
    setCameraStudioRightPanel: (open) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, rightPanelOpen: open },
    })),
    setCameraStudioPreviewOpen: (open) => set((s) => ({
        cameraStudio: { ...s.cameraStudio, previewOpen: open },
    })),

    is3DSyncing: false,
    set3DSyncing: (v) => set({ is3DSyncing: v }),

    setRenderLoader: (v) => set((s) => ({ renderLoader: { ...s.renderLoader, ...v } })),

    cooldowns: {
        screenshot: 0,
        draft: 0,
    },
    startCooldown: (type, onComplete) => {
        set((s) => ({
            cooldowns: { ...s.cooldowns, [type]: 30 }
        }));

        const interval = setInterval(() => {
            const current = useUIStore.getState().cooldowns[type];
            if (current <= 1) {
                clearInterval(interval);
                set((s) => ({
                    cooldowns: { ...s.cooldowns, [type]: 0 }
                }));
                // Call completion callback (e.g. to refresh features)
                if (onComplete) {
                    onComplete();
                }
            } else {
                set((s) => ({
                    cooldowns: { ...s.cooldowns, [type]: current - 1 }
                }));
            }
        }, 1000);
    },
}));
