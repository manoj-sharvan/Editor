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
import { useUIStore } from '../../../store/uiStore';
import { useCameraStore } from '../../../store/cameraStore';
import { RenderWorkerManager } from '../core/RenderWorkerManager';
import { computeJoins, lOff, rOff } from '../../../core/geometry/wallGeometry';

import type {
    WireWall, WireItem, WireArea, SceneUpdatePayload,
    RaycastHitPayload, CameraSyncPayload, WireHole,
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
        }));

    return {
        id,
        type: 'wall',
        footprint,
        height: wall.properties.height.length,
        thickness: wall.properties.thickness.length,
        holes: wireHoles,
        visible: wall.visible !== false && wall.properties?.visible !== false,
        transparent,
        innerMaterial: wall.inner_properties?.material,
        outerMaterial: wall.outer_properties?.material,
    };
}

function itemToWire(id: string, item: Item): WireItem {
    const glbUrl = toAbsoluteUrl(item.asset_urls?.GLB_File_URL);

    const posX = (item.x ?? 0) * MMTOM;
    const posZ = (item.y ?? 0) * MMTOM;
    const posY = (item.properties?.altitude?.length ?? 0) * MMTOM;

    return {
        id,
        type: 'item',
        glbUrl,
        position: [posX, posY, posZ],
        rotation: [0, -(item.rotation ?? 0), 0],
        // flip only — actual size scaling done in worker from itemWidth/Depth/Height
        scale: [item.flipX ? -1 : 1, 1, item.flipZ ? -1 : 1],
        visible: item.visible !== false,
        // Physical dimensions in mm — worker scales GLB bounding-box to exactly these
        itemWidth: item.properties?.width?.length ?? 1000,
        itemDepth: item.properties?.depth?.length ?? 600,
        itemHeight: item.properties?.height?.length ?? 800,
    };
}

function areaToWire(id: string, area: Area, layer: Layer): WireArea | null {
    // Area.vertices is the enclosing vertex id array
    const vids = area.vertices;
    if (!vids || vids.length < 3) return null;

    const perimeter: number[] = [];
    for (const vid of vids) {
        const v = layer.vertices[vid];
        if (v) perimeter.push(v.x, v.y);
    }
    if (perimeter.length < 6) return null;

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
    };
}

function externalAreaToWire(id: string, ea: any, layer: Layer): WireArea | null {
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
    };
}

// ── SceneBridge ───────────────────────────────────────────────────────────────

export class SceneBridge {
    private canvas: HTMLCanvasElement;
    private unsubscribers: (() => void)[] = [];

    // Snapshots for diff computation
    private prevWalls: Record<string, Line> = {};
    private prevVertices: Record<string, Vertex> = {};
    private prevHoles: Record<string, Hole> = {};
    private prevItems: Record<string, Item> = {};
    private prevAreas: Record<string, Area> = {};
    private prevExternalAreas: Record<string, any> = {};

    private prevLightingMode = 'day';
    private prevInteractionMode = 'EDIT';
    private prevWallTransparency = false;
    private prevPerformanceMode = 'BALANCED';
    private prevTheme = 'light';

