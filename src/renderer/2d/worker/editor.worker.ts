import './mockDOM';
import { Application, Container, Graphics, Text, TextStyle, Sprite, Texture, TilingSprite } from 'pixi.js';
import { computeStructureSnapHelper } from '../components/structureSnapHelper.ts';

import { getFullImageUrl } from '../../../core/utils/imageUtils';
import RBush from 'rbush';
import type { InitPayload, PatchFloorPayload, PatchUIPayload, DomEventPayload, WorkerMessage, CameraPathUpdatePayload } from './types.ts';
import type { Line, Group } from '../../../core/models/Scene';
import type { CustomShape } from '../../../core/models/Area';
import { getPavingLines, getPavingTiles } from '../../../core/paving/pavingPatterns';
import { drawGrid } from '../layers/GridLayer';
import { drawWall2D, makeDimensionLabel, updateDimensionLabel } from '../components/Wall2D';
import { drawArea2D, makeAreaLabel, updateAreaLabel } from '../components/Area2D';
import { drawVertex2D } from '../components/Vertex2D';
import { drawHolePreview2D } from '../components/HolePreview2D';
import { drawItemPreview2D } from '../components/ItemPreview2D';
import { snapPoint, snapToWallLine } from '../../../core/geometry/snapping';
import { computeJoins, getFaceAnchors, sanitizeHoles } from '../../../core/geometry/wallGeometry';
import { formatDimension, formatArea, parseDimension } from '../../../core/utils/units';
import { customStairEngine } from '../../../core/engine/customStairEngine';
import type { ComputedFlight, ComputedLanding, ComputedWinder } from '../../../core/engine/customStairEngine';
import type { Unit } from '../../../core/utils/units';
import { BASE_ZOOM, MIN_INTERNAL_ZOOM, MAX_INTERNAL_ZOOM } from '../../../core/utils/zoomScale';
import {
    CEILING_OVERLAY_FILL_COLOR,
    CEILING_OVERLAY_FILL_ALPHA,
    CEILING_OVERLAY_STROKE_WIDTH,
    CEILING_OVERLAY_STROKE_COLOR,
    CEILING_OVERLAY_ZINDEX,
    DEFAULT_CEILING_HEIGHT,
} from '../../../core/constants/materialConstants';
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
interface AreaPoolEntry { gfx: Graphics; label: Container | null; texContainer?: Container | null; __texUrl?: string | null; customShapesContainer?: Container | null; __customShapesHash?: string | null; pavingContainer?: Container | null; __pavingKey?: string | null }

// ─────────────────────────────────────────────────────────────────────────────
// WorkerSpatialIndex
// Owns two persistent R-trees (lines + vertices) that are updated incrementally
// on every PATCH_FLOOR delta. All hot interaction paths query these trees
// instead of doing O(n) linear scans over the full scene.
// ─────────────────────────────────────────────────────────────────────────────
interface WallBox { minX: number; minY: number; maxX: number; maxY: number; wallId: string; }
interface VertBox { minX: number; minY: number; maxX: number; maxY: number; vertId: string; }

class WorkerSpatialIndex {
    private wallTree = new RBush<WallBox>();
    private vertTree = new RBush<VertBox>();
    private crossFloorVertTree = new RBush<VertBox>();

    // Called after every PATCH_FLOOR merge — only touches changed / removed IDs.
    patch(
        patch: PatchFloorPayload,
        layer: { lines: any; vertices: any }
    ) {
        // ── Walls ────────────────────────────────────────────────────────────
        const removedWalls = patch.removed?.lines ?? [];
        const changedWalls = Object.keys(patch.lines ?? {});

        if (removedWalls.length || changedWalls.length) {
            // Remove stale entries for changed + deleted lines
            const toRemove: WallBox[] = [];
            this.wallTree.all().forEach(item => {
                if (removedWalls.includes(item.wallId) || changedWalls.includes(item.wallId)) {
                    toRemove.push(item);
                }
            });
            toRemove.forEach(item => this.wallTree.remove(item, (a, b) => a.wallId === b.wallId));

            // Re-insert changed lines (skip removed ones)
            const toInsert: WallBox[] = [];
            for (const wid of changedWalls) {
                const wall = layer.lines[wid];
                if (!wall) continue;
                const va = layer.vertices[wall.vertices[0]];
                const vb = layer.vertices[wall.vertices[1]];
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
                const v = layer.vertices[vid];
                if (!v) continue;
                toInsert.push({ minX: v.x, minY: v.y, maxX: v.x, maxY: v.y, vertId: vid });
            }
            if (toInsert.length) this.vertTree.load(toInsert);
        }

        // ── When vertices move, lines attached to them need bbox refresh ──
        // (lines are split/created on the main thread, so their PATCH_FLOOR
        //  entry always comes with the vertex patch — the loop above handles it.)
    }

    /** Line IDs whose bounding box overlaps a circle of radius `r` at (cx, cy). */
    wallsNear(cx: number, cy: number, r: number): string[] {
        return this.wallTree.search({
            minX: cx - r, minY: cy - r,
            maxX: cx + r, maxY: cy + r,
        }).map(b => b.wallId);
    }

    /** Line objects (resolved from layer) whose bbox intersects the given AABB. */
    wallsInBox(
        minX: number, minY: number, maxX: number, maxY: number,
        layer: { lines: any }
    ): Line[] {
        return this.wallTree
            .search({ minX, minY, maxX, maxY })
            .map(b => layer.lines[b.wallId])
            .filter(Boolean);
    }

    /** Vertex IDs within radius `r` of (cx, cy). */
    vertsNear(cx: number, cy: number, r: number): string[] {
        return this.vertTree.search({
            minX: cx - r, minY: cy - r,
            maxX: cx + r, maxY: cy + r,
        }).map(b => b.vertId);
    }

    /** Full rebuild from scratch (used after INIT with an existing layer). */
    rebuild(layer: { lines: any; vertices: any }) {
        this.wallTree.clear();
        this.vertTree.clear();

        const wallItems: WallBox[] = [];
        for (const [wid, wall] of Object.entries<any>(layer.lines)) {
            const va = layer.vertices[wall.vertices[0]];
            const vb = layer.vertices[wall.vertices[1]];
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
        for (const [vid, v] of Object.entries<any>(layer.vertices)) {
            vertItems.push({ minX: v.x, minY: v.y, maxX: v.x, maxY: v.y, vertId: vid });
        }
        if (vertItems.length) this.vertTree.load(vertItems);
    }

    /** Bulk-rebuild the cross-floor vertex R-tree from a flat vertex array. */
    rebuildCrossFloor(vertices: any[]) {
        this.crossFloorVertTree.clear();
        if (!vertices.length) return;
        const items: VertBox[] = vertices.map(v => ({
            minX: v.x, minY: v.y, maxX: v.x, maxY: v.y, vertId: v.id,
        }));
        this.crossFloorVertTree.load(items);
    }

    /** Cross-floor vertex IDs within radius `r` of (cx, cy). O(log N) via R-tree. */
    crossFloorVertsNear(cx: number, cy: number, r: number): string[] {
        return this.crossFloorVertTree.search({
            minX: cx - r, minY: cy - r,
            maxX: cx + r, maxY: cy + r,
        }).map(b => b.vertId);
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
    private floorOutlineC!: Container;   // Reference outlines from previous floor
    private externalAreasC!: Container;
    private areasC!: Container;
    private itemsC!: Container;            // floor/general/wall items
    private ceilingItemsC!: Container;      // ceiling_mount items (rendered above ceiling overlay)
    private structuresC!: Container;
    private wallsC!: Container;
    private dimLabelsC!: Container;
    private overlayGfx!: Graphics;
    private overlayTextC!: Container;
    private previewStructureGfx!: Graphics;
    private gridLinesOverlayGfx!: Graphics;
    private gridLinesDirty = true;
    private _lastGLZoom = 0;
    private _lastGLTool = '';
    private _lastGLSelectedId: string | null = null;
    private _lastGLHoveredId: string | null = null;
    private _lastGLCount = -1;
    private _lastGLVersion = 0;
    private _glVersion = 0;
    private vertsC!: Container;
    private ceilingOverlayC!: Container;
    private ceilingOverlayPool = new Map<string, Graphics>();

    // ── Camera Studio overlay state ───────────────────────────────────────────
    private _cameraStudioActive = false;
    private _isPanning = false;
    private _panStart: { x: number; y: number } | null = null;
    private _panOrigX = 0;
    private _panOrigY = 0;
    private _cameraStudioGfx!: Graphics;
    private _cameraPathData: CameraPathUpdatePayload | null = null;
    private _camHeightLabel!: Text;
    private _camAngleLabel!: Container;
    private _camStartHText!: Text;
    private _camEndHText!: Text;

    // ── Local layer copy (worker-owned, updated via PATCH_FLOOR) ──────────
    private activeLayer: any = { lines: {}, vertices: {}, areas: {}, externalAreas: {}, holes: {}, items: {}, structures: {} };

    // ── Reference floor (previous floor, rendered as grey outlines) ──────
    private referenceLayer: { lines: Record<string, any>; vertices: Record<string, any>; externalAreas?: Record<string, any> } | null = null;
    private floorOutlineGfx!: Graphics; // Single graphics for all reference outlines

    // ── Cross-floor vertices (from ALL other floors, for snapping) ─────
    private crossFloorVertices: any[] = [];
    private crossFloorVerticesMap: Map<string, any> | null = null;

    // ── Joins are computed HERE, never on the main thread ─────────────────
    private activeJoins: Map<string, any> = new Map();
    // ── Precomputed component centers for O(1) dimension label updates ────
    private componentCenters: Map<string, { cx: number, cy: number }> = new Map();

    private pendingImages = new Map<string, { url: string; resolve: (t: Texture) => void; reject: (e?: any) => void }>();
    private textureCache = new Map<string, Texture | Promise<Texture>>();

    public handleImageLoaded(id: string, bitmap: ImageBitmap) {
        const p = this.pendingImages.get(id);
        if (p) {
            try {
                const tex = Texture.from(bitmap);
                this.textureCache.set(p.url, tex);
                p.resolve(tex);
            } catch (e) {
                p.reject(e);
            }
            this.pendingImages.delete(id);
        }
    }

    public handleImageError(id: string) {
        const p = this.pendingImages.get(id);
        if (p) {
            p.reject(new Error('Image failed to load on main thread'));
            this.pendingImages.delete(id);
        }
    }

    // ── Object Pools to prevent WebGL Context Loss on UI updates ──────────
    private textPool: Text[] = [];
    private textPoolIdx = 0;

    private getOverlayText(opts: { text: string; fill: any; fontFamily: string; fontWeight?: string; targetSize: number }): Text {
        if (this.textPoolIdx >= this.textPool.length) {
            const style = new TextStyle({
                fontSize: 64, // High-res baseline
                fill: 0xffffff,
                fontFamily: 'sans-serif'
            });
            const t = new Text({ text: '', style });
            t.anchor.set(0.5);
            this.overlayTextC.addChild(t);
            this.textPool.push(t);
        }
        const t = this.textPool[this.textPoolIdx++];

        t.text = opts.text;
        t.style.fill = opts.fill;
        t.style.fontFamily = opts.fontFamily;
        if (opts.fontWeight) t.style.fontWeight = opts.fontWeight as any;

        t.scale.set(opts.targetSize / 64);
        t.rotation = 0; // Reset rotation — pooled objects retain state from previous frame
        t.visible = true;
        return t;
    }

    /**
     * Draw a tooltip pill (rounded rect + text) near the cursor.
     * Uses manual character-based measurement so dimensions stay correct
     * across all zoom levels (avoids stale PixiJS text-metric caches).
     */
    private drawTooltipPill(opts: {
        text: string;
        /** Unsnapped world-space cursor position */
        cx: number; cy: number;
        /** Current zoom */
        z: number;
        /** Pill background colour */
        bgColor: number;
        bgAlpha?: number;
        /** Optional border */
        borderColor?: number;
        borderWidth?: number;
        borderAlpha?: number;
        /** Place below cursor (default) or above */
        above?: boolean;
        fontSize?: number;
        fontFamily?: string;
        fontWeight?: string;
    }) {
        const z = opts.z;
        const fontSize = (opts.fontSize ?? 11) / z;
        const charW = fontSize * 0.6;           // average character width
        const lineH = fontSize * 1.25;          // line height
        const padX = 8 / z;
        const padY = 5 / z;
        const tw = opts.text.length * charW + padX * 2;
        const th = lineH + padY * 2;

        let tx: number, ty: number;
        if (opts.above) {
            tx = opts.cx + 24 / z + tw / 2;
            ty = opts.cy - 20 / z - th / 2;
        } else {
            tx = opts.cx + 24 / z + tw / 2;
            ty = opts.cy + 28 / z + th / 2;
        }

        // Background pill
        this.overlayGfx.roundRect(tx - tw / 2, ty - th / 2, tw, th, 4 / z)
            .fill({ color: opts.bgColor, alpha: opts.bgAlpha ?? 0.9 });
        if (opts.borderColor !== undefined) {
            this.overlayGfx.stroke({ color: opts.borderColor, width: (opts.borderWidth ?? 1) / z, alpha: opts.borderAlpha ?? 0.8 });
        }

        // Text (centered in pill)
        const txt = this.getOverlayText({
            text: opts.text,
            targetSize: fontSize,
            fill: 0xffffff,
            fontFamily: opts.fontFamily ?? 'Nunito, sans-serif',
            fontWeight: opts.fontWeight ?? 'bold',
        });
        txt.position.set(tx, ty);
    }

    public handleDropItem(payload: { clientX: number, clientY: number, model: any }) {
        if (!this.pixiReady) return;

        const sceneX = (payload.clientX - this.app.screen.width / 2 - this.ui.panX) / this.ui.zoom;
        const sceneY = (payload.clientY - this.app.screen.height / 2 - this.ui.panY) / this.ui.zoom;

        const w = payload.model.asset3D?.dimension_X || 1000;
        const d = payload.model.asset3D?.dimension_Y || 600;
        const h = payload.model.asset3D?.dimension_Z || 800;
        const mountType = payload.model.asset3D?.mounting_type || 'general';

        // Calculate altitude based on placement mode
        let alt = mountType === 'wall_mount' || mountType === 'wall_mounted' ? 1200 : 0;

        if (this.ui.placementMode === 'CEILING') {
            alt = this.calculateCeilingAltitude(sceneX, sceneY, h);
        }

        const urlsToPass = payload.model.asset3D?.asset_urls ?
            (typeof payload.model.asset3D.asset_urls === 'string' ? JSON.parse(payload.model.asset3D.asset_urls) : payload.model.asset3D.asset_urls)
            : undefined;

        self.postMessage({
            type: 'COMMIT_ITEM',
            payload: {
                x: sceneX,
                y: sceneY,
                rotation: 0,
                width: w,
                depth: d,
                height: h,
                altitude: alt,
                mounting_type: mountType,
                name: payload.model.asset3D?.label || payload.model.vendorProductName || 'Item',
                assetId: payload.model.asset3D?.asset3D_Id?.toString() || payload.model.categoryId?.toString() || 'default-furniture',
                asset_urls: urlsToPass,
            }
        });
    }

    /**
     * Calculate the altitude for placing an item on the ceiling.
     * Finds the room (area) under the given point, collects wall heights,
     * subtracts ceiling thickness, and returns ceilingHeight - itemHeight
     * so the item snaps to the underside of the ceiling.
     */
    private calculateCeilingAltitude(x: number, y: number, itemHeight: number): number {
        let ceilingHeight = DEFAULT_CEILING_HEIGHT; // 10 feet (3048mm)

        const areas = this.activeLayer.areas;
        const vertices = this.activeLayer.vertices;
        const lines = this.activeLayer.lines;

        for (const areaId of Object.keys(areas)) {
            const area = areas[areaId];
            if (!area?.vertices?.length) continue;

            const polyVerts = area.vertices
                .map((vid: string) => vertices[vid])
                .filter(Boolean);
            if (polyVerts.length < 3) continue;

            // Point-in-polygon test (ray casting)
            if (this.isPointInPolygon(x, y, polyVerts)) {
                const heights: number[] = [];
                const ceilingThickness = area.ceiling_properties?.thickness || 0;

                // Build a lookup of lines by vertex pair
                for (let i = 0; i < area.vertices.length; i++) {
                    const vIdA = area.vertices[i];
                    const vIdB = area.vertices[(i + 1) % area.vertices.length];

                    // Find a wall between these two vertices
                    for (const lineId of Object.keys(lines)) {
                        const line = lines[lineId];
                        if (!line?.vertices || line.vertices.length !== 2) continue;
                        const [a, b] = line.vertices;
                        if ((a === vIdA && b === vIdB) || (a === vIdB && b === vIdA)) {
                            const wallHeight = line.properties?.height?.length;
                            if (typeof wallHeight === 'number' && wallHeight > 0) {
                                heights.push(wallHeight - ceilingThickness);
                            }
                            break;
                        }
                    }
                }

                if (heights.length > 0) {
                    ceilingHeight = Math.max(...heights);
                }
                break; // Found the room, stop searching
            }
        }

        return ceilingHeight - itemHeight;
    }

    /**
     * Simple ray-casting point-in-polygon test.
     */
    private isPointInPolygon(px: number, py: number, polygon: { x: number; y: number }[]): boolean {
        let inside = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const xi = polygon[i].x, yi = polygon[i].y;
            const xj = polygon[j].x, yj = polygon[j].y;
            if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) {
                inside = !inside;
            }
        }
        return inside;
    }

    private closestPointOnPolygon(px: number, py: number, polygon: { x: number; y: number }[]): { x: number; y: number } {
        let minD = Infinity;
        let closestX = px;
        let closestY = py;

        for (let i = 0; i < polygon.length; i++) {
            const a = polygon[i];
            const b = polygon[(i + 1) % polygon.length];

            const ab = { x: b.x - a.x, y: b.y - a.y };
            const len2 = ab.x * ab.x + ab.y * ab.y;
            if (len2 === 0) continue;

            let t = ((px - a.x) * ab.x + (py - a.y) * ab.y) / len2;
            t = Math.max(0, Math.min(1, t));

            const cx = a.x + ab.x * t;
            const cy = a.y + ab.y * t;
            const dx = px - cx;
            const dy = py - cy;
            const d = dx * dx + dy * dy;

            if (d < minD) {
                minD = d;
                closestX = cx;
                closestY = cy;
            }
        }
        return { x: closestX, y: closestY };
    }

    private constrainPointToReferenceExternalAreas(pt: { x: number; y: number }): { x: number; y: number } {
        if (!this.referenceLayer?.externalAreas) return pt;
        const eas = Object.values(this.referenceLayer.externalAreas);
        if (eas.length === 0) return pt;

        const vertices = this.referenceLayer.vertices;
        let isInside = false;
        const validPolygons: { x: number; y: number }[][] = [];

        for (const ea of eas as any[]) {
            if (!ea.vertices || ea.vertices.length < 3) continue;
            const eaVerts = ea.vertices.map((vid: string) => vertices[vid]).filter(Boolean);
            if (eaVerts.length < 3) continue;
            validPolygons.push(eaVerts);
            if (this.isPointInPolygon(pt.x, pt.y, eaVerts)) {
                isInside = true;
            }
        }

        if (validPolygons.length === 0) return pt;
        if (isInside) return pt;

        let closestPt = pt;
        let minD2 = Infinity;

        for (const poly of validPolygons) {
            const cp = this.closestPointOnPolygon(pt.x, pt.y, poly);
            const dx = pt.x - cp.x;
            const dy = pt.y - cp.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < minD2) {
                minD2 = d2;
                closestPt = cp;
            }
        }

        return closestPt;
    }

    private isPointInsideReferenceExternalAreas(pt: { x: number; y: number }): boolean {
        if (!this.referenceLayer?.externalAreas) return true;
        const eas = Object.values(this.referenceLayer.externalAreas);
        if (eas.length === 0) return true;
        const constrained = this.constrainPointToReferenceExternalAreas(pt);
        return Math.hypot(pt.x - constrained.x, pt.y - constrained.y) < 0.01;
    }

    private resetOverlayTexts() {
        this.textPoolIdx = 0;
        for (const t of this.textPool) {
            t.visible = false;
        }
    }

    // ── UI state (updated via PATCH_UI) ───────────────────────────────────
    private ui: Required<PatchUIPayload> = {
        tool: 'select',
        selectedId: null,
        selectedType: null,
        gridVisible: true,
        snapToGrid: true,
        snapToVertex: true,
        showDimensions: true,
        zoom: BASE_ZOOM,
        panX: 0,
        panY: 0,
        theme: 'dark',
        unit: 'mm',
        lineVisibility: 'both',
        areaVisibility: 'area',
        defaultWallThickness: 228.6,
        defaultWallHeight: 3048,
        defaultWallColor: '#b0bec5',
        defaultWallAlignment: 'center',
        previewItem: null,
        previewHole: null,
        previewStructure: null,
        editor2DMode: 'draw',
        placementMode: 'FLOOR',
        viewMode: '2d',
        visibilitySettings: {
            floor: true,
            ceiling: true,
            wall: true,
            furniture: true,
            dimensions: true,
            externalArea: true,
        },
        multiSelection: [],
        groupEditMode: { active: false, groupId: null }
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
    // WASD / Arrow key panning — worker owns the pan so grid redraws
    // correctly (same as mouse/wheel pan).
    // ─────────────────────────────────────────────────────────────────────
    public handlePanByKey(dx: number, dy: number) {
        if (!this.pixiReady) return;
        this.ui.panX += dx;
        this.ui.panY += dy;
        this.lastKeyPanTime = Date.now();
        this.updateTransform();
        this.dirtyGrid = true;
        this.renderFrame();
        // Sync pan to main thread store via the same throttled path mouse-drag uses.
        this.syncUIToMain();
    }

    // ─────────────────────────────────────────────────────────────────────
    // FIT_TO_VIEW — compute zoom & pan to center the plan in the viewport.
    // Runs entirely inside the worker (avoids main↔worker sync races).
    // ─────────────────────────────────────────────────────────────────────
    public fitToView(mode: 'reset' | 'fit' = 'reset') {
        if (!this.pixiReady) {
            this._pendingFitToView = true;
            this._pendingFitToViewMode = mode;
            return;
        }
        this._executeFitToView(mode);
    }

    // ─────────────────────────────────────────────────────────────────────
    // SET_PREVIEW_MODE — when the 2D canvas is rendered as the small docked
    // preview (i.e. user is in 3D mode), labels (room names, sq-ft, dim
    // values) become unreadable and visually noisy. Hide them while in
    // preview, restore on exit.
    // ─────────────────────────────────────────────────────────────────────
    private _previewMode = false;
    public setPreviewMode(enabled: boolean) {
        if (this._previewMode === enabled) return;
        this._previewMode = enabled;
        if (!this.pixiReady) return;
        this._applyPreviewLabelVisibility();
        this.scheduleRender(false);
    }

    private _applyPreviewLabelVisibility() {
        const showLabels = !this._previewMode;
        // Area labels (room name + sq-ft)
        for (const entry of this.areaPool.values()) {
            if (entry.label) entry.label.visible = showLabels;
        }
        // External-area labels (Site Area etc.)
        for (const entry of this.externalAreaPool.values()) {
            if (entry.label) entry.label.visible = showLabels;
        }
        // Wall dimension labels (children of dimLabelsC). When previewing,
        // force-hide; when restoring, defer to the user's visibility setting.
        if (this._previewMode) {
            this.dimLabelsC.visible = false;
        } else {
            const vis = this.ui.visibilitySettings;
            this.dimLabelsC.visible = vis ? !!vis.dimensions : true;
        }
    }

    private _pendingFitToView = false;
    private _pendingFitToViewMode: 'reset' | 'fit' = 'reset';

    private _executeFitToView(mode: 'reset' | 'fit' = 'reset') {
        if (!this.pixiReady) return;

        // Compute bounding box from all vertices + structures + items
        const verts = Object.values(this.activeLayer.vertices) as { x: number; y: number }[];
        if (verts.length === 0) return;

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const v of verts) {
            if (v.x < minX) minX = v.x;
            if (v.x > maxX) maxX = v.x;
            if (v.y < minY) minY = v.y;
            if (v.y > maxY) maxY = v.y;
        }
        for (const s of Object.values(this.activeLayer.structures || {}) as any[]) {
            const hw = (s.properties?.width?.length || 0) / 2;
            const hd = (s.properties?.depth?.length || 0) / 2;
            if (s.x - hw < minX) minX = s.x - hw;
            if (s.x + hw > maxX) maxX = s.x + hw;
            if (s.y - hd < minY) minY = s.y - hd;
            if (s.y + hd > maxY) maxY = s.y + hd;
        }
        for (const i of Object.values(this.activeLayer.items || {}) as any[]) {
            const hw = (i.properties?.width?.length || 0) / 2;
            const hd = (i.properties?.depth?.length || 0) / 2;
            if (i.x - hw < minX) minX = i.x - hw;
            if (i.x + hw > maxX) maxX = i.x + hw;
            if (i.y - hd < minY) minY = i.y - hd;
            if (i.y + hd > maxY) maxY = i.y + hd;
        }

        const bboxW = maxX - minX;
        const bboxH = maxY - minY;
        const centerX = (minX + maxX) / 2;
        const centerY = (minY + maxY) / 2;
        if (bboxW <= 0 || bboxH <= 0) return;

        const canvasW = this.app.screen.width;
        const canvasH = this.app.screen.height;

        // Two modes:
        //  • 'reset' (default) — used by initial load, project import, and the
        //    "Center to Fit" button. Snap to BASE_ZOOM (100%) and just center
        //    the plan. Keeps the familiar default zoom level on load.
        //  • 'fit' — used by the docked 2D-preview auto-fit when the canvas
        //    shrinks/grows on view-mode toggle. Scales the bbox into the
        //    available canvas with a small padding margin so the entire plan
        //    is visible inside the small preview panel.
        let zoom: number;
        if (mode === 'fit') {
            const PADDING_RATIO = 0.9; // 5% margin each side
            const fitZoomX = (canvasW * PADDING_RATIO) / bboxW;
            const fitZoomY = (canvasH * PADDING_RATIO) / bboxH;
            zoom = Math.min(fitZoomX, fitZoomY);
            if (zoom > BASE_ZOOM) zoom = BASE_ZOOM; // never zoom in past 100%
            if (zoom < MIN_INTERNAL_ZOOM) zoom = MIN_INTERNAL_ZOOM;
            if (zoom > MAX_INTERNAL_ZOOM) zoom = MAX_INTERNAL_ZOOM;
        } else {
            zoom = BASE_ZOOM;
        }

        const panX = canvasW / 2 - centerX * zoom;
        const panY = canvasH / 2 - centerY * zoom;

        const prevZoom = this.ui.zoom;

        this.ui.zoom = zoom;
        this.ui.panX = panX;
        this.ui.panY = panY;
        this.updateTransform();
        this.dirtyGrid = true;

        // Walls, holes (doors/windows) and other graphics bake their stroke
        // widths as `width / zoom` at draw time. When we RESTORE from a small
        // preview-zoom back to a larger zoom (mode='reset' / full viewport),
        // those baked strokes are too thick. Force a full pool rebuild only
        // in that direction. Going INTO the small preview keeps the existing
        // graphics — recomputing them at extreme small zoom causes pixel
        // snapping that makes doors/windows look chunky and black.
        const goingToLargerZoom = prevZoom > 0 && zoom / prevZoom > 1.5;
        if (mode === 'reset' && goingToLargerZoom) {
            this.renderAll();
            // renderAll may recreate label objects in the pools; reapply the
            // current preview-mode visibility so they stay hidden in preview.
            this._applyPreviewLabelVisibility();
        } else {
            this.renderFrame();
        }
        this.syncUIToMain(true); // force-sync back to main-thread store
    }

    // ─────────────────────────────────────────────────────────────────────
    // Handlers
    // ─────────────────────────────────────────────────────────────────────


    private pendingResize: { width: number; height: number } | null = null;

    // ── Interaction state ──────────────────────────────────────────────────
    private previewHole: any = null;
    private previewItem: any = null;
    private previewStructure: any = null;
    private mouse = { x: 0, y: 0, guide: null as any, guides: null as any, snappedVertexId: undefined as string | undefined };
    /** Track vertices that had hover highlight so we can clear them when cursor moves away. */
    private hoveredVertIds = new Set<string>();
    /** Track hovered external area ID for vertex highlighting. */
    private hoveredExternalAreaId: string | null = null;
    private screenMouse = { x: 0, y: 0 };
    private isPanning = false;
    private dragState: any = null;
    private lastWheelTime = 0;
    private lastKeyPanTime = 0;

    // Line draw — worker owns this state entirely (no round-trip to main during drag)
    private drawStartId?: string;
    private drawStartX?: number;
    private drawStartY?: number;
    // True after the first Esc/right-click when a chain was active.
    // A second Esc/right-click while this is true will fully exit draw mode.
    private justCancelledChain = false;

    // External Area draw state
    private externalAreaPoints: Array<{ x: number; y: number; id?: string }> = [];
    private customStairPoints: Array<{ x: number; y: number; id?: string }> = [];

    // Sticky ortho-mode lock. Toggled on each Shift keydown while a drawing
    // tool (wall / external_area / measure / dimension) is active. Cleared on
    // Escape and when a drawing session ends/cancels. When true, ortho snap
    // behaves as if Shift were held — without the user needing to hold it.
    private _orthoLocked = false;

    // ── Measure tool state ──────────────────────────────────────────────────
    private measureStart: { x: number; y: number } | null = null;
    private measureEnd: { x: number; y: number } | null = null;
    private measureFinalized = false;  // true when both points are placed

    // ── Grid Line tool state ────────────────────────────────────────────────
    // Placed guide lines: infinite lines through origin at angle
    private gridLines: Array<{
        id: string; origin: { x: number; y: number }; angle: number;
        locked: boolean; visible: boolean;
    }> = [];
    private gridLineNextId = 1;
    // Drawing state: null → click1 sets origin → click2 sets angle
    private gridLineDrawOrigin: { x: number; y: number } | null = null;
    private gridLineSelectedId: string | null = null;
    private gridLineDragId: string | null = null;
    private gridLineDragStart: { x: number; y: number } | null = null;
    private gridLineDragOrigOrigin: { x: number; y: number } | null = null;
    private gridLineHoveredId: string | null = null;
    // Offset duplication: click on existing grid line to create parallel copy at a distance
    private gridLineOffsetState: {
        sourceLine: { id: string; origin: { x: number; y: number }; angle: number };
        currentOffset: number;
        inputValue: string;
    } | null = null;

    // ── Dimension tool state ────────────────────────────────────────────────
    // Placed dimension annotations
    private dimensions: Array<{
        id: string;
        p1: { x: number; y: number }; p2: { x: number; y: number };
        offset: number; // perpendicular offset from the line p1→p2
        dimensionType: 'linear' | 'aligned';
    }> = [];
    private dimensionNextId = 1;
    // Drawing phases: null → click1 sets p1 → click2 sets p2 → mousemove sets offset → click3 confirms
    private dimDrawP1: { x: number; y: number } | null = null;
    private dimDrawP2: { x: number; y: number } | null = null;
    private dimDrawOffset = 0; // live offset during phase 3
    private dimSelectedId: string | null = null;
    private dimHoveredId: string | null = null;
    // Drag state for moving dimensions
    private dimDragId: string | null = null;
    private dimDragStart: { x: number; y: number } | null = null;
    private dimDragOrigP1: { x: number; y: number } | null = null;
    private dimDragOrigP2: { x: number; y: number } | null = null;

    // ── Undo / Redo stack for overlay items (grid lines + dimensions) ────
    private overlayUndoStack: Array<{
        gridLines: Array<{ id: string; origin: { x: number; y: number }; angle: number; locked: boolean; visible: boolean }>;
        dimensions: Array<{ id: string; p1: { x: number; y: number }; p2: { x: number; y: number }; offset: number; dimensionType: 'linear' | 'aligned' }>;
    }> = [];
    private overlayRedoStack: Array<{
        gridLines: Array<{ id: string; origin: { x: number; y: number }; angle: number; locked: boolean; visible: boolean }>;
        dimensions: Array<{ id: string; p1: { x: number; y: number }; p2: { x: number; y: number }; offset: number; dimensionType: 'linear' | 'aligned' }>;
    }> = [];
    private readonly OVERLAY_MAX_UNDO = 50;

    /** Snapshot current gridLines + dimensions onto the undo stack */
    private pushOverlayUndo() {
        this.overlayUndoStack.push({
            gridLines: this.gridLines.map(g => ({ ...g, origin: { ...g.origin } })),
            dimensions: this.dimensions.map(d => ({ ...d, p1: { ...d.p1 }, p2: { ...d.p2 } })),
        });
        if (this.overlayUndoStack.length > this.OVERLAY_MAX_UNDO) {
            this.overlayUndoStack.shift();
        }
        // Any new action clears redo
        this.overlayRedoStack.length = 0;
        // Notify main thread so unified action stack records this
        self.postMessage({ type: 'OVERLAY_ACTION_PUSHED' });
    }

    /** Undo last grid-line or dimension mutation */
    handleOverlayUndo() {
        const snapshot = this.overlayUndoStack.pop();
        if (!snapshot) return;
        // push current state onto redo
        this.overlayRedoStack.push({
            gridLines: this.gridLines.map(g => ({ ...g, origin: { ...g.origin } })),
            dimensions: this.dimensions.map(d => ({ ...d, p1: { ...d.p1 }, p2: { ...d.p2 } })),
        });
        this.gridLines = snapshot.gridLines;
        this._glVersion++;
        this.dimensions = snapshot.dimensions;
        this.gridLineSelectedId = null;
        this.gridLineHoveredId = null;
        this.dimSelectedId = null;
        this.dimHoveredId = null;
        this.syncOverlayData();
        this.renderOverlay();
    }

    /** Redo last undone grid-line or dimension mutation */
    handleOverlayRedo() {
        const snapshot = this.overlayRedoStack.pop();
        if (!snapshot) return;
        // push current state onto undo
        this.overlayUndoStack.push({
            gridLines: this.gridLines.map(g => ({ ...g, origin: { ...g.origin } })),
            dimensions: this.dimensions.map(d => ({ ...d, p1: { ...d.p1 }, p2: { ...d.p2 } })),
        });
        this.gridLines = snapshot.gridLines;
        this._glVersion++;
        this.dimensions = snapshot.dimensions;
        this.gridLineSelectedId = null;
        this.gridLineHoveredId = null;
        this.dimSelectedId = null;
        this.dimHoveredId = null;
        this.syncOverlayData();
        this.renderOverlay();
    }

    /** Sync current gridLines + dimensions data to main thread for project saving */
    private syncOverlayData() {
        const dimensionMap: Record<string, any> = {};
        for (const d of this.dimensions) {
            dimensionMap[d.id] = {
                id: d.id,
                p1: { ...d.p1 },
                p2: { ...d.p2 },
                offset: d.offset,
                dimensionType: (d as any).dimensionType || 'aligned',
            };
        }
        const gridLineMap: Record<string, any> = {};
        for (const g of this.gridLines) {
            gridLineMap[g.id] = {
                id: g.id,
                origin: { ...g.origin },
                angle: g.angle,
                locked: g.locked,
                visible: g.visible,
            };
        }
        self.postMessage({
            type: 'SYNC_OVERLAY_DATA',
            payload: { Dimension: dimensionMap, GridLine: gridLineMap }
        });
    }

    /** Load saved overlay data (gridLines + dimensions) from project */
    handleLoadOverlayData(payload: { Dimension?: Record<string, any>; GridLine?: Record<string, any> }) {
        if (payload.Dimension) {
            this.dimensions = Object.values(payload.Dimension).map((d: any) => ({
                id: d.id,
                p1: { x: d.p1.x, y: d.p1.y },
                p2: { x: d.p2.x, y: d.p2.y },
                offset: d.offset || 0,
                dimensionType: d.dimensionType || 'aligned',
            }));
            // Update next ID counter
            let maxId = 0;
            for (const d of this.dimensions) {
                const match = d.id.match(/dim_(\d+)/);
                if (match) maxId = Math.max(maxId, parseInt(match[1]));
            }
            this.dimensionNextId = maxId + 1;
        }
        if (payload.GridLine) {
            this.gridLines = Object.values(payload.GridLine).map((g: any) => ({
                id: g.id,
                origin: { x: g.origin.x, y: g.origin.y },
                angle: g.angle,
                locked: g.locked ?? false,
                visible: g.visible ?? true,
            }));
            // Update next ID counter
            let maxId = 0;
            for (const g of this.gridLines) {
                const match = g.id.match(/gl_(\d+)/);
                if (match) maxId = Math.max(maxId, parseInt(match[1]));
            }
            this.gridLineNextId = maxId + 1;
        }
        this._glVersion++;
        this.renderOverlay();
    }

    // ── Spatial index — persistent, incrementally updated on each PATCH_FLOOR ─
    private spatialIdx = new WorkerSpatialIndex();

    // ── Graphics object pools — reuse instead of destroy/create each frame ─
    private wallPool = new Map<string, WallPoolEntry>();
    private externalAreaPool = new Map<string, AreaPoolEntry>();
    private areaPool = new Map<string, AreaPoolEntry>();
    private vertPool = new Map<string, Graphics>();
    private itemPool = new Map<string, Container>();
    private structurePool = new Map<string, Container>();

    // ── Dirty flags for selective re-render ───────────────────────────────
    private dirtyGrid = true;
    private renderScheduled = false;
    private renderLightOnly = false; // if true, next scheduled render skips pool rebuilds
    private lastLabelZoom = 1;        // track last zoom used for label layout
    private labelRefreshTimer: any = null; // debounce timer for post-zoom label refresh
    private lastStructZoom = 1;       // track last zoom used for structure stroke widths
    private structRefreshTimer: any = null; // debounce timer for post-zoom structure redraw

    // ── Hole dimension label positions (populated by renderOverlay, used for click detection) ──
    private holeDimLabels: Array<{
        holeId: string;
        wallId: string;
        segType: 'start' | 'width' | 'end';
        x: number; y: number;
        hw: number; hh: number;
        value: number;
    }> = [];
    private hiddenWallLabelId: string | null = null; // wall whose dim label is hidden for hole selection
    // ─────────────────────────────────────────────────────────────────────
    // INIT
    // ─────────────────────────────────────────────────────────────────────
    public async init(payload: InitPayload) {
        this.app = new Application();
        await this.app.init({
            canvas: payload.canvas as any,
            width: Math.floor(payload.width || 100),
            height: Math.floor(payload.height || 100),
            backgroundColor: payload.theme === 'dark' ? 0x080c18 : 0xf0f0f0,
            antialias: true,
            resolution: Math.floor(payload.resolution || 1),
            autoDensity: true,
            autoStart: false, // manual render management
        });

        this.rootC = new Container();
        this.rootC.sortableChildren = true;
        this.app.stage.addChild(this.rootC);

        this.gridGfx = new Graphics();
        this.gridGfx.zIndex = 0;
        this.rootC.addChild(this.gridGfx);

        this.floorOutlineC = new Container();
        this.floorOutlineC.zIndex = 0.5;
        this.rootC.addChild(this.floorOutlineC);

        this.floorOutlineGfx = new Graphics();
        this.floorOutlineC.addChild(this.floorOutlineGfx);

        this.externalAreasC = new Container();
        this.externalAreasC.zIndex = 1;
        this.rootC.addChild(this.externalAreasC);

        this.areasC = new Container();
        this.areasC.zIndex = 2;
        this.rootC.addChild(this.areasC);

        this.ceilingOverlayC = new Container();
        this.ceilingOverlayC.zIndex = CEILING_OVERLAY_ZINDEX;
        this.ceilingOverlayC.visible = false; // hidden by default (FLOOR mode)
        this.rootC.addChild(this.ceilingOverlayC);

        this.itemsC = new Container();
        this.itemsC.zIndex = 2.3;           // floor/general/wall items BELOW ceiling overlay
        this.rootC.addChild(this.itemsC);

        // Ceiling items container: rendered ABOVE ceiling overlay so ceiling-mounted
        // fixtures (lights, fans, etc.) appear on top of the translucent overlay.
        this.ceilingItemsC = new Container();
        this.ceilingItemsC.zIndex = 3;
        this.rootC.addChild(this.ceilingItemsC);

        this.structuresC = new Container();
        this.structuresC.zIndex = 3.5;
        this.rootC.addChild(this.structuresC);

        this.wallsC = new Container();
        this.wallsC.zIndex = 4;
        this.rootC.addChild(this.wallsC);

        this.dimLabelsC = new Container();
        this.dimLabelsC.zIndex = 5;
        this.rootC.addChild(this.dimLabelsC);

        this.overlayGfx = new Graphics();
        this.overlayGfx.zIndex = 6;
        this.rootC.addChild(this.overlayGfx);

        this.overlayTextC = new Container();
        this.overlayTextC.zIndex = 6.1;
        this.rootC.addChild(this.overlayTextC);

        this.previewStructureGfx = new Graphics();
        this.previewStructureGfx.zIndex = 6;
        this.previewStructureGfx.alpha = 0.6;
        this.rootC.addChild(this.previewStructureGfx);

        this.gridLinesOverlayGfx = new Graphics();
        this.gridLinesOverlayGfx.zIndex = 5.5; // between dimLabels and overlay
        this.rootC.addChild(this.gridLinesOverlayGfx);

        this._cameraStudioGfx = new Graphics();
        this._cameraStudioGfx.zIndex = 6.5;
        this._cameraStudioGfx.visible = false;
        this.rootC.addChild(this._cameraStudioGfx);

        // Height label (orange badge with white text, e.g. "0.80m")
        this._camHeightLabel = new Text({
            text: '',
            style: new TextStyle({ fontSize: 11, fontWeight: 'bold', fill: 0xFFFFFF, fontFamily: 'Nunito, sans-serif' }),
        });
        this._camHeightLabel.anchor.set(0.5, 0);
        this._camHeightLabel.visible = false;
        this._cameraStudioGfx.addChild(this._camHeightLabel);

        // Angle label container (dark background + white text, e.g. "0°")
        this._camAngleLabel = new Container();
        this._camAngleLabel.visible = false;
        this._cameraStudioGfx.addChild(this._camAngleLabel);

        // Selection box height text labels
        this._camStartHText = new Text({
            text: '',
            style: new TextStyle({ fontSize: 9, fontWeight: 'bold', fill: 0xFFFFFF, fontFamily: 'Nunito, sans-serif' }),
        });
        this._camStartHText.anchor.set(0.5, 0.5);
        this._camStartHText.visible = false;
        this._cameraStudioGfx.addChild(this._camStartHText);

        this._camEndHText = new Text({
            text: '',
            style: new TextStyle({ fontSize: 9, fontWeight: 'bold', fill: 0xFFFFFF, fontFamily: 'Nunito, sans-serif' }),
        });
        this._camEndHText.anchor.set(0.5, 0.5);
        this._camEndHText.visible = false;
        this._cameraStudioGfx.addChild(this._camEndHText);

        this.vertsC = new Container();
        this.vertsC.zIndex = 7;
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

        // Execute buffered fit-to-view (data arrives via PATCH_FLOOR before init completes)
        if (this._pendingFitToView && Object.keys(this.activeLayer.vertices).length > 0) {
            this._pendingFitToView = false;
            this._executeFitToView(this._pendingFitToViewMode);
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // PATCH_FLOOR — delta merge + scoped computeJoins
    // ─────────────────────────────────────────────────────────────────────
    public applyPatch(patch: PatchFloorPayload) {
        // Merge additions / changes
        if (patch.lines) Object.assign(this.activeLayer.lines, patch.lines);
        if (patch.vertices) Object.assign(this.activeLayer.vertices, patch.vertices);
        if (patch.areas) Object.assign(this.activeLayer.areas, patch.areas);
        if ((patch as any).externalAreas) Object.assign(this.activeLayer.externalAreas, (patch as any).externalAreas);
        if (patch.holes) Object.assign(this.activeLayer.holes, patch.holes);
        if (patch.items) Object.assign(this.activeLayer.items, patch.items);
        if (patch.structures) Object.assign(this.activeLayer.structures, patch.structures);
        if (patch.groups) {
            if (!this.activeLayer.groups) this.activeLayer.groups = {};
            Object.assign(this.activeLayer.groups, patch.groups);
        }

        // Track removed IDs for pool cleanup
        // ── Before removing areas, capture walls that belonged to them so we can
        //    redraw them without the isInSelectedArea flag (clearing green highlight).
        const wallsAffectedByRemovedAreas = new Set<string>();
        if (patch.removed?.areas?.length) {
            for (const areaId of patch.removed.areas) {
                const area = this.activeLayer.areas[areaId];
                if (area?.vertices) {
                    const areaVertSet = new Set(area.vertices as string[]);
                    for (const [wid, wall] of Object.entries<any>(this.activeLayer.lines)) {
                        if (wall.vertices?.every((v: string) => areaVertSet.has(v))) {
                            wallsAffectedByRemovedAreas.add(wid);
                        }
                    }
                }
            }
        }

        if (patch.removed) {
            patch.removed.lines?.forEach((id: string) => delete this.activeLayer.lines[id]);
            patch.removed.vertices?.forEach((id: string) => delete this.activeLayer.vertices[id]);
            patch.removed.areas?.forEach((id: string) => delete this.activeLayer.areas[id]);
            (patch.removed as any).externalAreas?.forEach((id: string) => delete this.activeLayer.externalAreas[id]);
            patch.removed.holes?.forEach((id: string) => delete this.activeLayer.holes[id]);
            patch.removed.items?.forEach((id: string) => delete this.activeLayer.items[id]);
            patch.removed.structures?.forEach((id: string) => delete this.activeLayer.structures[id]);
            patch.removed.groups?.forEach((id: string) => {
                if (this.activeLayer.groups) delete this.activeLayer.groups[id];
            });
        }

        // Store for use in renderChangedEntities
        (patch as any)._wallsAffectedByRemovedAreas = wallsAffectedByRemovedAreas;

        // ── Spatial index incremental update ─────────────────────────────
        // Must run AFTER the layer is merged so the index can read updated
        // vertex coordinates for wall bounding boxes.
        this.spatialIdx.patch(patch, this.activeLayer);

        // ── Scoped computeJoins: only when structural elements changed ────
        const structureChanged =
            !!(patch.lines || patch.vertices ||
                patch.removed?.lines || patch.removed?.vertices);

        if (structureChanged) {
            // Repair any orphaned/duplicate hole references from wall splits/merges
            sanitizeHoles(this.activeLayer);
            this.activeJoins = computeJoins(
                this.activeLayer.lines,
                this.activeLayer.vertices
            );
            this.recomputeComponentCenters();
            // Mark adjacent lines dirty when joins change (they affect mitre geometry)
            this.markAdjacentWallsDirtyFromPatch(patch);
        }


        // Handle reference floor data if present in the patch
        if ('referenceFloor' in patch) {
            this.referenceLayer = patch.referenceFloor ?? null;
        }

        // Handle cross-floor vertices for snapping — rebuild R-tree index
        if ('crossFloorVertices' in patch) {
            this.crossFloorVertices = patch.crossFloorVertices ?? [];
            this.spatialIdx.rebuildCrossFloor(this.crossFloorVertices);
            // Build ID→Vertex lookup map for O(1) resolution after R-tree query
            this.crossFloorVerticesMap = new Map();
            for (const v of this.crossFloorVertices) {
                this.crossFloorVerticesMap.set(v.id, v);
            }
        }

        // If Pixi hasn't finished its async initialization, don't attempt to render yet.
        // The init() method will call renderAll() naturally when it finishes.
        if (!this.pixiReady) {
            return;
        }

        // Redraw reference floor outlines if reference data changed
        if ('referenceFloor' in patch) {
            this.drawReferenceFloor();
        }

        this.renderChangedEntities(patch);

        // If init() completed but PATCH_FLOOR with project data arrived after,
        // execute the buffered fit-to-view now.
        if (this._pendingFitToView && Object.keys(this.activeLayer.vertices).length > 0) {
            this._pendingFitToView = false;
            this._executeFitToView(this._pendingFitToViewMode);
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // PATCH_REFERENCE_FLOOR — render previous floor as grey outlines
    // ─────────────────────────────────────────────────────────────────────
    public applyReferenceFloor(payload: any) {
        this.referenceLayer = payload;
        if (!this.pixiReady) return;
        this.drawReferenceFloor();
        this.app.render();
    }

    private drawReferenceFloor() {
        if (!this.floorOutlineGfx) return;
        this.floorOutlineGfx.clear();

        if (!this.referenceLayer) return;

        const { lines, vertices, externalAreas } = this.referenceLayer;
        const STROKE_COLOR = 0xA0A6AD; // Light grey
        // Zoom-independent width so outlines stay visible at any zoom level
        const strokeWidth = 3 / (this.ui.zoom || 1);

        for (const line of Object.values(lines) as any[]) {
            if (!line.vertices || line.vertices.length < 2) continue;
            const v0 = vertices[line.vertices[0]];
            const v1 = vertices[line.vertices[1]];
            if (!v0 || !v1) continue;

            this.floorOutlineGfx
                .moveTo(v0.x, v0.y)
                .lineTo(v1.x, v1.y)
                .stroke({ width: strokeWidth, color: STROKE_COLOR, alpha: 0.5 });
        }

        if (externalAreas) {
            const z = this.ui.zoom || 1;
            const strokeWidth = 2 / z;
            const dashLen = 6 / z;
            const gapLen = 6 / z;
            for (const ea of Object.values(externalAreas) as any[]) {
                if (!ea.vertices || ea.vertices.length < 3) continue;
                const eaVerts = ea.vertices.map((vid: string) => vertices[vid]).filter(Boolean);
                if (eaVerts.length < 3) continue;

                // Draw dashed line for each edge of the reference external area
                for (let i = 0; i < eaVerts.length; i++) {
                    const v0 = eaVerts[i];
                    const v1 = eaVerts[(i + 1) % eaVerts.length];
                    this.drawDashedLine(v0.x, v0.y, v1.x, v1.y, dashLen, gapLen, STROKE_COLOR, strokeWidth, 0.5, this.floorOutlineGfx);
                }
            }
        }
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
        const prevSelectedType = this.ui.selectedType;
        const prevLineVis = this.ui.lineVisibility;
        const prevAreaVis = this.ui.areaVisibility;
        const prevUnit = this.ui.unit;
        const prevMode = this.ui.editor2DMode;
        const prevPlacementMode = this.ui.placementMode;
        const prevVisibility = this.ui.visibilitySettings ? { ...this.ui.visibilitySettings } : null;
        const prevMultiSelection = this.ui.multiSelection || [];

        Object.assign(this.ui, patch);

        if (!this.pixiReady) return;

        if ('multiSelection' in patch) {
            const nextMultiSelection = patch.multiSelection || [];
            const allIds = new Set<string>();
            prevMultiSelection.forEach(e => allIds.add(e.id));
            nextMultiSelection.forEach(e => allIds.add(e.id));
            for (const id of allIds) {
                if (this.activeLayer.items[id]) this.redrawItem(id);
                else if (this.activeLayer.structures?.[id]) this.redrawStructure(id);
            }
            this.renderOverlay();
        }

        if ('groupEditMode' in patch) {
            this.renderOverlay();
        }

        // ── Show/Hide visibility settings changed — toggle container visibility ──
        if (patch.visibilitySettings && this.ui.visibilitySettings) {
            const vis = this.ui.visibilitySettings;
            const changed = !prevVisibility ||
                vis.floor !== prevVisibility.floor ||
                vis.ceiling !== prevVisibility.ceiling ||
                vis.wall !== prevVisibility.wall ||
                vis.furniture !== prevVisibility.furniture ||
                vis.dimensions !== prevVisibility.dimensions ||
                vis.externalArea !== prevVisibility.externalArea;

            if (changed) {
                this.areasC.visible = vis.floor;
                this.wallsC.visible = vis.wall;
                this.vertsC.visible = vis.wall;
                this.itemsC.visible = vis.furniture;
                this.ceilingItemsC.visible = vis.furniture;
                this.structuresC.visible = vis.furniture;
                this.dimLabelsC.visible = vis.dimensions;
                this.externalAreasC.visible = vis.externalArea;
                // Ceiling overlay respects both placement mode AND visibility
                this.ceilingOverlayC.visible = vis.ceiling && this.ui.placementMode === 'CEILING';
                // Sync showDimensions with visibility setting so external area edge labels update
                this.ui.showDimensions = vis.dimensions;
                // Redraw external areas so their inline edge dimensions reflect the new setting
                if (!prevVisibility || vis.dimensions !== prevVisibility.dimensions) {
                    for (const [id] of this.externalAreaPool) {
                        this.redrawExternalArea(id);
                    }
                }
                this.app.render();
            }
        }

        // Placement mode switch (FLOOR ↔ CEILING): selective update only
        // Only re-sync ceiling overlay + items (for interactivity); skip walls/areas/grid
        if (prevPlacementMode !== this.ui.placementMode) {
            this.syncCeilingOverlay();
            this.syncItemPool();
            this.app.render();
        }

        if (prevMode !== this.ui.editor2DMode) {
            for (const id of Object.keys(this.activeLayer.items)) {
                this.redrawItem(id);
            }
            for (const id of Object.keys(this.activeLayer.areas)) {
                this.redrawArea(id);
            }
            this.scheduleRender(false);
            return;
        }

        // If visibility settings change, we need a full redraw of the elements
        if (prevLineVis !== this.ui.lineVisibility || prevAreaVis !== this.ui.areaVisibility) {
            this.renderAll();
            return;
        }

        if (prevUnit !== this.ui.unit) {
            this.refreshAllLabels();
        }

        // Targeted vertex/wall redraws + immediate light render when selection changed.
        if (prevSelectedId !== this.ui.selectedId) {
            const toRedrawVerts = new Set<string>();
            const toRedrawWalls = new Set<string>();

            // ── Unhighlight previous selection ────────────────────────────────
            if (prevSelectedId) {
                const prevWall = this.activeLayer.lines[prevSelectedId];
                if (prevWall) {
                    // Previously selected wall
                    toRedrawWalls.add(prevSelectedId);
                    prevWall.vertices?.forEach((vid: string) => toRedrawVerts.add(vid));
                }
                // Previously selected area — unhighlight only its walls (targeted redraw).
                // If the area is already gone (it was just deleted), Fix 1 in applyPatch has
                // already queued the precise wall redraws before deletion — nothing to do here.
                const prevArea = this.activeLayer.areas[prevSelectedId];
                if (prevSelectedType === 'area' && prevArea) {
                    const prevAreaVertSet = new Set(prevArea.vertices);
                    for (const [wid, w] of Object.entries<any>(this.activeLayer.lines)) {
                        if (w.vertices?.every((v: string) => prevAreaVertSet.has(v))) {
                            toRedrawWalls.add(wid);
                        }
                    }
                }
            }

            // ── Highlight new selection ───────────────────────────────────────
            if (this.ui.selectedId) {
                if (this.ui.selectedType === 'wall') {
                    const newWall = this.activeLayer.lines[this.ui.selectedId];
                    if (newWall) {
                        toRedrawWalls.add(this.ui.selectedId);
                        newWall.vertices?.forEach((vid: string) => toRedrawVerts.add(vid));
                    }
                } else if (this.ui.selectedType === 'area') {
                    const newArea = this.activeLayer.areas[this.ui.selectedId];
                    if (newArea) {
                        const newAreaVertSet = new Set(newArea.vertices);
                        for (const [wid, w] of Object.entries<any>(this.activeLayer.lines)) {
                            if (w.vertices?.every((v: string) => newAreaVertSet.has(v))) {
                                toRedrawWalls.add(wid);
                            }
                        }
                    }
                }
            }

            toRedrawVerts.forEach(id => this.redrawVertex(id));
            // Expand to include junction neighbors so fills stay in sync
            this.expandWallSet(toRedrawWalls);
            toRedrawWalls.forEach(id => this.redrawWall(id));

            // ── Redraw structures on selection change so blue highlight is
            //    removed (prev) or applied (new) ──────────────────────────────
            if (prevSelectedType === 'structure' && prevSelectedId && this.activeLayer.structures?.[prevSelectedId]) {
                this.redrawStructure(prevSelectedId);
            }
            if (this.ui.selectedType === 'structure' && this.ui.selectedId && this.activeLayer.structures?.[this.ui.selectedId]) {
                this.redrawStructure(this.ui.selectedId);
            }

            this.renderFrame();
            return;
        }

        // Background colour on theme change
        if (prevTheme !== this.ui.theme && this.app?.renderer) {
            this.app.renderer.background.color =
                this.ui.theme === 'dark' ? 0x080c18 : 0xf0f0f0;
        }

        // Pan/zoom: apply transform (worker already owns these during wheel/drag)
        const panZoomChanged =
            this.ui.zoom !== prevZoom ||
            this.ui.panX !== prevPanX ||
            this.ui.panY !== prevPanY;

        // Only apply incoming pan/zoom if worker isn't actively interacting
        // (prevents rubber-banding during scroll/drag)
        const isInteracting =
            this.isPanning || this._isPanning || !!this.dragState ||
            Date.now() - this.lastWheelTime < 200 ||
            Date.now() - this.lastKeyPanTime < 200;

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

        // Tool switch: clear previews (unless they were passed in via the patch payload)
        if (prevTool !== this.ui.tool) {
            this.previewHole = null;
            this.previewItem = patch.previewItem ?? null;
            this.previewStructure = patch.previewStructure ?? null;
            if (this.ui.tool !== 'wall') {
                this.drawStartId = undefined;
                this.drawStartX = undefined;
                this.drawStartY = undefined;
            }
            // Clear measure state when switching away from measure tool
            if (prevTool === 'measure') {
                this.measureStart = null;
                this.measureEnd = null;
                this.measureFinalized = false;
            }
            // Clear external area drawing state when switching away
            if (prevTool === 'external_area') {
                this.externalAreaPoints = [];
                self.postMessage({ type: 'DRAWING_DIMENSION_CLEAR' });
            }
            if (prevTool === 'custom_stair') {
                this.customStairPoints = [];
            }
            // Clear grid line drawing state when switching away
            if (prevTool === 'gridLine') {
                this.gridLineDrawOrigin = null;
                this.gridLineSelectedId = null;
                this.gridLineDragId = null;
                this.gridLineDragStart = null;
                this.gridLineDragOrigOrigin = null;
                this.gridLineOffsetState = null;
            }
            // Clear dimension drawing state when switching away
            if (prevTool === 'dimension') {
                this.dimDrawP1 = null;
                this.dimDrawP2 = null;
                this.dimDrawOffset = 0;
                this.dimSelectedId = null;
                this.dimDragId = null;
                this.dimDragStart = null;
                this.dimDragOrigP1 = null;
                this.dimDragOrigP2 = null;
                self.postMessage({ type: 'DIMENSION_TOOL_INPUT_CLEAR' });
            }
        } else if (patch.previewItem !== undefined) {
            // Keep preview metadata perfectly in sync with UI store even without a tool switch.
            // When updateItemPreview runs later, it will use this existing metadata.
            this.previewItem = patch.previewItem ? { ...this.previewItem, ...patch.previewItem } : null;
        }
        if (patch.previewStructure !== undefined) {
            this.previewStructure = patch.previewStructure ? { ...this.previewStructure, ...patch.previewStructure } : null;
        }

        // During active pan/zoom/drag the worker already rendered the correct frame directly.
        // The PATCH_UI from syncUIToMain is just a store sync — no need to schedule another render.
        const isInteractingNow = this.isPanning || this._isPanning || !!this.dragState || Date.now() - this.lastWheelTime < 200 || Date.now() - this.lastKeyPanTime < 200;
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
    // Line draw control (called from DRAW_START / CANCEL_DRAW messages)
    // ─────────────────────────────────────────────────────────────────────
    public setDrawStart(id?: string, x?: number, y?: number) {
        this.drawStartId = id;
        this.drawStartX = x;
        this.drawStartY = y;
        // Starting a new chain clears the "just cancelled" armed state
        if (id !== undefined) this.justCancelledChain = false;
        // Reset ortho-tooltip suppression for the new/cleared drawing session
        if (id === undefined) {
            this._orthoLocked = false;
        }

        // When the chain ends (room completed or cancelled), clear the stale
        // snappedVertexId so the closing vertex is no longer drawn as a snap target
        // on the next new line draw.
        if (id === undefined && this.mouse.snappedVertexId) {
            const prevSnapped = this.mouse.snappedVertexId;
            this.mouse = { ...this.mouse, snappedVertexId: undefined };
            this.redrawVertex(prevSnapped);
        }

        if (id === undefined) {
            // Signal React to unmount the floating drawing dimension input
            self.postMessage({ type: 'DRAWING_DIMENSION_CLEAR' });
        }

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
        if (this.dirtyGrid) {
            this.drawGrid();
            this.drawReferenceFloor();
            this.dirtyGrid = false;
        }
        if (this.ui.zoom !== this.lastLabelZoom) {
            this.lastLabelZoom = this.ui.zoom;
            this.applyLabelVisibilityThresholds();
            this.scheduleLabelsRefreshAfterZoom();
        }
        if (this.ui.zoom !== this.lastStructZoom) {
            this.lastStructZoom = this.ui.zoom;
            this.scheduleStructureRefreshAfterZoom();
        }
        this.renderGridLinesLayer();
        this.renderOverlay();
    }

    private applyLabelVisibilityThresholds() {
        if (!this.ui.showDimensions) return;
        const MIN_THRESHOLD_AT_LOW_ZOOM = 550;
        const threshold = Math.max(0, MIN_THRESHOLD_AT_LOW_ZOOM * (1 - this.ui.zoom));
        const isZoomTooSmall = this.ui.zoom < 0.02;

        for (const [, entry] of this.wallPool) {
            if (entry.label && (entry.label as any).wallLength !== undefined) {
                entry.label.visible = !isZoomTooSmall && (entry.label as any).wallLength >= threshold;
            }
        }

        // Also update external area edge dimension label visibility
        for (const [, entry] of this.externalAreaPool) {
            if (!entry.label) continue;
            for (let i = 1; i < entry.label.children.length; i++) {
                const child = entry.label.children[i] as any;
                if (child && child.edgeLength !== undefined) {
                    child.visible = !isZoomTooSmall && child.edgeLength >= threshold;
                }
            }
        }
    }

    // Hide labels instantly during scroll; recompute once scrolling settles.
    // Safe for large plans — O(N) geometry work fires at most once per zoom gesture.
    private scheduleLabelsRefreshAfterZoom() {
        if (!this.ui.showDimensions) return;

        // Debounce: cancel any pending refresh and schedule a new one
        if (this.labelRefreshTimer) clearTimeout(this.labelRefreshTimer);
        this.labelRefreshTimer = setTimeout(() => {
            this.labelRefreshTimer = null;
            this.refreshAllLabels();
            if (this.pixiReady) this.app.render();
        }, 200); // 200ms ensures it only regenerates heavy text geometry after zooming COMPLETELY STOPS
    }

    // Debounced structure redraw after zoom — keeps stroke widths constant screen-size
    private scheduleStructureRefreshAfterZoom() {
        if (this.structRefreshTimer) clearTimeout(this.structRefreshTimer);
        this.structRefreshTimer = setTimeout(() => {
            this.structRefreshTimer = null;
            this.syncStructurePool();
            // In presentation mode, items are rendered as sprites (no stroke-width
            // adjustments needed). Skip full item pool rebuild to prevent texture
            // flicker caused by async re-loads during rapid zoom.
            if (this.ui.editor2DMode !== 'presentation') {
                this.syncItemPool();
            }
            if (this.pixiReady) this.app.render();
        }, 150);
    }

    private vertexWallCount = new Map<string, number>();

    private recomputeComponentCenters() {
        this.componentCenters.clear();
        this.vertexWallCount.clear();
        this._vertexWallMap = null; // invalidate cached map

        const vMap = new Map<string, string[]>();
        const allWalls = this.activeLayer.lines;
        const allVerts = this.activeLayer.vertices;

        for (const w of Object.values<any>(allWalls)) {
            for (const vid of w.vertices) {
                if (!vMap.has(vid)) vMap.set(vid, []);
                vMap.get(vid)!.push(w.id);
                this.vertexWallCount.set(vid, (this.vertexWallCount.get(vid) ?? 0) + 1);
            }
        }
        // Cache for expandWallQueue / expandWallSet
        this._vertexWallMap = vMap;

        const visitedWalls = new Set<string>();

        for (const wid of Object.keys(allWalls)) {
            if (visitedWalls.has(wid)) continue;

            const compWalls: string[] = [];
            const compVerts = new Set<string>();
            const queue: string[] = [wid];
            visitedWalls.add(wid);

            while (queue.length > 0) {
                const currId = queue.shift()!;
                compWalls.push(currId);
                const w = allWalls[currId];
                if (!w) continue;

                for (const vid of w.vertices) {
                    compVerts.add(vid);
                    const neighbors = vMap.get(vid) || [];
                    for (const nWid of neighbors) {
                        if (!visitedWalls.has(nWid)) {
                            visitedWalls.add(nWid);
                            queue.push(nWid);
                        }
                    }
                }
            }

            let cx = 0, cy = 0;
            compVerts.forEach(vid => {
                const v = allVerts[vid];
                if (v) { cx += v.x; cy += v.y; }
            });
            if (compVerts.size > 0) {
                cx /= compVerts.size;
                cy /= compVerts.size;
            }

            for (const cWid of compWalls) {
                this.componentCenters.set(cWid, { cx, cy });
            }
        }
    }

    // Recompute all wall dimension labels + area labels when unit or zoom changes.
    // Called once after scrolling settles OR when the unit setting changes.
    private refreshAllLabels() {
        if (this.ui.showDimensions) {
            for (const [id, entry] of this.wallPool) {
                const wall = this.activeLayer.lines[id];
                if (!wall || !entry.label) continue;
                const compCenter = this.componentCenters.get(wall.id);
                updateDimensionLabel(
                    entry.label as any, wall, this.activeLayer.vertices, this.activeLayer.lines,
                    this.activeLayer.areas, this.activeJoins, this.ui.zoom, this.ui.unit as any,
                    this.ui.lineVisibility, compCenter
                );
            }
        }
        // Also update area labels (show area value in the current unit)
        for (const [id, entry] of this.areaPool) {
            const area = this.activeLayer.areas[id];
            if (!area || !entry.label) continue;
            updateAreaLabel(entry.label as any, area, this.activeLayer.vertices, this.activeLayer.lines, this.ui.areaVisibility, this.ui.unit as any, this.ui.zoom);
        }
        // Refresh external area labels (redraw to update font sizes and visibility)
        for (const [id] of this.externalAreaPool) {
            this.redrawExternalArea(id);
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // DOM events — main dispatcher
    // ─────────────────────────────────────────────────────────────────────
    private lastPointerEvent: DomEventPayload | null = null;
    // Tracks the previous Shift keydown state so we can detect the rising
    // edge (false→true) and toggle the sticky ortho lock exactly once per
    // physical key press, regardless of OS auto-repeat behavior.
    private _shiftDownPrev = false;

    public handleEvent(e: DomEventPayload) {
        if (!this.pixiReady) return;

        if (e.type === 'dblclick') {
            if (this.ui.tool === 'custom_stair' && this.customStairPoints.length > 1) {
                self.postMessage({
                    type: 'COMMIT_CUSTOM_STAIR',
                    payload: { points: this.customStairPoints }
                });
                this.customStairPoints = [];
                this.renderOverlay();
                return;
            }
            const sceneX = (e.clientX - this.ui.panX) / this.ui.zoom;
            const sceneY = (e.clientY - this.ui.panY) / this.ui.zoom;
            if (this.activeLayer.groups) {
                for (const [groupId, group] of Object.entries(this.activeLayer.groups)) {
                    if (this.hitTestGroup(group as Group, sceneX, sceneY)) {
                        self.postMessage({ type: 'ENTER_GROUP_EDIT', payload: { groupId } });
                        return;
                    }
                }
            }
            return;
        }

        if (e.type === 'keydown' || e.type === 'keyup') {
            const shiftNow = !!e.shiftKey;
            const shiftRisingEdge = e.type === 'keydown' && shiftNow && !this._shiftDownPrev;

            // When Shift is pressed while wall or external_area tool is active,
            // permanently suppress the ortho tooltip for the rest of this session.
            if (shiftRisingEdge) {
                const isWallTool = this.ui.tool === 'wall';
                const isEATool = this.ui.tool === 'external_area';
                const isCustomStairTool = this.ui.tool === 'custom_stair';
                const isMeasure = this.ui.tool === 'measure';
                const isDim = this.ui.tool === 'dimension';
                // Toggle sticky ortho lock on each fresh Shift press for drawing tools.
                if (isWallTool || isEATool || isCustomStairTool || isMeasure || isDim) {
                    this._orthoLocked = !this._orthoLocked;
                }
            }

            // Update edge tracker (keyup always clears; keydown sets to current shift state)
            if (e.type === 'keyup') {
                this._shiftDownPrev = false;
            } else {
                this._shiftDownPrev = shiftNow;
            }

            if (this.lastPointerEvent) {
                // Instantly re-evaluate the last pointer position with the new modifier key state
                this.lastPointerEvent.shiftKey = e.shiftKey;
                this.handleEvent(this.lastPointerEvent);
            }
            return;
        }

        if (e.type === 'pointermove' || e.type === 'pointerdown' || e.type === 'pointerup') {
            this.lastPointerEvent = { ...e };
        }

        // ── Camera Studio guard: allow zoom (wheel) and pan (any button drag) ──
        // Block all normal selection, wall editing, item placement etc.
        if (this._cameraStudioActive) {
            if (e.type === 'wheel') {
                this.handleWheel(e);
                return;
            }
            // Allow any mouse button for panning in camera studio mode
            if (e.type === 'pointerdown') {
                this._isPanning = true;
                this._panStart = { x: e.clientX, y: e.clientY };
                this._panOrigX = this.ui.panX;
                this._panOrigY = this.ui.panY;
                return;
            }
            if (e.type === 'pointermove' && this._isPanning && this._panStart) {
                const dx = e.clientX - this._panStart.x;
                const dy = e.clientY - this._panStart.y;
                this.ui.panX = this._panOrigX + dx;
                this.ui.panY = this._panOrigY + dy;
                this.updateTransform();
                this.dirtyGrid = true;
                this.renderFrame();
                this.syncUIToMain();
                return;
            }
            if ((e.type === 'pointerup' || e.type === 'pointercancel') && this._isPanning) {
                this._isPanning = false;
                this._panStart = null;
                return;
            }
            // Block all other events (hover selection, etc.)
            return;
        }

        this.screenMouse.x = e.clientX;
        this.screenMouse.y = e.clientY;

        const sceneX = (e.clientX - this.ui.panX) / this.ui.zoom;
        const sceneY = (e.clientY - this.ui.panY) / this.ui.zoom;
        const raw = { x: sceneX, y: sceneY };
        // Keep an unsnapped copy for hit-testing (raw gets mutated by ortho/snap)
        const unsnapped = { x: sceneX, y: sceneY };

        // --- Orthogonal Snap Logic ---
        let orthoGuide: import('../../../core/geometry/snapping').SnapGuide | undefined = undefined;
        let orthoStartX: number | undefined;
        let orthoStartY: number | undefined;

        if (this.ui.tool === 'wall') {
            orthoStartX = this.drawStartX;
            orthoStartY = this.drawStartY;
        } else if (this.ui.tool === 'external_area' && this.externalAreaPoints.length > 0) {
            const lastPt = this.externalAreaPoints[this.externalAreaPoints.length - 1];
            orthoStartX = lastPt.x;
            orthoStartY = lastPt.y;
        } else if (this.ui.tool === 'custom_stair' && this.customStairPoints.length > 0) {
            const lastPt = this.customStairPoints[this.customStairPoints.length - 1];
            orthoStartX = lastPt.x;
            orthoStartY = lastPt.y;
        } else if (this.ui.tool === 'measure' && this.measureStart && !this.measureFinalized) {
            orthoStartX = this.measureStart.x;
            orthoStartY = this.measureStart.y;
        } else if (this.ui.tool === 'dimension' && this.dimDrawP1 && !this.dimDrawP2) {
            // Ortho snap for dimension tool during phase 2 (setting endpoint)
            orthoStartX = this.dimDrawP1.x;
            orthoStartY = this.dimDrawP1.y;
        }

        const isDrawingOrtho = orthoStartX !== undefined && orthoStartY !== undefined;
        if (isDrawingOrtho) {
            const dx = raw.x - orthoStartX!;
            const dy = raw.y - orthoStartY!;
            const absDx = Math.abs(dx);
            const absDy = Math.abs(dy);
            const ORTHO_TOLERANCE = 15 / this.ui.zoom;

            // Effective Shift = real Shift held OR sticky ortho lock active.
            const orthoForce = !!e.shiftKey || this._orthoLocked;

            if (orthoForce) {
                if (absDx < absDy) {
                    raw.x = orthoStartX!;
                    orthoGuide = { type: 'extension-x', wallId: '', start: { x: orthoStartX!, y: orthoStartY! }, end: { x: orthoStartX!, y: raw.y }, point: { x: orthoStartX!, y: raw.y } } as any;
                } else {
                    raw.y = orthoStartY!;
                    orthoGuide = { type: 'extension-y', wallId: '', start: { x: orthoStartX!, y: orthoStartY! }, end: { x: raw.x, y: orthoStartY! }, point: { x: raw.x, y: orthoStartY! } } as any;
                }
            } else {
                if (absDx < ORTHO_TOLERANCE) {
                    raw.x = orthoStartX!;
                    orthoGuide = { type: 'extension-x', wallId: '', start: { x: orthoStartX!, y: orthoStartY! }, end: { x: orthoStartX!, y: raw.y }, point: { x: orthoStartX!, y: raw.y } } as any;
                } else if (absDy < ORTHO_TOLERANCE) {
                    raw.y = orthoStartY!;
                    orthoGuide = { type: 'extension-y', wallId: '', start: { x: orthoStartX!, y: orthoStartY! }, end: { x: raw.x, y: orthoStartY! }, point: { x: raw.x, y: orthoStartY! } } as any;
                }
            }
        }
        // -----------------------------

        // Pre-filter nearby lines (e.g. within 100 screen pixels ~ scaled by zoom)
        const snapRadius = 100 / this.ui.zoom;
        const nearWalls = this.spatialIdx.wallsInBox(
            raw.x - snapRadius, raw.y - snapRadius,
            raw.x + snapRadius, raw.y + snapRadius,
            this.activeLayer
        );

        // Pre-filter nearby vertices from spatial index — avoids O(N) vertex scan in snapPoint
        const nearVertIds = this.spatialIdx.vertsNear(raw.x, raw.y, snapRadius);
        const nearVerts = nearVertIds
            .map((vid: string) => this.activeLayer.vertices[vid])
            .filter(Boolean);

        // Include cross-floor vertices for snapping via R-tree (O(log N) query).
        // This allows new floors to snap to ground floor outlines, etc.
        if (this.crossFloorVertices.length > 0) {
            const cfVertIds = this.spatialIdx.crossFloorVertsNear(raw.x, raw.y, snapRadius);
            for (const vid of cfVertIds) {
                // Find the vertex object from the flat array by ID.
                // crossFloorVertices is only rebuilt on layer switch, so this map
                // lookup is bounded by the R-tree output size, not the total count.
                const v = this.crossFloorVerticesMap?.get(vid);
                if (v) nearVerts.push(v);
            }
        }

        // Always update snapped mouse before any handler runs
        const isDrawingExternalArea = this.ui.tool === 'external_area' && this.externalAreaPoints.length > 0;
        const isDrawingCustomStair = this.ui.tool === 'custom_stair' && this.customStairPoints.length > 0;
        const snapMagnetic = this.ui.tool === 'wall' || this.dragState?.type === 'vertex' || isDrawingExternalArea || isDrawingCustomStair;
        // Always pass pre-filtered vertices (including cross-floor) when available
        const snapped = snapPoint(raw, this.activeLayer, 100,
            this.ui.snapToGrid!, this.ui.snapToVertex!, this.ui.zoom, undefined, nearWalls, snapMagnetic, nearVerts.length > 0 ? nearVerts : undefined);

        // If we ortho-snapped, combine it with the returned guide to form an intersection if applicable
        if (orthoGuide) {
            // Re-apply ortho constraint on the snapped result: snapPoint may have
            // pulled the position to a nearby vertex that isn't exactly on the
            // ortho axis. We keep the snap along the allowed axis but lock the
            // constrained axis back to the ortho start.
            // Apply for both forced ortho (shift/lock) AND soft ortho (within tolerance).
            if (orthoStartX !== undefined && orthoStartY !== undefined) {
                if (orthoGuide.type === 'extension-x') {
                    // Vertical constraint: lock X to start, allow Y snap
                    snapped.x = orthoStartX;
                } else if (orthoGuide.type === 'extension-y') {
                    // Horizontal constraint: lock Y to start, allow X snap
                    snapped.y = orthoStartY;
                }
            }

            if (!snapped.guide && (!snapped.guides || snapped.guides.length === 0)) {
                snapped.guide = orthoGuide;
            } else if (snapped.guide && (!snapped.guides || snapped.guides.length === 0) && (
                (orthoGuide.type === 'extension-x' && snapped.guide.type === 'extension-y') ||
                (orthoGuide.type === 'extension-y' && snapped.guide.type === 'extension-x')
            )) {
                orthoGuide.end = { x: snapped.x, y: snapped.y };
                orthoGuide.point = { x: snapped.x, y: snapped.y };

                snapped.guides = [orthoGuide, snapped.guide];
                snapped.guide = {
                    type: 'intersection',
                    wallId: '',
                    start: { x: snapped.x, y: snapped.y },
                    end: { x: snapped.x, y: snapped.y },
                    point: { x: snapped.x, y: snapped.y }
                } as any;
            }
        }

        if (this.ui.tool === 'external_area') {
            const constrained = this.constrainPointToReferenceExternalAreas({ x: snapped.x, y: snapped.y });
            snapped.x = constrained.x;
            snapped.y = constrained.y;
        }

        this.mouse = { x: snapped.x, y: snapped.y, guide: snapped.guide, guides: snapped.guides, snappedVertexId: snapped.snappedVertexId };

        switch (e.type) {
            case 'pointermove': this.handlePointerMove(e, raw, unsnapped); break;
            case 'pointerdown': this.handlePointerDown(e, raw, unsnapped); break;
            case 'pointerup': this.handlePointerUp(e); break;
            case 'pointercancel': this.handlePointerUp(e); break;
            case 'wheel': this.handleWheel(e); break;
            case 'mouseleave':
                this.previewHole = null;
                this.previewItem = null;
                this.renderOverlay();
                break;
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Returns true when a draw or drag operation is active.
    // During these operations, existing canvas entities (walls, rooms,
    // items, holes, dimensions, grid lines) should NOT be selectable or
    // hoverable — only snapping / magnetic behaviour remains.
    // ─────────────────────────────────────────────────────────────────────
    private get isDrawingOrDragging(): boolean {
        // Any drag in progress (vertex, item, structure, wall/line, hole, external_area, rotate, resize…)
        if (this.dragState) return true;
        // Wall drawing chain active
        if (this.ui.tool === 'wall' && this.drawStartId !== undefined) return true;
        // External-area polygon drawing
        if (this.ui.tool === 'external_area' && this.externalAreaPoints.length > 0) return true;
        // Custom stair drawing
        if (this.ui.tool === 'custom_stair' && this.customStairPoints.length > 0) return true;
        // Door / window preview placement
        if ((this.ui.tool === 'door' || this.ui.tool === 'window') && this.previewHole?.valid) return true;
        // Item preview placement
        if (this.ui.tool === 'item' && this.previewItem) return true;
        // Structure preview placement
        if (this.ui.tool === 'structure' && this.previewStructure) return true;
        // Measure tool in progress
        if (this.ui.tool === 'measure' && (this as any).measureP1) return true;
        // Grid line drawing / offset duplication
        if (this.ui.tool === 'gridLine' && (this.gridLineDrawOrigin || this.gridLineOffsetState)) return true;
        // Dimension annotation drawing
        if (this.ui.tool === 'dimension' && this.dimDrawP1) return true;
        return false;
    }

    // ─────────────────────────────────────────────────────────────────────
    // Pointer move — 100% local, no postMessage
    // ─────────────────────────────────────────────────────────────────────
    private handlePointerMove(e: DomEventPayload, raw: { x: number; y: number }, unsnapped: { x: number; y: number }) {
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
            let pos = { x: this.dragState.origPos.x + dx, y: this.dragState.origPos.y + dy };

            // ── Snap-to-origin: if dragged back near original position, snap exactly ──
            const ORIGIN_SNAP = 15 / this.ui.zoom;
            const distToOrigin = Math.hypot(pos.x - this.dragState.origPos.x, pos.y - this.dragState.origPos.y);
            if (distToOrigin < ORIGIN_SNAP) {
                pos.x = this.dragState.origPos.x;
                pos.y = this.dragState.origPos.y;
            } else {
                // Only apply other snapping if not snapping to origin
                const snapRadius = 100 / this.ui.zoom;
                // Exclude walls connected to the dragged vertex — they move
                // with the drag so their edge/midpoint snaps fight the cursor.
                const dragId = this.dragState.id;
                const nearWalls = this.spatialIdx.wallsInBox(
                    pos.x - snapRadius, pos.y - snapRadius,
                    pos.x + snapRadius, pos.y + snapRadius,
                    this.activeLayer
                ).filter(w => w.vertices[0] !== dragId && w.vertices[1] !== dragId);
                const snapMagnetic = true;
                const rawPos = { x: pos.x, y: pos.y };
                const snp = snapPoint(pos, this.activeLayer, 100,
                    this.ui.snapToGrid!, this.ui.snapToVertex!, this.ui.zoom, [this.dragState.id], nearWalls, snapMagnetic);
                pos.x = snp.x;
                pos.y = snp.y;

                // Let visual-grid lines (500-unit spacing) compete with
                // feature snaps (edge / midpoint / magnetic) so the user can
                // place the vertex exactly on a visible grid line.
                if (this.ui.snapToGrid && !snp.snappedVertexId) {
                    const VISUAL_GRID = 500;
                    const threshold = Math.min(20 / this.ui.zoom, 60);
                    const gridX = Math.round(rawPos.x / VISUAL_GRID) * VISUAL_GRID;
                    const gridY = Math.round(rawPos.y / VISUAL_GRID) * VISUAL_GRID;
                    if (Math.abs(rawPos.x - gridX) < threshold) pos.x = gridX;
                    if (Math.abs(rawPos.y - gridY) < threshold) pos.y = gridY;
                }
            }

            const dragId = this.dragState.id;
            const isEAVertex = Object.values(this.activeLayer.externalAreas || {}).some(
                (ea: any) => ea.vertices && ea.vertices.includes(dragId)
            );
            if (isEAVertex) {
                pos = this.constrainPointToReferenceExternalAreas(pos);
            }

            // Optimistically update local vertex so preview redraws immediately
            this.activeLayer.vertices[this.dragState.id] = {
                ...this.activeLayer.vertices[this.dragState.id],
                x: pos.x, y: pos.y
            };
            // Recompute joins so wall corners/miters are correct during drag
            this.activeJoins = computeJoins(
                this.activeLayer.lines,
                this.activeLayer.vertices
            );
            this.recomputeComponentCenters();
            self.postMessage({
                type: 'COMMIT_VERTEX_MOVE',
                payload: { id: this.dragState.id, x: pos.x, y: pos.y, done: false }
            });
            this.redrawVertex(this.dragState.id);
            // Redraw adjacent lines (joins may shift visually during drag)
            this.redrawWallsForVertex(this.dragState.id);
            // Redraw areas that share this vertex so floor polygons track the move
            this.redrawAreasForVertices([this.dragState.id]);
            this.renderOverlay();
            this.app.render();
            return;
        }

        // Custom Stair Node drag
        if (this.dragState?.type === 'custom_stair_node') {
            const dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            const dy = (e.clientY - this.dragState.startY) / this.ui.zoom;
            
            const struct = this.activeLayer.structures[this.dragState.structureId];
            if (struct && struct.properties?.stair?.custom_stair) {
                const rot = struct.rotation || 0;
                let ldx = dx * Math.cos(-rot) - dy * Math.sin(-rot);
                let ldy = dx * Math.sin(-rot) + dy * Math.cos(-rot);
                if (struct.flipX) ldx = -ldx;
                if (struct.flipZ) ldy = -ldy;
                
                let newX = this.dragState.origPos.x + ldx;
                let newY = this.dragState.origPos.y + ldy;

                // Snap to 10mm grid for precision
                if (this.ui.snapToGrid) {
                    newX = Math.round(newX / 10) * 10;
                    newY = Math.round(newY / 10) * 10;
                }

                struct.properties.stair.custom_stair.nodes[this.dragState.nodeIndex].x = newX;
                struct.properties.stair.custom_stair.nodes[this.dragState.nodeIndex].y = newY;
                struct.properties.stair.custom_stair.version = (struct.properties.stair.custom_stair.version || 0) + 1;
                
                // Redraw structure locally
                this.redrawStructure(this.dragState.structureId);
                this.renderOverlay();
                this.app.render();
            }
            return;
        }

        // External area drag
        if (this.dragState?.type === 'external_area') {
            const dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            const dy = (e.clientY - this.dragState.startY) / this.ui.zoom;
            const ea = this.activeLayer.externalAreas[this.dragState.id];
            let allInside = true;
            if (ea) {
                if (this.referenceLayer?.externalAreas && Object.keys(this.referenceLayer.externalAreas).length > 0) {
                    for (const vid of ea.vertices as string[]) {
                        const orig = this.dragState.origPositions?.get(vid);
                        if (orig) {
                            const newPt = { x: orig.x + dx, y: orig.y + dy };
                            if (!this.isPointInsideReferenceExternalAreas(newPt)) {
                                allInside = false;
                                break;
                            }
                        }
                    }
                }
            }
            if (allInside) {
                if (ea) {
                    for (const vid of ea.vertices as string[]) {
                        const orig = this.dragState.origPositions?.get(vid);
                        const v = this.activeLayer.vertices[vid];
                        if (orig && v) {
                            this.activeLayer.vertices[vid] = { ...v, x: orig.x + dx, y: orig.y + dy };
                        }
                    }
                }
                this.dragState.lastDx = dx;
                this.dragState.lastDy = dy;
            }
            self.postMessage({
                type: 'COMMIT_EXTERNAL_AREA_MOVE',
                payload: { id: this.dragState.id, dx: this.dragState.lastDx || 0, dy: this.dragState.lastDy || 0, done: false }
            });
            this.redrawExternalArea(this.dragState.id);
            this.renderOverlay();
            this.app.render();
            return;
        }

        // ── Grid Line drag ────────────────────────────────────────────────
        if (this.gridLineDragId && this.gridLineDragStart && this.gridLineDragOrigOrigin) {
            const gl = this.gridLines.find(g => g.id === this.gridLineDragId);
            if (gl) {
                const dx = this.mouse.x - this.gridLineDragStart.x;
                const dy = this.mouse.y - this.gridLineDragStart.y;
                gl.origin = {
                    x: this.gridLineDragOrigOrigin.x + dx,
                    y: this.gridLineDragOrigOrigin.y + dy,
                };
            }
            this._glVersion++;
            this.renderOverlay();
            this.app.render();
            return;
        }

        // ── Dimension drag ────────────────────────────────────────────────
        if (this.dimDragId && this.dimDragStart && this.dimDragOrigP1 && this.dimDragOrigP2) {
            const dim = this.dimensions.find(d => d.id === this.dimDragId);
            if (dim) {
                const dx = this.mouse.x - this.dimDragStart.x;
                const dy = this.mouse.y - this.dimDragStart.y;
                dim.p1 = { x: this.dimDragOrigP1.x + dx, y: this.dimDragOrigP1.y + dy };
                dim.p2 = { x: this.dimDragOrigP2.x + dx, y: this.dimDragOrigP2.y + dy };
            }
            this.renderOverlay();
            this.app.render();
            return;
        }

        // ── Grid Line offset duplication — compute perpendicular distance ──
        if (this.gridLineOffsetState) {
            const src = this.gridLineOffsetState.sourceLine;
            const rad = src.angle * (Math.PI / 180);
            const perpX = -Math.sin(rad);
            const perpY = Math.cos(rad);
            const ex = this.mouse.x - src.origin.x;
            const ey = this.mouse.y - src.origin.y;
            this.gridLineOffsetState.currentOffset = ex * perpX + ey * perpY;
            this.renderOverlay();
            this.app.render();
            return;
        }

        // ── Group rotation handle drag ────────────────────────────────────
        if (this.dragState?.type === 'group_rotate') {
            const group = this.activeLayer.groups?.[this.dragState.id];
            if (group) {
                const currentAngle = Math.atan2(raw.y - this.dragState.cy, raw.x - this.dragState.cx);
                let deltaAngle = currentAngle - this.dragState.startAngle;
                
                if (e.shiftKey) {
                    const step = 15 * (Math.PI / 180);
                    deltaAngle = Math.round(deltaAngle / step) * step;
                }
                
                const newRotation = this.dragState.origRotation + deltaAngle;
                const cos = Math.cos(deltaAngle);
                const sin = Math.sin(deltaAngle);
                
                for (const child of group.children) {
                    const origPos = this.dragState.origChildrenPos.get(child.id);
                    const origRot = this.dragState.origChildrenRot.get(child.id);
                    if (origPos && origRot !== undefined) {
                        const dx = origPos.x - group.x;
                        const dy = origPos.y - group.y;
                        const rx = dx * cos - dy * sin;
                        const ry = dx * sin + dy * cos;
                        const newX = group.x + rx;
                        const newY = group.y + ry;
                        const newRot = origRot + deltaAngle;
                        
                        if (child.type === 'item') {
                            const item = this.activeLayer.items[child.id];
                            if (item) {
                                this.activeLayer.items[child.id] = { ...item, x: newX, y: newY, rotation: newRot };
                                this.redrawItem(child.id);
                            }
                        } else if (child.type === 'structure') {
                            const s = this.activeLayer.structures?.[child.id];
                            if (s) {
                                this.activeLayer.structures[child.id] = { ...s, x: newX, y: newY, rotation: newRot };
                                this.redrawStructure(child.id);
                            }
                        }
                        child.offsetX = rx;
                        child.offsetY = ry;
                    }
                }
                
                this.activeLayer.groups[this.dragState.id] = {
                    ...group, rotation: newRotation
                };
                
                self.postMessage({
                    type: 'COMMIT_GROUP_ROTATE',
                    payload: { id: this.dragState.id, rotation: newRotation, done: false }
                });
                
                this.renderOverlay();
                this.app.render();
            }
            return;
        }

        // ── Group scale handle drag ───────────────────────────────────────
        if (this.dragState?.type === 'group_scale') {
            const group = this.activeLayer.groups?.[this.dragState.id];
            if (group) {
                const rot = this.dragState.origRotation;
                const cos = Math.cos(-rot);
                const sin = Math.sin(-rot);

                const curVecWorldX = raw.x - this.dragState.fixedWorldX;
                const curVecWorldY = raw.y - this.dragState.fixedWorldY;

                const curVecLocalX = curVecWorldX * cos - curVecWorldY * sin;
                const curVecLocalY = curVecWorldX * sin + curVecWorldY * cos;

                const origLX = this.dragState.origVecLocalX;
                const origLY = this.dragState.origVecLocalY;
                const origLenSq = origLX * origLX + origLY * origLY;
                
                let scale = 1.0;
                if (origLenSq > 1) {
                    const dot = curVecLocalX * origLX + curVecLocalY * origLY;
                    scale = dot / origLenSq;
                }

                scale = Math.max(0.1, scale);

                const cosR = Math.cos(rot);
                const sinR = Math.sin(rot);
                const b = this.dragState.origBoundingBox;

                for (const child of group.children) {
                    const origPos = this.dragState.origChildrenPos.get(child.id);
                    const origSize = this.dragState.origChildrenSizes.get(child.id);
                    if (origPos && origSize) {
                        const relWorldX = origPos.x - this.dragState.fixedWorldX;
                        const relWorldY = origPos.y - this.dragState.fixedWorldY;
                        
                        const relLocalX = relWorldX * cos - relWorldY * sin;
                        const relLocalY = relWorldX * sin + relWorldY * cos;

                        const scaledLocalX = relLocalX * scale;
                        const scaledLocalY = relLocalY * scale;

                        const newX = this.dragState.fixedWorldX + scaledLocalX * cosR - scaledLocalY * sinR;
                        const newY = this.dragState.fixedWorldY + scaledLocalX * sinR + scaledLocalY * cosR;

                        const newWidth = origSize.width * scale;
                        const newDepth = origSize.depth * scale;

                        if (child.type === 'item') {
                            const item = this.activeLayer.items[child.id];
                            if (item) {
                                this.activeLayer.items[child.id] = {
                                    ...item,
                                    x: newX,
                                    y: newY,
                                    properties: {
                                        ...item.properties,
                                        width: { ...item.properties.width, length: newWidth },
                                        depth: { ...item.properties.depth, length: newDepth },
                                    }
                                };
                                this.redrawItem(child.id);
                            }
                        } else if (child.type === 'structure') {
                            const s = this.activeLayer.structures?.[child.id];
                            if (s) {
                                this.activeLayer.structures[child.id] = {
                                    ...s,
                                    x: newX,
                                    y: newY,
                                    properties: {
                                        ...s.properties,
                                        width: { ...s.properties.width, length: newWidth },
                                        depth: { ...s.properties.depth, length: newDepth },
                                    }
                                };
                                this.redrawStructure(child.id);
                            }
                        }
                    }
                }

                const relOriginWorldX = this.dragState.origPos.x - this.dragState.fixedWorldX;
                const relOriginWorldY = this.dragState.origPos.y - this.dragState.fixedWorldY;
                const relOriginLocalX = relOriginWorldX * cos - relOriginWorldY * sin;
                const relOriginLocalY = relOriginWorldX * sin + relOriginWorldY * cos;
                const scaledOriginLocalX = relOriginLocalX * scale;
                const scaledOriginLocalY = relOriginLocalY * scale;
                const newGx = this.dragState.fixedWorldX + scaledOriginLocalX * cosR - scaledOriginLocalY * sinR;
                const newGy = this.dragState.fixedWorldY + scaledOriginLocalX * sinR + scaledOriginLocalY * cosR;

                const newMinX = b.minX * scale;
                const newMinY = b.minY * scale;
                const newMaxX = b.maxX * scale;
                const newMaxY = b.maxY * scale;

                this.activeLayer.groups[this.dragState.id] = {
                    ...group,
                    x: newGx,
                    y: newGy,
                    boundingBox: { minX: newMinX, minY: newMinY, maxX: newMaxX, maxY: newMaxY }
                };

                self.postMessage({
                    type: 'COMMIT_GROUP_MOVE',
                    payload: {
                        id: this.dragState.id,
                        x: newGx,
                        y: newGy,
                        boundingBox: { minX: newMinX, minY: newMinY, maxX: newMaxX, maxY: newMaxY },
                        done: false
                    }
                });

                this.renderOverlay();
                this.app.render();
            }
            return;
        }

        // ── Item rotation handle drag ────────────────────────────────────
        if (this.dragState?.type === 'item_rotate') {
            const currentAngle = Math.atan2(raw.y - this.dragState.cy, raw.x - this.dragState.cx);
            const angleDelta = currentAngle - this.dragState.startAngle;
            let newRotation = this.dragState.origRotation + angleDelta;
            // Snap to cardinal angles (0, 90, 180, 270) within ~5° threshold
            const SNAP_THRESHOLD = 0.087; // ~5 degrees
            const snapAngles = [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2, 2 * Math.PI];
            for (const sa of snapAngles) {
                if (Math.abs(((newRotation % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - sa) < SNAP_THRESHOLD) {
                    newRotation = sa === 2 * Math.PI ? 0 : sa;
                    break;
                }
            }
            // Normalize to [0, 2π)
            newRotation = ((newRotation % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
            const item = this.activeLayer.items[this.dragState.id];
            if (item) {
                this.activeLayer.items[this.dragState.id] = { ...item, rotation: newRotation };
                self.postMessage({
                    type: 'COMMIT_ITEM_MOVE',
                    payload: { id: this.dragState.id, x: this.dragState.cx, y: this.dragState.cy, rotation: newRotation, done: false }
                });
                this.redrawItem(this.dragState.id);
                this.renderOverlay();
                this.app.render();
            }
            return;
        }

        // ── Structure rotation handle drag ───────────────────────────────
        if (this.dragState?.type === 'structure_rotate') {
            const currentAngle = Math.atan2(raw.y - this.dragState.cy, raw.x - this.dragState.cx);
            const angleDelta = currentAngle - this.dragState.startAngle;
            let newRotation = this.dragState.origRotation + angleDelta;
            const SNAP_THRESHOLD = 0.087;
            const snapAngles = [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2, 2 * Math.PI];
            for (const sa of snapAngles) {
                if (Math.abs(((newRotation % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - sa) < SNAP_THRESHOLD) {
                    newRotation = sa === 2 * Math.PI ? 0 : sa;
                    break;
                }
            }
            newRotation = ((newRotation % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
            const struct = this.activeLayer.structures?.[this.dragState.id];
            if (struct) {
                this.activeLayer.structures[this.dragState.id] = { ...struct, rotation: newRotation };
                self.postMessage({
                    type: 'COMMIT_STRUCTURE_MOVE',
                    payload: { id: this.dragState.id, x: struct.x, y: struct.y, rotation: newRotation, done: false }
                });
                this.redrawStructure(this.dragState.id);
                this.renderOverlay();
                this.app.render();
            }
            return;
        }

        // ── Structure resize handle drag ─────────────────────────────────
        if (this.dragState?.type === 'structure_resize') {
            const struct = this.activeLayer.structures?.[this.dragState.id];
            if (struct) {
                const rot = struct.rotation ?? 0;
                const cosR = Math.cos(-rot);
                const sinR = Math.sin(-rot);

                const origX = this.dragState.origX ?? struct.x;
                const origY = this.dragState.origY ?? struct.y;
                const origWidth = this.dragState.origWidth as number;
                const origDepth = this.dragState.origDepth as number;
                const handleLocalX = this.dragState.handleLocalX as number;
                const handleLocalY = this.dragState.handleLocalY as number;
                const minSize = 100;

                // Transform pointer to structure's local space (relative to original center)
                const localX = (raw.x - origX) * cosR - (raw.y - origY) * sinR;
                const localY = (raw.x - origX) * sinR + (raw.y - origY) * cosR;

                // Compute scale from how far cursor is relative to handle's start position.
                // Scale = cursor_distance_from_center / handle_distance_from_center per axis.
                // Use signed projection along handle direction for smooth monotonic behavior.
                const absHX = Math.abs(handleLocalX);
                const absHY = Math.abs(handleLocalY);
                const projX = absHX > 1 ? (localX * handleLocalX) / (absHX * absHX) : 1;
                const projY = absHY > 1 ? (localY * handleLocalY) / (absHY * absHY) : 1;
                // Clamp scale to prevent negative/zero size
                const scaleX = Math.max(minSize / origWidth, projX);
                const scaleY = Math.max(minSize / origDepth, projY);
                const newWidth = origWidth * scaleX;
                const newDepth = origDepth * scaleY;

                this.activeLayer.structures[this.dragState.id] = {
                    ...struct,
                    properties: { ...struct.properties, width: { length: newWidth }, depth: { length: newDepth } }
                };
                self.postMessage({
                    type: 'COMMIT_STRUCTURE_MOVE',
                    payload: { id: this.dragState.id, x: struct.x, y: struct.y, rotation: rot, width: newWidth, depth: newDepth, done: false }
                });
                this.redrawStructure(this.dragState.id);
                this.renderOverlay();
                this.app.render();
            }
            return;
        }

        // ── Hole resize handle drag ──────────────────────────────────────
        if (this.dragState?.type === 'hole_resize') {
            const hole = this.activeLayer.holes[this.dragState.id];
            const wall = hole ? this.activeLayer.lines[this.dragState.wallId] : null;
            if (hole && wall) {
                const v0 = this.activeLayer.vertices[wall.vertices[0]];
                const v1 = this.activeLayer.vertices[wall.vertices[1]];
                if (v0 && v1) {
                    const wallDx = v1.x - v0.x;
                    const wallDy = v1.y - v0.y;
                    const wallLen = Math.hypot(wallDx, wallDy);
                    if (wallLen > 1) {
                        const ux = wallDx / wallLen;
                        const uy = wallDy / wallLen;
                        // Project pointer onto wall
                        const pvx = raw.x - v0.x;
                        const pvy = raw.y - v0.y;
                        let projection = pvx * ux + pvy * uy;
                        projection = Math.max(0, Math.min(wallLen, projection));

                        const anchor = this.dragState.anchor;
                        const minWidth = 100; // minimum hole width

                        let newWidth: number;
                        let newOffset: number;
                        if (this.dragState.side === 'left') {
                            // Right edge is anchored, left edge moves
                            if (projection > anchor - minWidth) projection = anchor - minWidth;
                            newWidth = anchor - projection;
                            newOffset = (anchor + projection) / 2;
                        } else {
                            // Left edge is anchored, right edge moves
                            if (projection < anchor + minWidth) projection = anchor + minWidth;
                            newWidth = projection - anchor;
                            newOffset = (anchor + projection) / 2;
                        }
                        // Clamp offset within wall
                        newOffset = Math.max(newWidth / 2, Math.min(wallLen - newWidth / 2, newOffset));

                        this.activeLayer.holes[this.dragState.id] = {
                            ...hole,
                            offset: newOffset,
                            properties: { ...hole.properties, width: { ...hole.properties.width, length: newWidth } }
                        };
                        self.postMessage({
                            type: 'COMMIT_HOLE_MOVE',
                            payload: { id: this.dragState.id, offset: newOffset, width: newWidth, done: false }
                        });
                        this.redrawWall(this.dragState.wallId);
                        this.renderOverlay();
                        this.app.render();
                    }
                }
            }
            return;
        }

        // Group drag
        if (this.dragState?.type === 'group') {
            const dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            const dy = (e.clientY - this.dragState.startY) / this.ui.zoom;
            const group = this.activeLayer.groups?.[this.dragState.id];
            if (group) {
                const newGx = this.dragState.origPos.x + dx;
                const newGy = this.dragState.origPos.y + dy;
                
                for (const child of group.children) {
                    const origPos = this.dragState.origChildrenPos.get(child.id);
                    if (origPos) {
                        const newX = origPos.x + dx;
                        const newY = origPos.y + dy;
                        if (child.type === 'item') {
                            const item = this.activeLayer.items[child.id];
                            if (item) {
                                this.activeLayer.items[child.id] = { ...item, x: newX, y: newY };
                                this.redrawItem(child.id);
                            }
                        } else if (child.type === 'structure') {
                            const s = this.activeLayer.structures?.[child.id];
                            if (s) {
                                this.activeLayer.structures[child.id] = { ...s, x: newX, y: newY };
                                this.redrawStructure(child.id);
                            }
                        }
                    }
                }
                
                this.activeLayer.groups[this.dragState.id] = {
                    ...group, x: newGx, y: newGy
                };
                
                self.postMessage({
                    type: 'COMMIT_GROUP_MOVE',
                    payload: { id: this.dragState.id, x: newGx, y: newGy, done: false }
                });
                
                this.renderOverlay();
                this.app.render();
            }
            return;
        }

        // Item drag
        if (this.dragState?.type === 'item') {
            const dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            const dy = (e.clientY - this.dragState.startY) / this.ui.zoom;
            let pos = { x: this.dragState.origPos.x + dx, y: this.dragState.origPos.y + dy };

            const item = this.activeLayer.items[this.dragState.id];
            const w = item.properties?.width?.length ?? 1000;
            const d = item.properties?.depth?.length ?? 600;

            const snapRadius = Math.max(500, d + w);
            const nearWalls = this.spatialIdx.wallsInBox(
                pos.x - snapRadius, pos.y - snapRadius,
                pos.x + snapRadius, pos.y + snapRadius,
                this.activeLayer
            );

            // Re-use computeItemSnapping for magnetic position snapping to walls.
            // We intentionally KEEP the item's existing rotation: forcing a
            // wall-perpendicular angle on every drag would override the user's
            // explicit orientation (e.g. a curtain the user flipped horizontal
            // would jump back to vertical the moment it neared a wall).
            const isWallMounted = item.mounting_type === 'wall_mount' || item.mounting_type === 'wall_mounted';
            const snap = computeItemSnapping(
                pos.x, pos.y, item.rotation || 0, d, this.activeLayer as any, isWallMounted, nearWalls);

            const preservedRotation = item.rotation ?? 0;
            this.activeLayer.items[this.dragState.id] = {
                ...item, x: snap.x, y: snap.y, rotation: preservedRotation,
                parent_wall_id: snap.wallId ?? undefined,
                parent_wall_side: snap.side ?? undefined,
            } as any;
            self.postMessage({
                type: 'COMMIT_ITEM_MOVE',
                payload: {
                    id: this.dragState.id, x: snap.x, y: snap.y, rotation: preservedRotation, done: false,
                    parent_wall_id: snap.wallId ?? null,
                    parent_wall_side: snap.side ?? null,
                }
            });
            this.redrawItem(this.dragState.id);
            this.renderOverlay();
            this.app.render();
            return;
        }

        // Multi-selection drag
        if (this.dragState?.type === 'multi_selection') {
            const dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            const dy = (e.clientY - this.dragState.startY) / this.ui.zoom;

            if (this.ui.multiSelection) {
                for (const ent of this.ui.multiSelection) {
                    const orig = this.dragState.origPositions?.get(ent.id);
                    if (!orig) continue;

                    const newX = orig.x + dx;
                    const newY = orig.y + dy;

                    if (ent.type === 'item') {
                        const item = this.activeLayer.items[ent.id];
                        if (item) {
                            this.activeLayer.items[ent.id] = { ...item, x: newX, y: newY };
                            this.redrawItem(ent.id);
                        }
                    } else if (ent.type === 'structure') {
                        const struct = this.activeLayer.structures[ent.id];
                        if (struct) {
                            this.activeLayer.structures[ent.id] = { ...struct, x: newX, y: newY };
                            this.redrawStructure(ent.id);
                        }
                    }
                }
            }

            self.postMessage({
                type: 'COMMIT_MULTI_MOVE',
                payload: { dx, dy, done: false }
            });

            this.renderOverlay();
            this.app.render();
            return;
        }

        // Structure drag
        if (this.dragState?.type === 'structure') {
            const dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            const dy = (e.clientY - this.dragState.startY) / this.ui.zoom;
            const struct = this.activeLayer.structures[this.dragState.id];
            if (struct) {
                const rawX = this.dragState.origPos.x + dx;
                const rawY = this.dragState.origPos.y + dy;

                const transform = this.computeStructureSnap(rawX, rawY, struct);
                const newX = transform.x;
                const newY = transform.y;
                const newRotation = transform.rotation;
                const alt = transform.altitude;

                this.activeLayer.structures[this.dragState.id] = {
                    ...struct, x: newX, y: newY, rotation: newRotation
                };
                if (!this.activeLayer.structures[this.dragState.id].properties) this.activeLayer.structures[this.dragState.id].properties = {};
                this.activeLayer.structures[this.dragState.id].properties.altitude = { length: alt };

                self.postMessage({
                    type: 'COMMIT_STRUCTURE_MOVE',
                    payload: {
                        id: this.dragState.id,
                        x: newX, y: newY, rotation: newRotation,
                        altitude: alt,
                        properties: this.activeLayer.structures[this.dragState.id].properties,
                        done: false
                    }
                });
                this.redrawStructure(this.dragState.id);
                this.renderOverlay();
                this.app.render();
            }
            return;
        }

        // Hole drag — constrain to wall direction, avoid overlapping other holes
        if (this.dragState?.type === 'hole') {
            const hole = this.activeLayer.holes[this.dragState.id];
            if (!hole) { return; }

            // Convert pointer to scene coords
            const rawScene = {
                x: (e.clientX - this.ui.panX) / this.ui.zoom,
                y: (e.clientY - this.ui.panY) / this.ui.zoom,
            };

            // Find the closest wall to the pointer (enables cross-wall dragging)
            let bestWall: any = null;
            let bestDist = Infinity;
            let bestProjection = 0;
            let bestWallLen = 0;

            for (const [, w] of Object.entries<any>(this.activeLayer.lines)) {
                const wv0 = this.activeLayer.vertices[w.vertices[0]];
                const wv1 = this.activeLayer.vertices[w.vertices[1]];
                if (!wv0 || !wv1) continue;
                const wdx = wv1.x - wv0.x;
                const wdy = wv1.y - wv0.y;
                const wlen = Math.hypot(wdx, wdy);
                if (wlen < 1) continue;
                const wux = wdx / wlen;
                const wuy = wdy / wlen;

                // Project pointer onto this wall
                const px = rawScene.x - wv0.x;
                const py = rawScene.y - wv0.y;
                const proj = Math.max(0, Math.min(wlen, px * wux + py * wuy));
                const closestX = wv0.x + wux * proj;
                const closestY = wv0.y + wuy * proj;
                const dist = Math.hypot(rawScene.x - closestX, rawScene.y - closestY);

                if (dist < bestDist) {
                    bestDist = dist;
                    bestWall = w;
                    bestProjection = proj;
                    bestWallLen = wlen;
                }
            }

            if (!bestWall) { return; }

            const holeHW = (hole.properties.width?.length ?? 900) / 2;
            const targetWallId = bestWall.id;
            const currentWallId = hole.line;

            // Clamp hole center within wall boundaries
            let projection = Math.max(holeHW, Math.min(bestWallLen - holeHW, bestProjection));

            // Check if hole fits on the target wall (width must not exceed wall length)
            const holeFits = (holeHW * 2) <= bestWallLen;

            // Avoid overlapping other holes on the target wall
            const otherHoles = ((bestWall.holes || []) as string[])
                .map((hid: string) => this.activeLayer.holes[hid])
                .filter((h: any) => h && h.id !== hole.id);
            for (const other of otherHoles) {
                const otherHW = (other.properties.width?.length ?? 900) / 2;
                const otherCenter = other.offset;
                const minDist = holeHW + otherHW;
                const gap = projection - otherCenter;
                if (Math.abs(gap) < minDist) {
                    projection = gap >= 0
                        ? otherCenter + minDist
                        : otherCenter - minDist;
                }
            }
            // Re-clamp after collision avoidance
            projection = Math.max(holeHW, Math.min(bestWallLen - holeHW, projection));

            if (targetWallId !== currentWallId && holeFits) {
                // Cross-wall transfer: move hole from old wall to new wall
                const oldWall = this.activeLayer.lines[currentWallId];
                if (oldWall) {
                    this.activeLayer.lines[currentWallId] = {
                        ...oldWall,
                        holes: (oldWall.holes as string[]).filter((h: string) => h !== hole.id)
                    };
                }
                this.activeLayer.lines[targetWallId] = {
                    ...bestWall,
                    holes: [...(bestWall.holes || []), hole.id]
                };
                this.activeLayer.holes[this.dragState.id] = {
                    ...hole, line: targetWallId, offset: projection
                };
                this.dragState.wallId = targetWallId;

                self.postMessage({
                    type: 'COMMIT_HOLE_WALL_TRANSFER',
                    payload: { id: this.dragState.id, fromWallId: currentWallId, toWallId: targetWallId, offset: projection, done: false }
                });

                // Redraw both old and new walls
                this.redrawWall(currentWallId);
                this.redrawWall(targetWallId);
            } else {
                // Same wall — just update offset
                this.activeLayer.holes[this.dragState.id] = {
                    ...hole, offset: projection
                };
                self.postMessage({
                    type: 'COMMIT_HOLE_MOVE',
                    payload: { id: this.dragState.id, offset: projection, done: false }
                });
                this.redrawWall(currentWallId);
            }

            this.renderOverlay();
            this.app.render();
            return;
        }

        // Line (wall) drag — move both vertices together
        if (this.dragState?.type === 'line') {
            let dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            let dy = (e.clientY - this.dragState.startY) / this.ui.zoom;

            // ── Snap-to-origin: if total movement is tiny, snap back to start ──
            const ORIGIN_SNAP = 15 / this.ui.zoom;
            const moveDist = Math.hypot(dx, dy);
            if (moveDist < ORIGIN_SNAP) {
                dx = 0;
                dy = 0;
            } else {
                // ── Shift-key constraint: perpendicular to wall direction only ──
                if (e.shiftKey) {
                    const wall = this.activeLayer.lines[this.dragState.id];
                    if (wall) {
                        const v0 = this.dragState.origPositions.get(wall.vertices[0]);
                        const v1 = this.dragState.origPositions.get(wall.vertices[1]);
                        if (v0 && v1) {
                            const isHorizontal = Math.abs(v1.x - v0.x) > Math.abs(v1.y - v0.y);
                            if (isHorizontal) dx = 0; else dy = 0;
                        }
                    }
                } else {
                    // ── Alignment snapping to connected neighbors ──
                    const wall = this.activeLayer.lines[this.dragState.id];
                    let snappedDx: number | null = null;
                    let snappedDy: number | null = null;
                    const ALIGNMENT_THRESHOLD = 15;

                    if (wall) {
                        for (const vId of wall.vertices) {
                            const origV = this.dragState.origPositions.get(vId);
                            if (!origV) continue;
                            const targetX = origV.x + dx;
                            const targetY = origV.y + dy;

                            // Find connected walls' neighbor vertices
                            const r = 400;
                            const candidates = this.spatialIdx.wallsInBox(
                                origV.x - r, origV.y - r, origV.x + r, origV.y + r, this.activeLayer);
                            for (const cw of candidates) {
                                if ((cw as any).id === this.dragState.id) continue;
                                if (!(cw as any).vertices?.includes(vId)) continue;
                                const neighborId = (cw as any).vertices.find((id: string) => id !== vId);
                                const neighbor = this.activeLayer.vertices[neighborId];
                                if (neighbor) {
                                    if (Math.abs(neighbor.x - targetX) < ALIGNMENT_THRESHOLD) snappedDx = neighbor.x - origV.x;
                                    if (Math.abs(neighbor.y - targetY) < ALIGNMENT_THRESHOLD) snappedDy = neighbor.y - origV.y;
                                }
                            }
                        }
                    }

                    if (snappedDx !== null) dx = snappedDx;
                    if (snappedDy !== null) dy = snappedDy;

                    // ── Angle snapping when no alignment snap ──
                    if (snappedDx === null && snappedDy === null) {
                        const dist = Math.sqrt(dx * dx + dy * dy);
                        if (dist > 10) {
                            const angle = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
                            const SNAP_THRESHOLD = 20;
                            if (angle < SNAP_THRESHOLD) dy = 0;
                            else if (angle > 90 - SNAP_THRESHOLD) dx = 0;
                        }
                    }

                    // ── Grid snap: round to grid only on unconstrained axes ──
                    if (snappedDx === null && snappedDy === null && this.ui.snapToGrid) {
                        const refId = this.dragState.vertexIds[0];
                        const refOrig = this.dragState.origPositions.get(refId);
                        if (refOrig) {
                            const gridSize = 100;
                            if (dx !== 0) dx = Math.round((refOrig.x + dx) / gridSize) * gridSize - refOrig.x;
                            if (dy !== 0) dy = Math.round((refOrig.y + dy) / gridSize) * gridSize - refOrig.y;
                        }
                    }
                }
            }

            // Apply delta to both vertices optimistically
            const vertexMoves: Array<{ id: string; x: number; y: number }> = [];
            const movedVertIds: string[] = [];
            for (const vId of this.dragState.vertexIds) {
                const orig = this.dragState.origPositions.get(vId);
                if (!orig) continue;
                const nx = orig.x + dx;
                const ny = orig.y + dy;
                this.activeLayer.vertices[vId] = {
                    ...this.activeLayer.vertices[vId],
                    x: nx, y: ny
                };
                vertexMoves.push({ id: vId, x: nx, y: ny });
                movedVertIds.push(vId);
            }

            // Recompute joins so wall corners/miters are correct during drag
            this.activeJoins = computeJoins(
                this.activeLayer.lines,
                this.activeLayer.vertices
            );
            this.recomputeComponentCenters();

            // Notify main thread (silent move during drag)
            self.postMessage({
                type: 'COMMIT_LINE_MOVE',
                payload: { vertexMoves, done: false }
            });

            // Redraw the dragged wall, its vertices, adjacent walls, and affected areas
            this.redrawWall(this.dragState.id);
            for (const vid of movedVertIds) {
                this.redrawVertex(vid);
                this.redrawWallsForVertex(vid);
            }
            this.redrawAreasForVertices(movedVertIds);
            this.renderOverlay();
            this.app.render();
            return;
        }

        // Tool previews (all purely local)
        if (this.ui.tool === 'door' || this.ui.tool === 'window') {
            this.updateHolePreview(raw);
        } else if (this.ui.tool === 'item') {
            this.updateItemPreview(raw);
        } else if (this.ui.tool === 'structure') {
            this.updateStructurePreview(raw);
        }

        // When the wall tool is active, redraw nearby vertices so their hover highlight
        // (isHovered in drawVertex2D) refreshes every frame as the cursor moves.
        // This runs whether or not the user has already started drawing a line.
        if (this.ui.tool === 'wall') {
            const hoverRadius = 24 / this.ui.zoom;
            const newHovered = new Set<string>();
            for (const vid of this.spatialIdx.vertsNear(this.mouse.x, this.mouse.y, hoverRadius)) {
                newHovered.add(vid);
                this.redrawVertex(vid);
            }
            // Clear vertices that are no longer in hover range
            for (const vid of this.hoveredVertIds) {
                if (!newHovered.has(vid)) this.redrawVertex(vid);
            }
            this.hoveredVertIds = newHovered;
        } else if (this.hoveredVertIds.size > 0) {
            // Tool changed or drawing ended — clear all hovered vertices
            for (const vid of this.hoveredVertIds) this.redrawVertex(vid);
            this.hoveredVertIds.clear();
        }

        // ── External area hover detection — show vertex dots on hover ──
        // Skip hover detection while drawing/dragging to avoid accidental
        // highlights; only snapping / magnetic behaviour stays active.
        if (!this.isDrawingOrDragging) {
            let newHoveredEA: string | null = null;
            for (const [eaId, ea] of Object.entries<any>(this.activeLayer.externalAreas || {})) {
                const verts = (ea.vertices as string[])
                    .map((vid: string) => this.activeLayer.vertices[vid])
                    .filter(Boolean);
                if (verts.length < 3) continue;
                let inside = false;
                for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
                    const xi = verts[i].x, yi = verts[i].y;
                    const xj = verts[j].x, yj = verts[j].y;
                    if (((yi > this.mouse.y) !== (yj > this.mouse.y)) &&
                        (this.mouse.x < (xj - xi) * (this.mouse.y - yi) / (yj - yi) + xi)) {
                        inside = !inside;
                    }
                }
                if (inside) { newHoveredEA = eaId; break; }
            }
            if (newHoveredEA !== this.hoveredExternalAreaId) {
                const prev = this.hoveredExternalAreaId;
                this.hoveredExternalAreaId = newHoveredEA;
                if (prev) this.redrawExternalArea(prev);
                if (newHoveredEA) this.redrawExternalArea(newHoveredEA);
            }
        } else if (this.hoveredExternalAreaId) {
            // Clear any lingering hover when a draw/drag starts
            const prev = this.hoveredExternalAreaId;
            this.hoveredExternalAreaId = null;
            this.redrawExternalArea(prev);
        }

        // ── Drawing dimension update for floating input ──────────────────
        if (this.ui.tool === 'wall' && this.drawStartX !== undefined && this.drawStartY !== undefined) {
            const dx = this.mouse.x - this.drawStartX;
            const dy = this.mouse.y - this.drawStartY;
            const len = Math.hypot(dx, dy);
            if (len > 1) {
                const sceneMidX = (this.drawStartX + this.mouse.x) / 2;
                const sceneMidY = (this.drawStartY + this.mouse.y) / 2;
                const screenMidX = sceneMidX * this.ui.zoom + this.ui.panX;
                const screenMidY = sceneMidY * this.ui.zoom + this.ui.panY;
                const wallAngle = Math.atan2(dy, dx) * (180 / Math.PI);
                self.postMessage({
                    type: 'DRAWING_DIMENSION_UPDATE',
                    payload: {
                        lengthMm: len,
                        screenMidX, screenMidY, wallAngle,
                        drawStartX: this.drawStartX, drawStartY: this.drawStartY,
                        drawEndX: this.mouse.x, drawEndY: this.mouse.y,
                    }
                });
            }
        } else if ((this.ui.tool !== 'wall' || this.drawStartId === undefined)
            && !(this.ui.tool === 'external_area' && this.externalAreaPoints.length > 0)) {
            // Clear drawing dimension when not drawing
            self.postMessage({ type: 'DRAWING_DIMENSION_CLEAR' });
        }

        // ── Dimension tool: compute perpendicular offset during phase 3 ──
        if (this.ui.tool === 'dimension' && this.dimDrawP1 && this.dimDrawP2) {
            const dx = this.dimDrawP2.x - this.dimDrawP1.x;
            const dy = this.dimDrawP2.y - this.dimDrawP1.y;
            const angle = Math.atan2(dy, dx);
            const perpX = -Math.sin(angle);
            const perpY = Math.cos(angle);
            // Signed distance from the p1→p2 line to the cursor
            const ex = this.mouse.x - this.dimDrawP1.x;
            const ey = this.mouse.y - this.dimDrawP1.y;
            this.dimDrawOffset = ex * perpX + ey * perpY;
        }

        // ── Dimension tool: send live preview distance during phase 2 (drawing to endpoint) ──
        if (this.ui.tool === 'dimension' && this.dimDrawP1 && !this.dimDrawP2) {
            const dist = Math.hypot(this.mouse.x - this.dimDrawP1.x, this.mouse.y - this.dimDrawP1.y);
            const midSX = ((this.dimDrawP1.x + this.mouse.x) / 2) * this.ui.zoom + this.ui.panX;
            const midSY = ((this.dimDrawP1.y + this.mouse.y) / 2) * this.ui.zoom + this.ui.panY;
            const wallAngle = Math.atan2(this.mouse.y - this.dimDrawP1.y, this.mouse.x - this.dimDrawP1.x) * 180 / Math.PI;
            self.postMessage({
                type: 'DIMENSION_TOOL_INPUT_UPDATE',
                payload: { lengthMm: dist, screenMidX: midSX, screenMidY: midSY, wallAngle }
            });
        }

        // ── Grid line hover detection (skip when a non-gridLine draw tool is active) ──
        const isOtherDrawTool = this.ui.tool !== 'select' && this.ui.tool !== 'pan' && this.ui.tool !== 'gridLine';
        if (!isOtherDrawTool && !this.isDrawingOrDragging && this.gridLines.length > 0 && !(this.ui.tool === 'gridLine' && this.gridLineDrawOrigin)) {
            this.gridLineHoveredId = this.gridLineHitTest(unsnapped.x, unsnapped.y);
        } else if (this.gridLineHoveredId) {
            this.gridLineHoveredId = null;
        }

        // ── Dimension annotation hover detection (skip during drawing/dragging) ──
        const isOtherDrawToolDimHover = this.ui.tool !== 'select' && this.ui.tool !== 'pan' && this.ui.tool !== 'dimension';
        if (!isOtherDrawToolDimHover && !this.isDrawingOrDragging && this.dimensions.length > 0 && !(this.ui.tool === 'dimension' && this.dimDrawP1)) {
            const prevHovered = this.dimHoveredId;
            this.dimHoveredId = this.dimensionAnnotationHitTest(unsnapped.x, unsnapped.y);
            if (this.dimHoveredId !== prevHovered) {
                // Force re-render to update hover highlight
            }
        } else if (this.dimHoveredId) {
            this.dimHoveredId = null;
        }

        this.renderOverlay();
        // renderOverlay() now includes flushRenderQueue + app.render()
    }

    /** Synchronously process all pending render queue items. */
    private flushRenderQueue() {
        if (this.renderQueue.size === 0) return;
        if (this.renderRaf !== null) {
            cancelAnimationFrame(this.renderRaf);
            this.renderRaf = null;
        }
        for (const taskId of this.renderQueue) {
            this.renderQueue.delete(taskId);
            if (taskId.startsWith('wall:')) this.redrawWall(taskId.slice(5));
            else if (taskId.startsWith('area:')) this.redrawArea(taskId.slice(5));
        }
    }
    // Uses perpendicular distance from point to the infinite line.
    // Returns the id of the closest line within threshold, or null.
    // ─────────────────────────────────────────────────────────────────────
    private gridLineHitTest(px: number, py: number): string | null {
        const threshold = 3 / this.ui.zoom;
        let bestId: string | null = null;
        let bestDist = Infinity;
        for (const gl of this.gridLines) {
            if (!gl.visible) continue;
            const rad = gl.angle * (Math.PI / 180);
            const dx = Math.cos(rad);
            const dy = Math.sin(rad);
            // Perpendicular distance = |cross product of direction and point-origin vector|
            const ex = px - gl.origin.x;
            const ey = py - gl.origin.y;
            const dist = Math.abs(ex * dy - ey * dx);
            if (dist < threshold && dist < bestDist) {
                bestDist = dist;
                bestId = gl.id;
            }
        }
        return bestId;
    }

    // ─────────────────────────────────────────────────────────────────────
    // Dimension hit-test — checks if a click is near any placed dimension line
    // ─────────────────────────────────────────────────────────────────────
    private dimensionAnnotationHitTest(px: number, py: number): string | null {
        const threshold = 3 / this.ui.zoom;
        let bestId: string | null = null;
        let bestDist = Infinity;
        for (const dim of this.dimensions) {
            const dx = dim.p2.x - dim.p1.x;
            const dy = dim.p2.y - dim.p1.y;
            const dist0 = Math.hypot(dx, dy);
            if (dist0 < 1) continue;
            const angle = Math.atan2(dy, dx);
            const perpX = -Math.sin(angle);
            const perpY = Math.cos(angle);
            // Offset endpoints (dimension line)
            const dp1x = dim.p1.x + perpX * dim.offset;
            const dp1y = dim.p1.y + perpY * dim.offset;
            const dp2x = dim.p2.x + perpX * dim.offset;
            const dp2y = dim.p2.y + perpY * dim.offset;

            // Check distance to dimension line segment
            const segDx = dp2x - dp1x;
            const segDy = dp2y - dp1y;
            const segLen2 = segDx * segDx + segDy * segDy;
            if (segLen2 < 1) continue;
            let t = ((px - dp1x) * segDx + (py - dp1y) * segDy) / segLen2;
            t = Math.max(0, Math.min(1, t));
            const closestX = dp1x + t * segDx;
            const closestY = dp1y + t * segDy;
            let d = Math.hypot(px - closestX, py - closestY);

            // Also check distance to extension lines (from p1 to dp1, from p2 to dp2)
            if (Math.abs(dim.offset) > 1) {
                const checkExtLine = (ax: number, ay: number, bx: number, by: number) => {
                    const edx = bx - ax, edy = by - ay;
                    const eLen2 = edx * edx + edy * edy;
                    if (eLen2 < 1) return Infinity;
                    let et = ((px - ax) * edx + (py - ay) * edy) / eLen2;
                    et = Math.max(0, Math.min(1, et));
                    return Math.hypot(px - (ax + et * edx), py - (ay + et * edy));
                };
                d = Math.min(d, checkExtLine(dim.p1.x, dim.p1.y, dp1x, dp1y));
                d = Math.min(d, checkExtLine(dim.p2.x, dim.p2.y, dp2x, dp2y));
            }

            // Also check distance to label area (midpoint of dimension line ± label radius)
            const midX = (dp1x + dp2x) / 2;
            const midY = (dp1y + dp2y) / 2;
            const labelDist = Math.hypot(px - midX, py - midY);
            const labelRadius = 30 / this.ui.zoom;
            if (labelDist < labelRadius) d = Math.min(d, labelDist * 0.05); // favor label clicks and guarantee it passes the 3/zoom threshold

            if (d < threshold && d < bestDist) {
                bestDist = d;
                bestId = dim.id;
            }
        }
        return bestId;
    }

    // ─────────────────────────────────────────────────────────────────────
    // Dimension snap: restrict snap to wall inner/outer corners and vertex
    // positions (not arbitrary wall positions). Returns the snapped point
    // and snap type, or null if no snap found.
    // ─────────────────────────────────────────────────────────────────────
    private dimensionSnapToWallEndpoints(px: number, py: number): { x: number; y: number; type: 'endpoint' | 'midpoint' | 'vertex' } | null {
        const threshold = 25 / this.ui.zoom;
        let bestDist = Infinity;
        let bestPoint: { x: number; y: number; type: 'endpoint' | 'midpoint' | 'vertex' } | null = null;

        // Collect all wall endpoint snap points using mitered join data (actual rendered corners)
        const snapRadius = 150 / this.ui.zoom;
        const nearWalls = this.spatialIdx.wallsInBox(
            px - snapRadius, py - snapRadius,
            px + snapRadius, py + snapRadius,
            this.activeLayer
        );

        for (const wall of nearWalls) {
            if (!wall) continue;

            // Use mitered join data for actual wall polygon corners
            const joinData = this.activeJoins.get(wall.id);
            const candidates: Array<{ pt: { x: number; y: number }; type: 'endpoint' | 'midpoint' | 'vertex' }> = [];

            if (joinData) {
                // Mitered wall polygon corners (inner/outer at each end)
                candidates.push(
                    { pt: joinData.start.left, type: 'endpoint' },
                    { pt: joinData.start.right, type: 'endpoint' },
                    { pt: joinData.end.left, type: 'endpoint' },
                    { pt: joinData.end.right, type: 'endpoint' },
                );

                // Midpoints of all four wall polygon edges
                candidates.push(
                    { pt: { x: (joinData.start.left.x + joinData.end.left.x) / 2, y: (joinData.start.left.y + joinData.end.left.y) / 2 }, type: 'midpoint' },
                    { pt: { x: (joinData.start.right.x + joinData.end.right.x) / 2, y: (joinData.start.right.y + joinData.end.right.y) / 2 }, type: 'midpoint' },
                    { pt: { x: (joinData.start.left.x + joinData.start.right.x) / 2, y: (joinData.start.left.y + joinData.start.right.y) / 2 }, type: 'midpoint' },
                    { pt: { x: (joinData.end.left.x + joinData.end.right.x) / 2, y: (joinData.end.left.y + joinData.end.right.y) / 2 }, type: 'midpoint' },
                );

                // Also snap to points along inner/outer wall edges
                const checkEdge = (a: { x: number; y: number }, b: { x: number; y: number }) => {
                    const edx = b.x - a.x, edy = b.y - a.y;
                    const eLen2 = edx * edx + edy * edy;
                    if (eLen2 < 1) return;
                    let t = ((px - a.x) * edx + (py - a.y) * edy) / eLen2;
                    t = Math.max(0, Math.min(1, t));
                    const cx = a.x + t * edx, cy = a.y + t * edy;
                    const d = Math.hypot(px - cx, py - cy);
                    if (d < threshold && d < bestDist) {
                        let snapType: 'endpoint' | 'midpoint' | 'vertex' = 'endpoint';
                        if (Math.abs(t - 0.5) <= 0.05) snapType = 'midpoint';
                        else if (t <= 0.1 || t >= 0.9) snapType = 'endpoint';
                        bestDist = d;
                        bestPoint = { x: cx, y: cy, type: snapType };
                    }
                };
                // Inner wall edge (left side)
                checkEdge(joinData.start.left, joinData.end.left);
                // Outer wall edge (right side)
                checkEdge(joinData.start.right, joinData.end.right);
            } else {
                // Fallback to getFaceAnchors if no join data
                const anchors = getFaceAnchors(wall, this.activeLayer.vertices);
                if (!anchors) continue;
                candidates.push(
                    { pt: anchors.leftStart, type: 'endpoint' },
                    { pt: anchors.rightStart, type: 'endpoint' },
                    { pt: anchors.leftEnd, type: 'endpoint' },
                    { pt: anchors.rightEnd, type: 'endpoint' },
                );
            }

            // Vertex centers
            const va = this.activeLayer.vertices[wall.vertices[0]];
            const vb = this.activeLayer.vertices[wall.vertices[1]];
            if (va) candidates.push({ pt: { x: va.x, y: va.y }, type: 'vertex' });
            if (vb) candidates.push({ pt: { x: vb.x, y: vb.y }, type: 'vertex' });

            for (const c of candidates) {
                const d = Math.hypot(px - c.pt.x, py - c.pt.y);
                if (d < threshold && d < bestDist) {
                    bestDist = d;
                    bestPoint = { x: c.pt.x, y: c.pt.y, type: c.type };
                }
            }
        }

        return bestPoint;
    }

    // ─────────────────────────────────────────────────────────────────────
    // Dimension label hit-test — checks if click is near a wall dimension label
    // Labels are positioned with perpendicular offsets from the wall center
    // by drawDimensionLayer(), so we read the actual PixiJS label positions.
    // TWO-PASS GLOBAL SEARCH: scan ALL walls/labels first, then pick the
    // single closest match to avoid corner-proximity confusion.
    // ─────────────────────────────────────────────────────────────────────
    private dimensionLabelHitTest(x: number, y: number): boolean {
        // Candidate structure for global best-match
        interface LabelCandidate {
            wallId: string;
            dist: number;
            labelText: string;
            labelX: number;
            labelY: number;
        }

        let bestCandidate: LabelCandidate | null = null;

        for (const [wallId, entry] of this.wallPool) {
            if (!entry.label || !entry.label.visible) continue;
            const wall = this.activeLayer.lines[wallId];
            if (!wall) continue;
            const v0 = this.activeLayer.vertices[wall.vertices[0]];
            const v1 = this.activeLayer.vertices[wall.vertices[1]];
            if (!v0 || !v1) continue;

            const labelContainer = entry.label as any;
            const sets = [labelContainer.set1, labelContainer.set2];

            for (const s of sets) {
                if (!s?.label || !s.label.visible) continue;
                const labelX = s.label.position.x;
                const labelY = s.label.position.y;

                // Use the label's actual rendered dimensions as a hit box
                const hw = Math.max((s.label.width || 60 / this.ui.zoom) / 2, 20 / this.ui.zoom);
                const hh = Math.max((s.label.height || 20 / this.ui.zoom) / 2, 15 / this.ui.zoom);

                // Transform click point into label's rotated local space
                const rot = s.label.rotation || 0;
                const dx = x - labelX;
                const dy = y - labelY;
                const cos = Math.cos(-rot);
                const sin = Math.sin(-rot);
                const localX = dx * cos - dy * sin;
                const localY = dx * sin + dy * cos;

                if (Math.abs(localX) <= hw && Math.abs(localY) <= hh) {
                    const dist = Math.hypot(dx, dy);
                    if (!bestCandidate || dist < bestCandidate.dist) {
                        bestCandidate = {
                            wallId,
                            dist,
                            labelText: s.label.text as string,
                            labelX,
                            labelY,
                        };
                    }
                }
            }
        }

        // ── External Area Dimension Hit Check ──
        for (const [eaId, entry] of this.externalAreaPool) {
            if (!entry.label || !entry.label.visible) continue;
            const ea = this.activeLayer.externalAreas?.[eaId];
            if (!ea) continue;

            for (let i = 1; i < entry.label.children.length; i++) {
                const s = entry.label.children[i] as import('pixi.js').Text;
                if (!s || !s.visible) continue;

                const edgeIndex = i - 1; // 0-based

                const labelX = s.position.x;
                const labelY = s.position.y;
                const hw = Math.max((s.width || 60 / this.ui.zoom) / 2, 20 / this.ui.zoom);
                const hh = Math.max((s.height || 20 / this.ui.zoom) / 2, 15 / this.ui.zoom);

                const rot = s.rotation || 0;
                const dx = x - labelX;
                const dy = y - labelY;
                const cos = Math.cos(-rot);
                const sin = Math.sin(-rot);
                const localX = dx * cos - dy * sin;
                const localY = dx * sin + dy * cos;

                if (Math.abs(localX) <= hw && Math.abs(localY) <= hh) {
                    const dist = Math.hypot(dx, dy);
                    if (!bestCandidate || dist < bestCandidate.dist) {
                        bestCandidate = {
                            wallId: `ext_${eaId}_${edgeIndex}`,
                            dist,
                            labelText: s.text as string,
                            labelX,
                            labelY,
                        };
                    }
                }
            }
        }

        if (!bestCandidate) return false;

        // Resolve the winning candidate
        let isExt = bestCandidate.wallId.startsWith('ext_');
        let v0, v1;
        if (isExt) {
            const parts = bestCandidate.wallId.split('_');
            const ea = this.activeLayer.externalAreas?.[parts[1]];
            if (!ea) return false;
            const idx = parseInt(parts[2], 10);
            v0 = this.activeLayer.vertices[ea.vertices[idx]];
            v1 = this.activeLayer.vertices[ea.vertices[(idx + 1) % ea.vertices.length]];
        } else {
            const wall = this.activeLayer.lines[bestCandidate.wallId];
            if (!wall) return false;
            v0 = this.activeLayer.vertices[wall.vertices[0]];
            v1 = this.activeLayer.vertices[wall.vertices[1]];
        }

        if (!v0 || !v1) return false;

        const parsedValue = parseDimension(bestCandidate.labelText, this.ui.unit as any);
        const currentLengthMm = isNaN(parsedValue) || parsedValue <= 0
            ? Math.hypot(v1.x - v0.x, v1.y - v0.y)
            : parsedValue;

        const screenX = bestCandidate.labelX * this.ui.zoom + this.ui.panX;
        const screenY = bestCandidate.labelY * this.ui.zoom + this.ui.panY;
        const wallAngle = Math.atan2(v1.y - v0.y, v1.x - v0.x) * (180 / Math.PI);
        self.postMessage({
            type: 'DIMENSION_EDIT_REQUEST',
            payload: {
                wallId: bestCandidate.wallId,
                currentLengthMm,
                v0Id: isExt ? '' : (this.activeLayer.lines[bestCandidate.wallId]?.vertices[0] || ''),
                v1Id: isExt ? '' : (this.activeLayer.lines[bestCandidate.wallId]?.vertices[1] || ''),
                screenX, screenY, wallAngle
            }
        });
        return true;
    }

    // ─────────────────────────────────────────────────────────────────────
    // Confirm dimension edit — user typed a new face length.
    // ITERATIVE CORRECTION: because inner/outer displayed dimensions come
    // from mitered join corner points (not vertex-to-vertex distance),
    // a simple delta doesn't produce exact results — the join geometry
    // always shifts slightly after vertices move. This iterates:
    //   1. move vertices by estimated delta
    //   2. recompute joins → measure actual face distance
    //   3. if error > 0.5mm, apply correction and repeat
    // Converges in 2–3 iterations to sub-mm accuracy.
    // ─────────────────────────────────────────────────────────────────────
    public handleConfirmDimensionEdit(payload: { wallId: string; newLengthMm: number; displayedLengthMm: number; mode: 'start' | 'end' | 'both' }) {
        if (payload.wallId.startsWith('ext_')) {
            return this.handleConfirmExternalAreaDimensionEdit(payload);
        }

        const wall = this.activeLayer.lines[payload.wallId];
        if (!wall) return;
        const origV0 = this.activeLayer.vertices[wall.vertices[0]];
        const origV1 = this.activeLayer.vertices[wall.vertices[1]];
        if (!origV0 || !origV1) return;

        const wdx = origV1.x - origV0.x;
        const wdy = origV1.y - origV0.y;
        const origVertexLen = Math.hypot(wdx, wdy);
        if (origVertexLen < 0.01) return;

        const ux = wdx / origVertexLen;
        const uy = wdy / origVertexLen;

        // ── Helper: measure the face distance that matches the displayed value ──
        // The displayed label uses either leftLen or rightLen from the join data.
        // We identify which one by checking which is closer to the displayedLengthMm.
        const measureFaceDistance = (): number => {
            const jd = this.activeJoins.get(payload.wallId);
            if (!jd) {
                // No join data — fall back to vertex-to-vertex
                const cv0 = this.activeLayer.vertices[wall.vertices[0]];
                const cv1 = this.activeLayer.vertices[wall.vertices[1]];
                return Math.hypot(cv1.x - cv0.x, cv1.y - cv0.y);
            }
            const leftLen = Math.hypot(
                jd.end.left.x - jd.start.left.x,
                jd.end.left.y - jd.start.left.y
            );
            const rightLen = Math.hypot(
                jd.end.right.x - jd.start.right.x,
                jd.end.right.y - jd.start.right.y
            );
            const cv0 = this.activeLayer.vertices[wall.vertices[0]];
            const cv1 = this.activeLayer.vertices[wall.vertices[1]];
            const vtxLen = Math.hypot(cv1.x - cv0.x, cv1.y - cv0.y);

            // Pick whichever face distance is closest to the displayed value
            const diffs = [
                { dist: leftLen, err: Math.abs(leftLen - payload.displayedLengthMm) },
                { dist: rightLen, err: Math.abs(rightLen - payload.displayedLengthMm) },
                { dist: vtxLen, err: Math.abs(vtxLen - payload.displayedLengthMm) },
            ];
            diffs.sort((a, b) => a.err - b.err);
            return diffs[0].dist;
        };

        // ── Helper: apply a delta to vertex positions ──
        const applyDelta = (delta: number) => {
            const cv0 = this.activeLayer.vertices[wall.vertices[0]];
            const cv1 = this.activeLayer.vertices[wall.vertices[1]];
            if (payload.mode === 'start') {
                this.activeLayer.vertices[wall.vertices[0]] = {
                    ...cv0,
                    x: Math.round(cv0.x - ux * delta),
                    y: Math.round(cv0.y - uy * delta),
                };
            } else if (payload.mode === 'end') {
                this.activeLayer.vertices[wall.vertices[1]] = {
                    ...cv1,
                    x: Math.round(cv1.x + ux * delta),
                    y: Math.round(cv1.y + uy * delta),
                };
            } else {
                const half = delta / 2;
                this.activeLayer.vertices[wall.vertices[0]] = {
                    ...cv0,
                    x: Math.round(cv0.x - ux * half),
                    y: Math.round(cv0.y - uy * half),
                };
                this.activeLayer.vertices[wall.vertices[1]] = {
                    ...cv1,
                    x: Math.round(cv1.x + ux * half),
                    y: Math.round(cv1.y + uy * half),
                };
            }
            this.activeJoins = computeJoins(this.activeLayer.lines, this.activeLayer.vertices);
        };

        // ── Iterative correction loop ──
        // Initial estimate: delta = newLength - displayedLength
        let totalDelta = payload.newLengthMm - payload.displayedLengthMm;

        for (let iter = 0; iter < 4; iter++) {
            applyDelta(totalDelta);
            const actualFace = measureFaceDistance();
            const error = payload.newLengthMm - Math.round(actualFace);

            if (Math.abs(error) < 1) break; // sub-mm accuracy achieved

            // Reset vertices back to original for the next full pass
            this.activeLayer.vertices[wall.vertices[0]] = { ...origV0 };
            this.activeLayer.vertices[wall.vertices[1]] = { ...origV1 };
            totalDelta += error; // correct the total delta
        }

        // Final positions are already set by the last applyDelta call above
        // (if error was < 1 we broke out without resetting)
        const finalV0 = this.activeLayer.vertices[wall.vertices[0]];
        const finalV1 = this.activeLayer.vertices[wall.vertices[1]];

        this.recomputeComponentCenters();

        // Signal main thread
        self.postMessage({
            type: 'COMMIT_LINE_MOVE',
            payload: {
                vertexMoves: [
                    { id: wall.vertices[0], x: finalV0.x, y: finalV0.y },
                    { id: wall.vertices[1], x: finalV1.x, y: finalV1.y },
                ],
                done: true,
            }
        });

        // ── Targeted redraw ──
        const movedVerts = new Set([wall.vertices[0], wall.vertices[1]]);

        for (const [wid, w] of Object.entries<any>(this.activeLayer.lines)) {
            if (w.vertices?.some((vid: string) => movedVerts.has(vid))) {
                this.queueRedrawWall(wid);
            }
        }
        for (const [areaId, area] of Object.entries<any>(this.activeLayer.areas)) {
            if (area.vertices?.some((vid: string) => movedVerts.has(vid))) {
                this.queueRedrawArea(areaId);
            }
        }

        movedVerts.forEach(vid => this.redrawVertex(vid));

        this.renderOverlay();
        this.scheduleProcessQueue();
    }

    private handleConfirmExternalAreaDimensionEdit(payload: { wallId: string; newLengthMm: number; displayedLengthMm: number; mode: 'start' | 'end' | 'both' }) {
        const parts = payload.wallId.split('_'); // 'ext', eaId, edgeIndex
        if (parts.length < 3) return;
        const eaId = parts[1];
        const edgeIndex = parseInt(parts[2], 10);

        const ea = this.activeLayer.externalAreas?.[eaId];
        if (!ea) return;
        const verts = ea.vertices as string[];
        const v0Id = verts[edgeIndex];
        const v1Id = verts[(edgeIndex + 1) % verts.length];

        const origV0 = this.activeLayer.vertices[v0Id];
        const origV1 = this.activeLayer.vertices[v1Id];
        if (!origV0 || !origV1) return;

        const dx = origV1.x - origV0.x;
        const dy = origV1.y - origV0.y;
        const currentLen = Math.hypot(dx, dy);
        if (currentLen < 0.01) return;

        const diffLocal = payload.newLengthMm - currentLen;
        const ux = dx / currentLen;
        const uy = dy / currentLen;

        const moves: { id: string; x: number; y: number }[] = [];

        if (payload.mode === 'end') {
            moves.push({ id: v1Id, x: origV1.x + ux * diffLocal, y: origV1.y + uy * diffLocal });
        } else if (payload.mode === 'start') {
            moves.push({ id: v0Id, x: origV0.x - ux * diffLocal, y: origV0.y - uy * diffLocal });
        } else {
            const half = diffLocal / 2;
            moves.push({ id: v0Id, x: origV0.x - ux * half, y: origV0.y - uy * half });
            moves.push({ id: v1Id, x: origV1.x + ux * half, y: origV1.y + uy * half });
        }

        self.postMessage({
            type: 'COMMIT_LINE_MOVE',
            payload: { vertexMoves: moves, done: true }
        });
    }

    // ─────────────────────────────────────────────────────────────────────
    // Confirm drawing length — place endpoint at exact distance
    // ─────────────────────────────────────────────────────────────────────
    public handleConfirmDrawingLength(lengthMm: number) {
        // ── Dimension tool: lock P2 along current direction at typed distance ──
        // Phase 2 of the dimension tool: P1 is set, user is dragging out P2.
        // When they confirm a typed length, we pin P2 at exactly that distance
        // along the current cursor direction and advance to phase 3 (offset).
        if (this.ui.tool === 'dimension' && this.dimDrawP1 && !this.dimDrawP2) {
            const dx = this.mouse.x - this.dimDrawP1.x;
            const dy = this.mouse.y - this.dimDrawP1.y;
            const currentLen = Math.hypot(dx, dy);
            if (currentLen < 0.01) return;

            const ux = dx / currentLen;
            const uy = dy / currentLen;
            const endX = this.dimDrawP1.x + ux * lengthMm;
            const endY = this.dimDrawP1.y + uy * lengthMm;

            this.dimDrawP2 = { x: endX, y: endY };
            this.dimDrawOffset = 0;
            // Clear the live input so the user can place the offset with mouse.
            self.postMessage({ type: 'DIMENSION_TOOL_INPUT_CLEAR' });
            this.renderOverlay();
            return;
        }

        // ── External area tool: add a point at the exact typed distance ──
        if (this.ui.tool === 'external_area' && this.externalAreaPoints.length > 0) {
            const lastPt = this.externalAreaPoints[this.externalAreaPoints.length - 1];
            let dx = this.mouse.x - lastPt.x;
            let dy = this.mouse.y - lastPt.y;

            // Apply ortho constraint: if ortho is active OR the direction is
            // nearly axis-aligned, force the direction to be purely horizontal
            // or vertical so the typed distance produces a perfectly straight line.
            const absDx = Math.abs(dx);
            const absDy = Math.abs(dy);
            const ORTHO_ANGLE_TOLERANCE = 0.15; // ~8.5 degrees
            if (this._orthoLocked) {
                if (absDx < absDy) {
                    dx = 0; // vertical
                } else {
                    dy = 0; // horizontal
                }
            } else {
                // Soft ortho: if nearly horizontal or vertical, snap to axis
                const ratio = Math.min(absDx, absDy) / Math.max(absDx, absDy);
                if (ratio < ORTHO_ANGLE_TOLERANCE) {
                    if (absDx < absDy) {
                        dx = 0; // nearly vertical → snap vertical
                    } else {
                        dy = 0; // nearly horizontal → snap horizontal
                    }
                }
            }

            const currentLen = Math.hypot(dx, dy);
            if (currentLen < 0.01) return;

            const ux = dx / currentLen;
            const uy = dy / currentLen;
            const endX = lastPt.x + ux * lengthMm;
            const endY = lastPt.y + uy * lengthMm;

            // Update mouse position to exact endpoint
            this.mouse.x = endX;
            this.mouse.y = endY;

            this.externalAreaPoints.push({ x: endX, y: endY });

            // Auto-close: if we have at least 3 points (now 4+ with the new one)
            // and the new endpoint is very close to the first point, close the polygon.
            const CLOSE_THRESHOLD = 20 / this.ui.zoom;
            if (this.externalAreaPoints.length >= 4) {
                const first = this.externalAreaPoints[0];
                const distToFirst = Math.hypot(endX - first.x, endY - first.y);
                if (distToFirst < CLOSE_THRESHOLD) {
                    // Snap last point exactly to first point for a perfect close
                    this.externalAreaPoints[this.externalAreaPoints.length - 1] = { x: first.x, y: first.y };
                    self.postMessage({
                        type: 'COMMIT_EXTERNAL_AREA',
                        payload: { points: this.externalAreaPoints }
                    });
                    this.externalAreaPoints = [];
                    self.postMessage({ type: 'DRAWING_DIMENSION_CLEAR' });
                    this.renderOverlay();
                    this.app.render();
                    return;
                }
            }

            // Clear drawing dimension since the segment is committed
            self.postMessage({ type: 'DRAWING_DIMENSION_CLEAR' });
            this.renderOverlay();
            this.app.render();
            return;
        }

        // ── Wall tool: place endpoint at exact distance ──
        if (this.drawStartX === undefined || this.drawStartY === undefined) return;

        let dx = this.mouse.x - this.drawStartX;
        let dy = this.mouse.y - this.drawStartY;

        // Apply ortho constraint: if ortho is active OR nearly axis-aligned,
        // force direction to be purely horizontal or vertical for a perfectly straight line.
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);
        const ORTHO_ANGLE_TOLERANCE = 0.15; // ~8.5 degrees
        if (this._orthoLocked) {
            if (absDx < absDy) {
                dx = 0; // vertical
            } else {
                dy = 0; // horizontal
            }
        } else {
            // Soft ortho: if nearly horizontal or vertical, snap to axis
            const ratio = Math.min(absDx, absDy) / Math.max(absDx, absDy);
            if (ratio < ORTHO_ANGLE_TOLERANCE) {
                if (absDx < absDy) {
                    dx = 0; // nearly vertical → snap vertical
                } else {
                    dy = 0; // nearly horizontal → snap horizontal
                }
            }
        }

        const currentLen = Math.hypot(dx, dy);
        if (currentLen < 0.01) return;

        const ux = dx / currentLen;
        const uy = dy / currentLen;
        const endX = this.drawStartX + ux * lengthMm;
        const endY = this.drawStartY + uy * lengthMm;

        // Save current on-screen mouse so we can restore after committing
        // the off-screen endpoint (avoids stale off-screen mouse causing
        // a blank preview frame before the next pointermove).
        const savedMouseX = this.mouse.x;
        const savedMouseY = this.mouse.y;

        // Update mouse position to exact endpoint
        this.mouse.x = endX;
        this.mouse.y = endY;

        // Check for nearby vertex at end position
        const snapR = 15 / this.ui.zoom;
        let nearbyVertId: string | undefined;
        for (const vid of this.spatialIdx.vertsNear(endX, endY, snapR)) {
            const v = this.activeLayer.vertices[vid];
            if (v && Math.hypot(v.x - endX, v.y - endY) < snapR) {
                nearbyVertId = vid; break;
            }
        }

        // Determine whether the typed endpoint lands off-screen. For
        // small/medium values it stays on-screen, so we keep the chain
        // going as before. For very large values it falls outside the
        // viewport — continuing the chain from there would leave a stale
        // off-screen drawStart and blank the canvas on the next move,
        // so we end the chain instead.
        const rw = this.app.renderer.width || 1920;
        const rh = this.app.renderer.height || 1080;
        const screenEndX = endX * this.ui.zoom + this.ui.panX;
        const screenEndY = endY * this.ui.zoom + this.ui.panY;
        const endpointOffScreen = screenEndX < 0 || screenEndX > rw
            || screenEndY < 0 || screenEndY > rh;

        // Commit the wall with exact endpoint. Pass endChain=true only
        // when the endpoint is off-screen so the main thread doesn't echo
        // DRAW_START back and resume the chain from an invisible anchor.
        self.postMessage({
            type: 'COMMIT_WALL',
            payload: {
                startId: this.drawStartId,
                x: endX, y: endY,
                existingVertId: nearbyVertId,
                endChain: endpointOffScreen,
            }
        });

        // End the draw chain here — do NOT continue drawing from the typed
        // endpoint. For large typed lengths the endpoint can land off-screen,
        // and continuing the chain from an off-screen drawStart causes the
        // canvas to render incorrectly (blank) on the next mouse move. Per
        // product requirement: "no need to take the pointer end point" — the
        // user explicitly clicks again where they want the next segment.
        if (endpointOffScreen) {
            this.drawStartId = undefined;
            this.drawStartX = undefined;
            this.drawStartY = undefined;
            this.justCancelledChain = true;
            // Restore mouse to its previous on-screen position so any render
            // that happens before the next pointermove uses a sane value.
            this.mouse.x = savedMouseX;
            this.mouse.y = savedMouseY;
            self.postMessage({ type: 'END_CHAIN' });
        } else {
            // On-screen endpoint: keep the chain alive — main thread will
            // echo DRAW_START to update drawStartId via COMMIT_WALL handler.
            this.drawStartX = endX;
            this.drawStartY = endY;
        }

        // Clear drawing dimension since the segment is committed
        self.postMessage({ type: 'DRAWING_DIMENSION_CLEAR' });

        this.renderOverlay();
        this.app.render();
    }

    public handleEscape() {
        if (this.ui.groupEditMode?.active) {
            self.postMessage({ type: 'EXIT_GROUP_EDIT' });
            return;
        }

        // Always clear the sticky ortho lock on Escape — regardless of which
        // tool/branch handles the rest of the cancel logic below.
        this._orthoLocked = false;

        // ── Measure tool: clear measurement on Escape ──
        if (this.ui.tool === 'measure' && (this.measureStart || this.measureFinalized)) {
            this.measureStart = null;
            this.measureEnd = null;
            this.measureFinalized = false;
            this.renderOverlay();
            self.postMessage({ type: 'CANCEL_DRAW' });
            return;
        }

        // ── Custom Stair: cancel drawing ──
        if (this.ui.tool === 'custom_stair' && this.customStairPoints.length > 0) {
            this.customStairPoints = [];
            this.renderOverlay();
            self.postMessage({ type: 'CANCEL_DRAW' });
            return;
        }

        // ── Grid Line tool: cancel drawing or deselect ──
        if (this.ui.tool === 'gridLine') {
            if (this.gridLineOffsetState) {
                // Cancel offset duplication
                this.gridLineOffsetState = null;
                this.gridLineSelectedId = null;
                this.renderOverlay();
                return;
            }
            if (this.gridLineDrawOrigin) {
                // Cancel in-progress drawing
                this.gridLineDrawOrigin = null;
                this.renderOverlay();
                return;
            }
            if (this.gridLineSelectedId) {
                // Deselect
                this.gridLineSelectedId = null;
                this.renderOverlay();
                return;
            }
        }

        // ── Dimension tool: cancel current drawing phase ──
        if (this.ui.tool === 'dimension') {
            if (this.dimDrawP2) {
                // Phase 3 → go back to phase 2
                this.dimDrawP2 = null;
                this.dimDrawOffset = 0;
                self.postMessage({ type: 'DIMENSION_TOOL_INPUT_CLEAR' });
                this.renderOverlay();
                return;
            }
            if (this.dimDrawP1) {
                // Phase 2 → go back to idle
                this.dimDrawP1 = null;
                this.dimDrawP2 = null;
                this.dimDrawOffset = 0;
                self.postMessage({ type: 'DIMENSION_TOOL_INPUT_CLEAR' });
                this.renderOverlay();
                return;
            }
            if (this.dimSelectedId) {
                this.dimSelectedId = null;
                this.renderOverlay();
                return;
            }
        }

        if (this.ui.tool === 'wall' && this.drawStartId !== undefined) {
            // First press while actively drawing: cancel the current chain but stay in wall mode.
            // The user can start a new chain from a different point.
            this.drawStartId = undefined;
            this.drawStartX = undefined;
            this.drawStartY = undefined;
            this.justCancelledChain = true;  // arm: next Esc/right-click exits draw mode
            // Clear stale snap-target highlight
            if (this.mouse.snappedVertexId) {
                const prevSnapped = this.mouse.snappedVertexId;
                this.mouse = { ...this.mouse, snappedVertexId: undefined };
                this.redrawVertex(prevSnapped);
            }
            this.renderOverlay();
            self.postMessage({ type: 'END_CHAIN' });
        } else if (this.ui.tool === 'wall' && this.justCancelledChain) {
            // Second press (no active chain, but we just cancelled one): exit draw mode.
            this.justCancelledChain = false;
            this.previewHole = null;
            this.previewItem = null;
            this.renderOverlay();
            self.postMessage({ type: 'CANCEL_DRAW' });
        } else if (this.ui.tool === 'external_area' && this.externalAreaPoints.length > 0) {
            // Cancel in-progress external area drawing
            this.externalAreaPoints = [];
            self.postMessage({ type: 'DRAWING_DIMENSION_CLEAR' });
            this.renderOverlay();
            self.postMessage({ type: 'CANCEL_DRAW' });
        } else {
            // No active chain and no recent cancel: exit immediately (Scenario 1).
            this.justCancelledChain = false;
            this.drawStartId = undefined;
            this.drawStartX = undefined;
            this.drawStartY = undefined;
            this.previewHole = null;
            this.previewItem = null;
            this.previewStructure = null;
            // Clear stale snap-target highlight
            if (this.mouse.snappedVertexId) {
                const prevSnapped = this.mouse.snappedVertexId;
                this.mouse = { ...this.mouse, snappedVertexId: undefined };
                this.redrawVertex(prevSnapped);
            }
            self.postMessage({ type: 'DRAWING_DIMENSION_CLEAR' });
            this.renderOverlay();
            self.postMessage({ type: 'CANCEL_DRAW' });
        }
    }

    public handleDelete() {
        // ── Custom Stair: delete last point ──
        if (this.ui.tool === 'custom_stair' && this.customStairPoints.length > 0) {
            this.customStairPoints.pop();
            this.renderOverlay();
            return;
        }
        
        // ── Grid Line: delete selected line ──
        if (this.gridLineSelectedId) {
            this.pushOverlayUndo();
            this.gridLines = this.gridLines.filter(g => g.id !== this.gridLineSelectedId);
            this._glVersion++;
            this.gridLineSelectedId = null;
            this.renderOverlay();
            return;
        }
        // ── Dimension: delete selected annotation (works for ANY tool) ──
        if (this.dimSelectedId) {
            this.pushOverlayUndo();
            this.dimensions = this.dimensions.filter(d => d.id !== this.dimSelectedId);
            this.dimSelectedId = null;
            this.renderOverlay();
            return;
        }
    }

    public handleDeleteGridLineById(lineId: string) {
        this.pushOverlayUndo();
        this.gridLines = this.gridLines.filter(g => g.id !== lineId);
        this._glVersion++;
        if (this.gridLineSelectedId === lineId) this.gridLineSelectedId = null;
        if (this.gridLineOffsetState?.sourceLine.id === lineId) this.gridLineOffsetState = null;
        this.syncOverlayData();
        this.renderOverlay();
    }

    public handleDeleteDimensionById(dimId: string) {
        this.pushOverlayUndo();
        this.dimensions = this.dimensions.filter(d => d.id !== dimId);
        if (this.dimSelectedId === dimId) this.dimSelectedId = null;
        this.syncOverlayData();
        this.renderOverlay();
    }

    public handleConfirmDimensionAnnotationEdit(payload: { dimId: string; newLengthMm: number }) {
        const dim = this.dimensions.find(d => d.id === payload.dimId);
        if (!dim) return;
        this.pushOverlayUndo();
        const dx = dim.p2.x - dim.p1.x;
        const dy = dim.p2.y - dim.p1.y;
        const currentLen = Math.hypot(dx, dy);
        if (currentLen < 0.1) return;
        // Scale the endpoint to match the new length
        const scale = payload.newLengthMm / currentLen;
        dim.p2 = {
            x: dim.p1.x + dx * scale,
            y: dim.p1.y + dy * scale,
        };
        this.syncOverlayData();
        this.renderOverlay();
    }

    private handlePointerDown(e: DomEventPayload, raw: { x: number; y: number }, unsnapped: { x: number; y: number }) {
        if (e.button === 2) {
            this.handleEscape();
            return;
        }

        // In 3D minimap mode, default to panning for all pointer interactions. 
        // We do not want users drawing walls or selecting 2D elements via the minimap.
        // Interactive overlays (like CameraOverlay2D) stop propagation before it reaches here.
        if (this.ui.viewMode === '3d' || this.ui.tool === 'pan') {
            this.isPanning = true;
            this.dragState = {
                startX: e.clientX, startY: e.clientY,
                origPanX: this.ui.panX, origPanY: this.ui.panY
            };
            return;
        }

        // ── Grid line click (skip when a non-gridLine draw tool is active) ────────────────
        // If user clicks on a placed grid line, select it and start drag for moving.
        // Offset duplication only activates in gridLine mode.
        const isOtherDrawToolClick = this.ui.tool !== 'select' && this.ui.tool !== 'pan' && this.ui.tool !== 'gridLine';
        if (!isOtherDrawToolClick && !this.isDrawingOrDragging && this.gridLines.length > 0 && e.button === 0) {
            const isGridDrawing = this.ui.tool === 'gridLine' && (this.gridLineDrawOrigin || this.gridLineOffsetState);
            if (!isGridDrawing) {
                const hitId = this.gridLineHitTest(unsnapped.x, unsnapped.y);
                if (hitId) {
                    this.gridLineSelectedId = hitId;
                    const screenX = unsnapped.x * this.ui.zoom + this.ui.panX;
                    const screenY = unsnapped.y * this.ui.zoom + this.ui.panY;
                    self.postMessage({
                        type: 'GRID_LINE_CONTEXT_MENU',
                        payload: { lineId: hitId, screenX, screenY }
                    });
                    // Only start offset duplication if in gridLine tool mode
                    if (this.ui.tool === 'gridLine') {
                        const gl = this.gridLines.find(g => g.id === hitId);
                        if (gl) {
                            this.gridLineOffsetState = {
                                sourceLine: { id: gl.id, origin: { ...gl.origin }, angle: gl.angle },
                                currentOffset: 0,
                                inputValue: '',
                            };
                            this.gridLineDrawOrigin = null;
                        }
                    } else {
                        // Start drag for moving the grid line
                        const gl = this.gridLines.find(g => g.id === hitId);
                        if (gl && !gl.locked) {
                            this.pushOverlayUndo();
                            this.gridLineDragId = hitId;
                            this.gridLineDragStart = { x: unsnapped.x, y: unsnapped.y };
                            this.gridLineDragOrigOrigin = { ...gl.origin };
                        }
                    }
                    this.renderOverlay();
                    return;
                }
                // Clicked empty space — deselect if something was selected
                if (this.gridLineSelectedId) {
                    this.gridLineSelectedId = null;
                    this.renderOverlay();
                }
            }
        }

        // ── Universal dimension annotation click (skip during drawing/dragging) ────────
        // If user clicks on a placed dimension annotation, select it, show
        // context menu + edit input, and start drag for moving.
        const isOtherDrawToolDimClick = this.ui.tool !== 'select' && this.ui.tool !== 'pan' && this.ui.tool !== 'dimension';
        if (!isOtherDrawToolDimClick && !this.isDrawingOrDragging && this.dimensions.length > 0 && e.button === 0) {
            // Skip if dimension tool is actively drawing (handled separately below)
            const isDimDrawing = this.ui.tool === 'dimension' && this.dimDrawP1;
            if (!isDimDrawing) {
                const hitId = this.dimensionAnnotationHitTest(unsnapped.x, unsnapped.y);
                if (hitId) {
                    this.dimSelectedId = hitId;
                    const dim = this.dimensions.find(d => d.id === hitId)!;
                    const angle = Math.atan2(dim.p2.y - dim.p1.y, dim.p2.x - dim.p1.x);
                    const perpX = -Math.sin(angle);
                    const perpY = Math.cos(angle);
                    const dp1x = dim.p1.x + perpX * dim.offset;
                    const dp1y = dim.p1.y + perpY * dim.offset;
                    const dp2x = dim.p2.x + perpX * dim.offset;
                    const dp2y = dim.p2.y + perpY * dim.offset;
                    const midX = (dp1x + dp2x) / 2;
                    const midY = (dp1y + dp2y) / 2;
                    const screenX = midX * this.ui.zoom + this.ui.panX;
                    const screenY = midY * this.ui.zoom + this.ui.panY;
                    self.postMessage({
                        type: 'DIMENSION_CONTEXT_MENU',
                        payload: { dimId: hitId, screenX, screenY }
                    });
                    const dist = Math.hypot(dim.p2.x - dim.p1.x, dim.p2.y - dim.p1.y);
                    self.postMessage({
                        type: 'DIMENSION_ANNOTATION_EDIT_REQUEST',
                        payload: {
                            dimId: hitId,
                            lengthMm: dist,
                            screenMidX: screenX,
                            screenMidY: screenY,
                            wallAngle: angle * 180 / Math.PI,
                        }
                    });
                    // Start drag for moving the dimension
                    this.pushOverlayUndo();
                    this.dimDragId = hitId;
                    this.dimDragStart = { x: unsnapped.x, y: unsnapped.y };
                    this.dimDragOrigP1 = { ...dim.p1 };
                    this.dimDragOrigP2 = { ...dim.p2 };
                    this.renderOverlay();
                    return;
                }
                // Clicked empty space — deselect if something was selected
                if (this.dimSelectedId) {
                    this.dimSelectedId = null;
                    this.renderOverlay();
                }
            }
        }

        if (this.ui.tool === 'wall') {
            // Prefer snappedVertexId already set by handlePointerMove (covers any zoom level).
            // Fall back to a 15/zoom radius lookup if snapping didn't lock onto a vertex.
            // IMPORTANT: Only use active-layer vertex IDs for connection — cross-floor
            // vertex IDs are only for position snapping, not topology connections.
            let nearbyVertId: string | undefined = this.mouse.snappedVertexId;
            // If the snapped vertex is a cross-floor vertex (not in active layer), clear it
            // so we create a new vertex at the snapped position instead of connecting to a
            // vertex that doesn't exist in the current layer.
            if (nearbyVertId && !this.activeLayer.vertices[nearbyVertId]) {
                nearbyVertId = undefined;
            }
            if (!nearbyVertId) {
                const snapR = 15 / this.ui.zoom;
                for (const vid of this.spatialIdx.vertsNear(this.mouse.x, this.mouse.y, snapR)) {
                    const v = this.activeLayer.vertices[vid];
                    if (v && Math.hypot(v.x - this.mouse.x, v.y - this.mouse.y) < snapR) {
                        nearbyVertId = vid; break;
                    }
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

        if ((this.ui.tool === 'door' || this.ui.tool === 'window') && this.previewHole?.valid && this.previewHole?.wallId) {
            self.postMessage({ type: 'COMMIT_HOLE', payload: this.previewHole });
            return;
        }

        if (this.ui.tool === 'item' && this.previewItem?.valid) {
            self.postMessage({ type: 'COMMIT_ITEM', payload: this.previewItem });
            return;
        }

        if (this.ui.tool === 'structure' && this.previewStructure?.valid) {
            if (this.previewStructure.structure_type === 'sunshade') {
                const hole = this.findHoleAt(this.previewStructure.x, this.previewStructure.y);
                console.log(`[SunShade] Final Placement: target=${hole ? hole.type : 'Wall/Empty'}, altitude=${this.previewStructure.altitude}mm`);
            }
            self.postMessage({ type: 'COMMIT_STRUCTURE', payload: this.previewStructure });
            return;
        }

        if (this.ui.tool === 'external_area') {
            const CLOSE_RADIUS = 15 / this.ui.zoom; // generous click target for closing polygon
            const mx = this.mouse.x;
            const my = this.mouse.y;

            if (this.externalAreaPoints.length >= 3) {
                const first = this.externalAreaPoints[0];
                const distToFirst = Math.hypot(mx - first.x, my - first.y);
                if (distToFirst < CLOSE_RADIUS) {
                    // Close the polygon
                    self.postMessage({
                        type: 'COMMIT_EXTERNAL_AREA',
                        payload: { points: this.externalAreaPoints }
                    });
                    this.externalAreaPoints = [];
                    self.postMessage({ type: 'DRAWING_DIMENSION_CLEAR' });
                    this.renderOverlay();
                    return;
                }
            }

            // Add point
            this.externalAreaPoints.push({ x: mx, y: my });
            this.renderOverlay();
            return;
        }

        // ── Custom Stair tool ────────────────────────────
        if (this.ui.tool === 'custom_stair') {
            const mx = this.mouse.x;
            const my = this.mouse.y;
            this.customStairPoints.push({ x: mx, y: my });
            this.renderOverlay();
            return;
        }

        // ── Measure tool: two-click measurement ────────────────────────────
        if (this.ui.tool === 'measure') {
            const rawX = unsnapped ? unsnapped.x : raw.x;
            const rawY = unsnapped ? unsnapped.y : raw.y;

            // Snap to wall endpoints/corners/vertices (same as dimension tool)
            const snap = this.dimensionSnapToWallEndpoints(rawX, rawY);

            if (!this.measureStart || this.measureFinalized) {
                // First click: set start point (or restart after finalized)
                if (snap) {
                    this.measureStart = { x: snap.x, y: snap.y };
                } else {
                    // Allow free placement if no wall snap found
                    this.measureStart = { x: this.mouse.x, y: this.mouse.y };
                }
                this.measureEnd = null;
                this.measureFinalized = false;
            } else {
                // Second click: finalize measurement
                if (snap) {
                    this.measureEnd = { x: snap.x, y: snap.y };
                } else {
                    this.measureEnd = { x: this.mouse.x, y: this.mouse.y };
                }
                this.measureFinalized = true;
            }
            this.renderOverlay();
            return;
        }

        // ── Grid Line tool: two-click to place infinite guide line ──────────
        if (this.ui.tool === 'gridLine') {
            const mx = this.mouse.x;
            const my = this.mouse.y;

            // If in offset mode, clicking confirms the offset and places a parallel line
            if (this.gridLineOffsetState) {
                const src = this.gridLineOffsetState.sourceLine;
                const offset = this.gridLineOffsetState.currentOffset;
                if (Math.abs(offset) > 1) {
                    this.pushOverlayUndo();
                    const rad = src.angle * (Math.PI / 180);
                    const perpX = -Math.sin(rad);
                    const perpY = Math.cos(rad);
                    const id = `gl_${this.gridLineNextId++}`;
                    this.gridLines.push({
                        id,
                        origin: { x: src.origin.x + perpX * offset, y: src.origin.y + perpY * offset },
                        angle: src.angle, locked: false, visible: true,
                    });
                }
                this.gridLineOffsetState = null;
                this.gridLineSelectedId = null;
                this._glVersion++;
                this.syncOverlayData();
                this.renderOverlay();
                return;
            }

            // Check if clicking on an existing grid line — handled by universal handler above
            // (only reach here if no grid line was hit)
            if (!this.gridLineDrawOrigin) {
                // Deselect if clicking empty space (unless starting a new line)
                if (this.gridLineSelectedId) {
                    this.gridLineSelectedId = null;
                }
            }

            if (!this.gridLineDrawOrigin) {
                // First click: set origin
                this.gridLineDrawOrigin = { x: mx, y: my };
            } else {
                // Second click: compute angle, place line
                const dx = mx - this.gridLineDrawOrigin.x;
                const dy = my - this.gridLineDrawOrigin.y;
                let angle = Math.atan2(dy, dx) * (180 / Math.PI);
                // Snap to 45-degree increments when Shift is held
                if (e.shiftKey) {
                    angle = Math.round(angle / 45) * 45;
                }
                // Auto-snap to orthogonal if very close
                const rem = ((angle % 90) + 90) % 90;
                if (rem < 5 || rem > 85) angle = Math.round(angle / 90) * 90;

                const id = `gl_${this.gridLineNextId++}`;
                this.pushOverlayUndo();
                this.gridLines.push({
                    id, origin: { ...this.gridLineDrawOrigin },
                    angle, locked: false, visible: true,
                });
                this.gridLineDrawOrigin = null;
            }
            this._glVersion++;
            this.syncOverlayData();
            this.renderOverlay();
            return;
        }

        // ── Dimension tool: 3-click (start → end → offset) ────────────────
        if (this.ui.tool === 'dimension') {
            const mx = this.mouse.x;
            const my = this.mouse.y;

            // Selection is handled by the universal handler above.
            // Here we only handle drawing phases.

            if (!this.dimDrawP1) {
                // Phase 1: click to set start point — MUST snap to wall endpoint/vertex/midpoint
                const snap = this.dimensionSnapToWallEndpoints(mx, my);
                if (!snap) {
                    // Not near a valid snap point — ignore click, show feedback
                    this.renderOverlay();
                    return;
                }
                this.dimDrawP1 = { x: snap.x, y: snap.y };
                this.dimDrawP2 = null;
                this.dimDrawOffset = 0;
            } else if (!this.dimDrawP2) {
                // Phase 2: click to set end point — also snap to wall endpoints
                const snap = this.dimensionSnapToWallEndpoints(mx, my);
                const p2 = snap ? { x: snap.x, y: snap.y } : { x: mx, y: my };
                this.dimDrawP2 = p2;
                this.dimDrawOffset = 0;
                // Send live preview dimension label to main thread
                const dist = Math.hypot(this.dimDrawP2.x - this.dimDrawP1.x, this.dimDrawP2.y - this.dimDrawP1.y);
                const midSX = ((this.dimDrawP1.x + this.dimDrawP2.x) / 2) * this.ui.zoom + this.ui.panX;
                const midSY = ((this.dimDrawP1.y + this.dimDrawP2.y) / 2) * this.ui.zoom + this.ui.panY;
                const wallAngle = Math.atan2(this.dimDrawP2.y - this.dimDrawP1.y, this.dimDrawP2.x - this.dimDrawP1.x) * 180 / Math.PI;
                self.postMessage({
                    type: 'DIMENSION_TOOL_INPUT_UPDATE',
                    payload: { lengthMm: dist, screenMidX: midSX, screenMidY: midSY, wallAngle }
                });
            } else {
                // Phase 3: click to confirm offset and place dimension
                const id = `dim_${this.dimensionNextId++}`;
                this.pushOverlayUndo();
                this.dimensions.push({
                    id,
                    p1: { ...this.dimDrawP1 },
                    p2: { ...this.dimDrawP2 },
                    offset: this.dimDrawOffset,
                    dimensionType: 'aligned',
                });
                self.postMessage({ type: 'DIMENSION_TOOL_INPUT_CLEAR' });
                this.dimDrawP1 = null;
                this.dimDrawP2 = null;
                this.dimDrawOffset = 0;
                this.syncOverlayData();
            }
            this.renderOverlay();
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

            // If a drag is already in progress, skip all selection / hit-test logic.
            // Only snapping and magnetic behaviour remain active during drags.
            if (this.dragState) return;

            // ── Dimension label click detection ──────────────────────────────
            // Pre-compute hit test once: if the click is on a hole body,
            // skip all dimension label checks so the hole drag takes priority.
            const earlyHit = (e.button === 0) ? this.hitTest(raw.x, raw.y, e.shiftKey) : null;
            const clickIsOnHoleBody = earlyHit?.type === 'hole';

            // Check hole dimension labels (if a hole is selected)
            if (e.button === 0 && !clickIsOnHoleBody && this.ui.selectedType === 'hole' && this.holeDimLabels.length > 0) {
                for (const hl of this.holeDimLabels) {
                    const dx = raw.x - hl.x;
                    const dy = raw.y - hl.y;
                    if (Math.abs(dx) <= hl.hw + 5 / this.ui.zoom && Math.abs(dy) <= hl.hh + 5 / this.ui.zoom) {
                        const hole = this.activeLayer.holes[hl.holeId];
                        const wall = hole ? this.activeLayer.lines[hole.line] : null;
                        if (wall) {
                            const v0 = this.activeLayer.vertices[wall.vertices[0]];
                            const v1 = this.activeLayer.vertices[wall.vertices[1]];
                            const wallAngle = (v0 && v1) ? Math.atan2(v1.y - v0.y, v1.x - v0.x) * (180 / Math.PI) : 0;
                            self.postMessage({
                                type: 'HOLE_DIMENSION_EDIT_REQUEST',
                                payload: {
                                    holeId: hl.holeId,
                                    segmentType: hl.segType,
                                    currentLengthMm: hl.value,
                                    wallId: hl.wallId,
                                    wallAngle,
                                    screenX: hl.x * this.ui.zoom + this.ui.panX,
                                    screenY: hl.y * this.ui.zoom + this.ui.panY,
                                }
                            });
                            return;
                        }
                    }
                }
            }
            if (e.button === 0 && !clickIsOnHoleBody && this.ui.showDimensions) {
                const dimHit = this.dimensionLabelHitTest(raw.x, raw.y);
                if (dimHit) return; // already posted DIMENSION_EDIT_REQUEST
            }

            // ── Handle hit check — rotation/resize handles take priority ──────
            if (e.button === 0) {
                const handleHit = this.handleHitTest(raw.x, raw.y);
                if (handleHit) {
                    if (handleHit.type === 'item_rotate') {
                        const item = this.activeLayer.items[handleHit.id];
                        if (item) {
                            this.dragState = {
                                type: 'item_rotate', id: handleHit.id,
                                cx: item.x ?? 0, cy: item.y ?? 0,
                                startAngle: Math.atan2(raw.y - (item.y ?? 0), raw.x - (item.x ?? 0)),
                                origRotation: item.rotation ?? 0,
                            };
                        }
                    } else if (handleHit.type === 'group_rotate') {
                        const group = this.activeLayer.groups?.[handleHit.id];
                        if (group && !group.isLock) {
                            const origChildrenPos = new Map<string, { x: number; y: number }>();
                            const origChildrenRot = new Map<string, number>();
                            for (const child of group.children) {
                                if (child.type === 'item') {
                                    const item = this.activeLayer.items[child.id];
                                    if (item) {
                                        origChildrenPos.set(child.id, { x: item.x, y: item.y });
                                        origChildrenRot.set(child.id, item.rotation || 0);
                                    }
                                } else if (child.type === 'structure') {
                                    const s = this.activeLayer.structures?.[child.id];
                                    if (s) {
                                        origChildrenPos.set(child.id, { x: s.x, y: s.y });
                                        origChildrenRot.set(child.id, s.rotation || 0);
                                    }
                                }
                            }
                            this.dragState = {
                                type: 'group_rotate', id: handleHit.id,
                                cx: group.x, cy: group.y,
                                startAngle: Math.atan2(raw.y - group.y, raw.x - group.x),
                                origRotation: group.rotation || 0,
                                origChildrenPos,
                                origChildrenRot,
                            };
                        }
                    } else if (handleHit.type === 'structure_rotate') {
                        const struct = this.activeLayer.structures?.[handleHit.id];
                        if (struct) {
                            this.dragState = {
                                type: 'structure_rotate', id: handleHit.id,
                                cx: struct.x ?? 0, cy: struct.y ?? 0,
                                startAngle: Math.atan2(raw.y - (struct.y ?? 0), raw.x - (struct.x ?? 0)),
                                origRotation: struct.rotation ?? 0,
                            };
                        }
                    } else if (handleHit.type === 'structure_resize') {
                        const struct = this.activeLayer.structures?.[handleHit.id];
                        if (struct) {
                            const bounds = this.getStructureLocalBounds(struct);
                            const fx = struct.flipX ? -1 : 1;
                            const fz = struct.flipZ ? -1 : 1;
                            const side = handleHit.handleSide as string;
                            // Determine the handle's local position (same as in hit test)
                            const hLocalX = (side.includes('right') ? bounds.maxX : bounds.minX) * fx;
                            const hLocalY = (side.includes('bottom') ? bounds.maxY : bounds.minY) * fz;
                            this.dragState = {
                                type: 'structure_resize', id: handleHit.id,
                                handleSide: side,
                                origWidth: struct.properties?.width?.length ?? 500,
                                origDepth: struct.properties?.depth?.length ?? 500,
                                origX: struct.x ?? 0,
                                origY: struct.y ?? 0,
                                handleLocalX: hLocalX,
                                handleLocalY: hLocalY,
                            };
                        }
                    } else if (handleHit.type === 'hole_resize') {
                        const hole = this.activeLayer.holes[handleHit.id];
                        if (hole && !hole.isLock) {
                            const wall = this.activeLayer.lines[hole.line];
                            if (wall) {
                                const v0 = this.activeLayer.vertices[wall.vertices[0]];
                                const v1 = this.activeLayer.vertices[wall.vertices[1]];
                                if (v0 && v1) {
                                    const wallLen = Math.hypot(v1.x - v0.x, v1.y - v0.y);
                                    const holeWidth = hole.properties?.width?.length ?? 900;
                                    const holeOffset = hole.offset;
                                    // Anchor is the opposite edge (fixed point)
                                    let anchor: number;
                                    if (handleHit.handleSide === 'left') {
                                        anchor = holeOffset + holeWidth / 2; // right edge is fixed
                                    } else {
                                        anchor = holeOffset - holeWidth / 2; // left edge is fixed
                                    }
                                    this.dragState = {
                                        type: 'hole_resize', id: handleHit.id,
                                        side: handleHit.handleSide,
                                        wallId: hole.line,
                                        anchor,
                                        origWidth: holeWidth,
                                        origOffset: holeOffset,
                                        wallLen,
                                    };
                                }
                            }
                        }
                    }
                    return;
                }
            }

            const hit = earlyHit || this.hitTest(raw.x, raw.y, e.shiftKey);
            if (hit) {
                // Ignore right click for selection
                if (e.button === 2) return;

                if (e.shiftKey) {
                    if (hit.type === 'item' || hit.type === 'structure' || hit.type === 'group') {
                        self.postMessage({
                            type: 'MULTI_SELECT_ENTITY',
                            payload: {
                                type: hit.type,
                                id: hit.id,
                                screenX: e.clientX,
                                screenY: e.clientY,
                            }
                        });
                    }
                    return;
                }

                if (hit.type === 'multi_selection') {
                    const origPositions = new Map<string, { x: number; y: number }>();
                    if (this.ui.multiSelection) {
                        for (const ent of this.ui.multiSelection) {
                            if (ent.type === 'item') {
                                const item = this.activeLayer.items[ent.id];
                                if (item && !item.isLock) {
                                    origPositions.set(ent.id, { x: item.x, y: item.y });
                                }
                            } else if (ent.type === 'structure') {
                                const struct = this.activeLayer.structures?.[ent.id];
                                if (struct && !struct.isLock) {
                                    origPositions.set(ent.id, { x: struct.x, y: struct.y });
                                }
                            }
                        }
                    }
                    this.dragState = {
                        type: 'multi_selection',
                        id: 'multi',
                        startX: e.clientX,
                        startY: e.clientY,
                        origPositions
                    };
                    self.postMessage({
                        type: 'SHOW_FLOATING_TOOLBAR',
                        payload: {
                            entityType: 'multi_selection',
                            entityId: null,
                            screenX: e.clientX,
                            screenY: e.clientY,
                        }
                    });
                    return;
                }

                self.postMessage({ type: 'SELECT_ENTITY', payload: { type: hit.type, id: hit.id } });

                // Trigger floating toolbar with cursor position
                if (hit.type !== 'vertex') {
                    self.postMessage({
                        type: 'SHOW_FLOATING_TOOLBAR',
                        payload: {
                            entityType: hit.type,
                            entityId: hit.id,
                            screenX: e.clientX,
                            screenY: e.clientY,
                        }
                    });
                }

                // ── Optimistic local highlight — no round-trip needed ──────────────────
                const toRedrawVerts = new Set<string>();
                const toRedrawWalls = new Set<string>();

                // Unhighlight previous selection
                if (this.ui.selectedId) {
                    if (this.ui.selectedType === 'wall') {
                        toRedrawWalls.add(this.ui.selectedId);
                        const prev = this.activeLayer.lines[this.ui.selectedId];
                        prev?.vertices?.forEach((vid: string) => toRedrawVerts.add(vid));
                    } else if (this.ui.selectedType === 'vertex') {
                        toRedrawVerts.add(this.ui.selectedId);
                    } else if (this.ui.selectedType === 'item') {
                        // Optimistically re-render item without highlight
                        const prevItem = this.ui.selectedId;
                        this.ui.selectedId = null;
                        this.redrawItem(prevItem);
                        this.ui.selectedId = hit.id; // restore
                    } else if (this.ui.selectedType === 'structure') {
                        const prevStruct = this.ui.selectedId;
                        this.ui.selectedId = null;
                        this.redrawStructure(prevStruct);
                        this.ui.selectedId = hit.id; // restore
                    } else if (this.ui.selectedType === 'group') {
                        this.ui.selectedId = null;
                        this.ui.selectedType = null;
                        this.renderOverlay();
                        this.ui.selectedId = hit.id; // restore
                    } else if (this.ui.selectedType === 'area') {
                        const prevArea = this.activeLayer.areas[this.ui.selectedId];
                        if (prevArea) {
                            const prevAreaVertSet = new Set(prevArea.vertices);
                            for (const [wid, w] of Object.entries<any>(this.activeLayer.lines)) {
                                if (w.vertices?.every((v: string) => prevAreaVertSet.has(v))) {
                                    toRedrawWalls.add(wid);
                                }
                            }
                        }
                    }
                }

                // Update local state immediately (no store round-trip)
                this.ui.selectedId = hit.id;
                this.ui.selectedType = hit.type;

                // Highlight new selection
                if (hit.type === 'wall') {
                    toRedrawWalls.add(hit.id);
                    const newWall = this.activeLayer.lines[hit.id];
                    newWall?.vertices?.forEach((vid: string) => toRedrawVerts.add(vid));
                } else if (hit.type === 'vertex') {
                    toRedrawVerts.add(hit.id);
                } else if (hit.type === 'area') {
                    const newArea = this.activeLayer.areas[hit.id];
                    if (newArea) {
                        const newAreaVertSet = new Set(newArea.vertices);
                        for (const [wid, w] of Object.entries<any>(this.activeLayer.lines)) {
                            if (w.vertices?.every((v: string) => newAreaVertSet.has(v))) {
                                toRedrawWalls.add(wid);
                            }
                        }
                    }
                } else if (hit.type === 'item') {
                    this.redrawItem(hit.id);
                } else if (hit.type === 'structure') {
                    this.redrawStructure(hit.id);
                } else if (hit.type === 'group') {
                    this.renderOverlay();
                } else if (hit.type === 'external_area') {
                    this.redrawExternalArea(hit.id);
                }

                // Redraw affected entities
                toRedrawVerts.forEach(id => this.redrawVertex(id));
                this.expandWallSet(toRedrawWalls);
                toRedrawWalls.forEach(id => this.redrawWall(id));
                this.renderFrame();
                // ──────────────────────────────────────────────────────────────────────

                if (hit.type === 'vertex') {
                    const v = this.activeLayer.vertices[hit.id];
                    this.dragState = {
                        type: 'vertex', id: hit.id,
                        startX: e.clientX, startY: e.clientY,
                        origPos: { x: v.x, y: v.y }
                    };
                } else if (hit.type === 'custom_stair_node') {
                    const struct = this.activeLayer.structures[hit.structureId];
                    const node = struct.properties.stair.custom_stair.nodes[hit.nodeIndex];
                    this.dragState = {
                        type: 'custom_stair_node', 
                        structureId: hit.structureId,
                        nodeIndex: hit.nodeIndex,
                        startX: e.clientX, startY: e.clientY,
                        origPos: { x: node.x, y: node.y }
                    };
                } else if (hit.type === 'item') {
                    const item = this.activeLayer.items[hit.id];
                    if (item && !item.isLock) {
                        this.dragState = {
                            type: 'item', id: hit.id,
                            startX: e.clientX, startY: e.clientY,
                            origPos: { x: item.x, y: item.y }
                        };
                    }
                } else if (hit.type === 'structure') {
                    const struct = this.activeLayer.structures[hit.id];
                    if (struct && !struct.isLock) {
                        this.dragState = {
                            type: 'structure', id: hit.id,
                            startX: e.clientX, startY: e.clientY,
                            origPos: { x: struct.x, y: struct.y }
                        };
                    }
                } else if (hit.type === 'group') {
                    const group = this.activeLayer.groups?.[hit.id];
                    if (group && !group.isLock) {
                        const origChildrenPos = new Map<string, { x: number; y: number }>();
                        for (const child of group.children) {
                            if (child.type === 'item') {
                                const item = this.activeLayer.items[child.id];
                                if (item) origChildrenPos.set(child.id, { x: item.x, y: item.y });
                            } else if (child.type === 'structure') {
                                const s = this.activeLayer.structures?.[child.id];
                                if (s) origChildrenPos.set(child.id, { x: s.x, y: s.y });
                            }
                        }
                        this.dragState = {
                            type: 'group', id: hit.id,
                            startX: e.clientX, startY: e.clientY,
                            origPos: { x: group.x, y: group.y },
                            origChildrenPos,
                        };
                    }
                } else if (hit.type === 'wall') {
                    // Start line drag — store original positions of both vertices
                    const wall = this.activeLayer.lines[hit.id];
                    if (wall) {
                        const origPositions = new Map<string, { x: number; y: number }>();
                        for (const vid of wall.vertices) {
                            const v = this.activeLayer.vertices[vid];
                            if (v) origPositions.set(vid, { x: v.x, y: v.y });
                        }
                        this.dragState = {
                            type: 'line', id: hit.id,
                            startX: e.clientX, startY: e.clientY,
                            vertexIds: [...wall.vertices],
                            origPositions
                        };
                    }
                } else if (hit.type === 'external_area') {
                    const ea = this.activeLayer.externalAreas[hit.id];
                    if (ea && !ea.isLock) {
                        const origPositions = new Map<string, { x: number; y: number }>();
                        for (const vid of ea.vertices || []) {
                            const v = this.activeLayer.vertices[vid];
                            if (v) origPositions.set(vid, { x: v.x, y: v.y });
                        }
                        this.dragState = {
                            type: 'external_area', id: hit.id,
                            startX: e.clientX, startY: e.clientY,
                            lastDx: 0, lastDy: 0,
                            origPositions,
                        };
                    }
                } else if (hit.type === 'hole') {
                    const hole = this.activeLayer.holes[hit.id];
                    if (hole && !hole.isLock) {
                        this.dragState = {
                            type: 'hole', id: hit.id,
                            wallId: hole.line,
                            originalWallId: hole.line,
                            startX: e.clientX, startY: e.clientY,
                            origOffset: hole.offset,
                        };
                    }
                }
            } else {
                if (this.ui.groupEditMode?.active) {
                    self.postMessage({ type: 'EXIT_GROUP_EDIT' });
                    return;
                }

                self.postMessage({ type: 'CLEAR_SELECTION' });

                // Optimistically clear local selection highlight
                const toRedrawVerts = new Set<string>();
                const toRedrawWalls = new Set<string>();
                if (this.ui.selectedId) {
                    if (this.ui.selectedType === 'wall') {
                        toRedrawWalls.add(this.ui.selectedId);
                        const prev = this.activeLayer.lines[this.ui.selectedId];
                        prev?.vertices?.forEach((vid: string) => toRedrawVerts.add(vid));
                    } else if (this.ui.selectedType === 'vertex') {
                        toRedrawVerts.add(this.ui.selectedId);
                    } else if (this.ui.selectedType === 'item') {
                        const prevItem = this.ui.selectedId;
                        this.ui.selectedId = null;
                        this.redrawItem(prevItem);
                    } else if (this.ui.selectedType === 'area') {
                        const prevArea = this.activeLayer.areas[this.ui.selectedId];
                        if (prevArea) {
                            const prevAreaVertSet = new Set(prevArea.vertices);
                            for (const [wid, w] of Object.entries<any>(this.activeLayer.lines)) {
                                if (w.vertices?.every((v: string) => prevAreaVertSet.has(v))) {
                                    toRedrawWalls.add(wid);
                                }
                            }
                        }
                    } else if (this.ui.selectedType === 'structure') {
                        const prevStructId = this.ui.selectedId;
                        this.ui.selectedId = null;
                        this.ui.selectedType = null;
                        this.redrawStructure(prevStructId);
                    } else if (this.ui.selectedType === 'group') {
                        this.ui.selectedId = null;
                        this.ui.selectedType = null;
                        this.renderOverlay();
                    } else if (this.ui.selectedType === 'external_area') {
                        const prevExtId = this.ui.selectedId;
                        this.ui.selectedId = null;
                        this.ui.selectedType = null;
                        this.redrawExternalArea(prevExtId);
                    }
                }
                if (this.ui.selectedId) {
                    this.ui.selectedId = null;
                    this.ui.selectedType = null;
                }
                toRedrawVerts.forEach(id => this.redrawVertex(id));
                this.expandWallSet(toRedrawWalls);
                toRedrawWalls.forEach(id => this.redrawWall(id));
                this.renderFrame();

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

        // ── Grid Line drag finalize ──
        if (this.gridLineDragId) {
            this.gridLineDragId = null;
            this.gridLineDragStart = null;
            this.gridLineDragOrigOrigin = null;
            this._glVersion++;
            this.syncOverlayData();
            this.renderOverlay();
        }

        // ── Dimension drag finalize ──
        if (this.dimDragId) {
            this.dimDragId = null;
            this.dimDragStart = null;
            this.dimDragOrigP1 = null;
            this.dimDragOrigP2 = null;
            this.syncOverlayData();
            this.renderOverlay();
        }

        if (this.dragState?.type === 'vertex') {
            const dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            const dy = (e.clientY - this.dragState.startY) / this.ui.zoom;
            let pos = { x: this.dragState.origPos.x + dx, y: this.dragState.origPos.y + dy };
            let mergeVertId: string | undefined;

            // Snap-to-origin check
            const ORIGIN_SNAP = 15 / this.ui.zoom;
            const distToOrigin = Math.hypot(pos.x - this.dragState.origPos.x, pos.y - this.dragState.origPos.y);
            if (distToOrigin < ORIGIN_SNAP) {
                pos.x = this.dragState.origPos.x;
                pos.y = this.dragState.origPos.y;
            } else {
                const snapMagnetic = true;
                // Exclude connected walls (same as drag-move)
                const snapRadius = 100 / this.ui.zoom;
                const dragId = this.dragState.id;
                const nearWalls = this.spatialIdx.wallsInBox(
                    pos.x - snapRadius, pos.y - snapRadius,
                    pos.x + snapRadius, pos.y + snapRadius,
                    this.activeLayer
                ).filter(w => w.vertices[0] !== dragId && w.vertices[1] !== dragId);
                const rawPos = { x: pos.x, y: pos.y };
                const snp = snapPoint(pos, this.activeLayer, 100,
                    this.ui.snapToGrid!, this.ui.snapToVertex!, this.ui.zoom,
                    [this.dragState.id], nearWalls, snapMagnetic);
                pos.x = snp.x;
                pos.y = snp.y;
                // If snapped to an existing vertex, pass its ID for topology merge
                if (snp.snappedVertexId && snp.snappedVertexId !== this.dragState.id
                    && this.activeLayer.vertices[snp.snappedVertexId]) {
                    mergeVertId = snp.snappedVertexId;
                }
                // Visual-grid override (same as drag-move)
                if (this.ui.snapToGrid && !snp.snappedVertexId) {
                    const VISUAL_GRID = 500;
                    const threshold = Math.min(20 / this.ui.zoom, 60);
                    const gridX = Math.round(rawPos.x / VISUAL_GRID) * VISUAL_GRID;
                    const gridY = Math.round(rawPos.y / VISUAL_GRID) * VISUAL_GRID;
                    if (Math.abs(rawPos.x - gridX) < threshold) pos.x = gridX;
                    if (Math.abs(rawPos.y - gridY) < threshold) pos.y = gridY;
                }
            }

            const dragId = this.dragState.id;
            const isEAVertex = Object.values(this.activeLayer.externalAreas || {}).some(
                (ea: any) => ea.vertices && ea.vertices.includes(dragId)
            );
            if (isEAVertex) {
                pos = this.constrainPointToReferenceExternalAreas(pos);
            }

            // Only commit to history if position actually changed
            const noChange = pos.x === this.dragState.origPos.x && pos.y === this.dragState.origPos.y;
            if (!noChange) {
                self.postMessage({
                    type: 'COMMIT_VERTEX_MOVE',
                    payload: { id: this.dragState.id, x: pos.x, y: pos.y, done: true, snappedVertexId: mergeVertId }
                });
            }
        } else if (this.dragState?.type === 'multi_selection') {
            const dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            const dy = (e.clientY - this.dragState.startY) / this.ui.zoom;
            const noChange = Math.hypot(dx, dy) < 1;
            if (!noChange) {
                self.postMessage({
                    type: 'COMMIT_MULTI_MOVE',
                    payload: { dx, dy, done: true }
                });
            }
        } else if (this.dragState?.type === 'group') {
            const group = this.activeLayer.groups?.[this.dragState.id];
            if (group) {
                const noChange = group.x === this.dragState.origPos.x && group.y === this.dragState.origPos.y;
                if (!noChange) {
                    self.postMessage({
                        type: 'COMMIT_GROUP_MOVE',
                        payload: { id: this.dragState.id, x: group.x, y: group.y, done: true }
                    });
                }
            }
        } else if (this.dragState?.type === 'group_rotate') {
            const group = this.activeLayer.groups?.[this.dragState.id];
            if (group) {
                const noChange = group.rotation === this.dragState.origRotation;
                if (!noChange) {
                    self.postMessage({
                        type: 'COMMIT_GROUP_ROTATE',
                        payload: { id: this.dragState.id, rotation: group.rotation, done: true }
                    });
                }
            }
        } else if (this.dragState?.type === 'group_scale') {
            const group = this.activeLayer.groups?.[this.dragState.id];
            if (group) {
                self.postMessage({
                    type: 'COMMIT_GROUP_MOVE',
                    payload: {
                        id: this.dragState.id,
                        x: group.x,
                        y: group.y,
                        boundingBox: group.boundingBox,
                        done: true
                    }
                });
            }
        } else if (this.dragState?.type === 'item') {
            const item = this.activeLayer.items[this.dragState.id];
            if (item) {
                const noChange = item.x === this.dragState.origPos.x && item.y === this.dragState.origPos.y;
                if (!noChange) {
                    self.postMessage({
                        type: 'COMMIT_ITEM_MOVE',
                        payload: {
                            id: this.dragState.id, x: item.x, y: item.y, rotation: item.rotation, done: true,
                            parent_wall_id: (item as any).parent_wall_id ?? null,
                            parent_wall_side: (item as any).parent_wall_side ?? null,
                        }
                    });
                }
            }
        } else if (this.dragState?.type === 'structure') {
            const struct = this.activeLayer.structures[this.dragState.id];
            if (struct) {
                const noChange = struct.x === this.dragState.origPos.x && struct.y === this.dragState.origPos.y;
                if (!noChange) {
                    self.postMessage({
                        type: 'COMMIT_STRUCTURE_MOVE',
                        payload: {
                            id: this.dragState.id,
                            x: struct.x,
                            y: struct.y,
                            rotation: struct.rotation || 0,
                            altitude: struct.properties?.altitude?.length,
                            properties: struct.properties,
                            done: true
                        }
                    });
                }
            }
        } else if (this.dragState?.type === 'custom_stair_node') {
            const struct = this.activeLayer.structures[this.dragState.structureId];
            if (struct && struct.properties?.stair?.custom_stair) {
                // Keep the nodes in the new positions.
                // We'll let the user decide if they want to re-center them or not.
                // Re-centering nodes changes structure x,y and can be complex,
                // but for now, just saving the updated properties is enough.
                self.postMessage({
                    type: 'COMMIT_STRUCTURE_MOVE',
                    payload: {
                        id: struct.id,
                        x: struct.x,
                        y: struct.y,
                        rotation: struct.rotation || 0,
                        properties: struct.properties,
                        done: true
                    }
                });
            }
        } else if (this.dragState?.type === 'item_rotate') {
            const item = this.activeLayer.items[this.dragState.id];
            if (item) {
                const noChange = item.rotation === this.dragState.origRotation;
                if (!noChange) {
                    self.postMessage({
                        type: 'COMMIT_ITEM_MOVE',
                        payload: { id: this.dragState.id, x: item.x, y: item.y, rotation: item.rotation, done: true }
                    });
                }
            }
        } else if (this.dragState?.type === 'structure_rotate') {
            const struct = this.activeLayer.structures?.[this.dragState.id];
            if (struct) {
                const noChange = struct.rotation === this.dragState.origRotation;
                if (!noChange) {
                    self.postMessage({
                        type: 'COMMIT_STRUCTURE_MOVE',
                        payload: { id: this.dragState.id, x: struct.x, y: struct.y, rotation: struct.rotation || 0, done: true }
                    });
                }
            }
        } else if (this.dragState?.type === 'structure_resize') {
            const struct = this.activeLayer.structures?.[this.dragState.id];
            if (struct) {
                const w = struct.properties?.width?.length ?? 500;
                const d = struct.properties?.depth?.length ?? 500;
                const noChange = w === this.dragState.origWidth && d === this.dragState.origDepth;
                if (!noChange) {
                    self.postMessage({
                        type: 'COMMIT_STRUCTURE_MOVE',
                        payload: { id: this.dragState.id, x: struct.x, y: struct.y, rotation: struct.rotation || 0, width: w, depth: d, done: true }
                    });
                }
            }
        } else if (this.dragState?.type === 'hole_resize') {
            const hole = this.activeLayer.holes[this.dragState.id];
            if (hole) {
                const noChange = (hole.properties?.width?.length ?? 900) === this.dragState.origWidth;
                if (!noChange) {
                    self.postMessage({
                        type: 'COMMIT_HOLE_MOVE',
                        payload: { id: this.dragState.id, offset: hole.offset, width: hole.properties?.width?.length, done: true }
                    });
                }
            }
        } else if (this.dragState?.type === 'line') {
            // Re-compute final delta with same logic as drag move
            let dx = (e.clientX - this.dragState.startX) / this.ui.zoom;
            let dy = (e.clientY - this.dragState.startY) / this.ui.zoom;

            // Snap-to-origin
            const ORIGIN_SNAP = 15 / this.ui.zoom;
            if (Math.hypot(dx, dy) < ORIGIN_SNAP) {
                dx = 0;
                dy = 0;
            } else if (e.shiftKey) {
                const wall = this.activeLayer.lines[this.dragState.id];
                if (wall) {
                    const v0 = this.dragState.origPositions.get(wall.vertices[0]);
                    const v1 = this.dragState.origPositions.get(wall.vertices[1]);
                    if (v0 && v1) {
                        const isHorizontal = Math.abs(v1.x - v0.x) > Math.abs(v1.y - v0.y);
                        if (isHorizontal) dx = 0; else dy = 0;
                    }
                }
            } else {
                // Alignment snapping
                const wall = this.activeLayer.lines[this.dragState.id];
                let snappedDx: number | null = null;
                let snappedDy: number | null = null;
                const ALIGNMENT_THRESHOLD = 15;
                if (wall) {
                    for (const vId of wall.vertices) {
                        const origV = this.dragState.origPositions.get(vId);
                        if (!origV) continue;
                        const targetX = origV.x + dx;
                        const targetY = origV.y + dy;
                        const r = 400;
                        const candidates = this.spatialIdx.wallsInBox(
                            origV.x - r, origV.y - r, origV.x + r, origV.y + r, this.activeLayer);
                        for (const cw of candidates) {
                            if ((cw as any).id === this.dragState.id) continue;
                            if (!(cw as any).vertices?.includes(vId)) continue;
                            const neighborId = (cw as any).vertices.find((id: string) => id !== vId);
                            const neighbor = this.activeLayer.vertices[neighborId];
                            if (neighbor) {
                                if (Math.abs(neighbor.x - targetX) < ALIGNMENT_THRESHOLD) snappedDx = neighbor.x - origV.x;
                                if (Math.abs(neighbor.y - targetY) < ALIGNMENT_THRESHOLD) snappedDy = neighbor.y - origV.y;
                            }
                        }
                    }
                }
                if (snappedDx !== null) dx = snappedDx;
                if (snappedDy !== null) dy = snappedDy;
                if (snappedDx === null && snappedDy === null) {
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist > 10) {
                        const angle = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
                        const SNAP_THRESHOLD = 20;
                        if (angle < SNAP_THRESHOLD) dy = 0;
                        else if (angle > 90 - SNAP_THRESHOLD) dx = 0;
                    }
                }

                // ── Grid snap: round to grid only on unconstrained axes ──
                if (snappedDx === null && snappedDy === null && this.ui.snapToGrid) {
                    const refId = this.dragState.vertexIds[0];
                    const refOrig = this.dragState.origPositions.get(refId);
                    if (refOrig) {
                        const gridSize = 100;
                        if (dx !== 0) dx = Math.round((refOrig.x + dx) / gridSize) * gridSize - refOrig.x;
                        if (dy !== 0) dy = Math.round((refOrig.y + dy) / gridSize) * gridSize - refOrig.y;
                    }
                }
            }

            // Only commit to history if there was actual movement
            const noChange = dx === 0 && dy === 0;
            if (!noChange) {
                const vertexMoves: Array<{ id: string; x: number; y: number }> = [];
                for (const vId of this.dragState.vertexIds) {
                    const orig = this.dragState.origPositions.get(vId);
                    if (!orig) continue;
                    vertexMoves.push({ id: vId, x: orig.x + dx, y: orig.y + dy });
                }
                self.postMessage({
                    type: 'COMMIT_LINE_MOVE',
                    payload: { vertexMoves, done: true }
                });
            }
        } else if (this.dragState?.type === 'external_area') {
            const finalDx = this.dragState.lastDx || 0;
            const finalDy = this.dragState.lastDy || 0;
            const noChange = Math.hypot(finalDx, finalDy) < 1;
            if (!noChange) {
                self.postMessage({
                    type: 'COMMIT_EXTERNAL_AREA_MOVE',
                    payload: { id: this.dragState.id, dx: finalDx, dy: finalDy, done: true }
                });
            }
        } else if (this.dragState?.type === 'hole') {
            const hole = this.activeLayer.holes[this.dragState.id];
            if (hole) {
                const offsetChanged = hole.offset !== this.dragState.origOffset;
                if (hole.line !== this.dragState.originalWallId) {
                    // Cross-wall transfer happened during drag — send final commit
                    self.postMessage({
                        type: 'COMMIT_HOLE_WALL_TRANSFER',
                        payload: { id: this.dragState.id, fromWallId: this.dragState.originalWallId, toWallId: hole.line, offset: hole.offset, done: true }
                    });
                } else if (offsetChanged) {
                    self.postMessage({
                        type: 'COMMIT_HOLE_MOVE',
                        payload: { id: this.dragState.id, offset: hole.offset, done: true }
                    });
                }
            }
        } else if (this.dragState?.type === 'item_rotate') {
            const item = this.activeLayer.items[this.dragState.id];
            if (item) {
                self.postMessage({
                    type: 'COMMIT_ITEM_MOVE',
                    payload: { id: this.dragState.id, x: item.x, y: item.y, rotation: item.rotation, done: true }
                });
            }
        } else if (this.dragState?.type === 'structure_rotate') {
            const struct = this.activeLayer.structures?.[this.dragState.id];
            if (struct) {
                self.postMessage({
                    type: 'COMMIT_STRUCTURE_MOVE',
                    payload: { id: this.dragState.id, x: struct.x, y: struct.y, rotation: struct.rotation ?? 0, done: true }
                });
            }
        } else if (this.dragState?.type === 'structure_resize') {
            const struct = this.activeLayer.structures?.[this.dragState.id];
            if (struct) {
                const w = struct.properties?.width?.length ?? 500;
                const d = struct.properties?.depth?.length ?? 500;
                self.postMessage({
                    type: 'COMMIT_STRUCTURE_MOVE',
                    payload: { id: this.dragState.id, x: struct.x, y: struct.y, rotation: struct.rotation ?? 0, width: w, depth: d, done: true }
                });
            }
        } else if (this.dragState?.type === 'hole_resize') {
            const hole = this.activeLayer.holes[this.dragState.id];
            if (hole) {
                const holeWidth = hole.properties?.width?.length ?? 900;
                self.postMessage({
                    type: 'COMMIT_HOLE_MOVE',
                    payload: { id: this.dragState.id, offset: hole.offset, width: holeWidth, done: true }
                });
            }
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
        const newZoom = Math.min(Math.max(this.ui.zoom * factor, MIN_INTERNAL_ZOOM), MAX_INTERNAL_ZOOM);
        if (newZoom === this.ui.zoom) return;
        const realFactor = newZoom / this.ui.zoom;
        this.ui.panX = e.clientX - (e.clientX - this.ui.panX) * realFactor;
        this.ui.panY = e.clientY - (e.clientY - this.ui.panY) * realFactor;
        this.ui.zoom = newZoom;
        this.syncUIToMain();
        this.updateTransform();
        // Grid must be redrawn on zoom (it recalculates visible cell range)
        // but lines/vertices don't need geometry rebuilds — the transform handles it.
        this.dirtyGrid = true;
        this.renderFrame();
    }

    // ─────────────────────────────────────────────────────────────────────
    // Handle hit testing — checks rotation/resize handles on selected entities
    // Runs BEFORE main hitTest so handles take priority over entity bodies.
    // ─────────────────────────────────────────────────────────────────────
    private handleHitTest(x: number, y: number): { type: string; id: string; handleSide?: string } | null {
        const z = this.ui.zoom;
        const handleRadius = 8 / z; // generous hit area for handles

        // ── Group rotation + scale handles ──
        if (this.ui.selectedType === 'group' && this.ui.selectedId) {
            const group = this.activeLayer.groups?.[this.ui.selectedId];
            if (group && !group.isLock) {
                const b = group.boundingBox;
                const gx = group.x;
                const gy = group.y;
                const handleOffset = 30 / z;
                const rot = group.rotation || 0;
                const cos = Math.cos(rot);
                const sin = Math.sin(rot);

                // Rotation handle (rotated by group.rotation around group center)
                const bcx = (b.minX + b.maxX) / 2;
                const topY = b.minY;
                const rotLocalY = topY - handleOffset;
                const rhx = gx + (bcx * cos - rotLocalY * sin);
                const rhy = gy + (bcx * sin + rotLocalY * cos);
                if (Math.hypot(x - rhx, y - rhy) <= handleRadius) {
                    return { type: 'group_rotate', id: this.ui.selectedId };
                }
            }
        }

        // ── Item rotation handle ──
        if (this.ui.selectedType === 'item' && this.ui.selectedId) {
            const item = this.activeLayer.items[this.ui.selectedId];
            if (item && !item.isLock) {
                const d = Math.abs(item.properties?.depth?.length ?? 600);
                const ix = item.x ?? 0;
                const iy = item.y ?? 0;
                const rot = item.rotation ?? 0;
                const cosR = Math.cos(rot);
                const sinR = Math.sin(rot);
                const handleOffset = 30 / z;
                // Rotation handle sits above the top-center of the bounding box
                const hx = ix + 0 * cosR - (-d / 2 - handleOffset) * sinR;
                const hy = iy + 0 * sinR + (-d / 2 - handleOffset) * cosR;
                if (Math.hypot(x - hx, y - hy) <= handleRadius) {
                    return { type: 'item_rotate', id: this.ui.selectedId };
                }
            }
        }

        // ── Structure rotation + resize handles ──
        if (this.ui.selectedType === 'structure' && this.ui.selectedId) {
            const struct = this.activeLayer.structures?.[this.ui.selectedId];
            if (struct && !struct.isLock) {
                const bounds = this.getStructureLocalBounds(struct);
                const fx = struct.flipX ? -1 : 1;
                const fz = struct.flipZ ? -1 : 1;
                const bcx = ((bounds.minX + bounds.maxX) / 2) * fx;
                const sx = struct.x ?? 0;
                const sy = struct.y ?? 0;
                const rot = struct.rotation ?? 0;
                const cosR = Math.cos(rot);
                const sinR = Math.sin(rot);
                const handleOffset = 30 / z;

                // Rotation handle: above the visually-topmost edge of the box
                const topY = Math.min(bounds.minY * fz, bounds.maxY * fz);
                const rotLocalY = topY - handleOffset;
                const rhx = sx + bcx * cosR - rotLocalY * sinR;
                const rhy = sy + bcx * sinR + rotLocalY * cosR;
                if (Math.hypot(x - rhx, y - rhy) <= handleRadius) {
                    return { type: 'structure_rotate', id: this.ui.selectedId };
                }

                // Corner resize handles (mirrored to match the flipped overlay)
                const corners = [
                    { lx: bounds.minX, ly: bounds.minY, side: 'top-left' },
                    { lx: bounds.maxX, ly: bounds.minY, side: 'top-right' },
                    { lx: bounds.maxX, ly: bounds.maxY, side: 'bottom-right' },
                    { lx: bounds.minX, ly: bounds.maxY, side: 'bottom-left' },
                ];
                for (const c of corners) {
                    const lx = c.lx * fx;
                    const ly = c.ly * fz;
                    const cx = sx + lx * cosR - ly * sinR;
                    const cy = sy + lx * sinR + ly * cosR;
                    if (Math.hypot(x - cx, y - cy) <= handleRadius) {
                        return { type: 'structure_resize', id: this.ui.selectedId, handleSide: c.side };
                    }
                }
            }
        }

        // ── Hole resize handles ──
        if (this.ui.selectedType === 'hole' && this.ui.selectedId) {
            const hole = this.activeLayer.holes[this.ui.selectedId];
            if (hole) {
                const wall = this.activeLayer.lines[hole.line];
                if (wall) {
                    const v0 = this.activeLayer.vertices[wall.vertices[0]];
                    const v1 = this.activeLayer.vertices[wall.vertices[1]];
                    if (v0 && v1) {
                        const wallDx = v1.x - v0.x;
                        const wallDy = v1.y - v0.y;
                        const wallLen = Math.hypot(wallDx, wallDy);
                        if (wallLen > 1) {
                            const cos = wallDx / wallLen;
                            const sin = wallDy / wallLen;
                            const hw = (hole.properties?.width?.length ?? 900) / 2;
                            const hcx = v0.x + cos * hole.offset;
                            const hcy = v0.y + sin * hole.offset;
                            const leftHandle = { x: hcx + cos * (-hw), y: hcy + sin * (-hw) };
                            const rightHandle = { x: hcx + cos * hw, y: hcy + sin * hw };
                            if (Math.hypot(x - leftHandle.x, y - leftHandle.y) <= handleRadius) {
                                return { type: 'hole_resize', id: this.ui.selectedId, handleSide: 'left' };
                            }
                            if (Math.hypot(x - rightHandle.x, y - rightHandle.y) <= handleRadius) {
                                return { type: 'hole_resize', id: this.ui.selectedId, handleSide: 'right' };
                            }
                        }
                    }
                }
            }
        }

        return null;
    }

    // ─────────────────────────────────────────────────────────────────────
    private hitTestGroup(group: Group, x: number, y: number): boolean {
        const dx = x - group.x;
        const dy = y - group.y;
        const cos = Math.cos(-group.rotation);
        const sin = Math.sin(-group.rotation);
        const lx = dx * cos - dy * sin;
        const ly = dx * sin + dy * cos;
        const b = group.boundingBox;
        if (!b) return false;
        return lx >= b.minX && lx <= b.maxX && ly >= b.minY && ly <= b.maxY;
    }

    // ─────────────────────────────────────────────────────────────────────
    // Hit testing — O(log n) via spatial index
    // ─────────────────────────────────────────────────────────────────────
    private hitTest(x: number, y: number, isShift?: boolean): { type: string; id: string; [key: string]: any } | null {
        const vRadius = 15 / this.ui.zoom;
        // Vertex check: query a small box, then exact distance
        for (const vid of this.spatialIdx.vertsNear(x, y, vRadius)) {
            const v = this.activeLayer.vertices[vid];
            if (v && Math.hypot(v.x - x, v.y - y) < vRadius)
                return { type: 'vertex', id: vid };
        }

        // Group check
        if (this.activeLayer.groups) {
            const groupEntries = Object.entries<Group>(this.activeLayer.groups).reverse();
            for (const [groupId, group] of groupEntries) {
                if (this.ui.groupEditMode?.active && this.ui.groupEditMode?.groupId === groupId) {
                    continue;
                }
                if (this.hitTestGroup(group, x, y)) {
                    return { type: 'group', id: groupId };
                }
            }
        }

        // Item check: Items have bounding boxes based on width/depth and rotation
        let bestItemHit = null;
        const isCeilingMode = this.ui.placementMode === 'CEILING';
        // Iterate newest-first so recently duplicated overlapping entities are selectable.
        const itemEntries = Object.entries<any>(this.activeLayer.items).reverse();
        for (const [itemId, item] of itemEntries) {
            // In CEILING mode, only ceiling_mount items are selectable.
            // In FLOOR mode, ALL items are selectable regardless of mounting_type.
            if (isCeilingMode && item.mounting_type !== 'ceiling_mount') continue;

            if (this.ui.groupEditMode?.active) {
                if (item.groupId !== this.ui.groupEditMode.groupId) continue;
            }

            const ix = item.x || 0;
            const iy = item.y || 0;
            const w = item.properties?.width?.length ?? 1000;
            const d = item.properties?.depth?.length ?? 600;
            const rot = item.rotation || 0;

            // translate point to item local space
            const dx = x - ix;
            const dy = y - iy;
            const cos = Math.cos(-rot);
            const sin = Math.sin(-rot);
            const lx = dx * cos - dy * sin;
            const ly = dx * sin + dy * cos;

            if (Math.abs(lx) <= w / 2 && Math.abs(ly) <= d / 2) {
                bestItemHit = { type: 'item', id: itemId };
                break; // could pick the one with highest Z, but any is fine
            }
        }
        if (bestItemHit) return bestItemHit;

        // Structure check: bounding box hit-test with rotation (uses actual bounds for multi-flight)
        const structureEntries = Object.entries<any>(this.activeLayer.structures || {}).reverse();
        for (const [structId, struct] of structureEntries) {
            if (this.ui.groupEditMode?.active) {
                if (struct.groupId !== this.ui.groupEditMode.groupId) continue;
            }

            const sx = struct.x || 0;
            const sy = struct.y || 0;
            const rot = struct.rotation || 0;
            const dx = x - sx;
            const dy = y - sy;
            const cos = Math.cos(-rot);
            const sin = Math.sin(-rot);
            let lx = dx * cos - dy * sin;
            let ly = dx * sin + dy * cos;
            // Mirror the picked point into pre-flip local space so the
            // bounds check matches the visually-flipped geometry.
            if (struct.flipX) lx = -lx;
            if (struct.flipZ) ly = -ly;
            
            // Custom stair node check (they render as circles on top of the structure)
            if (struct.properties?.stair?.stair_type === 'custom') {
                const nodes = struct.properties.stair.custom_stair?.nodes || [];
                // Only allow node dragging if we are NOT in presentation mode and structure is selected?
                // Wait, typically we allow hitting the structure to select it, then hit the nodes.
                // But it's fine to hit nodes anytime. Let's make the hit radius slightly larger since they are handles.
                for (let i = 0; i < nodes.length; i++) {
                    const node = nodes[i];
                    if (Math.hypot(lx - node.x, ly - node.y) < vRadius + (2 / this.ui.zoom)) {
                        return { type: 'custom_stair_node', id: structId, structureId: structId, nodeIndex: i };
                    }
                }
            }

            const bounds = this.getStructureLocalBounds(struct);
            if (lx >= bounds.minX && lx <= bounds.maxX && ly >= bounds.minY && ly <= bounds.maxY) {
                return { type: 'structure', id: structId };
            }
        }

        // Hole check - before line check
        // Use hole.line to find the correct wall for position computation,
        // not the wall that lists the hole. This handles cases where hole.line
        // was updated by sanitizeHoles but wall.holes arrays are still stale.
        const holeRadius = 10 / this.ui.zoom; // interaction padding
        const checkedHoles = new Set<string>();
        for (const [_, wall] of Object.entries<any>(this.activeLayer.lines)) {
            if (!wall.holes || wall.holes.length === 0) continue;

            for (const hid of wall.holes) {
                if (checkedHoles.has(hid)) continue;
                checkedHoles.add(hid);

                const hole = this.activeLayer.holes[hid];
                if (!hole) continue;

                // Use hole.line's wall for position — it's the authoritative reference
                const ownerWall = this.activeLayer.lines[hole.line] || wall;
                const v0 = this.activeLayer.vertices[ownerWall.vertices[0]];
                const v1 = this.activeLayer.vertices[ownerWall.vertices[1]];
                if (!v0 || !v1) continue;

                const dx = v1.x - v0.x;
                const dy = v1.y - v0.y;
                const len = Math.hypot(dx, dy);
                if (len === 0) continue;
                const nx = dx / len;
                const ny = dy / len;

                const cx = v0.x + nx * hole.offset;
                const cy = v0.y + ny * hole.offset;

                const hw = (hole.properties.width?.length ?? 900) / 2;
                const ht = (hole.properties.thickness?.length ?? 200) / 2;

                const plx = (x - cx) * nx + (y - cy) * ny;
                const ply = -(x - cx) * ny + (y - cy) * nx;

                if (Math.abs(plx) <= hw + holeRadius && Math.abs(ply) <= ht + holeRadius) {
                    return { type: 'hole', id: hid };
                }
            }
        }

        // Line check: find the CLOSEST wall to the click point among spatial candidates.
        // We use a liberal search radius for the spatial query to intersect thick walls,
        // then rigorously test against the actual wall thickness.
        const searchRadius = 400 / this.ui.zoom;
        let bestWallId: string | null = null;
        let bestDist = Infinity;

        for (const wid of this.spatialIdx.wallsNear(x, y, searchRadius)) {
            const wall = this.activeLayer.lines[wid];
            if (!wall) continue;

            const snap = snapToWallLine({ x, y }, wall, this.activeLayer.vertices);
            if (snap) {
                const d = Math.hypot(snap.x - x, snap.y - y);

                // Allow clicking anywhere inside the wall body + 10px margin
                const thickHalf = (wall.properties?.thickness?.length ?? 200) / 2;
                const hitThreshold = thickHalf + (10 / this.ui.zoom);

                if (d <= hitThreshold && d < bestDist) {
                    bestDist = d;
                    bestWallId = wid;
                }
            }
        }
        if (bestWallId) return { type: 'wall', id: bestWallId };

        // Multi-selection check
        if (!isShift && this.ui.multiSelection && this.ui.multiSelection.length > 1) {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const ent of this.ui.multiSelection) {
                if (ent.type === 'item') {
                    const item = this.activeLayer.items[ent.id];
                    if (item) {
                        const w = Math.abs(item.properties?.width?.length ?? 1000);
                        const d = Math.abs(item.properties?.depth?.length ?? 600);
                        const cosR = Math.cos(item.rotation || 0);
                        const sinR = Math.sin(item.rotation || 0);
                        const corners = [
                            { lx: -w / 2, ly: -d / 2 }, { lx: w / 2, ly: -d / 2 },
                            { lx: w / 2, ly: d / 2 }, { lx: -w / 2, ly: d / 2 }
                        ];
                        for (const c of corners) {
                            const wx = item.x + c.lx * cosR - c.ly * sinR;
                            const wy = item.y + c.lx * sinR + c.ly * cosR;
                            minX = Math.min(minX, wx); minY = Math.min(minY, wy);
                            maxX = Math.max(maxX, wx); maxY = Math.max(maxY, wy);
                        }
                    }
                } else if (ent.type === 'structure') {
                    const struct = this.activeLayer.structures?.[ent.id];
                    if (struct) {
                        const bounds = this.getStructureLocalBounds(struct);
                        const fx = struct.flipX ? -1 : 1;
                        const fz = struct.flipZ ? -1 : 1;
                        const cosR = Math.cos(struct.rotation || 0);
                        const sinR = Math.sin(struct.rotation || 0);
                        const corners = [
                            { lx: bounds.minX, ly: bounds.minY }, { lx: bounds.maxX, ly: bounds.minY },
                            { lx: bounds.maxX, ly: bounds.maxY }, { lx: bounds.minX, ly: bounds.maxY }
                        ];
                        for (const c of corners) {
                            const lx = c.lx * fx;
                            const ly = c.ly * fz;
                            const wx = struct.x + lx * cosR - ly * sinR;
                            const wy = struct.y + lx * sinR + ly * cosR;
                            minX = Math.min(minX, wx); minY = Math.min(minY, wy);
                            maxX = Math.max(maxX, wx); maxY = Math.max(maxY, wy);
                        }
                    }
                }
            }
            if (minX !== Infinity) {
                const padding = 10 / this.ui.zoom;
                if (x >= minX - padding && x <= maxX + padding && y >= minY - padding && y <= maxY + padding) {
                    return { type: 'multi_selection', id: 'multi' };
                }
            }
        }

        // ── Area check: point-in-polygon via ray casting ──────────────────
        // Only run if click missed all walls/vertices (interior of a room)
        const areaEntries = Object.entries<any>(this.activeLayer.areas).reverse();
        for (const [aid, area] of areaEntries) {
            const verts = (area.vertices as string[])
                .map((vid: string) => this.activeLayer.vertices[vid])
                .filter(Boolean);
            if (verts.length < 3) continue;
            // Ray-cast test
            let inside = false;
            for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
                const xi = verts[i].x, yi = verts[i].y;
                const xj = verts[j].x, yj = verts[j].y;
                if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
                    inside = !inside;
                }
            }
            if (inside) return { type: 'area', id: aid };
        }

        // External area check — runs last (lowest z-index)
        const externalAreaEntries = Object.entries<any>(this.activeLayer.externalAreas || {}).reverse();
        for (const [eaId, ea] of externalAreaEntries) {
            const verts = (ea.vertices as string[])
                .map((vid: string) => this.activeLayer.vertices[vid])
                .filter(Boolean);
            if (verts.length < 3) continue;
            let inside = false;
            for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
                const xi = verts[i].x, yi = verts[i].y;
                const xj = verts[j].x, yj = verts[j].y;
                if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
                    inside = !inside;
                }
            }
            if (inside) return { type: 'external_area', id: eaId };
        }

        return null;
    }

    // ─────────────────────────────────────────────────────────────────────
    // Hole / Item preview helpers — O(log n) via spatial index
    // ─────────────────────────────────────────────────────────────────────
    private updateHolePreview(raw: { x: number; y: number }) {
        let bestWall = null, minD = 20 / this.ui.zoom;
        // Only check lines that are spatially near the cursor
        for (const wid of this.spatialIdx.wallsNear(raw.x, raw.y, minD * 4)) {
            const wall = this.activeLayer.lines[wid];
            if (!wall) continue;
            const snap = snapToWallLine(raw, wall, this.activeLayer.vertices);
            if (snap) {
                const d = Math.hypot(snap.x - raw.x, snap.y - raw.y);
                if (d < minD) { minD = d; bestWall = wall; }
            }
        }

        // Preserve existing custom dimensions and metadata if previewHole already exists!
        const existing = this.ui.previewHole || this.previewHole || {} as any;
        const w = existing.width || (this.ui.tool === 'door' ? 813 : 1120);
        const h = existing.height || (this.ui.tool === 'door' ? 2090.928 : 2700); // Door: 6.86 ft, Window: 2700 mm
        const t = existing.thickness || 228.6;
        const assetId = existing.assetId;
        const name = existing.name;
        const asset_urls = existing.asset_urls;
        // Preserve subtype (sliding, opening, etc.) from existing preview if available
        const holeType = existing.type || this.ui.tool;

        if (bestWall) {
            const snap = snapToWallLine(raw, bestWall, this.activeLayer.vertices)!;
            const valid = validateHolePlacement(
                snap.wallLen, bestWall.holes, snap.offset, w, this.activeLayer.holes);
            this.previewHole = {
                wallId: bestWall.id, offset: snap.offset, valid,
                type: holeType, width: w,
                height: h,
                thickness: Math.max(t, bestWall.properties.thickness.length),
                angle: Math.atan2(
                    this.activeLayer.vertices[bestWall.vertices[1]].y -
                    this.activeLayer.vertices[bestWall.vertices[0]].y,
                    this.activeLayer.vertices[bestWall.vertices[1]].x -
                    this.activeLayer.vertices[bestWall.vertices[0]].x
                ),
                wallLen: snap.wallLen,
                altitude: existing.altitude ?? (holeType === 'door' ? 2090.928 : 2700),
                assetId, name, asset_urls
            };
            this.mouse.x = snap.x; this.mouse.y = snap.y;
        } else {
            // Floating preview (user moving mouse, but not snapped to a wall)
            this.previewHole = {
                wallId: undefined, offset: 0, valid: false,
                type: holeType, width: w,
                height: h,
                thickness: t,
                angle: 0, // default horizontal orientation
                x: raw.x, y: raw.y,
                altitude: existing.altitude ?? (holeType === 'door' ? 2090.928 : 2700),
                assetId, name, asset_urls
            };
            this.mouse.x = raw.x; this.mouse.y = raw.y;
        }
    }

    private updateItemPreview(raw: { x: number; y: number }) {
        // Fallback robustly: if local previewItem missed it, grab from the raw UI patch cache
        const w = this.previewItem?.width || this.ui.previewItem?.width || 1000;
        const d = this.previewItem?.depth || this.ui.previewItem?.depth || 600;
        const existingName = this.previewItem?.name || this.ui.previewItem?.name;
        const existingAssetId = this.previewItem?.assetId || this.ui.previewItem?.assetId;
        const existingAssetUrls = this.previewItem?.asset_urls || this.ui.previewItem?.asset_urls;
        const existingMounting = this.previewItem?.mounting_type || this.ui.previewItem?.mounting_type || 'layer';

        // Pre-filter lines via spatial index before passing to O(n) helpers
        const snapRadius = Math.max(500, d + w);
        const nearWalls = this.spatialIdx.wallsInBox(
            raw.x - snapRadius, raw.y - snapRadius,
            raw.x + snapRadius, raw.y + snapRadius,
            this.activeLayer
        );
        const snap = computeItemSnapping(
            raw.x, raw.y, 0, d, this.activeLayer as any, false, nearWalls);
        const overlapRadius = w + d;
        const overlapWalls = this.spatialIdx.wallsInBox(
            snap.x - overlapRadius, snap.y - overlapRadius,
            snap.x + overlapRadius, snap.y + overlapRadius,
            this.activeLayer
        );
        const hasOverlap = checkItemOverlap(
            snap.x, snap.y, snap.rotation, w, d,
            this.activeLayer as any, overlapWalls);

        // Robust mutation without overwriting fields with undefined via spread
        if (!this.previewItem) {
            this.previewItem = { ...this.ui.previewItem } as any;
        }

        if (this.previewItem && typeof this.previewItem === 'object') {
            this.previewItem.x = snap.x;
            this.previewItem.y = snap.y;
            this.previewItem.rotation = snap.rotation;
            this.previewItem.width = w;
            this.previewItem.depth = d;
            this.previewItem.valid = !hasOverlap;
            this.previewItem.mounting_type = existingMounting;
            if (existingName) this.previewItem.name = existingName;
            if (existingAssetId) this.previewItem.assetId = existingAssetId;
            if (existingAssetUrls) this.previewItem.asset_urls = existingAssetUrls;

            // Calculate altitude for ceiling placement mode
            if (this.ui.placementMode === 'CEILING') {
                const itemH = this.previewItem.height || this.ui.previewItem?.height || 800;
                this.previewItem.altitude = this.calculateCeilingAltitude(snap.x, snap.y, itemH);
            }
        }
        this.mouse.x = snap.x; this.mouse.y = snap.y;
    }

    // ─────────────────────────────────────────────────────────────────────
    // Adjacent wall dirty-marking (for join changes)
    // After computeJoins, lines that share a vertex with the changed wall
    // also need their graphics refreshed.
    // ─────────────────────────────────────────────────────────────────────
    private markAdjacentWallsDirtyFromPatch(patch: PatchFloorPayload) {
        const hasModified = !!(patch.lines || patch.vertices);
        const hasRemoved = !!(patch.removed?.lines || patch.removed?.vertices);
        if (!hasModified && !hasRemoved) return;

        // Collect vertex IDs affected by modified OR removed walls
        const affectedVertIds = new Set<string>();

        // Modified walls
        Object.keys(patch.lines ?? {}).forEach(wid => {
            const wall = this.activeLayer.lines[wid];
            if (wall?.vertices) wall.vertices.forEach((vid: string) => affectedVertIds.add(vid));
        });

        // Removed walls — their vertices still exist (shared with remaining walls)
        // We need to redraw remaining walls at those vertices since joins changed.
        // Note: the wall objects are already deleted from activeLayer at this point,
        // but the patch stores the removed IDs. We need to look up vertices from
        // the wall pool which may have cached the vertex info, or from the
        // _wallsAffectedByRemovedAreas set. We collect via remaining walls instead.
        if (patch.removed?.lines) {
            // After deletion, scan remaining walls to find any that share vertices
            // with other remaining walls — these need redraw since topology changed.
            // Since removed wall data is gone, mark ALL vertices that lost a wall.
            for (const wall of Object.values(this.activeLayer.lines) as any[]) {
                if (wall.vertices) {
                    wall.vertices.forEach((vid: string) => affectedVertIds.add(vid));
                }
            }
        }

        // Modified/removed vertices
        Object.keys(patch.vertices ?? {}).forEach((vid: string) => affectedVertIds.add(vid));
        patch.removed?.vertices?.forEach((vid: string) => affectedVertIds.add(vid));

        // Find all lines that share those vertices (adjacent lines)
        for (const wall of Object.values(this.activeLayer.lines) as any[]) {
            if (wall.vertices?.some((vid: string) => affectedVertIds.has(vid))) {
                // Force-redraw this wall even if it wasn't in the patch
                this.queueRedrawWall(wall.id);
            }
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Selective render — called by applyPatch for only changed entities
    // ─────────────────────────────────────────────────────────────────────
    private renderChangedEntities(patch: PatchFloorPayload) {
        if (!this.pixiReady) return;

        if (patch.lines || patch.vertices || patch.removed?.lines || patch.removed?.vertices) {
            this.recomputeComponentCenters();
        }

        // Grid only if theme changed or resize
        if (this.dirtyGrid) { this.drawGrid(); this.dirtyGrid = false; }

        // Walls
        Object.keys(patch.lines ?? {}).forEach((id: string) => this.queueRedrawWall(id));
        patch.removed?.lines?.forEach((id: string) => this.destroyWall(id));

        // Holes (redraw parent wall when a hole is modified)
        Object.keys(patch.holes ?? {}).forEach((id: string) => {
            const h = this.activeLayer.holes[id];
            if (h && h.line) {
                this.queueRedrawWall(h.line);
            }
        });

        // Vertices (also redraw lines adjacent to moved vertices)
        Object.keys(patch.vertices ?? {}).forEach((id: string) => this.redrawVertex(id));
        patch.removed?.vertices?.forEach((id: string) => this.destroyVertex(id));

        // When vertices move, redraw areas whose polygons reference those vertices
        // (area data objects haven't changed, but their visual shape has)
        if (patch.vertices) {
            const changedVertIds = new Set(Object.keys(patch.vertices));
            for (const [areaId, area] of Object.entries<any>(this.activeLayer.areas)) {
                if (area.vertices?.some((vid: string) => changedVertIds.has(vid))) {
                    this.queueRedrawArea(areaId);
                }
            }
        }

        // Areas
        Object.keys(patch.areas ?? {}).forEach((id: string) => {
            this.queueRedrawArea(id);
            // Also redraw lines that belong to this area so their dimensions
            // can switch from single-green to dual blue/green now that the area exists.
            const area = this.activeLayer.areas[id];
            if (area?.vertices) {
                const areaVertSet = new Set(area.vertices);
                for (const [wid, wall] of Object.entries<any>(this.activeLayer.lines)) {
                    if (wall.vertices?.some((v: string) => areaVertSet.has(v))) {
                        this.queueRedrawWall(wid);
                    }
                }
            }
        });
        patch.removed?.areas?.forEach((id: string) => this.destroyArea(id));

        // External Areas
        Object.keys((patch as any).externalAreas ?? {}).forEach((id: string) => this.redrawExternalArea(id));
        (patch.removed as any)?.externalAreas?.forEach((id: string) => this.destroyExternalArea(id));

        if ('referenceFloor' in patch) {
            if (this.activeLayer?.externalAreas) {
                Object.keys(this.activeLayer.externalAreas).forEach((id: string) => {
                    this.redrawExternalArea(id);
                });
            }
        }

        // When vertices move, redraw external areas whose polygons reference those vertices
        if (patch.vertices) {
            const changedVertIds = new Set(Object.keys(patch.vertices));
            for (const [eaId, ea] of Object.entries<any>(this.activeLayer.externalAreas || {})) {
                if (ea.vertices?.some((vid: string) => changedVertIds.has(vid))) {
                    this.redrawExternalArea(eaId);
                }
            }
        }

        // Redraw walls that used to belong to removed areas so their isInSelectedArea
        // flag is re-evaluated (now false, since the area no longer exists in activeLayer)
        // and the green selection highlight is cleared.
        const affectedWalls: Set<string> = (patch as any)._wallsAffectedByRemovedAreas ?? new Set();
        affectedWalls.forEach((wid: string) => this.queueRedrawWall(wid));


        // Items
        Object.keys(patch.items ?? {}).forEach((id: string) => this.redrawItem(id));
        patch.removed?.items?.forEach((id: string) => this.destroyItem(id));

        // Structures
        Object.keys(patch.structures ?? {}).forEach((id: string) => this.redrawStructure(id));
        patch.removed?.structures?.forEach((id: string) => this.destroyStructure(id));

        // ── CRITICAL FIX: Do NOT call renderOverlay() + app.render() here. ──
        // applyPatch is called multiple times in rapid succession (vertex add,
        // wall add/split, area recompute) within the same event-loop tick.
        // Each call was triggering renderOverlay → flushRenderQueue → app.render(),
        // causing 3-5 rapid render() calls on the OffscreenCanvas. This overwhelms
        // Chrome's compositor and causes the canvas to go permanently blank.
        //
        // Instead, just queue the redraws and schedule a single rAF render.
        // FORCE_RENDER (sent after COMMIT_WALL) provides immediate rendering
        // for the wall-commit flow specifically.
        this.scheduleProcessQueue();
    }

    // ── Camera Studio Overlay Methods ─────────────────────────────────────────

    enterCameraStudio(): void {
        this._cameraStudioActive = true;
        if (this._cameraStudioGfx) this._cameraStudioGfx.visible = true;
        if (this.pixiReady && this.app) {
            this.renderOverlay();
            this.app.render();
        }
    }

    exitCameraStudio(): void {
        this._cameraStudioActive = false;
        this._cameraPathData = null;
        if (this._cameraStudioGfx) {
            this._cameraStudioGfx.clear();
            this._cameraStudioGfx.visible = false;
        }
        if (this.pixiReady && this.app) {
            this.renderOverlay();
            this.app.render();
        }
    }

    updateCameraPath(payload: CameraPathUpdatePayload): void {
        this._cameraPathData = payload;
        if (this.pixiReady && this.app) {
            this.renderCameraStudioOverlay();
            this.app.render();
        }
    }

    /** Fast-path indicator update during playback — only updates camera
     *  position/rotation/fov without rebuilding the full path overlay. */
    updateCameraIndicator(payload: { cameraPosition: { x: number; y: number }; cameraRotation: number; cameraFov: number; cameraHeight: number }): void {
        if (!this._cameraPathData) return;
        this._cameraPathData.cameraPosition = payload.cameraPosition;
        this._cameraPathData.cameraRotation = payload.cameraRotation;
        this._cameraPathData.cameraFov = payload.cameraFov;
        this._cameraPathData.cameraHeight = payload.cameraHeight;
        if (this.pixiReady && this.app) {
            this.renderCameraStudioOverlay();
            this.app.render();
        }
    }

    private renderCameraStudioOverlay(): void {
        if (!this._cameraStudioGfx || !this._cameraStudioActive) return;
        this._cameraStudioGfx.clear();

        // Reset all text labels each frame
        this._camStartHText.visible = false;
        this._camEndHText.visible = false;

        const data = this._cameraPathData;
        if (!data) return;

        const z = this.ui.zoom;
        const lineW = 2.5 / z;
        const handleRadius = 6 / z;
        const TEAL = 0x1E8F82;

        // ── Draw committed lens paths ─────────────────────────────────────
        for (const lens of data.lenses) {
            const color = parseInt(lens.color.replace('#', ''), 16) || TEAL;
            const pts = lens.points;
            if (pts.length < 1) continue;

            if (lens.type === 'STRAIGHT' && pts.length >= 2) {
                this._cameraStudioGfx.moveTo(pts[0].x, pts[0].y);
                this._cameraStudioGfx.lineTo(pts[1].x, pts[1].y);
                this._cameraStudioGfx.stroke({ color, width: lineW, alpha: 0.9 });
            } else if (lens.type === 'CURVED' && pts.length >= 3) {
                // pts[1] is the curve midpoint, not the bezier control point.
                // Apply the same transform as interpolateLensSegment so the
                // visual path matches the interpolated camera position:
                //   realCP = 2 * midpoint - 0.5 * start - 0.5 * end
                const rcpX = 2 * pts[1].x - 0.5 * pts[0].x - 0.5 * pts[2].x;
                const rcpY = 2 * pts[1].y - 0.5 * pts[0].y - 0.5 * pts[2].y;
                this._cameraStudioGfx.moveTo(pts[0].x, pts[0].y);
                this._cameraStudioGfx.quadraticCurveTo(rcpX, rcpY, pts[2].x, pts[2].y);
                this._cameraStudioGfx.stroke({ color, width: lineW, alpha: 0.9 });
                // Draw control point handle line
                this._cameraStudioGfx.moveTo(pts[0].x, pts[0].y);
                this._cameraStudioGfx.lineTo(pts[1].x, pts[1].y);
                this._cameraStudioGfx.lineTo(pts[2].x, pts[2].y);
                this._cameraStudioGfx.stroke({ color, width: 0.8 / z, alpha: 0.35 });
            } else if (lens.type === 'VERTICAL' && pts.length >= 1) {
                // Vertical: single point with circle indicator
                const cx = pts[0].x, cy = pts[0].y;
                this._cameraStudioGfx.circle(cx, cy, handleRadius * 2);
                this._cameraStudioGfx.stroke({ color, width: lineW, alpha: 0.8 });
                this._cameraStudioGfx.circle(cx, cy, 3 / z);
                this._cameraStudioGfx.fill({ color, alpha: 1 });
            }

            // Draw handle circles at each point
            for (const pt of pts) {
                const fillColor = lens.selected ? 0xFFFFFF : color;
                const strokeColor = lens.selected ? color : 0xFFFFFF;
                this._cameraStudioGfx.circle(pt.x, pt.y, handleRadius);
                this._cameraStudioGfx.fill({ color: fillColor, alpha: 1 });
                this._cameraStudioGfx.circle(pt.x, pt.y, handleRadius);
                this._cameraStudioGfx.stroke({ color: strokeColor, width: 1.5 / z, alpha: 1 });
            }

            // Draw dashed selection bounding box for selected lens
            if (lens.selected && pts.length >= 1) {
                const pad = 12 / z;
                let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                for (const pt of pts) {
                    if (pt.x < minX) minX = pt.x;
                    if (pt.y < minY) minY = pt.y;
                    if (pt.x > maxX) maxX = pt.x;
                    if (pt.y > maxY) maxY = pt.y;
                }
                minX -= pad; minY -= pad; maxX += pad; maxY += pad;

                // Draw dashed rectangle
                const dashLen = 6 / z;
                const gapLen = 4 / z;
                const strokeW = 1.5 / z;
                const sides = [
                    [minX, minY, maxX, minY], // top
                    [maxX, minY, maxX, maxY], // right
                    [maxX, maxY, minX, maxY], // bottom
                    [minX, maxY, minX, minY], // left
                ];
                for (const [x1, y1, x2, y2] of sides) {
                    const dx = x2 - x1;
                    const dy = y2 - y1;
                    const len = Math.sqrt(dx * dx + dy * dy);
                    const ux = dx / len;
                    const uy = dy / len;
                    let d = 0;
                    let drawing = true;
                    while (d < len) {
                        const seg = drawing ? dashLen : gapLen;
                        const end = Math.min(d + seg, len);
                        if (drawing) {
                            this._cameraStudioGfx.moveTo(x1 + ux * d, y1 + uy * d);
                            this._cameraStudioGfx.lineTo(x1 + ux * end, y1 + uy * end);
                            this._cameraStudioGfx.stroke({ color, width: strokeW, alpha: 0.5 });
                        }
                        d = end;
                        drawing = !drawing;
                    }
                }

                // Height labels for selected straight/curved lenses
                if ((lens.type === 'STRAIGHT' || lens.type === 'CURVED') && pts.length >= 2) {
                    const startH = lens.startHeight ?? 0.80;
                    const endH = lens.endHeight ?? 0.80;
                    const labelW = 52 / z;
                    const labelH = 16 / z;
                    const labelR = 4 / z;
                    // Start height badge
                    this._cameraStudioGfx.roundRect(
                        pts[0].x - labelW / 2, pts[0].y - pad - labelH - 2 / z,
                        labelW, labelH, labelR
                    );
                    this._cameraStudioGfx.fill({ color, alpha: 0.9 });
                    // End height badge
                    this._cameraStudioGfx.roundRect(
                        pts[pts.length - 1].x - labelW / 2, pts[pts.length - 1].y + pad + 2 / z,
                        labelW, labelH, labelR
                    );
                    this._cameraStudioGfx.fill({ color, alpha: 0.9 });

                    // Height text labels
                    this._camStartHText.visible = true;
                    this._camStartHText.text = `H: ${startH.toFixed(2)}m`;
                    this._camStartHText.style.fontSize = 9 / z;
                    this._camStartHText.position.set(
                        pts[0].x,
                        pts[0].y - pad - 2 / z - labelH / 2,
                    );

                    this._camEndHText.visible = true;
                    this._camEndHText.text = `H: ${endH.toFixed(2)}m`;
                    this._camEndHText.style.fontSize = 9 / z;
                    this._camEndHText.position.set(
                        pts[pts.length - 1].x,
                        pts[pts.length - 1].y + pad + 2 / z + labelH / 2,
                    );
                }
            }
        }

        // ── Draw draft path (being authored) ─────────────────────────────
        this._camHeightLabel.visible = false;
        this._camAngleLabel.visible = false;
        // Note: do NOT reset _camStartHText / _camEndHText here —
        // they were already positioned above for the selected lens's
        // height badges. They get reset at the top of this method.

        if (data.draftPoints && data.draftPoints.length > 0 && data.draftMode) {
            const draftColor = data.draftMode === 'STRAIGHT' ? 0x3b82f6
                : data.draftMode === 'CURVED' ? 0x14b8a6
                    : 0xE91E63;
            const dPts = data.draftPoints;
            const g = this._cameraStudioGfx;
            const EYE_HEIGHT = 0.80;
            const DEFAULT_FOV = 50;

            // Camera position is always the first draft point
            const camPos = dPts[0];
            // Look-at target is the last point (or same as camera if only 1 point)
            const lookAt = dPts.length >= 2 ? dPts[dPts.length - 1] : null;
            const rot = lookAt ? Math.atan2(lookAt.y - camPos.y, lookAt.x - camPos.x) : 0;

            // ── 1. FOV cone with arc (matching walkthrough SVG) ──────
            const halfFov = (DEFAULT_FOV * Math.PI / 180) / 2;
            const coneLen = 50 / z;
            g.moveTo(camPos.x, camPos.y);
            g.lineTo(camPos.x + Math.cos(rot - halfFov) * coneLen, camPos.y + Math.sin(rot - halfFov) * coneLen);
            const arcSteps = 16;
            for (let i = 1; i <= arcSteps; i++) {
                const t = i / arcSteps;
                const angle = rot - halfFov + t * (2 * halfFov);
                g.lineTo(camPos.x + Math.cos(angle) * coneLen, camPos.y + Math.sin(angle) * coneLen);
            }
            g.closePath();
            g.fill({ color: 0x000000, alpha: 0.4 });

            // ── 2. Draft path guide lines ──────────────────────────────
            if (dPts.length >= 2) {
                // White shadow
                g.moveTo(dPts[0].x, dPts[0].y);
                if (data.draftMode === 'CURVED' && dPts.length >= 3) {
                    // dPts: [start, end, midpoint] — transform midpoint to real bezier CP
                    const drcpX = 2 * dPts[2].x - 0.5 * dPts[0].x - 0.5 * dPts[1].x;
                    const drcpY = 2 * dPts[2].y - 0.5 * dPts[0].y - 0.5 * dPts[1].y;
                    g.quadraticCurveTo(drcpX, drcpY, dPts[1].x, dPts[1].y);
                } else {
                    g.lineTo(dPts[1].x, dPts[1].y);
                }
                g.stroke({ color: 0xFFFFFF, width: 6 / z, alpha: 0.6 });

                // Dashed colored guide line
                if (data.draftMode === 'CURVED' && dPts.length >= 3) {
                    // Use same realControl transform for dashed bezier segments
                    const drcpX = 2 * dPts[2].x - 0.5 * dPts[0].x - 0.5 * dPts[1].x;
                    const drcpY = 2 * dPts[2].y - 0.5 * dPts[0].y - 0.5 * dPts[1].y;
                    const steps = 30;
                    for (let i = 0; i < steps; i++) {
                        if (i % 2 !== 0) continue;
                        const t1 = i / steps;
                        const t2 = (i + 1) / steps;
                        const x1 = (1 - t1) * (1 - t1) * dPts[0].x + 2 * (1 - t1) * t1 * drcpX + t1 * t1 * dPts[1].x;
                        const y1 = (1 - t1) * (1 - t1) * dPts[0].y + 2 * (1 - t1) * t1 * drcpY + t1 * t1 * dPts[1].y;
                        const x2 = (1 - t2) * (1 - t2) * dPts[0].x + 2 * (1 - t2) * t2 * drcpX + t2 * t2 * dPts[1].x;
                        const y2 = (1 - t2) * (1 - t2) * dPts[0].y + 2 * (1 - t2) * t2 * drcpY + t2 * t2 * dPts[1].y;
                        g.moveTo(x1, y1);
                        g.lineTo(x2, y2);
                        g.stroke({ color: draftColor, width: 2 / z, alpha: 0.9 });
                    }
                    // Control point guide lines
                    g.moveTo(dPts[0].x, dPts[0].y);
                    g.lineTo(dPts[2].x, dPts[2].y);
                    g.stroke({ color: draftColor, width: 1 / z, alpha: 0.3 });
                    g.moveTo(dPts[2].x, dPts[2].y);
                    g.lineTo(dPts[1].x, dPts[1].y);
                    g.stroke({ color: draftColor, width: 1 / z, alpha: 0.3 });
                } else {
                    // Straight dashed line
                    const dx = dPts[1].x - dPts[0].x;
                    const dy = dPts[1].y - dPts[0].y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    const dashLen = 4 / z;
                    const segLen = dashLen * 2;
                    const numSegs = Math.max(1, Math.floor(dist / segLen));
                    const nx = dx / (dist || 1);
                    const ny = dy / (dist || 1);
                    for (let i = 0; i < numSegs; i++) {
                        const sx = dPts[0].x + nx * i * segLen;
                        const sy = dPts[0].y + ny * i * segLen;
                        const ex = dPts[0].x + nx * (i * segLen + dashLen);
                        const ey = dPts[0].y + ny * (i * segLen + dashLen);
                        g.moveTo(sx, sy);
                        g.lineTo(ex, ey);
                        g.stroke({ color: draftColor, width: 2 / z, alpha: 0.9 });
                    }
                }
            }

            // ── 3. Target anchor (teal circle + rotation triangles, matching walkthrough SVG) ──
            if (lookAt) {
                // Main circular knob at look-at point
                g.circle(lookAt.x, lookAt.y, 7 / z);
                g.fill({ color: TEAL, alpha: 1 });
                g.circle(lookAt.x, lookAt.y, 7 / z);
                g.stroke({ color: 0xFFFFFF, width: 1.5 / z, alpha: 1 });
                // Left/right rotation indicator triangles (perpendicular to camera→target)
                const perpA = rot + Math.PI / 2;
                const triDist = 12 / z;
                const triSize = 3 / z;
                // Left triangle
                const ltX = lookAt.x - Math.cos(perpA) * triDist;
                const ltY = lookAt.y - Math.sin(perpA) * triDist;
                g.moveTo(ltX - Math.cos(perpA) * triSize, ltY - Math.sin(perpA) * triSize);
                g.lineTo(ltX + Math.cos(rot) * triSize, ltY + Math.sin(rot) * triSize);
                g.lineTo(ltX - Math.cos(rot) * triSize, ltY - Math.sin(rot) * triSize);
                g.closePath();
                g.fill({ color: TEAL, alpha: 1 });
                g.moveTo(ltX - Math.cos(perpA) * triSize, ltY - Math.sin(perpA) * triSize);
                g.lineTo(ltX + Math.cos(rot) * triSize, ltY + Math.sin(rot) * triSize);
                g.lineTo(ltX - Math.cos(rot) * triSize, ltY - Math.sin(rot) * triSize);
                g.closePath();
                g.stroke({ color: 0xFFFFFF, width: 1 / z, alpha: 1 });
                // Right triangle
                const rtX = lookAt.x + Math.cos(perpA) * triDist;
                const rtY = lookAt.y + Math.sin(perpA) * triDist;
                g.moveTo(rtX + Math.cos(perpA) * triSize, rtY + Math.sin(perpA) * triSize);
                g.lineTo(rtX + Math.cos(rot) * triSize, rtY + Math.sin(rot) * triSize);
                g.lineTo(rtX - Math.cos(rot) * triSize, rtY - Math.sin(rot) * triSize);
                g.closePath();
                g.fill({ color: TEAL, alpha: 1 });
                g.moveTo(rtX + Math.cos(perpA) * triSize, rtY + Math.sin(perpA) * triSize);
                g.lineTo(rtX + Math.cos(rot) * triSize, rtY + Math.sin(rot) * triSize);
                g.lineTo(rtX - Math.cos(rot) * triSize, rtY - Math.sin(rot) * triSize);
                g.closePath();
                g.stroke({ color: 0xFFFFFF, width: 1 / z, alpha: 1 });
            }

            // ── 4. Camera body (matching walkthrough SVG: rect body + viewfinder + lens) ──
            const s = 1.2 / z;
            const bodyRot = rot - Math.PI / 2; // SVG points up, rotate to face direction
            const cosR = Math.cos(bodyRot);
            const sinR = Math.sin(bodyRot);
            const rp = (px: number, py: number) => ({
                x: camPos.x + (px * cosR - py * sinR) * s,
                y: camPos.y + (px * sinR + py * cosR) * s,
            });
            // Body rectangle
            const b0 = rp(-12, -6); const b1 = rp(12, -6);
            const b2 = rp(12, 10); const b3 = rp(-12, 10);
            g.moveTo(b0.x, b0.y); g.lineTo(b1.x, b1.y);
            g.lineTo(b2.x, b2.y); g.lineTo(b3.x, b3.y);
            g.closePath();
            g.fill({ color: 0x4B5563, alpha: 1 });
            // Viewfinder top
            const v0 = rp(-6, -10); const v1 = rp(6, -10);
            const v2 = rp(6, -6); const v3 = rp(-6, -6);
            g.moveTo(v0.x, v0.y); g.lineTo(v1.x, v1.y);
            g.lineTo(v2.x, v2.y); g.lineTo(v3.x, v3.y);
            g.closePath();
            g.fill({ color: 0x4B5563, alpha: 1 });
            // Dark lens area
            const la0 = rp(-4, -6); const la1 = rp(4, -6);
            const la2 = rp(4, -2); const la3 = rp(-4, -2);
            g.moveTo(la0.x, la0.y); g.lineTo(la1.x, la1.y);
            g.lineTo(la2.x, la2.y); g.lineTo(la3.x, la3.y);
            g.closePath();
            g.fill({ color: 0x374151, alpha: 1 });
            // Outer lens circle
            const lc = rp(0, 2);
            g.circle(lc.x, lc.y, 4 * s);
            g.fill({ color: 0x1F2937, alpha: 1 });
            // Inner lens circle
            g.circle(lc.x, lc.y, 2 * s);
            g.fill({ color: 0x9CA3AF, alpha: 1 });

            // ── 5. Height label (teal badge to the left of camera body) ──
            const hlW = 56 / z;
            const hlH = 18 / z;
            const hlX = camPos.x - 20 / z - hlW;
            const hlY = camPos.y - hlH / 2;
            g.roundRect(hlX, hlY, hlW, hlH, 4 / z);
            g.fill({ color: TEAL, alpha: 0.9 });
            this._camHeightLabel.visible = true;
            this._camHeightLabel.text = `H: ${EYE_HEIGHT.toFixed(2)}m`;
            this._camHeightLabel.position.set(hlX + hlW / 2, hlY + 1 / z);
            this._camHeightLabel.style.fontSize = 10 / z;

            // ── 6. Draft endpoint handles ─────────────────────────────
            for (let i = 0; i < dPts.length; i++) {
                const pt = dPts[i];
                if (i === 0) continue; // camera dot already drawn above
                const r = 5 / z;
                g.circle(pt.x, pt.y, r + 1 / z);
                g.fill({ color: 0x000000, alpha: 0.15 });
                g.circle(pt.x, pt.y, r);
                g.fill({ color: 0xFFFFFF, alpha: 1 });
                g.circle(pt.x, pt.y, r);
                g.stroke({ color: draftColor, width: 2 / z, alpha: 1 });
            }
        }

        // ── Draw committed camera indicator (matching CameraOverlay2D.tsx walkthrough SVG) ──
        if (!data.draftMode && data.cameraPosition && data.cameraFov != null) {
            const camP = data.cameraPosition;
            const rot = data.cameraRotation ?? 0;
            const fovVal = data.cameraFov ?? 50;
            const g = this._cameraStudioGfx;

            // ── 1. FOV cone with arc (matches SVG path with A arc command) ──
            const halfFov = (fovVal * Math.PI / 180) / 2;
            const coneLen = 70 / z;
            const fovL = { x: camP.x + Math.cos(rot - halfFov) * coneLen, y: camP.y + Math.sin(rot - halfFov) * coneLen };
            // Draw cone: camera → left edge → arc along radius → right edge → close
            g.moveTo(camP.x, camP.y);
            g.lineTo(fovL.x, fovL.y);
            // Approximate the arc with line segments
            const arcSteps = 16;
            for (let i = 1; i <= arcSteps; i++) {
                const t = i / arcSteps;
                const angle = rot - halfFov + t * (2 * halfFov);
                g.lineTo(camP.x + Math.cos(angle) * coneLen, camP.y + Math.sin(angle) * coneLen);
            }
            g.closePath();
            g.fill({ color: 0x000000, alpha: 0.4 });

            // ── 2. Target anchor (teal circle + rotation triangles, matches SVG) ──
            const targetDist = coneLen; // target sits at end of cone
            const tgtX = camP.x + Math.cos(rot) * targetDist;
            const tgtY = camP.y + Math.sin(rot) * targetDist;
            // Main circular knob
            g.circle(tgtX, tgtY, 7 / z);
            g.fill({ color: TEAL, alpha: 1 });
            g.circle(tgtX, tgtY, 7 / z);
            g.stroke({ color: 0xFFFFFF, width: 1.5 / z, alpha: 1 });
            // Left/right rotation indicator triangles (perpendicular to camera direction)
            const perpAngle = rot + Math.PI / 2;
            const triDist = 12 / z;
            const triSize = 3 / z;
            // Left triangle
            const ltX = tgtX - Math.cos(perpAngle) * triDist;
            const ltY = tgtY - Math.sin(perpAngle) * triDist;
            g.moveTo(ltX - Math.cos(perpAngle) * triSize, ltY - Math.sin(perpAngle) * triSize);
            g.lineTo(ltX + Math.cos(rot) * triSize, ltY + Math.sin(rot) * triSize);
            g.lineTo(ltX - Math.cos(rot) * triSize, ltY - Math.sin(rot) * triSize);
            g.closePath();
            g.fill({ color: TEAL, alpha: 1 });
            g.moveTo(ltX - Math.cos(perpAngle) * triSize, ltY - Math.sin(perpAngle) * triSize);
            g.lineTo(ltX + Math.cos(rot) * triSize, ltY + Math.sin(rot) * triSize);
            g.lineTo(ltX - Math.cos(rot) * triSize, ltY - Math.sin(rot) * triSize);
            g.closePath();
            g.stroke({ color: 0xFFFFFF, width: 1 / z, alpha: 1 });
            // Right triangle
            const rtX = tgtX + Math.cos(perpAngle) * triDist;
            const rtY = tgtY + Math.sin(perpAngle) * triDist;
            g.moveTo(rtX + Math.cos(perpAngle) * triSize, rtY + Math.sin(perpAngle) * triSize);
            g.lineTo(rtX + Math.cos(rot) * triSize, rtY + Math.sin(rot) * triSize);
            g.lineTo(rtX - Math.cos(rot) * triSize, rtY - Math.sin(rot) * triSize);
            g.closePath();
            g.fill({ color: TEAL, alpha: 1 });
            g.moveTo(rtX + Math.cos(perpAngle) * triSize, rtY + Math.sin(perpAngle) * triSize);
            g.lineTo(rtX + Math.cos(rot) * triSize, rtY + Math.sin(rot) * triSize);
            g.lineTo(rtX - Math.cos(rot) * triSize, rtY - Math.sin(rot) * triSize);
            g.closePath();
            g.stroke({ color: 0xFFFFFF, width: 1 / z, alpha: 1 });

            // ── 3. Camera body (matches SVG: rect body + viewfinder top + lens) ──
            // All coordinates are relative to camera center, rotated by (rot - PI/2)
            // because SVG viewBox has camera pointing "up" (negative Y) and we rotate
            // The SVG is 24x20 viewBox, centered at (12, 10). We scale it to fit ~24/z.
            const s = 1.2 / z; // scale factor
            const bodyRot = rot - Math.PI / 2; // SVG points up, we rotate to face direction
            const cosR = Math.cos(bodyRot);
            const sinR = Math.sin(bodyRot);
            // Helper: rotate a point (px,py) relative to camera center around bodyRot
            const rp = (px: number, py: number): { x: number; y: number } => ({
                x: camP.x + (px * cosR - py * sinR) * s,
                y: camP.y + (px * sinR + py * cosR) * s,
            });

            // Body rectangle: SVG rect y=4, width=24, height=16, rx=3 → centered: x=[-12,12], y=[-6,10]
            const b0 = rp(-12, -6); const b1 = rp(12, -6);
            const b2 = rp(12, 10); const b3 = rp(-12, 10);
            g.moveTo(b0.x, b0.y);
            g.lineTo(b1.x, b1.y);
            g.lineTo(b2.x, b2.y);
            g.lineTo(b3.x, b3.y);
            g.closePath();
            g.fill({ color: 0x4B5563, alpha: 1 });

            // Viewfinder top: SVG path x=[6,18] y=[0,4] → centered: x=[-6,6], y=[-10,-6]
            const v0 = rp(-6, -10); const v1 = rp(6, -10);
            const v2 = rp(6, -6); const v3 = rp(-6, -6);
            g.moveTo(v0.x, v0.y);
            g.lineTo(v1.x, v1.y);
            g.lineTo(v2.x, v2.y);
            g.lineTo(v3.x, v3.y);
            g.closePath();
            g.fill({ color: 0x4B5563, alpha: 1 });

            // Dark lens area: SVG rect x=8 y=4 width=8 height=6 → centered: x=[-4,4], y=[-6,0]
            const la0 = rp(-4, -6); const la1 = rp(4, -6);
            const la2 = rp(4, -2); const la3 = rp(-4, -2);
            g.moveTo(la0.x, la0.y);
            g.lineTo(la1.x, la1.y);
            g.lineTo(la2.x, la2.y);
            g.lineTo(la3.x, la3.y);
            g.closePath();
            g.fill({ color: 0x374151, alpha: 1 });

            // Outer lens circle: SVG circle cx=12 cy=12 r=4 → centered: (0, 2)
            const lensCenter = rp(0, 2);
            g.circle(lensCenter.x, lensCenter.y, 4 * s);
            g.fill({ color: 0x1F2937, alpha: 1 });
            // Inner lens circle: SVG circle cx=12 cy=12 r=2 → centered: (0, 2)
            g.circle(lensCenter.x, lensCenter.y, 2 * s);
            g.fill({ color: 0x9CA3AF, alpha: 1 });

            // ── 4. Height label (teal badge to the left of camera body) ──
            const camHeight = data.cameraHeight ?? 0.80;
            const hlW = 56 / z;
            const hlH = 18 / z;
            const hlX = camP.x - 20 / z - hlW;
            const hlY = camP.y - hlH / 2;
            g.roundRect(hlX, hlY, hlW, hlH, 4 / z);
            g.fill({ color: TEAL, alpha: 0.9 });
            this._camHeightLabel.visible = true;
            this._camHeightLabel.text = `H: ${camHeight.toFixed(2)}m`;
            this._camHeightLabel.position.set(hlX + hlW / 2, hlY + 1 / z);
            this._camHeightLabel.style.fontSize = 10 / z;
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Full render — used after init, resize, zoom, pan
    // ─────────────────────────────────────────────────────────────────────
    private renderAll() {
        if (!this.pixiReady) return;

        this.recomputeComponentCenters();

        this.drawGrid();
        this.dirtyGrid = false;
        this.drawReferenceFloor();

        // Sync pool with full layer state
        this.syncWallPool();
        this.syncAreaPool();
        this.syncExternalAreaPool();
        this.syncVertPool();
        this.syncItemPool();
        this.syncStructurePool();

        this.gridLinesDirty = true; // force redraw on full renderAll
        this.renderGridLinesLayer();
        this.renderOverlay();
    }

    /** Safety render — called from main thread after COMMIT_WALL to ensure
     *  the canvas is not left blank due to render-queue scheduling gaps. */
    public forceRender() {
        if (!this.pixiReady) return;
        this.flushRenderQueue();
        this.dirtyGrid = true;
        this.renderFrame();
    }

    // ─────────────────────────────────────────────────────────────────────
    // Pool sync helpers — full layer scan (only on renderAll)
    // ─────────────────────────────────────────────────────────────────────
    private syncWallPool() {
        const liveIds = new Set(Object.keys(this.activeLayer.lines));
        // Remove stale
        for (const id of this.wallPool.keys()) {
            if (!liveIds.has(id)) this.destroyWall(id);
        }
        // Add/update
        liveIds.forEach(id => this.queueRedrawWall(id));
    }

    private syncExternalAreaPool() {
        const liveIds = new Set(Object.keys(this.activeLayer.externalAreas || {}));
        for (const id of this.externalAreaPool.keys()) { if (!liveIds.has(id)) this.destroyExternalArea(id); }
        liveIds.forEach(id => this.redrawExternalArea(id));
    }

    private syncAreaPool() {
        const liveIds = new Set(Object.keys(this.activeLayer.areas));
        for (const id of this.areaPool.keys()) { if (!liveIds.has(id)) this.destroyArea(id); }
        // Clean up stale ceiling overlay entries not covered by destroyArea
        for (const id of this.ceilingOverlayPool.keys()) { if (!liveIds.has(id)) this.destroyCeilingOverlayArea(id); }
        liveIds.forEach(id => this.queueRedrawArea(id));
    }

    private syncVertPool() {
        const liveIds = new Set(Object.keys(this.activeLayer.vertices));
        for (const id of this.vertPool.keys()) { if (!liveIds.has(id)) this.destroyVertex(id); }
        liveIds.forEach(id => this.redrawVertex(id));
    }

    // Mounting type sort order: floor items first, ceiling items last
    private static MOUNT_SORT_ORDER: Record<string, number> = {
        'floor_mount': 0, 'general': 1, 'wall_mount': 2, 'ceiling_mount': 3
    };

    private syncItemPool() {
        const liveIds = new Set(Object.keys(this.activeLayer.items));
        for (const id of this.itemPool.keys()) { if (!liveIds.has(id)) this.destroyItem(id); }

        // Sort item IDs by mounting_type so rendering order is deterministic
        const sorted = [...liveIds].sort((a, b) => {
            const mtA = this.activeLayer.items[a]?.mounting_type ?? 'general';
            const mtB = this.activeLayer.items[b]?.mounting_type ?? 'general';
            return (EditorWorker.MOUNT_SORT_ORDER[mtA] ?? 1) - (EditorWorker.MOUNT_SORT_ORDER[mtB] ?? 1);
        });
        sorted.forEach(id => this.redrawItem(id));
    }

    private renderQueue = new Set<string>();
    private renderRaf: number | null = null;

    private queueRedrawWall(id: string) {
        this.renderQueue.add('wall:' + id);
    }
    private queueRedrawArea(id: string) {
        this.renderQueue.add('area:' + id);
    }

    private scheduleProcessQueue() {
        if (!this.pixiReady) return;
        if (this.renderRaf !== null) return;
        this.renderRaf = requestAnimationFrame(() => this.processRenderQueue());
        // Removed immediate flush block to allow queue to aggregate heavily during fast loads
    }

    /** Build a vertex→wallIds lookup (cached per frame via recomputeComponentCenters). */
    private getVertexWallMap(): Map<string, string[]> {
        // Reuse the map built by recomputeComponentCenters if available.
        // Build on demand otherwise (cheap — one pass over walls).
        if (this._vertexWallMap) return this._vertexWallMap;
        const m = new Map<string, string[]>();
        for (const w of Object.values<any>(this.activeLayer.lines)) {
            if (!w.vertices) continue;
            for (const vid of w.vertices) {
                let arr = m.get(vid);
                if (!arr) { arr = []; m.set(vid, arr); }
                arr.push(w.id);
            }
        }
        this._vertexWallMap = m;
        return m;
    }
    private _vertexWallMap: Map<string, string[]> | null = null;

    /** Expand the render queue so that every wall queued for redraw also
     *  pulls in all walls sharing a vertex with it.  This guarantees that
     *  junction fills from adjacent walls are always redrawn together,
     *  preventing stale-fill seams at corners. */
    private expandWallQueue() {
        const vMap = this.getVertexWallMap();
        const extraWalls: string[] = [];
        for (const taskId of this.renderQueue) {
            if (!taskId.startsWith('wall:')) continue;
            const wall = this.activeLayer.lines[taskId.slice(5)];
            if (!wall?.vertices) continue;
            for (const vid of wall.vertices) {
                const neighbors = vMap.get(vid);
                if (neighbors) for (const nId of neighbors) extraWalls.push(nId);
            }
        }
        for (const wId of extraWalls) this.renderQueue.add('wall:' + wId);
    }

    /** Expand a Set of wall IDs to include all walls sharing a vertex. */
    private expandWallSet(wallIds: Set<string>) {
        const vMap = this.getVertexWallMap();
        const extra: string[] = [];
        for (const wId of wallIds) {
            const wall = this.activeLayer.lines[wId];
            if (!wall?.vertices) continue;
            for (const vid of wall.vertices) {
                const neighbors = vMap.get(vid);
                if (neighbors) for (const nId of neighbors) extra.push(nId);
            }
        }
        for (const id of extra) wallIds.add(id);
    }

    private processRenderQueue() {
        this.renderRaf = null;
        if (!this.pixiReady) return;

        // Expand queue to include junction neighbors before processing
        this.expandWallQueue();

        const start = performance.now();
        let processed = 0;

        for (const taskId of this.renderQueue) {
            this.renderQueue.delete(taskId);

            if (taskId.startsWith('wall:')) this.redrawWall(taskId.slice(5));
            else if (taskId.startsWith('area:')) this.redrawArea(taskId.slice(5));

            processed++;
            // Bumped chunk limit to 500 walls/16ms to prevent 15 second load locks.
            // It will easily process 5,000 walls in ~10 frames (<200ms) and yield appropriately.
            if (processed > 500 && performance.now() - start > 16) {
                break;
            }
        }

        // Always render after processing — even if some items failed above.
        if (this.renderQueue.size > 0) {
            this.scheduleProcessQueue();
        }
        // Call renderOverlay() which also calls flushRenderQueue + app.render()
        // This keeps the overlay (snap guides, preview line, etc.) in sync.
        this.renderOverlay();
    }

    // ─────────────────────────────────────────────────────────────────────
    // Individual entity draw/destroy (pool-based)
    // ─────────────────────────────────────────────────────────────────────
    private redrawWall(id: string) {
        const wall = this.activeLayer.lines[id];
        if (!wall) return;

        let entry = this.wallPool.get(id);
        if (!entry) {
            const gfx = new Graphics();
            this.wallsC.addChild(gfx);
            entry = { gfx, label: null };
            this.wallPool.set(id, entry);
        }
        entry.gfx.clear();

        // Determine if this wall belongs to the currently selected area
        let isInSelectedArea = false;
        if (this.ui.selectedType === 'area' && this.ui.selectedId) {
            const selArea = this.activeLayer.areas[this.ui.selectedId];
            if (selArea?.vertices) {
                const areaVertSet = new Set(selArea.vertices);
                isInSelectedArea = wall.vertices?.every((v: string) => areaVertSet.has(v)) ?? false;
            }
        }

        drawWall2D(entry.gfx, {
            wall, vertices: this.activeLayer.vertices,
            allWalls: this.activeLayer.lines, joins: this.activeJoins,
            allHoles: this.activeLayer.holes,
            isSelected: this.ui.selectedId === id,
            isInSelectedArea,
            showDimensions: this.ui.showDimensions!,
            zoom: this.ui.zoom, unit: this.ui.unit as any,
            vertexWallCount: this.vertexWallCount,
        });

        if (this.ui.showDimensions) {
            if (!entry.label) {
                entry.label = makeDimensionLabel() as unknown as Container;
                this.dimLabelsC.addChild(entry.label);
            }
            const compCenter = this.componentCenters.get(wall.id);
            updateDimensionLabel(
                entry.label as any, wall, this.activeLayer.vertices, this.activeLayer.lines,
                this.activeLayer.areas, this.activeJoins, this.ui.zoom, this.ui.unit as any,
                this.ui.lineVisibility, compCenter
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

    private redrawExternalArea(id: string) {
        const ea = this.activeLayer.externalAreas?.[id];
        if (!ea) return;
        let entry = this.externalAreaPool.get(id);
        if (!entry) {
            const gfx = new Graphics();
            this.externalAreasC.addChild(gfx);
            entry = { gfx, label: null };
            this.externalAreaPool.set(id, entry);
        }
        entry.gfx.clear();
        const verts = (ea.vertices as string[]).map((vid: string) => this.activeLayer.vertices[vid]).filter(Boolean);
        if (verts.length < 3) return;
        const isSelected = this.ui.selectedId === id;
        const isPresentationMode = this.ui.editor2DMode === 'presentation';
        const hasTexture = !!ea.material?.mapUrl;
        // In Draw mode, when a texture is applied the material color is #ffffff (texture tint).
        // Use the default external area color instead so it doesn't appear white on canvas.
        const defaultEAColor = '#8B9A46';
        const colorHex = isPresentationMode
            ? ((ea.material?.color as string) || defaultEAColor)
            : (hasTexture ? defaultEAColor : ((ea.material?.color as string) || defaultEAColor));
        const color = parseInt(colorHex.replace('#', ''), 16);
        const z = this.ui.zoom;

        // ── Fill polygon ──
        const hasExistingTexture = !!entry.texContainer;
        const willLoadTexture = isPresentationMode && !!ea.material?.mapUrl;
        const fillAlpha = (hasExistingTexture || willLoadTexture) ? 0 : (isSelected ? 0.55 : 0.4);
        entry.gfx.beginPath();
        entry.gfx.moveTo(verts[0].x, verts[0].y);
        for (let i = 1; i < verts.length; i++) entry.gfx.lineTo(verts[i].x, verts[i].y);
        entry.gfx.closePath();
        entry.gfx.fill({ color, alpha: fillAlpha });
        entry.gfx.stroke({ color: isSelected ? 0x4CAF50 : 0x5F8A8B, width: (isSelected ? 3 : 1.5) / z });
        // Corner dots — small by default (looks like lines joined), highlighted on hover/selection
        const isHovered = this.hoveredExternalAreaId === id;
        for (const v of verts) {
            if (isSelected) {
                // Selected: prominent green dots
                entry.gfx.circle(v.x, v.y, 4 / z).fill({ color: 0x4CAF50 });
                entry.gfx.circle(v.x, v.y, 4 / z).stroke({ color: 0x4CAF50, width: 1.5 / z });
            } else if (isHovered) {
                // Hovered: subtle highlight dots
                entry.gfx.circle(v.x, v.y, 3 / z).fill({ color: 0x90caf9 });
                entry.gfx.circle(v.x, v.y, 3 / z).stroke({ color: 0x5F8A8B, width: 1 / z });
            }
            // When not hovered or selected: no dots drawn — lines look joined
        }

        // ── Presentation mode: load external area material texture ──────
        const rawEAMapUrl = ea.material?.mapUrl;
        if (isPresentationMode && rawEAMapUrl) {
            const url = getFullImageUrl(rawEAMapUrl);

            if (entry.__texUrl !== url) {
                if (entry.texContainer) {
                    entry.texContainer.destroy({ children: true });
                    entry.texContainer = null;
                }
                entry.__texUrl = url;

                let texturePromise: Promise<Texture>;
                const cached = this.textureCache.get(url);
                if (cached) {
                    texturePromise = cached instanceof Texture ? Promise.resolve(cached) : cached;
                } else {
                    const txId = 'ea_' + id + '_' + url;
                    texturePromise = new Promise<Texture>((resolve, reject) => {
                        this.pendingImages.set(txId, { url, resolve, reject });
                        self.postMessage({ type: 'LOAD_IMAGE_URL', payload: { id: txId, url } });
                    });
                    this.textureCache.set(url, texturePromise);
                }

                texturePromise.then((texture: Texture) => {
                    const currentEntry = this.externalAreaPool.get(id);
                    if (!currentEntry || currentEntry.__texUrl !== url) return;
                    if (this.ui.editor2DMode !== 'presentation') return;

                    const currentEA = this.activeLayer.externalAreas?.[id];
                    if (!currentEA) return;

                    const pts = (currentEA.vertices as string[])
                        .map((vid: string) => this.activeLayer.vertices[vid])
                        .filter(Boolean);
                    if (pts.length < 3) return;

                    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                    for (const p of pts) {
                        if (p.x < minX) minX = p.x;
                        if (p.y < minY) minY = p.y;
                        if (p.x > maxX) maxX = p.x;
                        if (p.y > maxY) maxY = p.y;
                    }
                    const bw = maxX - minX;
                    const bh = maxY - minY;
                    if (bw <= 0 || bh <= 0) return;

                    const maskGfx = new Graphics();
                    maskGfx.moveTo(pts[0].x, pts[0].y);
                    for (let i = 1; i < pts.length; i++) maskGfx.lineTo(pts[i].x, pts[i].y);
                    maskGfx.closePath();
                    maskGfx.fill({ color: 0xffffff });

                    const repeatX = currentEA.material?.repeatX ?? currentEA.material?.repeat?.[0] ?? 1000;
                    const repeatY = currentEA.material?.repeatY ?? currentEA.material?.repeat?.[1] ?? 1000;
                    const ts = new TilingSprite({
                        texture,
                        width: bw,
                        height: bh,
                        tileScale: { x: repeatX / texture.width, y: repeatY / texture.height },
                    });
                    ts.position.set(minX, minY);
                    ts.alpha = 0.85;

                    const texC = new Container();
                    texC.addChild(ts);
                    texC.mask = maskGfx;
                    texC.addChild(maskGfx);

                    const gfxIndex = this.externalAreasC.getChildIndex(currentEntry.gfx);
                    this.externalAreasC.addChildAt(texC, gfxIndex);
                    currentEntry.texContainer = texC;

                    // Redraw polygon with reduced alpha so texture shows through
                    currentEntry.gfx.clear();
                    currentEntry.gfx.beginPath();
                    currentEntry.gfx.moveTo(pts[0].x, pts[0].y);
                    for (let i = 1; i < pts.length; i++) currentEntry.gfx.lineTo(pts[i].x, pts[i].y);
                    currentEntry.gfx.closePath();
                    currentEntry.gfx.fill({ color: 0xffffff, alpha: 0.0 });
                    currentEntry.gfx.stroke({ color: isSelected ? 0x4CAF50 : 0x5F8A8B, width: (isSelected ? 3 : 1.5) / this.ui.zoom });

                    // Refresh paving once the texture is cached
                    {
                        const mat: any = currentEA.material;
                        const tileW = mat?.repeatX ?? mat?.repeat?.[0] ?? 1000;
                        const tileH = mat?.repeatY ?? mat?.repeat?.[1] ?? 1000;
                        this._updateAreaPaving(this.externalAreasC, currentEntry, pts, currentEA.paving, tileW, tileH, url, (currentEA.material as any)?.color);
                    }

                    this.scheduleRender(true);
                }).catch(() => { /* keep flat color fallback */ });
            } else if (entry.texContainer) {
                // URL unchanged but vertices or repeat values may have changed — update geometry
                const texC = entry.texContainer;
                const ts = texC.children[0] as TilingSprite;
                const maskGfx = texC.children[1] as Graphics;

                if (ts && maskGfx) {
                    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                    for (const v of verts) {
                        if (v.x < minX) minX = v.x;
                        if (v.y < minY) minY = v.y;
                        if (v.x > maxX) maxX = v.x;
                        if (v.y > maxY) maxY = v.y;
                    }
                    const bw = maxX - minX;
                    const bh = maxY - minY;

                    // Update TilingSprite position, size, and tile scale
                    ts.position.set(minX, minY);
                    ts.width = bw;
                    ts.height = bh;
                    const repeatX = ea.material?.repeatX ?? ea.material?.repeat?.[0] ?? 1000;
                    const repeatY = ea.material?.repeatY ?? ea.material?.repeat?.[1] ?? 1000;
                    ts.tileScale.set(repeatX / ts.texture.width, repeatY / ts.texture.height);

                    // Rebuild mask polygon
                    maskGfx.clear();
                    maskGfx.moveTo(verts[0].x, verts[0].y);
                    for (let i = 1; i < verts.length; i++) maskGfx.lineTo(verts[i].x, verts[i].y);
                    maskGfx.closePath();
                    maskGfx.fill({ color: 0xffffff });
                }
            }
        } else {
            if (entry.texContainer) {
                entry.texContainer.destroy({ children: true });
                entry.texContainer = null;
                entry.__texUrl = null;
            }
        }

        // ── Edge dimension labels (offset outward with leader lines) ──
        // Compute centroid for "outward" direction
        let cx = 0, cy = 0;
        for (const v of verts) { cx += v.x; cy += v.y; }
        cx /= verts.length; cy /= verts.length;

        const OFFSET = 300; // Fixed scene-space offset matching wall gap + half-thickness
        const dimGfx = entry.gfx; // draw dimensions onto the same Graphics

        // Zoom-based dimension hiding — same logic as walls
        const MIN_THRESHOLD_AT_LOW_ZOOM = 550;
        const isZoomTooSmall = z < 0.02;
        const dimThreshold = Math.max(0, MIN_THRESHOLD_AT_LOW_ZOOM * (1 - z));
        const showEdgeDimensions = this.ui.showDimensions && !isZoomTooSmall;

        for (let i = 0; i < verts.length; i++) {
            const p1 = verts[i];
            const p2 = verts[(i + 1) % verts.length];
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const distance = Math.hypot(dx, dy);
            if (distance < 1) continue;

            // Skip this edge's dimension graphics if zoom too small or edge too short
            if (!showEdgeDimensions || distance < dimThreshold) continue;

            // Perpendicular outward direction (away from centroid)
            const midX = (p1.x + p2.x) / 2;
            const midY = (p1.y + p2.y) / 2;
            const perpX = dy / distance;
            const perpY = -dx / distance;
            // Check if this perpendicular points outward (away from centroid)
            const toCenterX = cx - midX;
            const toCenterY = cy - midY;
            const dot = perpX * toCenterX + perpY * toCenterY;
            const sign = dot > 0 ? -1 : 1; // flip if pointing toward center

            const offX = perpX * OFFSET * sign;
            const offY = perpY * OFFSET * sign;

            // Leader lines (dashed) from edge vertices to offset dimension line
            const dim1X = p1.x + offX, dim1Y = p1.y + offY;
            const dim2X = p2.x + offX, dim2Y = p2.y + offY;

            // Dashed leader lines (drawn inline)
            const dashLen = 4 / z;
            const gapLen = 4 / z;
            for (const [ax, ay, bx, by] of [[p1.x, p1.y, dim1X, dim1Y], [p2.x, p2.y, dim2X, dim2Y]]) {
                const ldx = bx - ax, ldy = by - ay;
                const len = Math.hypot(ldx, ldy);
                if (len < 0.1) continue;
                const nx = ldx / len, ny = ldy / len;
                let t = 0;
                let draw = true;
                while (t < len) {
                    const step = draw ? dashLen : gapLen;
                    const end = Math.min(t + step, len);
                    if (draw) {
                        dimGfx.moveTo(ax + nx * t, ay + ny * t).lineTo(ax + nx * end, ay + ny * end)
                            .stroke({ color: 0x6B8E23, width: 0.8 / z, alpha: 0.6 });
                    }
                    t = end;
                    draw = !draw;
                }
            }

            // Dimension line with gap for label to prevent overlap
            const dimLabel = formatDimension(distance, this.ui.unit as any);
            const textWidth = dimLabel.length * 5.5 / z; // rough estimate for font size 11
            const halfGap = (textWidth + 8 / z) / 2;
            const lnx = dx / distance;
            const lny = dy / distance;
            const gapX = lnx * halfGap;
            const gapY = lny * halfGap;

            const midDimX = (dim1X + dim2X) / 2;
            const midDimY = (dim1Y + dim2Y) / 2;

            dimGfx.moveTo(dim1X, dim1Y).lineTo(midDimX - gapX, midDimY - gapY).stroke({ color: 0x999999, width: 1.2 / z, alpha: 0.9 });
            dimGfx.moveTo(midDimX + gapX, midDimY + gapY).lineTo(dim2X, dim2Y).stroke({ color: 0x999999, width: 1.2 / z, alpha: 0.9 });
        }

        // ── Center label: name + area value ──
        if (!entry.label) {
            const lbl = new Container();
            const txt = new Text({
                text: '',
                style: new TextStyle({
                    fontSize: 14 / z,
                    fill: 0xFFFFFF,
                    fontFamily: 'Inter, sans-serif',
                    align: 'center',
                    fontWeight: 'bold',
                }),
            });
            txt.alpha = 0.9;
            lbl.addChild(txt);
            this.externalAreasC.addChild(lbl);
            entry.label = lbl;
            if (this._previewMode) entry.label.visible = false;
        }

        // Compute area via Shoelace
        let rawArea = 0;
        for (let i = 0; i < verts.length; i++) {
            const j = (i + 1) % verts.length;
            rawArea += verts[i].x * verts[j].y;
            rawArea -= verts[j].x * verts[i].y;
        }
        const areaMm2 = Math.abs(rawArea / 2);
        const areaLabel = ea.properties?.label || 'Site Area';
        const areaText = formatArea(areaMm2, this.ui.unit as Unit);
        const nameLabel = entry.label.children[0] as Text;
        nameLabel.text = `${areaLabel}\n${areaText}`;
        nameLabel.position.set(cx, cy);
        nameLabel.anchor.set(0.5);
        // Update font size based on current zoom
        nameLabel.style.fontSize = 14 / z;

        // ── Per-edge dimension text labels ──
        // Draw these as separate Text objects parented to the label container
        // First, remove old edge labels (children after index 0)
        while (entry.label.children.length > 1) {
            entry.label.children[entry.label.children.length - 1].destroy();
        }
        if (showEdgeDimensions) {
            for (let i = 0; i < verts.length; i++) {
                const p1 = verts[i];
                const p2 = verts[(i + 1) % verts.length];
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const distance = Math.hypot(dx, dy);
                if (distance < 1 || distance < dimThreshold) continue;

                const midX = (p1.x + p2.x) / 2;
                const midY = (p1.y + p2.y) / 2;
                const perpX = dy / distance;
                const perpY = -dx / distance;
                const toCenterX = cx - midX;
                const toCenterY = cy - midY;
                const dot = perpX * toCenterX + perpY * toCenterY;
                const sign = dot > 0 ? -1 : 1;
                const offX = perpX * OFFSET * sign;
                const offY = perpY * OFFSET * sign;
                const textX = midX + offX;
                const textY = midY + offY;

                const dimLabel = formatDimension(distance, this.ui.unit as any);
                const edgeTxt = new Text({
                    text: dimLabel,
                    style: new TextStyle({
                        fontSize: 11 / z,
                        fill: 0x999999,
                        fontFamily: 'Inter, sans-serif',
                        align: 'center',
                    }),
                });
                edgeTxt.anchor.set(0.5);
                edgeTxt.position.set(textX, textY);
                // Rotate text to align with edge
                let angle = Math.atan2(dy, dx);
                if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI;
                edgeTxt.rotation = angle;
                // Store edge length for zoom-based visibility threshold checks
                (edgeTxt as any).edgeLength = distance;
                entry.label.addChild(edgeTxt);
            }
        }

        // ── Paving overlay (white grout lines over texture) ──────────────
        {
            const polyPts = ea.vertices
                .map((vid: string) => this.activeLayer.vertices[vid])
                .filter(Boolean) as Array<{ x: number; y: number }>;
            const mat: any = ea.material;
            const tileW = mat?.repeatX ?? mat?.repeat?.[0] ?? 1000;
            const tileH = mat?.repeatY ?? mat?.repeat?.[1] ?? 1000;
            const rawPaveUrl: string | undefined = mat?.map?.url ?? mat?.mapUrl;
            const mapUrl = rawPaveUrl ? getFullImageUrl(rawPaveUrl) : undefined;
            this._updateAreaPaving(this.externalAreasC, entry, polyPts, ea.paving, tileW, tileH, mapUrl, mat?.color);
        }
    }

    private destroyExternalArea(id: string) {
        const entry = this.externalAreaPool.get(id);
        if (!entry) return;
        entry.gfx.destroy();
        entry.label?.destroy();
        if (entry.texContainer) entry.texContainer.destroy({ children: true });
        if (entry.pavingContainer) entry.pavingContainer.destroy({ children: true });
        this.externalAreaPool.delete(id);
    }

    /**
     * Build (or refresh) the paving overlay for an area/external-area entry.
     * When a texture is loaded, renders each plank/tile as its own rotated
     * Sprite of the area's texture (matching the competitor's chevron/herringbone
     * look). Without a texture, falls back to thin dark grout strokes.
     */
    private _updateAreaPaving(
        parentContainer: Container,
        entry: AreaPoolEntry,
        polygonPts: Array<{ x: number; y: number }>,
        config: import('../../../core/models/Area').PavingConfig | undefined,
        tileW: number,
        tileH: number,
        textureUrl?: string | null,
        materialColor?: string,
    ): void {
        const effectivePattern = config?.pattern ?? 'none';
        const isPresentationMode = this.ui.editor2DMode === 'presentation';
        const pavingActive = isPresentationMode && effectivePattern !== 'none' && polygonPts.length >= 3;

        // Resolve gap settings (off by default for blended look)
        const gapMm = config?.gapMm ?? 0;
        const gapColorHex = config?.gapColorMode === 'material'
            ? (materialColor ?? '#000000')
            : (config?.gapColor ?? '#000000');
        const gapColor = parseInt(gapColorHex.replace('#', '').slice(0, 6), 16) || 0;

        // Restore the whole-area texture container if paving is off
        if (entry.texContainer) entry.texContainer.visible = !pavingActive;

        if (!pavingActive) {
            if (entry.pavingContainer) {
                entry.pavingContainer.destroy({ children: true });
                entry.pavingContainer = null;
                entry.__pavingKey = null;
            }
            return;
        }

        // Resolve a cached Texture synchronously (if available) — only then can we
        // do per-tile texture fills. Falls back to thin grout lines otherwise.
        let pavingTexture: Texture | null = null;
        if (textureUrl) {
            const cached = this.textureCache.get(textureUrl);
            if (cached instanceof Texture) pavingTexture = cached;
        }

        const vertSig = polygonPts.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join('|');
        const key = `${effectivePattern}|${tileW}|${tileH}|${textureUrl ?? ''}|${pavingTexture ? 'T' : 'L'}|${gapMm}|${gapColorHex}|${vertSig}`;
        if (entry.__pavingKey === key && entry.pavingContainer) return;

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of polygonPts) {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
        }
        if (maxX - minX <= 0 || maxY - minY <= 0) return;

        if (entry.pavingContainer) {
            entry.pavingContainer.destroy({ children: true });
            entry.pavingContainer = null;
        }

        const container = new Container();

        // Polygon mask shared by paving content
        const maskGfx = new Graphics();
        maskGfx.moveTo(polygonPts[0].x, polygonPts[0].y);
        for (let i = 1; i < polygonPts.length; i++) maskGfx.lineTo(polygonPts[i].x, polygonPts[i].y);
        maskGfx.closePath();
        maskGfx.fill({ color: 0xffffff });

        if (pavingTexture) {
            const tiles = getPavingTiles(effectivePattern, { minX, minY, maxX, maxY }, tileW, tileH);
            const extent = (tileW + tileH) * 2;
            for (const t of tiles) {
                const tileC = new Container();

                const ts = new TilingSprite({
                    texture: pavingTexture,
                    width: extent,
                    height: extent,
                    tileScale: { x: tileW / pavingTexture.width, y: tileH / pavingTexture.height },
                });
                ts.anchor.set(0.5);
                ts.position.set(t.cx, t.cy);
                ts.rotation = t.angle;
                tileC.addChild(ts);

                const tileMask = new Graphics();
                tileMask.moveTo(t.polygon[0].x, t.polygon[0].y);
                for (let i = 1; i < t.polygon.length; i++) {
                    tileMask.lineTo(t.polygon[i].x, t.polygon[i].y);
                }
                tileMask.closePath();
                tileMask.fill({ color: 0xffffff });

                tileC.mask = tileMask;
                tileC.addChild(tileMask);

                container.addChild(tileC);
            }
            // Grout strokes between tiles — width/color from PavingConfig. When gapMm is 0
            // we skip the stroke entirely so paving blends seamlessly with the texture.
            if (gapMm > 0) {
                const grout = new Graphics();
                for (const t of tiles) {
                    grout.moveTo(t.polygon[0].x, t.polygon[0].y);
                    for (let i = 1; i < t.polygon.length; i++) grout.lineTo(t.polygon[i].x, t.polygon[i].y);
                    grout.closePath();
                }
                grout.stroke({ color: gapColor, width: gapMm, alpha: 1 });
                container.addChild(grout);
            }
        } else {
            // Fallback: subtle grout lines until the texture loads
            const lines = getPavingLines(effectivePattern, { minX, minY, maxX, maxY }, tileW, tileH);
            if (lines.length > 0) {
                const lineGfx = new Graphics();
                for (const ln of lines) {
                    lineGfx.moveTo(ln.x1, ln.y1);
                    lineGfx.lineTo(ln.x2, ln.y2);
                }
                lineGfx.stroke({ color: 0xffffff, width: 6, alpha: 0.85 });
                container.addChild(lineGfx);
            }
        }

        container.mask = maskGfx;
        container.addChild(maskGfx);

        const gfxIndex = parentContainer.getChildIndex(entry.gfx);
        parentContainer.addChildAt(container, gfxIndex);

        entry.pavingContainer = container;
        entry.__pavingKey = key;
    }

    private redrawArea(id: string) {
        const area = this.activeLayer.areas[id];
        if (!area) return;

        let entry = this.areaPool.get(id);
        if (!entry) {
            const gfx = new Graphics();
            this.areasC.addChild(gfx);
            entry = { gfx, label: null, texContainer: null, __texUrl: null, customShapesContainer: null, __customShapesHash: null };
            this.areaPool.set(id, entry);
        }
        entry.gfx.clear();
        drawArea2D(entry.gfx, {
            area, vertices: this.activeLayer.vertices,
            lines: this.activeLayer.lines,
            isSelected: this.ui.selectedId === id, zoom: this.ui.zoom,
            editor2DMode: this.ui.editor2DMode,
            textureApplied: !!entry.texContainer,
            placementMode: this.ui.placementMode,
        });

        // ── Presentation mode: load floor material texture ──────────────
        const isPresentationMode = this.ui.editor2DMode === 'presentation';
        const rawMapUrl = area.floor_properties?.material?.mapUrl;
        const isFloorVisible = area.floor_properties?.isvisible ?? true;

        if (isPresentationMode && rawMapUrl && isFloorVisible) {
            const url = getFullImageUrl(rawMapUrl);

            // Only reload if the URL changed
            if (entry.__texUrl !== url) {
                // Clean up previous texture container
                if (entry.texContainer) {
                    entry.texContainer.destroy({ children: true });
                    entry.texContainer = null;
                }
                entry.__texUrl = url;

                // Load texture via the same pipeline used by items
                let texturePromise: Promise<Texture>;
                const cached = this.textureCache.get(url);
                if (cached) {
                    texturePromise = cached instanceof Texture ? Promise.resolve(cached) : cached;
                } else {
                    const txId = 'area_' + id + '_' + url;
                    texturePromise = new Promise<Texture>((resolve, reject) => {
                        this.pendingImages.set(txId, { url, resolve, reject });
                        self.postMessage({ type: 'LOAD_IMAGE_URL', payload: { id: txId, url } });
                    });
                    this.textureCache.set(url, texturePromise);
                }

                texturePromise.then((texture: Texture) => {
                    const currentEntry = this.areaPool.get(id);
                    if (!currentEntry || currentEntry.__texUrl !== url) return;
                    if (this.ui.editor2DMode !== 'presentation') return;

                    const currentArea = this.activeLayer.areas[id];
                    if (!currentArea) return;

                    const pts = currentArea.vertices
                        .map((vid: string) => this.activeLayer.vertices[vid])
                        .filter(Boolean);
                    if (pts.length < 3) return;

                    // Compute bounding box of the polygon
                    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                    for (const p of pts) {
                        if (p.x < minX) minX = p.x;
                        if (p.y < minY) minY = p.y;
                        if (p.x > maxX) maxX = p.x;
                        if (p.y > maxY) maxY = p.y;
                    }
                    const bw = maxX - minX;
                    const bh = maxY - minY;
                    if (bw <= 0 || bh <= 0) return;

                    // Create a mask from the polygon shape
                    const maskGfx = new Graphics();
                    maskGfx.moveTo(pts[0].x, pts[0].y);
                    for (let i = 1; i < pts.length; i++) maskGfx.lineTo(pts[i].x, pts[i].y);
                    maskGfx.closePath();
                    maskGfx.fill({ color: 0xffffff });

                    // Create tiling sprite for repeating texture
                    const repeatX = currentArea.floor_properties?.material?.repeatX ?? 1000;
                    const repeatY = currentArea.floor_properties?.material?.repeatY ?? 1000;
                    const ts = new TilingSprite({
                        texture,
                        width: bw,
                        height: bh,
                        tileScale: { x: repeatX / texture.width, y: repeatY / texture.height },
                    });
                    ts.position.set(minX, minY);
                    ts.alpha = 0.85;

                    const texC = new Container();
                    texC.addChild(ts);
                    texC.mask = maskGfx;
                    texC.addChild(maskGfx);

                    // Insert texture container just before the gfx (so gfx stroke renders on top)
                    const gfxIndex = this.areasC.getChildIndex(currentEntry.gfx);
                    this.areasC.addChildAt(texC, gfxIndex);
                    currentEntry.texContainer = texC;

                    // Make the flat color fill transparent since texture covers it
                    currentEntry.gfx.clear();
                    drawArea2D(currentEntry.gfx, {
                        area: currentArea,
                        vertices: this.activeLayer.vertices,
                        lines: this.activeLayer.lines,
                        isSelected: this.ui.selectedId === id,
                        zoom: this.ui.zoom,
                        editor2DMode: this.ui.editor2DMode,
                        textureApplied: true,
                        placementMode: this.ui.placementMode,
                    });

                    // Refresh paving now that the texture is cached as a Texture
                    {
                        const pavingCfg = currentArea.floor_properties?.paving;
                        const tileW = currentArea.floor_properties?.material?.repeatX ?? 1000;
                        const tileH = currentArea.floor_properties?.material?.repeatY ?? 1000;
                        this._updateAreaPaving(this.areasC, currentEntry, pts, pavingCfg, tileW, tileH, url, (currentArea.floor_properties?.material as any)?.color);
                    }

                    this.scheduleRender(true);
                }).catch(() => {
                    // Failed to load — keep the flat color fallback
                });
            } else if (entry.texContainer) {
                // URL unchanged but vertices or repeat values may have changed — update geometry
                const texC = entry.texContainer;
                const ts = texC.children[0] as TilingSprite;
                const maskGfx = texC.children[1] as Graphics;

                if (ts && maskGfx) {
                    const pts = area.vertices
                        .map((vid: string) => this.activeLayer.vertices[vid])
                        .filter(Boolean);
                    if (pts.length >= 3) {
                        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                        for (const p of pts) {
                            if (p.x < minX) minX = p.x;
                            if (p.y < minY) minY = p.y;
                            if (p.x > maxX) maxX = p.x;
                            if (p.y > maxY) maxY = p.y;
                        }
                        const bw = maxX - minX;
                        const bh = maxY - minY;

                        // Update TilingSprite position, size, and tile scale
                        ts.position.set(minX, minY);
                        ts.width = bw;
                        ts.height = bh;
                        const repeatX = area.floor_properties?.material?.repeatX ?? 1000;
                        const repeatY = area.floor_properties?.material?.repeatY ?? 1000;
                        ts.tileScale.set(repeatX / ts.texture.width, repeatY / ts.texture.height);

                        // Rebuild mask polygon
                        maskGfx.clear();
                        maskGfx.moveTo(pts[0].x, pts[0].y);
                        for (let i = 1; i < pts.length; i++) maskGfx.lineTo(pts[i].x, pts[i].y);
                        maskGfx.closePath();
                        maskGfx.fill({ color: 0xffffff });
                    }
                }
            }
        } else {
            // Not in presentation mode or no mapUrl — clean up texture if present
            if (entry.texContainer) {
                entry.texContainer.destroy({ children: true });
                entry.texContainer = null;
                entry.__texUrl = null;
            }
        }

        // ── Presentation mode: render custom shapes on floor ──────────────
        if (isPresentationMode && isFloorVisible && area.floor_properties?.customShapes && area.floor_properties.customShapes.length > 0) {
            // Generate a hash of custom shapes to detect changes (include mapUrl + paving so texture/paving changes trigger re-render)
            const shapesHash = area.floor_properties.customShapes.map((s: CustomShape) => `${s.id}:${s.points.length}:${s.material?.color}:${s.material?.mapUrl}:${s.paving?.pattern ?? 'none'}:${s.paving?.gapMm ?? 0}:${s.paving?.gapColor ?? ''}:${s.paving?.gapColorMode ?? ''}:${s.material?.repeatX ?? ''}:${s.material?.repeatY ?? ''}`).join('|');

            if (entry.__customShapesHash !== shapesHash) {
                // Clean up previous custom shapes container
                if (entry.customShapesContainer) {
                    entry.customShapesContainer.destroy({ children: true });
                    entry.customShapesContainer = null;
                }
                entry.__customShapesHash = shapesHash;

                // Render each custom shape
                const customShapesC = new Container();
                for (const shape of area.floor_properties.customShapes) {
                    if (shape.points.length < 3) continue;

                    const shapeMapUrl = shape.material?.mapUrl;

                    if (shapeMapUrl) {
                        // Texture rendering for custom shape (same TilingSprite + mask pattern)
                        const url = getFullImageUrl(shapeMapUrl);
                        let texturePromise: Promise<Texture>;
                        const cached = this.textureCache.get(url);
                        if (cached) {
                            texturePromise = cached instanceof Texture ? Promise.resolve(cached) : cached;
                        } else {
                            const txId = 'cshape_' + id + '_' + shape.id + '_' + url;
                            texturePromise = new Promise<Texture>((resolve, reject) => {
                                this.pendingImages.set(txId, { url, resolve, reject });
                                self.postMessage({ type: 'LOAD_IMAGE_URL', payload: { id: txId, url } });
                            });
                            this.textureCache.set(url, texturePromise);
                        }

                        // Capture shape data for async callback
                        const shapePoints = shape.points.slice();
                        const shapeColor = shape.material?.color ? parseInt(shape.material.color.replace('#', ''), 16) : 0x1a2a4a;
                        const shapePaving = shape.paving;
                        const shapeRepeatX = shape.material?.repeatX ?? 1000;
                        const shapeRepeatY = shape.material?.repeatY ?? 1000;
                        const shapeMatColor = shape.material?.color;
                        const areaId = id;
                        const parentContainer = customShapesC;

                        // Draw immediate color fallback
                        const fallbackGfx = new Graphics();
                        fallbackGfx.moveTo(shapePoints[0].x, shapePoints[0].y);
                        for (let i = 1; i < shapePoints.length; i++) fallbackGfx.lineTo(shapePoints[i].x, shapePoints[i].y);
                        fallbackGfx.closePath();
                        fallbackGfx.fill({ color: shapeColor, alpha: 0.65 });
                        parentContainer.addChild(fallbackGfx);

                        texturePromise.then((texture: Texture) => {
                            const currentEntry = this.areaPool.get(areaId);
                            if (!currentEntry || currentEntry.__customShapesHash !== shapesHash) return;
                            if (this.ui.editor2DMode !== 'presentation') return;

                            // Compute bounding box
                            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                            for (const p of shapePoints) {
                                if (p.x < minX) minX = p.x;
                                if (p.y < minY) minY = p.y;
                                if (p.x > maxX) maxX = p.x;
                                if (p.y > maxY) maxY = p.y;
                            }
                            const bw = maxX - minX;
                            const bh = maxY - minY;
                            if (bw <= 0 || bh <= 0) return;

                            // Create mask from shape polygon
                            const maskGfx = new Graphics();
                            maskGfx.moveTo(shapePoints[0].x, shapePoints[0].y);
                            for (let i = 1; i < shapePoints.length; i++) maskGfx.lineTo(shapePoints[i].x, shapePoints[i].y);
                            maskGfx.closePath();
                            maskGfx.fill({ color: 0xffffff });

                            const pavingActive = !!shapePaving && shapePaving.pattern !== 'none';
                            const texC = new Container();

                            if (pavingActive) {
                                // Per-tile rotated texture inside the shape polygon
                                const tiles = getPavingTiles(shapePaving!.pattern, { minX, minY, maxX, maxY }, shapeRepeatX, shapeRepeatY);
                                const extent = (shapeRepeatX + shapeRepeatY) * 2;
                                for (const t of tiles) {
                                    const tileC = new Container();
                                    const ts = new TilingSprite({
                                        texture,
                                        width: extent,
                                        height: extent,
                                        tileScale: { x: shapeRepeatX / texture.width, y: shapeRepeatY / texture.height },
                                    });
                                    ts.anchor.set(0.5);
                                    ts.position.set(t.cx, t.cy);
                                    ts.rotation = t.angle;
                                    tileC.addChild(ts);

                                    const tileMask = new Graphics();
                                    tileMask.moveTo(t.polygon[0].x, t.polygon[0].y);
                                    for (let i = 1; i < t.polygon.length; i++) tileMask.lineTo(t.polygon[i].x, t.polygon[i].y);
                                    tileMask.closePath();
                                    tileMask.fill({ color: 0xffffff });

                                    tileC.mask = tileMask;
                                    tileC.addChild(tileMask);
                                    texC.addChild(tileC);
                                }
                                const gapMm = shapePaving!.gapMm ?? 0;
                                if (gapMm > 0) {
                                    const gapColorHex = shapePaving!.gapColorMode === 'material'
                                        ? (shapeMatColor ?? '#000000')
                                        : (shapePaving!.gapColor ?? '#000000');
                                    const gapColor = parseInt(gapColorHex.replace('#', '').slice(0, 6), 16) || 0;
                                    const grout = new Graphics();
                                    for (const t of tiles) {
                                        grout.moveTo(t.polygon[0].x, t.polygon[0].y);
                                        for (let i = 1; i < t.polygon.length; i++) grout.lineTo(t.polygon[i].x, t.polygon[i].y);
                                        grout.closePath();
                                    }
                                    grout.stroke({ color: gapColor, width: gapMm, alpha: 1 });
                                    texC.addChild(grout);
                                }
                            } else {
                                // Plain tiling sprite covering the shape bbox
                                const ts = new TilingSprite({
                                    texture,
                                    width: bw,
                                    height: bh,
                                    tileScale: { x: shapeRepeatX / texture.width, y: shapeRepeatY / texture.height },
                                });
                                ts.position.set(minX, minY);
                                ts.alpha = 0.85;
                                texC.addChild(ts);
                            }

                            texC.mask = maskGfx;
                            texC.addChild(maskGfx);

                            // Replace the fallback color fill with textured version
                            const fallbackIdx = parentContainer.getChildIndex(fallbackGfx);
                            parentContainer.removeChildAt(fallbackIdx);
                            fallbackGfx.destroy();
                            parentContainer.addChildAt(texC, fallbackIdx);

                            this.scheduleRender(true);
                        }).catch(() => {
                            // Keep fallback color
                        });
                    } else {
                        // No texture — flat color fill
                        const shapeGfx = new Graphics();
                        shapeGfx.moveTo(shape.points[0].x, shape.points[0].y);
                        for (let i = 1; i < shape.points.length; i++) {
                            shapeGfx.lineTo(shape.points[i].x, shape.points[i].y);
                        }
                        shapeGfx.closePath();

                        const shapeColor = shape.material?.color ? parseInt(shape.material.color.replace('#', ''), 16) : 0x1a2a4a;
                        shapeGfx.fill({ color: shapeColor, alpha: 0.65 });
                        customShapesC.addChild(shapeGfx);
                    }
                }

                // Insert custom shapes container just after texture (or base area if no texture)
                if (entry.texContainer) {
                    const texIndex = this.areasC.getChildIndex(entry.texContainer);
                    this.areasC.addChildAt(customShapesC, texIndex + 1);
                } else {
                    const gfxIndex = this.areasC.getChildIndex(entry.gfx);
                    this.areasC.addChildAt(customShapesC, gfxIndex + 1);
                }

                entry.customShapesContainer = customShapesC;
                this.scheduleRender(true);
            }
        } else {
            // Not in presentation mode or no custom shapes — clean up
            if (entry.customShapesContainer) {
                entry.customShapesContainer.destroy({ children: true });
                entry.customShapesContainer = null;
                entry.__customShapesHash = null;
            }
        }

        if (!entry.label) {
            const lbl = makeAreaLabel(this.ui.zoom);
            this.areasC.addChild(lbl as any);
            entry.label = lbl as unknown as Container;
            if (this._previewMode) entry.label.visible = false;
        }
        updateAreaLabel(entry.label as any, area, this.activeLayer.vertices, this.activeLayer.lines, this.ui.areaVisibility, this.ui.unit as any, this.ui.zoom);

        // ── Paving overlay (white grout lines over texture) ──────────────
        {
            const polyPts = area.vertices
                .map((vid: string) => this.activeLayer.vertices[vid])
                .filter(Boolean) as Array<{ x: number; y: number }>;
            const tileW = area.floor_properties?.material?.repeatX ?? 1000;
            const tileH = area.floor_properties?.material?.repeatY ?? 1000;
            const pavingCfg = isFloorVisible ? area.floor_properties?.paving : undefined;
            const rawPaveUrl = area.floor_properties?.material?.map?.url ?? (area.floor_properties?.material as any)?.mapUrl;
            const mapUrl = rawPaveUrl ? getFullImageUrl(rawPaveUrl) : undefined;
            this._updateAreaPaving(this.areasC, entry, polyPts, pavingCfg, tileW, tileH, mapUrl, (area.floor_properties?.material as any)?.color);
        }

        // Keep ceiling overlay in sync if active
        if (this.ui.placementMode === 'CEILING') {
            this.redrawCeilingOverlayArea(id);
        }
    }

    private destroyArea(id: string) {
        const entry = this.areaPool.get(id);
        if (!entry) return;
        entry.gfx.destroy();
        entry.label?.destroy();
        if (entry.texContainer) entry.texContainer.destroy({ children: true });
        if (entry.customShapesContainer) entry.customShapesContainer.destroy({ children: true });
        if (entry.pavingContainer) entry.pavingContainer.destroy({ children: true });
        this.areaPool.delete(id);
        // Also clean up ceiling overlay for this area
        this.destroyCeilingOverlayArea(id);
    }

    // ─────────────────────────────────────────────────────────────────────
    // CEILING OVERLAY — semi-transparent white polygons over areas when
    // placementMode is CEILING. Mirrors the existing project's CeilingRenderer.
    // ─────────────────────────────────────────────────────────────────────

    /**
     * Sync the entire ceiling overlay: show/hide container and rebuild
     * overlay graphics for all current areas.
     */
    private syncCeilingOverlay() {
        const isCeiling = this.ui.placementMode === 'CEILING';
        const ceilingVisible = this.ui.visibilitySettings ? this.ui.visibilitySettings.ceiling : true;
        this.ceilingOverlayC.visible = isCeiling && ceilingVisible;

        if (isCeiling) {
            // Rebuild overlay for every area
            const areaIds = Object.keys(this.activeLayer.areas);
            // Remove stale overlays for areas that no longer exist
            for (const id of this.ceilingOverlayPool.keys()) {
                if (!this.activeLayer.areas[id]) {
                    this.destroyCeilingOverlayArea(id);
                }
            }
            for (const id of areaIds) {
                this.redrawCeilingOverlayArea(id);
            }
        }
        // When switching to FLOOR, container is just hidden — no need to
        // destroy children (they stay dormant and will be reused if user
        // switches back to CEILING).
    }

    /**
     * Draw or update the ceiling overlay polygon for a single area.
     */
    private redrawCeilingOverlayArea(id: string) {
        const area = this.activeLayer.areas[id];
        if (!area) return;

        const pts = area.vertices
            .map((vid: string) => this.activeLayer.vertices[vid])
            .filter(Boolean);
        if (pts.length < 3) return;

        let gfx = this.ceilingOverlayPool.get(id);
        if (!gfx) {
            gfx = new Graphics();
            this.ceilingOverlayC.addChild(gfx);
            this.ceilingOverlayPool.set(id, gfx);
        }
        gfx.clear();

        // Draw the polygon path
        gfx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
            gfx.lineTo(pts[i].x, pts[i].y);
        }
        gfx.closePath();

        gfx.fill({ color: CEILING_OVERLAY_FILL_COLOR, alpha: CEILING_OVERLAY_FILL_ALPHA });
        gfx.stroke({ color: CEILING_OVERLAY_STROKE_COLOR, width: CEILING_OVERLAY_STROKE_WIDTH });
    }

    /**
     * Remove the ceiling overlay graphic for a single area.
     */
    private destroyCeilingOverlayArea(id: string) {
        const gfx = this.ceilingOverlayPool.get(id);
        if (!gfx) return;
        gfx.destroy();
        this.ceilingOverlayPool.delete(id);
    }

    private redrawVertex(id: string) {
        const v = this.activeLayer.vertices[id];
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
            const selectedWall = this.activeLayer.lines[this.ui.selectedId];
            if (selectedWall?.vertices.includes(id)) {
                isWallSelected = true;
            }
        }

        const isHovered = this.ui.tool === 'wall' &&
            Math.hypot(this.mouse.x - v.x, this.mouse.y - v.y) < 24 / this.ui.zoom;

        // Keep hoveredVertIds in sync with vertices that are actually drawn as hovered.
        // renderChangedEntities calls redrawVertex outside the pointer-move loop, so without
        // this tracking those vertices would never be cleared by the cleanup loop when the
        // cursor moves away (causing them to stay highlighted indefinitely).
        if (isHovered) {
            this.hoveredVertIds.add(id);
        } else {
            this.hoveredVertIds.delete(id);
        }

        drawVertex2D(gfx, {
            v, zoom: this.ui.zoom,
            isSelected: this.ui.selectedId === id,
            isWallSelected,
            // Only mark as snap target when snap engine specifically locked onto THIS vertex
            isSnapTarget: this.mouse.snappedVertexId === id && !!this.mouse.snappedVertexId,
            isHovered,
        });
    }

    private destroyVertex(id: string) {
        const gfx = this.vertPool.get(id);
        if (!gfx) return;
        gfx.destroy();
        this.vertPool.delete(id);
    }

    private redrawItem(id: string) {
        const item = this.activeLayer.items[id];
        if (!item) return;

        const isCeilingMount = item.mounting_type === 'ceiling_mount';
        const targetContainer = isCeilingMount ? this.ceilingItemsC : this.itemsC;

        let container = this.itemPool.get(id);
        if (!container) {
            container = new Container();
            targetContainer.addChild(container);
            this.itemPool.set(id, container);
        } else if (container.parent !== targetContainer) {
            // Item mounting_type changed — move to the correct container
            container.parent?.removeChild(container);
            targetContainer.addChild(container);
        }
        // Clear children
        while (container.children.length > 0) container.removeChildAt(0);

        const w = Math.abs(item.properties?.width?.length ?? 1000);
        const d = Math.abs(item.properties?.depth?.length ?? 600);
        const selected = this.ui.selectedId === id;

        // Presentation mode handling
        if (this.ui.editor2DMode === 'presentation') {
            const urls: (string | null | undefined)[] = [
                (item as any).asset_urls?.SVG_URL,
                (item as any).asset_urls?.thumbnail_url,
            ];

            const rawUrl = urls.find(u => u && typeof u === 'string' && u.trim().length > 0) ?? null;

            if (rawUrl) {
                const url = getFullImageUrl(rawUrl);

                // Keep track of what we are loading so we don't reload endlessly or overwrite
                (container as any).__loadingUrl = url;

                // ── Fast path: texture already resolved in cache → render sprite synchronously ──
                const cached = this.textureCache.get(url);
                if (cached instanceof Texture) {
                    // Texture is already loaded — skip fallback entirely to avoid flicker on zoom
                    if (selected) {
                        const selOutline = new Graphics();
                        selOutline.roundRect(-w / 2, -d / 2, w, d, 8)
                            .stroke({ color: 0x24866b, width: 4, alignment: 0 });
                        container.addChild(selOutline);
                    }
                    const spr = new Sprite(cached);
                    spr.anchor.set(0.5);
                    spr.width = w;
                    spr.height = d;
                    container.addChild(spr);

                    container.position.set(item.x ?? 0, item.y ?? 0);
                    container.rotation = item.rotation ?? 0;
                    container.scale.set(item.flipX ? -1 : 1, item.flipZ ? -1 : 1);
                    return;
                }

                // ── Slow path: texture not yet loaded — show fallback while loading ──
                const fallbackGfx = new Graphics();
                fallbackGfx.roundRect(-w / 2, -d / 2, w, d, 8)
                    .fill({ color: selected ? 0xffffff : 0xe8f4f1, alpha: selected ? 0.9 : 0.8 })
                    .stroke({ color: selected ? 0x24866b : 0x24866b, width: selected ? 4 : 2, alignment: 0 });
                container.addChild(fallbackGfx);

                const fallbackLbl = new Text({
                    text: item.name || item.assetId || 'Item',
                    style: { fontSize: Math.max(12, w * 0.1), fill: 0x000000, fontFamily: 'Inter, sans-serif' }
                });
                fallbackLbl.anchor.set(0.5);
                container.addChild(fallbackLbl);

                // Async load via main thread proxy (supports SVGs + caches)
                let texturePromise: Promise<Texture>;

                if (cached) {
                    // It's an inflight Promise (not yet resolved)
                    texturePromise = cached;
                } else {
                    const txId = id + '_' + url;
                    texturePromise = new Promise<Texture>((resolve, reject) => {
                        this.pendingImages.set(txId, { url, resolve, reject });
                        self.postMessage({ type: 'LOAD_IMAGE_URL', payload: { id: txId, url } });
                    });
                    this.textureCache.set(url, texturePromise);
                }

                texturePromise.then((texture: Texture) => {
                    // Check if the container is still supposed to show this URL
                    if ((container as any).__loadingUrl !== url) return;
                    // Check if we are still in presentation mode
                    if (this.ui.editor2DMode !== 'presentation') return;

                    // Remove fallback
                    while (container.children.length > 0) container.removeChildAt(0);

                    // Re-add selected outline if applicable
                    if (selected) {
                        const selOutline = new Graphics();
                        selOutline.roundRect(-w / 2, -d / 2, w, d, 8)
                            .stroke({ color: 0x24866b, width: 4, alignment: 0 });
                        container.addChild(selOutline);
                    }

                    // Add Sprite
                    const spr = new Sprite(texture);
                    spr.anchor.set(0.5);
                    spr.width = w;
                    spr.height = d;
                    container.addChild(spr);

                    this.scheduleRender(true);
                }).catch((err) => {
                    console.error('[Worker] Presentation image load failed for', item.name, url, err?.message || err);
                    // Load failed; just leave the fallback we already drew above
                });

                container.position.set(item.x ?? 0, item.y ?? 0);
                container.rotation = item.rotation ?? 0;
                container.scale.set(item.flipX ? -1 : 1, item.flipZ ? -1 : 1);
                return;
            }
            // If no url, fall through to draw mode style, or a slightly different presentation fallback
        }

        // --- DRAW MODE (or fallback if presentation missing url) ---
        const gfx = new Graphics();
        gfx.roundRect(-w / 2, -d / 2, w, d, 8)
            .fill({
                color: selected ? 0xffffff : (this.ui.editor2DMode === 'presentation' ? 0xe8f4f1 : 0xa7d7c5),
                alpha: selected ? 0.9 : 0.8
            })
            .stroke({ color: selected ? 0x24866b : 0x24866b, width: selected ? 4 : 2, alignment: 0 });
        container.addChild(gfx);

        const label = new Text({
            text: item.name || item.assetId || 'Item',
            style: {
                fontSize: 14,
                fill: 0x000000,
                fontFamily: 'Inter, sans-serif',
                wordWrap: true,
                wordWrapWidth: w - 10,
                align: 'center'
            }
        });
        label.anchor.set(0.5);
        container.addChild(label);

        container.position.set(item.x ?? 0, item.y ?? 0);
        container.rotation = item.rotation ?? 0;
        container.scale.set(item.flipX ? -1 : 1, item.flipZ ? -1 : 1);
    }

    private destroyItem(id: string) {
        const c = this.itemPool.get(id);
        if (!c) return;
        c.destroy({ children: true });
        this.itemPool.delete(id);
    }

    // ─────────────────────────────────────────────────────────────────────
    // Structure rendering
    // ─────────────────────────────────────────────────────────────────────
    private redrawStructure(id: string) {
        const struct = this.activeLayer.structures[id];
        if (!struct) return;

        let container = this.structurePool.get(id);
        if (!container) {
            container = new Container();
            this.structuresC.addChild(container);
            this.structurePool.set(id, container);
        }
        while (container.children.length > 0) container.removeChildAt(0);

        const w = Math.abs(struct.properties?.width?.length ?? 500);
        const d = Math.abs(struct.properties?.depth?.length ?? 500);
        const selected = this.ui.selectedId === id;
        const sType = struct.structure_type || 'squarecolumn';

        const z = this.ui.zoom;
        // Use two Graphics layers so step lines are always on top of fills
        const gfxFill = new Graphics();
        const gfxLines = new Graphics();
        this.drawStructureShape(gfxFill, sType, w, d, selected, struct, gfxLines, z);
        container.addChild(gfxFill);
        container.addChild(gfxLines);

        // Add step count labels directly to structure container for staircases
        if (sType === 'staircase') {
            this.addStaircaseStepLabels(container, struct, w, d, z);
        }

        container.position.set(struct.x ?? 0, struct.y ?? 0);
        container.rotation = struct.rotation ?? 0;
        container.scale.set(struct.flipX ? -1 : 1, struct.flipZ ? -1 : 1);
    }

    /**
     * Add step count Text objects to the staircase container in local space.
     * Text inherits container transform (position, rotation, flip) automatically.
     * Counter-rotation keeps text readable regardless of staircase rotation.
     */
    private addStaircaseStepLabels(container: Container, struct: any, w: number, d: number, z: number) {
        const stairType = struct?.properties?.stair?.stair_type || 'straight';
        const flight1 = struct?.properties?.stair?.flights?.[0];
        const flight2 = struct?.properties?.stair?.flights?.[1];
        const isMultiFlight = ['l_shaped', 'u_shaped', 'winder'].includes(stairType);

        const f1Count = flight1?.step_count || 10;
        const f2Count = flight2?.step_count || 10;
        const stepCount = isMultiFlight ? (f1Count + f2Count) : f1Count;

        const treadDepth = (flight1?.tread_depth && flight1.tread_depth > 0) ? flight1.tread_depth : null;
        const effectiveD = treadDepth !== null ? stepCount * treadDepth : d;
        const stepDepth = effectiveD / stepCount;

        const turnDir = struct?.properties?.stair?.turn_direction || 'left';
        const turnSign = turnDir === 'left' ? 1 : -1;

        const f1Steps = isMultiFlight ? f1Count : stepCount;
        const f2Steps = isMultiFlight ? f2Count : 0;
        const f1D = f1Steps * stepDepth;
        const f2D = f2Steps * stepDepth;

        const structRot = struct.rotation ?? 0;
        const flipX = struct.flipX ? -1 : 1;
        const flipZ = struct.flipZ ? -1 : 1;

        const transformPt = (ox: number, oy: number, angle: number, px: number, py: number): [number, number] => {
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            return [ox + cos * px - sin * py, oy + sin * px + cos * py];
        };

        // Create a text label at a local-space position inside the container
        const addLabel = (lx: number, ly: number, localAngle: number, count: number) => {
            if (count <= 0) return;
            const fontSize = 14 / z;  // zoom-compensated size (in world units)
            const style = new TextStyle({
                fontSize: 64,
                fill: 0x555555,
                fontFamily: 'Nunito, sans-serif',
                fontWeight: 'bold',
            });
            const txt = new Text({ text: `${count}`, style });
            txt.anchor.set(0.5);
            txt.position.set(lx, ly);

            // Scale: base text is 64px, we want fontSize world-units
            const baseScale = fontSize / 64;
            // Counter-flip so text isn't mirrored
            txt.scale.set(baseScale * flipX, baseScale * flipZ);

            // Counter-rotate: undo container rotation + local flight angle, keep text readable
            let counterRot = -structRot - localAngle;
            while (counterRot > Math.PI / 2) counterRot -= Math.PI;
            while (counterRot < -Math.PI / 2) counterRot += Math.PI;
            txt.rotation = counterRot;

            container.addChild(txt);
        };

        if (stairType === 'straight') {
            addLabel(0, -effectiveD / 2 + f1D / 2, 0, f1Steps);
        } else if (stairType === 'l_shaped') {
            const customLanding = (flight1?.landing_length || 0);
            const landingLen = w + customLanding;
            addLabel(0, -effectiveD / 2 + f1D / 2, 0, f1Steps);
            const f2X = turnSign * w / 2;
            const f2Y = -effectiveD / 2 + f1D + landingLen - w / 2;
            const angle = turnSign * -Math.PI / 2;
            const [cx, cy] = transformPt(f2X, f2Y, angle, 0, f2D / 2);
            addLabel(cx, cy, angle, f2Steps);
        } else if (stairType === 'u_shaped') {
            const customLanding = (flight1?.landing_length || 0);
            const landingGap = customLanding;
            addLabel(0, -effectiveD / 2 + f1D / 2, 0, f1Steps);
            const f2X = turnSign * (w + landingGap);
            const f2Y = -effectiveD / 2 + f1D;
            const angle = Math.PI;
            const [cx, cy] = transformPt(f2X, f2Y, angle, 0, f2D / 2);
            addLabel(cx, cy, angle, f2Steps);
        } else if (stairType === 'winder') {
            addLabel(0, -effectiveD / 2 + f1D / 2, 0, f1Steps);
            const f2X = turnSign * w / 2;
            const f2Y = -effectiveD / 2 + f1D + w / 2;
            const angle = turnSign * -Math.PI / 2;
            const [cx, cy] = transformPt(f2X, f2Y, angle, 0, f2D / 2);
            addLabel(cx, cy, angle, f2Steps);
        } else if (stairType === 'custom') {
            const customDef = struct?.properties?.stair?.custom_stair;
            if (customDef && customDef.nodes && customDef.nodes.length > 0) {
                const result = customStairEngine.computeCustomStair(customDef);
                if (result && result.segments && result.segments.length > 0) {
                    for (const seg of result.segments) {
                        if (seg.type === 'flight') {
                            const flight = seg as ComputedFlight;
                            const renderAngle = flight.angle - Math.PI / 2;
                            const [cx, cy] = transformPt(flight.startX, flight.startY, renderAngle, 0, flight.run / 2);
                            addLabel(cx, cy, renderAngle, flight.stepCount);
                        }
                    }
                }
            }
        }
    }

    /**
     * Compute the local-space bounding box for a structure, accounting for
     * multi-flight staircases whose second flight extends beyond (w x d).
     * Returns { minX, minY, maxX, maxY } in the structure's local space.
     */
    private getStructureLocalBounds(struct: any): { minX: number; minY: number; maxX: number; maxY: number } {
        const w = Math.abs(struct.properties?.width?.length ?? 500);
        const d = Math.abs(struct.properties?.depth?.length ?? 500);
        const sType = struct.structure_type || 'squarecolumn';

        if (sType !== 'staircase') {
            return { minX: -w / 2, minY: -d / 2, maxX: w / 2, maxY: d / 2 };
        }

        const stairType = struct.properties?.stair?.stair_type || 'straight';
        const flight1 = struct.properties?.stair?.flights?.[0];
        const flight2 = struct.properties?.stair?.flights?.[1];
        const isMultiFlight = ['l_shaped', 'u_shaped', 'winder'].includes(stairType);

        const f1Count = flight1?.step_count || 10;
        const f2Count = flight2?.step_count || 10;
        const stepCount = isMultiFlight ? (f1Count + f2Count) : f1Count;

        const treadDepth = (flight1?.tread_depth && flight1.tread_depth > 0) ? flight1.tread_depth : null;
        const effectiveD = treadDepth !== null ? stepCount * treadDepth : d;
        const stepDepth = effectiveD / stepCount;

        const turnDir = struct.properties?.stair?.turn_direction || 'left';
        const turnSign = turnDir === 'left' ? 1 : -1;

        const f1Steps = isMultiFlight ? f1Count : stepCount;
        const f2Steps = isMultiFlight ? f2Count : 0;
        const f1D = f1Steps * stepDepth;
        const f2D = f2Steps * stepDepth;

        // Start with flight 1 bounds
        let minX = -w / 2, maxX = w / 2;
        let minY = -effectiveD / 2, maxY = -effectiveD / 2 + f1D;

        if (stairType === 'straight') {
            maxY = effectiveD / 2;
        } else if (stairType === 'l_shaped') {
            const customLanding = flight1?.landing_length || 0;
            const landingLen = w + customLanding;
            // Landing extends flight 1 bottom
            maxY = -effectiveD / 2 + f1D + landingLen;

            // Flight 2 is rotated 90 degrees at the side
            const f2X = turnSign * w / 2;
            const f2Y = -effectiveD / 2 + f1D + landingLen - w / 2;
            const angle = turnSign * -Math.PI / 2;
            // Compute rotated flight 2 corners
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const f2corners = [
                { x: f2X + cos * (-w / 2) - sin * 0, y: f2Y + sin * (-w / 2) + cos * 0 },
                { x: f2X + cos * (w / 2) - sin * 0, y: f2Y + sin * (w / 2) + cos * 0 },
                { x: f2X + cos * (w / 2) - sin * f2D, y: f2Y + sin * (w / 2) + cos * f2D },
                { x: f2X + cos * (-w / 2) - sin * f2D, y: f2Y + sin * (-w / 2) + cos * f2D },
            ];
            for (const c of f2corners) {
                minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
                minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
            }
        } else if (stairType === 'u_shaped') {
            const customLanding = flight1?.landing_length || 0;
            const landingLen = w;
            const landingGap = customLanding;
            const landingWidth = w * 2 + landingGap;
            // Landing
            const landingX = turnSign === 1 ? -w / 2 : -w / 2 - w - landingGap;
            minX = Math.min(minX, landingX);
            maxX = Math.max(maxX, landingX + landingWidth);
            maxY = Math.max(maxY, -effectiveD / 2 + f1D + landingLen);

            // Flight 2 (rotated 180 degrees)
            const f2X = turnSign * (w + landingGap);
            const f2Y = -effectiveD / 2 + f1D;
            // 180 deg rotation: corners offset from origin
            const f2corners = [
                { x: f2X + w / 2, y: f2Y }, { x: f2X - w / 2, y: f2Y },
                { x: f2X - w / 2, y: f2Y - f2D }, { x: f2X + w / 2, y: f2Y - f2D },
            ];
            for (const c of f2corners) {
                minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
                minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
            }
        } else if (stairType === 'winder') {
            const landingLen = w;
            maxY = Math.max(maxY, -effectiveD / 2 + f1D + landingLen);

            // Flight 2 same as l_shaped
            const f2X = turnSign * w / 2;
            const f2Y = -effectiveD / 2 + f1D + w / 2;
            const angle = turnSign * -Math.PI / 2;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const f2corners = [
                { x: f2X + cos * (-w / 2) - sin * 0, y: f2Y + sin * (-w / 2) + cos * 0 },
                { x: f2X + cos * (w / 2) - sin * 0, y: f2Y + sin * (w / 2) + cos * 0 },
                { x: f2X + cos * (w / 2) - sin * f2D, y: f2Y + sin * (w / 2) + cos * f2D },
                { x: f2X + cos * (-w / 2) - sin * f2D, y: f2Y + sin * (-w / 2) + cos * f2D },
            ];
            for (const c of f2corners) {
                minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
                minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
            }
        } else if (stairType === 'custom') {
            const customDef = struct.properties?.stair?.custom_stair;
            if (customDef && customDef.nodes && customDef.nodes.length > 0) {
                let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
                for (const n of customDef.nodes) {
                    pMinX = Math.min(pMinX, n.x);
                    pMaxX = Math.max(pMaxX, n.x);
                    pMinY = Math.min(pMinY, n.y);
                    pMaxY = Math.max(pMaxY, n.y);
                }
                const halfW = (customDef.stairWidth || w) / 2;
                minX = pMinX - halfW;
                maxX = pMaxX + halfW;
                minY = pMinY - halfW;
                maxY = pMaxY + halfW;
            } else {
                maxY = effectiveD / 2;
            }
        } else {
            maxY = effectiveD / 2;
        }

        return { minX, minY, maxX, maxY };
    }

    private drawStructureShape(gfx: Graphics, sType: string, w: number, d: number, selected: boolean, struct?: any, stepGfx?: Graphics, zoom: number = 1) {
        const z = zoom;
        const strokeColor = selected ? 0x00a1ff : 0x000000;
        const strokeWidth = (selected ? 2 : 1) / z;
        // Use a separate Graphics for step/detail lines so they render on top of fills
        const lineGfx = stepGfx || gfx;

        switch (sType) {
            case 'circlecolumn': {
                const radius = w / 2;
                gfx.circle(0, 0, radius)
                    .fill({ color: selected ? 0x00a1ff : 0x585959, alpha: selected ? 0.4 : 1 })
                    .stroke({ color: strokeColor, width: strokeWidth, alignment: 0 });
                break;
            }
            case 'beam': {
                gfx.rect(-w / 2, -d / 2, w, d)
                    .fill({ color: 0x474747, alpha: 0.1 })
                    .stroke({ color: strokeColor, width: strokeWidth, alignment: 0 });
                const dashLen = 5 / z;
                const gap = 5 / z;
                for (let x = -w / 2; x < w / 2; x += dashLen + gap) {
                    const endX = Math.min(x + dashLen, w / 2);
                    lineGfx.moveTo(x, -d / 2).lineTo(endX, -d / 2)
                        .stroke({ color: strokeColor, width: 0.5 / z });
                    lineGfx.moveTo(x, d / 2).lineTo(endX, d / 2)
                        .stroke({ color: strokeColor, width: 0.5 / z });
                }
                break;
            }
            case 'sunshade': {
                gfx.rect(-w / 2, -d / 2, w, d)
                    .fill({ color: 0xd0d0d0, alpha: 0.25 })
                    .stroke({ color: strokeColor, width: strokeWidth, alignment: 0 });
                // Hatch lines for canopy appearance
                const hatchSpacing = 12 / z;
                for (let hx = -w / 2 + hatchSpacing; hx < w / 2; hx += hatchSpacing) {
                    lineGfx.moveTo(hx, -d / 2).lineTo(hx, d / 2)
                        .stroke({ color: selected ? 0x00a1ff : 0x999999, width: 0.5 / z });
                }
                // Center line
                lineGfx.moveTo(-w / 2, 0).lineTo(w / 2, 0)
                    .stroke({ color: selected ? 0x00a1ff : 0x888888, width: 0.8 / z });
                break;
            }
            case 'flooropening': {
                gfx.rect(-w / 2, -d / 2, w, d)
                    .fill({ color: 0xffffff, alpha: 0.2 })
                    .stroke({ color: selected ? 0x00a1ff : 0x333333, width: strokeWidth, alignment: 0 });
                lineGfx.moveTo(-w / 2, -d / 2).lineTo(w / 2, d / 2)
                    .stroke({ color: selected ? 0x00a1ff : 0x333333, width: 1 / z });
                lineGfx.moveTo(w / 2, -d / 2).lineTo(-w / 2, d / 2)
                    .stroke({ color: selected ? 0x00a1ff : 0x333333, width: 1 / z });
                break;
            }
            case 'niche': {
                gfx.rect(-w / 2, -d / 2, w, d)
                    .fill({ color: selected ? 0x00a1ff : 0xb4b4b4, alpha: selected ? 0.2 : 0.3 })
                    .stroke({ color: selected ? 0x00a1ff : 0x888888, width: strokeWidth, alignment: 0 });
                break;
            }
            case 'staircase': {
                const stairType = struct?.properties?.stair?.stair_type || 'straight';
                const flight1 = struct?.properties?.stair?.flights?.[0];
                const flight2 = struct?.properties?.stair?.flights?.[1];
                const isMultiFlight = ['l_shaped', 'u_shaped', 'winder'].includes(stairType);

                const f1Count = flight1?.step_count || 10;
                const f2Count = flight2?.step_count || 10;
                const stepCount = isMultiFlight ? (f1Count + f2Count) : f1Count;

                const treadDepth = (flight1?.tread_depth && flight1.tread_depth > 0) ? flight1.tread_depth : null;
                const effectiveD = treadDepth !== null ? stepCount * treadDepth : d;
                const stepDepth = effectiveD / stepCount;

                const turnDir = struct?.properties?.stair?.turn_direction || 'left';
                const turnSign = turnDir === 'left' ? 1 : -1;

                const f1Steps = isMultiFlight ? f1Count : stepCount;
                const f2Steps = isMultiFlight ? f2Count : 0;

                const f1D = f1Steps * stepDepth;
                const f2D = f2Steps * stepDepth;

                const fillBase = 0xc8c8c8;
                const fillAlpha = 0.4;
                const fillLanding = 0xb4b4b4;
                const fillLandingAlpha = 0.5;
                const strkColor = selected ? 0x00a1ff : 0x333333;
                const stepStrokeW = 0.5 / z;

                // Draw step lines onto the separate lineGfx layer so they appear above fills
                const drawSteps = (numSteps: number, stepW: number, stepL: number, offsetX: number, offsetY: number) => {
                    for (let i = 1; i < numSteps; i++) {
                        const y = offsetY + (stepL / numSteps) * i;
                        lineGfx.moveTo(offsetX - stepW / 2, y).lineTo(offsetX + stepW / 2, y)
                            .stroke({ color: 0x666666, width: stepStrokeW });
                    }
                };

                // Helper: transform a point by rotation angle around an origin
                const transformPt = (ox: number, oy: number, angle: number, px: number, py: number): [number, number] => {
                    const cos = Math.cos(angle);
                    const sin = Math.sin(angle);
                    return [ox + cos * px - sin * py, oy + sin * px + cos * py];
                };

                // Helper: draw a rotated rectangle (fill on gfx) with steps (on lineGfx)
                const drawRotatedFlight = (ox: number, oy: number, angle: number, fw: number, fd: number, steps: number) => {
                    const [x0, y0] = transformPt(ox, oy, angle, -fw / 2, 0);
                    const [x1, y1] = transformPt(ox, oy, angle, fw / 2, 0);
                    const [x2, y2] = transformPt(ox, oy, angle, fw / 2, fd);
                    const [x3, y3] = transformPt(ox, oy, angle, -fw / 2, fd);
                    gfx.moveTo(x0, y0).lineTo(x1, y1).lineTo(x2, y2).lineTo(x3, y3).closePath()
                        .fill({ color: fillBase, alpha: fillAlpha })
                        .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });
                    // Step lines on separate layer
                    for (let i = 1; i < steps; i++) {
                        const sy = (fd / steps) * i;
                        const [sx0, sy0] = transformPt(ox, oy, angle, -fw / 2, sy);
                        const [sx1, sy1] = transformPt(ox, oy, angle, fw / 2, sy);
                        lineGfx.moveTo(sx0, sy0).lineTo(sx1, sy1)
                            .stroke({ color: 0x666666, width: stepStrokeW });
                    }
                };

                if (stairType === 'straight') {
                    gfx.rect(-w / 2, -effectiveD / 2, w, effectiveD)
                        .fill({ color: fillBase, alpha: fillAlpha })
                        .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });
                    drawSteps(f1Steps, w, effectiveD, 0, -effectiveD / 2);
                } else if (stairType === 'l_shaped') {
                    const customLanding = (flight1?.landing_length || 0);
                    const landingLen = w + customLanding;

                    // Flight 1
                    gfx.rect(-w / 2, -effectiveD / 2, w, f1D)
                        .fill({ color: fillBase, alpha: fillAlpha })
                        .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });
                    drawSteps(f1Steps, w, f1D, 0, -effectiveD / 2);

                    // Landing
                    gfx.rect(-w / 2, -effectiveD / 2 + f1D, w, landingLen)
                        .fill({ color: fillLanding, alpha: fillLandingAlpha })
                        .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });

                    // Flight 2 (rotated 90 degrees)
                    const f2X = turnSign * w / 2;
                    const f2Y = -effectiveD / 2 + f1D + landingLen - w / 2;
                    const angle = turnSign * -Math.PI / 2;
                    drawRotatedFlight(f2X, f2Y, angle, w, f2D, f2Steps);
                } else if (stairType === 'u_shaped') {
                    const customLanding = (flight1?.landing_length || 0);
                    const landingLen = w;
                    const landingGap = customLanding;
                    const landingWidth = w * 2 + landingGap;

                    // Flight 1
                    gfx.rect(-w / 2, -effectiveD / 2, w, f1D)
                        .fill({ color: fillBase, alpha: fillAlpha })
                        .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });
                    drawSteps(f1Steps, w, f1D, 0, -effectiveD / 2);

                    // Landing
                    const landingX = turnSign === 1 ? -w / 2 : -w / 2 - w - landingGap;
                    gfx.rect(landingX, -effectiveD / 2 + f1D, landingWidth, landingLen)
                        .fill({ color: fillLanding, alpha: fillLandingAlpha })
                        .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });

                    // Flight 2 (rotated 180 degrees - running back)
                    const f2X = turnSign * (w + landingGap);
                    const f2Y = -effectiveD / 2 + f1D;
                    drawRotatedFlight(f2X, f2Y, Math.PI, w, f2D, f2Steps);
                } else if (stairType === 'winder') {
                    const landingLen = w;

                    // Flight 1
                    gfx.rect(-w / 2, -effectiveD / 2, w, f1D)
                        .fill({ color: fillBase, alpha: fillAlpha })
                        .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });
                    drawSteps(f1Steps, w, f1D, 0, -effectiveD / 2);

                    // Landing with pie wedge diagonals
                    gfx.rect(-w / 2, -effectiveD / 2 + f1D, w, landingLen)
                        .fill({ color: fillLanding, alpha: fillLandingAlpha })
                        .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });
                    lineGfx.moveTo(-w / 2, -effectiveD / 2 + f1D).lineTo(w / 2, -effectiveD / 2 + f1D + w)
                        .stroke({ color: 0x888888, width: 0.5 / z });
                    lineGfx.moveTo(w / 2, -effectiveD / 2 + f1D).lineTo(-w / 2, -effectiveD / 2 + f1D + w)
                        .stroke({ color: 0x888888, width: 0.5 / z });

                    // Flight 2 (rotated 90 degrees)
                    const f2X = turnSign * w / 2;
                    const f2Y = -effectiveD / 2 + f1D + w / 2;
                    const angle = turnSign * -Math.PI / 2;
                    drawRotatedFlight(f2X, f2Y, angle, w, f2D, f2Steps);
                } else if (stairType === 'custom') {
                    const customDef = struct?.properties?.stair?.custom_stair;
                    if (customDef && customDef.nodes && customDef.nodes.length > 0) {
                        const result = customStairEngine.computeCustomStair(customDef);
                        if (result && result.segments && result.segments.length > 0) {
                            for (const seg of result.segments) {
                                if (seg.type === 'flight') {
                                    const flight = seg as ComputedFlight;
                                    const renderAngle = flight.angle - Math.PI / 2;
                                    drawRotatedFlight(flight.startX, flight.startY, renderAngle, flight.width, flight.run, flight.stepCount);
                                } else if (seg.type === 'landing') {
                                    const landing = seg as ComputedLanding;
                                    const renderAngle = landing.angle - Math.PI / 2;
                                    const hw = landing.width / 2;
                                    const hd = landing.depth / 2;
                                    const [x0, y0] = transformPt(landing.x, landing.y, renderAngle, -hw, -hd);
                                    const [x1, y1] = transformPt(landing.x, landing.y, renderAngle, hw, -hd);
                                    const [x2, y2] = transformPt(landing.x, landing.y, renderAngle, hw, hd);
                                    const [x3, y3] = transformPt(landing.x, landing.y, renderAngle, -hw, hd);
                                    gfx.moveTo(x0, y0).lineTo(x1, y1).lineTo(x2, y2).lineTo(x3, y3).closePath()
                                        .fill({ color: fillLanding, alpha: fillLandingAlpha })
                                        .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });
                                } else if (seg.type === 'winder') {
                                    const winder = seg as ComputedWinder;
                                    const renderAngle = winder.angle - Math.PI / 2;
                                    const hw = winder.width / 2;
                                    const hd = winder.depth / 2;
                                    const [x0, y0] = transformPt(winder.x, winder.y, renderAngle, -hw, -hd);
                                    const [x1, y1] = transformPt(winder.x, winder.y, renderAngle, hw, -hd);
                                    const [x2, y2] = transformPt(winder.x, winder.y, renderAngle, hw, hd);
                                    const [x3, y3] = transformPt(winder.x, winder.y, renderAngle, -hw, hd);
                                    gfx.moveTo(x0, y0).lineTo(x1, y1).lineTo(x2, y2).lineTo(x3, y3).closePath()
                                        .fill({ color: fillLanding, alpha: fillLandingAlpha })
                                        .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });
                                    lineGfx.moveTo(x0, y0).lineTo(x2, y2).stroke({ color: 0x888888, width: 0.5 / z });
                                    lineGfx.moveTo(x1, y1).lineTo(x3, y3).stroke({ color: 0x888888, width: 0.5 / z });
                                }
                            }
                        } else {
                            gfx.rect(-w / 2, -d / 2, w, d)
                                .fill({ color: 0xc8c8c8, alpha: 0.3 })
                                .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });
                        }

                        // Draw draggable nodes if selected
                        if (selected) {
                            for (let i = 0; i < customDef.nodes.length; i++) {
                                const node = customDef.nodes[i];
                                const r = 10 / z;
                                gfx.circle(node.x, node.y, r + 2/z).fill({ color: 0xffffff, alpha: 0.8 });
                                gfx.circle(node.x, node.y, r).fill({ color: 0x00a1ff, alpha: 1 })
                                    .stroke({ color: 0x000000, width: 1/z, alignment: 0 });
                            }
                        }
                    } else {
                        gfx.rect(-w / 2, -d / 2, w, d)
                            .fill({ color: 0xc8c8c8, alpha: 0.3 })
                            .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });
                    }
                } else {
                    gfx.rect(-w / 2, -d / 2, w, d)
                        .fill({ color: 0xc8c8c8, alpha: 0.3 })
                        .stroke({ color: strkColor, width: strokeWidth, alignment: 0 });
                }
                break;
            }
            case 'step': {
                gfx.rect(-w / 2, -d / 2, w, d)
                    .fill({ color: 0xdcdcdc, alpha: 0.3 })
                    .stroke({ color: selected ? 0x00a1ff : 0x333333, width: strokeWidth, alignment: 0 });
                const stepCount = struct?.properties?.stair?.flights?.[0]?.step_count || 5;
                const stepH = d / stepCount;
                for (let i = 1; i < stepCount; i++) {
                    const y = -d / 2 + i * stepH;
                    lineGfx.moveTo(-w / 2, y).lineTo(w / 2, y)
                        .stroke({ color: 0x555555, width: 0.5 / z });
                }
                break;
            }
            case 'ramp': {
                gfx.rect(-w / 2, -d / 2, w, d)
                    .fill({ color: 0xb4b4b4, alpha: 0.2 })
                    .stroke({ color: selected ? 0x00a1ff : 0x555555, width: strokeWidth, alignment: 0 });
                // Arrow triangle pointing down
                lineGfx.moveTo(0, d / 2)
                    .lineTo(-w / 4, d / 4)
                    .lineTo(w / 4, d / 4)
                    .closePath()
                    .fill({ color: 0x888888, alpha: 1 });
                break;
            }
            case 'falseceiling': {
                gfx.rect(-w / 2, -d / 2, w, d)
                    .fill({ color: 0xf0f0f0, alpha: 0.4 })
                    .stroke({ color: selected ? 0x00a1ff : 0xaaaaaa, width: strokeWidth, alignment: 0 });
                break;
            }
            case 'flue': {
                // Outer rectangle with solid fill
                gfx.rect(-w / 2, -d / 2, w, d)
                    .fill({ color: 0xD3D3D3, alpha: 1 })
                    .stroke({ color: selected ? 0x00a1ff : 0x333333, width: strokeWidth, alignment: 0 });
                // Inner rectangle outline (half size)
                lineGfx.rect(-w / 4, -d / 4, w / 2, d / 2)
                    .stroke({ color: 0x666666, width: 0.5 / z });
                break;
            }
            case 'partitionwall': {
                gfx.rect(-w / 2, -d / 2, w, d)
                    .fill({ color: selected ? 0x00a1ff : 0xEEEEEE, alpha: selected ? 0.3 : 1 })
                    .stroke({ color: selected ? 0x00a1ff : 0x333333, width: strokeWidth, alignment: 0 });
                break;
            }
            case 'baywindowsill': {
                gfx.rect(-w / 2, 0, w, d)
                    .fill({ color: 0xdcdcdc, alpha: 0.5 })
                    .stroke({ color: selected ? 0x00a1ff : 0x444444, width: strokeWidth, alignment: 0 });
                break;
            }
            default: {
                // squarecolumn and any unknown
                gfx.rect(-w / 2, -d / 2, w, d)
                    .fill({ color: selected ? 0x00a1ff : 0x585959, alpha: selected ? 0.4 : 1 })
                    .stroke({ color: strokeColor, width: strokeWidth, alignment: 0 });
                break;
            }
        }
    }

    private getStructureLabel(sType: string): string {
        switch (sType) {
            case 'squarecolumn': return 'Column';
            case 'circlecolumn': return 'Circle Col.';
            case 'beam': return 'Beam';
            case 'sunshade': return 'Sun Shade';
            case 'staircase': return 'Staircase';
            case 'step': return 'Steps';
            case 'ramp': return 'Ramp';
            case 'falseceiling': return 'False Ceiling';
            case 'flooropening': return 'Floor Opening';
            case 'flue': return 'Flue';
            case 'partitionwall': return 'Partition Wall';
            case 'niche': return 'Niche';
            case 'baywindowsill': return 'Bay Window Sill';
            default: return 'Structure';
        }
    }

    private destroyStructure(id: string) {
        const c = this.structurePool.get(id);
        if (!c) return;
        c.destroy({ children: true });
        this.structurePool.delete(id);
    }

    // ── Helper: draw a dashed line segment on a given Graphics target ──
    private drawDashedLine(
        x1: number, y1: number, x2: number, y2: number,
        dashLen: number, gapLen: number,
        color: number, width: number, alpha: number,
        target?: Graphics
    ) {
        const gfx = target ?? this.overlayGfx;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.1) return;
        const ux = dx / dist;
        const uy = dy / dist;
        const strokeStyle = { color, width, alpha }; // cached outside loop
        let t = 0;
        gfx.beginPath();
        while (t < dist) {
            const end = Math.min(t + dashLen, dist);
            gfx
                .moveTo(x1 + ux * t, y1 + uy * t)
                .lineTo(x1 + ux * end, y1 + uy * end);
            t = end + gapLen;
        }
        gfx.stroke(strokeStyle);
    }

    // ── Helper: clip an infinite line (origin + direction) to a viewport rect ──
    // Returns clipped { x1,y1, x2,y2 } or null if entirely outside.
    private clipLineToViewport(
        ox: number, oy: number, dx: number, dy: number,
        vl: number, vt: number, vr: number, vb: number
    ): { x1: number; y1: number; x2: number; y2: number } | null {
        let tMin = -1e8, tMax = 1e8;
        if (Math.abs(dx) > 0.0001) {
            const t1 = (vl - ox) / dx;
            const t2 = (vr - ox) / dx;
            tMin = Math.max(tMin, Math.min(t1, t2));
            tMax = Math.min(tMax, Math.max(t1, t2));
        } else if (ox < vl || ox > vr) {
            return null;
        }
        if (Math.abs(dy) > 0.0001) {
            const t1 = (vt - oy) / dy;
            const t2 = (vb - oy) / dy;
            tMin = Math.max(tMin, Math.min(t1, t2));
            tMax = Math.min(tMax, Math.max(t1, t2));
        } else if (oy < vt || oy > vb) {
            return null;
        }
        if (tMin > tMax) return null;
        return {
            x1: ox + dx * tMin, y1: oy + dy * tMin,
            x2: ox + dx * tMax, y2: oy + dy * tMax,
        };
    }

    private syncStructurePool() {
        const liveIds = new Set(Object.keys(this.activeLayer.structures || {}));
        for (const id of this.structurePool.keys()) { if (!liveIds.has(id)) this.destroyStructure(id); }
        liveIds.forEach(id => this.redrawStructure(id));
    }

    private updateStructurePreview(raw: { x: number; y: number }) {
        if (!this.previewStructure) {
            this.previewStructure = { ...this.ui.previewStructure } as any;
        }
        if (this.previewStructure && typeof this.previewStructure === 'object') {
            const transform = this.computeStructureSnap(raw.x, raw.y, this.previewStructure);

            this.previewStructure.x = transform.x;
            this.previewStructure.y = transform.y;
            this.previewStructure.rotation = transform.rotation;

            this.previewStructure.valid = transform.valid;

            if (!this.previewStructure.properties) this.previewStructure.properties = {};
            this.previewStructure.properties.altitude = { length: transform.altitude };
        }
        this.mouse.x = raw.x;
        this.mouse.y = raw.y;
    }

    /**
     * Snaps a structure to walls using miter‑corrected face geometry.
     * - **Corner snap priority**: Snaps to miter corner points within tight radius (columns only).
     * - **Strict Face snapping**: Locks to the inner or outer face of the closest wall centerline,
     *   offsetting the column boundary perfectly flush with zero wall penetration.
     * - **Side Detection Stability**: Employs normal-based side detection with a buffer zone (tolerance)
     *   to prevent flickering or jumping between sides during drag.
     * - **Sunshade**: Snapped using initial centerline/offset approach.
     */
    private computeStructureSnap(
        x: number,
        y: number,
        struct: any
    ): { x: number; y: number; rotation: number; altitude: number; valid: boolean } {
        const structureType = struct.structure_type || 'squarecolumn';
        const structDepth = Math.abs(struct.properties?.depth?.length ?? struct.depth ?? 500);

        // --------------------------------------------------------------------
        // 1. SUNSHADE INITIAL STATE APPROACH
        // --------------------------------------------------------------------
        if (structureType === 'sunshade') {
            const SNAP_RADIUS = 400;
            const nearbyWallIds = this.spatialIdx.wallsNear(x, y, SNAP_RADIUS);
            let closestWall: any = null;
            let minWallDist = Infinity;
            let snappedPt: { x: number; y: number } | null = null;

            for (const wid of nearbyWallIds) {
                const wall = this.activeLayer.lines[wid];
                if (!wall) continue;
                const snap = snapToWallLine({ x, y }, wall, this.activeLayer.vertices);
                if (snap) {
                    const dist = Math.hypot(x - snap.x, y - snap.y);
                    if (dist < minWallDist) {
                        minWallDist = dist;
                        closestWall = wall;
                        snappedPt = snap;
                    }
                }
            }

            if (closestWall && snappedPt) {
                const v0 = this.activeLayer.vertices[closestWall.vertices[0]];
                const v1 = this.activeLayer.vertices[closestWall.vertices[1]];
                const dx = v1.x - v0.x;
                const dy = v1.y - v0.y;
                const wallLen = Math.hypot(dx, dy);
                const ux = dx / wallLen;
                const uy = dy / wallLen;

                // Normal calculation (perpendicular to wall)
                const nx = -uy;
                const ny = ux;

                // Determine side of the wall cursor is on
                const dot = (x - snappedPt.x) * nx + (y - snappedPt.y) * ny;
                const side = dot >= 0 ? 1 : -1;

                // Apply strict orientation logic
                const adx = Math.abs(dx);
                const ady = Math.abs(dy);
                const wallAngle = Math.atan2(dy, dx);
                let finalRotation = struct.rotation || 0;

                if (adx > ady) {
                    // Horizontal wall (|dx| > |dy|) -> 0 or PI
                    finalRotation = (side === 1) ? 0 : Math.PI;
                } else if (ady > adx) {
                    // Vertical wall (|dy| > |dx|) -> 90 or 270
                    finalRotation = (side === 1) ? Math.PI / 2 : -Math.PI / 2;
                } else {
                    // Angled wall -> align exactly with wall angle
                    finalRotation = side === 1 ? wallAngle : wallAngle + Math.PI;
                }

                // Apply Normal Offset (avoid inside-wall issue)
                const getWallOffsets = (w: any) => {
                    const thickness = w.properties?.thickness?.length ?? 200;
                    const align = w.properties?.alignment ?? 'center';
                    const lineOffset = w.properties?.lineOffset ?? 0;
                    const baseLo = align === 'left' ? thickness : (align === 'right' ? 0 : thickness / 2);
                    const baseRo = align === 'left' ? 0 : (align === 'right' ? thickness : thickness / 2);
                    return { lo: baseLo + lineOffset, ro: baseRo - lineOffset };
                };
                const offsets = getWallOffsets(closestWall);
                const wallFaceOffset = side === 1 ? offsets.lo : offsets.ro;
                const OFFSET = wallFaceOffset + (structDepth / 2) + 2;

                const finalX = snappedPt.x + nx * side * OFFSET;
                const finalY = snappedPt.y + ny * side * OFFSET;

                // Sync altitude with underlying hole (door/window)
                let alt = 2090.928;
                const hole = this.findHoleAt(finalX, finalY);
                if (hole) {
                    const holeH = hole.properties?.height?.length ?? (hole.type === 'window' ? 1800 : 2090.928);
                    const holeAlt = hole.properties?.altitude?.length ?? (hole.type === 'window' ? 900 : 0);
                    const topEdge = holeAlt + holeH;
                    alt = (hole.type === 'window' || topEdge > 2400) ? 2700 : 2090.928;
                } else {
                    alt = 2090.928;
                }

                return { x: finalX, y: finalY, rotation: finalRotation, altitude: alt, valid: true };
            } else {
                // Allow sunshade placement anywhere, not just when a nearby wall is found.
                // Keep the current cursor position and orientation valid so the preview can render.
                return {
                    x,
                    y,
                    rotation: struct.rotation || 0,
                    altitude: struct.properties?.altitude?.length ?? struct.altitude ?? 2090.928,
                    valid: true
                };
            }
        }

        return computeStructureSnapHelper(x, y, struct, this.activeLayer, this.activeJoins, this.spatialIdx, this.dragState);
    }


    /** Find a hole (door/window) at the given scene coordinates by querying nearby walls. */
    private findHoleAt(x: number, y: number): any | null {
        const nearWalls = this.spatialIdx.wallsNear(x, y, 1000);
        let bestHole: any = null;
        let minTotalDist = Infinity;

        for (const wid of nearWalls) {
            const wall = this.activeLayer.lines[wid];
            if (!wall || !wall.holes) continue;
            const snap = snapToWallLine({ x, y }, wall, this.activeLayer.vertices);
            if (!snap) continue;

            // Check if point is reasonably close to the wall (within 500mm + half thickness)
            const distToWall = Math.hypot(x - snap.x, y - snap.y);
            const wallThickness = wall.properties?.thickness?.length ?? 200;
            if (distToWall > wallThickness / 2 + 500) continue;

            for (const hid of wall.holes) {
                const hole = this.activeLayer.holes[hid];
                if (!hole) continue;
                const holeW = hole.properties?.width?.length ?? (hole.type === 'door' ? 813 : 1120);
                const distAlong = Math.abs(snap.offset - hole.offset);
                const totalDist = Math.hypot(distAlong, distToWall);

                console.log(`[findHoleAt] Candidate ${hole.type} (${hid}): distAlong=${distAlong.toFixed(1)}, distToWall=${distToWall.toFixed(1)}, totalDist=${totalDist.toFixed(1)}, threshold=${(holeW * 0.75).toFixed(1)}`);

                // Use a more relaxed threshold for sunshades (allow 1.5x half-width = 0.75x full width)
                if (distAlong <= holeW * 0.75) {
                    if (totalDist < minTotalDist) {
                        minTotalDist = totalDist;
                        bestHole = hole;
                    }
                }
            }
        }

        if (bestHole) {
            console.log(`[SunShade] Selected: type="${bestHole.type}", id=${bestHole.id}, dist=${minTotalDist.toFixed(1)}mm`);
        }
        return bestHole;
    }

    // Helper: redraw all lines that share a given vertex (for drag repaints)
    // O(log n) — uses spatial index to find the small set of lines touching this vertex.
    private redrawWallsForVertex(vertId: string) {
        const v = this.activeLayer.vertices[vertId];
        if (!v) return;
        // Query a box around the vertex — any wall whose bbox overlaps is a candidate.
        // We use a generous radius (max wall thickness) to ensure we don't miss any.
        const r = 400; // px in scene-space; larger than any wall thickness
        const candidates = this.spatialIdx.wallsInBox(
            v.x - r, v.y - r, v.x + r, v.y + r, this.activeLayer);

        const redrawnWalls = new Set<string>();
        const neighborVerts = new Set<string>();

        // 1. Redraw walls directly connected to the moved vertex
        for (const wall of candidates) {
            if ((wall as any).vertices?.includes(vertId)) {
                this.redrawWall((wall as any).id);
                redrawnWalls.add((wall as any).id);
                // Collect the "other" vertex of each connected wall
                for (const vid of (wall as any).vertices) {
                    if (vid !== vertId) neighborVerts.add(vid);
                }
            }
        }

        // 2. Redraw walls at neighboring vertices — their miters depend on
        //    the direction of walls that just moved, so they need updating
        //    to prevent triangular gaps at corners.
        for (const nVid of neighborVerts) {
            const nv = this.activeLayer.vertices[nVid];
            if (!nv) continue;
            const nCandidates = this.spatialIdx.wallsInBox(
                nv.x - r, nv.y - r, nv.x + r, nv.y + r, this.activeLayer);
            for (const wall of nCandidates) {
                const wId = (wall as any).id;
                if (!redrawnWalls.has(wId) && (wall as any).vertices?.includes(nVid)) {
                    this.redrawWall(wId);
                    redrawnWalls.add(wId);
                }
            }
        }
    }

    // Helper: redraw areas that reference any of the given vertex IDs.
    // Called during vertex/line drag so floor/ceiling polygons track the move.
    private redrawAreasForVertices(vertIds: string[]) {
        const vertSet = new Set(vertIds);
        for (const [areaId, area] of Object.entries<any>(this.activeLayer.areas)) {
            if (area.vertices?.some((vid: string) => vertSet.has(vid))) {
                this.redrawArea(areaId);
            }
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
            gridSize: 500,
            panX: this.ui.panX,
            panY: this.ui.panY,
            zoom: this.ui.zoom,
            theme: this.ui.theme,
        });
    }

    // ─────────────────────────────────────────────────────────────────────
    // Grid Lines Layer — static placed grid lines, redrawn only when dirty
    // Viewport-clipped for performance. NOT redrawn on every mouse move.
    // ─────────────────────────────────────────────────────────────────────
    private renderGridLinesLayer() {
        if (!this.pixiReady || !this.gridLinesOverlayGfx) return;

        // Auto-detect state changes that require a redraw
        const toolActive = this.ui.tool === 'gridLine';
        if (
            this.ui.zoom !== this._lastGLZoom ||
            (toolActive ? 'gridLine' : '') !== this._lastGLTool ||
            this.gridLineSelectedId !== this._lastGLSelectedId ||
            this.gridLineHoveredId !== this._lastGLHoveredId ||
            this.gridLines.length !== this._lastGLCount ||
            this._glVersion !== this._lastGLVersion
        ) {
            this.gridLinesDirty = true;
        }

        if (!this.gridLinesDirty) return;
        this.gridLinesDirty = false;

        // Snapshot last-rendered state
        this._lastGLZoom = this.ui.zoom;
        this._lastGLTool = toolActive ? 'gridLine' : '';
        this._lastGLSelectedId = this.gridLineSelectedId;
        this._lastGLHoveredId = this.gridLineHoveredId;
        this._lastGLCount = this.gridLines.length;
        this._lastGLVersion = this._glVersion;

        const gfx = this.gridLinesOverlayGfx;
        gfx.clear();

        if (this.gridLines.length === 0) return;

        const z = this.ui.zoom;

        // Viewport bounds in scene-space (with generous padding)
        const pad = 200 / z; // extra padding so lines don't pop in at edges
        const viewLeft = -this.ui.panX / z - pad;
        const viewTop = -this.ui.panY / z - pad;
        const viewRight = viewLeft + this.app.renderer.width / z + pad * 2;
        const viewBottom = viewTop + this.app.renderer.height / z + pad * 2;

        for (const gl of this.gridLines) {
            if (!gl.visible) continue;
            const rad = gl.angle * (Math.PI / 180);
            const dx = Math.cos(rad);
            const dy = Math.sin(rad);

            const isSelected = gl.id === this.gridLineSelectedId;
            const isHovered = gl.id === this.gridLineHoveredId && !isSelected;
            const GL_GREEN = 0x2ECC71;
            const GL_DEFAULT = this.ui.theme === 'dark' ? 0x5DADE2 : 0x555555;
            const color = isSelected ? GL_GREEN : isHovered ? GL_GREEN : GL_DEFAULT;
            const width = (isSelected || isHovered) ? 3 / z : 1 / z;
            const alpha = isSelected ? 1 : isHovered ? 0.85 : 0.7;

            if (isSelected || isHovered) {
                // Solid line — clip to viewport
                const clipped = this.clipLineToViewport(gl.origin.x, gl.origin.y, dx, dy, viewLeft, viewTop, viewRight, viewBottom);
                if (clipped) {
                    gfx.moveTo(clipped.x1, clipped.y1).lineTo(clipped.x2, clipped.y2)
                        .stroke({ color, width, alpha });
                }
            } else {
                // Dashed line — clip to viewport, then draw dashes
                const clipped = this.clipLineToViewport(gl.origin.x, gl.origin.y, dx, dy, viewLeft, viewTop, viewRight, viewBottom);
                if (clipped) {
                    const dashLen = 8 / z;
                    const gapLen = 6 / z;
                    this.drawDashedLine(clipped.x1, clipped.y1, clipped.x2, clipped.y2, dashLen, gapLen, color, width, alpha, gfx);
                }
            }

            // Origin dot (only when gridLine tool is active)
            if (toolActive) {
                const dotColor = isSelected ? 0x2ECC71 : 0x888888;
                gfx.circle(gl.origin.x, gl.origin.y, 4 / z)
                    .fill({ color: dotColor });
            }
        }
    }

    // ─────────────────────────────────────────────────────────────────────
    // Overlay — always local, always up-to-date at 60 FPS
    // ─────────────────────────────────────────────────────────────────────
    private renderOverlay() {
        if (!this.pixiReady) return;

        // Ensure static grid lines layer is up-to-date.
        // The dirty check inside makes this a no-op during wall drawing.
        this.renderGridLinesLayer();

        // Reset object pools
        this.resetOverlayTexts();

        this.overlayGfx.clear();
        this.previewStructureGfx.clear();

        // Raw (unsnapped) cursor position in world coords — used for tooltip
        // placement so tooltips always follow the actual CSS cursor regardless
        // of grid/vertex snapping.
        const cursorWorld = {
            x: (this.screenMouse.x - this.ui.panX) / this.ui.zoom,
            y: (this.screenMouse.y - this.ui.panY) / this.ui.zoom,
        };

        // Snap guides and vertices are rendered AFTER the wall preview
        // to ensure they are always visible on top of everything.

        // ── Face anchor indicator for selected wall ────────────────────────
        // Draws a dashed reference line at the CURRENT location line position.
        // center  → at vertex line (middle of body)
        // left    → at left face  (leftStart / leftEnd)
        // right   → at right face (rightStart / rightEnd)
        // Because lineOffset keeps the body fixed, these points sit at DIFFERENT
        // positions — giving the user clear visual feedback when alignment changes.
        if (this.ui.selectedType === 'wall' && this.ui.selectedId) {
            const selWall = this.activeLayer.lines[this.ui.selectedId];
            const anchors = selWall ? getFaceAnchors(selWall, this.activeLayer.vertices) : null;
            if (anchors) {
                const align = selWall.properties.alignment;
                const ptA = align === 'left' ? anchors.leftStart
                    : align === 'right' ? anchors.rightStart
                        : anchors.refStart;
                const ptB = align === 'left' ? anchors.leftEnd
                    : align === 'right' ? anchors.rightEnd
                        : anchors.refEnd;

                const z = this.ui.zoom;
                const dx = ptB.x - ptA.x, dy = ptB.y - ptA.y;
                const total = Math.hypot(dx, dy);

                if (total > 1) {
                    this.overlayGfx.moveTo(ptA.x, ptA.y);
                    this.overlayGfx.lineTo(ptB.x, ptB.y);
                    this.overlayGfx.stroke({ color: 0x00d4ff, width: 1.5 / z, alpha: 0.9 });
                    // Anchor squares
                    const sq = 5 / z;
                    this.overlayGfx.rect(ptA.x - sq / 2, ptA.y - sq / 2, sq, sq).fill({ color: 0x00d4ff });
                    this.overlayGfx.rect(ptB.x - sq / 2, ptB.y - sq / 2, sq, sq).fill({ color: 0x00d4ff });
                }
            }
        }


        // ── Hide wall dimension labels when a hole is selected (match existing project) ──
        // Wall dims & hole dims overlap; hide the parent wall's label to keep hole dims readable.
        {
            let wallToHide: string | null = null;
            if (this.ui.selectedType === 'hole' && this.ui.selectedId) {
                const selHole = this.activeLayer.holes[this.ui.selectedId];
                if (selHole) wallToHide = selHole.line;
            }
            // Restore previously hidden wall label if selection changed
            if (this.hiddenWallLabelId && this.hiddenWallLabelId !== wallToHide) {
                const prevEntry = this.wallPool.get(this.hiddenWallLabelId);
                if (prevEntry?.label) (prevEntry.label as Container).visible = true;
                this.hiddenWallLabelId = null;
            }
            // Hide the current wall's label
            if (wallToHide) {
                const wallEntry = this.wallPool.get(wallToHide);
                if (wallEntry?.label) (wallEntry.label as Container).visible = false;
                this.hiddenWallLabelId = wallToHide;
            }
        }

        // ── Hole dimension display when selected ─────────────────────────────
        // Shows three segments: wall-start to hole-start, hole width, hole-end to wall-end
        // with diagonal tick marks and clickable labels (editable via HOLE_DIMENSION_EDIT)
        this.holeDimLabels = [];
        if (this.ui.selectedType === 'hole' && this.ui.selectedId) {
            const hole = this.activeLayer.holes[this.ui.selectedId];
            if (hole) {
                const wall = this.activeLayer.lines[hole.line];
                if (wall) {
                    const v0 = this.activeLayer.vertices[wall.vertices[0]];
                    const v1 = this.activeLayer.vertices[wall.vertices[1]];
                    if (v0 && v1) {
                        const z = this.ui.zoom;
                        const wallDx = v1.x - v0.x;
                        const wallDy = v1.y - v0.y;
                        const wallLen = Math.hypot(wallDx, wallDy);
                        if (wallLen > 1) {
                            const cos = wallDx / wallLen;
                            const sin = wallDy / wallLen;
                            const holeWidth = hole.properties?.width?.length ?? 900;
                            const holeOffset = hole.offset ?? 0; // distance from v0 along wall to hole center

                            // Compute three segment positions along the wall
                            const holeStartDist = holeOffset - holeWidth / 2;
                            const holeEndDist = wallLen - (holeOffset + holeWidth / 2);

                            // Perpendicular normal — point OUTSIDE rooms
                            let nx = sin;
                            let ny = -cos;
                            // Test if the normal points inside any room; if so, flip it
                            const testDist = 50;
                            const testPt = {
                                x: (v0.x + v1.x) / 2 + nx * testDist,
                                y: (v0.y + v1.y) / 2 + ny * testDist,
                            };
                            let insideRoom = false;
                            for (const [, area] of Object.entries<any>(this.activeLayer.areas)) {
                                const aVerts = (area.vertices as string[])
                                    .map((vid: string) => this.activeLayer.vertices[vid]).filter(Boolean);
                                if (aVerts.length < 3) continue;
                                let inside = false;
                                for (let i = 0, j = aVerts.length - 1; i < aVerts.length; j = i++) {
                                    const xi = aVerts[i].x, yi = aVerts[i].y;
                                    const xj = aVerts[j].x, yj = aVerts[j].y;
                                    if (((yi > testPt.y) !== (yj > testPt.y)) &&
                                        (testPt.x < (xj - xi) * (testPt.y - yi) / (yj - yi) + xi)) {
                                        inside = !inside;
                                    }
                                }
                                if (inside) { insideRoom = true; break; }
                            }
                            if (insideRoom) { nx = -sin; ny = cos; }

                            // Offset dimension line from wall face. Wall's own dim labels are hidden
                            // when a hole is selected, so this just needs clearance from the wall body.
                            const wallThick = wall.properties?.thickness?.length ?? 200;
                            const halfThick = wallThick / 2;
                            const dimGap = 300; // comfortable gap from wall face for clear readability
                            const offsetDist = halfThick + dimGap;
                            // Four key points along the offset dimension line
                            const p1 = { x: v0.x + nx * offsetDist, y: v0.y + ny * offsetDist };
                            const p2 = { x: v0.x + cos * holeStartDist + nx * offsetDist, y: v0.y + sin * holeStartDist + ny * offsetDist };
                            const p3 = { x: v0.x + cos * (holeStartDist + holeWidth) + nx * offsetDist, y: v0.y + sin * (holeStartDist + holeWidth) + ny * offsetDist };
                            const p4 = { x: v1.x + nx * offsetDist, y: v1.y + ny * offsetDist };

                            const HOLE_DIM_COLOR = 0x29B0A1;
                            const HOLE_DIM_MUTED = 0xBBBBBB;
                            const tickSize = 12 / z;

                            // Helper to draw a dimension segment
                            const drawHoleDimSegment = (start: { x: number; y: number }, end: { x: number; y: number }, value: number, segType: 'start' | 'width' | 'end') => {
                                const segColor = segType === 'width' ? HOLE_DIM_COLOR : HOLE_DIM_MUTED;

                                // Dimension line
                                this.overlayGfx.moveTo(start.x, start.y).lineTo(end.x, end.y)
                                    .stroke({ color: segColor, width: (segType === 'width' ? 2 : 1) / z });

                                // Diagonal tick marks at both ends
                                const tickDx = (cos - nx) * tickSize / 2;
                                const tickDy = (sin - ny) * tickSize / 2;
                                this.overlayGfx.moveTo(start.x - tickDx, start.y - tickDy)
                                    .lineTo(start.x + tickDx, start.y + tickDy)
                                    .stroke({ color: segColor, width: 1.5 / z });
                                this.overlayGfx.moveTo(end.x - tickDx, end.y - tickDy)
                                    .lineTo(end.x + tickDx, end.y + tickDy)
                                    .stroke({ color: segColor, width: 1.5 / z });

                                // Label at midpoint — rotated to align with wall
                                if (value > 0.5) {
                                    const midX = (start.x + end.x) / 2;
                                    const midY = (start.y + end.y) / 2;
                                    const dimStr = formatDimension(value, this.ui.unit as any);
                                    const lbl = this.getOverlayText({
                                        text: dimStr,
                                        targetSize: Math.min(500, 13 / z),
                                        fill: segType === 'width' ? 0xFFFFFF : 0x333333,
                                        fontFamily: 'Nunito, sans-serif',
                                        fontWeight: segType === 'width' ? 'bold' : '600',
                                    });

                                    // Rotate text to align with wall; flip if upside-down
                                    let textAngle = Math.atan2(wallDy, wallDx);
                                    if (textAngle > Math.PI / 2 || textAngle < -Math.PI / 2) textAngle += Math.PI;
                                    lbl.rotation = textAngle;
                                    lbl.position.set(midX, midY);

                                    // Rotated background rect — draw as polygon along wall direction
                                    // cos/sin of textAngle give the local X/Y axes of the label
                                    const ca = Math.cos(textAngle);
                                    const sa = Math.sin(textAngle);
                                    const padX = 8 / z;
                                    const padY = 4 / z;
                                    // lbl.width/height are scaled visual size; get half-extents
                                    const halfW = lbl.width / 2 + padX;
                                    const halfH = lbl.height / 2 + padY;
                                    // Four corners in world space, centered on midX/midY
                                    const bgCorners = [
                                        { x: midX - ca * halfW - sa * halfH, y: midY - sa * halfW + ca * halfH }, // bottom-left
                                        { x: midX + ca * halfW - sa * halfH, y: midY + sa * halfW + ca * halfH }, // bottom-right
                                        { x: midX + ca * halfW + sa * halfH, y: midY + sa * halfW - ca * halfH }, // top-right
                                        { x: midX - ca * halfW + sa * halfH, y: midY - sa * halfW - ca * halfH }, // top-left
                                    ];
                                    const bgColor = segType === 'width' ? HOLE_DIM_COLOR : 0xFFFFFF;
                                    const bgStroke = segType === 'width' ? HOLE_DIM_COLOR : 0xDDDDDD;
                                    this.overlayGfx.beginPath();
                                    this.overlayGfx.moveTo(bgCorners[0].x, bgCorners[0].y);
                                    this.overlayGfx.lineTo(bgCorners[1].x, bgCorners[1].y);
                                    this.overlayGfx.lineTo(bgCorners[2].x, bgCorners[2].y);
                                    this.overlayGfx.lineTo(bgCorners[3].x, bgCorners[3].y);
                                    this.overlayGfx.closePath();
                                    this.overlayGfx.fill({ color: bgColor, alpha: segType === 'width' ? 1 : 0.95 });
                                    this.overlayGfx.stroke({ color: bgStroke, width: 0.8 / z });

                                    // Record for click detection
                                    this.holeDimLabels.push({
                                        holeId: hole.id,
                                        wallId: wall.id,
                                        segType,
                                        x: midX, y: midY,
                                        hw: halfW, hh: halfH,
                                        value,
                                    });
                                }
                            };

                            // Draw the three segments
                            if (holeStartDist > 0.5) drawHoleDimSegment(p1, p2, holeStartDist, 'start');
                            drawHoleDimSegment(p2, p3, holeWidth, 'width');
                            if (holeEndDist > 0.5) drawHoleDimSegment(p3, p4, holeEndDist, 'end');

                            // Leader lines from wall face to dimension line
                            // Start from wall face (halfThick along normal) and extend to the dim line
                            const faceOff = halfThick; // wall face position along normal
                            const leaderPoints: [number, number, number, number][] = [
                                // Wall start vertex → p1
                                [v0.x + nx * faceOff, v0.y + ny * faceOff, p1.x, p1.y],
                                // Hole left edge → p2
                                [v0.x + cos * holeStartDist + nx * faceOff, v0.y + sin * holeStartDist + ny * faceOff, p2.x, p2.y],
                                // Hole right edge → p3
                                [v0.x + cos * (holeStartDist + holeWidth) + nx * faceOff, v0.y + sin * (holeStartDist + holeWidth) + ny * faceOff, p3.x, p3.y],
                                // Wall end vertex → p4
                                [v1.x + nx * faceOff, v1.y + ny * faceOff, p4.x, p4.y],
                            ];
                            for (const [ax, ay, bx, by] of leaderPoints) {
                                this.overlayGfx.moveTo(ax, ay).lineTo(bx, by)
                                    .stroke({ color: 0xBBBBBB, width: 0.8 / z, alpha: 0.5 });
                            }

                            // Selection highlight on hole body
                            const hcx = v0.x + cos * holeOffset;
                            const hcy = v0.y + sin * holeOffset;
                            const hw = holeWidth / 2;
                            const ht = (hole.properties?.thickness?.length ?? 200) / 2;
                            // Draw rotated selection rect
                            const selCorners = [
                                { x: hcx + cos * (-hw) + nx * ht, y: hcy + sin * (-hw) + ny * ht }, // topLeft
                                { x: hcx + cos * hw + nx * ht, y: hcy + sin * hw + ny * ht },       // topRight
                                { x: hcx + cos * hw - nx * ht, y: hcy + sin * hw - ny * ht },       // botRight
                                { x: hcx + cos * (-hw) - nx * ht, y: hcy + sin * (-hw) - ny * ht }, // botLeft
                            ];
                            this.overlayGfx.moveTo(selCorners[0].x, selCorners[0].y);
                            for (let ci = 1; ci < selCorners.length; ci++) {
                                this.overlayGfx.lineTo(selCorners[ci].x, selCorners[ci].y);
                            }
                            this.overlayGfx.closePath()
                                .stroke({ color: HOLE_DIM_COLOR, width: 2 / z });

                            // Resize handles (small circles on left and right edges)
                            const resizeRadius = 4 / z;
                            const leftHandle = { x: hcx + cos * (-hw), y: hcy + sin * (-hw) };
                            const rightHandle = { x: hcx + cos * hw, y: hcy + sin * hw };
                            this.overlayGfx.circle(leftHandle.x, leftHandle.y, resizeRadius)
                                .fill({ color: 0xFFFFFF })
                                .stroke({ color: HOLE_DIM_COLOR, width: 1.5 / z });
                            this.overlayGfx.circle(rightHandle.x, rightHandle.y, resizeRadius)
                                .fill({ color: 0xFFFFFF })
                                .stroke({ color: HOLE_DIM_COLOR, width: 1.5 / z });
                        }
                    }
                }
            }
        }

        // ── Item dimension display when selected ─────────────────────────────
        // Shows distance arrows from item edges to nearest walls in 4 directions
        if (this.ui.selectedType === 'item' && this.ui.selectedId) {
            const item = this.activeLayer.items[this.ui.selectedId];
            if (item) {
                const z = this.ui.zoom;
                const w = Math.abs(item.properties?.width?.length ?? 1000);
                const d = Math.abs(item.properties?.depth?.length ?? 600);
                const ix = item.x ?? 0;
                const iy = item.y ?? 0;
                const rot = item.rotation ?? 0;
                const cosR = Math.cos(rot);
                const sinR = Math.sin(rot);

                const ITEM_COLOR = 0x0BEC59;       // bright green (matches existing project)
                const ITEM_LABEL_BG = 0x154626;    // dark green pill background
                const RAY_LENGTH = 50000;

                // Four edge centers in world space (accounting for rotation)
                const edges = [
                    { name: 'left', lx: -w / 2, ly: 0, dirX: -cosR, dirY: -sinR },
                    { name: 'right', lx: w / 2, ly: 0, dirX: cosR, dirY: sinR },
                    { name: 'top', lx: 0, ly: -d / 2, dirX: sinR, dirY: -cosR },
                    { name: 'bottom', lx: 0, ly: d / 2, dirX: -sinR, dirY: cosR },
                ];

                for (const edge of edges) {
                    // Transform edge center to world space
                    const ecX = ix + edge.lx * cosR - edge.ly * sinR;
                    const ecY = iy + edge.lx * sinR + edge.ly * cosR;

                    // Cast ray in the edge's outward direction
                    const rayEndX = ecX + edge.dirX * RAY_LENGTH;
                    const rayEndY = ecY + edge.dirY * RAY_LENGTH;

                    // Find nearest wall intersection
                    let minDist = Infinity;
                    let hitPt: { x: number; y: number } | null = null;

                    for (const [, wall] of Object.entries<any>(this.activeLayer.lines)) {
                        const va = this.activeLayer.vertices[wall.vertices[0]];
                        const vb = this.activeLayer.vertices[wall.vertices[1]];
                        if (!va || !vb) continue;

                        const thick = (wall.properties?.thickness?.length ?? 200) / 2;
                        const wdx = vb.x - va.x;
                        const wdy = vb.y - va.y;
                        const wlen = Math.hypot(wdx, wdy);
                        if (wlen < 1) continue;
                        const wnx = -wdy / wlen;
                        const wny = wdx / wlen;

                        // Test both wall faces (offset inward by half thickness)
                        for (const sign of [1, -1]) {
                            const faceA = { x: va.x + wnx * thick * sign, y: va.y + wny * thick * sign };
                            const faceB = { x: vb.x + wnx * thick * sign, y: vb.y + wny * thick * sign };

                            // Line-segment intersection
                            const dx1 = rayEndX - ecX, dy1 = rayEndY - ecY;
                            const dx2 = faceB.x - faceA.x, dy2 = faceB.y - faceA.y;
                            const denom = dx1 * dy2 - dy1 * dx2;
                            if (Math.abs(denom) < 0.001) continue;

                            const t = ((faceA.x - ecX) * dy2 - (faceA.y - ecY) * dx2) / denom;
                            const u = ((faceA.x - ecX) * dy1 - (faceA.y - ecY) * dx1) / denom;

                            if (t > 0.001 && t < 1 && u >= 0 && u <= 1) {
                                const intersectX = ecX + dx1 * t;
                                const intersectY = ecY + dy1 * t;
                                const dist = Math.hypot(intersectX - ecX, intersectY - ecY);
                                if (dist < minDist) {
                                    minDist = dist;
                                    hitPt = { x: intersectX, y: intersectY };
                                }
                            }
                        }
                    }

                    // Also check other items
                    for (const [otherItemId, otherItem] of Object.entries<any>(this.activeLayer.items)) {
                        if (otherItemId === this.ui.selectedId) continue;
                        const ow = Math.abs(otherItem.properties?.width?.length ?? 1000);
                        const od = Math.abs(otherItem.properties?.depth?.length ?? 600);
                        const ox = otherItem.x ?? 0;
                        const oy = otherItem.y ?? 0;
                        const orot = otherItem.rotation ?? 0;
                        const ocosR = Math.cos(orot);
                        const osinR = Math.sin(orot);

                        // Four edges of the other item
                        const oEdges = [
                            [{ lx: -ow / 2, ly: -od / 2 }, { lx: ow / 2, ly: -od / 2 }],
                            [{ lx: ow / 2, ly: -od / 2 }, { lx: ow / 2, ly: od / 2 }],
                            [{ lx: ow / 2, ly: od / 2 }, { lx: -ow / 2, ly: od / 2 }],
                            [{ lx: -ow / 2, ly: od / 2 }, { lx: -ow / 2, ly: -od / 2 }],
                        ];

                        for (const [startLocal, endLocal] of oEdges) {
                            const faceA = {
                                x: ox + startLocal.lx * ocosR - startLocal.ly * osinR,
                                y: oy + startLocal.lx * osinR + startLocal.ly * ocosR,
                            };
                            const faceB = {
                                x: ox + endLocal.lx * ocosR - endLocal.ly * osinR,
                                y: oy + endLocal.lx * osinR + endLocal.ly * ocosR,
                            };

                            const dx1 = rayEndX - ecX, dy1 = rayEndY - ecY;
                            const dx2 = faceB.x - faceA.x, dy2 = faceB.y - faceA.y;
                            const denom = dx1 * dy2 - dy1 * dx2;
                            if (Math.abs(denom) < 0.001) continue;

                            const t = ((faceA.x - ecX) * dy2 - (faceA.y - ecY) * dx2) / denom;
                            const u = ((faceA.x - ecX) * dy1 - (faceA.y - ecY) * dx1) / denom;

                            if (t > 0.001 && t < 1 && u >= 0 && u <= 1) {
                                const intX = ecX + dx1 * t;
                                const intY = ecY + dy1 * t;
                                const dist = Math.hypot(intX - ecX, intY - ecY);
                                if (dist < minDist) {
                                    minDist = dist;
                                    hitPt = { x: intX, y: intY };
                                }
                            }
                        }
                    }

                    if (hitPt && minDist < RAY_LENGTH && minDist > 1) {
                        // Arrow line from item edge to intersection
                        const arrowLen = 4 / z;
                        const arrowWidth = 2 / z;

                        // Draw arrow line
                        this.overlayGfx.moveTo(ecX, ecY).lineTo(hitPt.x, hitPt.y)
                            .stroke({ color: ITEM_COLOR, width: 1 / z });

                        // Arrowhead at the hit point
                        const adx = ecX - hitPt.x;
                        const ady = ecY - hitPt.y;
                        const alen = Math.hypot(adx, ady);
                        if (alen > 0) {
                            const anx = adx / alen;
                            const any_ = ady / alen;
                            this.overlayGfx.beginPath();
                            this.overlayGfx.moveTo(hitPt.x, hitPt.y);
                            this.overlayGfx.lineTo(hitPt.x + anx * arrowLen + any_ * arrowWidth, hitPt.y + any_ * arrowLen - anx * arrowWidth);
                            this.overlayGfx.lineTo(hitPt.x + anx * arrowLen - any_ * arrowWidth, hitPt.y + any_ * arrowLen + anx * arrowWidth);
                            this.overlayGfx.closePath().fill({ color: ITEM_COLOR });
                        }

                        // Arrowhead at the edge center (pointing outward)
                        const adx2 = hitPt.x - ecX;
                        const ady2 = hitPt.y - ecY;
                        const alen2 = Math.hypot(adx2, ady2);
                        if (alen2 > 0) {
                            const anx2 = adx2 / alen2;
                            const any2 = ady2 / alen2;
                            this.overlayGfx.beginPath();
                            this.overlayGfx.moveTo(ecX, ecY);
                            this.overlayGfx.lineTo(ecX + anx2 * arrowLen + any2 * arrowWidth, ecY + any2 * arrowLen - anx2 * arrowWidth);
                            this.overlayGfx.lineTo(ecX + anx2 * arrowLen - any2 * arrowWidth, ecY + any2 * arrowLen + anx2 * arrowWidth);
                            this.overlayGfx.closePath().fill({ color: ITEM_COLOR });
                        }

                        // Distance label at midpoint
                        const midPtX = (ecX + hitPt.x) / 2;
                        const midPtY = (ecY + hitPt.y) / 2;
                        const distStr = formatDimension(minDist, this.ui.unit as any);
                        const fontSize = Math.min(500, 13 / z);
                        const distLbl = this.getOverlayText({
                            text: distStr,
                            targetSize: fontSize,
                            fill: 0xFFFFFF,
                            fontFamily: 'Nunito, sans-serif',
                            fontWeight: '600',
                        });
                        distLbl.position.set(midPtX, midPtY);

                        // Pill-shaped label background — use character-count formula for
                        // consistent sizing (avoids stale PixiJS text pool .width values)
                        const charW = fontSize * 0.55;
                        const lblPadX = 4 / z;
                        const lblPadY = 1.5 / z;
                        const lblW = distStr.length * charW + lblPadX * 2;
                        const lblH = fontSize * 1.25 + lblPadY * 2;
                        this.overlayGfx
                            .roundRect(midPtX - lblW / 2, midPtY - lblH / 2, lblW, lblH, lblH / 2)
                            .fill({ color: ITEM_LABEL_BG, alpha: 0.95 });
                    }
                }

                // Selection indicator — border around item with width/depth label
                const selColor = ITEM_COLOR;
                // Draw rotated selection rectangle
                const corners = [
                    { lx: -w / 2, ly: -d / 2 }, { lx: w / 2, ly: -d / 2 },
                    { lx: w / 2, ly: d / 2 }, { lx: -w / 2, ly: d / 2 },
                ];
                const worldCorners = corners.map(c => ({
                    x: ix + c.lx * cosR - c.ly * sinR,
                    y: iy + c.lx * sinR + c.ly * cosR,
                }));
                this.overlayGfx.moveTo(worldCorners[0].x, worldCorners[0].y);
                for (let ci = 1; ci <= worldCorners.length; ci++) {
                    const c = worldCorners[ci % worldCorners.length];
                    this.overlayGfx.lineTo(c.x, c.y);
                }
                this.overlayGfx.stroke({ color: selColor, width: 2 / z });

                // ── Item rotation handle ──────────────────────────────────────
                if (!item.isLock) {
                    const handleOffset = 30 / z;
                    const handleRadius = 6 / z;
                    // Top-center of bounding box in world space
                    const topCenterX = ix + 0 * cosR - (-d / 2) * sinR;
                    const topCenterY = iy + 0 * sinR + (-d / 2) * cosR;
                    // Handle position above top-center
                    const handleX = ix + 0 * cosR - (-d / 2 - handleOffset) * sinR;
                    const handleY = iy + 0 * sinR + (-d / 2 - handleOffset) * cosR;
                    // Connector line from bounding box to handle
                    this.overlayGfx.moveTo(topCenterX, topCenterY).lineTo(handleX, handleY)
                        .stroke({ color: selColor, width: 1 / z });
                    // Handle circle
                    this.overlayGfx.circle(handleX, handleY, handleRadius)
                        .fill({ color: 0xFFFFFF })
                        .stroke({ color: selColor, width: 2 / z });
                }
            }
        }

        // ── Structure overlay when selected ──────────────────────────────────
        if (this.ui.selectedType === 'structure' && this.ui.selectedId) {
            const struct = this.activeLayer.structures?.[this.ui.selectedId];
            if (struct) {
                const z = this.ui.zoom;
                const bounds = this.getStructureLocalBounds(struct);
                const sx = struct.x ?? 0;
                const sy = struct.y ?? 0;
                const rot = struct.rotation ?? 0;
                const cosR = Math.cos(rot);
                const sinR = Math.sin(rot);
                // Mirror local coordinates to match the structure's own
                // container scale, so the selection outline / handles flip
                // with the geometry instead of staying around the original
                // (un-flipped) bounding box.
                const fx = struct.flipX ? -1 : 1;
                const fz = struct.flipZ ? -1 : 1;

                const STRUCT_COLOR = 0x29B0A1;

                // Selection rectangle using actual bounds
                const corners = [
                    { lx: bounds.minX, ly: bounds.minY }, { lx: bounds.maxX, ly: bounds.minY },
                    { lx: bounds.maxX, ly: bounds.maxY }, { lx: bounds.minX, ly: bounds.maxY },
                ];
                const worldCorners = corners.map(c => {
                    const lx = c.lx * fx;
                    const ly = c.ly * fz;
                    return {
                        x: sx + lx * cosR - ly * sinR,
                        y: sy + lx * sinR + ly * cosR,
                    };
                });
                this.overlayGfx.moveTo(worldCorners[0].x, worldCorners[0].y);
                for (let ci = 1; ci <= worldCorners.length; ci++) {
                    const c = worldCorners[ci % worldCorners.length];
                    this.overlayGfx.lineTo(c.x, c.y);
                }
                this.overlayGfx.stroke({ color: STRUCT_COLOR, width: 2 / z });

                if (!struct.isLock) {
                    const handleRadius = 6 / z;

                    // Rotation handle above the visible top-center of the
                    // box. Flipping mirrors bounds around the origin, so the
                    // visible top in local space is always the smaller of
                    // (minY*fz, maxY*fz). We extend further outward from
                    // there so the handle sits outside the box regardless of
                    // flip state.
                    const handleOffset = 30 / z;
                    const bcx = ((bounds.minX + bounds.maxX) / 2) * fx;
                    const topY = Math.min(bounds.minY * fz, bounds.maxY * fz);
                    const topCenterX = sx + bcx * cosR - topY * sinR;
                    const topCenterY = sy + bcx * sinR + topY * cosR;
                    const rotLocalY = topY - handleOffset;
                    const rotHandleX = sx + bcx * cosR - rotLocalY * sinR;
                    const rotHandleY = sy + bcx * sinR + rotLocalY * cosR;
                    this.overlayGfx.moveTo(topCenterX, topCenterY).lineTo(rotHandleX, rotHandleY)
                        .stroke({ color: STRUCT_COLOR, width: 1 / z });
                    this.overlayGfx.circle(rotHandleX, rotHandleY, handleRadius)
                        .fill({ color: 0xFFFFFF })
                        .stroke({ color: STRUCT_COLOR, width: 2 / z });

                    // Corner resize handles
                    for (const wc of worldCorners) {
                        this.overlayGfx.circle(wc.x, wc.y, handleRadius)
                            .fill({ color: 0xFFFFFF })
                            .stroke({ color: STRUCT_COLOR, width: 2 / z });
                    }
                }
            }
        }

        // ── Group overlay when selected ──────────────────────────────────────
        if (this.ui.selectedType === 'group' && this.ui.selectedId) {
            const group = this.activeLayer.groups?.[this.ui.selectedId];
            if (group) {
                const z = this.ui.zoom;
                const b = group.boundingBox;
                const gx = group.x;
                const gy = group.y;
                
                const GROUP_COLOR = 0x3b82f6; // Blue color for groups
                const rot = group.rotation || 0;
                const cos = Math.cos(rot);
                const sin = Math.sin(rot);

                // Bounding box corners (rotated by group.rotation around group center)
                const corners = [
                    { lx: b.minX, ly: b.minY }, { lx: b.maxX, ly: b.minY },
                    { lx: b.maxX, ly: b.maxY }, { lx: b.minX, ly: b.maxY },
                ];
                const worldCorners = corners.map(c => ({
                    x: gx + (c.lx * cos - c.ly * sin),
                    y: gy + (c.lx * sin + c.ly * cos),
                }));
                
                this.overlayGfx.moveTo(worldCorners[0].x, worldCorners[0].y);
                for (let ci = 1; ci <= worldCorners.length; ci++) {
                    const c = worldCorners[ci % worldCorners.length];
                    this.overlayGfx.lineTo(c.x, c.y);
                }
                this.overlayGfx.stroke({ color: GROUP_COLOR, width: 2 / z });

                if (!group.isLock) {
                    const handleRadius = 6 / z;
                    const handleOffset = 30 / z;

                    // Rotation handle: above the top-center of the bounding box
                    const bcx = (b.minX + b.maxX) / 2;
                    const topY = b.minY;
                    const topCenterX = gx + (bcx * cos - topY * sin);
                    const topCenterY = gy + (bcx * sin + topY * cos);
                    
                    const rotLocalY = topY - handleOffset;
                    const rotHandleX = gx + (bcx * cos - rotLocalY * sin);
                    const rotHandleY = gy + (bcx * sin + rotLocalY * cos);
                    
                    this.overlayGfx.moveTo(topCenterX, topCenterY).lineTo(rotHandleX, rotHandleY)
                        .stroke({ color: GROUP_COLOR, width: 1 / z });
                    this.overlayGfx.circle(rotHandleX, rotHandleY, handleRadius)
                        .fill({ color: 0xFFFFFF })
                        .stroke({ color: GROUP_COLOR, width: 2 / z });
                }
            }
        }

        // ── Multi-selection bounding box ─────────────────────────────────────
        if (this.ui.multiSelection && this.ui.multiSelection.length > 1) {
            const z = this.ui.zoom;
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const ent of this.ui.multiSelection) {
                if (ent.type === 'item') {
                    const item = this.activeLayer.items[ent.id];
                    if (item) {
                        const w = Math.abs(item.properties?.width?.length ?? 1000);
                        const d = Math.abs(item.properties?.depth?.length ?? 600);
                        const cosR = Math.cos(item.rotation || 0);
                        const sinR = Math.sin(item.rotation || 0);
                        const corners = [
                            { lx: -w / 2, ly: -d / 2 }, { lx: w / 2, ly: -d / 2 },
                            { lx: w / 2, ly: d / 2 }, { lx: -w / 2, ly: d / 2 }
                        ];
                        for (const c of corners) {
                            const wx = item.x + c.lx * cosR - c.ly * sinR;
                            const wy = item.y + c.lx * sinR + c.ly * cosR;
                            minX = Math.min(minX, wx); minY = Math.min(minY, wy);
                            maxX = Math.max(maxX, wx); maxY = Math.max(maxY, wy);
                        }
                    }
                } else if (ent.type === 'structure') {
                    const struct = this.activeLayer.structures?.[ent.id];
                    if (struct) {
                        const bounds = this.getStructureLocalBounds(struct);
                        const fx = struct.flipX ? -1 : 1;
                        const fz = struct.flipZ ? -1 : 1;
                        const cosR = Math.cos(struct.rotation || 0);
                        const sinR = Math.sin(struct.rotation || 0);
                        const corners = [
                            { lx: bounds.minX, ly: bounds.minY }, { lx: bounds.maxX, ly: bounds.minY },
                            { lx: bounds.maxX, ly: bounds.maxY }, { lx: bounds.minX, ly: bounds.maxY }
                        ];
                        for (const c of corners) {
                            const lx = c.lx * fx;
                            const ly = c.ly * fz;
                            const wx = struct.x + lx * cosR - ly * sinR;
                            const wy = struct.y + lx * sinR + ly * cosR;
                            minX = Math.min(minX, wx); minY = Math.min(minY, wy);
                            maxX = Math.max(maxX, wx); maxY = Math.max(maxY, wy);
                        }
                    }
                }
            }
            if (minX !== Infinity) {
                const padding = 10 / z;
                this.overlayGfx.moveTo(minX - padding, minY - padding)
                    .lineTo(maxX + padding, minY - padding)
                    .lineTo(maxX + padding, maxY + padding)
                    .lineTo(minX - padding, maxY + padding)
                    .lineTo(minX - padding, minY - padding)
                    .stroke({ color: 0x3b82f6, width: 2 / z });
            }
        }

        // ── Pre-draw tooltip: wall tool active, no drawing started yet ──
        if (this.ui.tool === 'wall' && this.drawStartId === undefined) {
            this.drawTooltipPill({
                text: 'Click left to Start Draw( Esc or Right click to End)',
                cx: cursorWorld.x, cy: cursorWorld.y, z: this.ui.zoom,
                bgColor: 0x1a1a2e, bgAlpha: 0.92,
                borderColor: 0x4A90E2, borderAlpha: 0.8,
            });
        }

        // Live wall preview line (pure local — zero round-trips)
        if (this.ui.tool === 'wall' && this.drawStartId !== undefined) {
            let sx = this.drawStartX;
            let sy = this.drawStartY;
            // If the vertex exists in local layer, prefer its coords (authoritative)
            const sv = this.activeLayer.vertices[this.drawStartId];
            if (sv) { sx = sv.x; sy = sv.y; }
            if (sx !== undefined && sy !== undefined) {
                // Draw live wall segment matching default properties
                const thick = this.ui.defaultWallThickness ?? 228.6;
                const align = this.ui.defaultWallAlignment ?? 'center';
                const wallColor = this.ui.defaultWallColor || '#b0bec5';

                const dx = this.mouse.x - sx;
                const dy = this.mouse.y - sy;
                const len = Math.hypot(dx, dy);

                if (len > 0.1) {
                    const nx = -dy / len;
                    const ny = dx / len;

                    let offset = 0;
                    if (align === 'left') offset = thick / 2;
                    else if (align === 'right') offset = -thick / 2;

                    // Calculate the 4 corners of the wall rectangle
                    const p1x = sx + nx * (offset - thick / 2);
                    const p1y = sy + ny * (offset - thick / 2);
                    const p2x = sx + nx * (offset + thick / 2);
                    const p2y = sy + ny * (offset + thick / 2);

                    const p3x = this.mouse.x + nx * (offset + thick / 2);
                    const p3y = this.mouse.y + ny * (offset + thick / 2);
                    const p4x = this.mouse.x + nx * (offset - thick / 2);
                    const p4y = this.mouse.y + ny * (offset - thick / 2);

                    this.overlayGfx.beginPath();
                    this.overlayGfx.moveTo(p1x, p1y);
                    this.overlayGfx.lineTo(p2x, p2y);
                    this.overlayGfx.lineTo(p3x, p3y);
                    this.overlayGfx.lineTo(p4x, p4y);
                    this.overlayGfx.closePath();

                    this.overlayGfx.fill({ color: wallColor, alpha: 0.6 });
                    this.overlayGfx.stroke({ color: 0x00d4ff, width: 2 / this.ui.zoom, alpha: 0.8 });

                    // Live dimension label is now handled by DrawingDimensionInput over HTML.
                }

                // Ortho Drawing Tooltip — toggles between enable / disable hints
                // based on the sticky ortho lock state.
                {
                    const orthoText = this._orthoLocked
                        ? 'Press shift again to disable ortho'
                        : 'Press shift key to enable Orthodrawing';
                    this.drawTooltipPill({
                        text: orthoText,
                        cx: cursorWorld.x, cy: cursorWorld.y, z: this.ui.zoom,
                        bgColor: 0x4A90E2, bgAlpha: 0.95,
                    });
                }

                // Render angle if extending from an existing wall
                if (sv) {
                    // Find an existing wall connected to this vertex to use as reference
                    let refWall = null;
                    let otherVert = null;

                    for (const wall of Object.values(this.activeLayer.lines) as any[]) {
                        if (wall.vertices[0] === this.drawStartId) {
                            refWall = wall;
                            otherVert = this.activeLayer.vertices[wall.vertices[1]];
                            break;
                        } else if (wall.vertices[1] === this.drawStartId) {
                            refWall = wall;
                            otherVert = this.activeLayer.vertices[wall.vertices[0]];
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

                            const text = this.getOverlayText({
                                text: `${degrees.toFixed(1)}°`,
                                targetSize: 12 / this.ui.zoom,
                                fill: gc,
                                fontFamily: 'JetBrains Mono, Nunito, monospace',
                                fontWeight: '600'
                            });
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
                        }
                    }
                }
            }
        }

        // ---------------------------------------------------------------------
        // Render Snap Guides and Intersections (Top Layer)
        // ---------------------------------------------------------------------
        // Snap guide — render when wall tool is active, vertex drag, or external area drawing
        const isWallTool = this.ui.tool === 'wall';
        const isDrawingEA = this.ui.tool === 'external_area' && this.externalAreaPoints.length > 0;
        const isDrawing = (isWallTool && this.drawStartId !== undefined) || isDrawingEA;
        const isDraggingVertex = this.dragState?.type === 'vertex';
        const guidesToRender: any[] = [];
        if (this.mouse.guides) guidesToRender.push(...this.mouse.guides);
        if (this.mouse.guide) guidesToRender.push(this.mouse.guide);
        for (const guide of guidesToRender) {
            // Snap guides show when wall tool is active, external area drawing, OR during vertex drag
            if (!isWallTool && !isDraggingVertex && !isDrawingEA) continue;

            // Intersection cross hairs should ONLY show when actively drawing to join lines
            if (guide.type.startsWith('edge-') && !isDrawing) continue;

            if (guide.type === 'extension-x' || guide.type === 'extension-y') {
                // Magnetic extension specific drawing (dotted green line + dimension label)
                const gc = 0x2196F3; // Blue matching MeasurementGuide.tsx color in reference

                // Draw dashed line by creating short segments (Pixi Graphics doesn't have native dashes until very recent versions)
                const dashLen = 5 / this.ui.zoom;
                const gapLen = 5 / this.ui.zoom;
                const dx = guide.end.x - guide.start.x;
                const dy = guide.end.y - guide.start.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                const numDashes = Math.floor(dist / (dashLen + gapLen));
                const nx = dx / dist;
                const ny = dy / dist;

                this.overlayGfx.moveTo(guide.start.x, guide.start.y);
                for (let i = 0; i < numDashes; i++) {
                    const sx = guide.start.x + nx * (i * (dashLen + gapLen));
                    const sy = guide.start.y + ny * (i * (dashLen + gapLen));
                    this.overlayGfx.moveTo(sx, sy);
                    this.overlayGfx.lineTo(sx + nx * dashLen, sy + ny * dashLen);
                }
                this.overlayGfx.stroke({ color: gc, width: 1.5 / this.ui.zoom, alpha: 0.8 });

                // Draw circle at target vertex
                this.overlayGfx
                    .circle(guide.end.x, guide.end.y, 6 / this.ui.zoom)
                    .stroke({ color: gc, width: 2 / this.ui.zoom });

                // Draw label at midpoint
                const midX = (guide.start.x + guide.end.x) / 2;
                const midY = (guide.start.y + guide.end.y) / 2;

                // Hide this label if it matches the current wall being drawn, 
                // because DrawingDimensionInput already shows it.
                // Also hide for external area drawing since DrawingDimensionInput handles it too.
                const isWallGuide = isDrawing &&
                    Math.abs(guide.start.x - this.drawStartX!) < 1 &&
                    Math.abs(guide.start.y - this.drawStartY!) < 1;

                if (!isWallGuide && !isDrawingEA) {
                    const fDim = formatDimension(dist, this.ui.unit as any);
                    const text = this.getOverlayText({
                        text: fDim,
                        targetSize: 12 / this.ui.zoom,
                        fill: 0xffffff,
                        fontFamily: 'sans-serif'
                    });
                    text.position.set(midX, midY);
                    // Rotate to match line
                    text.rotation = Math.atan2(dy, dx);
                    if (text.rotation > Math.PI / 2 || text.rotation < -Math.PI / 2) {
                        text.rotation += Math.PI; // Keeps text upright
                    }

                    // Rotated background pill — must rotate with the text so vertical labels display correctly.
                    // A plain roundRect is always axis-aligned and clips rotated text.
                    const tw = text.width + 10 / this.ui.zoom;
                    const th = text.height + 4 / this.ui.zoom;
                    const cosA = Math.cos(text.rotation);
                    const sinA = Math.sin(text.rotation);
                    const rw = tw / 2;
                    const rh = th / 2;
                    const pillPts = [
                        { x: -rw, y: -rh }, { x: rw, y: -rh },
                        { x: rw, y: rh }, { x: -rw, y: rh }
                    ].map((p: { x: number; y: number }) => ({
                        x: midX + (p.x * cosA - p.y * sinA),
                        y: midY + (p.x * sinA + p.y * cosA)
                    }));
                    this.overlayGfx.beginPath();
                    this.overlayGfx.moveTo(pillPts[0].x, pillPts[0].y)
                        .lineTo(pillPts[1].x, pillPts[1].y)
                        .lineTo(pillPts[2].x, pillPts[2].y)
                        .lineTo(pillPts[3].x, pillPts[3].y)
                        .closePath()
                        .fill({ color: 0x222222, alpha: 0.9 });
                    this.overlayGfx.beginPath();
                    this.overlayGfx.moveTo(pillPts[0].x, pillPts[0].y)
                        .lineTo(pillPts[1].x, pillPts[1].y)
                        .lineTo(pillPts[2].x, pillPts[2].y)
                        .lineTo(pillPts[3].x, pillPts[3].y)
                        .closePath()
                        .stroke({ color: gc, width: 1 / this.ui.zoom });
                }

            } else {
                // Use guide.point (authoritative snapped scene coord) always
                const px = (guide.point ?? this.mouse).x;
                const py = (guide.point ?? this.mouse).y;
                const sz = 6 / this.ui.zoom; // half-size of snap squares

                // Helper: draw tooltip pill below the snap square
                const drawSnapTooltip = (label: string, atX: number, atY: number) => {
                    const txt = this.getOverlayText({
                        text: label,
                        targetSize: 11 / this.ui.zoom,
                        fill: 0xffffff,
                        fontFamily: 'Nunito, sans-serif',
                        fontWeight: '600'
                    });
                    const padX = 6 / this.ui.zoom;
                    const padY = 4 / this.ui.zoom;
                    const tw = txt.width + padX * 2;
                    const th = txt.height + padY * 2;
                    // Position pill centred below the snap square
                    const tx = atX;
                    const ty = atY + sz + th / 2 + 4 / this.ui.zoom;
                    txt.position.set(tx, ty);
                    this.overlayGfx.roundRect(tx - tw / 2, ty - th / 2, tw, th, 4 / this.ui.zoom)
                        .fill({ color: 0x334155, alpha: 0.95 });
                };

                if (guide.type === 'midpoint') {
                    // ── Midpoint: orange filled square + "Midpoint" label
                    this.overlayGfx
                        .rect(px - sz, py - sz, sz * 2, sz * 2)
                        .fill({ color: 0xFF8C00, alpha: 1 })
                        .stroke({ color: 0xffffff, width: 1 / this.ui.zoom });
                    drawSnapTooltip('Midpoint', px, py);

                } else if (guide.type.startsWith('edge-')) {
                    // ── Wall edge snap: no visual indicator

                } else if (guide.type === 'intersection') {
                    // ── Magnetic alignment intersection: tooltip only
                    drawSnapTooltip('Intersection', px, py);

                } else {
                    this.overlayGfx
                        .circle(px, py, sz)
                        .stroke({ color: 0x00d4ff, width: 2 / this.ui.zoom });
                }
            }
        }

        // ── Vertex snap = Endpoint: purple filled square + "Endpoint" label
        // Shows during wall drawing OR external area drawing when snapping to an existing vertex
        if (this.mouse.snappedVertexId && isDrawing) {
            const v = this.activeLayer.vertices[this.mouse.snappedVertexId]
                ?? this.crossFloorVerticesMap?.get(this.mouse.snappedVertexId);
            if (v) {
                const sz = 6 / this.ui.zoom;
                this.overlayGfx
                    .rect(v.x - sz, v.y - sz, sz * 2, sz * 2)
                    .fill({ color: 0x800080, alpha: 1 })
                    .stroke({ color: 0xffffff, width: 1 / this.ui.zoom });
                // Tooltip below the square
                const txt = this.getOverlayText({
                    text: 'Endpoint',
                    targetSize: 11 / this.ui.zoom,
                    fill: 0xffffff,
                    fontFamily: 'Nunito, sans-serif',
                    fontWeight: '600'
                });
                const padX = 6 / this.ui.zoom;
                const padY = 4 / this.ui.zoom;
                const tw = txt.width + padX * 2;
                const th = txt.height + padY * 2;
                const tx = v.x;
                const ty = v.y + sz + th / 2 + 4 / this.ui.zoom;
                txt.position.set(tx, ty);
                this.overlayGfx.roundRect(tx - tw / 2, ty - th / 2, tw, th, 4 / this.ui.zoom)
                    .fill({ color: 0x334155, alpha: 0.95 });
            }
        }

        // ── Pre-draw tooltip: custom_stair tool active, no points placed yet ──
        if (this.ui.tool === 'custom_stair' && this.customStairPoints.length === 0) {
            this.drawTooltipPill({
                text: 'Click left to Add Node (Double Click to Finish)',
                cx: cursorWorld.x, cy: cursorWorld.y, z: this.ui.zoom,
                bgColor: 0x1a1a2e, bgAlpha: 0.92,
                borderColor: 0x4A90E2, borderAlpha: 0.8,
            });
        }
        
        // Custom Stair drawing preview (in-progress polyline)
        if (this.ui.tool === 'custom_stair' && this.customStairPoints.length > 0) {
            const pts = this.customStairPoints;
            const g = this.overlayGfx;
            const z = this.ui.zoom;

            g.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                g.lineTo(pts[i].x, pts[i].y);
            }
            g.lineTo(this.mouse.x, this.mouse.y);
            g.stroke({ color: 0x29B0A1, width: 3 / z, alpha: 0.8 });

            for (const p of pts) {
                g.circle(p.x, p.y, 6 / z).fill({ color: 0x29B0A1 });
            }
            g.circle(this.mouse.x, this.mouse.y, 6 / z).fill({ color: 0x29B0A1, alpha: 0.5 });
        }

        // ── Pre-draw tooltip: external_area tool active, no points placed yet ──
        if (this.ui.tool === 'external_area' && this.externalAreaPoints.length === 0) {
            this.drawTooltipPill({
                text: 'Click left to Start Draw( Esc or Right click to End)',
                cx: cursorWorld.x, cy: cursorWorld.y, z: this.ui.zoom,
                bgColor: 0x1a1a2e, bgAlpha: 0.92,
                borderColor: 0x4A90E2, borderAlpha: 0.8,
            });
        }

        // External Area drawing preview (in-progress polygon)
        if (this.ui.tool === 'external_area' && this.externalAreaPoints.length > 0) {
            const pts = this.externalAreaPoints;
            const z = this.ui.zoom;

            // ── Alignment crosshair guides from nearby scene vertices ──
            // When the cursor is axis-aligned with any existing vertex, draw
            // full viewport-spanning dashed lines (horizontal and/or vertical)
            // through that vertex to guide placement (matching old project behavior).
            if (this.ui.snapToVertex) {
                const ALIGN_THRESHOLD = 20 / z; // scene-space threshold (≈20px at zoom 1) - tight snapping to reduce gap between cursor and guide
                const mx = this.mouse.x;
                const my = this.mouse.y;
                // Viewport bounds in scene space
                const viewW = this.app.renderer.width / z;
                const viewH = this.app.renderer.height / z;
                const viewLeft = -this.ui.panX / z;
                const viewTop = -this.ui.panY / z;
                const viewRight = viewLeft + viewW;
                const viewBottom = viewTop + viewH;

                const allVerts = [
                    ...(Object.values(this.activeLayer.vertices) as any[]),
                    ...this.externalAreaPoints.map((p, i) => ({ id: `__ea_draft_${i}`, x: p.x, y: p.y }))
                ];

                // ── Pick at most ONE vertex per axis (the closest one within threshold) ──
                let vertSnap: { v: any; dx: number } | null = null; // drives vertical guide (same x)
                let horizSnap: { v: any; dy: number } | null = null; // drives horizontal guide (same y)

                for (const v of allVerts) {
                    const dxToV = Math.abs(mx - v.x);
                    const dyToV = Math.abs(my - v.y);
                    const distToV = Math.hypot(dxToV, dyToV);
                    if (distToV < 5 / z) continue;

                    // Vertical guide candidate: cursor horizontally close to vertex
                    if (dxToV < ALIGN_THRESHOLD && dyToV > 5 / z) {
                        if (!vertSnap || dxToV < vertSnap.dx) {
                            vertSnap = { v, dx: dxToV };
                        }
                    }
                    // Horizontal guide candidate: cursor vertically close to vertex
                    if (dyToV < ALIGN_THRESHOLD && dxToV > 5 / z) {
                        if (!horizSnap || dyToV < horizSnap.dy) {
                            horizSnap = { v, dy: dyToV };
                        }
                    }
                }

                // ── Draw vertical guide (one line, at most) ──
                if (vertSnap) {
                    const v = vertSnap.v;
                    const dashLen = 6 / z;
                    const gapLen = 4 / z;
                    let yy = viewTop;
                    while (yy < viewBottom) {
                        this.overlayGfx.moveTo(v.x, yy).lineTo(v.x, Math.min(yy + dashLen, viewBottom));
                        yy += dashLen + gapLen;
                    }
                    this.overlayGfx.stroke({ color: 0x14B8A6, width: 1 / z, alpha: 0.7 });
                    this.overlayGfx.circle(v.x, v.y, 5 / z).stroke({ color: 0x14B8A6, width: 1.5 / z });
                    const distLabel = formatDimension(Math.abs(my - v.y), this.ui.unit as any);
                    const txt = this.getOverlayText({ text: distLabel, targetSize: 11 / z, fill: 0xffffff, fontFamily: 'Nunito, sans-serif' });
                    txt.rotation = -Math.PI / 2;
                    const lx = v.x - 16 / z;
                    const ly = (my + v.y) / 2;
                    txt.position.set(lx, ly);
                    const tw = (txt.height || 14 / z) + 8 / z;
                    const th = (txt.width || 30 / z) + 4 / z;
                    this.overlayGfx.roundRect(lx - tw / 2, ly - th / 2, tw, th, 3 / z).fill({ color: 0x0f766e, alpha: 0.9 });
                }

                // ── Draw horizontal guide (one line, at most) ──
                if (horizSnap) {
                    const v = horizSnap.v;
                    const dashLen = 6 / z;
                    const gapLen = 4 / z;
                    let xx = viewLeft;
                    while (xx < viewRight) {
                        this.overlayGfx.moveTo(xx, v.y).lineTo(Math.min(xx + dashLen, viewRight), v.y);
                        xx += dashLen + gapLen;
                    }
                    this.overlayGfx.stroke({ color: 0x14B8A6, width: 1 / z, alpha: 0.7 });
                    this.overlayGfx.circle(v.x, v.y, 5 / z).stroke({ color: 0x14B8A6, width: 1.5 / z });
                    const distLabel = formatDimension(Math.abs(mx - v.x), this.ui.unit as any);
                    const txt = this.getOverlayText({ text: distLabel, targetSize: 11 / z, fill: 0xffffff, fontFamily: 'Nunito, sans-serif' });
                    const lx = (mx + v.x) / 2;
                    const ly = v.y - 16 / z;
                    txt.position.set(lx, ly);
                    const tw = (txt.width || 30 / z) + 8 / z;
                    const th = (txt.height || 14 / z) + 4 / z;
                    this.overlayGfx.roundRect(lx - tw / 2, ly - th / 2, tw, th, 3 / z).fill({ color: 0x0f766e, alpha: 0.9 });
                }
            }
            // End alignment crosshair guides

            const strokeColor = 0x4CAF50;
            const strokeWidth = 2 / z;
            const dashLen = 6 / z;
            const gapLen = 6 / z;
            // Draw dashed lines for the segments placed so far
            for (let i = 0; i < pts.length - 1; i++) {
                this.drawDashedLine(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, dashLen, gapLen, strokeColor, strokeWidth, 1.0, this.overlayGfx);
            }
            // Draw dashed line for the segment from the last placed point to the mouse cursor
            const lastPt = pts[pts.length - 1];
            this.drawDashedLine(lastPt.x, lastPt.y, this.mouse.x, this.mouse.y, dashLen, gapLen, strokeColor, strokeWidth, 1.0, this.overlayGfx);
            // Vertex dots
            for (const p of pts) {
                this.overlayGfx.circle(p.x, p.y, 5 / z).fill({ color: 0x4CAF50 });
            }
            // Highlight first point as close target if >= 3 pts
            if (pts.length >= 3) {
                const firstDist = Math.hypot(this.mouse.x - pts[0].x, this.mouse.y - pts[0].y);
                const CLOSE_RADIUS = 12 / z; // reduced from 20 for tighter tolerance
                const firstPointColor = 0x4CAF50;
                this.overlayGfx.circle(pts[0].x, pts[0].y, CLOSE_RADIUS)
                    .stroke({ color: firstDist < CLOSE_RADIUS ? 0xFFD700 : firstPointColor, width: 2 / z });
            }

            const dx = this.mouse.x - lastPt.x;
            const dy = this.mouse.y - lastPt.y;
            const dist = Math.hypot(dx, dy);

            const sceneMidX = (lastPt.x + this.mouse.x) / 2;
            const sceneMidY = (lastPt.y + this.mouse.y) / 2;
            const screenMidX = sceneMidX * z + this.ui.panX;
            const screenMidY = sceneMidY * z + this.ui.panY;
            const wallAngle = Math.atan2(dy, dx) * (180 / Math.PI);

            // Important: do not show if the line is basically zero length
            if (dist > 1) {
                self.postMessage({
                    type: 'DRAWING_DIMENSION_UPDATE',
                    payload: {
                        lengthMm: dist,
                        screenMidX, screenMidY, wallAngle,
                        drawStartX: lastPt.x, drawStartY: lastPt.y,
                        drawEndX: this.mouse.x, drawEndY: this.mouse.y,
                    }
                });
            }

            // Ortho Drawing Tooltip for External Areas — toggles between enable / disable.
            {
                const orthoText = this._orthoLocked
                    ? 'Press shift again to disable ortho'
                    : 'Press shift key to enable Orthodrawing';
                this.drawTooltipPill({
                    text: orthoText,
                    cx: cursorWorld.x, cy: cursorWorld.y, z: this.ui.zoom,
                    bgColor: 0x4A90E2, bgAlpha: 0.95,
                });
            }
        }

        // ═══════════════════════════════════════════════════════════════════════
        // MEASURE TOOL — crosshair, measurement line, distance label, snap
        // ═══════════════════════════════════════════════════════════════════════
        if (this.ui.tool === 'measure') {
            const z = this.ui.zoom;
            const mx = this.mouse.x;
            const my = this.mouse.y;
            const MEASURE_COLOR = 0xFF6B00; // orange
            const MEASURE_ACCENT = 0x1E8F82; // teal for snap

            // ── Snap indicator for wall endpoints/corners/vertices under cursor ──
            {
                const snapPt = this.dimensionSnapToWallEndpoints(mx, my);
                if (snapPt) {
                    // Draw snap ring at the snapped point
                    this.overlayGfx.circle(snapPt.x, snapPt.y, 6 / z)
                        .stroke({ color: MEASURE_ACCENT, width: 2 / z });

                    // Draw snap type label
                    const labelText = snapPt.type === 'vertex' ? 'Vertex'
                        : snapPt.type === 'midpoint' ? 'Midpoint' : 'Endpoint';
                    const lblFontSize = 11 / z;
                    const lblPad = 4 / z;
                    const lblW = labelText.length * lblFontSize * 0.6 + lblPad * 2;
                    const lblH = lblFontSize + lblPad * 2;
                    const lblX = snapPt.x + 12 / z;
                    const lblY = snapPt.y + 12 / z;
                    this.overlayGfx.roundRect(lblX, lblY, lblW, lblH, 3 / z)
                        .fill({ color: 0x009688, alpha: 0.85 });
                    const lblText = this.getOverlayText({
                        text: labelText,
                        fill: 0xFFFFFF,
                        fontFamily: 'sans-serif',
                        fontWeight: '600',
                        targetSize: lblFontSize,
                    });
                    lblText.anchor.set(0, 0);
                    lblText.x = lblX + lblPad;
                    lblText.y = lblY + lblPad;
                } else {
                    // Fallback: vertex-only snap indicator
                    const snapR = 20 / z;
                    for (const vid of this.spatialIdx.vertsNear(mx, my, snapR)) {
                        const v = this.activeLayer.vertices[vid];
                        if (v && Math.hypot(v.x - mx, v.y - my) < snapR) {
                            this.overlayGfx.circle(v.x, v.y, 6 / z)
                                .stroke({ color: MEASURE_ACCENT, width: 2 / z });
                            break;
                        }
                    }
                }
            }

            // ── Measurement line (start → cursor or start → end) ──
            const startPt = this.measureStart;
            // During live preview, snap cursor to wall endpoints if nearby
            let liveEndPt: { x: number; y: number } | null = null;
            if (!this.measureFinalized && startPt) {
                const liveSnap = this.dimensionSnapToWallEndpoints(mx, my);
                liveEndPt = liveSnap ? { x: liveSnap.x, y: liveSnap.y } : { x: mx, y: my };
            }
            const endPt = this.measureFinalized ? this.measureEnd : liveEndPt;

            if (startPt && endPt) {
                const dx = endPt.x - startPt.x;
                const dy = endPt.y - startPt.y;
                const dist = Math.hypot(dx, dy);

                if (dist > 0.5) {
                    const ux = dx / dist;
                    const uy = dy / dist;

                    // Perpendicular for tick marks
                    const px = -uy;
                    const py = ux;
                    const tickLen = 8 / z;

                    // Main measurement line
                    this.overlayGfx.moveTo(startPt.x, startPt.y).lineTo(endPt.x, endPt.y)
                        .stroke({ color: MEASURE_COLOR, width: 2 / z });

                    // Tick marks at start
                    this.overlayGfx.moveTo(startPt.x + px * tickLen, startPt.y + py * tickLen)
                        .lineTo(startPt.x - px * tickLen, startPt.y - py * tickLen)
                        .stroke({ color: MEASURE_COLOR, width: 2 / z });

                    // Tick marks at end
                    this.overlayGfx.moveTo(endPt.x + px * tickLen, endPt.y + py * tickLen)
                        .lineTo(endPt.x - px * tickLen, endPt.y - py * tickLen)
                        .stroke({ color: MEASURE_COLOR, width: 2 / z });

                    // Arrowheads
                    const arrowLen = 10 / z;
                    const arrowW = 5 / z;
                    // Start arrow (points backward from start)
                    this.overlayGfx.beginPath();
                    this.overlayGfx.moveTo(startPt.x, startPt.y);
                    this.overlayGfx.lineTo(startPt.x + ux * arrowLen + px * arrowW, startPt.y + uy * arrowLen + py * arrowW);
                    this.overlayGfx.lineTo(startPt.x + ux * arrowLen - px * arrowW, startPt.y + uy * arrowLen - py * arrowW);
                    this.overlayGfx.closePath();
                    this.overlayGfx.fill({ color: MEASURE_COLOR });
                    // End arrow (points forward from end)
                    this.overlayGfx.beginPath();
                    this.overlayGfx.moveTo(endPt.x, endPt.y);
                    this.overlayGfx.lineTo(endPt.x - ux * arrowLen + px * arrowW, endPt.y - uy * arrowLen + py * arrowW);
                    this.overlayGfx.lineTo(endPt.x - ux * arrowLen - px * arrowW, endPt.y - uy * arrowLen - py * arrowW);
                    this.overlayGfx.closePath();
                    this.overlayGfx.fill({ color: MEASURE_COLOR });

                    // Start & end dots
                    this.overlayGfx.circle(startPt.x, startPt.y, 4 / z)
                        .fill({ color: MEASURE_COLOR });
                    this.overlayGfx.circle(endPt.x, endPt.y, 4 / z)
                        .fill({ color: MEASURE_COLOR });

                    // ── Distance label at midpoint ──
                    const midX = (startPt.x + endPt.x) / 2;
                    const midY = (startPt.y + endPt.y) / 2;
                    const dimStr = formatDimension(dist, this.ui.unit as any);
                    const lbl = this.getOverlayText({
                        text: dimStr,
                        targetSize: 13 / z,
                        fill: 0xffffff,
                        fontFamily: 'Inter, sans-serif',
                        fontWeight: 'bold',
                    });

                    // Rotate text to align with line; flip if upside-down
                    let textAngle = Math.atan2(dy, dx);
                    if (textAngle > Math.PI / 2 || textAngle < -Math.PI / 2) textAngle += Math.PI;
                    lbl.rotation = textAngle;
                    // Offset label perpendicular to the line so it doesn't sit on top
                    const labelOffset = 14 / z;
                    lbl.position.set(midX + px * labelOffset, midY + py * labelOffset);

                    // Background pill (rotated to match text)
                    const ca = Math.cos(textAngle);
                    const sa = Math.sin(textAngle);
                    const padX = 8 / z;
                    const padY = 4 / z;
                    const halfW = lbl.width / 2 + padX;
                    const halfH = lbl.height / 2 + padY;
                    const cx = midX + px * labelOffset;
                    const cy = midY + py * labelOffset;
                    const bgCorners = [
                        { x: cx - ca * halfW - sa * halfH, y: cy - sa * halfW + ca * halfH },
                        { x: cx + ca * halfW - sa * halfH, y: cy + sa * halfW + ca * halfH },
                        { x: cx + ca * halfW + sa * halfH, y: cy + sa * halfW - ca * halfH },
                        { x: cx - ca * halfW + sa * halfH, y: cy - sa * halfW - ca * halfH },
                    ];
                    this.overlayGfx.beginPath();
                    this.overlayGfx.moveTo(bgCorners[0].x, bgCorners[0].y);
                    this.overlayGfx.lineTo(bgCorners[1].x, bgCorners[1].y);
                    this.overlayGfx.lineTo(bgCorners[2].x, bgCorners[2].y);
                    this.overlayGfx.lineTo(bgCorners[3].x, bgCorners[3].y);
                    this.overlayGfx.closePath();
                    this.overlayGfx.fill({ color: MEASURE_COLOR, alpha: 0.92 });
                    this.overlayGfx.beginPath();
                    this.overlayGfx.moveTo(bgCorners[0].x, bgCorners[0].y);
                    this.overlayGfx.lineTo(bgCorners[1].x, bgCorners[1].y);
                    this.overlayGfx.lineTo(bgCorners[2].x, bgCorners[2].y);
                    this.overlayGfx.lineTo(bgCorners[3].x, bgCorners[3].y);
                    this.overlayGfx.closePath();
                    this.overlayGfx.stroke({ color: 0xffffff, width: 1 / z, alpha: 0.4 });
                }
            }

            // ── Tooltip when measure tool is active but no start point ──
            if (!startPt) {
                this.drawTooltipPill({
                    text: 'Click to start measuring',
                    cx: cursorWorld.x, cy: cursorWorld.y, z,
                    bgColor: MEASURE_COLOR, bgAlpha: 0.9,
                });
            }

            // ── "Click again to measure" tooltip after first click ──
            if (startPt && !this.measureFinalized) {
                this.drawTooltipPill({
                    text: 'Click to set endpoint (Esc to cancel)',
                    cx: cursorWorld.x, cy: cursorWorld.y, z,
                    bgColor: 0x334155, bgAlpha: 0.88,
                    above: true, fontSize: 10, fontWeight: '600',
                });
            }
        }

        // ═══════════════════════════════════════════════════════════════════════
        // GRID LINE TOOL — placed infinite guide lines + preview during drawing
        // ═══════════════════════════════════════════════════════════════════════
        {
            const z = this.ui.zoom;
            const mx = this.mouse.x;
            const my = this.mouse.y;
            // BIG extent for "infinite" lines — extend far past viewport
            const W = this.app.renderer.width / z;
            const H = this.app.renderer.height / z;
            const BIG = Math.max(W, H) * 10 + 10000;

            // ── Placed grid lines are rendered on a separate static layer ──
            // (see renderGridLinesLayer — NOT redrawn on every mouse move)

            // ── Preview line during drawing ──
            if (this.ui.tool === 'gridLine' && this.gridLineDrawOrigin) {
                const ox = this.gridLineDrawOrigin.x;
                const oy = this.gridLineDrawOrigin.y;
                const rawAngle = Math.atan2(my - oy, mx - ox) * (180 / Math.PI);
                // Auto-snap to orthogonal if very close
                const rem = ((rawAngle % 90) + 90) % 90;
                const isOrtho = rem < 5 || rem > 85;
                const previewColor = isOrtho ? 0x82E0AA : 0x888888;  // light green
                const previewWidth = isOrtho ? 2 / z : 1 / z;
                const previewAlpha = isOrtho ? 0.9 : 0.5;

                const rad = rawAngle * (Math.PI / 180);
                const dx = Math.cos(rad);
                const dy = Math.sin(rad);
                const x1 = ox - dx * BIG;
                const y1 = oy - dy * BIG;
                const x2 = ox + dx * BIG;
                const y2 = oy + dy * BIG;

                // Always draw as dashed/dotted line
                {
                    const dashLen = isOrtho ? 8 / z : 6 / z;
                    const gapLen = isOrtho ? 6 / z : 4 / z;
                    this.drawDashedLine(x1, y1, x2, y2, dashLen, gapLen, previewColor, previewWidth, previewAlpha);
                }

                // Origin crosshair
                this.overlayGfx.circle(ox, oy, 5 / z)
                    .stroke({ color: 0x2ECC71, width: 2 / z });

                // Tooltip
                this.drawTooltipPill({
                    text: 'Click to set direction (Shift for 45\u00B0 snap)',
                    cx: cursorWorld.x, cy: cursorWorld.y, z,
                    bgColor: 0x334155, bgAlpha: 0.88,
                    above: true, fontSize: 10, fontWeight: '600',
                });
            }

            // ── "Click to place origin" tooltip when gridLine tool is active but no drawing ──
            if (this.ui.tool === 'gridLine' && !this.gridLineDrawOrigin && !this.gridLineOffsetState) {
                const tipText = this.gridLineSelectedId ? 'Click to select/drag, or click empty space for new line (Del to remove)' : 'Click to place guide line origin';
                this.drawTooltipPill({
                    text: tipText,
                    cx: cursorWorld.x, cy: cursorWorld.y, z,
                    bgColor: 0x334155, bgAlpha: 0.88,
                    fontSize: 10, fontWeight: '600',
                });
            }

            // ── Grid Line offset duplication preview ──
            if (this.ui.tool === 'gridLine' && this.gridLineOffsetState) {
                const src = this.gridLineOffsetState.sourceLine;
                const offset = this.gridLineOffsetState.currentOffset;
                const rad = src.angle * (Math.PI / 180);
                const dirX = Math.cos(rad);
                const dirY = Math.sin(rad);
                const perpX = -Math.sin(rad);
                const perpY = Math.cos(rad);

                // Ghost dashed line at offset position
                const ghostOX = src.origin.x + perpX * offset;
                const ghostOY = src.origin.y + perpY * offset;
                const gx1 = ghostOX - dirX * BIG;
                const gy1 = ghostOY - dirY * BIG;
                const gx2 = ghostOX + dirX * BIG;
                const gy2 = ghostOY + dirY * BIG;
                const dashLen = 8 / z;
                const gapLen = 6 / z;
                this.drawDashedLine(gx1, gy1, gx2, gy2, dashLen, gapLen, 0x2ECC71, 1.5 / z, 0.7);

                // Arrow line from source to ghost (perpendicular)
                // Project cursor onto the source line for the arrow origin
                const t = (mx - src.origin.x) * dirX + (my - src.origin.y) * dirY;
                const arrowStartX = src.origin.x + dirX * t;
                const arrowStartY = src.origin.y + dirY * t;
                const arrowEndX = arrowStartX + perpX * offset;
                const arrowEndY = arrowStartY + perpY * offset;

                // Draw arrow line (orange/yellow as in existing project)
                this.overlayGfx.moveTo(arrowStartX, arrowStartY).lineTo(arrowEndX, arrowEndY)
                    .stroke({ color: 0xFFA000, width: 2 / z });

                // Arrow head
                const aLen = 8 / z;
                const aAngle = Math.atan2(arrowEndY - arrowStartY, arrowEndX - arrowStartX);
                const ah1x = arrowEndX - aLen * Math.cos(aAngle - 0.4);
                const ah1y = arrowEndY - aLen * Math.sin(aAngle - 0.4);
                const ah2x = arrowEndX - aLen * Math.cos(aAngle + 0.4);
                const ah2y = arrowEndY - aLen * Math.sin(aAngle + 0.4);
                this.overlayGfx.moveTo(arrowEndX, arrowEndY).lineTo(ah1x, ah1y)
                    .stroke({ color: 0xFFA000, width: 2 / z });
                this.overlayGfx.moveTo(arrowEndX, arrowEndY).lineTo(ah2x, ah2y)
                    .stroke({ color: 0xFFA000, width: 2 / z });

                // Endpoints dots
                this.overlayGfx.circle(arrowStartX, arrowStartY, 3.5 / z)
                    .fill({ color: 0xFFA000 });
                this.overlayGfx.circle(arrowEndX, arrowEndY, 3.5 / z)
                    .fill({ color: 0x2ECC71 });

                // Measurement label (white rect with green border, green text with distance)
                const absDist = Math.abs(offset);
                const distStr = formatDimension(absDist, this.ui.unit as any);
                const labelMidX = (arrowStartX + arrowEndX) / 2;
                const labelMidY = (arrowStartY + arrowEndY) / 2;

                const lblFontSize = 12 / z;
                const lbl = this.getOverlayText({
                    text: distStr, targetSize: lblFontSize,
                    fill: 0x2ECC71, fontFamily: 'Inter, sans-serif', fontWeight: 'bold',
                });
                const lblPadX = 8 / z;
                const lblPadY = 4 / z;
                const lblW = lbl.width + lblPadX * 2;
                const lblH = lbl.height + lblPadY * 2;
                // White background with green border
                this.overlayGfx.roundRect(labelMidX - lblW / 2, labelMidY - lblH / 2, lblW, lblH, 4 / z)
                    .fill({ color: 0xFFFFFF })
                    .stroke({ color: 0x2ECC71, width: 1 / z });
                lbl.position.set(labelMidX, labelMidY);
            }
        }

        // ═══════════════════════════════════════════════════════════════════════
        // DIMENSION TOOL — placed annotations + preview during 3-phase drawing
        // ═══════════════════════════════════════════════════════════════════════
        {
            const z = this.ui.zoom;
            const mx = this.mouse.x;
            const my = this.mouse.y;
            const DIM_COLOR = this.ui.theme === 'dark' ? 0xE8A838 : 0x974C00; // golden/brown for placed dimensions
            const DIM_PREVIEW = this.ui.theme === 'dark' ? 0x5DADE2 : 0x1979F7; // blue for preview
            const DIM_SELECTED = this.ui.theme === 'dark' ? 0x5DADE2 : 0x1979F7;
            const DIM_HOVERED = 0x15F5BA; // teal/green for hover (matches existing project)

            // Helper: render a complete dimension annotation
            const drawDim = (
                p1: { x: number; y: number }, p2: { x: number; y: number },
                offset: number, color: number, labelColor: number, isPreview: boolean
            ) => {
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const dist = Math.hypot(dx, dy);
                if (dist < 1) return;

                const angle = Math.atan2(dy, dx);
                const perpX = -Math.sin(angle);
                const perpY = Math.cos(angle);
                const dirX = dx / dist;
                const dirY = dy / dist;

                // Dimension line endpoints (offset from baseline)
                const dp1x = p1.x + perpX * offset;
                const dp1y = p1.y + perpY * offset;
                const dp2x = p2.x + perpX * offset;
                const dp2y = p2.y + perpY * offset;

                const strokeW = 1 / z;
                const tickSize = 4 / z;
                const slashSize = tickSize * 1.5;

                // Extension lines (from baseline points to dimension line)
                if (Math.abs(offset) > 1) {
                    // Extend extension lines slightly past the dimension line
                    const ext = 4 / z * Math.sign(offset);
                    this.overlayGfx.moveTo(p1.x, p1.y).lineTo(dp1x + perpX * ext, dp1y + perpY * ext)
                        .stroke({ color, width: strokeW * 0.7, alpha: 0.6 });
                    this.overlayGfx.moveTo(p2.x, p2.y).lineTo(dp2x + perpX * ext, dp2y + perpY * ext)
                        .stroke({ color, width: strokeW * 0.7, alpha: 0.6 });
                }

                // Dimension line
                this.overlayGfx.moveTo(dp1x, dp1y).lineTo(dp2x, dp2y)
                    .stroke({ color, width: strokeW });

                // Tick marks (diagonal slash at each end)
                const drawTick = (px: number, py: number) => {
                    const s1x = px - (dirX + perpX) * (slashSize / 2);
                    const s1y = py - (dirY + perpY) * (slashSize / 2);
                    const s2x = px + (dirX + perpX) * (slashSize / 2);
                    const s2y = py + (dirY + perpY) * (slashSize / 2);
                    this.overlayGfx.moveTo(s1x, s1y).lineTo(s2x, s2y)
                        .stroke({ color, width: strokeW * 1.5 });
                };
                drawTick(dp1x, dp1y);
                drawTick(dp2x, dp2y);

                // Distance label at midpoint
                const midX = (dp1x + dp2x) / 2;
                const midY = (dp1y + dp2y) / 2;
                const dimStr = formatDimension(dist, this.ui.unit as any);
                const textGap = 10 / z;
                // Position label on the side opposite to the offset
                const labelOffX = -perpX * textGap;
                const labelOffY = -perpY * textGap;

                // Only show label if segment is long enough
                const basePx = 12;
                const screenFontSize = Math.min(16, Math.max(10, basePx * Math.pow(z, 0.25)));
                const scaledFontSize = screenFontSize / z;
                const approxTextWidth = dimStr.length * scaledFontSize * 0.6;
                if (dist > approxTextWidth * 1.2) {
                    const lbl = this.getOverlayText({
                        text: isPreview ? `${dimStr}` : dimStr,
                        targetSize: scaledFontSize,
                        fill: labelColor,
                        fontFamily: 'Inter, sans-serif',
                        fontWeight: 'bold',
                    });
                    let textAngle = angle;
                    if (textAngle > Math.PI / 2 || textAngle < -Math.PI / 2) textAngle += Math.PI;
                    lbl.rotation = textAngle;
                    lbl.position.set(midX + labelOffX, midY + labelOffY);
                }
            };

            // ── Draw placed dimension annotations ──
            for (const dim of this.dimensions) {
                const isSelected = dim.id === this.dimSelectedId;
                const isHovered = dim.id === this.dimHoveredId && !isSelected;
                const color = isSelected ? DIM_SELECTED : isHovered ? DIM_HOVERED : DIM_COLOR;
                const labelColor = isSelected ? DIM_SELECTED : isHovered ? DIM_HOVERED : 0x000000;
                drawDim(dim.p1, dim.p2, dim.offset, color, labelColor, false);

                // Draw selection/hover highlight: thicker line + endpoint circles
                if (isSelected || isHovered) {
                    const angle2 = Math.atan2(dim.p2.y - dim.p1.y, dim.p2.x - dim.p1.x);
                    const pxS = -Math.sin(angle2);
                    const pyS = Math.cos(angle2);
                    const sdp1x = dim.p1.x + pxS * dim.offset;
                    const sdp1y = dim.p1.y + pyS * dim.offset;
                    const sdp2x = dim.p2.x + pxS * dim.offset;
                    const sdp2y = dim.p2.y + pyS * dim.offset;
                    const hlColor = isSelected ? DIM_SELECTED : DIM_HOVERED;
                    // Highlight line
                    this.overlayGfx.moveTo(sdp1x, sdp1y).lineTo(sdp2x, sdp2y)
                        .stroke({ color: hlColor, width: 3 / z, alpha: 0.3 });
                    // Endpoint circles
                    this.overlayGfx.circle(sdp1x, sdp1y, 4 / z)
                        .fill({ color: hlColor });
                    this.overlayGfx.circle(sdp2x, sdp2y, 4 / z)
                        .fill({ color: hlColor });
                }
            }

            // ── Preview during drawing ──
            if (this.ui.tool === 'dimension') {
                // Draw snap indicators for nearby wall endpoints
                const dimSnap = this.dimensionSnapToWallEndpoints(mx, my);
                if (dimSnap) {
                    const snapSize = 5 / z;
                    if (dimSnap.type === 'endpoint' || dimSnap.type === 'vertex') {
                        // Square indicator for endpoint
                        this.overlayGfx.rect(dimSnap.x - snapSize, dimSnap.y - snapSize, snapSize * 2, snapSize * 2)
                            .fill({ color: 0xFFFFFF })
                            .stroke({ color: DIM_PREVIEW, width: 1.5 / z });
                    } else if (dimSnap.type === 'midpoint') {
                        // Triangle indicator for midpoint
                        this.overlayGfx
                            .moveTo(dimSnap.x, dimSnap.y - snapSize)
                            .lineTo(dimSnap.x + snapSize, dimSnap.y + snapSize)
                            .lineTo(dimSnap.x - snapSize, dimSnap.y + snapSize)
                            .closePath()
                            .fill({ color: 0xFFFFFF })
                            .stroke({ color: DIM_PREVIEW, width: 1.5 / z });
                    }
                    // Snap type label
                    const snapLabel = dimSnap.type === 'endpoint' ? 'Endpoint' : dimSnap.type === 'midpoint' ? 'Midpoint' : 'Vertex';
                    const sLbl = this.getOverlayText({
                        text: snapLabel, targetSize: 9 / z,
                        fill: DIM_PREVIEW, fontFamily: 'Inter, sans-serif', fontWeight: '600',
                    });
                    sLbl.position.set(dimSnap.x, dimSnap.y + snapSize + 8 / z);
                }

                if (this.dimDrawP1 && !this.dimDrawP2) {
                    // Phase 2: show preview line from p1 to cursor
                    const previewP2 = { x: mx, y: my };
                    drawDim(this.dimDrawP1, previewP2, 0, DIM_PREVIEW, 0x1E40AF, true);

                    // Start point indicator
                    this.overlayGfx.circle(this.dimDrawP1.x, this.dimDrawP1.y, 5 / z)
                        .stroke({ color: DIM_PREVIEW, width: 2 / z });

                    // Tooltip
                    this.drawTooltipPill({
                        text: 'Click to set endpoint (Shift for ortho)',
                        cx: cursorWorld.x, cy: cursorWorld.y, z,
                        bgColor: 0x334155, bgAlpha: 0.88,
                        above: true, fontSize: 10, fontWeight: '600',
                    });

                } else if (this.dimDrawP1 && this.dimDrawP2) {
                    // Phase 3: show dimension with live offset
                    drawDim(this.dimDrawP1, this.dimDrawP2, this.dimDrawOffset, DIM_PREVIEW, 0x1E40AF, true);

                    // Start + end point indicators
                    this.overlayGfx.circle(this.dimDrawP1.x, this.dimDrawP1.y, 5 / z)
                        .stroke({ color: DIM_PREVIEW, width: 2 / z });
                    this.overlayGfx.circle(this.dimDrawP2.x, this.dimDrawP2.y, 5 / z)
                        .stroke({ color: DIM_PREVIEW, width: 2 / z });

                    // Tooltip
                    this.drawTooltipPill({
                        text: 'Move to set offset, click to confirm (Esc to cancel)',
                        cx: cursorWorld.x, cy: cursorWorld.y, z,
                        bgColor: 0x334155, bgAlpha: 0.88,
                        above: true, fontSize: 10, fontWeight: '600',
                    });

                } else if (!this.dimDrawP1) {
                    // Idle: show "Click on wall endpoint" tooltip
                    this.drawTooltipPill({
                        text: dimSnap ? 'Click to set start point' : 'Move near a wall endpoint to start',
                        cx: cursorWorld.x, cy: cursorWorld.y, z,
                        bgColor: 0x334155, bgAlpha: 0.88,
                        fontSize: 10, fontWeight: '600',
                    });
                }
            }
        }

        // Hole preview
        if (this.previewHole) {
            if (this.previewHole.wallId && this.activeLayer.lines[this.previewHole.wallId]) {
                // Snapped to wall
                const pts = computeHolePoints(
                    this.activeLayer.lines[this.previewHole.wallId],
                    this.activeLayer.vertices,
                    this.previewHole.offset,
                    this.previewHole.width
                );
                if (pts) drawHolePreview2D(this.overlayGfx, { ...this.previewHole, ...pts, zoom: this.ui.zoom });
            } else if (!this.previewHole.wallId && this.previewHole.x !== undefined && this.previewHole.y !== undefined) {
                // Floating ghost
                const cx = this.previewHole.x;
                const cy = this.previewHole.y;
                const hw = this.previewHole.width / 2;
                const ht = (this.previewHole.thickness || 200) / 2;
                const angle = this.previewHole.angle || 0;

                const ux = Math.cos(angle);
                const uy = Math.sin(angle);
                const vx = -uy;
                const vy = ux;

                const topL = { x: cx - hw * ux + ht * vx, y: cy - hw * uy + ht * vy };
                const topR = { x: cx + hw * ux + ht * vx, y: cy + hw * uy + ht * vy };
                const botL = { x: cx - hw * ux - ht * vx, y: cy - hw * uy - ht * vy };
                const botR = { x: cx + hw * ux - ht * vx, y: cy + hw * uy - ht * vy };

                drawHolePreview2D(this.overlayGfx, {
                    ...this.previewHole,
                    topL, topR, botL, botR, zoom: this.ui.zoom
                });
            }
        }

        // Item preview
        if (this.previewItem) {
            this.overlayGfx.position.set(this.previewItem.x, this.previewItem.y);
            this.overlayGfx.rotation = this.previewItem.rotation;

            // Note: params.x and params.y are 0 from the UI store initially.
            // If they are 0, they draw relative to this translated position perfectly.
            drawItemPreview2D({ gfx: this.overlayGfx, ...this.previewItem, zoom: this.ui.zoom });

            const mt = this.previewItem.mounting_type;
            const textString = this.previewItem.name || (mt === 'wall_mount' || mt === 'wall_mounted' ? 'Line Mounted' : 'Layer Item');
            const lbl = this.getOverlayText({
                text: textString,
                targetSize: 12 / this.ui.zoom,
                fill: 0x000000,
                fontFamily: 'Inter, sans-serif'
            });
            // Ensure proper wrapping and alignment
            lbl.style.wordWrap = true;
            lbl.style.wordWrapWidth = (this.previewItem.width || 1000) - (10 / this.ui.zoom);
            lbl.style.align = 'center';

            // By setting position to previewItem's x,y we essentially put it where drawItemPreview2D centers it:
            // (Actually drawItemPreview2D uses params.x and params.y, so we should too!)
            const px = this.previewItem.x || 0;
            const py = this.previewItem.y || 0;
            // The item drawing is centered at (px, py) relative to overlayGfx
            lbl.position.set(px, py);

            // To prevent text from spinning with the item (optional but better legibility), we could invert rotation.
            // But if the box rotates, the wrapped text should probably rotate to stay inside it.
            lbl.rotation = 0;

            this.overlayGfx.position.set(0, 0);
            this.overlayGfx.rotation = 0;
        }

        // Structure preview
        if (this.previewStructure && this.ui.tool === 'structure') {
            const ps = this.previewStructure;
            const sw = Math.abs(ps.properties?.width?.length ?? ps.width ?? 500);
            const sd = Math.abs(ps.properties?.depth?.length ?? ps.depth ?? 500);
            const sType = ps.structure_type || 'squarecolumn';
            const px = ps.x || 0;
            const py = ps.y || 0;
            const rot = ps.rotation || 0;

            if (sType === 'staircase') {
                if (this.previewStructureGfx) {
                    this.previewStructureGfx.visible = true;
                    this.previewStructureGfx.position.set(px, py);
                    this.previewStructureGfx.rotation = rot;
                    this.previewStructureGfx.scale.set(ps.flipX ? -1 : 1, ps.flipZ ? -1 : 1);
                    this.drawStructureShape(this.previewStructureGfx, sType, sw, sd, false, ps, undefined, this.ui.zoom);
                }

                const bounds = this.getStructureLocalBounds(ps);
                const localTopY = bounds.minY;
                const lbl = this.getOverlayText({
                    text: this.getStructureLabel(sType),
                    targetSize: 12 / this.ui.zoom,
                    fill: 0x1E8F82,
                    fontFamily: 'Inter, sans-serif'
                });

                const cos = Math.cos(rot);
                const sin = Math.sin(rot);
                const labelOffsetY = localTopY - 16 / this.ui.zoom;
                const scaledOffsetY = labelOffsetY * (ps.flipZ ? -1 : 1);

                lbl.position.set(px - sin * scaledOffsetY, py + cos * scaledOffsetY);
                lbl.anchor.set(0.5);
                lbl.rotation = 0;
            } else {
                if (sType === 'circlecolumn') {
                    if (this.previewStructureGfx) {
                        this.previewStructureGfx.visible = true;
                        this.previewStructureGfx.position.set(px, py);
                        this.previewStructureGfx.rotation = rot;
                        this.previewStructureGfx.scale.set(ps.flipX ? -1 : 1, ps.flipZ ? -1 : 1);
                        const radius = Math.min(sw, sd) / 2;
                        this.previewStructureGfx.circle(0, 0, radius)
                            .fill({ color: 0xA7F3D0, alpha: 0.45 })
                            .stroke({ color: 0x0ea5a4, width: 2, alignment: 0 });
                        // Dashed border
                        this.previewStructureGfx.circle(0, 0, radius + 4)
                            .stroke({ color: 0x0ea5a4, width: 1, alignment: 0 });
                    }
                } else {
                    if (this.previewStructureGfx) {
                        this.previewStructureGfx.visible = false;
                    }
                    const cos = Math.cos(rot);
                    const sin = Math.sin(rot);
                    const corners = [
                        { x: px + cos * (-sw / 2) - sin * (-sd / 2), y: py + sin * (-sw / 2) + cos * (-sd / 2) },
                        { x: px + cos * (sw / 2) - sin * (-sd / 2), y: py + sin * (sw / 2) + cos * (-sd / 2) },
                        { x: px + cos * (sw / 2) - sin * (sd / 2), y: py + sin * (sw / 2) + cos * (sd / 2) },
                        { x: px + cos * (-sw / 2) - sin * (sd / 2), y: py + sin * (-sw / 2) + cos * (sd / 2) }
                    ];

                    this.overlayGfx.beginPath();
                    this.overlayGfx.moveTo(corners[0].x, corners[0].y);
                    for (let i = 1; i < 4; i++) this.overlayGfx.lineTo(corners[i].x, corners[i].y);
                    this.overlayGfx.closePath();
                    this.overlayGfx.fill({ color: 0xA7F3D0, alpha: 0.45 });
                    this.overlayGfx.stroke({ color: 0x0ea5a4, width: 2, alignment: 0 });

                    // Dashed outer border
                    const pad = 4;
                    const dCorners = [
                        { x: px + cos * (-sw / 2 - pad) - sin * (-sd / 2 - pad), y: py + sin * (-sw / 2 - pad) + cos * (-sd / 2 - pad) },
                        { x: px + cos * (sw / 2 + pad) - sin * (-sd / 2 - pad), y: py + sin * (sw / 2 + pad) + cos * (-sd / 2 - pad) },
                        { x: px + cos * (sw / 2 + pad) - sin * (sd / 2 + pad), y: py + sin * (sw / 2 + pad) + cos * (sd / 2 + pad) },
                        { x: px + cos * (-sw / 2 - pad) - sin * (sd / 2 + pad), y: py + sin * (-sw / 2 - pad) + cos * (sd / 2 + pad) }
                    ];
                    this.overlayGfx.moveTo(dCorners[0].x, dCorners[0].y);
                    for (let i = 1; i < 4; i++) this.overlayGfx.lineTo(dCorners[i].x, dCorners[i].y);
                    this.overlayGfx.closePath();
                    this.overlayGfx.stroke({ color: 0x0ea5a4, width: 1, alignment: 0 });
                }

                const lbl = this.getOverlayText({
                    text: this.getStructureLabel(sType),
                    targetSize: 12 / this.ui.zoom,
                    fill: 0x1E8F82,
                    fontFamily: 'Inter, sans-serif'
                });
                lbl.position.set(px, py - sd / 2 - 16 / this.ui.zoom);
                lbl.anchor.set(0.5);
                lbl.rotation = 0;
            }
        } else {
            if (this.previewStructureGfx) {
                this.previewStructureGfx.visible = false;
            }
        }

        if (this.app?.renderer) {
            this.flushRenderQueue();
            this.app.render();
        }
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
            case 'PATCH_REFERENCE_FLOOR':
                editor.applyReferenceFloor(e.data.payload);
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
            case 'FORCE_RENDER':
                editor.forceRender();
                break;
            case 'ESCAPE_KEY':
                editor.handleEscape();
                break;
            case 'DELETE_KEY':
                editor.handleDelete();
                break;
            case 'PAN_BY_KEY':
                editor.handlePanByKey(e.data.payload.dx, e.data.payload.dy);
                break;
            case 'CONFIRM_DIMENSION_EDIT':
                editor.handleConfirmDimensionEdit(e.data.payload);
                break;
            case 'CONFIRM_DRAWING_LENGTH':
                editor.handleConfirmDrawingLength(e.data.payload.lengthMm);
                break;
            case 'GRID_LINE_DELETE_BY_ID':
                editor.handleDeleteGridLineById(e.data.payload.lineId);
                break;
            case 'DIMENSION_DELETE_BY_ID':
                editor.handleDeleteDimensionById(e.data.payload.dimId);
                break;
            case 'CONFIRM_DIMENSION_ANNOTATION_EDIT':
                editor.handleConfirmDimensionAnnotationEdit(e.data.payload);
                break;
            case 'UNDO_OVERLAY':
                editor.handleOverlayUndo();
                break;
            case 'REDO_OVERLAY':
                editor.handleOverlayRedo();
                break;
            case 'LOAD_OVERLAY_DATA':
                editor.handleLoadOverlayData(e.data.payload);
                break;
            case 'IMAGE_LOADED':
                editor.handleImageLoaded(e.data.payload.id, e.data.payload.bitmap);
                break;
            case 'IMAGE_ERROR':
                editor.handleImageError(e.data.payload.id);
                break;
            // ── Camera Studio ───────────────────────────────────────────────
            case 'ENTER_CAMERA_STUDIO':
                editor.enterCameraStudio();
                break;
            case 'EXIT_CAMERA_STUDIO':
                editor.exitCameraStudio();
                break;
            case 'CAMERA_PATH_UPDATE':
                editor.updateCameraPath(e.data.payload);
                break;
            case 'CAMERA_INDICATOR_UPDATE':
                editor.updateCameraIndicator(e.data.payload);
                break;
            case 'FIT_TO_VIEW':
                editor.fitToView((e.data as any).payload?.mode);
                break;
            case 'SET_PREVIEW_MODE':
                editor.setPreviewMode(!!(e.data as any).payload?.enabled);
                break;
        }
    } catch (err) {
        console.error('[EditorWorker] uncaught error in message handler', e.data.type, err);
    }
};

// CACHE BUSTER: 99428594
