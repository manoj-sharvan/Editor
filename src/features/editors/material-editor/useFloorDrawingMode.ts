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

import { useState, useCallback, useRef } from 'react';
import { v4 as uuid } from 'uuid';
import type { CustomShape } from '../../../core/models/Area';
import type { Point2D } from '../../../core/geometry/polygonUtils';
import {
    isPointInPolygon,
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

export interface DrawPoint extends Point2D {
    edgeIndex: number | null;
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
    const [drawPoints, setDrawPoints] = useState<DrawPoint[]>([]);
    const [currentMousePos, setCurrentMousePos] = useState<DrawPoint | null>(null);
    const [shapes, setShapes] = useState<CustomShape[]>(initialShapes);
    const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
    const shapesRef = useRef(shapes);
    shapesRef.current = shapes;

    // ── Start/stop drawing mode ──

    const startDrawing = useCallback(() => {
        setIsDrawing(true);
        setDrawPoints([]);
        setCurrentMousePos(null);
        setSelectedShapeId(null);
    }, []);

    const stopDrawing = useCallback(() => {
        setIsDrawing(false);
        setDrawPoints([]);
        setCurrentMousePos(null);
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
        const snapped = snapPoint(raw, scale);
        // Only show cursor if it snaps to an edge or is inside the floor polygon
        if (snapped.edgeIndex !== null || isPointInPolygon(snapped, floorPolygon)) {
            setCurrentMousePos(snapped);
        } else {
            setCurrentMousePos(null);
        }
    }, [isDrawing, snapPoint, floorPolygon]);

    // ── Handle click ──

    const handleClick = useCallback((raw: Point2D, scale: number) => {
        if (!isDrawing) {
            // Selection mode — check if clicked inside a shape
            for (let i = shapes.length - 1; i >= 0; i--) {
                if (isPointInPolygon(raw, shapes[i].points)) {
                    setSelectedShapeId(shapes[i].id);
                    return;
                }
            }
            setSelectedShapeId(null);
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
    }, [isDrawing, drawPoints, shapes, snapPoint, floorPolygon]);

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

    // ── ESC handler ──

    const handleEscape = useCallback(() => {
        if (isDrawing) {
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
    }, [isDrawing, drawPoints, selectedShapeId, finishShape, stopDrawing]);

    return {
        // State
        isDrawing,
        drawPoints,
        currentMousePos,
        shapes,
        selectedShapeId,

        // Actions
        startDrawing,
        stopDrawing,
        handleMouseMove,
        handleClick,
        handleEscape,

        // Shape operations
        deleteShape,
        copyShape,
        rotateShape,
        updateShapeMaterial,
        setSelectedShapeId,
    };
}