    // Camera sync back-pressure — don't echo if worker is the source
    private receivingCameraSync = false;

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
    }

    // ── Lifecycle ─────────────────────────────────────────────────────────────

    start(): void {
        this._subscribeToStores();
        this._attachInputEvents();
        this._subscribeToWorkerMessages(); // must come before _waitForReady
        this._waitForReady();
    }

    dispose(): void {
        this.unsubscribers.forEach(u => u());
        this.unsubscribers = [];
        this._detachInputEvents();
    }

    // ── Store subscriptions ───────────────────────────────────────────────────

    private _subscribeToStores(): void {
        // Scene store — wall/vertex/hole/item/area diffs
        const sceneSub = useSceneStore.subscribe((state, _prev) => {
            this._diffAndSend(state.activeLayer);
        });
        this.unsubscribers.push(sceneSub);

        // UI store — lighting, interactionMode, wallTransparency, performanceMode
        const uiSub = useUIStore.subscribe((state, prev) => {
            if (state.wallTransparency !== this.prevWallTransparency) {
                this.prevWallTransparency = state.wallTransparency;
                RenderWorkerManager.send('SCENE_UPDATE', { wallTransparency: state.wallTransparency });
            }

            if (
                state.lightingMode !== this.prevLightingMode ||
                state.interactionMode3D !== this.prevInteractionMode ||
                state.performanceMode !== this.prevPerformanceMode ||
                state.theme !== this.prevTheme ||
                state.assetLightMetas !== prev.assetLightMetas
            ) {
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
                    assetLightMetas: state.assetLightMetas,
                });

                // Also propagate mode change to camera
                const cam = useCameraStore.getState();
                RenderWorkerManager.send('CAMERA_UPDATE', {
                    position: cam.position,
                    target: cam.target,
                    fov: state.interactionMode3D === 'WALK' ? 60 : 50,
                    mode: state.interactionMode3D,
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
    }

    // ── Scene diff ────────────────────────────────────────────────────────────

    private _diffAndSend(layer: Layer): void {
        const walls = layer.lines ?? {};
        const vertices = layer.vertices ?? {};
        const holes = layer.holes ?? {};
        const items = layer.items ?? {};
        const areas = layer.areas ?? {};

        const transparent = useUIStore.getState().wallTransparency;
        const joins = computeJoins(walls, vertices);

        const adds: Exclude<SceneUpdatePayload['adds'], undefined> = [];
        const updates: Exclude<SceneUpdatePayload['updates'], undefined> = [];
        const removes: string[] = [];

        // ── Walls ────────────────────────────────────────────────────────────
        const prevWallIds = new Set(Object.keys(this.prevWalls));
        const nextWallIds = new Set(Object.keys(walls));

        prevWallIds.forEach(id => { if (!nextWallIds.has(id)) removes.push(id); });

        nextWallIds.forEach(id => {
            const wall = walls[id];
            const v0 = vertices[wall.vertices[0]];
            const v1 = vertices[wall.vertices[1]];

            const changed =
                !prevWallIds.has(id) ||
                wall !== this.prevWalls[id] ||
                v0 !== this.prevVertices[wall.vertices[0]] ||
                v1 !== this.prevVertices[wall.vertices[1]] ||
                (wall.holes ?? []).some((hid: string) => holes[hid] !== this.prevHoles[hid]);

            if (changed) {
                const wire = wallToWire(id, wall, vertices, holes, joins, transparent);
                if (!wire) return;
                if (prevWallIds.has(id)) updates.push({ id, changes: wire });
                else adds.push(wire);
            }
        });

        // ── Items ────────────────────────────────────────────────────────────
        const prevItemIds = new Set(Object.keys(this.prevItems));
        const nextItemIds = new Set(Object.keys(items));

        prevItemIds.forEach(id => { if (!nextItemIds.has(id)) removes.push(id); });

        let isItemChanged = false;
        nextItemIds.forEach(id => {
            if (items[id] !== this.prevItems[id]) {
                isItemChanged = true;
                const wire = itemToWire(id, items[id]);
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
                        y: (alt + h * 0.8) * MMTOM, // Bulb approx 80% up the physical mesh bounding box
                        z: item.y * MMTOM,
                    });
                }
            }

            // High-performance light array equality check (No JSON.stringify!)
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
            
            if (metasChanged) {
                useUIStore.getState().setAssetLightMetas(lightMetas);
            }
        }

        // ── Areas ────────────────────────────────────────────────────────────
        const prevAreaIds = new Set(Object.keys(this.prevAreas));
        const nextAreaIds = new Set(Object.keys(areas));

        prevAreaIds.forEach(id => { if (!nextAreaIds.has(id)) removes.push(id); });

        nextAreaIds.forEach(id => {
            const area = areas[id];
            const areaChanged = area !== this.prevAreas[id];
            const vertexChanged = !areaChanged && (area.vertices as string[] | undefined)?.some(
                (vid: string) => vertices[vid] !== this.prevVertices[vid],
            ) === true;

            if (areaChanged || vertexChanged) {
                const wire = areaToWire(id, area, layer);
                if (!wire) return;
                if (prevAreaIds.has(id)) updates.push({ id, changes: wire });
                else adds.push(wire);
            }
        });

        // ── External Areas ───────────────────────────────────────────────────
        const externalAreas = layer.externalAreas || {};
        const prevExtAreaIds = new Set(Object.keys(this.prevExternalAreas));
        const nextExtAreaIds = new Set(Object.keys(externalAreas));

        prevExtAreaIds.forEach(id => { if (!nextExtAreaIds.has(id)) removes.push(id); });

        nextExtAreaIds.forEach(id => {
            const ea = externalAreas[id];
            const eaChanged = ea !== this.prevExternalAreas[id];
            const vertexChanged = !eaChanged && (ea.vertices as string[] | undefined)?.some(
                (vid: string) => vertices[vid] !== this.prevVertices[vid],
            ) === true;

            if (eaChanged || vertexChanged) {
                const wire = externalAreaToWire(id, ea, layer);
                if (!wire) return;
                if (prevExtAreaIds.has(id)) updates.push({ id, changes: wire });
                else adds.push(wire);
            }
        });

        if (adds.length > 0 || updates.length > 0 || removes.length > 0) {
            RenderWorkerManager.send('SCENE_UPDATE', { adds, updates, removes });
        }

        // Save snapshots
        this.prevWalls = walls;
        this.prevVertices = vertices;
        this.prevHoles = holes;
        this.prevItems = items;
        this.prevAreas = areas;
        this.prevExternalAreas = externalAreas;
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
        }, 1000);

        // Cancel the timer if the bridge is disposed before the timeout fires
        this.unsubscribers.push(() => clearTimeout(timer));
    }

    private _fullSceneSync(): void {
        // Reset snapshots so everything is treated as "added"
        this.prevWalls = {};
        this.prevVertices = {};
        this.prevHoles = {};
        this.prevItems = {};
        this.prevAreas = {};
        this.prevExternalAreas = {};
        this._diffAndSend(useSceneStore.getState().activeLayer);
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
        });
    }

    private _fullCameraSync(): void {
        const ui = useUIStore.getState();
        // NOTE: Do NOT send the cameraStore position on initial startup.
        // The cameraStore default is in 2D-editor mm units ([0, 5000, 5000]).
        // The render worker initialises its camera to a sensible 3D position
        // (7, 5, 7 metres) in handleInit, and then sends CAMERA_SYNC back to
        // update the store. Sending the mm-scale position overrides the worker
        // camera and places it 5km away — causing a blank screen.
        //
        // We only need to send mode + fov so the worker knows the interaction mode.
        RenderWorkerManager.send('CAMERA_UPDATE', {
            position: [7, 5, 7] as [number, number, number],
            target: [0, 0, 0] as [number, number, number],
            fov: 50,
            mode: ui.interactionMode3D,
        });
    }

    // ── Worker message subscription ───────────────────────────────────────────

    private _subscribeToWorkerMessages(): void {
        const unsubHit = RenderWorkerManager.onMessage('RAYCAST_HIT', (payload: RaycastHitPayload) => {
            const ui = useUIStore.getState();

            if (payload.wallId) {
                ui.select('wall', payload.wallId);
            } else if (payload.holeId) {
                ui.select('hole', payload.holeId);
            } else if (payload.itemId) {
                ui.select('item', payload.itemId);
            } else if (payload.areaId) {
                if (useSceneStore.getState().activeLayer?.externalAreas?.[payload.areaId]) {
                    ui.select('external_area', payload.areaId);
                } else {
                    // Set placementMode so the toolbar shows "Floor Editor" vs "Ceiling Editor"
                    ui.setPlacementMode(payload.isFloor ? 'FLOOR' : 'CEILING');
                    // Select the area — SelectionContextMenu (3D) maps selectedType='area' → EntityType 'floor'
                    ui.select('area', payload.areaId);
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

        // ── Gizmo transform: only commit on final drag-end (isDragging=false) ──
        // During dragging the worker moves the LOD live (0-copy, no store writes).
        // On release we write back to sceneStore so the 2D plan stays in sync.
        const unsubTransform = RenderWorkerManager.onMessage('ITEM_TRANSFORM', (payload) => {
            if (payload.isDragging) return; // skip preview frames
            const { itemId, position, rotationY } = payload;
            // Convert metres → mm for sceneStore (which stores mm)
            const x   = position[0] * 1000;
            const y   = position[2] * 1000; // z in 3D = y in 2D plan
            const alt = position[1] * 1000;
            useSceneStore.getState().updateItem(itemId, {
                x,
                y,
                rotation: -rotationY,           // sceneStore uses negated radians
                properties: {
                    // Merge altitude — keep existing props intact by spreading
                    ...(useSceneStore.getState().activeLayer?.items?.[itemId]?.properties ?? {}),
                    altitude: { length: alt },
                },
            });
        });

        this.unsubscribers.push(unsubHit, unsubCam, unsubTransform);
    }

    // ── Input event proxying ──────────────────────────────────────────────────

    private _boundHandlers: Record<string, EventListener> = {};

    private _attachInputEvents(): void {
        const canvas = this.canvas;

        const makeHandler = (eventType: string, options?: AddEventListenerOptions) => {
            const handler = (e: Event) => {
                const rect = canvas.getBoundingClientRect();
                const p = e as PointerEvent & MouseEvent & WheelEvent & KeyboardEvent;

                RenderWorkerManager.send('INPUT_EVENT', {
                    eventType: eventType as any,
                    x: 'clientX' in p ? p.clientX : undefined,
                    y: 'clientY' in p ? p.clientY : undefined,
                    button: 'button' in p ? p.button : undefined,
                    buttons: 'buttons' in p ? (p as PointerEvent).buttons : undefined,
                    ctrlKey: p.ctrlKey,
                    metaKey: p.metaKey,
                    shiftKey: p.shiftKey,
                    deltaY: 'deltaY' in p ? p.deltaY : undefined,
                    key: 'key' in p ? p.key : undefined,
                    canvasLeft: rect.left,
                    canvasTop: rect.top,
                    canvasWidth: rect.width,
                    canvasHeight: rect.height,
                });

                if (eventType === 'WHEEL' || eventType === 'CONTEXT_MENU') e.preventDefault();
            };
            this._boundHandlers[eventType] = handler as EventListener;
            return { handler, options };
        };

        const ev = (name: string, target: EventTarget, eventType: string, opts?: AddEventListenerOptions) => {
            const { handler, options } = makeHandler(eventType, opts);
            target.addEventListener(name, handler, options);
        };

        ev('pointerdown', canvas, 'POINTER_DOWN', { passive: false });
        ev('pointerup', canvas, 'POINTER_UP', { passive: false });
        ev('pointermove', canvas, 'POINTER_MOVE', { passive: true });
        ev('click', canvas, 'CLICK', { passive: false });
        ev('contextmenu', canvas, 'CONTEXT_MENU', { passive: false });
        ev('wheel', canvas, 'WHEEL', { passive: false });
        ev('keydown', window, 'KEY_DOWN', { passive: false });
        ev('keyup', window, 'KEY_UP', { passive: false });
    }

    private _detachInputEvents(): void {
        const canvas = this.canvas;
        const h = this._boundHandlers;

        const remove = (target: EventTarget, domName: string, key: string) => {
            if (h[key]) target.removeEventListener(domName, h[key]);
        };

        remove(canvas, 'pointerdown', 'POINTER_DOWN');
        remove(canvas, 'pointerup', 'POINTER_UP');
        remove(canvas, 'pointermove', 'POINTER_MOVE');
        remove(canvas, 'click', 'CLICK');
        remove(canvas, 'contextmenu', 'CONTEXT_MENU');
        remove(canvas, 'wheel', 'WHEEL');
        remove(window, 'keydown', 'KEY_DOWN');
        remove(window, 'keyup', 'KEY_UP');
        this._boundHandlers = {};
    }
}
