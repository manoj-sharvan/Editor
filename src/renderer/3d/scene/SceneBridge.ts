/**
 * SceneBridge.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Connects Zustand stores → Render Worker (via RenderWorkerManager).
 * Also proxies DOM input events from the canvas to the worker.
 *
 * DATA FLOW:
 *   Zustand (sceneStore) ──diff──► SCENE_UPDATE ──► render.worker
 *   Zustand (uiStore)    ──────►  LIGHTING_UPDATE ► render.worker
 *   Zustand (cameraStore)──────►  CAMERA_UPDATE   ► render.worker
 *   canvas events        ──────►  INPUT_EVENT     ► render.worker
 *   RAYCAST_HIT          ◄──────  render.worker   ► uiStore.select()
 *   CAMERA_SYNC          ◄──────  render.worker   ► cameraStore
 *
 * RULES:
 *  ✅ No React, no hooks — pure class, start/stop lifecycle
 *  ✅ Diff-based: only sends changed entities
 *  ✅ Stores snapshots to compare against
 */

import type { Line, Vertex, Hole, Item, Area, Layer } from '../../../core/models/Scene';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore, type SelectionType } from '../../../store/uiStore';
import { useCameraStore } from '../../../store/cameraStore';
import { RenderWorkerManager } from '../core/RenderWorkerManager';
import { computeJoins, lOff, rOff } from '../../../core/geometry/wallGeometry';
// import { calculateInnerPolygon } from '../../../core/geometry/polygonUtils';

import type {
    WireWall, WireItem, WireArea, WireStructure, SceneUpdatePayload,
    RaycastHitPayload, CameraSyncPayload, WireHole, PlacementResultPayload,
    WireCustomLight
} from '../worker/protocol';

// ── Helpers ───────────────────────────────────────────────────────────────────

const MMTOM = 1 / 1000;

/**
 * Pass GLB URLs to the worker as-is (raw relative or absolute).
 * The worker's WorkerAssetCache.resolveUrl() will apply VITE_BLOB_BASE_URL + key.
 * Using window.location.origin here would create dev-only localhost URLs that
 * don't exist on the blob CDN.
 */
function toAbsoluteUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    return url; // WorkerAssetCache resolves blob base + key
}

function getFootprint(
    wall: Line,
    v0: Vertex,
    v1: Vertex,
    join?: { start: { left: { x: number; y: number }; right: { x: number; y: number } }; end: { left: { x: number; y: number }; right: { x: number; y: number } } },
): number[] | null {
    const lo = lOff(wall);
    const ro = rOff(wall);
    const dx = v1.x - v0.x, dy = v1.y - v0.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.001) return null;
    const nx = -dy / len, ny = dx / len;

    const sc = join?.start ?? {
        left: { x: v0.x + nx * lo, y: v0.y + ny * lo },
        right: { x: v0.x - nx * ro, y: v0.y - ny * ro },
    };
    const ec = join?.end ?? {
        left: { x: v1.x + nx * lo, y: v1.y + ny * lo },
        right: { x: v1.x - nx * ro, y: v1.y - ny * ro },
    };

    return [sc.left.x, sc.left.y, ec.left.x, ec.left.y, ec.right.x, ec.right.y, sc.right.x, sc.right.y];
}

function wallToWire(
    id: string,
    wall: Line,
    vertices: Record<string, Vertex>,
    holes: Record<string, Hole>,
    joins: Map<string, any>,
    transparent: boolean,
    layerAltitude: number,
): WireWall | null {
    const v0 = vertices[wall.vertices[0]];
    const v1 = vertices[wall.vertices[1]];
    if (!v0 || !v1) return null;

    const footprint = getFootprint(wall, v0, v1, joins.get(id));
    if (!footprint) return null;



    const wireHoles: WireHole[] = (wall.holes ?? [])
        .map((hid: string) => holes[hid])
        .filter(Boolean)
        .map((h: Hole) => ({
            id: h.id,
            // Convert 0..1 ratio → mm along centre-line so the worker can use
            // sc(offset) directly (sc = mm / 1000 = metres).
            // offset: h.offset * wallLen,
            offset: h.offset,
            width: h.properties.width.length,
            height: h.properties.height.length,
            altitude: h.properties.altitude.length,
            thickness: h.properties.thickness.length,
            type: h.type as 'door' | 'window',
            glbUrl: toAbsoluteUrl(h.asset_urls?.GLB_File_URL) ?? null,
            flipX: h.flipX ?? false,
            flipZ: h.flipZ ?? false,
            isLock: h.isLock ?? false,
            materials: h.materials as any ?? undefined,
        }));

    return {
        id,
        type: 'wall',
        footprint,
        height: wall.properties.height.length,
        thickness: wall.properties.thickness.length,
        customHeight: wall.properties.customHeight ?? null,
        holes: wireHoles,
        visible: wall.visible !== false && wall.properties?.visible !== false,
        transparent,
        layerAltitude,
        materialInner: wall.inner_properties?.material ?? (wall.properties?.color ? { color: wall.properties.color } : undefined),
        materialOuter: wall.outer_properties?.material ?? (wall.properties?.color ? { color: wall.properties.color } : undefined),
        customInnerShapes: wall.inner_properties?.customShapes?.map(s => ({
            id: s.id,
            points: s.points.map(p => ({ x: p.x, y: p.y })),
            material: s.material ? {
                color: s.material.color,
                mapUrl: s.material.mapUrl,
                roughness: s.material.roughness,
                metalness: s.material.metalness,
                opacity: s.material.opacity,
                repeatX: s.material.repeatX,
                repeatY: s.material.repeatY,
                rotation: s.material.rotation,
                flipY: s.material.flipY,
            } : undefined,
        })),
        customOuterShapes: wall.outer_properties?.customShapes?.map(s => ({
            id: s.id,
            points: s.points.map(p => ({ x: p.x, y: p.y })),
            material: s.material ? {
                color: s.material.color,
                mapUrl: s.material.mapUrl,
                roughness: s.material.roughness,
                metalness: s.material.metalness,
                opacity: s.material.opacity,
                repeatX: s.material.repeatX,
                repeatY: s.material.repeatY,
                rotation: s.material.rotation,
                flipY: s.material.flipY,
            } : undefined,
        })),
    };
}

function itemToWire(id: string, item: Item, layerAltitude: number): WireItem {
    const glbUrl = toAbsoluteUrl(item.asset_urls?.GLB_File_URL);

    const posX = (item.x ?? 0) * MMTOM;
    const posZ = (item.y ?? 0) * MMTOM;
    const posY = (item.properties?.altitude?.length ?? 0) * MMTOM;

    // Full 3-axis rotation: store uses negated Y; X and Z stored as-is in radians
    const rotY = -(item.rotation ?? 0);
    const rotX = (item.rotationX ?? 0);
    const rotZ = (item.rotationZ ?? 0);

    return {
        id,
        type: 'item',
        glbUrl,
        position: [posX, posY, posZ],
        rotation: [rotX, rotY, rotZ],
        // flip only — actual size scaling done in worker from itemWidth/Depth/Height
        scale: [item.flipX ? -1 : 1, 1, item.flipZ ? -1 : 1],
        visible: item.visible !== false,
        isLock: item.isLock ?? false,
        // Physical dimensions in mm — worker scales GLB bounding-box to exactly these
        itemWidth: item.properties?.width?.length ?? 1000,
        itemDepth: item.properties?.depth?.length ?? 600,
        itemHeight: item.properties?.height?.length ?? 800,
        materials: item.materials as any ?? undefined,
        layerAltitude,
    };
}

function getFloorOpeningPerimeter(s: any): number[] {
    const w = s.properties?.width?.length ?? 1000;
    const d = s.properties?.depth?.length ?? 1000;
    const cx = s.x;
    const cy = s.y;
    const rot = s.rotation ?? 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);

    // 4 corners of the structure rectangle
    const points = [
        [-w / 2, -d / 2],
        [w / 2, -d / 2],
        [w / 2, d / 2],
        [-w / 2, d / 2]
    ];

    const perimeter: number[] = [];
    for (const pt of points) {
        const rx = pt[0] * cos - pt[1] * sin;
        const ry = pt[0] * sin + pt[1] * cos;
        perimeter.push(cx + rx, cy + ry);
    }
    return perimeter;
}

