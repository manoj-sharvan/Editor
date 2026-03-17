import './mockDOM';
import { Application, Container, Graphics, Text } from 'pixi.js';
import RBush from 'rbush';
import type { InitPayload, PatchFloorPayload, PatchUIPayload, DomEventPayload, WorkerMessage } from './types';
import type { Wall } from '../../../core/models/Scene';
import { drawGrid } from '../layers/GridLayer';
import { drawWall2D, makeDimensionLabel, updateDimensionLabel } from '../components/Wall2D';
import { drawArea2D, makeAreaLabel, updateAreaLabel } from '../components/Area2D';
import { drawVertex2D } from '../components/Vertex2D';
import { drawHolePreview2D } from '../components/HolePreview2D';
import { drawItemPreview2D } from '../components/ItemPreview2D';
import { snapPoint, snapToWallLine } from '../../../core/geometry/snapping';
import { computeJoins } from '../../../core/geometry/wallGeometry';
import { formatDimension } from '../../../core/utils/units';
import {
    computeHolePoints,
    validateHolePlacement,
    checkItemOverlap,
    computeItemSnapping,
} from '../../../core/geometry/wallGeometry';

// ─────────────────────────────────────────────────────────────────────────────
// Graphics pool entry types
// ─────────────────────────────────────────────────────────────────────────────
interface WallPoolEntry { gfx: Graphics; label: Container | null }
interface AreaPoolEntry { gfx: Graphics; label: Container | null }

// ─────────────────────────────────────────────────────────────────────────────
// WorkerSpatialIndex
// Owns two persistent R-trees (walls + vertices) that are updated incrementally
// on every PATCH_FLOOR delta. All hot interaction paths query these trees
// instead of doing O(n) linear scans over the full scene.
// ─────────────────────────────────────────────────────────────────────────────
interface WallBox { minX: number; minY: number; maxX: number; maxY: number; wallId: string; }
interface VertBox { minX: number; minY: number; maxX: number; maxY: number; vertId: string; }

class WorkerSpatialIndex {
    private wallTree = new RBush<WallBox>();
    private vertTree = new RBush<VertBox>();

    // Called after every PATCH_FLOOR merge — only touches changed / removed IDs.
    patch(
        patch: PatchFloorPayload,
        floor: { walls: any; vertices: any }
    ) {
        // ── Walls ────────────────────────────────────────────────────────────
        const removedWalls = patch.removed?.walls ?? [];
        const changedWalls = Object.keys(patch.walls ?? {});

        if (removedWalls.length || changedWalls.length) {
            // Remove stale entries for changed + deleted walls
            const toRemove: WallBox[] = [];
            this.wallTree.all().forEach(item => {
                if (removedWalls.includes(item.wallId) || changedWalls.includes(item.wallId)) {
                    toRemove.push(item);
                }
            });
            toRemove.forEach(item => this.wallTree.remove(item, (a, b) => a.wallId === b.wallId));

            // Re-insert changed walls (skip removed ones)
            const toInsert: WallBox[] = [];
            for (const wid of changedWalls) {
                const wall = floor.walls[wid];
                if (!wall) continue;
                const va = floor.vertices[wall.vertices[0]];
                const vb = floor.vertices[wall.vertices[1]];
                if (!va || !vb) continue;
                const half = (wall.properties?.thickness?.length ?? 200) / 2;
                toInsert.push({
                    minX: Math.min(va.x, vb.x) - half,
                    minY: Math.min(va.y, vb.y) - half,
                    maxX: Math.max(va.x, vb.x) + half,
                    maxY: Math.max(va.y, vb.y) + half,
                    wallId: wid,
                });
            }
            if (toInsert.length) this.wallTree.load(toInsert);
        }

        // ── Vertices ─────────────────────────────────────────────────────────
        const removedVerts = patch.removed?.vertices ?? [];
        const changedVerts = Object.keys(patch.vertices ?? {});

        if (removedVerts.length || changedVerts.length) {
            const toRemove: VertBox[] = [];
            this.vertTree.all().forEach(item => {
                if (removedVerts.includes(item.vertId) || changedVerts.includes(item.vertId)) {
                    toRemove.push(item);
                }
            });
            toRemove.forEach(item => this.vertTree.remove(item, (a, b) => a.vertId === b.vertId));

            const toInsert: VertBox[] = [];
            for (const vid of changedVerts) {
                const v = floor.vertices[vid];
                if (!v) continue;
                toInsert.push({ minX: v.x, minY: v.y, maxX: v.x, maxY: v.y, vertId: vid });
            }
            if (toInsert.length) this.vertTree.load(toInsert);
        }

        // ── When vertices move, walls attached to them need bbox refresh ──
        // (walls are split/created on the main thread, so their PATCH_FLOOR
        //  entry always comes with the vertex patch — the loop above handles it.)
    }

    /** Wall IDs whose bounding box overlaps a circle of radius `r` at (cx, cy). */
    wallsNear(cx: number, cy: number, r: number): string[] {
        return this.wallTree.search({
            minX: cx - r, minY: cy - r,
            maxX: cx + r, maxY: cy + r,
        }).map(b => b.wallId);
    }

    /** Wall objects (resolved from floor) whose bbox intersects the given AABB. */
    wallsInBox(
        minX: number, minY: number, maxX: number, maxY: number,
        floor: { walls: any }
    ): Wall[] {
        return this.wallTree
            .search({ minX, minY, maxX, maxY })
            .map(b => floor.walls[b.wallId])
            .filter(Boolean);
    }

    /** Vertex IDs within radius `r` of (cx, cy). */
    vertsNear(cx: number, cy: number, r: number): string[] {
        return this.vertTree.search({
            minX: cx - r, minY: cy - r,
            maxX: cx + r, maxY: cy + r,
        }).map(b => b.vertId);
    }

