/**
 * useFloorDrawingMode.ts
 * Custom hook managing the floor drawing state machine.
 *
 * States:
 *  - idle:     Not drawing. Clicks select shapes.
 *  - drawing:  User is placing points to form a polygon or split line.
 *
 * Features:
 *  - Click to place points, close polygon by clicking near first point
 *  - 2-point draw on different floor edges → polygon split
 *  - Magnetic snapping: floor edges/vertices > shape vertices > axis alignment
 *  - Shape selection, deletion, copy, rotation
 *  - ESC to cancel drawing
 */

import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { v4 as uuid } from 'uuid';
import type { CustomShape, CustomShapeKind } from '../../../core/models/Area';
import type { Point2D } from '../../../core/geometry/polygonUtils';
import {
    isPointInPolygon,
    isPointInOrOnPolygon,
    splitPolygonByLine,
    polygonArea,
} from '../../../core/geometry/polygonUtils';
import {
    snapToPolygon,
    snapToShapeVertices,
    snapToAxis,
} from '../../../core/geometry/snapping';
import {
    SNAP_THRESHOLD_PX,
    CLOSE_THRESHOLD_PX,
    MIN_POLYGON_AREA,
    SHAPE_COPY_OFFSET_MM,
} from '../../../core/constants/materialConstants';
import {
    buildShapeFromDrag,
} from '../../../core/geometry/shapeBuilders';

export type DrawMode = 'polyline' | 'rectangle' | 'circle' | 'hexagon';

export interface DrawPoint extends Point2D {
    edgeIndex: number | null;
}

/** A shared edge between two adjacent base-split shapes, used for click-to-select and drag-to-adjust. */
export interface SplitLine {
    id: string;
    p1: Point2D;
    p2: Point2D;
    shapeIdA: string;
    shapeIdB: string;
}

/** Distance from point p to segment a→b (world units). */
function distPtToSeg(p: Point2D, a: Point2D, b: Point2D): number {
    const dx = b.x - a.x, dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Maximum radius from center that keeps a circle/hexagon inside the polygon (shortest distance to any edge). */
function maxRadiusInPoly(center: Point2D, poly: Point2D[]): number {
    let minDist = Infinity;
    for (let i = 0; i < poly.length; i++) {
        const d = distPtToSeg(center, poly[i], poly[(i + 1) % poly.length]);
        if (d < minDist) minDist = d;
    }
    return minDist;
}

/** Projects point p to the nearest point on any edge of the polygon boundary. */
function closestPtOnPoly(p: Point2D, poly: Point2D[]): Point2D {
    let bestDist = Infinity;
    let best: Point2D = poly[0];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const dx = b.x - a.x, dy = b.y - a.y;
        const lenSq = dx * dx + dy * dy;
        const t = lenSq > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq)) : 0;
        const proj = { x: a.x + t * dx, y: a.y + t * dy };
        const d = Math.hypot(p.x - proj.x, p.y - proj.y);
        if (d < bestDist) { bestDist = d; best = proj; }
    }
    return best;
}

export interface FloorDrawingState {
    isDrawing: boolean;
    drawPoints: DrawPoint[];
    currentMousePos: DrawPoint | null;
    shapes: CustomShape[];
    selectedShapeId: string | null;
}

interface UseFloorDrawingModeProps {
    floorPolygon: Point2D[];
    initialShapes: CustomShape[];
    onShapesChange: (shapes: CustomShape[]) => void;
}