function areaToWire(id: string, area: Area, layer: Layer, layerAltitude: number, project: any): WireArea | null {
    // Area.vertices is the enclosing vertex id array
    const vids = area.vertices;
    if (!vids || vids.length < 3) return null;

    const rawPerimeter: { x: number, y: number }[] = [];
    for (const vid of vids) {
        const v = layer.vertices[vid];
        if (v) rawPerimeter.push({ x: v.x, y: v.y });
    }
    if (rawPerimeter.length < 3) return null;

    const edgeThicknesses: number[] = [];
    for (let i = 0; i < vids.length; i++) {
        const v1 = vids[i];
        const v2 = vids[(i + 1) % vids.length];

        let wallThickness = 200; // default
        const lineKeys = Object.keys(layer.lines);
        for (let j = 0; j < lineKeys.length; j++) {
            const line = layer.lines[lineKeys[j]];
            if ((line.vertices[0] === v1 && line.vertices[1] === v2) ||
                (line.vertices[0] === v2 && line.vertices[1] === v1)) {
                wallThickness = line.properties?.thickness?.length ?? 200;
                break;
            }
        }
        edgeThicknesses.push(wallThickness / 2);
    }

    let finalPoints = rawPerimeter;
    try {
        // finalPoints = calculateInnerPolygon(rawPerimeter, edgeThicknesses);
    } catch (e) {
        console.warn('[SceneBridge] Failed to calculate inner polygon for area', id, e);
    }

    const perimeter: number[] = [];
    for (const pt of finalPoints) {
        perimeter.push(pt.x, pt.y);
    }
    if (perimeter.length < 6) return null;

    const mapCustomShapes = (shapes?: any[]) => {
        if (!shapes || shapes.length === 0) return undefined;
        return shapes.map(s => {
            const sp: number[] = [];
            for (const pt of s.points) {
                sp.push(pt.x, pt.y);
            }
            return {
                id: s.id,
                perimeter: sp,
                material: s.material
            };
        });
    };

    const floorHoles: number[][] = [];
    if (layer.structures) {
        for (const sid in layer.structures) {
            const s = layer.structures[sid];
            if (s.structure_type === 'flooropening') {
                floorHoles.push(getFloorOpeningPerimeter(s));
            }
        }
    }

    const ceilHoles: number[][] = [];
    if (project.showAllFloors) {
        // Find layer immediately above
        let layerAbove: Layer | null = null;
        for (const lid in project.layers) {
            const l = project.layers[lid];
            if (l.order > layer.order) {
                if (!layerAbove || l.order < layerAbove.order) {
                    layerAbove = l;
                }
            }
        }
        if (layerAbove && layerAbove.structures) {
            for (const sid in layerAbove.structures) {
                const s = layerAbove.structures[sid];
                if (s.structure_type === 'flooropening') {
                    ceilHoles.push(getFloorOpeningPerimeter(s));
                }
            }
        }
    }

    return {
        id,
        type: 'area',
        perimeter,
        floorThickness: area.floor_properties?.thickness ?? 100,
        ceilingThickness: area.ceiling_properties?.thickness ?? 200,
        roomHeight: area.properties?.height?.length ?? 3000,
        visible: area.visible !== false,
        floorVisible: area.floor_properties?.isvisible !== false,
        ceilVisible: area.ceiling_properties?.isvisible !== false,
        floorMaterial: area.floor_properties?.material,
        ceilMaterial: area.ceiling_properties?.material,
        customFloorShapes: mapCustomShapes(area.floor_properties?.customShapes),
        customCeilShapes: mapCustomShapes(area.ceiling_properties?.customShapes),
        floorHoles,
        ceilHoles,
        layerAltitude,
        showAllFloors: project.showAllFloors,
        floorPaving: area.floor_properties?.paving,
    };
}

function externalAreaToWire(id: string, ea: any, layer: Layer, layerAltitude: number): WireArea | null {
    const vids = ea.vertices;
    if (!vids || vids.length < 3) return null;

    const perimeter: number[] = [];
    for (const vid of vids) {
        const v = layer.vertices[vid];
        if (v) perimeter.push(v.x, v.y);
    }
    if (perimeter.length < 6) return null;

    return {
        id,
        type: 'externalArea',
        perimeter,
        floorThickness: ea.properties?.thickness?.length ?? 100,
        ceilingThickness: 0,
        roomHeight: ea.properties?.height?.length ?? 0,
        visible: ea.visible !== false,
        floorVisible: true,
        ceilVisible: false,
        floorMaterial: ea.material,
        ceilMaterial: null,
        layerAltitude,
        floorPaving: ea.paving,
    };
}

function structureToWire(id: string, s: any, layerAltitude: number): WireStructure {
    const p = s.properties ?? {};
    return {
        id,
        type: 'structure',
        structure_type: s.structure_type,
        x: s.x,
        y: s.y,
        altitude: p.altitude?.length ?? 0,
        layerAltitude,
        rotation: s.rotation ?? 0,
        rotationX: s.rotationX ?? 0,
        rotationZ: s.rotationZ ?? 0,
        flipX: s.flipX,
        flipZ: s.flipZ,
        width: p.width?.length ?? 1000,
        depth: p.depth?.length ?? 1000,
        height: p.height?.length ?? 1000,
        // Stair
        stairType: p.stair?.stair_type,
        stairFlights: p.stair?.flights?.map((f: any) => ({
            step_count: f.step_count ?? 10,
            riser_height: f.riser_height ?? 0,
            tread_depth: f.tread_depth ?? 0,
            has_landing: f.has_landing,
            landing_length: f.landing_length ?? 0,
        })),
        stairTurnDir: p.stair?.turn_direction,
        stairBottomType: p.stair?.bottom_type,
        customStairDef: p.stair?.custom_stair,
        // Ramp
        slope: p.slope,
        runLength: p.run_length?.length,
        // False ceiling
        dropHeight: p.drop_height?.length,
        patternType: p.pattern_type,
        // Materials
        materials: s.materials,
        visible: s.visible !== false,
    };
}

// ── SceneBridge ───────────────────────────────────────────────────────────────

export class SceneBridge {
    private unsubscribers: (() => void)[] = [];

    // Snapshots for diff computation
    private prevWalls: Record<string, Line> = {};
    private prevVertices: Record<string, Vertex> = {};
    private prevHoles: Record<string, Hole> = {};
    private prevItems: Record<string, Item> = {};
    private prevAreas: Record<string, Area> = {};
    private prevExternalAreas: Record<string, any> = {};
    private prevStructures: Record<string, any> = {};
    private prevCustomLights: Record<string, any> = {};
    private prevStructureLayerIds: Record<string, string> = {}; // tracks which layer each structure is on
    private prevWallTransparency: boolean = false;
    private prevActiveLayerId: string = '';
    private prevShowAllFloors: boolean = false;
    private prevLayerAltitudes: Record<string, number> = {};

    private prevLightingMode = 'day';
    private prevInteractionMode = 'EDIT';
    private prevPerformanceMode = 'BALANCED';
    private prevLayerId: string | null = null;
    private prevTheme = 'light';

    // Camera sync back-pressure — don't echo if worker is the source
    private receivingCameraSync = false;

    // Auto-fit: only center camera on very first scene load
    private _hasAutoFit = false;

    constructor() { }

    // ── Lifecycle ─────────────────────────────────────────────────────────────

    start(): void {
        this._subscribeToStores();
        // Input events are now handled exclusively in OffscreenScene3D.tsx
        // to support multi-touch gestures and avoid double-processing.
        this._subscribeToWorkerMessages();
        this._waitForReady();
    }

    dispose(): void {
        this.unsubscribers.forEach(u => u());
        this.unsubscribers = [];
    }

    // ── Store subscriptions ───────────────────────────────────────────────────