    /** Full rebuild from scratch (used after INIT with an existing floor). */
    rebuild(floor: { walls: any; vertices: any }) {
        this.wallTree.clear();
        this.vertTree.clear();

        const wallItems: WallBox[] = [];
        for (const [wid, wall] of Object.entries<any>(floor.walls)) {
            const va = floor.vertices[wall.vertices[0]];
            const vb = floor.vertices[wall.vertices[1]];
            if (!va || !vb) continue;
            const half = (wall.properties?.thickness?.length ?? 200) / 2;
            wallItems.push({
                minX: Math.min(va.x, vb.x) - half,
                minY: Math.min(va.y, vb.y) - half,
                maxX: Math.max(va.x, vb.x) + half,
                maxY: Math.max(va.y, vb.y) + half,
                wallId: wid,
            });
        }
        if (wallItems.length) this.wallTree.load(wallItems);

        const vertItems: VertBox[] = [];
        for (const [vid, v] of Object.entries<any>(floor.vertices)) {
            vertItems.push({ minX: v.x, minY: v.y, maxX: v.x, maxY: v.y, vertId: vid });
        }
        if (vertItems.length) this.vertTree.load(vertItems);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// EditorWorker — Enterprise Dual-Engine Renderer
// ALL geometry computation lives here. Main thread holds state only.
// ─────────────────────────────────────────────────────────────────────────────
class EditorWorker {
    private app!: Application;

    // Scene layers
    private rootC!: Container;
    private gridGfx!: Graphics;
    private areasC!: Container;
    private itemsC!: Container;
    private wallsC!: Container;
    private overlayGfx!: Graphics;
    private vertsC!: Container;

    // ── Local floor copy (worker-owned, updated via PATCH_FLOOR) ──────────
    private activeFloor: any = { walls: {}, vertices: {}, areas: {}, holes: {}, items: {} };

    // ── Joins are computed HERE, never on the main thread ─────────────────
    private activeJoins: Map<string, any> = new Map();

    // ── UI state (updated via PATCH_UI) ───────────────────────────────────
    private ui: Required<PatchUIPayload> = {
        tool: 'select',
        selectedId: null,
        selectedType: null,
        gridVisible: true,
        snapToGrid: true,
        snapToVertex: true,
        showDimensions: true,
        zoom: 1,
        panX: 0,
        panY: 0,
        theme: 'dark',
        unit: 'mm',
        lineVisibility: 'both',
        areaVisibility: 'area',
    };

    private pixiReady = false;


    // Pan/Zoom sync throttling
    private lastUISyncTime: number = 0;
    private uiSyncTimeout: any = null;
    // ─────────────────────────────────────────────────────────────────────
    // Throttled UI Sync
    // ─────────────────────────────────────────────────────────────────────
    private syncUIToMain(force: boolean = false) {
        const now = Date.now();
        const payload = { zoom: this.ui.zoom, panX: this.ui.panX, panY: this.ui.panY };

        if (force) {
            if (this.uiSyncTimeout) clearTimeout(this.uiSyncTimeout);
            this.lastUISyncTime = now;
            self.postMessage({ type: 'COMMIT_ZOOM', payload }); // Original line
            return;
        }

        // 100ms throttle (10Hz max updates to main thread for UI sync)
        if (now - this.lastUISyncTime >= 100) {
            this.lastUISyncTime = now;
            self.postMessage({ type: 'COMMIT_ZOOM', payload });
        } else {
            // Ensure the very last tick doesn't get dropped
            if (!this.uiSyncTimeout) {
                this.uiSyncTimeout = setTimeout(() => {
                    this.uiSyncTimeout = null;
                    this.lastUISyncTime = Date.now();
                    self.postMessage({ type: 'COMMIT_ZOOM', payload });
                }, 100 - (now - this.lastUISyncTime));
            }
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Handlers
    // ─────────────────────────────────────────────────────────────────────


    private pendingResize: { width: number; height: number } | null = null;

    // ── Interaction state ──────────────────────────────────────────────────
    private previewHole: any = null;
    private previewItem: any = null;
    private mouse = { x: 0, y: 0, guide: null as any, snappedVertexId: undefined as string | undefined };
    private screenMouse = { x: 0, y: 0 };
    private isPanning = false;
    private dragState: any = null;
    private lastWheelTime = 0;

    // Wall draw — worker owns this state entirely (no round-trip to main during drag)
    private drawStartId?: string;
    private drawStartX?: number;
    private drawStartY?: number;

    // ── Spatial index — persistent, incrementally updated on each PATCH_FLOOR ─
    private spatialIdx = new WorkerSpatialIndex();

    // ── Graphics object pools — reuse instead of destroy/create each frame ─
    private wallPool = new Map<string, WallPoolEntry>();
    private areaPool = new Map<string, AreaPoolEntry>();
    private vertPool = new Map<string, Graphics>();
    private itemPool = new Map<string, Container>();

    // ── Dirty flags for selective re-render ───────────────────────────────
    private dirtyGrid = true;
    private renderScheduled = false;
    private renderLightOnly = false; // if true, next scheduled render skips pool rebuilds

    // ─────────────────────────────────────────────────────────────────────
    // INIT
    // ─────────────────────────────────────────────────────────────────────
    public async init(payload: InitPayload) {
        console.log('[EditorWorker] INIT', payload.width, 'x', payload.height);
        this.app = new Application();
        await this.app.init({
            canvas: payload.canvas as any,
            width: Math.floor(payload.width || 100),
            height: Math.floor(payload.height || 100),
            backgroundColor: payload.theme === 'dark' ? 0x080c18 : 0xffffff,
            antialias: true,
            resolution: Math.floor(payload.resolution || 1),
            autoDensity: true,
            autoStart: false, // manual render management
        });

        this.rootC = new Container();
        this.app.stage.addChild(this.rootC);

        this.gridGfx = new Graphics();
        this.rootC.addChild(this.gridGfx);

        this.areasC = new Container();
        this.rootC.addChild(this.areasC);

        this.itemsC = new Container();
        this.rootC.addChild(this.itemsC);

        this.wallsC = new Container();
        this.rootC.addChild(this.wallsC);

        this.overlayGfx = new Graphics();
        this.rootC.addChild(this.overlayGfx);

        this.vertsC = new Container();
        this.rootC.addChild(this.vertsC);

        this.pixiReady = true;
        this.ui.theme = payload.theme;

        // Seed zoom/pan so first rendered frame is already at correct transform
        if (payload.zoom !== undefined) this.ui.zoom = payload.zoom;
        if (payload.panX !== undefined) this.ui.panX = payload.panX;
        if (payload.panY !== undefined) this.ui.panY = payload.panY;
        this.updateTransform();

        if (this.pendingResize) {
            this.app.renderer.resize(this.pendingResize.width, this.pendingResize.height);
            this.pendingResize = null;
        }
        this.renderAll();
    }

    // ─────────────────────────────────────────────────────────────────────
    // PATCH_FLOOR — delta merge + scoped computeJoins
    // ─────────────────────────────────────────────────────────────────────
    public applyPatch(patch: PatchFloorPayload) {
        // Merge additions / changes
        if (patch.walls) Object.assign(this.activeFloor.walls, patch.walls);
        if (patch.vertices) Object.assign(this.activeFloor.vertices, patch.vertices);
        if (patch.areas) Object.assign(this.activeFloor.areas, patch.areas);
        if (patch.holes) Object.assign(this.activeFloor.holes, patch.holes);
        if (patch.items) Object.assign(this.activeFloor.items, patch.items);

        // Track removed IDs for pool cleanup
        if (patch.removed) {
            patch.removed.walls?.forEach(id => delete this.activeFloor.walls[id]);
            patch.removed.vertices?.forEach(id => delete this.activeFloor.vertices[id]);
            patch.removed.areas?.forEach(id => delete this.activeFloor.areas[id]);
            patch.removed.holes?.forEach(id => delete this.activeFloor.holes[id]);
            patch.removed.items?.forEach(id => delete this.activeFloor.items[id]);
        }

        // ── Spatial index incremental update ─────────────────────────────
        // Must run AFTER the floor is merged so the index can read updated
        // vertex coordinates for wall bounding boxes.
        this.spatialIdx.patch(patch, this.activeFloor);

        // ── Scoped computeJoins: only when structural elements changed ────
        const structureChanged =
            !!(patch.walls || patch.vertices ||
                patch.removed?.walls || patch.removed?.vertices);

        if (structureChanged) {
            this.activeJoins = computeJoins(
                this.activeFloor.walls,
                this.activeFloor.vertices
            );
            // Mark adjacent walls dirty when joins change (they affect mitre geometry)
            this.markAdjacentWallsDirtyFromPatch(patch);
        }

        this.renderChangedEntities(patch);
    }

    // ─────────────────────────────────────────────────────────────────────
    // PATCH_UI — sync UI settings; only re-render what needs updating
    // ─────────────────────────────────────────────────────────────────────
    public applyUIpatch(patch: PatchUIPayload) {
        const prevZoom = this.ui.zoom;
        const prevPanX = this.ui.panX;
        const prevPanY = this.ui.panY;
        const prevTool = this.ui.tool;
        const prevTheme = this.ui.theme;
        const prevGrid = this.ui.gridVisible;
        const prevSelectedId = this.ui.selectedId;
        const prevLineVis = this.ui.lineVisibility;
        const prevAreaVis = this.ui.areaVisibility;

        Object.assign(this.ui, patch);

        if (!this.pixiReady) return;

        // If visibility settings change, we need a full redraw of the elements
        if (prevLineVis !== this.ui.lineVisibility || prevAreaVis !== this.ui.areaVisibility) {
            this.renderAll();
            return;
        }

        // Targeted vertex redraws + immediate light render when selection changed.
        // The vertex highlights are already updated above — no need for a full pool rebuild.
        if (prevSelectedId !== this.ui.selectedId) {
            const toRedraw = new Set<string>();
            if (prevSelectedId) {
                const prevWall = this.activeFloor.walls[prevSelectedId];
                prevWall?.vertices?.forEach((vid: string) => toRedraw.add(vid));
            }
            if (this.ui.selectedId && this.ui.selectedType === 'wall') {
                const newWall = this.activeFloor.walls[this.ui.selectedId];
                newWall?.vertices?.forEach((vid: string) => toRedraw.add(vid));
            }
            toRedraw.forEach(id => this.redrawVertex(id));
            // Vertices are updated; render the frame immediately without a full pool rebuild.
            this.renderFrame();
            // Return early — no need for scheduleRender below.
            // (Theme/grid/tool changes in the same patch are rare simultaneous events;
            //  they'll apply on the next PATCH_UI tick.)
            return;
        }

        // Background colour on theme change
        if (prevTheme !== this.ui.theme && this.app?.renderer) {
            this.app.renderer.background.color =
                this.ui.theme === 'dark' ? 0x080c18 : 0xffffff;
        }

        // Pan/zoom: apply transform (worker already owns these during wheel/drag)
        const panZoomChanged =
            this.ui.zoom !== prevZoom ||
            this.ui.panX !== prevPanX ||
            this.ui.panY !== prevPanY;

        // Only apply incoming pan/zoom if worker isn't actively interacting
        // (prevents rubber-banding during scroll/drag)
        const isInteracting =
            this.isPanning || !!this.dragState ||
            Date.now() - this.lastWheelTime < 200;

        if (panZoomChanged && !isInteracting) {
            this.updateTransform();
        } else if (isInteracting) {
            // Restore worker's authoritative values
            this.ui.zoom = prevZoom;
            this.ui.panX = prevPanX;
            this.ui.panY = prevPanY;
        }

        // Grid re-draw on visibility change
        if (prevGrid !== this.ui.gridVisible) {
            this.dirtyGrid = true;
        }

        // Tool switch: clear previews
        if (prevTool !== this.ui.tool) {
            this.previewHole = null;
            this.previewItem = null;
            if (this.ui.tool !== 'wall') {
                this.drawStartId = undefined;
                this.drawStartX = undefined;
                this.drawStartY = undefined;
            }
        }

        // During active pan/zoom/drag the worker already rendered the correct frame directly.
        // The PATCH_UI from syncUIToMain is just a store sync — no need to schedule another render.
        const isInteractingNow = this.isPanning || !!this.dragState || Date.now() - this.lastWheelTime < 200;
        if (isInteractingNow) return;

        this.scheduleRender(
            // Light render suffices for: pan/zoom, tool switch, theme, grid toggle.
            // Full render required only when selection changed (vertex highlight state differs).
            /*lightOnly=*/ prevSelectedId === this.ui.selectedId
        );
    }

    // ─────────────────────────────────────────────────────────────────────
    // RESIZE
    // ─────────────────────────────────────────────────────────────────────
    public resize(width: number, height: number) {
        if (!this.pixiReady) { this.pendingResize = { width, height }; return; }
        this.app.renderer.resize(width, height);
        this.dirtyGrid = true;
        this.renderAll();
    }

    // ─────────────────────────────────────────────────────────────────────
    // Wall draw control (called from DRAW_START / CANCEL_DRAW messages)
    // ─────────────────────────────────────────────────────────────────────
    public setDrawStart(id?: string, x?: number, y?: number) {
        this.drawStartId = id;
        this.drawStartX = x;
        this.drawStartY = y;
        this.renderOverlay();
    }

    // ─────────────────────────────────────────────────────────────────────
    // Transform helpers
    // ─────────────────────────────────────────────────────────────────────
    private updateTransform() {
        if (!this.rootC) return;
        this.rootC.position.set(this.ui.panX, this.ui.panY);
        this.rootC.scale.set(this.ui.zoom);
    }

    // ─────────────────────────────────────────────────────────────────────
    // Render scheduling — coalesce multiple patches into one frame
    // ─────────────────────────────────────────────────────────────────────
    private scheduleRender(lightOnly = false) {
        if (this.renderScheduled) {
            // A full render already queued — don't downgrade it to light
            if (!lightOnly) this.renderLightOnly = false;
            return;
        }
        this.renderScheduled = true;
        this.renderLightOnly = lightOnly;
        queueMicrotask(() => {
            this.renderScheduled = false;
            if (this.renderLightOnly) {
                this.renderLightOnly = false;
                this.renderFrame();
            } else {
                this.renderAll();
            }
        });
    }

    // Lightweight render — only redraws grid + overlay, no pool rebuilds.
    // Used for pan/zoom/tool changes where geometry hasn't changed.
    private renderFrame() {
        if (!this.pixiReady) return;
        if (this.dirtyGrid) { this.drawGrid(); this.dirtyGrid = false; }
        this.renderOverlay();
        this.app.render();
    }

    // ─────────────────────────────────────────────────────────────────────
    // DOM events — main dispatcher
    // ─────────────────────────────────────────────────────────────────────
    public handleEvent(e: DomEventPayload) {
        if (!this.pixiReady) return;

        this.screenMouse.x = e.clientX;
        this.screenMouse.y = e.clientY;

        const sceneX = (e.clientX - this.ui.panX) / this.ui.zoom;
        const sceneY = (e.clientY - this.ui.panY) / this.ui.zoom;
        const raw = { x: sceneX, y: sceneY };

        // Pre-filter nearby walls (e.g. within 100 screen pixels ~ scaled by zoom)
        const snapRadius = 100 / this.ui.zoom;
        const nearWalls = this.spatialIdx.wallsInBox(
            raw.x - snapRadius, raw.y - snapRadius,
            raw.x + snapRadius, raw.y + snapRadius,
            this.activeFloor
        );

        // Always update snapped mouse before any handler runs
        const snapped = snapPoint(raw, this.activeFloor, 4,
            this.ui.snapToGrid!, this.ui.snapToVertex!, this.ui.zoom, undefined, nearWalls);
        this.mouse = { x: snapped.x, y: snapped.y, guide: snapped.guide, snappedVertexId: snapped.snappedVertexId };

        switch (e.type) {
            case 'pointermove': this.handlePointerMove(e, raw); break;
            case 'pointerdown': this.handlePointerDown(e, raw); break;
            case 'pointerup': this.handlePointerUp(e); break;
            case 'wheel': this.handleWheel(e); break;
            case 'mouseleave':
                this.previewHole = null;
                this.previewItem = null;
                this.renderOverlay();
                break;
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Pointer move — 100% local, no postMessage
    // ─────────────────────────────────────────────────────────────────────
    private handlePointerMove(e: DomEventPayload, raw: { x: number; y: number }) {
        // Panning
        if (this.isPanning && this.dragState) {
            const dx = e.clientX - this.dragState.startX;
            const dy = e.clientY - this.dragState.startY;
            this.ui.panX = this.dragState.origPanX + dx;
            this.ui.panY = this.dragState.origPanY + dy;
            this.updateTransform();
            // Render directly (cheap transform-only frame) — don't wait for syncUIToMain round-trip
            this.dirtyGrid = true;
            this.renderFrame();
            this.syncUIToMain();  // throttled at 100ms to keep main thread store in sync
            return;
        }

        // Vertex drag
        if (this.dragState?.type === 'vertex') {
            const dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            const dy = (e.clientY - this.dragState.startY) / this.ui.zoom;
            const pos = { x: this.dragState.origPos.x + dx, y: this.dragState.origPos.y + dy };

            // Optimization for stress testing huge amounts of walls
            const snapRadius = 100 / this.ui.zoom;
            const nearWalls = this.spatialIdx.wallsInBox(
                pos.x - snapRadius, pos.y - snapRadius,
                pos.x + snapRadius, pos.y + snapRadius,
                this.activeFloor
            );

            const snp = snapPoint(pos, this.activeFloor, 4,
                this.ui.snapToGrid!, this.ui.snapToVertex!, this.ui.zoom, undefined, nearWalls);
            // Optimistically update local vertex so preview redraws immediately
            this.activeFloor.vertices[this.dragState.id] = {
                ...this.activeFloor.vertices[this.dragState.id],
                x: snp.x, y: snp.y
            };
            self.postMessage({
                type: 'COMMIT_VERTEX_MOVE',
                payload: { id: this.dragState.id, x: snp.x, y: snp.y, done: false }
            });
            this.redrawVertex(this.dragState.id);
            // Redraw adjacent walls (joins may shift visually during drag)
            this.redrawWallsForVertex(this.dragState.id);
            this.renderOverlay();
            return;
        }

        // Tool previews (all purely local)
        if (this.ui.tool === 'door' || this.ui.tool === 'window') {
            this.updateHolePreview(raw);
        } else if (this.ui.tool === 'item') {
            this.updateItemPreview(raw);
        }
        this.renderOverlay();
    }

    // ─────────────────────────────────────────────────────────────────────
    // Pointer down — wall tool commits HERE (no pointermove round-trip)
    // ─────────────────────────────────────────────────────────────────────
    private handlePointerDown(e: DomEventPayload, raw: { x: number; y: number }) {
        // Right-click: cancel any active drawing
        if (e.button === 2) {
            this.drawStartId = undefined;
            this.drawStartX = undefined;
            this.drawStartY = undefined;
            this.previewHole = null;
            this.previewItem = null;
            this.renderOverlay();
            self.postMessage({ type: 'CANCEL_DRAW' });
            return;
        }

        if (this.ui.tool === 'pan') {
            this.isPanning = true;
            this.dragState = {
                startX: e.clientX, startY: e.clientY,
                origPanX: this.ui.panX, origPanY: this.ui.panY
            };
            return;
        }

        if (this.ui.tool === 'wall') {
            // Find nearby vertex — O(log n) via spatial index
            let nearbyVertId: string | undefined;
            const snapR = 15 / this.ui.zoom;
            for (const vid of this.spatialIdx.vertsNear(this.mouse.x, this.mouse.y, snapR)) {
                const v = this.activeFloor.vertices[vid];
                if (v && Math.hypot(v.x - this.mouse.x, v.y - this.mouse.y) < snapR) {
                    nearbyVertId = vid; break;
                }
            }

            // Send single COMMIT_WALL to main thread — main thread creates vertex + wall
            self.postMessage({
                type: 'COMMIT_WALL', payload: {
                    startId: this.drawStartId,
                    x: this.mouse.x,
                    y: this.mouse.y,
                    existingVertId: nearbyVertId,
                }
            });

            // Immediately update local draw state so preview continues from new point
            this.drawStartX = this.mouse.x;
            this.drawStartY = this.mouse.y;
            // drawStartId will be updated via DRAW_START message from main thread
            return;
        }

        if ((this.ui.tool === 'door' || this.ui.tool === 'window') && this.previewHole?.valid) {
            self.postMessage({ type: 'COMMIT_HOLE', payload: this.previewHole });
            return;
        }

        if (this.ui.tool === 'item' && this.previewItem?.valid) {
            self.postMessage({ type: 'COMMIT_ITEM', payload: this.previewItem });
            return;
        }

        if (this.ui.tool === 'select') {
            // First check if user is clicking on empty space to start panning (middle mouse)
            if (e.button === 1) {
                this.isPanning = true;
                this.dragState = {
                    startX: e.clientX, startY: e.clientY,
                    origPanX: this.ui.panX, origPanY: this.ui.panY
                };
                return;
            }

            const hit = this.hitTest(raw.x, raw.y);
            if (hit) {
                // Ignore right click for selection
                if (e.button === 2) return;

                self.postMessage({ type: 'SELECT_ENTITY', payload: { type: hit.type, id: hit.id } });
                if (hit.type === 'vertex') {
                    const v = this.activeFloor.vertices[hit.id];
                    this.dragState = {
                        type: 'vertex', id: hit.id,
                        startX: e.clientX, startY: e.clientY,
                        origPos: { x: v.x, y: v.y }
                    };
                }
            } else {
                self.postMessage({ type: 'CLEAR_SELECTION' });
                this.isPanning = true;
                this.dragState = {
                    startX: e.clientX, startY: e.clientY,
                    origPanX: this.ui.panX, origPanY: this.ui.panY
                };
            }
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Pointer up
    // ─────────────────────────────────────────────────────────────────────
    private handlePointerUp(e: DomEventPayload) {
        this.isPanning = false;
        if (this.dragState?.type === 'vertex') {
            const dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            const dy = (e.clientY - this.dragState.startY) / this.ui.zoom;
            const pos = { x: this.dragState.origPos.x + dx, y: this.dragState.origPos.y + dy };
            const snp = snapPoint(pos, this.activeFloor, 10,
                this.ui.snapToGrid!, this.ui.snapToVertex!, this.ui.zoom);
            self.postMessage({
                type: 'COMMIT_VERTEX_MOVE',
                payload: { id: this.dragState.id, x: snp.x, y: snp.y, done: true }
            });
        }
        this.dragState = null;
        this.syncUIToMain(true); // Always force sync on drag end
    }

    // ─────────────────────────────────────────────────────────────────────
    // Wheel — zoom to cursor, fully worker-owned
    // ─────────────────────────────────────────────────────────────────────
    private handleWheel(e: DomEventPayload) {
        this.lastWheelTime = Date.now();
        const factor = (e.deltaY || 0) > 0 ? 1 / 1.1 : 1.1;
        const newZoom = Math.min(Math.max(this.ui.zoom * factor, 0.05), 8);
        if (newZoom === this.ui.zoom) return;
        const realFactor = newZoom / this.ui.zoom;
        this.ui.panX = e.clientX - (e.clientX - this.ui.panX) * realFactor;
        this.ui.panY = e.clientY - (e.clientY - this.ui.panY) * realFactor;
        this.ui.zoom = newZoom;
        this.syncUIToMain();
        this.updateTransform();
        // Grid must be redrawn on zoom (it recalculates visible cell range)
        // but walls/vertices don't need geometry rebuilds — the transform handles it.
        this.dirtyGrid = true;
        this.renderFrame();
    }

    // ─────────────────────────────────────────────────────────────────────
    // Hit testing — O(log n) via spatial index
    // ─────────────────────────────────────────────────────────────────────
    private hitTest(x: number, y: number): { type: string; id: string } | null {
        const vRadius = 15 / this.ui.zoom;
        // Vertex check: query a small box, then exact distance
        for (const vid of this.spatialIdx.vertsNear(x, y, vRadius)) {
            const v = this.activeFloor.vertices[vid];
            if (v && Math.hypot(v.x - x, v.y - y) < vRadius)
                return { type: 'vertex', id: vid };
        }
        // Wall check: find the CLOSEST wall to the click point among spatial candidates.
        // Using first-match was wrong with many overlapping bboxes (5000 wall stress test).
        const wRadius = 20 / this.ui.zoom;
        let bestWallId: string | null = null;
        let bestDist = wRadius;
        for (const wid of this.spatialIdx.wallsNear(x, y, wRadius)) {
            const wall = this.activeFloor.walls[wid];
            if (!wall) continue;
            const snap = snapToWallLine({ x, y }, wall, this.activeFloor.vertices);
            if (snap) {
                const d = Math.hypot(snap.x - x, snap.y - y);
                if (d < bestDist) { bestDist = d; bestWallId = wid; }
            }
        }
        if (bestWallId) return { type: 'wall', id: bestWallId };
        return null;
    }

    // ─────────────────────────────────────────────────────────────────────
    // Hole / Item preview helpers — O(log n) via spatial index
    // ─────────────────────────────────────────────────────────────────────
    private updateHolePreview(raw: { x: number; y: number }) {
        let bestWall = null, minD = 20 / this.ui.zoom;
        // Only check walls that are spatially near the cursor
        for (const wid of this.spatialIdx.wallsNear(raw.x, raw.y, minD * 4)) {
            const wall = this.activeFloor.walls[wid];
            if (!wall) continue;
            const snap = snapToWallLine(raw, wall, this.activeFloor.vertices);
            if (snap) {
                const d = Math.hypot(snap.x - raw.x, snap.y - raw.y);
                if (d < minD) { minD = d; bestWall = wall; }
            }
        }
        if (bestWall) {
            const snap = snapToWallLine(raw, bestWall, this.activeFloor.vertices)!;
            const w = this.ui.tool === 'door' ? 900 : 1200;
            const valid = validateHolePlacement(
                snap.wallLen, bestWall.holes, snap.offset, w, this.activeFloor.holes);
            this.previewHole = {
                wallId: bestWall.id, offset: snap.offset, valid,
                type: this.ui.tool, width: w,
                height: this.ui.tool === 'door' ? 2100 : 1100,
                thickness: bestWall.properties.thickness.length,
                angle: Math.atan2(
                    this.activeFloor.vertices[bestWall.vertices[1]].y -
                    this.activeFloor.vertices[bestWall.vertices[0]].y,
                    this.activeFloor.vertices[bestWall.vertices[1]].x -
                    this.activeFloor.vertices[bestWall.vertices[0]].x
                ),
                wallLen: snap.wallLen,
            };
            this.mouse.x = snap.x; this.mouse.y = snap.y;
        } else {
            this.previewHole = null;
        }
    }

    private updateItemPreview(raw: { x: number; y: number }) {
        const depth = 600, width = 1000;
        // Pre-filter walls via spatial index before passing to O(n) helpers
        const snapRadius = Math.max(500, depth + width);
        const nearWalls = this.spatialIdx.wallsInBox(
            raw.x - snapRadius, raw.y - snapRadius,
            raw.x + snapRadius, raw.y + snapRadius,
            this.activeFloor
        );
        const snap = computeItemSnapping(
            raw.x, raw.y, 0, depth, this.activeFloor as any, false, nearWalls);
        const overlapRadius = width + depth;
        const overlapWalls = this.spatialIdx.wallsInBox(
            snap.x - overlapRadius, snap.y - overlapRadius,
            snap.x + overlapRadius, snap.y + overlapRadius,
            this.activeFloor
        );
        const hasOverlap = checkItemOverlap(
            snap.x, snap.y, snap.rotation, width, depth,
            this.activeFloor as any, overlapWalls);
        this.previewItem = {
            x: snap.x, y: snap.y, rotation: snap.rotation,
            width, depth, valid: !hasOverlap, mounting_type: 'floor'
        };
        this.mouse.x = snap.x; this.mouse.y = snap.y;
    }

    // ─────────────────────────────────────────────────────────────────────
    // Adjacent wall dirty-marking (for join changes)
    // After computeJoins, walls that share a vertex with the changed wall
    // also need their graphics refreshed.
    // ─────────────────────────────────────────────────────────────────────
    private markAdjacentWallsDirtyFromPatch(patch: PatchFloorPayload) {
        if (!patch.walls && !patch.vertices) return;
        // Collect vertex IDs affected
        const affectedVertIds = new Set<string>();
        Object.keys(patch.walls ?? {}).forEach(wid => {
            const wall = this.activeFloor.walls[wid];
            if (wall?.vertices) wall.vertices.forEach((vid: string) => affectedVertIds.add(vid));
        });
        Object.keys(patch.vertices ?? {}).forEach(vid => affectedVertIds.add(vid));

        // Find all walls that share those vertices (adjacent walls)
        for (const wall of Object.values(this.activeFloor.walls) as any[]) {
            if (wall.vertices?.some((vid: string) => affectedVertIds.has(vid))) {
                // Force-redraw this wall even if it wasn't in the patch
                this.redrawWall(wall.id);
            }
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Selective render — called by applyPatch for only changed entities
    // ─────────────────────────────────────────────────────────────────────
    private renderChangedEntities(patch: PatchFloorPayload) {
        if (!this.pixiReady) return;

        // Grid only if theme changed or resize
        if (this.dirtyGrid) { this.drawGrid(); this.dirtyGrid = false; }

        // Walls
        Object.keys(patch.walls ?? {}).forEach(id => this.redrawWall(id));
        patch.removed?.walls?.forEach(id => this.destroyWall(id));

        // Vertices (also redraw walls adjacent to moved vertices)
        Object.keys(patch.vertices ?? {}).forEach(id => this.redrawVertex(id));
        patch.removed?.vertices?.forEach(id => this.destroyVertex(id));

        // Areas
        Object.keys(patch.areas ?? {}).forEach(id => {
            this.redrawArea(id);
            // Also redraw walls that belong to this area so their dimensions
            // can switch from single-green to dual blue/green now that the area exists.
            const area = this.activeFloor.areas[id];
            if (area?.vertices) {
                const areaVertSet = new Set(area.vertices);
                for (const [wid, wall] of Object.entries<any>(this.activeFloor.walls)) {
                    if (wall.vertices?.some((v: string) => areaVertSet.has(v))) {
                        this.redrawWall(wid);
                    }
                }
            }
        });
        patch.removed?.areas?.forEach(id => this.destroyArea(id));


        // Items
        Object.keys(patch.items ?? {}).forEach(id => this.redrawItem(id));
        patch.removed?.items?.forEach(id => this.destroyItem(id));

        this.renderOverlay();
        this.app.render();
    }

    // ─────────────────────────────────────────────────────────────────────
    // Full render — used after init, resize, zoom, pan
    // ─────────────────────────────────────────────────────────────────────
    private renderAll() {
        if (!this.pixiReady) return;
        this.drawGrid();
        this.dirtyGrid = false;

        // Sync pool with full floor state
        this.syncWallPool();
        this.syncAreaPool();
        this.syncVertPool();
        this.syncItemPool();

        this.renderOverlay();
        this.app.render();
    }

    // ─────────────────────────────────────────────────────────────────────
    // Pool sync helpers — full floor scan (only on renderAll)
    // ─────────────────────────────────────────────────────────────────────
    private syncWallPool() {
        const liveIds = new Set(Object.keys(this.activeFloor.walls));
        // Remove stale
        for (const id of this.wallPool.keys()) {
            if (!liveIds.has(id)) this.destroyWall(id);
        }
        // Add/update
        liveIds.forEach(id => this.redrawWall(id));
    }

    private syncAreaPool() {
        const liveIds = new Set(Object.keys(this.activeFloor.areas));
        for (const id of this.areaPool.keys()) { if (!liveIds.has(id)) this.destroyArea(id); }
        liveIds.forEach(id => this.redrawArea(id));
    }

    private syncVertPool() {
        const liveIds = new Set(Object.keys(this.activeFloor.vertices));
        for (const id of this.vertPool.keys()) { if (!liveIds.has(id)) this.destroyVertex(id); }
        liveIds.forEach(id => this.redrawVertex(id));
    }

    private syncItemPool() {
        const liveIds = new Set(Object.keys(this.activeFloor.items));
        for (const id of this.itemPool.keys()) { if (!liveIds.has(id)) this.destroyItem(id); }
        liveIds.forEach(id => this.redrawItem(id));
    }

    // ─────────────────────────────────────────────────────────────────────
    // Individual entity draw/destroy (pool-based)
    // ─────────────────────────────────────────────────────────────────────
    private redrawWall(id: string) {
        const wall = this.activeFloor.walls[id];
        if (!wall) return;

        let entry = this.wallPool.get(id);
        if (!entry) {
            const gfx = new Graphics();
            this.wallsC.addChild(gfx);
            entry = { gfx, label: null };
            this.wallPool.set(id, entry);
        }
        entry.gfx.clear();
        drawWall2D(entry.gfx, {
            wall, vertices: this.activeFloor.vertices,
            allWalls: this.activeFloor.walls, joins: this.activeJoins,
            allHoles: this.activeFloor.holes,
            isSelected: this.ui.selectedId === id,
            showDimensions: this.ui.showDimensions!,
            zoom: this.ui.zoom, unit: this.ui.unit as any,
        });

        if (this.ui.showDimensions) {
            if (!entry.label) {
                entry.label = makeDimensionLabel() as unknown as Container;
                this.wallsC.addChild(entry.label);
            }
            updateDimensionLabel(
                entry.label as any, wall, this.activeFloor.vertices, this.activeFloor.areas,
                this.activeJoins, this.ui.zoom, this.ui.unit as any,
                this.ui.lineVisibility
            );
        } else if (entry.label) {
            entry.label.destroy();
            entry.label = null;
        }
    }

    private destroyWall(id: string) {
        const entry = this.wallPool.get(id);
        if (!entry) return;
        entry.gfx.destroy();
        entry.label?.destroy();
        this.wallPool.delete(id);
    }

    private redrawArea(id: string) {
        const area = this.activeFloor.areas[id];
        if (!area) return;

        let entry = this.areaPool.get(id);
        if (!entry) {
            const gfx = new Graphics();
            this.areasC.addChild(gfx);
            entry = { gfx, label: null };
            this.areaPool.set(id, entry);
        }
        entry.gfx.clear();
        drawArea2D(entry.gfx, {
            area, vertices: this.activeFloor.vertices,
            walls: this.activeFloor.walls,
            isSelected: this.ui.selectedId === id, zoom: this.ui.zoom,
        });

        if (!entry.label) {
            const lbl = makeAreaLabel(this.ui.zoom);
            this.areasC.addChild(lbl as any);
            entry.label = lbl as unknown as Container;
        }
        updateAreaLabel(entry.label as any, area, this.activeFloor.vertices, this.ui.areaVisibility);
    }

    private destroyArea(id: string) {
        const entry = this.areaPool.get(id);
        if (!entry) return;
        entry.gfx.destroy();
        entry.label?.destroy();
        this.areaPool.delete(id);
    }

    private redrawVertex(id: string) {
        const v = this.activeFloor.vertices[id];
        if (!v) return;

        let gfx = this.vertPool.get(id);
        if (!gfx) {
            gfx = new Graphics();
            this.vertsC.addChild(gfx);
            this.vertPool.set(id, gfx);
        }
        gfx.clear();

        // Check if the vertex belongs to a selected wall
        let isWallSelected = false;
        if (this.ui.selectedType === 'wall' && this.ui.selectedId) {
            const selectedWall = this.activeFloor.walls[this.ui.selectedId];
            if (selectedWall?.vertices.includes(id)) {
                isWallSelected = true;
            }
        }

        drawVertex2D(gfx, {
            v, zoom: this.ui.zoom,
            isSelected: this.ui.selectedId === id,
            isWallSelected,
            // Only mark as snap target when snap engine specifically locked onto THIS vertex
            isSnapTarget: this.mouse.snappedVertexId === id && !!this.mouse.snappedVertexId,
        });
    }

    private destroyVertex(id: string) {
        const gfx = this.vertPool.get(id);
        if (!gfx) return;
        gfx.destroy();
        this.vertPool.delete(id);
    }

    private redrawItem(id: string) {
        const item = this.activeFloor.items[id];
        if (!item) return;

        let container = this.itemPool.get(id);
        if (!container) {
            container = new Container();
            this.itemsC.addChild(container);
            this.itemPool.set(id, container);
        }
        // Clear children
        while (container.children.length > 0) container.removeChildAt(0);

        const w = item.properties?.width?.length ?? 1000;
        const d = item.properties?.depth?.length ?? 600;
        const selected = this.ui.selectedId === id;

        const gfx = new Graphics();
        gfx.roundRect(-w / 2, -d / 2, w, d, 8)
            .fill({ color: selected ? 0xffffff : 0x00d4ff, alpha: selected ? 0.2 : 0.3 })
            .stroke({ color: selected ? 0xffffff : 0x00d4ff, width: selected ? 3 : 2 });
        container.addChild(gfx);

        const label = new Text({
            text: item.assetId ?? 'Item',
            style: { fontSize: 10, fill: 0x00d4ff, fontFamily: 'sans-serif' }
        });
        label.x = -label.width / 2;
        label.y = -label.height / 2;
        container.addChild(label);

        container.position.set(item.x ?? 0, item.y ?? 0);
        container.rotation = item.rotation ?? 0;
    }

    private destroyItem(id: string) {
        const c = this.itemPool.get(id);
        if (!c) return;
        c.destroy({ children: true });
        this.itemPool.delete(id);
    }

    // Helper: redraw all walls that share a given vertex (for drag repaints)
    // O(log n) — uses spatial index to find the small set of walls touching this vertex.
    private redrawWallsForVertex(vertId: string) {
        const v = this.activeFloor.vertices[vertId];
        if (!v) return;
        // Query a box around the vertex — any wall whose bbox overlaps is a candidate.
        // We use a generous radius (max wall thickness) to ensure we don't miss any.
        const r = 400; // px in scene-space; larger than any wall thickness
        const candidates = this.spatialIdx.wallsInBox(
            v.x - r, v.y - r, v.x + r, v.y + r, this.activeFloor);
        for (const wall of candidates) {
            if ((wall as any).vertices?.includes(vertId)) this.redrawWall((wall as any).id);
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Grid
    // ─────────────────────────────────────────────────────────────────────
    private drawGrid() {
        if (!this.gridGfx) return;
        if (!this.ui.gridVisible) { this.gridGfx.clear(); return; }
        drawGrid(this.gridGfx, {
            width: this.app.renderer.width,
            height: this.app.renderer.height,
            gridSize: 4,
            panX: this.ui.panX,
            panY: this.ui.panY,
            zoom: this.ui.zoom,
            theme: this.ui.theme,
        });
    }

    // ─────────────────────────────────────────────────────────────────────
    // Overlay — always local, always up-to-date at 60 FPS
    // ─────────────────────────────────────────────────────────────────────
    private renderOverlay() {
        if (!this.pixiReady) return;
        
        for (const child of this.overlayGfx.children) {
            child.destroy({ children: true });
        }
        this.overlayGfx.removeChildren();
        
        this.overlayGfx.clear();

        // Snap guide
        if (this.mouse.guide) {
            if (this.mouse.guide.type === 'extension-x' || this.mouse.guide.type === 'extension-y') {
                // Magnetic extension specific drawing (dotted green line + dimension label)
                const gc = 0x2196F3; // Blue matching MeasurementGuide.tsx color in reference
                
                // Draw dashed line by creating short segments (Pixi Graphics doesn't have native dashes until very recent versions)
                const dashLen = 5 / this.ui.zoom;
                const gapLen = 5 / this.ui.zoom;
                const dx = this.mouse.guide.end.x - this.mouse.guide.start.x;
                const dy = this.mouse.guide.end.y - this.mouse.guide.start.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                
                const numDashes = Math.floor(dist / (dashLen + gapLen));
                const nx = dx / dist;
                const ny = dy / dist;
                
                this.overlayGfx.moveTo(this.mouse.guide.start.x, this.mouse.guide.start.y);
                for (let i = 0; i < numDashes; i++) {
                    const sx = this.mouse.guide.start.x + nx * (i * (dashLen + gapLen));
                    const sy = this.mouse.guide.start.y + ny * (i * (dashLen + gapLen));
                    this.overlayGfx.moveTo(sx, sy);
                    this.overlayGfx.lineTo(sx + nx * dashLen, sy + ny * dashLen);
                }
                this.overlayGfx.stroke({ color: gc, width: 1.5 / this.ui.zoom, alpha: 0.8 });
                
                // Draw circle at target vertex
                this.overlayGfx
                    .circle(this.mouse.guide.start.x, this.mouse.guide.start.y, 6 / this.ui.zoom)
                    .stroke({ color: gc, width: 2 / this.ui.zoom });
                
                // Draw label at midpoint
                const midX = (this.mouse.guide.start.x + this.mouse.guide.end.x) / 2;
                const midY = (this.mouse.guide.start.y + this.mouse.guide.end.y) / 2;
                
                const fDim = formatDimension(dist, this.ui.unit as any);
                const text = new Text({
                    text: fDim,
                    style: { fontSize: 12 / this.ui.zoom, fill: 0xffffff, fontFamily: 'sans-serif' }
                });
                text.anchor.set(0.5);
                text.position.set(midX, midY);
                // Rotate to match line
                text.rotation = Math.atan2(dy, dx);
                if (text.rotation > Math.PI / 2 || text.rotation < -Math.PI / 2) {
                     text.rotation += Math.PI; // Keeps text upright
                }
                
                // Simple background box for label
                const tw = text.width + 10 / this.ui.zoom;
                const th = text.height + 4 / this.ui.zoom;
                this.overlayGfx.roundRect(midX - tw/2, midY - th/2, tw, th, 4 / this.ui.zoom)
                    .fill({ color: 0x222222, alpha: 0.9 })
                    .stroke({ color: gc, width: 1 / this.ui.zoom });
                
                // We must add text as a child temporarily to render it, then remove it
                // A better pattern for floating labels is keeping a pool, but for a single overlay text this is ok
                const tempContainer = new Container();
                tempContainer.addChild(text);
                this.overlayGfx.addChild(tempContainer);
                
            } else {
                const gc = this.mouse.guide.type === 'midpoint' ? 0xffd93d : 0x00d4ff;
                this.overlayGfx
                    .moveTo(this.mouse.guide.start.x, this.mouse.guide.start.y)
                    .lineTo(this.mouse.guide.end.x, this.mouse.guide.end.y)
                    .stroke({ color: gc, width: 1 / this.ui.zoom, alpha: 0.5 });
                this.overlayGfx
                    .circle(this.mouse.x, this.mouse.y, 6 / this.ui.zoom)
                    .stroke({ color: gc, width: 2 / this.ui.zoom });
            }
        }

        // Live wall preview line (pure local — zero round-trips)
        if (this.ui.tool === 'wall' && this.drawStartId !== undefined) {
            let sx = this.drawStartX;
            let sy = this.drawStartY;
            // If the vertex exists in local floor, prefer its coords (authoritative)
            const sv = this.activeFloor.vertices[this.drawStartId];
            if (sv) { sx = sv.x; sy = sv.y; }
            if (sx !== undefined && sy !== undefined) {
                // Draw live wall segment
                this.overlayGfx
                    .moveTo(sx, sy)
                    .lineTo(this.mouse.x, this.mouse.y)
                    .stroke({ color: 0x00d4ff, width: 8 / this.ui.zoom, alpha: 0.5 });
                    
                // Render angle if extending from an existing wall
                if (sv) {
                    // Find an existing wall connected to this vertex to use as reference
                    let refWall = null;
                    let otherVert = null;
                    
                    for (const wall of Object.values(this.activeFloor.walls) as any[]) {
                        if (wall.vertices[0] === this.drawStartId) {
                            refWall = wall;
                            otherVert = this.activeFloor.vertices[wall.vertices[1]];
                            break;
                        } else if (wall.vertices[1] === this.drawStartId) {
                            refWall = wall;
                            otherVert = this.activeFloor.vertices[wall.vertices[0]];
                            break;
                        }
                    }
                    
                    if (refWall && otherVert) {
                        // Calculate vectors
                        const v1x = otherVert.x - sx;
                        const v1y = otherVert.y - sy;
                        const v2x = this.mouse.x - sx;
                        const v2y = this.mouse.y - sy;
                        
                        // Calculate angles from X axis
                        const angle1 = Math.atan2(v1y, v1x);
                        const angle2 = Math.atan2(v2y, v2x);
                        
                        // Calculate difference (0 to PI)
                        let diff = angle2 - angle1;
                        if (diff < -Math.PI) diff += 2 * Math.PI;
                        if (diff > Math.PI) diff -= 2 * Math.PI;
                        
                        const absDiff = Math.abs(diff);
                        const degrees = absDiff * (180 / Math.PI);
                        
                        // If mouse is too close to vertex, don't show arc
                        const distToMouse = Math.hypot(v2x, v2y);
                        if (distToMouse > 20 / this.ui.zoom) {
                            const arcRadius = 40 / this.ui.zoom;
                            const extRadius = arcRadius + (10 / this.ui.zoom);
                            const gc = 0x4CAF50;
                            const lw = 1.5 / this.ui.zoom;
                            
                            // Draw dashed extension lines along both vectors
                            this.overlayGfx.beginPath();
                            const dashCount = 8;
                            for (let i = 0; i < dashCount; i++) {
                                if (i % 2 === 0) {
                                    const r1 = extRadius * (i / dashCount);
                                    const r2 = extRadius * ((i + 1) / dashCount);
                                    
                                    this.overlayGfx.moveTo(sx + Math.cos(angle1) * r1, sy + Math.sin(angle1) * r1)
                                        .lineTo(sx + Math.cos(angle1) * r2, sy + Math.sin(angle1) * r2);
                                        
                                    this.overlayGfx.moveTo(sx + Math.cos(angle2) * r1, sy + Math.sin(angle2) * r1)
                                        .lineTo(sx + Math.cos(angle2) * r2, sy + Math.sin(angle2) * r2);
                                }
                            }
                            this.overlayGfx.stroke({ color: gc, width: 1 / this.ui.zoom, alpha: 0.6 });
                            
                            // Draw arc
                            this.overlayGfx.beginPath();
                            // Arc drawing needs absolute angles aligned correctly
                            const startAngle = diff > 0 ? angle1 : angle2;
                            const endAngle = diff > 0 ? angle2 : angle1;
                            
                            // Arc requires starting moveTo
                            this.overlayGfx.moveTo(
                                sx + Math.cos(startAngle) * arcRadius,
                                sy + Math.sin(startAngle) * arcRadius
                            );
                            
                            this.overlayGfx.arc(sx, sy, arcRadius, startAngle, endAngle, false);
                            this.overlayGfx.stroke({ color: gc, width: lw, alpha: 0.8 });
                            
                            // Draw degree text
                            const midAngle = startAngle + absDiff / 2;
                            const textDist = arcRadius + (15 / this.ui.zoom);
                            const tx = sx + Math.cos(midAngle) * textDist;
                            const ty = sy + Math.sin(midAngle) * textDist;
                            
                            const text = new Text({
                                text: `${degrees.toFixed(1)}°`,
                                style: { 
                                    fontSize: 12 / this.ui.zoom, 
                                    fill: gc, 
                                    fontFamily: 'JetBrains Mono, Nunito, monospace',
                                    fontWeight: '600'
                                }
                            });
                            text.anchor.set(0.5);
                            text.position.set(tx, ty);
                            
                            // Slight rotation for readability
                            text.rotation = midAngle;
                            if (text.rotation > Math.PI / 2 || text.rotation < -Math.PI / 2) {
                               text.rotation += Math.PI;
                            }
                            
                            // Add a subtle background box
                            const tw = text.width + 6 / this.ui.zoom;
                            const th = text.height + 4 / this.ui.zoom;
                            
                            this.overlayGfx.position.set(0, 0); // Background relies on main coords
                            
                            // We have to draw the rotation box manually on the path since overlayGfx is global
                            this.overlayGfx.beginPath();
                            
                            // To rotate a box correctly in a global graphics context without moving the whole context,
                            // we calculate the 4 corners of the rotated box.
                            const rw = tw / 2;
                            const rh = th / 2;
                            const cosA = Math.cos(text.rotation);
                            const sinA = Math.sin(text.rotation);
                            
                            const pts = [
                                { x: -rw, y: -rh },
                                { x: rw, y: -rh },
                                { x: rw, y: rh },
                                { x: -rw, y: rh }
                            ].map(p => ({
                                x: tx + (p.x * cosA - p.y * sinA),
                                y: ty + (p.x * sinA + p.y * cosA)
                            }));
                            
                            this.overlayGfx.moveTo(pts[0].x, pts[0].y)
                                .lineTo(pts[1].x, pts[1].y)
                                .lineTo(pts[2].x, pts[2].y)
                                .lineTo(pts[3].x, pts[3].y)
                                .closePath()
                                .fill({ color: 0xFFFFFF, alpha: 0.95 });
                                
                            const tempContainer = new Container();
                            tempContainer.addChild(text);
                            this.overlayGfx.addChild(tempContainer);
                        }
                    }
                }
            }
        }

        // Hole preview
        if (this.previewHole?.wallId && this.activeFloor.walls[this.previewHole.wallId]) {
            const pts = computeHolePoints(
                this.activeFloor.walls[this.previewHole.wallId],
                this.activeFloor.vertices,
                this.previewHole.offset,
                this.previewHole.width
            );
            if (pts) drawHolePreview2D(this.overlayGfx, { ...this.previewHole, ...pts, zoom: this.ui.zoom });
        }

        // Item preview
        if (this.previewItem) {
            this.overlayGfx.position.set(this.previewItem.x, this.previewItem.y);
            this.overlayGfx.rotation = this.previewItem.rotation;
            drawItemPreview2D({ gfx: this.overlayGfx, ...this.previewItem, zoom: this.ui.zoom });
            this.overlayGfx.position.set(0, 0);
            this.overlayGfx.rotation = 0;
        }

        if (this.app?.renderer) this.app.render();
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Worker bootstrap
// ─────────────────────────────────────────────────────────────────────────────
const editor = new EditorWorker();

self.onmessage = async (e: MessageEvent<WorkerMessage>) => {
    try {
        switch (e.data.type) {
            case 'INIT':
                await editor.init(e.data.payload as InitPayload);
                break;
            case 'PATCH_FLOOR':
                editor.applyPatch(e.data.payload as PatchFloorPayload);
                break;
            case 'PATCH_UI':
                editor.applyUIpatch(e.data.payload as PatchUIPayload);
                break;
            case 'DOM_EVENT':
                editor.handleEvent(e.data.payload as DomEventPayload);
                break;
            case 'RESIZE':
                editor.resize(e.data.payload.width, e.data.payload.height);
                break;
            case 'DRAW_START':
                editor.setDrawStart(
                    e.data.payload.startId,
                    e.data.payload.x,
                    e.data.payload.y
                );
                break;
            case 'CANCEL_DRAW':
                editor.setDrawStart(undefined);
                break;
        }
    } catch (err) {
        console.error('[EditorWorker] uncaught error in message handler', e.data.type, err);
    }
};
