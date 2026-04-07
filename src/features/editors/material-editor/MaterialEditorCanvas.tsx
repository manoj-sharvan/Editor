import React, { useRef, useCallback, useEffect, useState, useMemo } from 'react';
import type { Line } from '../../../core/models/Line';
import type { Vertex } from '../../../core/models/Vertex';
import { formatDimension } from '../../../core/utils/units';
import type { Unit } from '../../../core/utils/units';
import { computeJoins } from '../../../core/geometry/wallGeometry';
import { getFullImageUrl } from '../../../core/utils/imageUtils';
import { FALLBACK_WALL_WIDTH, DEFAULT_WALL_HEIGHT, FALLBACK_FILL_COLOR } from '../../../core/constants/materialConstants';
import { ZoomIn, ZoomOut } from '@mui/icons-material';

interface MaterialEditorCanvasProps {
    element: Line;
    vertices: Record<string, Vertex>;
    unit: Unit;
    side: 'inner' | 'outer';
    /** All lines in the active layer — needed for miter join computation */
    allLines: Record<string, Line>;
}

/**
 * 2D surface canvas rendered with native Canvas2D.
 * Shows the surface rectangle (width x height) with dimension annotations.
 * Uses computeJoins() to get miter-resolved inner/outer face widths,
 * matching the existing project's approach.
 *
 * Performance: All drawing is in a single rAF; no React re-renders during zoom/pan.
 */
