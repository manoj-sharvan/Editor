import React, { useRef, useCallback, useEffect, useLayoutEffect, useState, useMemo } from 'react';
import type { Line, LineMaterial } from '../../../core/models/Line';
import type { Area, CustomShape, PavingPattern } from '../../../core/models/Area';
import type { Hole } from '../../../core/models/Hole';
import type { Item } from '../../../core/models/Item';
import { getPavingTiles } from '../../../core/paving/pavingPatterns';
import type { Vertex } from '../../../core/models/Vertex';
import type { EditorMode } from '../shared/editorTypes';
import type { DrawPoint, SplitLine, DrawMode } from './useFloorDrawingMode';
import { formatDimension } from '../../../core/utils/units';
import type { Unit } from '../../../core/utils/units';
import { computeJoins } from '../../../core/geometry/wallGeometry';
import { isPointInPolygon } from '../../../core/geometry/polygonUtils';
import { buildShapeFromDrag } from '../../../core/geometry/shapeBuilders';
import { getFullImageUrl } from '../../../core/utils/imageUtils';
import {
    FALLBACK_WALL_WIDTH, DEFAULT_WALL_HEIGHT, FALLBACK_FILL_COLOR,
    ACCENT_TEAL, DARK_SLATE, CANVAS_BG_COLOR,
    ZOOM_WHEEL_IN_FACTOR, ZOOM_WHEEL_OUT_FACTOR, ZOOM_BUTTON_FACTOR, ZOOM_MAX, ZOOM_MIN,
    FIT_SCALE_FACTOR,
    GRID_STEP_PX, GRID_MAJOR_MULTIPLIER, GRID_MINOR_COLOR, GRID_MINOR_LINE_WIDTH, GRID_MAJOR_COLOR, GRID_MAJOR_LINE_WIDTH,
    DIM_LINE_STROKE_WIDTH, DIM_OFFSET_PX, DIM_TICK_SIZE_PX, DIM_TEXT_OFFSET_PX, DIM_FONT_SIZE_PX, DIM_MIN_FONT_SIZE_PX,
    WALL_DIM_TICK_LEN, WALL_DIM_LINE_COLOR, WALL_DIM_TEXT_COLOR,
    FLOOR_BORDER_COLOR, WALL_BAND_FILL_COLOR,
    SHAPE_TILE_SIZE_MM, SHAPE_FALLBACK_FILL,
    DRAW_SEGMENT_COLOR,
} from '../../../core/constants/materialConstants';
import { ZoomIn, ZoomOut } from '@mui/icons-material';

interface MaterialEditorCanvasProps {
    element?: Line;
    area?: Area;
    vertices: Record<string, Vertex>;
    unit: Unit;
    side: 'inner' | 'outer';
    /** All lines in the active layer — needed for miter join computation */
    allLines: Record<string, Line>;
    editorMode?: EditorMode;
    currentMaterial: LineMaterial;
    // Floor drawing state
    isDrawingMode?: boolean;
    drawMode?: DrawMode;
    drawPoints?: DrawPoint[];
    currentMousePos?: DrawPoint | null;
    /** Primitive drag-draw preview anchors (world coords). */
    dragStart?: { x: number; y: number } | null;
    dragCurrent?: { x: number; y: number } | null;
    customShapes?: CustomShape[];
    selectedShapeId?: string | null;
    onCanvasClick?: (worldPt: { x: number; y: number }, zoom: number) => void;
    onCanvasMouseMove?: (worldPt: { x: number; y: number }, zoom: number) => void;
    onRightClick?: () => void;
    onCanvasDrop?: (worldPt: { x: number; y: number }, e: React.DragEvent) => void;
    /** Primitive drag-draw pointer hooks (rectangle/circle/hexagon). */
    onPrimitivePointerDown?: (worldPt: { x: number; y: number }) => boolean;
    onPrimitivePointerUp?: (worldPt: { x: number; y: number }) => boolean;
    // Inner polygon (inset from wall centerlines by half wall thickness)
    innerFloorPolygon?: { x: number; y: number }[];
    // Split line interaction
    splitLines?: SplitLine[];
    selectedSplitLineId?: string | null;
    onSplitLineDragStart?: (lineId: string) => void;
    onSplitLineDrag?: (lineId: string, delta: { x: number; y: number }) => void;
    onSplitLineDragEnd?: () => void;
    // Shape move (drag)
    onShapeDragStart?: (shapeId: string) => void;
    onShapeDrag?: (shapeId: string, delta: { x: number; y: number }) => void;
    onShapeDragEnd?: () => void;
    // Edge drag (resize)
    hoveredEdge?: { shapeId: string; edgeIndex: number } | null;
    onEdgeHover?: (edge: { shapeId: string; edgeIndex: number } | null) => void;
    onEdgeDragStart?: (shapeId: string, edgeIndex: number, isVertical: boolean, clientX: number, clientY: number) => void;
    onEdgeDragMove?: (clientX: number, clientY: number, worldScale: number) => void;
    onEdgeDragEnd?: () => void;
    wallTopOffsets?: { left: number; center: number; right: number; centerX?: number };
    onWallTopOffsetsChange?: (next: { left: number; center: number; right: number; centerX?: number }) => void;
    /** Paving pattern overlay for floor / external area surfaces. */
    paving?: PavingPattern;
    /** Grout/gap width between paving tiles in scene units (mm). 0 = no visible grout. */
    pavingGapMm?: number;
    /** Grout/gap stroke color (hex). */
    pavingGapColor?: string;
    /** Fires when the user clicks inside the floor polygon (but not on a shape) — used to open the paving panel. */
    onAreaClick?: () => void;
    /** Holes (doors/windows/containers) belonging to the current wall — rendered as cut-outs on the surface. */
    wallHoles?: Hole[];
    /** Items mounted on the current wall (parent_wall_id === wall.id) — rendered as movable rectangles. */
    wallItems?: Item[];
    /** Currently selected wall object (item or hole). */
    selectedWallObject?: { kind: 'item' | 'hole'; id: string } | null;
    /** Fires when a wall object (item or hole) is clicked. Pass null to deselect. */
    onWallObjectSelect?: (sel: { kind: 'item' | 'hole'; id: string } | null) => void;
    /** Drag delta callback for wall items / holes; delta is in wall-surface mm (dx along wall, dy = altitude). */
    onWallObjectDrag?: (sel: { kind: 'item' | 'hole'; id: string }, deltaWallMm: { x: number; y: number }) => void;
    /** End of wall-object drag session. */
    onWallObjectDragEnd?: () => void;
}

/**
 * 2D surface canvas rendered with native Canvas2D.
 * Wall mode: Shows the surface rectangle (width x height) with dimension annotations.
 * Floor mode: Shows the floor polygon with dimension annotations per edge.
 *
 * Performance: All drawing is in a single rAF; no React re-renders during zoom/pan.
 */