    private _subscribeToStores(): void {
        // Scene store — wall/vertex/hole/item/area diffs
        const sceneSub = useSceneStore.subscribe((state, prev) => {
            if (!state.activeLayer) return;

            const isShowAllChanged = state.project.showAllFloors !== prev.project.showAllFloors;
            const isLayerChanged = state.activeLayer.id !== this.prevLayerId;

            if (isLayerChanged || isShowAllChanged) {
                this.prevLayerId = state.activeLayer.id;
                console.log('[SceneBridge] Active layer or showAll changed - triggering full sync');
                this._fullSceneSync();
                return;
            }
            const uiState = useUIStore.getState();
            if (uiState.selectedType === 'group' && uiState.selectedId) {
                const groupExists = state.activeLayer.groups && state.activeLayer.groups[uiState.selectedId];
                if (!groupExists) {
                    RenderWorkerManager.send('SELECTION_UPDATE', {
                        selectedId: null,
                        selectedType: null,
                        multiSelection: [],
                        highlightEntities: [],
                    });
                }
            }

            this._diffAndSend(state.project);
        });
        this.unsubscribers.push(sceneSub);

        // Ensure starting layer ID is captured if already present
        const initialLayer = useSceneStore.getState().activeLayer;
        if (initialLayer) this.prevLayerId = initialLayer.id;

        // UI store — lighting, interactionMode, wallTransparency, performanceMode, camera props
        const uiSub = useUIStore.subscribe((state, prev) => {
            if (
                state.selectedId !== prev.selectedId ||
                state.selectedType !== prev.selectedType ||
                state.multiSelection !== prev.multiSelection
            ) {
                const activeLayer = useSceneStore.getState().activeLayer;
                const highlightEntities: Array<{ id: string; type: string }> = [];

                let groupX: number | undefined;
                let groupY: number | undefined;
                let groupAltitude: number | undefined;
                let groupRotation: number | undefined;
                let groupChildren: any[] | undefined;

                if (state.selectedId && state.selectedType) {
                    if (state.selectedType === 'group') {
                        const group = activeLayer?.groups?.[state.selectedId];
                        if (group) {
                            groupX = group.x;
                            groupY = group.y;
                            groupAltitude = (group.altitude ?? 0) + (activeLayer?.altitude ?? 0);
                            groupRotation = group.rotation;
                            groupChildren = group.children;
                            if (group.children) {
                                for (const child of group.children) {
                                    highlightEntities.push({ id: child.id, type: child.type });
                                }
                            }
                        }
                    } else {
                        highlightEntities.push({ id: state.selectedId, type: state.selectedType });
                    }
                } else if (state.multiSelection && state.multiSelection.length > 0) {
                    for (const item of state.multiSelection) {
                        if (item.type === 'group') {
                            const group = activeLayer?.groups?.[item.id];
                            if (group?.children) {
                                for (const child of group.children) {
                                    highlightEntities.push({ id: child.id, type: child.type });
                                }
                            }
                        } else if (item.type) {
                            highlightEntities.push({ id: item.id, type: item.type });
                        }
                    }
                }

                RenderWorkerManager.send('SELECTION_UPDATE', {
                    selectedId: state.selectedId,
                    selectedType: state.selectedType,
                    multiSelection: state.multiSelection.map(item => ({ id: item.id, type: item.type })),
                    highlightEntities,
                    groupX,
                    groupY,
                    groupAltitude,
                    groupRotation,
                    groupChildren,
                });
            }

            if (state.wallTransparency !== this.prevWallTransparency) {
                this.prevWallTransparency = state.wallTransparency;
                RenderWorkerManager.send('SCENE_UPDATE', { wallTransparency: state.wallTransparency });
            }

            // Detect any change that requires a worker update
            const modeChanged = state.interactionMode3D !== this.prevInteractionMode;
            const renderCamChanged = state.renderCameraType !== prev.renderCameraType;
            const camPropsChanged = (
                state.cameraFOV !== prev.cameraFOV ||
                state.cameraClipping !== prev.cameraClipping ||
                state.cameraHeight !== prev.cameraHeight ||
                state.cameraTilt !== prev.cameraTilt ||
                state.cameraCorrection !== prev.cameraCorrection
            );

            const lightingOrModeChanged = (
                modeChanged ||
                state.lightingMode !== this.prevLightingMode ||
                state.performanceMode !== this.prevPerformanceMode ||
                state.theme !== this.prevTheme ||
                state.assetLightMetas !== prev.assetLightMetas ||
                state.sunAzimuth !== prev.sunAzimuth ||
                state.sunAltitude !== prev.sunAltitude ||
                state.nightLightOn !== prev.nightLightOn ||
                state.assetLightIntensity !== prev.assetLightIntensity ||
                state.assetLightTemperature !== prev.assetLightTemperature ||
                state.envUrl !== prev.envUrl ||
                state.envEnabled !== prev.envEnabled ||
                state.envBackground !== prev.envBackground ||
                state.realisticLightPreview !== prev.realisticLightPreview
            );

            if (lightingOrModeChanged) {
                this.prevLightingMode = state.lightingMode;
                this.prevInteractionMode = state.interactionMode3D;
                this.prevPerformanceMode = state.performanceMode;
                this.prevTheme = state.theme;

                RenderWorkerManager.send('LIGHTING_UPDATE', {
                    mode: state.interactionMode3D,
                    lightingMode: state.lightingMode,
                    theme: state.theme,
                    quality: state.performanceMode === 'LOW' ? 'LOW' : 'HIGH',
                    performanceMode: state.performanceMode,
                    assetLightMetas: state.assetLightMetas !== prev.assetLightMetas ? state.assetLightMetas : undefined,
                    sunAzimuth: state.sunAzimuth,
                    sunAltitude: state.sunAltitude,
                    nightLightOn: state.nightLightOn,
                    assetLightIntensity: state.assetLightIntensity,
                    assetLightTemperature: state.assetLightTemperature,
                    envUrl: state.envUrl,
                    envEnabled: state.envEnabled,
                    envBackground: state.envBackground,
                    realisticLightPreview: state.realisticLightPreview,
                });
            }

            if (modeChanged || renderCamChanged || camPropsChanged) {

                // Derive cameraType from mode (Mode ≠ Camera principle)
                // EDIT  → PERSPECTIVE (forced)
                // WALK  → WALK (forced)
                // RENDER → user-selected renderCameraType
                let cameraType = state.renderCameraType;
                if (state.interactionMode3D === 'EDIT') cameraType = 'PERSPECTIVE';
                if (state.interactionMode3D === 'WALK') cameraType = 'WALK';

                RenderWorkerManager.send('CAMERA_UPDATE', {
                    mode: state.interactionMode3D,
                    cameraType,
                    fov: state.cameraFOV,
                    clipping: state.cameraClipping,
                    height: state.cameraHeight,
                    tilt: state.cameraTilt,
                    correction: state.cameraCorrection,
                });
            }
        });
        this.unsubscribers.push(uiSub);

        // Camera store — position/target driven from 2D overlay
        const camSub = useCameraStore.subscribe((state, prev) => {
            if (this.receivingCameraSync) return;
            if (!state.isTracking) return;
            if (state.position === prev.position && state.target === prev.target) return;
            RenderWorkerManager.send('CAMERA_UPDATE', {
                position: state.position,
                target: state.target,
                fov: state.fov,
            });
        });
        this.unsubscribers.push(camSub);
        // ── Placement preview → worker PLACEMENT_MODE ──────────────────────────────────────
        // Watches all three preview slices. When any becomes non-null (user
        // selected a model / door / structure from the left panel), we push
        // PLACEMENT_MODE to the worker which creates the ghost mesh.
        // When all three become null (Escape / tool-switch) we cancel.
        const placementSub = useUIStore.subscribe((state, prev) => {
            const sceneState = useSceneStore.getState();
            const showAll = sceneState.project.showAllFloors;
            const layerAlt = showAll ? (sceneState.activeLayer?.altitude ?? 0) : 0;

            // ─ previewItem ─────────────────────────────────────────────────────────
            if (state.previewItem !== prev.previewItem) {
                const p = state.previewItem;
                if (p) {
                    RenderWorkerManager.send('PLACEMENT_MODE', {
                        mode: 'item',
                        glbUrl: p.asset_urls?.GLB_File_URL ?? null,
                        width: p.width,
                        depth: p.depth,
                        height: p.height,
                        altitude: p.altitude ?? 0,
                        layerAltitude: layerAlt,
                    });
                } else if (!state.previewHole && !state.previewStructure && !state.previewCustomLight) {
                    RenderWorkerManager.send('PLACEMENT_MODE', { mode: null });
                }
            }

            // ─ previewHole (door / window) ──────────────────────────────────────────
            if (state.previewHole !== prev.previewHole) {
                const h = state.previewHole;
                if (h) {
                    const hType = (h.type === 'window') ? 'window' : 'door';
                    RenderWorkerManager.send('PLACEMENT_MODE', {
                        mode: 'hole',
                        glbUrl: h.asset_urls?.GLB_File_URL ?? null,
                        width: h.width,
                        depth: h.thickness,   // hole thickness → door depth
                        height: h.height,
                        altitude: h.altitude ?? 0,
                        holeType: hType,
                        layerAltitude: layerAlt,
                    });
                } else if (!state.previewItem && !state.previewStructure && !state.previewCustomLight) {
                    RenderWorkerManager.send('PLACEMENT_MODE', { mode: null });
                }
            }

            // ─ previewStructure ───────────────────────────────────────────────────
            if (state.previewStructure !== prev.previewStructure) {
                const s = state.previewStructure;
                if (s) {
                    const isMultiFlight = s.structure_type === 'staircase' && s.stair_subtype && ['l_shaped', 'u_shaped', 'winder'].includes(s.stair_subtype);
                    RenderWorkerManager.send('PLACEMENT_MODE', {
                        mode: 'structure',
                        glbUrl: null,
                        width: s.width,
                        depth: s.depth,
                        height: s.height,
                        altitude: s.altitude ?? 0,
                        structure_type: s.structure_type,
                        layerAltitude: layerAlt,
                        stairType: s.stair_subtype,
                        stairFlights: isMultiFlight ? [
                            { step_count: 6, riser_height: 152.4, tread_depth: 254 },
                            { step_count: 6, riser_height: 152.4, tread_depth: 254 }
                        ] : undefined,
                        stairTurnDir: 'left',
                    });
                } else if (!state.previewItem && !state.previewHole && !state.previewCustomLight) {
                    RenderWorkerManager.send('PLACEMENT_MODE', { mode: null });
                }
            }

            // ─ previewCustomLight ────────────────────────────────────────────────
            if (state.previewCustomLight !== prev.previewCustomLight) {
                const l = state.previewCustomLight;
                if (l) {
                    RenderWorkerManager.send('PLACEMENT_MODE', {
                        mode: 'customLight',
                        glbUrl: null,
                        altitude: l.altitude ?? 0,
                        lightType: l.lightType,
                        layerAltitude: layerAlt,
                    });
                } else if (!state.previewItem && !state.previewHole && !state.previewStructure) {
                    RenderWorkerManager.send('PLACEMENT_MODE', { mode: null });
                }
            }
        });
        this.unsubscribers.push(placementSub);
    }