export const MaterialEditorCanvas: React.FC<MaterialEditorCanvasProps> = React.memo(({
    element,
    vertices,
    unit,
    side,
    allLines,
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const stateRef = useRef({ zoom: 1, panX: 0, panY: 0 });
    const [zoomDisplay, setZoomDisplay] = useState(100);
    const isPanning = useRef(false);
    const panStart = useRef({ x: 0, y: 0, px: 0, py: 0 });
    const rafId = useRef(0);

    // Hidden <img> element for texture loading — uses the same loading pipeline as CSS backgrounds
    const hiddenImgRef = useRef<HTMLImageElement>(null);
    const [textureLoaded, setTextureLoaded] = useState(0);

    // Compute surface dimensions using miter joins (matching existing project)
    // inner_properties = right geometric side, outer_properties = left geometric side
    const surfaceMetrics = useMemo(() => {
        const va = vertices[element.vertices[0]];
        const vb = vertices[element.vertices[1]];
        if (!va || !vb) return { innerWidthMm: FALLBACK_WALL_WIDTH, outerWidthMm: FALLBACK_WALL_WIDTH, heightMm: DEFAULT_WALL_HEIGHT };

        const dx = vb.x - va.x;
        const dy = vb.y - va.y;
        const centerWidth = Math.sqrt(dx * dx + dy * dy);
        const heightMm = element.properties.height.length;

        // Compute miter joins for all lines to get actual face corner positions
        const joins = computeJoins(allLines, vertices);
        const elementJoin = joins.get(element.id);
        if (!elementJoin) {
            return { innerWidthMm: centerWidth, outerWidthMm: centerWidth, heightMm };
        }

        // inner_properties = right side -> distance between start.right and end.right
        const rdx = elementJoin.end.right.x - elementJoin.start.right.x;
        const rdy = elementJoin.end.right.y - elementJoin.start.right.y;
        const innerWidthMm = Math.sqrt(rdx * rdx + rdy * rdy);

        // outer_properties = left side -> distance between start.left and end.left
        const ldx = elementJoin.end.left.x - elementJoin.start.left.x;
        const ldy = elementJoin.end.left.y - elementJoin.start.left.y;
        const outerWidthMm = Math.sqrt(ldx * ldx + ldy * ldy);

        return { innerWidthMm, outerWidthMm, heightMm };
    }, [element.id, element.vertices, element.properties.height.length, vertices, allLines]);

    const material = side === 'inner' ? element.inner_properties.material : element.outer_properties.material;
    const fillColor = material.color ? `#${material.color.replace('#', '')}` : FALLBACK_FILL_COLOR;
    const textureUrl = material.mapUrl || '';

    // Resolve the texture URL for loading
    const resolvedTextureUrl = useMemo(
        () => (textureUrl ? getFullImageUrl(textureUrl) : ''),
        [textureUrl],
    );

    // The face width shown on canvas depends on selected side
    const faceWidthMm = side === 'inner' ? surfaceMetrics.innerWidthMm : surfaceMetrics.outerWidthMm;
    const faceHeightMm = surfaceMetrics.heightMm;
    // Use max face width for consistent scale so height stays visually constant when switching sides
    const maxFaceWidthMm = Math.max(surfaceMetrics.innerWidthMm, surfaceMetrics.outerWidthMm);

    // When the hidden img loads, bump textureLoaded to trigger a canvas redraw
    const handleTextureImgLoad = useCallback(() => {
        setTextureLoaded(v => v + 1);
    }, []);

    const handleTextureImgError = useCallback(() => {
        console.error('[MaterialEditorCanvas] Failed to load texture image', resolvedTextureUrl);
    }, [resolvedTextureUrl]);

    // Drawing function (runs on rAF, NOT in React render)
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

        // Background — matches main editor canvas (#f0f0f0 light theme)
        ctx.fillStyle = '#f0f0f0';
        ctx.fillRect(0, 0, w, h);

        // Grid background — matches main editor's GridLayer.tsx colors
        // White lines: major at alpha 1.0, minor at alpha 0.65
        drawGrid(ctx, w, h);

        // Calculate surface rect to fit nicely with padding
        // Use maxFaceWidthMm for scale so height stays visually constant across sides
        const paddingH = 120;
        const paddingV = 80;
        const availW = w - paddingH * 2;
        const availH = h - paddingV * 2;
        const scaleBase = Math.min(availW / maxFaceWidthMm, availH / faceHeightMm) * 0.85;
        const scale = scaleBase * zoom;

        const rectW = faceWidthMm * scale;
        const rectH = faceHeightMm * scale;
        const cx = w / 2 + panX;
        const cy = h / 2 + panY;
        const rx = cx - rectW / 2;
        const ry = cy - rectH / 2;

        // Shadow effect (draw first, behind the surface)
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.15)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetX = 4;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = '#e0e0e0';
        ctx.fillRect(rx, ry, rectW, rectH);
        ctx.restore();

        // Surface fill — texture image or solid color
        const texImg = hiddenImgRef.current;
        if (texImg && texImg.complete && texImg.naturalWidth > 0 && resolvedTextureUrl) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(rx, ry, rectW, rectH);
            ctx.clip();

            // Tile using drawImage — repeatX/Y = physical tile size in mm
            // numberOfTiles = wallWidthMm / tileSizeMm → tilePixels = rectW / numberOfTiles
            const tileSizeXMm = Number.isFinite(material.repeatX) && material.repeatX! > 0 ? material.repeatX! : faceWidthMm;
            const tileSizeYMm = Number.isFinite(material.repeatY) && material.repeatY! > 0 ? material.repeatY! : faceHeightMm;
            const tileW = Math.max(rectW * (tileSizeXMm / faceWidthMm), 4);
            const tileH = Math.max(rectH * (tileSizeYMm / faceHeightMm), 4);
            for (let tx = rx; tx < rx + rectW; tx += tileW) {
                for (let ty = ry; ty < ry + rectH; ty += tileH) {
                    const dw = Math.min(tileW, rx + rectW - tx);
                    const dh = Math.min(tileH, ry + rectH - ty);
                    // Source crop proportional to drawn area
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

        // Surface border
        ctx.strokeStyle = side === 'inner' ? '#29B0A1' : '#64748B';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx, ry, rectW, rectH);

        // Dimensions
        const widthLabel = formatDimension(faceWidthMm, unit);
        const heightLabel = formatDimension(faceHeightMm, unit);

        ctx.font = '12px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#4b5563';
        ctx.textAlign = 'center';

        // Top dimension
        drawDimensionLine(ctx, rx, ry - 24, rx + rectW, ry - 24, widthLabel, 'horizontal');
        // Bottom dimension
        drawDimensionLine(ctx, rx, ry + rectH + 24, rx + rectW, ry + rectH + 24, widthLabel, 'horizontal');
        // Left dimension
        drawDimensionLine(ctx, rx - 24, ry, rx - 24, ry + rectH, heightLabel, 'vertical');
        // Right dimension
        drawDimensionLine(ctx, rx + rectW + 24, ry, rx + rectW + 24, ry + rectH, heightLabel, 'vertical');
    }, [faceWidthMm, faceHeightMm, maxFaceWidthMm, fillColor, unit, material, side, resolvedTextureUrl, textureLoaded]);

    // Keep drawRef in sync so the texture onload callback sees latest draw
    drawRef.current = draw;

    // Schedule draw
    const scheduleDraw = useCallback(() => {
        cancelAnimationFrame(rafId.current);
        rafId.current = requestAnimationFrame(draw);
    }, [draw]);

    // Initial draw + resize observer
    useEffect(() => {
        scheduleDraw();
        const container = containerRef.current;
        if (!container) return;
        const ro = new ResizeObserver(scheduleDraw);
        ro.observe(container);
        return () => { ro.disconnect(); cancelAnimationFrame(rafId.current); };
    }, [scheduleDraw]);

    // Zoom handler
    const handleWheel = useCallback((e: React.WheelEvent) => {
        e.preventDefault();
        const s = stateRef.current;
        const delta = e.deltaY > 0 ? 0.9 : 1.1;
        s.zoom = Math.min(5, Math.max(0.2, s.zoom * delta));
        setZoomDisplay(Math.round(s.zoom * 100));
        scheduleDraw();
    }, [scheduleDraw]);

    // Pan handlers
    const handlePointerDown = useCallback((e: React.PointerEvent) => {
        if (e.button !== 0) return;
        isPanning.current = true;
        panStart.current = { x: e.clientX, y: e.clientY, px: stateRef.current.panX, py: stateRef.current.panY };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }, []);

    const handlePointerMove = useCallback((e: React.PointerEvent) => {
        if (!isPanning.current) return;
        stateRef.current.panX = panStart.current.px + (e.clientX - panStart.current.x);
        stateRef.current.panY = panStart.current.py + (e.clientY - panStart.current.y);
        scheduleDraw();
    }, [scheduleDraw]);

    const handlePointerUp = useCallback(() => { isPanning.current = false; }, []);

    const handleZoomIn = useCallback(() => {
        stateRef.current.zoom = Math.min(5, stateRef.current.zoom * 1.15);
        setZoomDisplay(Math.round(stateRef.current.zoom * 100));
        scheduleDraw();
    }, [scheduleDraw]);

    const handleZoomOut = useCallback(() => {
        stateRef.current.zoom = Math.max(0.2, stateRef.current.zoom / 1.15);
        setZoomDisplay(Math.round(stateRef.current.zoom * 100));
        scheduleDraw();
    }, [scheduleDraw]);

    return (
        <div ref={containerRef} style={containerStyle}>
            {/* Hidden img for texture loading — uses browser's native pipeline (same as CSS backgrounds) */}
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
                style={{ width: '100%', height: '100%', cursor: isPanning.current ? 'grabbing' : 'grab' }}
                onWheel={handleWheel}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
            />
            {/* Zoom controls — pill style matching main editor */}
            <div style={zoomControlStyle}>
                <button onClick={handleZoomOut} style={zoomBtnStyle} aria-label="Zoom out"><ZoomOut style={{ fontSize: 16 }} /></button>
                <span style={{ fontWeight: 600, fontSize: 11, color: '#29B0A1', minWidth: 40, textAlign: 'center', fontFamily: 'Inter, sans-serif' }}>{zoomDisplay}%</span>
                <button onClick={handleZoomIn} style={zoomBtnStyle} aria-label="Zoom in"><ZoomIn style={{ fontSize: 16 }} /></button>
            </div>
        </div>
    );
});