export const MaterialEditorCanvas: React.FC<MaterialEditorCanvasProps> = React.memo(({
    element,
    area,
    vertices,
    unit,
    side,
    allLines,
    editorMode = 'wall',
    currentMaterial,
    isDrawingMode = false,
    drawMode = 'polyline',
    drawPoints = [],
    currentMousePos = null,
    dragStart = null,
    dragCurrent = null,
    customShapes = [],
    selectedShapeId = null,
    onCanvasClick,
    onCanvasMouseMove,
    onRightClick,
    onCanvasDrop,
    onPrimitivePointerDown,
    onPrimitivePointerUp,
    innerFloorPolygon,
    splitLines = [],
    selectedSplitLineId = null,
    onSplitLineDragStart,
    onSplitLineDrag,
    onSplitLineDragEnd,
    onShapeDragStart,
    onShapeDrag,
    onShapeDragEnd,
    hoveredEdge = null,
    onEdgeHover,
    onEdgeDragStart,
    onEdgeDragMove,
    onEdgeDragEnd,
    wallTopOffsets,
    onWallTopOffsetsChange,
    paving = 'none',
    pavingGapMm = 0,
    pavingGapColor = '#000000',
    onAreaClick,
    wallHoles,
    wallItems,
    selectedWallObject,
    onWallObjectSelect,
    onWallObjectDrag,
    onWallObjectDragEnd,
}) => {
    const isFloor = editorMode === 'floor' || editorMode === 'ceiling' || editorMode === 'external_area';
    const hasShapeSupport = isFloor || editorMode === 'wall';
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const stateRef = useRef({ zoom: 1, panX: 0, panY: 0 });
    const [zoomDisplay, setZoomDisplay] = useState(100);
    const isPanning = useRef(false);
    const [isPanningState, setIsPanningState] = useState(false);
    const panStart = useRef({ x: 0, y: 0, px: 0, py: 0 });
    const rafId = useRef(0);

    // Floor transform cache: used to convert canvas coords → world coords
    const floorTransformRef = useRef({ polyCX: 0, polyCY: 0, scale: 1, cx: 0, cy: 0 });

    // Split-line drag: tracks lineId + client-space drag origin
    const splitLineDragRef = useRef<{ lineId: string; startClientX: number; startClientY: number } | null>(null);
    // Shape drag: tracks shapeId + client-space drag origin
    const shapeDragRef = useRef<{ shapeId: string; startClientX: number; startClientY: number } | null>(null);
    // Wall-object drag (item / hole): tracks selection + client-space drag origin
    const wallObjectDragRef = useRef<{ sel: { kind: 'item' | 'hole'; id: string }; startClientX: number; startClientY: number } | null>(null);
    // Edge drag ref (set to non-null during an active edge resize)
    const edgeDragActiveRef = useRef(false);
    /** True while a primitive (rect/circle/hex) drag is in progress. */
    const primitiveDragActiveRef = useRef(false);
    const wallTopDotDragRef = useRef<{
        key: 'left' | 'center' | 'right';
        startClientX: number;
        startClientY: number;
        startDisplayOffsets: { left: number; center: number; right: number; centerX: number };
    } | null>(null);

    // Hidden <img> element for texture loading
    const hiddenImgRef = useRef<HTMLImageElement>(null);
    const [textureLoaded, setTextureLoaded] = useState(0);

    // Shape texture image cache
    const shapeImgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
    useEffect(() => {
        // Load texture images for custom shapes that have mapUrl
        for (const shape of customShapes) {
            const url = shape.material?.mapUrl;
            if (!url) continue;
            const resolved = getFullImageUrl(url);
            if (shapeImgCacheRef.current.has(resolved)) continue;
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => { setTextureLoaded(v => v + 1); };
            img.src = resolved;
            shapeImgCacheRef.current.set(resolved, img);
        }
    }, [customShapes]);

    // Wall-item thumbnail / SVG image cache (so we render the asset image instead of a plain rect).
    const itemImgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
    useEffect(() => {
        for (const it of (wallItems ?? [])) {
            const raw = it.asset_urls?.thumbnail_url || it.asset_urls?.SVG_URL;
            if (!raw) continue;
            const resolved = getFullImageUrl(raw);
            if (!resolved || itemImgCacheRef.current.has(resolved)) continue;
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => { setTextureLoaded(v => v + 1); };
            img.onerror = () => { /* swallow — fallback to rectangle render */ };
            img.src = resolved;
            itemImgCacheRef.current.set(resolved, img);
        }
    }, [wallItems]);

    // ── Wall metrics ──
    const surfaceMetrics = useMemo(() => {
        if (isFloor || !element) return { innerWidthMm: FALLBACK_WALL_WIDTH, outerWidthMm: FALLBACK_WALL_WIDTH, heightMm: DEFAULT_WALL_HEIGHT };

        const va = vertices[element.vertices[0]];
        const vb = vertices[element.vertices[1]];
        if (!va || !vb) return { innerWidthMm: FALLBACK_WALL_WIDTH, outerWidthMm: FALLBACK_WALL_WIDTH, heightMm: DEFAULT_WALL_HEIGHT };

        const dx = vb.x - va.x;
        const dy = vb.y - va.y;
        const centerWidth = Math.sqrt(dx * dx + dy * dy);
        const heightMm = element.properties.height.length;

        const joins = computeJoins(allLines, vertices);
        const elementJoin = joins.get(element.id);
        if (!elementJoin) {
            return { innerWidthMm: centerWidth, outerWidthMm: centerWidth, heightMm };
        }

        // Empirically (matches main 2D editor labels): .left = inner face, .right = outer face.
        const ldx = elementJoin.end.left.x - elementJoin.start.left.x;
        const ldy = elementJoin.end.left.y - elementJoin.start.left.y;
        const innerWidthMm = Math.sqrt(ldx * ldx + ldy * ldy);

        const rdx = elementJoin.end.right.x - elementJoin.start.right.x;
        const rdy = elementJoin.end.right.y - elementJoin.start.right.y;
        const outerWidthMm = Math.sqrt(rdx * rdx + rdy * rdy);

        return { innerWidthMm, outerWidthMm, heightMm };
    }, [isFloor, element, vertices, allLines]);

    // ── Floor polygon points ──
    const floorPolygon = useMemo(() => {
        if (!isFloor || !area) return null;
        const pts: { x: number; y: number }[] = [];
        for (const vid of area.vertices) {
            const v = vertices[vid];
            if (v) pts.push({ x: v.x, y: v.y });
        }
        if (pts.length < 3) return null;
        return pts;
    }, [isFloor, area, vertices]);

    const fillColor = currentMaterial.color ? `#${currentMaterial.color.replace('#', '')}` : FALLBACK_FILL_COLOR;
    const textureUrl = currentMaterial.mapUrl || '';

    const resolvedTextureUrl = useMemo(
        () => (textureUrl ? getFullImageUrl(textureUrl) : ''),
        [textureUrl],
    );

    // Wall face dimensions
    const faceWidthMm = side === 'inner' ? surfaceMetrics.innerWidthMm : surfaceMetrics.outerWidthMm;
    const faceHeightMm = surfaceMetrics.heightMm;
    const maxFaceWidthMm = Math.max(surfaceMetrics.innerWidthMm, surfaceMetrics.outerWidthMm);

    // Wall basis (unit vector along the centerline) — used to project world (x,y) onto wall-x.
    const wallBasis = useMemo(() => {
        if (isFloor || !element) return null;
        const va = vertices[element.vertices[0]];
        const vb = vertices[element.vertices[1]];
        if (!va || !vb) return null;
        const wdx = vb.x - va.x, wdy = vb.y - va.y;
        const wallLen = Math.sqrt(wdx * wdx + wdy * wdy);
        if (wallLen <= 0) return null;
        return { va, ux: wdx / wallLen, uy: wdy / wallLen, wallLen };
    }, [isFloor, element, vertices]);

    // Rectangle bounds (in wall-surface mm) for each wall-mounted item.
    // NOTE: wall-Y in this canvas is "distance from wall top" (y=0 top, y=faceHeightMm = floor),
    // but item.properties.altitude is measured FROM THE FLOOR going up. Convert here.
    const wallItemRects = useMemo(() => {
        if (!wallBasis || !wallItems || wallItems.length === 0) return [];
        const { va, ux, uy } = wallBasis;
        const innerW = surfaceMetrics.innerWidthMm;
        // Center the inner-axis range [0, innerW] within the active face canvas (innerW on
        // inner view, outerW on outer view). Symmetric inset on both sides => the hole is
        // restricted equally near each edge of the visible wall.
        const inset = Math.max(0, (faceWidthMm - innerW) / 2);
        return wallItems.map(it => {
            const tAlongRaw = (it.x - va.x) * ux + (it.y - va.y) * uy;
            const w = it.properties?.width?.length ?? 0;
            const h = it.properties?.height?.length ?? 0;
            const a = it.properties?.altitude?.length ?? 0;
            const halfW = w / 2;
            const tAlong = Math.max(halfW, Math.min(Math.max(halfW, innerW - halfW), tAlongRaw));
            const cxMm = side === 'outer'
                ? (faceWidthMm - inset - tAlong)
                : (inset + tAlong);
            return {
                id: it.id,
                x0: cxMm - halfW,
                x1: cxMm + halfW,
                y0: faceHeightMm - (a + h),
                y1: faceHeightMm - a,
            };
        });
    }, [wallBasis, wallItems, faceHeightMm, side, faceWidthMm, surfaceMetrics.innerWidthMm]);

    // Rectangle bounds (in wall-surface mm) for each hole on this wall.
    const wallHoleRects = useMemo(() => {
        if (!wallHoles || wallHoles.length === 0) return [];
        const innerW = surfaceMetrics.innerWidthMm;
        const inset = Math.max(0, (faceWidthMm - innerW) / 2);
        return wallHoles.map(h => {
            const hw = h.properties?.width?.length ?? 0;
            const hh = h.properties?.height?.length ?? 0;
            const ha = h.properties?.altitude?.length ?? 0;
            const rawOffset = h.offset ?? 0;
            const halfW = hw / 2;
            const clampedOffset = Math.max(halfW, Math.min(Math.max(halfW, innerW - halfW), rawOffset));
            const cxMm = side === 'outer'
                ? (faceWidthMm - inset - clampedOffset)
                : (inset + clampedOffset);
            return {
                id: h.id,
                name: h.name,
                x0: cxMm - halfW,
                x1: cxMm + halfW,
                y0: faceHeightMm - (ha + hh),
                y1: faceHeightMm - ha,
                valid: hw > 0 && hh > 0,
            };
        });
    }, [wallHoles, faceHeightMm, side, faceWidthMm, surfaceMetrics.innerWidthMm]);

    const handleTextureImgLoad = useCallback(() => {
        setTextureLoaded(v => v + 1);
    }, []);

    const handleTextureImgError = useCallback(() => {
        console.error('[MaterialEditorCanvas] Failed to load texture image', resolvedTextureUrl);
    }, [resolvedTextureUrl]);

    // Drawing function
    const drawRef = useRef<() => void>(() => { });
    const draw = useCallback(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return;

        const dpr = window.devicePixelRatio || 1;
        const w = container.clientWidth;
        const h = container.clientHeight;

        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
            canvas.width = w * dpr;
            canvas.height = h * dpr;
            canvas.style.width = `${w}px`;
            canvas.style.height = `${h}px`;
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const { zoom, panX, panY } = stateRef.current;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        // Background
        ctx.fillStyle = CANVAS_BG_COLOR;
        ctx.fillRect(0, 0, w, h);
        drawGrid(ctx, w, h);

        if (isFloor && floorPolygon) {
            drawFloorPolygon(ctx, w, h, zoom, panX, panY, floorPolygon, fillColor, resolvedTextureUrl, hiddenImgRef.current, currentMaterial, unit, innerFloorPolygon || floorPolygon, paving, pavingGapMm, pavingGapColor);

            // Cache transform for coord conversions
            let minX = floorPolygon[0].x, maxX = floorPolygon[0].x;
            let minY = floorPolygon[0].y, maxY = floorPolygon[0].y;
            for (const pt of floorPolygon) {
                if (pt.x < minX) minX = pt.x;
                if (pt.x > maxX) maxX = pt.x;
                if (pt.y < minY) minY = pt.y;
                if (pt.y > maxY) maxY = pt.y;
            }
            const polyW = (maxX - minX) || 1;
            const polyH = (maxY - minY) || 1;
            const polyCX = (minX + maxX) / 2;
            const polyCY = (minY + maxY) / 2;
            const padding = 100;
            const availW2 = w - padding * 2;
            const availH2 = h - padding * 2;
            const scaleBase = Math.min(availW2 / polyW, availH2 / polyH) * FIT_SCALE_FACTOR;
            const floorScale = scaleBase * zoom;
            const floorCx = w / 2 + panX;
            const floorCy = h / 2 + panY;
            floorTransformRef.current = { polyCX, polyCY, scale: floorScale, cx: floorCx, cy: floorCy };

            // Helper: world → canvas
            const toCanvas = (pt: { x: number; y: number }) => ({
                x: (pt.x - polyCX) * floorScale + floorCx,
                y: (pt.y - polyCY) * floorScale + floorCy,
            });

            // Draw custom shapes
            for (const shape of customShapes) {
                if (shape.points.length < 3) continue;
                const cPts = shape.points.map(toCanvas);
                const shapePaving = shape.paving;
                const shapePavingActive = !!shapePaving && shapePaving.pattern !== 'none';
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(cPts[0].x, cPts[0].y);
                for (let i = 1; i < cPts.length; i++) ctx.lineTo(cPts[i].x, cPts[i].y);
                ctx.closePath();

                // Try to fill with texture image first
                const shapeMapUrl = shape.material?.mapUrl;
                const resolvedShapeUrl = shapeMapUrl ? getFullImageUrl(shapeMapUrl) : '';
                const shapeTexImg = resolvedShapeUrl ? shapeImgCacheRef.current.get(resolvedShapeUrl) : null;

                if (shapeTexImg && shapeTexImg.complete && shapeTexImg.naturalWidth > 0) {
                    ctx.clip();
                    // Use per-shape repeatX/Y if set, otherwise fall back to SHAPE_TILE_SIZE_MM
                    const shapeTileMmX = (Number.isFinite(shape.material?.repeatX) && shape.material!.repeatX! > 0)
                        ? shape.material!.repeatX!
                        : SHAPE_TILE_SIZE_MM;
                    const shapeTileMmY = (Number.isFinite(shape.material?.repeatY) && shape.material!.repeatY! > 0)
                        ? shape.material!.repeatY!
                        : SHAPE_TILE_SIZE_MM;

                    if (shapePavingActive) {
                        // Per-tile rotated paving inside the shape polygon
                        const sMinX = Math.min(...shape.points.map(p => p.x));
                        const sMinY = Math.min(...shape.points.map(p => p.y));
                        const sMaxX = Math.max(...shape.points.map(p => p.x));
                        const sMaxY = Math.max(...shape.points.map(p => p.y));
                        const tiles = getPavingTiles(shapePaving!.pattern, { minX: sMinX, minY: sMinY, maxX: sMaxX, maxY: sMaxY }, shapeTileMmX, shapeTileMmY);
                        const tileWpx = shapeTileMmX * floorScale;
                        const tileHpx = shapeTileMmY * floorScale;
                        const extentPx = (shapeTileMmX + shapeTileMmY) * 2 * floorScale;
                        for (const tile of tiles) {
                            ctx.save();
                            const tpts = tile.polygon.map(toCanvas);
                            ctx.beginPath();
                            ctx.moveTo(tpts[0].x, tpts[0].y);
                            for (let i = 1; i < tpts.length; i++) ctx.lineTo(tpts[i].x, tpts[i].y);
                            ctx.closePath();
                            ctx.clip();
                            const cc = toCanvas({ x: tile.cx, y: tile.cy });
                            ctx.translate(cc.x, cc.y);
                            ctx.rotate(tile.angle);
                            for (let dx = -extentPx; dx < extentPx; dx += tileWpx) {
                                for (let dy = -extentPx; dy < extentPx; dy += tileHpx) {
                                    ctx.drawImage(shapeTexImg, dx, dy, tileWpx, tileHpx);
                                }
                            }
                            ctx.restore();
                        }
                        const gapMm = shapePaving!.gapMm ?? 0;
                        if (gapMm > 0) {
                            const gapColor = shapePaving!.gapColorMode === 'material'
                                ? (shape.material?.color ? `#${shape.material.color.replace('#', '')}` : '#000000')
                                : (shapePaving!.gapColor ?? '#000000');
                            ctx.strokeStyle = gapColor;
                            ctx.lineWidth = Math.max(0.5, gapMm * floorScale);
                            ctx.lineJoin = 'miter';
                            ctx.beginPath();
                            for (const tile of tiles) {
                                const tpts = tile.polygon.map(toCanvas);
                                ctx.moveTo(tpts[0].x, tpts[0].y);
                                for (let i = 1; i < tpts.length; i++) ctx.lineTo(tpts[i].x, tpts[i].y);
                                ctx.closePath();
                            }
                            ctx.stroke();
                        }
                    } else {
                        const sBbox = cPts.reduce((acc, p) => ({
                            l: Math.min(acc.l, p.x), t: Math.min(acc.t, p.y),
                            r: Math.max(acc.r, p.x), b: Math.max(acc.b, p.y),
                        }), { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity });
                        const sTileW = Math.max(floorScale * shapeTileMmX, 4);
                        const sTileH = Math.max(floorScale * shapeTileMmY, 4);
                        for (let tx = sBbox.l; tx < sBbox.r; tx += sTileW) {
                            for (let ty = sBbox.t; ty < sBbox.b; ty += sTileH) {
                                const dw = Math.min(sTileW, sBbox.r - tx);
                                const dh = Math.min(sTileH, sBbox.b - ty);
                                const sw = (dw / sTileW) * shapeTexImg.naturalWidth;
                                const sh = (dh / sTileH) * shapeTexImg.naturalHeight;
                                ctx.drawImage(shapeTexImg, 0, 0, sw, sh, tx, ty, dw, dh);
                            }
                        }
                    }
                } else {
                    // Fill with shape material color, or semi-transparent overlay
                    const shapeFill = shape.material?.color
                        ? `#${shape.material.color.replace('#', '')}`
                        : SHAPE_FALLBACK_FILL;
                    ctx.fillStyle = shapeFill;
                    ctx.fill();
                }
                ctx.restore();

                // Border (re-draw path outside clip)
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(cPts[0].x, cPts[0].y);
                for (let i = 1; i < cPts.length; i++) ctx.lineTo(cPts[i].x, cPts[i].y);
                ctx.closePath();
                ctx.strokeStyle = shape.id === selectedShapeId ? ACCENT_TEAL : DARK_SLATE;
                ctx.lineWidth = shape.id === selectedShapeId ? 3 : 1.5;
                if (shape.id === selectedShapeId) ctx.setLineDash([6, 3]);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.restore();

                // Per-edge highlights for the selected shape (resize handles)
                if (shape.id === selectedShapeId && !isDrawingMode) {
                    for (let ei = 0; ei < cPts.length; ei++) {
                        const enext = (ei + 1) % cPts.length;
                        const ep1 = cPts[ei], ep2 = cPts[enext];
                        const isHovered = hoveredEdge?.shapeId === shape.id && hoveredEdge.edgeIndex === ei;
                        ctx.save();
                        ctx.beginPath();
                        ctx.moveTo(ep1.x, ep1.y);
                        ctx.lineTo(ep2.x, ep2.y);
                        ctx.strokeStyle = isHovered ? ACCENT_TEAL : 'transparent';
                        ctx.lineWidth = isHovered ? Math.max(4, 5 / zoom) : 0;
                        ctx.lineCap = 'round';
                        ctx.stroke();
                        ctx.restore();
                    }
                }
            }

            // Selected split-line overlay (teal highlight + glow)
            if (!isDrawingMode && selectedSplitLineId && splitLines.length > 0) {
                const selLine = splitLines.find(l => l.id === selectedSplitLineId);
                if (selLine) {
                    const cp1 = toCanvas(selLine.p1);
                    const cp2 = toCanvas(selLine.p2);
                    ctx.save();
                    ctx.strokeStyle = ACCENT_TEAL;
                    ctx.lineWidth = Math.max(3, 4 / zoom);
                    ctx.lineCap = 'round';
                    ctx.shadowColor = 'rgba(41,176,161,0.55)';
                    ctx.shadowBlur = 8;
                    ctx.beginPath();
                    ctx.moveTo(cp1.x, cp1.y);
                    ctx.lineTo(cp2.x, cp2.y);
                    ctx.stroke();
                    ctx.restore();
                }
            }

            // Hovered edge highlight (teal) during drawing mode — matches existing project
            if (isDrawingMode && currentMousePos && currentMousePos.edgeIndex !== null) {
                const innerPoly = innerFloorPolygon || floorPolygon;
                const eIdx = currentMousePos.edgeIndex;
                const eNext = (eIdx + 1) % innerPoly.length;
                const ep1 = toCanvas(innerPoly[eIdx]);
                const ep2 = toCanvas(innerPoly[eNext]);
                ctx.save();
                ctx.strokeStyle = ACCENT_TEAL;
                ctx.lineWidth = Math.max(3, 4 / zoom);
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(ep1.x, ep1.y);
                ctx.lineTo(ep2.x, ep2.y);
                ctx.stroke();
                ctx.restore();
            }

            // Draw in-progress drawing preview
            if (isDrawingMode && drawPoints.length > 0) {
                const cDrawPts = drawPoints.map(toCanvas);

                // Draw placed segments (black dashed)
                ctx.save();
                ctx.strokeStyle = DRAW_SEGMENT_COLOR;
                ctx.lineWidth = 2.5;
                ctx.setLineDash([8, 6]);
                ctx.beginPath();
                ctx.moveTo(cDrawPts[0].x, cDrawPts[0].y);
                for (let i = 1; i < cDrawPts.length; i++) ctx.lineTo(cDrawPts[i].x, cDrawPts[i].y);
                ctx.stroke();
                ctx.setLineDash([]);

                // Draw ghost line to cursor (black dashed)
                if (currentMousePos) {
                    const cMouse = toCanvas(currentMousePos);
                    ctx.setLineDash([8, 6]);
                    ctx.strokeStyle = DRAW_SEGMENT_COLOR;
                    ctx.lineWidth = 2.5;
                    ctx.beginPath();
                    ctx.moveTo(cDrawPts[cDrawPts.length - 1].x, cDrawPts[cDrawPts.length - 1].y);
                    ctx.lineTo(cMouse.x, cMouse.y);
                    ctx.stroke();
                    ctx.setLineDash([]);

                    // Mouse cursor dot (teal)
                    ctx.fillStyle = ACCENT_TEAL;
                    ctx.beginPath();
                    ctx.arc(cMouse.x, cMouse.y, 5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = '#fff';
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                }

                // Draw placed point dots (teal)
                for (let i = 0; i < cDrawPts.length; i++) {
                    ctx.fillStyle = ACCENT_TEAL;
                    ctx.beginPath();
                    ctx.arc(cDrawPts[i].x, cDrawPts[i].y, i === 0 ? 6 : 5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = '#fff';
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                }
                ctx.restore();
            }

            // Primitive drag-draw preview (rectangle/circle/hexagon)
            if (isDrawingMode && drawMode !== 'polyline' && dragStart && dragCurrent) {
                const previewPts = buildShapeFromDrag(drawMode, dragStart, dragCurrent);
                if (previewPts.length >= 3) {
                    ctx.save();
                    // Filled outline matching the polyline preview style
                    ctx.strokeStyle = DRAW_SEGMENT_COLOR;
                    ctx.fillStyle = 'rgba(41, 176, 161, 0.10)';
                    ctx.lineWidth = 2.5;
                    ctx.setLineDash([8, 6]);
                    ctx.beginPath();
                    const p0 = toCanvas(previewPts[0]);
                    ctx.moveTo(p0.x, p0.y);
                    for (let i = 1; i < previewPts.length; i++) {
                        const cp = toCanvas(previewPts[i]);
                        ctx.lineTo(cp.x, cp.y);
                    }
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                    ctx.setLineDash([]);

                    // Dashed bounding-circle for circle/hexagon (matches competitor screenshot)
                    if (drawMode === 'circle' || drawMode === 'hexagon') {
                        const r = Math.hypot(dragCurrent.x - dragStart.x, dragCurrent.y - dragStart.y);
                        const cCenter = toCanvas(dragStart);
                        ctx.strokeStyle = '#888';
                        ctx.lineWidth = 1;
                        ctx.setLineDash([4, 4]);
                        ctx.beginPath();
                        ctx.arc(cCenter.x, cCenter.y, r * floorTransformRef.current.scale, 0, Math.PI * 2);
                        ctx.stroke();
                        ctx.setLineDash([]);
                        // Center dot
                        ctx.fillStyle = ACCENT_TEAL;
                        ctx.beginPath();
                        ctx.arc(cCenter.x, cCenter.y, 4, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.restore();
                }
            }

        } else if (!isFloor && element) {
            const displayOffsets = wallTopOffsets
                ? getDisplayWallTopOffsets(side, wallTopOffsets, faceWidthMm, faceHeightMm)
                : { left: 0, center: 0, right: 0, centerX: faceWidthMm / 2 };

            drawWallRect(
                ctx,
                w,
                h,
                zoom,
                panX,
                panY,
                faceWidthMm,
                faceHeightMm,
                maxFaceWidthMm,
                fillColor,
                resolvedTextureUrl,
                hiddenImgRef.current,
                currentMaterial,
                side,
                unit,
                displayOffsets,
            );

            // Cache wall transform for coord conversions (reuse floorTransformRef — mutually exclusive with floor)
            const paddingH = 120, paddingV = 80;
            const availW2 = w - paddingH * 2;
            const availH2 = h - paddingV * 2;
            // Keep scale based on wall height so the wall never shrinks when dots go above
            const minOffsetY = Math.min(0, displayOffsets.left, displayOffsets.center, displayOffsets.right);
            const wallScaleBase = Math.min(availW2 / maxFaceWidthMm, availH2 / faceHeightMm) * FIT_SCALE_FACTOR;
            const wallScale = wallScaleBase * zoom;
            const wallCx = w / 2 + panX, wallCy = h / 2 + panY;
            // Shift center upward to keep dots visible without shrinking the wall
            const visibleCenterY = (minOffsetY + faceHeightMm) / 2;
            floorTransformRef.current = {
                polyCX: faceWidthMm / 2, polyCY: visibleCenterY,
                scale: wallScale, cx: wallCx, cy: wallCy,
            };

            const toWallCanvas = (pt: { x: number; y: number }) => ({
                x: (pt.x - faceWidthMm / 2) * wallScale + wallCx,
                y: (pt.y - visibleCenterY) * wallScale + wallCy,
            });

            if (wallTopOffsets) {
                drawWallTopControls(ctx, toWallCanvas, faceWidthMm, displayOffsets);
            }

            // Draw custom shapes on the wall surface
            for (const shape of customShapes) {
                if (shape.points.length < 3) continue;
                const cPts = shape.points.map(toWallCanvas);
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(cPts[0].x, cPts[0].y);
                for (let i = 1; i < cPts.length; i++) ctx.lineTo(cPts[i].x, cPts[i].y);
                ctx.closePath();

                const shapeMapUrl = shape.material?.mapUrl;
                const resolvedShapeUrl = shapeMapUrl ? getFullImageUrl(shapeMapUrl) : '';
                const shapeTexImg = resolvedShapeUrl ? shapeImgCacheRef.current.get(resolvedShapeUrl) : null;

                if (shapeTexImg && shapeTexImg.complete && shapeTexImg.naturalWidth > 0) {
                    ctx.clip();
                    const sBbox = cPts.reduce((acc, p) => ({
                        l: Math.min(acc.l, p.x), t: Math.min(acc.t, p.y),
                        r: Math.max(acc.r, p.x), b: Math.max(acc.b, p.y),
                    }), { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity });
                    const shapeTileMmX = (Number.isFinite(shape.material?.repeatX) && shape.material!.repeatX! > 0)
                        ? shape.material!.repeatX! : SHAPE_TILE_SIZE_MM;
                    const shapeTileMmY = (Number.isFinite(shape.material?.repeatY) && shape.material!.repeatY! > 0)
                        ? shape.material!.repeatY! : SHAPE_TILE_SIZE_MM;
                    const sTileW = Math.max(wallScale * shapeTileMmX, 4);
                    const sTileH = Math.max(wallScale * shapeTileMmY, 4);
                    for (let tx = sBbox.l; tx < sBbox.r; tx += sTileW) {
                        for (let ty = sBbox.t; ty < sBbox.b; ty += sTileH) {
                            const dw = Math.min(sTileW, sBbox.r - tx);
                            const dh = Math.min(sTileH, sBbox.b - ty);
                            const sw = (dw / sTileW) * shapeTexImg.naturalWidth;
                            const sh = (dh / sTileH) * shapeTexImg.naturalHeight;
                            ctx.drawImage(shapeTexImg, 0, 0, sw, sh, tx, ty, dw, dh);
                        }
                    }
                } else {
                    const shapeFill = shape.material?.color
                        ? `#${shape.material.color.replace('#', '')}`
                        : SHAPE_FALLBACK_FILL;
                    ctx.fillStyle = shapeFill;
                    ctx.fill();
                }
                ctx.restore();

                // Border
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(cPts[0].x, cPts[0].y);
                for (let i = 1; i < cPts.length; i++) ctx.lineTo(cPts[i].x, cPts[i].y);
                ctx.closePath();
                ctx.strokeStyle = shape.id === selectedShapeId ? ACCENT_TEAL : DARK_SLATE;
                ctx.lineWidth = shape.id === selectedShapeId ? 3 : 1.5;
                if (shape.id === selectedShapeId) ctx.setLineDash([6, 3]);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.restore();

                // Edge highlights for selected shape
                if (shape.id === selectedShapeId && !isDrawingMode) {
                    for (let ei = 0; ei < cPts.length; ei++) {
                        const enext = (ei + 1) % cPts.length;
                        const ep1 = cPts[ei], ep2 = cPts[enext];
                        const isHovered = hoveredEdge?.shapeId === shape.id && hoveredEdge.edgeIndex === ei;
                        ctx.save();
                        ctx.beginPath();
                        ctx.moveTo(ep1.x, ep1.y);
                        ctx.lineTo(ep2.x, ep2.y);
                        ctx.strokeStyle = isHovered ? ACCENT_TEAL : 'transparent';
                        ctx.lineWidth = isHovered ? Math.max(4, 5 / zoom) : 0;
                        ctx.lineCap = 'round';
                        ctx.stroke();
                        ctx.restore();
                    }
                }
            }

            // Draw holes (doors / windows / containers) on the wall surface.
            // hole.offset is in mm along the wall centerline (NOT a 0..1 fraction).
            if (wallHoleRects.length > 0) {
                for (const r of wallHoleRects) {
                    if (!r.valid) continue;
                    const tl = toWallCanvas({ x: r.x0, y: r.y1 });
                    const br = toWallCanvas({ x: r.x1, y: r.y0 });
                    const rx = Math.min(tl.x, br.x);
                    const ry = Math.min(tl.y, br.y);
                    const rw = Math.abs(br.x - tl.x);
                    const rh = Math.abs(br.y - tl.y);
                    const isSelected = selectedWallObject?.kind === 'hole' && selectedWallObject.id === r.id;
                    ctx.save();
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
                    ctx.fillRect(rx, ry, rw, rh);
                    ctx.strokeStyle = isSelected ? ACCENT_TEAL : DARK_SLATE;
                    ctx.lineWidth = isSelected ? 3 : 1.5;
                    if (isSelected) ctx.setLineDash([6, 3]);
                    ctx.strokeRect(rx, ry, rw, rh);
                    ctx.setLineDash([]);
                    const label = r.name || 'Opening';
                    ctx.fillStyle = DARK_SLATE;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    if (rw > 20 && rh > 14) {
                        const padding = 4;
                        const maxW = Math.max(0, rw - padding * 2);
                        const maxH = Math.max(0, rh - padding * 2);
                        // Word-wrap, shrinking font until lines fit inside the rect.
                        let fontSize = 11;
                        let lines: string[] = [];
                        while (fontSize >= 7) {
                            ctx.font = `600 ${fontSize}px "Nunito", sans-serif`;
                            const words = label.split(/\s+/);
                            lines = [];
                            let line = '';
                            for (const w of words) {
                                const test = line ? line + ' ' + w : w;
                                if (ctx.measureText(test).width <= maxW || !line) {
                                    line = test;
                                } else {
                                    lines.push(line);
                                    line = w;
                                }
                            }
                            if (line) lines.push(line);
                            const lineH = fontSize * 1.15;
                            const overflowsW = lines.some(l => ctx.measureText(l).width > maxW);
                            if (!overflowsW && lines.length * lineH <= maxH) break;
                            fontSize -= 1;
                        }
                        const lineH = fontSize * 1.15;
                        const totalH = lines.length * lineH;
                        const startY = ry + rh / 2 - totalH / 2 + lineH / 2;
                        ctx.save();
                        ctx.beginPath();
                        ctx.rect(rx + padding, ry + padding, maxW, maxH);
                        ctx.clip();
                        for (let i = 0; i < lines.length; i++) {
                            ctx.fillText(lines[i], rx + rw / 2, startY + i * lineH);
                        }
                        ctx.restore();
                    }
                    ctx.restore();
                }
            }

            // Draw wall-mounted items as image (or rect fallback) on the wall surface.
            if (wallItemRects.length > 0) {
                for (const r of wallItemRects) {
                    const tl = toWallCanvas({ x: r.x0, y: r.y1 });
                    const br = toWallCanvas({ x: r.x1, y: r.y0 });
                    const rx = Math.min(tl.x, br.x);
                    const ry = Math.min(tl.y, br.y);
                    const rw = Math.abs(br.x - tl.x);
                    const rh = Math.abs(br.y - tl.y);
                    if (rw <= 0 || rh <= 0) continue;
                    const item = wallItems?.find(it => it.id === r.id);
                    const isSelected = selectedWallObject?.kind === 'item' && selectedWallObject.id === r.id;
                    const rawUrl = item?.asset_urls?.thumbnail_url || item?.asset_urls?.SVG_URL;
                    const resolved = rawUrl ? getFullImageUrl(rawUrl) : '';
                    const img = resolved ? itemImgCacheRef.current.get(resolved) : null;
                    const hasImage = !!(img && img.complete && img.naturalWidth > 0);

                    if (hasImage) {
                        // Use nested save/restore so the DPR transform set at the top of draw() is preserved.
                        ctx.save();
                        const cx = rx + rw / 2;
                        const cy = ry + rh / 2;
                        ctx.translate(cx, cy);
                        ctx.scale(item?.flipX ? -1 : 1, item?.flipZ ? -1 : 1);
                        ctx.drawImage(img!, -rw / 2, -rh / 2, rw, rh);
                        ctx.restore();
                    } else {
                        // Loading fallback: faint placeholder only (no full rectangle).
                        ctx.save();
                        ctx.fillStyle = 'rgba(41, 176, 161, 0.18)';
                        ctx.fillRect(rx, ry, rw, rh);
                        const label = item?.name || 'Item';
                        ctx.fillStyle = DARK_SLATE;
                        ctx.font = '600 11px "Nunito", sans-serif';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        if (rw > 30 && rh > 16) ctx.fillText(label, rx + rw / 2, ry + rh / 2);
                        ctx.restore();
                    }

                    // Selection highlight only — no border for unselected items.
                    if (isSelected) {
                        ctx.save();
                        ctx.strokeStyle = ACCENT_TEAL;
                        ctx.lineWidth = 2;
                        ctx.setLineDash([6, 3]);
                        ctx.strokeRect(rx, ry, rw, rh);
                        ctx.setLineDash([]);
                        ctx.restore();
                    }
                }
            }

            // Drawing preview on wall
            if (isDrawingMode && drawMode !== 'polyline' && dragStart && dragCurrent) {
                const previewPts = buildShapeFromDrag(drawMode, dragStart, dragCurrent);
                if (previewPts.length >= 3) {
                    ctx.save();
                    ctx.strokeStyle = DRAW_SEGMENT_COLOR;
                    ctx.fillStyle = 'rgba(41, 176, 161, 0.10)';
                    ctx.lineWidth = 2.5;
                    ctx.setLineDash([8, 6]);
                    ctx.beginPath();
                    const p0 = toWallCanvas(previewPts[0]);
                    ctx.moveTo(p0.x, p0.y);
                    for (let i = 1; i < previewPts.length; i++) {
                        const cp = toWallCanvas(previewPts[i]);
                        ctx.lineTo(cp.x, cp.y);
                    }
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                    ctx.setLineDash([]);
                    if (drawMode === 'circle' || drawMode === 'hexagon') {
                        const r = Math.hypot(dragCurrent.x - dragStart.x, dragCurrent.y - dragStart.y);
                        const cCenter = toWallCanvas(dragStart);
                        ctx.strokeStyle = '#888';
                        ctx.lineWidth = 1;
                        ctx.setLineDash([4, 4]);
                        ctx.beginPath();
                        ctx.arc(cCenter.x, cCenter.y, r * wallScale, 0, Math.PI * 2);
                        ctx.stroke();
                        ctx.setLineDash([]);
                        ctx.fillStyle = ACCENT_TEAL;
                        ctx.beginPath();
                        ctx.arc(cCenter.x, cCenter.y, 4, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.restore();
                }
            }

            // Polyline draw preview on wall
            if (isDrawingMode && drawMode === 'polyline' && drawPoints.length > 0) {
                const cDrawPts = drawPoints.map(toWallCanvas);
                ctx.save();
                ctx.strokeStyle = DRAW_SEGMENT_COLOR;
                ctx.lineWidth = 2.5;
                ctx.setLineDash([8, 6]);
                ctx.beginPath();
                ctx.moveTo(cDrawPts[0].x, cDrawPts[0].y);
                for (let i = 1; i < cDrawPts.length; i++) ctx.lineTo(cDrawPts[i].x, cDrawPts[i].y);
                ctx.stroke();
                ctx.setLineDash([]);
                if (currentMousePos) {
                    const cMouse = toWallCanvas(currentMousePos);
                    ctx.setLineDash([8, 6]);
                    ctx.strokeStyle = DRAW_SEGMENT_COLOR;
                    ctx.lineWidth = 2.5;
                    ctx.beginPath();
                    ctx.moveTo(cDrawPts[cDrawPts.length - 1].x, cDrawPts[cDrawPts.length - 1].y);
                    ctx.lineTo(cMouse.x, cMouse.y);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.fillStyle = ACCENT_TEAL;
                    ctx.beginPath();
                    ctx.arc(cMouse.x, cMouse.y, 5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = '#fff';
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                }
                for (let i = 0; i < cDrawPts.length; i++) {
                    ctx.fillStyle = ACCENT_TEAL;
                    ctx.beginPath();
                    ctx.arc(cDrawPts[i].x, cDrawPts[i].y, i === 0 ? 6 : 5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = '#fff';
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                }
                ctx.restore();
            }
        }
    }, [isFloor, floorPolygon, element, faceWidthMm, faceHeightMm, maxFaceWidthMm, fillColor, unit, currentMaterial, side, resolvedTextureUrl, textureLoaded, isDrawingMode, drawMode, drawPoints, currentMousePos, dragStart, dragCurrent, customShapes, selectedShapeId, innerFloorPolygon, splitLines, selectedSplitLineId, hoveredEdge, wallTopOffsets, paving, pavingGapMm, pavingGapColor, wallHoleRects, wallItemRects, wallItems, selectedWallObject]);

    useLayoutEffect(() => {
        drawRef.current = draw;
    });

    const scheduleDraw = useCallback(() => {
        cancelAnimationFrame(rafId.current);
        rafId.current = requestAnimationFrame(draw);
    }, [draw]);

    useEffect(() => {
        scheduleDraw();
        const container = containerRef.current;
        if (!container) return;
        const ro = new ResizeObserver(scheduleDraw);
        ro.observe(container);
        return () => { ro.disconnect(); cancelAnimationFrame(rafId.current); };
    }, [scheduleDraw]);

    const handleWheel = useCallback((e: React.WheelEvent) => {
        e.preventDefault();
        const s = stateRef.current;
        const delta = e.deltaY > 0 ? ZOOM_WHEEL_IN_FACTOR : ZOOM_WHEEL_OUT_FACTOR;
        s.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, s.zoom * delta));
        setZoomDisplay(Math.round(s.zoom * 100));
        scheduleDraw();
    }, [scheduleDraw]);

    const handlePointerDown = useCallback((e: React.PointerEvent) => {
        if (e.button !== 0) return;
        // In drawing mode, polyline uses click; primitives use pointer-down to start a drag.
        if (isDrawingMode && hasShapeSupport) {
            if (drawMode !== 'polyline' && canvasRef.current && onPrimitivePointerDown) {
                const rect = canvasRef.current.getBoundingClientRect();
                const { polyCX, polyCY, scale, cx, cy } = floorTransformRef.current;
                if (scale > 0) {
                    const wx = (e.clientX - rect.left - cx) / scale + polyCX;
                    const wy = (e.clientY - rect.top - cy) / scale + polyCY;
                    if (onPrimitivePointerDown({ x: wx, y: wy })) {
                        primitiveDragActiveRef.current = true;
                        (e.target as HTMLElement).setPointerCapture(e.pointerId);
                    }
                }
            }
            return;
        }

        if (!isFloor && wallTopOffsets && onWallTopOffsetsChange && canvasRef.current) {
            const rect = canvasRef.current.getBoundingClientRect();
            const { polyCX, polyCY, scale, cx, cy } = floorTransformRef.current;
            if (scale > 0) {
                const wx = (e.clientX - rect.left - cx) / scale + polyCX;
                const wy = (e.clientY - rect.top - cy) / scale + polyCY;
                const hitThreshold = 14 / scale;
                const displayOffsets = getDisplayWallTopOffsets(side, wallTopOffsets, faceWidthMm, faceHeightMm);
                const dots: Array<{ key: 'left' | 'center' | 'right'; x: number; y: number }> = [
                    { key: 'left', x: 0, y: displayOffsets.left },
                    { key: 'center', x: displayOffsets.centerX, y: displayOffsets.center },
                    { key: 'right', x: faceWidthMm, y: displayOffsets.right },
                ];
                for (const dot of dots) {
                    if (Math.hypot(wx - dot.x, wy - dot.y) <= hitThreshold) {
                        wallTopDotDragRef.current = {
                            key: dot.key,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            startDisplayOffsets: displayOffsets,
                        };
                        (e.target as HTMLElement).setPointerCapture(e.pointerId);
                        return;
                    }
                }
            }
        }

        if (hasShapeSupport) {
            // Wall-object (item / hole) hit-test — wall mode only, no drawing.
            if (!isFloor && !isDrawingMode && canvasRef.current && (wallItemRects.length > 0 || wallHoleRects.length > 0)) {
                const rectW = canvasRef.current.getBoundingClientRect();
                const { polyCX: pCXw, polyCY: pCYw, scale: scW, cx: cxW, cy: cyW } = floorTransformRef.current;
                if (scW > 0) {
                    const wx = (e.clientX - rectW.left - cxW) / scW + pCXw;
                    const wy = (e.clientY - rectW.top - cyW) / scW + pCYw;
                    // Items hit-test takes priority (they sit on top of holes)
                    let hit: { kind: 'item' | 'hole'; id: string } | null = null;
                    for (let i = wallItemRects.length - 1; i >= 0; i--) {
                        const r = wallItemRects[i];
                        if (wx >= r.x0 && wx <= r.x1 && wy >= r.y0 && wy <= r.y1) {
                            hit = { kind: 'item', id: r.id };
                            break;
                        }
                    }
                    if (!hit) {
                        for (let i = wallHoleRects.length - 1; i >= 0; i--) {
                            const r = wallHoleRects[i];
                            if (!r.valid) continue;
                            if (wx >= r.x0 && wx <= r.x1 && wy >= r.y0 && wy <= r.y1) {
                                hit = { kind: 'hole', id: r.id };
                                break;
                            }
                        }
                    }
                    if (hit) {
                        onWallObjectSelect?.(hit);
                        wallObjectDragRef.current = { sel: hit, startClientX: e.clientX, startClientY: e.clientY };
                        (e.target as HTMLElement).setPointerCapture(e.pointerId);
                        return;
                    }
                    // Click on empty wall surface — clear selection if anything is selected.
                    if (selectedWallObject) onWallObjectSelect?.(null);
                }
            }
            // Priority 0: check if the pointer lands on an edge of the *selected* shape
            if (selectedShapeId && canvasRef.current && onEdgeDragStart) {
                const selShape = customShapes.find(s => s.id === selectedShapeId);
                if (selShape && selShape.points.length >= 3) {
                    const rect0 = canvasRef.current.getBoundingClientRect();
                    const { polyCX: pc0, polyCY: pcy0, scale: sc0, cx: cx0, cy: cy0 } = floorTransformRef.current;
                    if (sc0 > 0) {
                        const wx0 = (e.clientX - rect0.left - cx0) / sc0 + pc0;
                        const wy0 = (e.clientY - rect0.top - cy0) / sc0 + pcy0;
                        const edgeHit = 8 / sc0;
                        for (let ei = 0; ei < selShape.points.length; ei++) {
                            const a = selShape.points[ei];
                            const b = selShape.points[(ei + 1) % selShape.points.length];
                            const edx = b.x - a.x, edy = b.y - a.y;
                            const lenSq = edx * edx + edy * edy;
                            const t = lenSq > 0
                                ? Math.max(0, Math.min(1, ((wx0 - a.x) * edx + (wy0 - a.y) * edy) / lenSq))
                                : 0;
                            const d = Math.hypot(wx0 - a.x - t * edx, wy0 - a.y - t * edy);
                            if (d <= edgeHit) {
                                const isVertical = Math.abs(edy) > Math.abs(edx);
                                edgeDragActiveRef.current = true;
                                onEdgeDragStart(selShape.id, ei, isVertical, e.clientX, e.clientY);
                                (e.target as HTMLElement).setPointerCapture(e.pointerId);
                                return;
                            }
                        }
                    }
                }
            }
            // Priority 1: check if the pointer lands near a split line — start a drag session if so
            if (splitLines.length > 0 && canvasRef.current) {
                const rect = canvasRef.current.getBoundingClientRect();
                const { polyCX, polyCY, scale, cx, cy } = floorTransformRef.current;
                if (scale > 0) {
                    const wx = (e.clientX - rect.left - cx) / scale + polyCX;
                    const wy = (e.clientY - rect.top - cy) / scale + polyCY;
                    const hitThreshold = 8 / scale;
                    for (const line of splitLines) {
                        const dx = line.p2.x - line.p1.x, dy = line.p2.y - line.p1.y;
                        const lenSq = dx * dx + dy * dy;
                        const t = lenSq > 0
                            ? Math.max(0, Math.min(1, ((wx - line.p1.x) * dx + (wy - line.p1.y) * dy) / lenSq))
                            : 0;
                        const d = Math.hypot(wx - line.p1.x - t * dx, wy - line.p1.y - t * dy);
                        if (d <= hitThreshold) {
                            splitLineDragRef.current = {
                                lineId: line.id,
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                            };
                            onSplitLineDragStart?.(line.id);
                            (e.target as HTMLElement).setPointerCapture(e.pointerId);
                            return;
                        }
                    }
                }
            }
            // No split line hit — check for a draggable shape (non-base-split)
            if (canvasRef.current) {
                const rect2 = canvasRef.current.getBoundingClientRect();
                const { polyCX: pCX2, polyCY: pCY2, scale: sc2, cx: ccx2, cy: ccy2 } = floorTransformRef.current;
                if (sc2 > 0) {
                    const wx2 = (e.clientX - rect2.left - ccx2) / sc2 + pCX2;
                    const wy2 = (e.clientY - rect2.top - ccy2) / sc2 + pCY2;
                    for (let i = customShapes.length - 1; i >= 0; i--) {
                        const sh = customShapes[i];
                        if (sh.isBaseFloorSplit) continue;
                        if (isPointInPolygon({ x: wx2, y: wy2 }, sh.points)) {
                            shapeDragRef.current = { shapeId: sh.id, startClientX: e.clientX, startClientY: e.clientY };
                            onShapeDragStart?.(sh.id);
                            (e.target as HTMLElement).setPointerCapture(e.pointerId);
                            return;
                        }
                    }
                }
            }
            // No hit — let onClick handle selection/deselection
            return;
        }

        isPanning.current = true;
        setIsPanningState(true);
        panStart.current = { x: e.clientX, y: e.clientY, px: stateRef.current.panX, py: stateRef.current.panY };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }, [isDrawingMode, drawMode, hasShapeSupport, splitLines, onSplitLineDragStart, customShapes, onShapeDragStart, selectedShapeId, onEdgeDragStart, onPrimitivePointerDown, isFloor, wallTopOffsets, onWallTopOffsetsChange, side, faceWidthMm, wallItemRects, wallHoleRects, selectedWallObject, onWallObjectSelect]);

    // Keep isPanningState in sync with the isPanning ref for cursor rendering
    const handlePointerMove = useCallback((e: React.PointerEvent) => {
        if (wallTopDotDragRef.current && onWallTopOffsetsChange) {
            const { scale } = floorTransformRef.current;
            if (scale > 0) {
                // Allow negative Y (above wall top) for heights exceeding wall height
                const clampY = (v: number) => Math.min(faceHeightMm, v);
                const clampX = (v: number) => Math.max(0, Math.min(faceWidthMm, v));
                const dyWorld = (e.clientY - wallTopDotDragRef.current.startClientY) / scale;
                const dxWorld = (e.clientX - wallTopDotDragRef.current.startClientX) / scale;
                const nextDisplay = { ...wallTopDotDragRef.current.startDisplayOffsets };
                if (wallTopDotDragRef.current.key === 'center') {
                    nextDisplay.centerX = clampX(wallTopDotDragRef.current.startDisplayOffsets.centerX + dxWorld);
                    nextDisplay.center = clampY(wallTopDotDragRef.current.startDisplayOffsets.center + dyWorld);
                } else {
                    nextDisplay[wallTopDotDragRef.current.key] = clampY(
                        wallTopDotDragRef.current.startDisplayOffsets[wallTopDotDragRef.current.key] + dyWorld,
                    );
                }
                onWallTopOffsetsChange(getStoreWallTopOffsetsFromDisplay(side, nextDisplay, faceWidthMm, faceHeightMm));
            }
            return;
        }

        // In drawing mode, report world position for snap preview
        if (isDrawingMode && hasShapeSupport && onCanvasMouseMove && canvasRef.current) {
            const rect = canvasRef.current.getBoundingClientRect();
            const canvasX = e.clientX - rect.left;
            const canvasY = e.clientY - rect.top;
            const { polyCX, polyCY, scale, cx, cy } = floorTransformRef.current;
            if (scale > 0) {
                const worldX = (canvasX - cx) / scale + polyCX;
                const worldY = (canvasY - cy) / scale + polyCY;
                onCanvasMouseMove({ x: worldX, y: worldY }, scale);
            }
            return;
        }

        // Edge drag: forward incremental client coords to the hook
        if (edgeDragActiveRef.current) {
            const { scale } = floorTransformRef.current;
            if (scale > 0) {
                onEdgeDragMove?.(e.clientX, e.clientY, scale);
            }
            return;
        }

        // Split-line drag: send cumulative world-space delta to the hook
        if (splitLineDragRef.current) {
            const { scale } = floorTransformRef.current;
            if (scale > 0) {
                onSplitLineDrag?.(splitLineDragRef.current.lineId, {
                    x: (e.clientX - splitLineDragRef.current.startClientX) / scale,
                    y: (e.clientY - splitLineDragRef.current.startClientY) / scale,
                });
            }
            return;
        }

        // Shape drag: send cumulative world-space delta to the hook
        if (shapeDragRef.current) {
            const { scale } = floorTransformRef.current;
            if (scale > 0) {
                onShapeDrag?.(shapeDragRef.current.shapeId, {
                    x: (e.clientX - shapeDragRef.current.startClientX) / scale,
                    y: (e.clientY - shapeDragRef.current.startClientY) / scale,
                });
            }
            return;
        }

        // Wall-object drag: cumulative wall-surface delta (dx along wall, dy = altitude delta).
        // Wall-surface Y in this canvas equals canvas Y direction (altitude grows downward),
        // so do NOT invert dy.
        if (wallObjectDragRef.current) {
            const { scale } = floorTransformRef.current;
            if (scale > 0 && onWallObjectDrag) {
                onWallObjectDrag(wallObjectDragRef.current.sel, {
                    x: (e.clientX - wallObjectDragRef.current.startClientX) / scale,
                    y: (e.clientY - wallObjectDragRef.current.startClientY) / scale,
                });
            }
            return;
        }

        // Hover cursor: edge resize > col-resize (split line) > move (shape) > default
        if (hasShapeSupport && !isDrawingMode && canvasRef.current) {
            const rect = canvasRef.current.getBoundingClientRect();
            const { polyCX, polyCY, scale, cx, cy } = floorTransformRef.current;
            if (scale > 0) {
                const wx = (e.clientX - rect.left - cx) / scale + polyCX;
                const wy = (e.clientY - rect.top - cy) / scale + polyCY;

                // Edge hover for selected shape
                if (selectedShapeId) {
                    const selSh = customShapes.find(s => s.id === selectedShapeId);
                    if (selSh && selSh.points.length >= 3) {
                        const edgeHit = 8 / scale;
                        for (let ei = 0; ei < selSh.points.length; ei++) {
                            const a = selSh.points[ei];
                            const b = selSh.points[(ei + 1) % selSh.points.length];
                            const edx = b.x - a.x, edy = b.y - a.y;
                            const lenSq = edx * edx + edy * edy;
                            const t = lenSq > 0
                                ? Math.max(0, Math.min(1, ((wx - a.x) * edx + (wy - a.y) * edy) / lenSq))
                                : 0;
                            if (Math.hypot(wx - a.x - t * edx, wy - a.y - t * edy) <= edgeHit) {
                                const isVert = Math.abs(edy) > Math.abs(edx);
                                canvasRef.current!.style.cursor = isVert ? 'ew-resize' : 'ns-resize';
                                onEdgeHover?.({ shapeId: selSh.id, edgeIndex: ei });
                                return;
                            }
                        }
                        onEdgeHover?.(null);
                    }
                }

                // Split-line proximity
                if (splitLines.length > 0) {
                    const threshold = 8 / scale;
                    for (const line of splitLines) {
                        const dx = line.p2.x - line.p1.x, dy = line.p2.y - line.p1.y;
                        const lenSq = dx * dx + dy * dy;
                        const t = lenSq > 0
                            ? Math.max(0, Math.min(1, ((wx - line.p1.x) * dx + (wy - line.p1.y) * dy) / lenSq))
                            : 0;
                        if (Math.hypot(wx - line.p1.x - t * dx, wy - line.p1.y - t * dy) <= threshold) {
                            canvasRef.current.style.cursor = 'col-resize';
                            return;
                        }
                    }
                }

                // Draggable shape hover
                for (let i = customShapes.length - 1; i >= 0; i--) {
                    const sh = customShapes[i];
                    if (sh.isBaseFloorSplit) continue;
                    if (isPointInPolygon({ x: wx, y: wy }, sh.points)) {
                        canvasRef.current.style.cursor = 'move';
                        return;
                    }
                }

                canvasRef.current.style.cursor = '';
            }
        }

        if (!isPanning.current) return;
        stateRef.current.panX = panStart.current.px + (e.clientX - panStart.current.x);
        stateRef.current.panY = panStart.current.py + (e.clientY - panStart.current.y);
        scheduleDraw();
    }, [scheduleDraw, isDrawingMode, hasShapeSupport, onCanvasMouseMove, splitLines, onSplitLineDrag, customShapes, onShapeDrag, selectedShapeId, onEdgeHover, onEdgeDragMove, onWallObjectDrag, onWallTopOffsetsChange, faceHeightMm, faceWidthMm, side]);

    const handlePointerUp = useCallback((e: React.PointerEvent) => {
        if (wallTopDotDragRef.current) {
            wallTopDotDragRef.current = null;
            return;
        }
        if (primitiveDragActiveRef.current) {
            primitiveDragActiveRef.current = false;
            if (canvasRef.current && onPrimitivePointerUp) {
                const rect = canvasRef.current.getBoundingClientRect();
                const { polyCX, polyCY, scale, cx, cy } = floorTransformRef.current;
                if (scale > 0) {
                    const wx = (e.clientX - rect.left - cx) / scale + polyCX;
                    const wy = (e.clientY - rect.top - cy) / scale + polyCY;
                    onPrimitivePointerUp({ x: wx, y: wy });
                }
            }
            return;
        }
        if (edgeDragActiveRef.current) {
            edgeDragActiveRef.current = false;
            onEdgeDragEnd?.();
            return;
        }
        if (splitLineDragRef.current) {
            onSplitLineDragEnd?.();
            splitLineDragRef.current = null;
            return;
        }
        if (shapeDragRef.current) {
            onShapeDragEnd?.();
            shapeDragRef.current = null;
            return;
        }
        if (wallObjectDragRef.current) {
            onWallObjectDragEnd?.();
            wallObjectDragRef.current = null;
            return;
        }
        isPanning.current = false;
        setIsPanningState(false);
    }, [onSplitLineDragEnd, onShapeDragEnd, onEdgeDragEnd, onPrimitivePointerUp, onWallObjectDragEnd]);

    const handleContextMenu = useCallback((e: React.MouseEvent) => {
        e.preventDefault();
        if (onRightClick) onRightClick();
    }, [onRightClick]);

    const handleDrop = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        if (!onCanvasDrop || !canvasRef.current) return;
        const rect = canvasRef.current.getBoundingClientRect();
        const canvasX = e.clientX - rect.left;
        const canvasY = e.clientY - rect.top;
        if (hasShapeSupport) {
            const { polyCX, polyCY, scale, cx, cy } = floorTransformRef.current;
            if (scale > 0) {
                onCanvasDrop({ x: (canvasX - cx) / scale + polyCX, y: (canvasY - cy) / scale + polyCY }, e);
            }
        } else {
            onCanvasDrop({ x: 0, y: 0 }, e);
        }
    }, [hasShapeSupport, onCanvasDrop]);

    const handleDragOver = useCallback((e: React.DragEvent) => {
        e.preventDefault();
    }, []);

    const handleCanvasClick = useCallback((e: React.MouseEvent) => {
        if (!hasShapeSupport || !canvasRef.current) return;
        const rect = canvasRef.current.getBoundingClientRect();
        const canvasX = e.clientX - rect.left;
        const canvasY = e.clientY - rect.top;
        const { polyCX, polyCY, scale, cx, cy } = floorTransformRef.current;
        if (scale > 0) {
            const worldX = (canvasX - cx) / scale + polyCX;
            const worldY = (canvasY - cy) / scale + polyCY;
            if (onCanvasClick) onCanvasClick({ x: worldX, y: worldY }, scale);

            // Floor/Site area click → open paving panel.
            // Only fires when not drawing and click landed outside every custom shape but
            // inside the floor polygon.
            if (onAreaClick && !isDrawingMode && floorPolygon && floorPolygon.length >= 3) {
                const pt = { x: worldX, y: worldY };
                let hitShape = false;
                for (const sh of customShapes) {
                    if (isPointInPolygon(pt, sh.points)) { hitShape = true; break; }
                }
                if (!hitShape && isPointInPolygon(pt, floorPolygon)) {
                    onAreaClick();
                }
            }
        }
    }, [hasShapeSupport, onCanvasClick, onAreaClick, isDrawingMode, floorPolygon, customShapes]);

    const handleZoomIn = useCallback(() => {
        stateRef.current.zoom = Math.min(ZOOM_MAX, stateRef.current.zoom * ZOOM_BUTTON_FACTOR);
        setZoomDisplay(Math.round(stateRef.current.zoom * 100));
        scheduleDraw();
    }, [scheduleDraw]);

    const handleZoomOut = useCallback(() => {
        stateRef.current.zoom = Math.max(ZOOM_MIN, stateRef.current.zoom / ZOOM_BUTTON_FACTOR);
        setZoomDisplay(Math.round(stateRef.current.zoom * 100));
        scheduleDraw();
    }, [scheduleDraw]);

    return (
        <div ref={containerRef} style={containerStyle}>
            {resolvedTextureUrl && (
                <img
                    ref={hiddenImgRef}
                    src={resolvedTextureUrl}
                    onLoad={handleTextureImgLoad}
                    onError={handleTextureImgError}
                    style={hiddenImgStyle}
                    alt=""
                />
            )}
            <canvas
                ref={canvasRef}
                style={{ width: '100%', height: '100%', cursor: isDrawingMode ? 'crosshair' : isPanningState ? 'grabbing' : 'grab' }}
                onWheel={handleWheel}
                onClick={handleCanvasClick}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onContextMenu={handleContextMenu}
                onDrop={handleDrop}
                onDragOver={handleDragOver}
            />
            <div style={zoomControlStyle}>
                <button onClick={handleZoomOut} style={zoomBtnStyle} aria-label="Zoom out"><ZoomOut style={{ fontSize: 16 }} /></button>
                <span style={{ fontWeight: 600, fontSize: 11, color: ACCENT_TEAL, minWidth: 40, textAlign: 'center', fontFamily: 'Inter, sans-serif' }}>{zoomDisplay}%</span>
                <button onClick={handleZoomIn} style={zoomBtnStyle} aria-label="Zoom in"><ZoomIn style={{ fontSize: 16 }} /></button>
            </div>
        </div>
    );
});

MaterialEditorCanvas.displayName = 'MaterialEditorCanvas';

/* ── Wall drawing ── */

function drawWallRect(
    ctx: CanvasRenderingContext2D,
    w: number, h: number,
    zoom: number, panX: number, panY: number,
    faceWidthMm: number, faceHeightMm: number, maxFaceWidthMm: number,
    fillColor: string, resolvedTextureUrl: string,
    texImg: HTMLImageElement | null,
    material: LineMaterial,
    side: 'inner' | 'outer',
    unit: Unit,
    topOffsets: { left: number; center: number; right: number; centerX: number },
) {
    const paddingH = 120;
    const paddingV = 80;
    const availW = w - paddingH * 2;
    const availH = h - paddingV * 2;

    // Keep scale based on wall height so the wall never shrinks when dots go above
    const minOffsetY = Math.min(0, topOffsets.left, topOffsets.center, topOffsets.right);
    const scaleBase = Math.min(availW / maxFaceWidthMm, availH / faceHeightMm) * FIT_SCALE_FACTOR;
    const scale = scaleBase * zoom;

    const cx = w / 2 + panX;
    const cy = h / 2 + panY;
    const visibleCenterY = (minOffsetY + faceHeightMm) / 2;

    // Transform: world coords (0..faceWidthMm, minOffsetY..faceHeightMm) → canvas
    const toCanvas = (wx: number, wy: number) => ({
        x: (wx - faceWidthMm / 2) * scale + cx,
        y: (wy - visibleCenterY) * scale + cy,
    });

    // Wall base rectangle corners (for dimensions and texture tiling)
    const tl = toCanvas(0, 0);
    const br = toCanvas(faceWidthMm, faceHeightMm);
    const rx = tl.x;
    const ry = tl.y;
    const rectW = br.x - tl.x;
    const rectH = br.y - tl.y;

    // Custom top profile — no clamping, allow above wall top (negative offsets)
    const topL = topOffsets.left;
    const topC = topOffsets.center;
    const topR = topOffsets.right;
    const centerX = Math.max(0, Math.min(faceWidthMm, topOffsets.centerX));

    const poly = [
        toCanvas(0, topL),
        toCanvas(centerX, topC),
        toCanvas(faceWidthMm, topR),
        toCanvas(faceWidthMm, faceHeightMm),
        toCanvas(0, faceHeightMm),
    ];

    // Shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.15)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#e0e0e0';
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Surface fill
    if (texImg && texImg.complete && texImg.naturalWidth > 0 && resolvedTextureUrl) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
        ctx.closePath();
        ctx.clip();

        const tileSizeXMm = Number.isFinite(material.repeatX) && material.repeatX! > 0 ? material.repeatX! : faceWidthMm;
        const tileSizeYMm = Number.isFinite(material.repeatY) && material.repeatY! > 0 ? material.repeatY! : faceHeightMm;
        const tileW = Math.max(rectW * (tileSizeXMm / faceWidthMm), 4);
        const tileH = Math.max(rectH * (tileSizeYMm / faceHeightMm), 4);
        // Extend tiling area to cover polygon above base wall rect
        const polyMinY = Math.min(poly[0].y, poly[1].y, poly[2].y);
        const tileStartY = polyMinY - ((ry - polyMinY) % tileH || 0);
        for (let tx = rx; tx < rx + rectW; tx += tileW) {
            for (let ty = tileStartY; ty < ry + rectH; ty += tileH) {
                const dw = Math.min(tileW, rx + rectW - tx);
                const dh = Math.min(tileH, ry + rectH - ty);
                const sw = (dw / tileW) * texImg.naturalWidth;
                const sh = (dh / tileH) * texImg.naturalHeight;
                ctx.drawImage(texImg, 0, 0, sw, sh, tx, ty, dw, dh);
            }
        }
        ctx.restore();
    } else {
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
        ctx.closePath();
        ctx.fill();
    }

    // Border
    ctx.strokeStyle = side === 'inner' ? ACCENT_TEAL : '#64748B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
    ctx.stroke();

    // Dimensions
    const widthLabel = formatDimension(faceWidthMm, unit);
    const heightLabel = formatDimension(faceHeightMm, unit);

    ctx.font = '12px Inter, system-ui, sans-serif';
    ctx.fillStyle = WALL_DIM_TEXT_COLOR;
    ctx.textAlign = 'center';

    // Position top dimension line above the polygon's highest point (not base wall top)
    const polyTopY = Math.min(poly[0].y, poly[1].y, poly[2].y);
    drawDimensionLine(ctx, rx, polyTopY - 24, rx + rectW, polyTopY - 24, widthLabel, 'horizontal');
    drawDimensionLine(ctx, rx, ry + rectH + 24, rx + rectW, ry + rectH + 24, widthLabel, 'horizontal');
    drawDimensionLine(ctx, rx - 24, polyTopY, rx - 24, ry + rectH, heightLabel, 'vertical');
    drawDimensionLine(ctx, rx + rectW + 24, polyTopY, rx + rectW + 24, ry + rectH, heightLabel, 'vertical');
}

function getDisplayWallTopOffsets(
    side: 'inner' | 'outer',
    offsets: { left: number; center: number; right: number; centerX?: number },
    faceWidthMm: number,
    faceHeightMm: number,
): { left: number; center: number; right: number; centerX: number } {
    const safeWidth = Number.isFinite(faceWidthMm) && faceWidthMm > 0 ? faceWidthMm : 1;
    const centerX = Number.isFinite(offsets.centerX) ? Number(offsets.centerX) : safeWidth / 2;
    // Stored values represent height at that point; convert to visual offset from top
    // Negative offset means the point is above the wall top (height > wall height)
    const toOffset = (v: number) => faceHeightMm - v;
    // Outer view is the mirrored perspective of the wall (va appears on canvas-right
    // instead of canvas-left), so left/right wall-top points swap on outer side.
    if (side === 'outer') {
        return {
            left: toOffset(offsets.right),
            center: toOffset(offsets.center),
            right: toOffset(offsets.left),
            centerX: Math.max(0, Math.min(safeWidth, safeWidth - centerX)),
        };
    }
    return { left: toOffset(offsets.left), center: toOffset(offsets.center), right: toOffset(offsets.right), centerX: Math.max(0, Math.min(safeWidth, centerX)) };
}

function getStoreWallTopOffsetsFromDisplay(
    side: 'inner' | 'outer',
    displayOffsets: { left: number; center: number; right: number; centerX: number },
    faceWidthMm: number,
    faceHeightMm: number,
): { left: number; center: number; right: number; centerX?: number } {
    // Convert visual offset from top back to height at that point
    // Negative offset (above wall top) → height > wall height
    const toHeight = (v: number) => Math.max(0, faceHeightMm - v);
    if (side === 'outer') {
        return {
            left: toHeight(displayOffsets.right),
            center: toHeight(displayOffsets.center),
            right: toHeight(displayOffsets.left),
            centerX: Math.max(0, Math.min(faceWidthMm, faceWidthMm - displayOffsets.centerX)),
        };
    }
    return {
        left: toHeight(displayOffsets.left),
        center: toHeight(displayOffsets.center),
        right: toHeight(displayOffsets.right),
        centerX: Math.max(0, Math.min(faceWidthMm, displayOffsets.centerX)),
    };
}

function drawWallTopControls(
    ctx: CanvasRenderingContext2D,
    toCanvas: (pt: { x: number; y: number }) => { x: number; y: number },
    faceWidthMm: number,
    offsets: { left: number; center: number; right: number; centerX: number },
) {
    const left = toCanvas({ x: 0, y: offsets.left });
    const center = toCanvas({ x: offsets.centerX, y: offsets.center });
    const right = toCanvas({ x: faceWidthMm, y: offsets.right });

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(center.x, center.y);
    ctx.lineTo(right.x, right.y);
    ctx.strokeStyle = '#29B0A1';
    ctx.lineWidth = 2;
    ctx.stroke();

    const drawDot = (pt: { x: number; y: number }, radius: number, fill: string, stroke: string) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();
    };

    drawDot(left, 5, '#FFFFFF', '#334155');
    drawDot(center, 6, '#29B0A1', '#0F172A');
    drawDot(right, 5, '#FFFFFF', '#334155');
    ctx.restore();
}

/* ── Floor polygon drawing ── */

function drawFloorPolygon(
    ctx: CanvasRenderingContext2D,
    w: number, h: number,
    zoom: number, panX: number, panY: number,
    outerPolygon: { x: number; y: number }[],
    fillColor: string,
    resolvedTextureUrl: string,
    texImg: HTMLImageElement | null,
    material: LineMaterial,
    unit: Unit,
    innerPolygon: { x: number; y: number }[],
    paving: PavingPattern = 'none',
    pavingGapMm: number = 0,
    pavingGapColor: string = '#000000',
) {
    // Use outer polygon for bounding box (it's the largest extent)
    let minX = outerPolygon[0].x, maxX = outerPolygon[0].x;
    let minY = outerPolygon[0].y, maxY = outerPolygon[0].y;
    for (const pt of outerPolygon) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
    }
    const polyW = maxX - minX || 1;
    const polyH = maxY - minY || 1;
    const polyCX = (minX + maxX) / 2;
    const polyCY = (minY + maxY) / 2;

    const padding = 100;
    const availW = w - padding * 2;
    const availH = h - padding * 2;
    const scaleBase = Math.min(availW / polyW, availH / polyH) * FIT_SCALE_FACTOR;
    const scale = scaleBase * zoom;

    const cx = w / 2 + panX;
    const cy = h / 2 + panY;

    const toCanvas = (pt: { x: number; y: number }) => ({
        x: (pt.x - polyCX) * scale + cx,
        y: (pt.y - polyCY) * scale + cy,
    });

    // Transform both polygons to canvas coords
    const outerCanvasPts = outerPolygon.map(toCanvas);
    const innerCanvasPts = innerPolygon.map(toCanvas);

    // ── 1. Floor fill on the INNER polygon (the actual floor surface) ──
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(innerCanvasPts[0].x, innerCanvasPts[0].y);
    for (let i = 1; i < innerCanvasPts.length; i++) {
        ctx.lineTo(innerCanvasPts[i].x, innerCanvasPts[i].y);
    }
    ctx.closePath();
    ctx.clip();

    const hasTexture = !!(texImg && texImg.complete && texImg.naturalWidth > 0 && resolvedTextureUrl);
    const tileWmm = Number.isFinite(material.repeatX) && material.repeatX! > 0 ? material.repeatX! : 1000;
    const tileHmm = Number.isFinite(material.repeatY) && material.repeatY! > 0 ? material.repeatY! : 1000;
    const pavingActive = paving && paving !== 'none';

    if (pavingActive && hasTexture) {
        // Per-tile rotated texture: each plank/tile draws one copy of the texture
        // rotated to follow the pattern's orientation, then grout lines drawn between.
        const innerMinX = Math.min(...innerPolygon.map(p => p.x));
        const innerMinY = Math.min(...innerPolygon.map(p => p.y));
        const innerMaxX = Math.max(...innerPolygon.map(p => p.x));
        const innerMaxY = Math.max(...innerPolygon.map(p => p.y));
        const tiles = getPavingTiles(paving, { minX: innerMinX, minY: innerMinY, maxX: innerMaxX, maxY: innerMaxY }, tileWmm, tileHmm);

        const tileWpx = tileWmm * scale;
        const tileHpx = tileHmm * scale;

        // Texture-fill the floor under tile gaps so herringbone/chevron with
        // custom W/D values never expose white where the tile geometry doesn't
        // perfectly tessellate. Per-tile rotated draws come on top.
        {
            const bgBboxLeft = Math.min(...innerCanvasPts.map(p => p.x));
            const bgBboxTop = Math.min(...innerCanvasPts.map(p => p.y));
            const bgBboxRight = Math.max(...innerCanvasPts.map(p => p.x));
            const bgBboxBottom = Math.max(...innerCanvasPts.map(p => p.y));
            const bgTileW = Math.max(tileWpx, 4);
            const bgTileH = Math.max(tileHpx, 4);
            for (let tx = bgBboxLeft; tx < bgBboxRight; tx += bgTileW) {
                for (let ty = bgBboxTop; ty < bgBboxBottom; ty += bgTileH) {
                    const dw = Math.min(bgTileW, bgBboxRight - tx);
                    const dh = Math.min(bgTileH, bgBboxBottom - ty);
                    const sw = (dw / bgTileW) * texImg!.naturalWidth;
                    const sh = (dh / bgTileH) * texImg!.naturalHeight;
                    ctx.drawImage(texImg!, 0, 0, sw, sh, tx, ty, dw, dh);
                }
            }
        }
        // Local-frame extent: large enough to cover any rotated parallelogram
        const extentMm = (tileWmm + tileHmm) * 2;
        const extentPx = extentMm * scale;
        for (const tile of tiles) {
            ctx.save();
            const cpts = tile.polygon.map(toCanvas);
            ctx.beginPath();
            ctx.moveTo(cpts[0].x, cpts[0].y);
            for (let i = 1; i < cpts.length; i++) ctx.lineTo(cpts[i].x, cpts[i].y);
            ctx.closePath();
            ctx.clip();

            const cc = toCanvas({ x: tile.cx, y: tile.cy });
            ctx.translate(cc.x, cc.y);
            ctx.rotate(tile.angle);
            // Tile texture in local frame so the grain follows the rotation
            for (let dx = -extentPx; dx < extentPx; dx += tileWpx) {
                for (let dy = -extentPx; dy < extentPx; dy += tileHpx) {
                    ctx.drawImage(texImg!, dx, dy, tileWpx, tileHpx);
                }
            }
            ctx.restore();
        }

        // Grout lines = tile edges. Width and color come from PavingConfig (gapMm/gapColor).
        // When gapMm is 0, skip the stroke entirely so paving blends seamlessly with the texture.
        if (pavingGapMm > 0) {
            ctx.strokeStyle = pavingGapColor;
            ctx.lineWidth = Math.max(0.5, pavingGapMm * scale);
            ctx.lineJoin = 'miter';
            ctx.beginPath();
            for (const tile of tiles) {
                const cpts = tile.polygon.map(toCanvas);
                ctx.moveTo(cpts[0].x, cpts[0].y);
                for (let i = 1; i < cpts.length; i++) ctx.lineTo(cpts[i].x, cpts[i].y);
                ctx.closePath();
            }
            ctx.stroke();
        }
    } else if (hasTexture) {
        const bboxLeft = Math.min(...innerCanvasPts.map(p => p.x));
        const bboxTop = Math.min(...innerCanvasPts.map(p => p.y));
        const bboxRight = Math.max(...innerCanvasPts.map(p => p.x));
        const bboxBottom = Math.max(...innerCanvasPts.map(p => p.y));

        const innerW = Math.max(...innerPolygon.map(p => p.x)) - Math.min(...innerPolygon.map(p => p.x)) || 1;
        const innerH = Math.max(...innerPolygon.map(p => p.y)) - Math.min(...innerPolygon.map(p => p.y)) || 1;

        const tileSizeXMm = Number.isFinite(material.repeatX) && material.repeatX! > 0 ? material.repeatX! : innerW;
        const tileSizeYMm = Number.isFinite(material.repeatY) && material.repeatY! > 0 ? material.repeatY! : innerH;
        const tileW = Math.max(tileSizeXMm * scale, 4);
        const tileH = Math.max(tileSizeYMm * scale, 4);

        for (let tx = bboxLeft; tx < bboxRight; tx += tileW) {
            for (let ty = bboxTop; ty < bboxBottom; ty += tileH) {
                const dw = Math.min(tileW, bboxRight - tx);
                const dh = Math.min(tileH, bboxBottom - ty);
                const sw = (dw / tileW) * texImg!.naturalWidth;
                const sh = (dh / tileH) * texImg!.naturalHeight;
                ctx.drawImage(texImg!, 0, 0, sw, sh, tx, ty, dw, dh);
            }
        }
    } else {
        ctx.fillStyle = fillColor;
        ctx.fill();
    }

    ctx.restore();

    // Inner polygon border (dark charcoal, matching existing project)
    ctx.strokeStyle = FLOOR_BORDER_COLOR;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(innerCanvasPts[0].x, innerCanvasPts[0].y);
    for (let i = 1; i < innerCanvasPts.length; i++) {
        ctx.lineTo(innerCanvasPts[i].x, innerCanvasPts[i].y);
    }
    ctx.closePath();
    ctx.stroke();

    // ── 2. Wall band between outer and inner polygon ──
    ctx.save();
    ctx.fillStyle = WALL_BAND_FILL_COLOR;
    ctx.beginPath();
    // Outer polygon CW
    ctx.moveTo(outerCanvasPts[0].x, outerCanvasPts[0].y);
    for (let i = 1; i < outerCanvasPts.length; i++) ctx.lineTo(outerCanvasPts[i].x, outerCanvasPts[i].y);
    ctx.closePath();
    // Inner polygon CCW (cutout)
    const n = innerCanvasPts.length;
    ctx.moveTo(innerCanvasPts[n - 1].x, innerCanvasPts[n - 1].y);
    for (let i = n - 2; i >= 0; i--) ctx.lineTo(innerCanvasPts[i].x, innerCanvasPts[i].y);
    ctx.closePath();
    ctx.fill('evenodd');
    ctx.restore();

    // Wall outer border (dark charcoal, matching existing project)
    ctx.strokeStyle = FLOOR_BORDER_COLOR;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(outerCanvasPts[0].x, outerCanvasPts[0].y);
    for (let i = 1; i < outerCanvasPts.length; i++) ctx.lineTo(outerCanvasPts[i].x, outerCanvasPts[i].y);
    ctx.closePath();
    ctx.stroke();

    // ── 3. Edge dimension lines — matches existing project FloorEditor style ──
    // All offsets in screen pixels, converted to world coords via /scale

    // Precompute polygon winding direction for consistent outward normals
    let signedArea = 0;
    for (let i = 0; i < outerPolygon.length; i++) {
        const j2 = (i + 1) % outerPolygon.length;
        signedArea += outerPolygon[i].x * outerPolygon[j2].y - outerPolygon[j2].x * outerPolygon[i].y;
    }
    const isClockwise = signedArea > 0;

    const dimColor = DARK_SLATE;
    const dimStroke = DIM_LINE_STROKE_WIDTH;
    // Match existing project: offset, tickSize, textOffset all in world-mm scaled by (100/zoom-equivalent)
    // In our canvas: scale = px/mm, so world-mm = screenPx / scale
    // Existing project uses: offset = 20 * (100/zoom), tickSize = 5 * (100/zoom), textOffset = 15 * (100/zoom)
    // Our equivalent: offset = 20 / scale, tickSize = 5 / scale, textOffset = 15 / scale
    const offsetMm = DIM_OFFSET_PX / scale;
    const tickSizeMm = DIM_TICK_SIZE_PX / scale;
    const textOffsetMm = DIM_TEXT_OFFSET_PX / scale;
    const fontSizeMm = DIM_FONT_SIZE_PX / scale;

    for (let i = 0; i < innerPolygon.length; i++) {
        const j = (i + 1) % innerPolygon.length;
        const p1 = innerPolygon[i];
        const p2 = innerPolygon[j];

        const edgeDx = p2.x - p1.x;
        const edgeDy = p2.y - p1.y;
        const edgeMm = Math.hypot(edgeDx, edgeDy);
        if (edgeMm < 1) continue;

        const label = formatDimension(edgeMm, unit);

        // Outward normal (away from polygon center)
        const rawNx = isClockwise ? edgeDy / edgeMm : -edgeDy / edgeMm;
        const rawNy = isClockwise ? -edgeDx / edgeMm : edgeDx / edgeMm;

        // Check normal direction is actually outward
        const polyCenter = {
            x: innerPolygon.reduce((s, p) => s + p.x, 0) / innerPolygon.length,
            y: innerPolygon.reduce((s, p) => s + p.y, 0) / innerPolygon.length,
        };
        const midWorld = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
        const testWorld = { x: midWorld.x + rawNx * 10, y: midWorld.y + rawNy * 10 };
        const distTest = Math.hypot(testWorld.x - polyCenter.x, testWorld.y - polyCenter.y);
        const distMid = Math.hypot(midWorld.x - polyCenter.x, midWorld.y - polyCenter.y);
        const outNx = distTest > distMid ? rawNx : -rawNx;
        const outNy = distTest > distMid ? rawNy : -rawNy;

        // Compute wall half-thickness for this edge (distance from inner to outer vertex)
        const outerP1 = outerPolygon[i % outerPolygon.length];
        const outerP2 = outerPolygon[j % outerPolygon.length];
        const halfThick1 = Math.hypot(outerP1.x - p1.x, outerP1.y - p1.y);
        const halfThick2 = Math.hypot(outerP2.x - p2.x, outerP2.y - p2.y);
        const maxHalfThick = Math.max(halfThick1, halfThick2);

        // Dimension line offset = maxHalfThickness + offset (matches existing project exactly)
        const edgeOffset = maxHalfThick + offsetMm;

        // Dimension line endpoints (pushed outward from inner polygon by edgeOffset)
        const ox1 = p1.x + outNx * edgeOffset;
        const oy1 = p1.y + outNy * edgeOffset;
        const ox2 = p2.x + outNx * edgeOffset;
        const oy2 = p2.y + outNy * edgeOffset;

        const d1 = toCanvas({ x: ox1, y: oy1 });
        const d2 = toCanvas({ x: ox2, y: oy2 });

        // Tick marks along the NORMAL direction, centered on dimension line endpoints
        // (matches existing project: t_out = ox + nx*tickSize, t_in = ox - nx*tickSize)
        const t1Out = toCanvas({ x: ox1 + outNx * tickSizeMm, y: oy1 + outNy * tickSizeMm });
        const t1In = toCanvas({ x: ox1 - outNx * tickSizeMm, y: oy1 - outNy * tickSizeMm });
        const t2Out = toCanvas({ x: ox2 + outNx * tickSizeMm, y: oy2 + outNy * tickSizeMm });
        const t2In = toCanvas({ x: ox2 - outNx * tickSizeMm, y: oy2 - outNy * tickSizeMm });

        ctx.strokeStyle = dimColor;
        ctx.lineWidth = dimStroke;

        // Dimension line
        ctx.beginPath();
        ctx.moveTo(d1.x, d1.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.stroke();

        // Tick mark 1 (centered on d1, along normal)
        ctx.beginPath();
        ctx.moveTo(t1In.x, t1In.y);
        ctx.lineTo(t1Out.x, t1Out.y);
        ctx.stroke();

        // Tick mark 2 (centered on d2, along normal)
        ctx.beginPath();
        ctx.moveTo(t2In.x, t2In.y);
        ctx.lineTo(t2Out.x, t2Out.y);
        ctx.stroke();

        // Text label with white stroke halo
        const midX = (ox1 + ox2) / 2;
        const midY = (oy1 + oy2) / 2;
        const textWorld = {
            x: midX + outNx * textOffsetMm,
            y: midY + outNy * textOffsetMm,
        };
        const textCanvas = toCanvas(textWorld);

        // Compute text rotation to keep text upright
        let angleDeg = Math.atan2(edgeDy, edgeDx) * (180 / Math.PI);
        if (angleDeg > 90 || angleDeg < -90) angleDeg += 180;
        const angleRad = angleDeg * (Math.PI / 180);

        // Font size: fontSizeMm is in world-mm, convert back to screen pixels
        const fontPx = Math.max(DIM_MIN_FONT_SIZE_PX, fontSizeMm * scale);
        ctx.save();
        ctx.translate(textCanvas.x, textCanvas.y);
        ctx.rotate(angleRad);
        ctx.font = `bold ${fontPx}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // White halo (stroke text first) — matches existing project's stroke="white" strokeWidth={3*(100/zoom)}
        ctx.strokeStyle = 'white';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.strokeText(label, 0, 0);
        // Dark fill on top
        ctx.fillStyle = dimColor;
        ctx.fillText(label, 0, 0);
        ctx.restore();
    }
}

/* ── Drawing helpers ── */

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const step = GRID_STEP_PX;
    const majorStep = step * GRID_MAJOR_MULTIPLIER;

    ctx.strokeStyle = GRID_MINOR_COLOR;
    ctx.lineWidth = GRID_MINOR_LINE_WIDTH;
    ctx.beginPath();
    for (let x = 0; x <= w; x += step) {
        if (x % majorStep === 0) continue;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
    }
    for (let y = 0; y <= h; y += step) {
        if (y % majorStep === 0) continue;
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
    }
    ctx.stroke();

    ctx.strokeStyle = GRID_MAJOR_COLOR;
    ctx.lineWidth = GRID_MAJOR_LINE_WIDTH;
    ctx.beginPath();
    for (let x = 0; x <= w; x += majorStep) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
    }
    for (let y = 0; y <= h; y += majorStep) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
    }
    ctx.stroke();
}

function drawDimensionLine(
    ctx: CanvasRenderingContext2D,
    x1: number, y1: number,
    x2: number, y2: number,
    label: string,
    orientation: 'horizontal' | 'vertical',
) {
    const tickLen = WALL_DIM_TICK_LEN;
    ctx.strokeStyle = WALL_DIM_LINE_COLOR;
    ctx.lineWidth = DIM_LINE_STROKE_WIDTH;
    ctx.beginPath();

    if (orientation === 'horizontal') {
        ctx.moveTo(x1, y1 - tickLen); ctx.lineTo(x1, y1 + tickLen);
        ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
        ctx.moveTo(x2, y2 - tickLen); ctx.lineTo(x2, y2 + tickLen);
        ctx.moveTo(x1, y1); ctx.lineTo(x1 + 5, y1 - 3); ctx.moveTo(x1, y1); ctx.lineTo(x1 + 5, y1 + 3);
        ctx.moveTo(x2, y2); ctx.lineTo(x2 - 5, y2 - 3); ctx.moveTo(x2, y2); ctx.lineTo(x2 - 5, y2 + 3);
    } else {
        ctx.moveTo(x1 - tickLen, y1); ctx.lineTo(x1 + tickLen, y1);
        ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
        ctx.moveTo(x2 - tickLen, y2); ctx.lineTo(x2 + tickLen, y2);
        ctx.moveTo(x1, y1); ctx.lineTo(x1 - 3, y1 + 5); ctx.moveTo(x1, y1); ctx.lineTo(x1 + 3, y1 + 5);
        ctx.moveTo(x2, y2); ctx.lineTo(x2 - 3, y2 - 5); ctx.moveTo(x2, y2); ctx.lineTo(x2 + 3, y2 - 5);
    }
    ctx.stroke();

    ctx.fillStyle = WALL_DIM_TEXT_COLOR;
    ctx.font = '12px Inter, system-ui, sans-serif';
    if (orientation === 'horizontal') {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tw = ctx.measureText(label).width + 12;
        const mx = (x1 + x2) / 2;
        ctx.fillStyle = CANVAS_BG_COLOR;
        ctx.fillRect(mx - tw / 2, y1 - 8, tw, 16);
        ctx.fillStyle = WALL_DIM_TEXT_COLOR;
        ctx.fillText(label, mx, y1);
    } else {
        ctx.save();
        const my = (y1 + y2) / 2;
        ctx.translate(x1, my);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tw = ctx.measureText(label).width + 12;
        ctx.fillStyle = CANVAS_BG_COLOR;
        ctx.fillRect(-tw / 2, -8, tw, 16);
        ctx.fillStyle = WALL_DIM_TEXT_COLOR;
        ctx.fillText(label, 0, 0);
        ctx.restore();
    }
}

/* ── Styles ── */

const containerStyle: React.CSSProperties = {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
    background: '#f0f0f0',
};

const hiddenImgStyle: React.CSSProperties = {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    pointerEvents: 'none',
    zIndex: -1,
};

const zoomControlStyle: React.CSSProperties = {
    position: 'absolute',
    bottom: 16,
    right: 16,
    display: 'flex',
    alignItems: 'center',
    background: '#ffffff',
    borderRadius: 24,
    padding: '2px 8px',
    boxShadow: '0px 2px 8px rgba(0, 0, 0, 0.1)',
    border: '1px solid #E5E7EB',
};

const zoomBtnStyle: React.CSSProperties = {
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    padding: 6,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: ACCENT_TEAL,
    transition: 'color 0.2s',
};