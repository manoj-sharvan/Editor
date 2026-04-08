import React, { useRef, useCallback, useEffect, useState, useMemo } from 'react';
import type { Line, LineMaterial } from '../../../core/models/Line';
import type { Area, CustomShape } from '../../../core/models/Area';
import type { Vertex } from '../../../core/models/Vertex';
import type { EditorMode } from '../shared/editorTypes';
import type { DrawPoint } from './useFloorDrawingMode';
import { formatDimension } from '../../../core/utils/units';
import type { Unit } from '../../../core/utils/units';
import { computeJoins } from '../../../core/geometry/wallGeometry';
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
    drawPoints?: DrawPoint[];
    currentMousePos?: DrawPoint | null;
    customShapes?: CustomShape[];
    selectedShapeId?: string | null;
    onCanvasClick?: (worldPt: { x: number; y: number }, zoom: number) => void;
    onCanvasMouseMove?: (worldPt: { x: number; y: number }, zoom: number) => void;
    onRightClick?: () => void;
    onCanvasDrop?: (worldPt: { x: number; y: number }, e: React.DragEvent) => void;
    // Inner polygon (inset from wall centerlines by half wall thickness)
    innerFloorPolygon?: { x: number; y: number }[];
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
    drawPoints = [],
    currentMousePos = null,
    customShapes = [],
    selectedShapeId = null,
    onCanvasClick,
    onCanvasMouseMove,
    onRightClick,
    onCanvasDrop,
    innerFloorPolygon,
}) => {
    const isFloor = editorMode === 'floor' || editorMode === 'ceiling';
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const stateRef = useRef({ zoom: 1, panX: 0, panY: 0 });
    const [zoomDisplay, setZoomDisplay] = useState(100);
    const isPanning = useRef(false);
    const panStart = useRef({ x: 0, y: 0, px: 0, py: 0 });
    const rafId = useRef(0);

    // Floor transform cache: used to convert canvas coords → world coords
    const floorTransformRef = useRef({ polyCX: 0, polyCY: 0, scale: 1, cx: 0, cy: 0 });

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

        const rdx = elementJoin.end.right.x - elementJoin.start.right.x;
        const rdy = elementJoin.end.right.y - elementJoin.start.right.y;
        const innerWidthMm = Math.sqrt(rdx * rdx + rdy * rdy);

        const ldx = elementJoin.end.left.x - elementJoin.start.left.x;
        const ldy = elementJoin.end.left.y - elementJoin.start.left.y;
        const outerWidthMm = Math.sqrt(ldx * ldx + ldy * ldy);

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

    const handleTextureImgLoad = useCallback(() => {
        setTextureLoaded(v => v + 1);
    }, []);

    const handleTextureImgError = useCallback(() => {
        console.error('[MaterialEditorCanvas] Failed to load texture image', resolvedTextureUrl);
    }, [resolvedTextureUrl]);

    // Drawing function
    const drawRef = useRef<() => void>(() => {});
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
            drawFloorPolygon(ctx, w, h, zoom, panX, panY, floorPolygon, fillColor, resolvedTextureUrl, hiddenImgRef.current, currentMaterial, unit, innerFloorPolygon || floorPolygon);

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
                    const sBbox = cPts.reduce((acc, p) => ({
                        l: Math.min(acc.l, p.x), t: Math.min(acc.t, p.y),
                        r: Math.max(acc.r, p.x), b: Math.max(acc.b, p.y),
                    }), { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity });
                    const sTileW = Math.max(floorScale * SHAPE_TILE_SIZE_MM, 4);
                    const sTileH = sTileW;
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

        } else if (!isFloor && element) {
            drawWallRect(ctx, w, h, zoom, panX, panY, faceWidthMm, faceHeightMm, maxFaceWidthMm, fillColor, resolvedTextureUrl, hiddenImgRef.current, currentMaterial, side, unit);
        }
    }, [isFloor, floorPolygon, element, faceWidthMm, faceHeightMm, maxFaceWidthMm, fillColor, unit, currentMaterial, side, resolvedTextureUrl, textureLoaded, isDrawingMode, drawPoints, currentMousePos, customShapes, selectedShapeId, innerFloorPolygon]);

    drawRef.current = draw;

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
        // In drawing, measuring, or floor mode with shapes, clicks are handled by handleCanvasClick
        if ((isDrawingMode) && isFloor) return;
        // In floor mode, allow click-to-select shapes (don't start panning on single click)
        if (isFloor && onCanvasClick) return;
        isPanning.current = true;
        panStart.current = { x: e.clientX, y: e.clientY, px: stateRef.current.panX, py: stateRef.current.panY };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }, [isDrawingMode, isFloor, onCanvasClick]);

    const handlePointerMove = useCallback((e: React.PointerEvent) => {
        // In drawing mode, report world position for snap preview
        if (isDrawingMode && isFloor && onCanvasMouseMove && canvasRef.current) {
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
        if (!isPanning.current) return;
        stateRef.current.panX = panStart.current.px + (e.clientX - panStart.current.x);
        stateRef.current.panY = panStart.current.py + (e.clientY - panStart.current.y);
        scheduleDraw();
    }, [scheduleDraw, isDrawingMode, isFloor, onCanvasMouseMove]);

    const handlePointerUp = useCallback(() => { isPanning.current = false; }, []);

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
        if (isFloor) {
            const { polyCX, polyCY, scale, cx, cy } = floorTransformRef.current;
            if (scale > 0) {
                onCanvasDrop({ x: (canvasX - cx) / scale + polyCX, y: (canvasY - cy) / scale + polyCY }, e);
            }
        } else {
            // Wall mode — just pass through with dummy world coords (not needed for wall)
            onCanvasDrop({ x: 0, y: 0 }, e);
        }
    }, [isFloor, onCanvasDrop]);

    const handleDragOver = useCallback((e: React.DragEvent) => {
        e.preventDefault();
    }, []);

    const handleCanvasClick = useCallback((e: React.MouseEvent) => {
        if (!isFloor || !onCanvasClick || !canvasRef.current) return;
        const rect = canvasRef.current.getBoundingClientRect();
        const canvasX = e.clientX - rect.left;
        const canvasY = e.clientY - rect.top;
        const { polyCX, polyCY, scale, cx, cy } = floorTransformRef.current;
        if (scale > 0) {
            const worldX = (canvasX - cx) / scale + polyCX;
            const worldY = (canvasY - cy) / scale + polyCY;
            onCanvasClick({ x: worldX, y: worldY }, scale);
        }
    }, [isFloor, onCanvasClick]);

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
                style={{ width: '100%', height: '100%', cursor: isDrawingMode ? 'crosshair' : isPanning.current ? 'grabbing' : 'grab' }}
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
) {
    const paddingH = 120;
    const paddingV = 80;
    const availW = w - paddingH * 2;
    const availH = h - paddingV * 2;
    const scaleBase = Math.min(availW / maxFaceWidthMm, availH / faceHeightMm) * FIT_SCALE_FACTOR;
    const scale = scaleBase * zoom;

    const rectW = faceWidthMm * scale;
    const rectH = faceHeightMm * scale;
    const cx = w / 2 + panX;
    const cy = h / 2 + panY;
    const rx = cx - rectW / 2;
    const ry = cy - rectH / 2;

    // Shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.15)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#e0e0e0';
    ctx.fillRect(rx, ry, rectW, rectH);
    ctx.restore();

    // Surface fill
    if (texImg && texImg.complete && texImg.naturalWidth > 0 && resolvedTextureUrl) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(rx, ry, rectW, rectH);
        ctx.clip();

        const tileSizeXMm = Number.isFinite(material.repeatX) && material.repeatX! > 0 ? material.repeatX! : faceWidthMm;
        const tileSizeYMm = Number.isFinite(material.repeatY) && material.repeatY! > 0 ? material.repeatY! : faceHeightMm;
        const tileW = Math.max(rectW * (tileSizeXMm / faceWidthMm), 4);
        const tileH = Math.max(rectH * (tileSizeYMm / faceHeightMm), 4);
        for (let tx = rx; tx < rx + rectW; tx += tileW) {
            for (let ty = ry; ty < ry + rectH; ty += tileH) {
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
        ctx.fillRect(rx, ry, rectW, rectH);
    }

    // Border
    ctx.strokeStyle = side === 'inner' ? ACCENT_TEAL : '#64748B';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rectW, rectH);

    // Dimensions
    const widthLabel = formatDimension(faceWidthMm, unit);
    const heightLabel = formatDimension(faceHeightMm, unit);

    ctx.font = '12px Inter, system-ui, sans-serif';
    ctx.fillStyle = WALL_DIM_TEXT_COLOR;
    ctx.textAlign = 'center';

    drawDimensionLine(ctx, rx, ry - 24, rx + rectW, ry - 24, widthLabel, 'horizontal');
    drawDimensionLine(ctx, rx, ry + rectH + 24, rx + rectW, ry + rectH + 24, widthLabel, 'horizontal');
    drawDimensionLine(ctx, rx - 24, ry, rx - 24, ry + rectH, heightLabel, 'vertical');
    drawDimensionLine(ctx, rx + rectW + 24, ry, rx + rectW + 24, ry + rectH, heightLabel, 'vertical');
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

    // Fill with texture or color
    if (texImg && texImg.complete && texImg.naturalWidth > 0 && resolvedTextureUrl) {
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
                const sw = (dw / tileW) * texImg.naturalWidth;
                const sh = (dh / tileH) * texImg.naturalHeight;
                ctx.drawImage(texImg, 0, 0, sw, sh, tx, ty, dw, dh);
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
        const t1In  = toCanvas({ x: ox1 - outNx * tickSizeMm, y: oy1 - outNy * tickSizeMm });
        const t2Out = toCanvas({ x: ox2 + outNx * tickSizeMm, y: oy2 + outNy * tickSizeMm });
        const t2In  = toCanvas({ x: ox2 - outNx * tickSizeMm, y: oy2 - outNy * tickSizeMm });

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