MaterialEditorCanvas.displayName = 'MaterialEditorCanvas';

/* ── Drawing helpers ── */

/**
 * Screen-space grid matching main editor's GridLayer.tsx (light theme).
 * Background: #f0f0f0, Lines: white (#ffffff) at alpha 1.0 (major) / 0.65 (minor).
 * Major = every 5th line, line widths: 1.2 (major) / 0.7 (minor).
 */
function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const step = 20;
    const majorStep = step * 5;

    // Minor lines — white at 0.65 alpha
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 0.7;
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

    // Major lines — white at 1.0 alpha
    ctx.strokeStyle = 'rgba(255, 255, 255, 1.0)';
    ctx.lineWidth = 1.2;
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
    const tickLen = 6;
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 1;
    ctx.beginPath();

    if (orientation === 'horizontal') {
        ctx.moveTo(x1, y1 - tickLen); ctx.lineTo(x1, y1 + tickLen);
        ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
        ctx.moveTo(x2, y2 - tickLen); ctx.lineTo(x2, y2 + tickLen);
        // Arrows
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

    // Label
    ctx.fillStyle = '#4b5563';
    ctx.font = '12px Inter, system-ui, sans-serif';
    if (orientation === 'horizontal') {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tw = ctx.measureText(label).width + 12;
        const mx = (x1 + x2) / 2;
        ctx.fillStyle = '#f0f0f0';
        ctx.fillRect(mx - tw / 2, y1 - 8, tw, 16);
        ctx.fillStyle = '#4b5563';
        ctx.fillText(label, mx, y1);
    } else {
        ctx.save();
        const my = (y1 + y2) / 2;
        ctx.translate(x1, my);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tw = ctx.measureText(label).width + 12;
        ctx.fillStyle = '#f0f0f0';
        ctx.fillRect(-tw / 2, -8, tw, 16);
        ctx.fillStyle = '#4b5563';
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
    color: '#29B0A1',
    transition: 'color 0.2s',
};