export function useFloorDrawingMode({
    floorPolygon,
    initialShapes,
    onShapesChange,
}: UseFloorDrawingModeProps) {
    const [isDrawing, setIsDrawing] = useState(false);
    const [drawMode, setDrawMode] = useState<DrawMode>('polyline');
    const [drawPoints, setDrawPoints] = useState<DrawPoint[]>([]);
    const [currentMousePos, setCurrentMousePos] = useState<DrawPoint | null>(null);
    /** Drag-draw state for primitive shapes (rectangle/circle/hexagon). */
    const [dragStart, setDragStart] = useState<Point2D | null>(null);
    const [dragCurrent, setDragCurrent] = useState<Point2D | null>(null);
    const [shapes, setShapes] = useState<CustomShape[]>(initialShapes);
    const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
    const [selectedSplitLineId, setSelectedSplitLineId] = useState<string | null>(null);
    const shapesRef = useRef(shapes);
    shapesRef.current = shapes;
    /** Cached original endpoints when a split-line drag starts. */
    const splitLineDragRef = useRef<{ lineId: string; origP1: Point2D; origP2: Point2D } | null>(null);
    /** Last shapes computed during a split-line drag (committed on pointer-up). */
    const lastDragShapesRef = useRef<CustomShape[]>([]);
    /** Cached original points for the shape being moved. */
    const shapeMoveRef = useRef<{ shapeId: string; origPoints: Point2D[] } | null>(null);
    /** Edge drag ref: tracks which edge is being resized. */
    const edgeDragRef = useRef<{
        shapeId: string;
        edgeIndex: number;
        isVertical: boolean;
        lastClientX: number;
        lastClientY: number;
    } | null>(null);
    /** Which edge is currently hovered (for highlight). */
    const [hoveredEdge, setHoveredEdge] = useState<{ shapeId: string; edgeIndex: number } | null>(null);

    /** Shared edges between adjacent base-split shapes. */
    const splitLines = useMemo<SplitLine[]>(() => {
        const base = shapes.filter(s => s.isBaseFloorSplit);
        const result: SplitLine[] = [];
        const EPS = 0.5;
        const near = (a: Point2D, b: Point2D) =>
            Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS;
        for (let i = 0; i < base.length; i++) {
            for (let j = i + 1; j < base.length; j++) {
                const sa = base[i], sb = base[j];
                for (let ai = 0; ai < sa.points.length; ai++) {
                    const ap1 = sa.points[ai];
                    const ap2 = sa.points[(ai + 1) % sa.points.length];
                    for (let bi = 0; bi < sb.points.length; bi++) {
                        const bp1 = sb.points[bi];
                        const bp2 = sb.points[(bi + 1) % sb.points.length];
                        if (
                            (near(ap1, bp2) && near(ap2, bp1)) ||
                            (near(ap1, bp1) && near(ap2, bp2))
                        ) {
                            result.push({
                                id: `${sa.id}|${sb.id}`,
                                p1: ap1, p2: ap2,
                                shapeIdA: sa.id, shapeIdB: sb.id,
                            });
                        }
                    }
                }
            }
        }
        return result;
    }, [shapes]);

    useEffect(() => {
        // Don't reset during an active split-line drag
        if (splitLineDragRef.current) return;
        setShapes(initialShapes);
        // Only clear selection if the selected shape no longer exists in the new data
        setSelectedShapeId(prev => prev && initialShapes.some(s => s.id === prev) ? prev : null);
        setSelectedSplitLineId(null);
    }, [initialShapes]);

    // ── Start/stop drawing mode ──

    const startDrawing = useCallback((mode: DrawMode = 'polyline') => {
        setIsDrawing(true);
        setDrawMode(mode);
        setDrawPoints([]);
        setCurrentMousePos(null);
        setDragStart(null);
        setDragCurrent(null);
        setSelectedShapeId(null);
    }, []);

    const stopDrawing = useCallback(() => {
        setIsDrawing(false);
        setDrawMode('polyline');
        setDrawPoints([]);
        setCurrentMousePos(null);
        setDragStart(null);
        setDragCurrent(null);
    }, []);

    // ── Snap a raw point ──

    const snapPoint = useCallback((raw: Point2D, scale: number): DrawPoint => {
        const threshold = SNAP_THRESHOLD_PX / Math.max(scale, 0.001);

        // Priority 1: floor polygon edges/vertices
        const floorSnap = snapToPolygon(raw, floorPolygon, threshold);
        if (floorSnap) {
            return { x: floorSnap.point.x, y: floorSnap.point.y, edgeIndex: floorSnap.edgeIndex };
        }

        // Priority 2: existing shape vertices
        const shapeSnap = snapToShapeVertices(raw, shapesRef.current, threshold);
        if (shapeSnap) {
            return { x: shapeSnap.point.x, y: shapeSnap.point.y, edgeIndex: null };
        }

        // Priority 3: axis alignment with last draw point
        const pts = drawPoints;
        if (pts.length > 0) {
            const last = pts[pts.length - 1];
            const axisSnapped = snapToAxis(raw, last, threshold);
            return { x: axisSnapped.x, y: axisSnapped.y, edgeIndex: null };
        }

        return { x: raw.x, y: raw.y, edgeIndex: null };
    }, [floorPolygon, drawPoints]);

    // ── Handle mouse move (update preview) ──

    const handleMouseMove = useCallback((raw: Point2D, scale: number) => {
        if (!isDrawing) {
            setCurrentMousePos(null);
            return;
        }
        // Primitive drag-draw: clamp the drag endpoint to inside the floor polygon.
        if (drawMode !== 'polyline') {
            if (dragStart) {
                if (drawMode === 'rectangle') {
                    // Rectangle: clamp endpoint to floor boundary
                    const clamped = isPointInPolygon(raw, floorPolygon)
                        ? raw
                        : closestPtOnPoly(raw, floorPolygon);
                    setDragCurrent({ x: clamped.x, y: clamped.y });
                } else {
                    // Circle/Hexagon: clamp radius so shape stays inside floor
                    const rawRadius = Math.hypot(raw.x - dragStart.x, raw.y - dragStart.y);
                    const maxR = maxRadiusInPoly(dragStart, floorPolygon);
                    const clampedRadius = Math.min(rawRadius, maxR);
                    // Compute endpoint at clamped radius in the same direction
                    if (rawRadius > 0) {
                        const angle = Math.atan2(raw.y - dragStart.y, raw.x - dragStart.x);
                        setDragCurrent({
                            x: dragStart.x + clampedRadius * Math.cos(angle),
                            y: dragStart.y + clampedRadius * Math.sin(angle),
                        });
                    } else {
                        setDragCurrent({ x: dragStart.x, y: dragStart.y });
                    }
                }
            }
            return;
        }
        const snapped = snapPoint(raw, scale);
        // Only show cursor if it snaps to an edge or is inside the floor polygon
        if (snapped.edgeIndex !== null || isPointInPolygon(snapped, floorPolygon)) {
            setCurrentMousePos(snapped);
        } else {
            setCurrentMousePos(null);
        }
    }, [isDrawing, drawMode, dragStart, snapPoint, floorPolygon]);

    // ── Handle click ──

    const handleClick = useCallback((raw: Point2D, scale: number) => {
        // Primitive drag-draw consumes pointer-down/up directly; click-to-place is polyline-only.
        if (isDrawing && drawMode !== 'polyline') return;

        if (!isDrawing) {
            // Priority 1: split-line click (8 px hit zone)
            const lineThreshold = 8 / Math.max(scale, 0.001);
            for (const line of splitLines) {
                if (distPtToSeg(raw, line.p1, line.p2) <= lineThreshold) {
                    setSelectedSplitLineId(line.id);
                    setSelectedShapeId(null);
                    return;
                }
            }
            // Priority 2: shape polygon hit
            for (let i = shapes.length - 1; i >= 0; i--) {
                if (isPointInPolygon(raw, shapes[i].points)) {
                    setSelectedShapeId(shapes[i].id);
                    setSelectedSplitLineId(null);
                    return;
                }
            }
            setSelectedShapeId(null);
            setSelectedSplitLineId(null);
            return;
        }

        const snapped = snapPoint(raw, scale);

        // Restrict drawing to inside the floor polygon (or on its edges)
        if (snapped.edgeIndex === null && !isPointInPolygon(snapped, floorPolygon)) {
            return; // Don't place points outside the area
        }

        // Check if closing to first draw point
        if (drawPoints.length >= 2) {
            const first = drawPoints[0];
            const closeThreshold = CLOSE_THRESHOLD_PX / Math.max(scale, 0.001);
            const d = Math.sqrt((snapped.x - first.x) ** 2 + (snapped.y - first.y) ** 2);
            if (d <= closeThreshold) {
                // Close the polygon
                const closedPoints = [...drawPoints];
                finishShape(closedPoints);
                return;
            }
        }

        // Check if this is a 2-point split (click on edge while first point is also on an edge)
        if (drawPoints.length >= 1 &&
            drawPoints[0].edgeIndex !== null &&
            snapped.edgeIndex !== null &&
            drawPoints[0].edgeIndex !== snapped.edgeIndex) {
            // Try to split using the first placed point and this new edge point
            const splitResult = trySplit(drawPoints[0], snapped);
            if (splitResult) {
                setDrawPoints([]);
                // Stop drawing after a successful split (matches existing project)
                setIsDrawing(false);
                setCurrentMousePos(null);
                return;
            }
        }

        // Add point
        setDrawPoints(prev => [...prev, snapped]);
    }, [isDrawing, drawMode, drawPoints, shapes, snapPoint, floorPolygon]);

    // ── Try polygon split ──

    const trySplit = useCallback((p1: DrawPoint, p2: DrawPoint): boolean => {
        let anySplit = false;

        // First try splitting existing shapes — split ALL shapes the line crosses
        let currentShapes = [...shapesRef.current];
        const resultShapes: CustomShape[] = [];

        for (let i = 0; i < currentShapes.length; i++) {
            const shape = currentShapes[i];
            const result = splitPolygonByLine(shape.points, p1, p2);
            if (result) {
                const [left, right] = result;
                resultShapes.push(
                    { id: uuid(), points: left, material: shape.material ? { ...shape.material } : undefined, isBaseFloorSplit: shape.isBaseFloorSplit },
                    { id: uuid(), points: right, material: shape.material ? { ...shape.material } : undefined, isBaseFloorSplit: shape.isBaseFloorSplit },
                );
                anySplit = true;
            } else {
                // Keep shape unchanged
                resultShapes.push(shape);
            }
        }

        if (anySplit) {
            setShapes(resultShapes);
            onShapesChange(resultShapes);
            return true;
        }

        // Try splitting the base floor polygon (if no base split shapes exist yet)
        const hasBaseSplit = shapesRef.current.some(s => s.isBaseFloorSplit);
        if (!hasBaseSplit) {
            const result = splitPolygonByLine(floorPolygon, p1, p2);
            if (result) {
                const [left, right] = result;
                const newShapes = [
                    ...shapesRef.current,
                    { id: uuid(), points: left, isBaseFloorSplit: true },
                    { id: uuid(), points: right, isBaseFloorSplit: true },
                ];
                setShapes(newShapes);
                onShapesChange(newShapes);
                return true;
            }
        }

        return false;
    }, [floorPolygon, onShapesChange]);

    // ── Finish a drawn shape ──

    const finishShape = useCallback((points: DrawPoint[]) => {
        if (points.length < 3) {
            setDrawPoints([]);
            return;
        }

        const pts: Point2D[] = points.map(p => ({ x: p.x, y: p.y }));
        if (polygonArea(pts) < MIN_POLYGON_AREA) {
            setDrawPoints([]);
            return;
        }

        const newShape: CustomShape = {
            id: uuid(),
            points: pts,
        };
        const newShapes = [...shapesRef.current, newShape];
        setShapes(newShapes);
        onShapesChange(newShapes);
        setDrawPoints([]);
    }, [onShapesChange]);

    // ── Shape operations ──

    const deleteShape = useCallback((shapeId: string) => {
        const newShapes = shapesRef.current.filter(s => s.id !== shapeId);
        setShapes(newShapes);
        onShapesChange(newShapes);
        setSelectedShapeId(null);
    }, [onShapesChange]);

    const copyShape = useCallback((shapeId: string) => {
        const shape = shapesRef.current.find(s => s.id === shapeId);
        if (!shape) return;
        const offset = SHAPE_COPY_OFFSET_MM;
        const copy: CustomShape = {
            id: uuid(),
            points: shape.points.map(p => ({ x: p.x + offset, y: p.y + offset })),
            material: shape.material ? { ...shape.material } : undefined,
        };
        const newShapes = [...shapesRef.current, copy];
        setShapes(newShapes);
        onShapesChange(newShapes);
    }, [onShapesChange]);

    const rotateShape = useCallback((shapeId: string) => {
        const idx = shapesRef.current.findIndex(s => s.id === shapeId);
        if (idx === -1) return;
        const shape = shapesRef.current[idx];

        // Compute centroid
        let cx = 0, cy = 0;
        for (const p of shape.points) { cx += p.x; cy += p.y; }
        cx /= shape.points.length;
        cy /= shape.points.length;

        // Rotate 90° around centroid
        const cos90 = 0;
        const sin90 = 1;
        const rotated: Point2D[] = shape.points.map(p => ({
            x: cx + cos90 * (p.x - cx) - sin90 * (p.y - cy),
            y: cy + sin90 * (p.x - cx) + cos90 * (p.y - cy),
        }));

        const newShapes = [...shapesRef.current];
        newShapes[idx] = { ...shape, points: rotated };
        setShapes(newShapes);
        onShapesChange(newShapes);
    }, [onShapesChange]);

    const updateShapeMaterial = useCallback((shapeId: string, material: CustomShape['material']) => {
        const idx = shapesRef.current.findIndex(s => s.id === shapeId);
        if (idx === -1) return;
        const newShapes = [...shapesRef.current];
        newShapes[idx] = { ...newShapes[idx], material };
        setShapes(newShapes);
        onShapesChange(newShapes);
    }, [onShapesChange]);

    const updateShapePaving = useCallback((shapeId: string, paving: CustomShape['paving']) => {
        const idx = shapesRef.current.findIndex(s => s.id === shapeId);
        if (idx === -1) return;
        const newShapes = [...shapesRef.current];
        newShapes[idx] = { ...newShapes[idx], paving };
        setShapes(newShapes);
        onShapesChange(newShapes);
    }, [onShapesChange]);

    const replaceShapes = useCallback((nextShapes: CustomShape[]) => {
        setShapes(nextShapes);
        setSelectedShapeId(null);
        setSelectedSplitLineId(null);
        onShapesChange(nextShapes);
    }, [onShapesChange]);

    // ── Split-line drag operations ──

    /** Begin a drag session for the given split line — caches original endpoints. */
    const startMoveSplitLine = useCallback((lineId: string) => {
        const line = splitLines.find((l: SplitLine) => l.id === lineId);
        if (!line) return;
        splitLineDragRef.current = {
            lineId,
            origP1: { ...line.p1 },
            origP2: { ...line.p2 },
        };
        lastDragShapesRef.current = [];
        setSelectedSplitLineId(lineId);
        setSelectedShapeId(null);
    }, [splitLines]);

    /**
     * Move the split line by a cumulative delta (from pointer-down origin).
     * Updates the two adjacent shapes live; does NOT write to the store.
     */
    const moveSplitLine = useCallback((lineId: string, cumulativeDelta: Point2D) => {
        const drag = splitLineDragRef.current;
        if (!drag || drag.lineId !== lineId) return;

        const newP1 = closestPtOnPoly(
            { x: drag.origP1.x + cumulativeDelta.x, y: drag.origP1.y + cumulativeDelta.y },
            floorPolygon,
        );
        const newP2 = closestPtOnPoly(
            { x: drag.origP2.x + cumulativeDelta.x, y: drag.origP2.y + cumulativeDelta.y },
            floorPolygon,
        );

        const line = splitLines.find((l: SplitLine) => l.id === lineId);
        if (!line) return;

        const result = splitPolygonByLine(floorPolygon, newP1, newP2);
        if (!result) return;

        const [polyA, polyB] = result;
        const shapeA = shapesRef.current.find(s => s.id === line.shapeIdA);
        if (!shapeA || shapeA.points.length === 0) return;

        const centAx = shapeA.points.reduce((s, p) => s + p.x, 0) / shapeA.points.length;
        const centAy = shapeA.points.reduce((s, p) => s + p.y, 0) / shapeA.points.length;
        const aGoesLeft = isPointInPolygon({ x: centAx, y: centAy }, polyA);

        const newShapes = shapesRef.current.map(s => {
            if (s.id === line.shapeIdA) return { ...s, points: aGoesLeft ? polyA : polyB };
            if (s.id === line.shapeIdB) return { ...s, points: aGoesLeft ? polyB : polyA };
            return s;
        });

        setShapes(newShapes);
        lastDragShapesRef.current = newShapes;
    }, [splitLines, floorPolygon]);

    /** Commit the last dragged position to the draft store. */
    const commitMoveSplitLine = useCallback(() => {
        splitLineDragRef.current = null;
        const final = lastDragShapesRef.current.length > 0
            ? lastDragShapesRef.current
            : shapesRef.current;
        lastDragShapesRef.current = [];
        onShapesChange(final);
    }, [onShapesChange]);

    /** Remove both shapes sharing the given split line (effectively un-splits the floor). */
    const deleteSplitLine = useCallback((lineId: string) => {
        const line = splitLines.find((l: SplitLine) => l.id === lineId);
        if (!line) return;
        const newShapes = shapesRef.current.filter(
            s => s.id !== line.shapeIdA && s.id !== line.shapeIdB,
        );
        setShapes(newShapes);
        onShapesChange(newShapes);
        setSelectedSplitLineId(null);
    }, [splitLines, onShapesChange]);

    // ── Shape move (drag) ──

    /** Begin a move session — caches original polygon points. Only works on non-base-split shapes. */
    const startMoveShape = useCallback((shapeId: string) => {
        const shape = shapesRef.current.find(s => s.id === shapeId);
        if (!shape || shape.isBaseFloorSplit) return;
        shapeMoveRef.current = { shapeId, origPoints: shape.points.map(p => ({ ...p })) };
        setSelectedShapeId(shapeId);
        setSelectedSplitLineId(null);
    }, []);

    /** Translate the shape by a cumulative world-space delta from drag start. */
    const moveShape = useCallback((shapeId: string, delta: Point2D) => {
        const drag = shapeMoveRef.current;
        if (!drag || drag.shapeId !== shapeId) return;

        // Compute polygon bounding box
        let polyMinX = Infinity, polyMaxX = -Infinity, polyMinY = Infinity, polyMaxY = -Infinity;
        for (const p of floorPolygon) {
            if (p.x < polyMinX) polyMinX = p.x;
            if (p.x > polyMaxX) polyMaxX = p.x;
            if (p.y < polyMinY) polyMinY = p.y;
            if (p.y > polyMaxY) polyMaxY = p.y;
        }

        // Compute shape extent from original points
        let sMinX = Infinity, sMaxX = -Infinity, sMinY = Infinity, sMaxY = -Infinity;
        for (const p of drag.origPoints) {
            if (p.x < sMinX) sMinX = p.x;
            if (p.x > sMaxX) sMaxX = p.x;
            if (p.y < sMinY) sMinY = p.y;
            if (p.y > sMaxY) sMaxY = p.y;
        }

        // Clamp delta so shape bounding box stays within polygon bounding box
        let dx = delta.x, dy = delta.y;
        if (sMinX + dx < polyMinX) dx = polyMinX - sMinX;
        if (sMaxX + dx > polyMaxX) dx = polyMaxX - sMaxX;
        if (sMinY + dy < polyMinY) dy = polyMinY - sMinY;
        if (sMaxY + dy > polyMaxY) dy = polyMaxY - sMaxY;

        const newPoints = drag.origPoints.map(p => ({ x: p.x + dx, y: p.y + dy }));
        const newShapes = shapesRef.current.map(s =>
            s.id === shapeId ? { ...s, points: newPoints } : s,
        );
        setShapes(newShapes);
    }, [floorPolygon]);

    /** Commit the moved position to the draft store. */
    const commitMoveShape = useCallback(() => {
        shapeMoveRef.current = null;
        onShapesChange(shapesRef.current);
    }, [onShapesChange]);

    // ── Edge drag (resize shape by pulling an edge) ──

    /** Start dragging an edge — stores which edge and the initial client position. */
    const startEdgeDrag = useCallback((
        shapeId: string,
        edgeIndex: number,
        isVertical: boolean,
        clientX: number,
        clientY: number,
    ) => {
        edgeDragRef.current = { shapeId, edgeIndex, isVertical, lastClientX: clientX, lastClientY: clientY };
        setSelectedShapeId(shapeId);
        setSelectedSplitLineId(null);
    }, []);

    /**
     * Update the edge position during a drag.
     * Moves the two endpoints of the dragged edge by an incremental delta
     * constrained to a single axis (vertical edges → X only, horizontal → Y only).
     */
    const moveEdge = useCallback((clientX: number, clientY: number, worldScale: number) => {
        const drag = edgeDragRef.current;
        if (!drag) return;

        const dxClient = clientX - drag.lastClientX;
        const dyClient = clientY - drag.lastClientY;

        // Convert client-space pixels to world-space units
        const dxWorld = dxClient / worldScale;
        const dyWorld = dyClient / worldScale;

        // Constrain: vertical edges move on X, horizontal edges move on Y
        const applyX = drag.isVertical ? dxWorld : 0;
        const applyY = !drag.isVertical ? dyWorld : 0;
        if (applyX === 0 && applyY === 0) return;

        const shape = shapesRef.current.find(s => s.id === drag.shapeId);
        if (!shape) return;

        const pts = shape.points;
        const nextI = (drag.edgeIndex + 1) % pts.length;
        const p1Orig = pts[drag.edgeIndex];
        const p2Orig = pts[nextI];

        const newPts = pts.map((p, i) => {
            if (i === drag.edgeIndex || i === nextI) {
                return { x: p.x + applyX, y: p.y + applyY };
            }
            if (Math.hypot(p.x - p1Orig.x, p.y - p1Orig.y) < 0.1) {
                return { x: p.x + applyX, y: p.y + applyY };
            }
            if (Math.hypot(p.x - p2Orig.x, p.y - p2Orig.y) < 0.1) {
                return { x: p.x + applyX, y: p.y + applyY };
            }
            return p;
        });

        // Reject if any moved point goes outside the floor polygon
        if (!newPts.every(p => isPointInOrOnPolygon(p, floorPolygon))) return;

        // Only update the baseline when the move is accepted — prevents drift when rejected
        drag.lastClientX = clientX;
        drag.lastClientY = clientY;

        const newShapes = shapesRef.current.map(s =>
            s.id === drag.shapeId ? { ...s, points: newPts } : s,
        );
        setShapes(newShapes);
    }, [floorPolygon]);

    /** Commit the edge-drag result to the draft store. */
    const commitEdgeDrag = useCallback(() => {
        edgeDragRef.current = null;
        onShapesChange(shapesRef.current);
    }, [onShapesChange]);

    // ── Primitive drag-draw (rectangle / circle / hexagon) ──

    /** Commit a primitive shape (rectangle/circle/hexagon) to the shapes list. */
    const finishPrimitiveShape = useCallback((
        points: Point2D[],
        kind: CustomShapeKind,
    ) => {
        if (points.length < 3) return;
        if (polygonArea(points) < MIN_POLYGON_AREA) return;

        const newShape: CustomShape = {
            id: uuid(),
            points,
            shapeKind: kind,
        };
        const newShapes = [...shapesRef.current, newShape];
        setShapes(newShapes);
        onShapesChange(newShapes);
        setSelectedShapeId(newShape.id);
    }, [onShapesChange]);

    /** Pointer-down: start a primitive drag if a primitive tool is active and pointer is inside the floor. */
    const handlePrimitivePointerDown = useCallback((raw: Point2D) => {
        if (!isDrawing || drawMode === 'polyline') return false;
        if (!isPointInPolygon(raw, floorPolygon)) return false;
        setDragStart({ x: raw.x, y: raw.y });
        setDragCurrent({ x: raw.x, y: raw.y });
        return true;
    }, [isDrawing, drawMode, floorPolygon]);

    /** Pointer-up: commit the primitive shape and exit drawing mode. */
    const handlePrimitivePointerUp = useCallback((raw: Point2D) => {
        if (!isDrawing || drawMode === 'polyline') return false;
        const start = dragStart;
        if (!start) return false;

        let end: Point2D;
        if (drawMode === 'rectangle') {
            // Rectangle: clamp endpoint to floor boundary
            end = isPointInPolygon(raw, floorPolygon)
                ? { x: raw.x, y: raw.y }
                : closestPtOnPoly(raw, floorPolygon);
        } else {
            // Circle/Hexagon: clamp radius
            const rawRadius = Math.hypot(raw.x - start.x, raw.y - start.y);
            const maxR = maxRadiusInPoly(start, floorPolygon);
            const clampedRadius = Math.min(rawRadius, maxR);
            if (rawRadius > 0) {
                const angle = Math.atan2(raw.y - start.y, raw.x - start.x);
                end = {
                    x: start.x + clampedRadius * Math.cos(angle),
                    y: start.y + clampedRadius * Math.sin(angle),
                };
            } else {
                end = { x: start.x, y: start.y };
            }
        }

        // Need a non-degenerate drag.
        if (Math.hypot(end.x - start.x, end.y - start.y) < 1) {
            setDragStart(null);
            setDragCurrent(null);
            return false;
        }
        const kind = drawMode as CustomShapeKind;
        const points = buildShapeFromDrag(kind, start, end);
        finishPrimitiveShape(points, kind);
        // Single-shot tool: exit drawing mode after committing one shape.
        setIsDrawing(false);
        setDrawMode('polyline');
        setDragStart(null);
        setDragCurrent(null);
        setCurrentMousePos(null);
        return true;
    }, [isDrawing, drawMode, dragStart, floorPolygon, finishPrimitiveShape]);

    // ── ESC handler ──

    const handleEscape = useCallback(() => {
        if (isDrawing) {
            // Primitive drag-draw: just cancel — don't commit a partial shape.
            if (drawMode !== 'polyline') {
                stopDrawing();
                return true;
            }
            // If we have points, try to close the shape
            if (drawPoints.length >= 3) {
                finishShape(drawPoints);
            }
            stopDrawing();
            return true; // handled
        }
        if (selectedShapeId) {
            setSelectedShapeId(null);
            return true;
        }
        return false;
    }, [isDrawing, drawMode, drawPoints, selectedShapeId, finishShape, stopDrawing]);

    return {
        // State
        isDrawing,
        drawMode,
        drawPoints,
        currentMousePos,
        dragStart,
        dragCurrent,
        shapes,
        selectedShapeId,
        splitLines,
        selectedSplitLineId,

        // Actions
        startDrawing,
        stopDrawing,
        handleMouseMove,
        handleClick,
        handleEscape,
        handlePrimitivePointerDown,
        handlePrimitivePointerUp,

        // Shape operations
        deleteShape,
        copyShape,
        rotateShape,
        updateShapeMaterial,
        updateShapePaving,
        replaceShapes,
        setSelectedShapeId,
        setSelectedSplitLineId,

        // Split-line drag operations
        startMoveSplitLine,
        moveSplitLine,
        commitMoveSplitLine,
        deleteSplitLine,

        // Shape move (drag)
        startMoveShape,
        moveShape,
        commitMoveShape,

        // Edge drag (resize)
        hoveredEdge,
        setHoveredEdge,
        startEdgeDrag,
        moveEdge,
        commitEdgeDrag,
    };
}