    // ── Scene diff ────────────────────────────────────────────────────────────

    private _diffAndSend(project: ReturnType<typeof useSceneStore.getState>['project'], clearAll = false): void {
        const showAll = project.showAllFloors;
        const activeLayerId = project.selectedLayer;

        const walls: Record<string, Line> = {};
        const vertices: Record<string, Vertex> = {};
        const holes: Record<string, Hole> = {};
        const items: Record<string, Item> = {};
        const areas: Record<string, Area> = {};
        const externalAreas: Record<string, any> = {};
        const structures: Record<string, any> = {};
        const customLights: Record<string, any> = {};

        const layerByEntity: Record<string, Layer> = {};

        for (const layerId in project.layers) {
            if (!showAll && layerId !== activeLayerId) continue;
            const layer = project.layers[layerId];

            if (layer.lines) {
                Object.assign(walls, layer.lines);
                for (const id in layer.lines) layerByEntity[id] = layer;
            }
            if (layer.vertices) {
                Object.assign(vertices, layer.vertices);
                for (const id in layer.vertices) layerByEntity[id] = layer;
            }
            if (layer.holes) {
                Object.assign(holes, layer.holes);
                for (const id in layer.holes) layerByEntity[id] = layer;
            }
            if (layer.items) {
                Object.assign(items, layer.items);
                for (const id in layer.items) layerByEntity[id] = layer;
            }
            if (layer.areas) {
                Object.assign(areas, layer.areas);
                for (const id in layer.areas) layerByEntity[id] = layer;
            }
            if (layer.externalAreas) {
                Object.assign(externalAreas, layer.externalAreas);
                for (const id in layer.externalAreas) layerByEntity[id] = layer;
            }
            if (layer.structures) {
                Object.assign(structures, layer.structures);
                for (const id in layer.structures) layerByEntity[id] = layer;
            }
            if (layer.customLights) {
                Object.assign(customLights, layer.customLights);
                for (const id in layer.customLights) layerByEntity[id] = layer;
            }
        }

        const transparent = useUIStore.getState().wallTransparency;
        const joins = computeJoins(walls, vertices);

        const adds: Exclude<SceneUpdatePayload['adds'], undefined> = [];
        const updates: Exclude<SceneUpdatePayload['updates'], undefined> = [];
        const removes: string[] = [];

        // ── Layer altitude change detection ──────────────────────────────────
        // When a layer's altitude changes, all entities on it need re-positioning
        // even though their own data hasn't changed.
        const altitudeChangedLayers = new Set<string>();
        if (showAll) {
            for (const layerId in project.layers) {
                const alt = project.layers[layerId].altitude ?? 0;
                if (this.prevLayerAltitudes[layerId] !== alt) {
                    altitudeChangedLayers.add(layerId);
                }
            }
        }
        // Build set of entity IDs forced by altitude change
        const altForced = new Set<string>();
        if (altitudeChangedLayers.size > 0) {
            for (const layerId of altitudeChangedLayers) {
                const layer = project.layers[layerId];
                if (layer.lines) for (const id in layer.lines) altForced.add(id);
                if (layer.holes) for (const id in layer.holes) altForced.add(id);
                if (layer.items) for (const id in layer.items) altForced.add(id);
                if (layer.areas) for (const id in layer.areas) altForced.add(id);
                if (layer.externalAreas) for (const id in layer.externalAreas) altForced.add(id);
                if (layer.structures) for (const id in layer.structures) altForced.add(id);
            }
        }

        // ── Discovery ────────────────────────────────────────────────────────
        const prevWallIds = new Set(Object.keys(this.prevWalls));
        const nextWallIds = new Set(Object.keys(walls));
        const prevItemIds = new Set(Object.keys(this.prevItems));
        const nextItemIds = new Set(Object.keys(items));
        const prevAreaIds = new Set(Object.keys(this.prevAreas));
        const nextAreaIds = new Set(Object.keys(areas));

        // ── Vertex Change Tracking ───────────────────────────────────────────
        // Capture vertex IDs that moved. Any wall connected to a moved vertex
        // OR neighbor of a moved vertex needs an update (due to join changes).
        const movedVertexIds = new Set<string>();
        for (const [id, v] of Object.entries(vertices)) {
            if (v !== this.prevVertices[id]) movedVertexIds.add(id);
        }

        // Walls that MUST update because a neighbor's join changed
        const forcedWallIds = new Set<string>();
        if (movedVertexIds.size > 0) {
            // Find neighbors of neighbors
            for (const wall of Object.values(walls)) {
                if (wall.vertices.some(vid => movedVertexIds.has(vid))) {
                    forcedWallIds.add(wall.id);
                    // Also force the neighbor walls at both ends
                    for (const vid of wall.vertices) {
                        for (const otherWall of Object.values(walls)) {
                            if (otherWall.id !== wall.id && otherWall.vertices.includes(vid)) {
                                forcedWallIds.add(otherWall.id);
                            }
                        }
                    }
                }
            }
        }

        // ── Structure Change Tracking (For Holes) ─────────────────────────────
        const changedStructureLayers = new Set<string>();
        for (const id in structures) {
            if (structures[id] !== this.prevStructures[id]) {
                const s = structures[id];
                if (s.structure_type === 'flooropening') {
                    const layer = layerByEntity[id];
                    if (layer) changedStructureLayers.add(layer.id);
                }
            }
        }
        // Detect deleted floor openings — structure is already removed from project.layers
        // so we use prevStructureLayerIds to find which layer it was on.
        for (const id in this.prevStructures) {
            if (!structures[id]) {
                const s = this.prevStructures[id];
                if (s.structure_type === 'flooropening') {
                    const storedLayerId = this.prevStructureLayerIds[id];
                    if (storedLayerId) {
                        changedStructureLayers.add(storedLayerId);
                    } else {
                        // Fallback: mark all layers as changed
                        for (const lid in project.layers) changedStructureLayers.add(lid);
                    }
                }
            }
        }
        // Update layer tracking for all current structures
        for (const id in structures) {
            const layer = layerByEntity[id];
            if (layer) this.prevStructureLayerIds[id] = layer.id;
        }
        // Clean up tracking for removed structures
        for (const id in this.prevStructureLayerIds) {
            if (!structures[id]) delete this.prevStructureLayerIds[id];
        }

        // ── Walls ────────────────────────────────────────────────────────────
        prevWallIds.forEach(id => { if (!nextWallIds.has(id)) removes.push(id); });

        nextWallIds.forEach(id => {
            const wall = walls[id];
            const v0 = vertices[wall.vertices[0]];
            const v1 = vertices[wall.vertices[1]];

            const changed =
                !prevWallIds.has(id) ||
                forcedWallIds.has(id) ||
                altForced.has(id) ||
                wall !== this.prevWalls[id] ||
                v0 !== this.prevVertices[wall.vertices[0]] ||
                v1 !== this.prevVertices[wall.vertices[1]] ||
                (wall.holes ?? []).some((hid: string) => holes[hid] !== this.prevHoles[hid]);

            if (changed) {
                const layer = layerByEntity[id];
                const layerAlt = showAll ? (layer.altitude ?? 0) : 0;
                const wire = wallToWire(id, wall, vertices, holes, joins, transparent, layerAlt);
                if (!wire) return;
                if (prevWallIds.has(id)) updates.push({ id, changes: wire });
                else adds.push(wire);
            }
        });

        // ── Items ────────────────────────────────────────────────────────────
        prevItemIds.forEach(id => { if (!nextItemIds.has(id)) removes.push(id); });

        let isItemChanged = false;
        nextItemIds.forEach(id => {
            if (items[id] !== this.prevItems[id] || altForced.has(id)) {
                isItemChanged = true;
                const layer = layerByEntity[id];
                const layerAlt = showAll ? (layer.altitude ?? 0) : 0;
                const wire = itemToWire(id, items[id], layerAlt);
                if (prevItemIds.has(id)) updates.push({ id, changes: wire });
                else adds.push(wire);
            }
        });

        if (isItemChanged || removes.some(r => prevItemIds.has(r))) {
            const lightMetas: { id: string; x: number; y: number; z: number }[] = [];
            for (const id in items) {
                const item = items[id];
                const search = ((item.name || '') + ' ' + (item.type || '') + ' ' + (item.prototype || '')).toLowerCase();

                if (search.includes('light') || search.includes('lamp') || search.includes('chandelier') || search.includes('stanlier')) {
                    const alt = item.properties?.altitude?.length ?? 0;
                    const h = item.properties?.height?.length ?? 100;
                    lightMetas.push({
                        id,
                        x: item.x * MMTOM,
                        y: (alt + h * 0.8) * MMTOM,
                        z: item.y * MMTOM,
                    });
                }
            }

            const currentMetas = useUIStore.getState().assetLightMetas;
            let metasChanged = currentMetas.length !== lightMetas.length;
            if (!metasChanged) {
                for (let i = 0; i < lightMetas.length; i++) {
                    const c = currentMetas[i];
                    const n = lightMetas[i];
                    if (c.id !== n.id ||
                        Math.abs(c.x - n.x) > 0.001 ||
                        Math.abs(c.y - n.y) > 0.001 ||
                        Math.abs(c.z - n.z) > 0.001) {
                        metasChanged = true;
                        break;
                    }
                }
            }
            if (metasChanged) useUIStore.getState().setAssetLightMetas(lightMetas);
        }

        // ── Areas ────────────────────────────────────────────────────────────
        prevAreaIds.forEach(id => { if (!nextAreaIds.has(id)) removes.push(id); });

        nextAreaIds.forEach(id => {
            const area = areas[id];
            const areaChanged = area !== this.prevAreas[id];
            const vertexChanged = !areaChanged && (area.vertices as string[] | undefined)?.some(
                (vid: string) => vertices[vid] !== this.prevVertices[vid],
            ) === true;

            const layer = layerByEntity[id];
            let structureChanged = false;
            if (layer && changedStructureLayers.has(layer.id)) {
                structureChanged = true;
            }
            if (showAll && layer) {
                // Check if layer above had a structure change
                for (const lid of changedStructureLayers) {
                    const l = project.layers[lid];
                    if (l && l.order > layer.order) {
                        structureChanged = true;
                        break;
                    }
                }
            }

            if (areaChanged || vertexChanged || altForced.has(id) || structureChanged) {
                const layerAlt = showAll ? (layer.altitude ?? 0) : 0;
                const wire = areaToWire(id, area, layer, layerAlt, project);
                if (!wire) return;
                if (prevAreaIds.has(id)) updates.push({ id, changes: wire });
                else adds.push(wire);
            }
        });

        // ── External Areas ───────────────────────────────────────────────────
        const prevExtAreaIds = new Set(Object.keys(this.prevExternalAreas));
        const nextExtAreaIds = new Set(Object.keys(externalAreas));

        prevExtAreaIds.forEach(id => { if (!nextExtAreaIds.has(id)) removes.push(id); });

        nextExtAreaIds.forEach(id => {
            const ea = externalAreas[id];
            const eaChanged = ea !== this.prevExternalAreas[id];
            const vertexChanged = !eaChanged && (ea.vertices as string[] | undefined)?.some(
                (vid: string) => vertices[vid] !== this.prevVertices[vid],
            ) === true;

            if (eaChanged || vertexChanged || altForced.has(id)) {
                const layer = layerByEntity[id];
                const layerAlt = showAll ? (layer.altitude ?? 0) : 0;
                const wire = externalAreaToWire(id, ea, layer, layerAlt);
                if (!wire) return;
                if (prevExtAreaIds.has(id)) updates.push({ id, changes: wire });
                else adds.push(wire);
            }
        });

        // ── Structures ───────────────────────────────────────────────────────
        const prevStructureIds = new Set(Object.keys(this.prevStructures));
        const nextStructureIds = new Set(Object.keys(structures));

        prevStructureIds.forEach(id => { if (!nextStructureIds.has(id)) removes.push(id); });

        nextStructureIds.forEach(id => {
            const s = structures[id];
            if (s !== this.prevStructures[id] || altForced.has(id)) {
                const layer = layerByEntity[id];
                const layerAlt = showAll ? (layer.altitude ?? 0) : 0;
                const wire = structureToWire(id, s, layerAlt);
                console.log('[SceneBridge] structure', prevStructureIds.has(id) ? 'update' : 'add', id, wire.structure_type, { x: wire.x, y: wire.y, w: wire.width, h: wire.height });
                if (prevStructureIds.has(id)) updates.push({ id, changes: wire });
                else adds.push(wire);
            }
        });

        // ── Custom Lights ────────────────────────────────────────────────────
        const prevCustomLightIds = new Set(Object.keys(this.prevCustomLights || {}));
        const nextCustomLightIds = new Set(Object.keys(customLights));

        prevCustomLightIds.forEach(id => { if (!nextCustomLightIds.has(id)) removes.push(id); });

        nextCustomLightIds.forEach(id => {
            const l = customLights[id];
            if (l !== (this.prevCustomLights?.[id]) || altForced.has(id)) {
                const layer = layerByEntity[id];
                const layerAlt = showAll ? (layer.altitude ?? 0) : 0;
                const wire: WireCustomLight = {
                    id,
                    type: 'customLight',
                    lightType: l.lightType,
                    x: l.x,
                    y: l.y,
                    altitude: l.altitude,
                    rotationY: l.rotationY,
                    tiltAngle: l.tiltAngle,
                    coneAngle: l.coneAngle,
                    color: l.color,
                    brightness: l.brightness,
                    isOn: l.isOn,
                    layerAltitude: layerAlt
                };
                if (prevCustomLightIds.has(id)) updates.push({ id, changes: wire });
                else adds.push(wire);
            }
        });

        let activeEntityIds: string[] | null = null;
        if (showAll) {
            activeEntityIds = [];
            const actL = project.layers[activeLayerId];
            if (actL) {
                if (actL.lines) activeEntityIds.push(...Object.keys(actL.lines));
                if (actL.holes) activeEntityIds.push(...Object.keys(actL.holes));
                if (actL.items) activeEntityIds.push(...Object.keys(actL.items));
                if (actL.areas) activeEntityIds.push(...Object.keys(actL.areas));
                if (actL.externalAreas) activeEntityIds.push(...Object.keys(actL.externalAreas));
                if (actL.structures) activeEntityIds.push(...Object.keys(actL.structures));
                if (actL.customLights) activeEntityIds.push(...Object.keys(actL.customLights));
            }
        }

        const forceUpdate = (this.prevActiveLayerId !== activeLayerId) || (this.prevShowAllFloors !== showAll);
        this.prevActiveLayerId = activeLayerId;
        this.prevShowAllFloors = showAll ?? false;

        if (adds.length > 0 || updates.length > 0 || removes.length > 0 || clearAll || forceUpdate) {
            const sAdds = adds.filter(e => e.type === 'structure').length;
            if (sAdds > 0) console.log('[SceneBridge] SCENE_UPDATE sending', sAdds, 'structure add(s)');
            RenderWorkerManager.send('SCENE_UPDATE', {
                adds, updates, removes,
                wallTransparency: this.prevWallTransparency,
                clearAll,
                activeEntityIds
            });
        }

        // Save snapshots
        this.prevWalls = walls;
        this.prevVertices = vertices;
        this.prevHoles = holes;
        this.prevItems = items;
        this.prevAreas = areas;
        this.prevExternalAreas = externalAreas;
        this.prevStructures = structures;
        this.prevCustomLights = customLights;

        // Save layer altitudes
        const newAlts: Record<string, number> = {};
        for (const layerId in project.layers) {
            newAlts[layerId] = project.layers[layerId].altitude ?? 0;
        }
        this.prevLayerAltitudes = newAlts;
    }

    // ── Full initial syncs ────────────────────────────────────────────────────

    private _waitForReady(): void {
        // The worker sends READY once renderer + sceneManager are constructed.
        // We MUST wait for it before pushing any scene data — messages sent
        // before INIT is processed are silently dropped because sceneManager
        // is still null.
        let settled = false;

        const unsub = RenderWorkerManager.onMessage('READY', () => {
            if (settled) return;
            settled = true;
            unsub();
            this._fullSceneSync();
            this._fullLightingSync();
            this._fullCameraSync();
            this._fullSelectionSync();
            // Auto-fit camera to scene on first load — zero GPU cost
            this._autoFitCameraOnce();
        });

        // Fallback: if READY never arrives (worker blocked, old build, etc.)
        // push the sync anyway after 1 s so the scene isn't permanently blank.
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            unsub();
            console.warn('[SceneBridge] READY not received within 1s — forcing initial sync');
            this._fullSceneSync();
            this._fullLightingSync();
            this._fullCameraSync();
            this._fullSelectionSync();
            // Auto-fit camera to scene on first load — zero GPU cost
            this._autoFitCameraOnce();
        }, 1000);

        // Cancel the timer if the bridge is disposed before the timeout fires
        this.unsubscribers.push(() => clearTimeout(timer));
    }

    /**
     * Auto-fit: positions the perspective camera to cover the entire floor-plan
     * bounding box on first load only. Pure vertex math — zero GPU overhead.
     *
     * Algorithm:
     *  1. Collect all vertex positions (mm) from every visible layer.
     *  2. Compute 2D bounding box (X/Z plane; vertices have no Y in scene coords).
     *  3. Place target at bounding-box centre, at floor height (Y=0 in 3D).
     *  4. Choose camera height and distance so the FOV frustum comfortably
     *     covers the footprint diagonal with a small margin.
     *  5. Send CAMERA_UPDATE with computed position + target.
     */
    private _autoFitCameraOnce(): void {
        if (this._hasAutoFit) return;

        const sceneState = useSceneStore.getState();
        const project = sceneState.project;
        if (!project || !project.layers) return;

        // ── Collect all vertices across all visible layers ──────────────────
        let minX = Infinity, maxX = -Infinity;
        let minY = Infinity, maxY = -Infinity; // Y here = 2D plan Y (= 3D Z)

        let vertexCount = 0;
        for (const layerId in project.layers) {
            const layer = project.layers[layerId];
            if (!layer.vertices) continue;
            for (const vid in layer.vertices) {
                const v = layer.vertices[vid];
                if (v.x < minX) minX = v.x;
                if (v.x > maxX) maxX = v.x;
                if (v.y < minY) minY = v.y;
                if (v.y > maxY) maxY = v.y;
                vertexCount++;
            }
        }

        // No geometry yet — skip; the flag stays false so we retry on next call
        if (vertexCount === 0 || !isFinite(minX)) return;

        this._hasAutoFit = true;

        // ── Convert mm → metres (3D world units) ────────────────────────────
        const MM = 1 / 1000;
        const cx = ((minX + maxX) / 2) * MM;   // 3D X centre
        const cz = ((minY + maxY) / 2) * MM;   // 3D Z centre
        const spanX = (maxX - minX) * MM;       // width in metres
        const spanZ = (maxY - minY) * MM;       // depth in metres

        // Use 10m as minimum span to avoid extreme close-ups on tiny rooms
        const span = Math.max(spanX, spanZ, 10);

        // ── Camera geometry ──────────────────────────────────────────────────
        // FOV in vertical (degrees); default from CAMERA_DEFAULTS is 50°
        const fovDeg = 50;
        const fovRad = (fovDeg * Math.PI) / 180;

        // Distance needed so the span fits within the FOV with a 30% padding margin
        const halfSpan = (span * 1.3) / 2;
        const distFromTarget = halfSpan / Math.tan(fovRad / 2);

        // Camera sits at ~45° elevation (equal horizontal & vertical distance)
        const elevation = distFromTarget * 0.75;   // Y height above target
        const backOffset = distFromTarget * 0.75;   // horizontal distance from target

        // Approach from front-left to give a classic 3D architectural view
        const camX = cx + backOffset * 0.7;
        const camZ = cz + backOffset * 0.7;
        const camY = Math.max(elevation, 3);        // always at least 3m above floor

        const position: [number, number, number] = [camX, camY, camZ];
        const target: [number, number, number] = [cx, 0, cz];

        console.log(
            `[SceneBridge] Auto-fit camera: span=${span.toFixed(1)}m ` +
            `center=(${cx.toFixed(1)}, ${cz.toFixed(1)}) ` +
            `cam=(${camX.toFixed(1)}, ${camY.toFixed(1)}, ${camZ.toFixed(1)})`
        );

        RenderWorkerManager.send('CAMERA_UPDATE', { position, target });
    }

    private _fullSceneSync(): void {
        // Reset snapshots so everything is treated as "added"
        this.prevWalls = {};
        this.prevVertices = {};
        this.prevHoles = {};
        this.prevItems = {};
        this.prevAreas = {};
        this.prevExternalAreas = {};
        this.prevStructures = {};
        this._diffAndSend(useSceneStore.getState().project, true);
    }

    private _fullLightingSync(): void {
        const ui = useUIStore.getState();
        this.prevLightingMode = ui.lightingMode;
        this.prevInteractionMode = ui.interactionMode3D;
        this.prevPerformanceMode = ui.performanceMode;
        this.prevTheme = ui.theme;
        RenderWorkerManager.send('LIGHTING_UPDATE', {
            mode: ui.interactionMode3D,
            lightingMode: ui.lightingMode,
            theme: ui.theme,
            quality: ui.performanceMode === 'LOW' ? 'LOW' : 'HIGH',
            performanceMode: ui.performanceMode,
            assetLightMetas: ui.assetLightMetas,
            sunAzimuth: ui.sunAzimuth,
            sunAltitude: ui.sunAltitude,
            nightLightOn: ui.nightLightOn,
            assetLightIntensity: ui.assetLightIntensity,
            assetLightTemperature: ui.assetLightTemperature,
            envUrl: ui.envUrl,
            envEnabled: ui.envEnabled,
            envBackground: ui.envBackground,
            realisticLightPreview: ui.realisticLightPreview,
        });
    }

    private _fullCameraSync(): void {
        const ui = useUIStore.getState();
        // NOTE: We do NOT send position on startup — CameraManager defaults handle that.
        // We only tell the worker the mode so it enables the correct camera/controls.
        let cameraType = ui.renderCameraType;
        if (ui.interactionMode3D === 'EDIT') cameraType = 'PERSPECTIVE';
        if (ui.interactionMode3D === 'WALK') cameraType = 'WALK';

        RenderWorkerManager.send('CAMERA_UPDATE', {
            mode: ui.interactionMode3D,
            cameraType,
            fov: ui.cameraFOV,
            clipping: ui.cameraClipping,
            height: ui.cameraHeight,
            tilt: ui.cameraTilt,
            correction: ui.cameraCorrection,
        });
    }

    private _fullSelectionSync(): void {
        const ui = useUIStore.getState();
        const activeLayer = useSceneStore.getState().activeLayer;
        const highlightEntities: Array<{ id: string; type: string }> = [];

        let groupX: number | undefined;
        let groupY: number | undefined;
        let groupAltitude: number | undefined;
        let groupRotation: number | undefined;
        let groupChildren: any[] | undefined;

        if (ui.selectedId && ui.selectedType) {
            if (ui.selectedType === 'group') {
                const group = activeLayer?.groups?.[ui.selectedId];
                if (group) {
                    groupX = group.x;
                    groupY = group.y;
                    groupAltitude = (group.altitude ?? 0) + (activeLayer?.altitude ?? 0);
                    groupRotation = group.rotation;
                    groupChildren = group.children;
                    if (group.children) {
                        for (const child of group.children) {
                            highlightEntities.push({ id: child.id, type: child.type });
                        }
                    }
                }
            } else {
                highlightEntities.push({ id: ui.selectedId, type: ui.selectedType });
            }
        } else if (ui.multiSelection && ui.multiSelection.length > 0) {
            for (const item of ui.multiSelection) {
                if (item.type === 'group') {
                    const group = activeLayer?.groups?.[item.id];
                    if (group?.children) {
                        for (const child of group.children) {
                            highlightEntities.push({ id: child.id, type: child.type });
                        }
                    }
                } else if (item.type) {
                    highlightEntities.push({ id: item.id, type: item.type });
                }
            }
        }

        RenderWorkerManager.send('SELECTION_UPDATE', {
            selectedId: ui.selectedId,
            selectedType: ui.selectedType,
            multiSelection: ui.multiSelection.map(item => ({ id: item.id, type: item.type })),
            highlightEntities,
            groupX,
            groupY,
            groupAltitude,
            groupRotation,
            groupChildren,
        });
    }

    // ── Worker message subscription ───────────────────────────────────────────

    private _subscribeToWorkerMessages(): void {
        const unsubHit = RenderWorkerManager.onMessage('RAYCAST_HIT', (payload: RaycastHitPayload) => {
            const ui = useUIStore.getState();
            const state = useSceneStore.getState();
            const activeLayer = state.activeLayer;

            let { wallId, holeId, itemId, structureId, areaId, customLightId } = payload;

            if (ui.interactionMode3D === 'EDIT' && state.project.showAllFloors) {
                if (wallId && !activeLayer?.lines?.[wallId]) wallId = null;
                if (holeId && !activeLayer?.holes?.[holeId]) holeId = null;
                if (itemId && !activeLayer?.items?.[itemId]) itemId = null;
                if (structureId && !activeLayer?.structures?.[structureId]) structureId = undefined;
                if (areaId && !activeLayer?.areas?.[areaId] && !activeLayer?.externalAreas?.[areaId]) areaId = undefined;
            }

            // Resolve parent group if applicable and not in group edit mode
            let resolvedId: string | null = null;
            let resolvedType: SelectionType = null;

            if (!ui.groupEditMode.active && activeLayer?.groups) {
                const hitId = itemId || structureId;
                if (hitId) {
                    for (const [groupId, group] of Object.entries(activeLayer.groups)) {
                        const hasChild = group.children?.some(c => c.id === hitId);
                        if (hasChild) {
                            resolvedId = groupId;
                            resolvedType = 'group';
                            break;
                        }
                    }
                }
            }

            if (resolvedType === 'group' && resolvedId) {
                if (payload.shiftKey) {
                    ui.addToSelection('group', resolvedId);
                } else {
                    ui.select('group', resolvedId);
                }
            } else if (itemId) {
                if (payload.shiftKey) {
                    ui.addToSelection('item', itemId);
                } else {
                    ui.select('item', itemId);
                }
            } else if (structureId) {
                if (payload.shiftKey) {
                    ui.addToSelection('structure', structureId);
                } else {
                    ui.select('structure', structureId);
                }
            } else if (wallId) {
                const face = payload.faceGroup === 0 ? 'right' : payload.faceGroup === 1 ? 'left' : null;
                if (face && !payload.ctrlKey) {
                    // Single click on a wall face → face-level selection
                    ui.selectFace(wallId, face);
                } else {
                    // Ctrl+click or edge click → full wall selection
                    ui.select('wall', wallId);
                }
            } else if (holeId) {
                ui.select('hole', holeId);
            } else if (customLightId) {
                ui.select('customLight', customLightId);
            } else if (areaId) {
                if (activeLayer?.externalAreas?.[areaId]) {
                    ui.select('external_area', areaId);
                } else {
                    ui.setPlacementMode(payload.isFloor ? 'FLOOR' : 'CEILING');
                    ui.select('area', areaId);
                }
            } else {
                ui.clearSelection();
            }
        });

        const unsubCam = RenderWorkerManager.onMessage('CAMERA_SYNC', (payload: CameraSyncPayload) => {
            this.receivingCameraSync = true;
            useCameraStore.getState().setCameraState(payload.position, payload.target, payload.fov, payload.rotationY);
            this.receivingCameraSync = false;
        });

        const unsubCompilingStart = RenderWorkerManager.onMessage('COMPILING_START', () => {
            // Trigger the 3D-specific sync loader
            useUIStore.getState().set3DSyncing(true);
        });

        const unsubCompilingEnd = RenderWorkerManager.onMessage('COMPILING_END', () => {
            // Hide the 3D-specific sync loader
            useUIStore.getState().set3DSyncing(false);
        });

        // ── Gizmo transform: only commit on final drag-end (isDragging=false) ──
        // During dragging the worker moves the LOD live (0-copy, no store writes).
        // On release we write back to sceneStore so the 2D plan stays in sync.
        const unsubTransform = RenderWorkerManager.onMessage('ITEM_TRANSFORM', (payload) => {
            if (payload.isDragging) return; // skip preview frames
            const { itemId, position, rotationY } = payload;
            // Convert metres → mm for sceneStore (which stores mm)
            const x = position[0] * 1000;
            const y = position[2] * 1000; // z in 3D = y in 2D plan
            const alt = position[1] * 1000;

            // Full 3-axis rotation from payload (present when X or Z gizmo was used)
            // Store convention for Y: negated radians; X and Z stored as-is
            const storeRotY = -rotationY;
            const storeRotX = payload.rotation?.[0] ?? 0;
            const storeRotZ = payload.rotation?.[2] ?? 0;

            const sceneState = useSceneStore.getState();
            const showAll = sceneState.project.showAllFloors;
            const layerAltitude = showAll ? (sceneState.activeLayer?.altitude ?? 0) : 0;
            const localAlt = alt - layerAltitude;

            useSceneStore.getState().updateItem(itemId, {
                x,
                y,
                rotation: storeRotY,
                rotationX: storeRotX !== 0 ? storeRotX : undefined,
                rotationZ: storeRotZ !== 0 ? storeRotZ : undefined,
                parent_wall_id: (payload as any).parentWallId ?? undefined,
                parent_wall_side: (payload as any).parentWallSide ?? undefined,
                properties: {
                    ...(sceneState.activeLayer?.items?.[itemId]?.properties ?? {}),
                    altitude: { length: localAlt },
                },
            } as any);
        });

        const unsubStructureTransform = RenderWorkerManager.onMessage('STRUCTURE_TRANSFORM', (payload) => {
            if (payload.isDragging) return;
            const { structureId, x, y, altitude, rotation, rotation_full } = payload;

            const storeRotX = rotation_full?.[0] ?? 0;
            const storeRotZ = rotation_full?.[2] ?? 0;

            const sceneState = useSceneStore.getState();
            const showAll = sceneState.project.showAllFloors;
            const layerAltitude = showAll ? (sceneState.activeLayer?.altitude ?? 0) : 0;
            const localAlt = altitude - layerAltitude;

            useSceneStore.getState().updateStructure(structureId, {
                x,
                y,
                rotation: -rotation,
                rotationX: storeRotX !== 0 ? storeRotX : undefined,
                rotationZ: storeRotZ !== 0 ? storeRotZ : undefined,
                properties: {
                    ...(sceneState.activeLayer?.structures?.[structureId]?.properties ?? {}),
                    altitude: { length: localAlt },
                },
            });
        });

        const unsubCustomLightTransform = RenderWorkerManager.onMessage('CUSTOM_LIGHT_TRANSFORM', (payload) => {
            if (payload.isDragging) return;
            const { lightId, x, y, altitude, rotationY } = payload;

            const sceneState = useSceneStore.getState();
            const showAll = sceneState.project.showAllFloors;
            const layerAltitude = showAll ? (sceneState.activeLayer?.altitude ?? 0) : 0;
            const localAlt = altitude - layerAltitude;

            useSceneStore.getState().updateCustomLight(lightId, {
                x,
                y,
                altitude: localAlt,
                rotationY,
            });
        });

        const unsubGroupTransform = RenderWorkerManager.onMessage('GROUP_TRANSFORM', (payload) => {
            if (payload.isDragging) return;
            const { groupId, x, y, altitude, rotation } = payload;

            const sceneState = useSceneStore.getState();
            const showAll = sceneState.project.showAllFloors;
            const layerAltitude = showAll ? (sceneState.activeLayer?.altitude ?? 0) : 0;
            const localAlt = altitude - layerAltitude;

            useSceneStore.getState().mutate((f) => {
                if (!f.groups) return;
                const group = f.groups[groupId];
                if (!group) return;

                // 1. Calculate and apply Altitude delta to children
                const currentAlt = group.altitude ?? 0;
                const dAlt = localAlt - currentAlt;

                // 2. Calculate and apply Rotation delta to child offsets, original rotations, and positions
                const deltaRot = rotation - group.rotation;
                const cos = Math.cos(deltaRot);
                const sin = Math.sin(deltaRot);

                const newChildren = group.children.map(child => {
                    const newOx = child.offsetX * cos - child.offsetY * sin;
                    const newOy = child.offsetX * sin + child.offsetY * cos;
                    const newX = x + newOx;
                    const newY = y + newOy;
                    const newRot = child.originalRotation + rotation;

                    if (child.type === 'item' && f.items[child.id]) {
                        const item = f.items[child.id];
                        const childCurrentAlt = item.properties?.altitude?.length ?? 0;
                        f.items[child.id] = {
                            ...item,
                            x: newX,
                            y: newY,
                            rotation: newRot,
                            properties: {
                                ...item.properties,
                                altitude: { ...item.properties?.altitude, length: childCurrentAlt + dAlt }
                            }
                        };
                    } else if (child.type === 'structure' && f.structures[child.id]) {
                        const s = f.structures[child.id];
                        const childCurrentAlt = s.properties?.altitude?.length ?? 0;
                        f.structures[child.id] = {
                            ...s,
                            x: newX,
                            y: newY,
                            rotation: newRot,
                            properties: {
                                ...s.properties,
                                altitude: { ...s.properties?.altitude, length: childCurrentAlt + dAlt }
                            }
                        };
                    }
                    return { ...child, offsetX: newOx, offsetY: newOy };
                });

                f.groups[groupId] = {
                    ...group,
                    x,
                    y,
                    altitude: localAlt,
                    rotation,
                    children: newChildren
                };
            }, true);
        });

        // ── Placement commit: worker → sceneStore ──────────────────────────────────────────────────
        // PLACEMENT_RESULT fires each time the user left-clicks in placement mode.
        // We call the same sceneStore actions as the 2D editor.
        const unsubPlacement = RenderWorkerManager.onMessage('PLACEMENT_RESULT', (payload: PlacementResultPayload) => {
            this._commitPlacement(payload);
        });

        this.unsubscribers.push(unsubHit, unsubCam, unsubTransform, unsubStructureTransform, unsubCustomLightTransform, unsubGroupTransform, unsubCompilingStart, unsubCompilingEnd, unsubPlacement);

        // ── Material editor close → dismiss the editor dialog ──
        const unsubMatClose = RenderWorkerManager.onMessage('MATERIAL_EDITOR_CLOSED', () => {
            const { editorDialog } = useUIStore.getState();
            if (editorDialog.type === 'material_editor') {
                useUIStore.getState().closeEditorDialog();
            }
        });
        this.unsubscribers.push(unsubMatClose);
    }

    // ── Placement commit (worker PLACEMENT_RESULT → sceneStore) ──────────────────────────────

    private _commitPlacement(payload: PlacementResultPayload): void {
        const scene = useSceneStore.getState();
        const ui = useUIStore.getState();
        const layer = scene.activeLayer;

        // ─ Item (furniture / fixture) ───────────────────────────────────────────────
        if (payload.mode === 'item') {
            const p = ui.previewItem;
            if (!p) return;
            scene.addItem({
                x: payload.x,
                y: payload.y,
                rotation: -payload.rotation,    // sceneStore convention: negated
                flipX: false,
                flipZ: false,
                assetId: p.assetId ?? '',
                mounting_type: p.mounting_type,
                type: p.name ?? 'item',
                name: p.name ?? 'item',
                prototype: 'items',
                visible: true,
                selected: false,
                properties: {
                    width: { length: p.width },
                    depth: { length: p.depth },
                    height: { length: p.height },
                    altitude: { length: payload.altitude },
                },
                asset_urls: p.asset_urls as any ?? { GLB_File_URL: null },
            });
        }

        // ─ Hole (door / window) ───────────────────────────────────────────────────
        else if (payload.mode === 'hole') {
            const h = ui.previewHole;
            if (!h || !payload.wallId) return;

            const wall = layer?.lines[payload.wallId];
            if (!wall) return;
            const va = layer?.vertices[wall.vertices[0]];
            const vb = layer?.vertices[wall.vertices[1]];
            if (!va || !vb) return;

            // Project payload world position (mm) onto wall centre-line to get offset (mm)
            const dx = vb.x - va.x, dy = vb.y - va.y;
            const lenSq = dx * dx + dy * dy;
            const wallLen = Math.sqrt(lenSq);
            let offsetMm = wallLen / 2; // centre fallback
            if (lenSq > 0) {
                const t = ((payload.x - va.x) * dx + (payload.y - va.y) * dy) / lenSq;
                const half = h.width / 2;
                offsetMm = Math.max(half, Math.min(wallLen - half, t * wallLen));
            }

            scene.addHole(payload.wallId, {
                line: payload.wallId,
                offset: offsetMm,
                flipX: false,
                flipZ: false,
                type: (h.type === 'window' ? 'window' : 'door') as any,
                name: h.name ?? 'door',
                prototype: 'holes',
                visible: true,
                selected: false,
                properties: {
                    width: { length: h.width },
                    height: { length: h.height },
                    altitude: { length: h.altitude ?? 0 },
                    thickness: { length: h.thickness },
                },
                asset_urls: h.asset_urls as any ?? { GLB_File_URL: null },
            });
        }

        // ─ Structure ───────────────────────────────────────────────────────────────
        else if (payload.mode === 'structure') {
            const s = ui.previewStructure;
            if (!s) return;
            const sType = s.structure_type;
            const stairSub = s.stair_subtype;

            // Build properties with type-specific defaults (all in MM)
            const baseProps: any = {
                width: { length: s.width || 500 },
                depth: { length: s.depth || 500 },
                height: { length: s.height || 3048 },
                altitude: { length: payload.altitude || s.altitude || 0 },
            };

            // Add stair properties for staircases
            if (sType === 'staircase') {
                const isMultiFlight = stairSub && ['l_shaped', 'u_shaped', 'winder'].includes(stairSub);
                baseProps.stair = {
                    total_height: 3048,
                    stair_type: stairSub || 'straight',
                    width: s.width || 1000,
                    flights: isMultiFlight ? [
                        { id: 'flight-1', step_count: 6, riser_height: 152.4, tread_depth: 254, width: s.width || 1000, direction: 'forward' },
                        { id: 'flight-2', step_count: 6, riser_height: 152.4, tread_depth: 254, width: s.width || 1000, direction: 'left' },
                    ] : [
                        { id: 'flight-1', step_count: 12, riser_height: 152.4, tread_depth: 254, width: s.width || 1000, direction: 'forward' },
                    ],
                    auto_calculate_steps: true,
                    bottom_type: 'stepped',
                    turn_direction: 'left',
                };
            }

            // Add step properties 
            if (sType === 'step') {
                baseProps.stair = {
                    total_height: 750,
                    stair_type: 'straight',
                    width: s.width || 1000,
                    flights: [
                        { id: 'flight-1', step_count: 5, riser_height: 150, tread_depth: 250, width: s.width || 1000, direction: 'forward' },
                    ],
                    auto_calculate_steps: true,
                };
            }

            // Add ramp properties 
            if (sType === 'ramp') {
                baseProps.slope = 10;
                baseProps.run_length = { length: 2000 };
            }

            // Add false ceiling properties 
            if (sType === 'falseceiling') {
                baseProps.drop_height = { length: 200 };
                baseProps.pattern_type = 'coffered';
            }

            // Build materials
            const defaultMat = { color: '#999999', repeat: [1, 1] as [number, number] };
            let materials: any = undefined;
            if (sType === 'squarecolumn' || sType === 'circlecolumn') materials = { Column: defaultMat };
            else if (sType === 'beam') materials = { Beam: defaultMat };
            else if (sType === 'staircase') materials = {
                StaircaseTop: defaultMat, StaircaseBottom: defaultMat, StaircaseSides: defaultMat,
                LandingTop: defaultMat, LandingBottom: defaultMat, LandingSides: defaultMat,
            };
            else if (sType === 'step') materials = { Step: defaultMat };
            else if (sType === 'ramp') materials = { Ramp: defaultMat };
            else if (sType === 'falseceiling') materials = {
                'False Ceiling': { ...defaultMat, color: '#ffb87a' },
                'Drop Section': defaultMat,
            };

            scene.addStructure({
                x: payload.x,
                y: payload.y,
                offset: 0,
                rotation: -payload.rotation,
                flipX: false,
                flipZ: false,
                structure_type: sType as any,
                type: 'structure',
                name: sType,
                prototype: 'structures',
                visible: true,
                selected: false,
                isLock: false,
                properties: baseProps,
                materials: materials,
            });

            ui.setPreviewStructure(null);
            ui.clearSelection();
            ui.setTool('select');
        }

        // ─ Custom Light ───────────────────────────────────────────────────────────
        else if (payload.mode === 'customLight') {
            const p = ui.previewCustomLight;
            if (!p) return;
            scene.addCustomLight({
                name: 'Light',
                category: 'basic',
                lightType: p.lightType,
                x: payload.x,
                y: payload.y,
                altitude: payload.altitude,
                rotationY: -payload.rotation,
                tiltAngle: 0,
                coneAngle: 45,
                color: '#ffffff',
                colorTemp: 4000,
                brightness: 1,
                isOn: true,
                castShadow: false,
            });

            ui.setPreviewCustomLight(null);
            ui.clearSelection();
            ui.setTool('select');
        }

    }
}
