import React, { useCallback, useState, useMemo, useEffect, useRef } from 'react';
import { v4 as uuid } from 'uuid';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { useNotificationStore } from '../../../store/notificationStore';
import { useMaterialEditorHistory, type MaterialEditorSnapshot } from './useMaterialEditorHistory';
import type { LineMaterial } from '../../../core/models/Line';
import type { Line } from '../../../core/models/Line';
import type { AreaMaterialConfig } from '../../../core/models/Area';
import type { Area, PavingConfig } from '../../../core/models/Area';
import type { ExternalAreaMaterialConfig } from '../../../core/models/ExternalArea';
import type { TextureLibraryItem, WallSide, EditorMode, TextureTab } from '../shared/editorTypes';
import { calculateInnerPolygon } from '../../../core/geometry/polygonUtils';
import type { Point2D } from '../../../core/geometry/polygonUtils';
import { isPointInPolygon, isPointInOrOnPolygon } from '../../../core/geometry/polygonUtils';
import { computeJoins } from '../../../core/geometry/wallGeometry';
import type { CustomShape } from '../../../core/models/Area';
import { getBaseTexture, getNormalTexture, getRoughnessTexture, getMetallicTexture } from '../../../core/utils/imageUtils';
import {
    DEFAULT_REPEAT_MM,
    DEFAULT_ROUGHNESS,
    DEFAULT_METALNESS,
    DEFAULT_WALL_COLOR,
    DEFAULT_WALL_COLOR_HASH,
    TEXTURE_APPLIED_COLOR,
    MATERIAL_CODE_DEFAULT,
    MATERIAL_CODE_TEXTURE,
    EMPTY_MATERIAL_URLS,
    DEFAULT_EDGE_HALF_THICKNESS_MM,
    INNER_POLYGON_SAFETY_MARGIN_MM,
} from '../../../core/constants/materialConstants';
import { MaterialEditorLeftPanel } from './MaterialEditorLeftPanel';
import { MaterialEditorCanvas } from './MaterialEditorCanvas';
import { MaterialEditorRightPanel } from './MaterialEditorRightPanel';
import { PavingPanel } from './PavingPanel';
import { WallEditorLeftRail, type WallLeftMenu } from './WallEditorLeftRail';
import { WallDecorPanel, WALL_DECOR_DRAG_KIND, type WallDecorDragPayload } from './WallDecorPanel';
import type { Item } from '../../../core/models/Item';
import { CurrentTextureIndicator } from './CurrentTextureIndicator';
import { useFloorDrawingMode } from './useFloorDrawingMode';
import { Delete as DeleteIcon, ContentCopy as CopyIcon, DragIndicator as DragIndicatorIcon } from '@mui/icons-material';
import { DrawToolbar } from './DrawToolbar';
import { MSG_NOT_ENOUGH_SPACE } from '../../../core/constants/uiConstants';

/** Normalize ExternalAreaMaterialConfig to AreaMaterialConfig for editing.
 *  Handles legacy `repeat: [x,y]` → `repeatX/repeatY` migration and ensures `code` exists. */
function normalizeExternalMaterial(ext: ExternalAreaMaterialConfig): AreaMaterialConfig {
    const color = ext.color ? (ext.color.startsWith('#') ? ext.color : `#${ext.color}`) : DEFAULT_WALL_COLOR_HASH;
    return {
        code: ext.code ?? (ext.mapUrl ? MATERIAL_CODE_TEXTURE : MATERIAL_CODE_DEFAULT),
        color,
        mapUrl: ext.mapUrl ?? undefined,
        normalUrl: ext.normalUrl,
        roughnessUrl: ext.roughnessUrl,
        metalnessUrl: ext.metalnessUrl,
        aoUrl: ext.aoUrl,
        emissionUrl: ext.emissionUrl,
        displacementUrl: ext.displacementUrl,
        roughness: ext.roughness,
        metalness: ext.metalness,
        opacity: ext.opacity,
        repeatX: ext.repeatX ?? ext.repeat?.[0] ?? DEFAULT_REPEAT_MM,
        repeatY: ext.repeatY ?? ext.repeat?.[1] ?? DEFAULT_REPEAT_MM,
        rotation: ext.rotation,
        flipY: ext.flipY,
    };
}

interface MaterialEditorProps {
    elementId: string;
    /** When provided (3D), side is fixed; when null (2D), user picks side in left panel */
    side: 'inner' | 'outer' | null;
    onClose: () => void;
    editorMode?: EditorMode;
}

/**
 * Full-screen Material Editor dialog.
 * Common editor for wall / floor sub-editors.
 *
 * repeatX / repeatY = physical tile size in mm (how wide/tall one texture image is in the real world).
 * Canvas uses: numberOfTiles = wallSizeMm / repeatX  →  tilePixels = canvasRectPx / numberOfTiles
 * If repeatX == wallWidth, one image fills the wall.
 */
export const MaterialEditor: React.FC<MaterialEditorProps> = React.memo(({ elementId, side: sideProp, onClose, editorMode = 'wall' }) => {
    const isFloor = editorMode === 'floor';
    const isCeiling = editorMode === 'ceiling';
    const isExternalArea = editorMode === 'external_area';
    /** True for floor, ceiling, or external_area — all are polygon-based surface editors */
    const isSurface = isFloor || isCeiling || isExternalArea;
    /** True for any editor mode that supports custom shapes */
    const supportsShapes = isSurface || editorMode === 'wall';
    /** Property key to read/write on the Area object (not used for external_area) */
    const surfaceKey = isCeiling ? 'ceiling_properties' : 'floor_properties';

    // Wall data
    const wallElement = useSceneStore(useCallback(s => isSurface ? null : s.activeLayer.lines[elementId], [elementId, isSurface]));
    // Floor/Ceiling data
    const areaElement = useSceneStore(useCallback(s => (isSurface && !isExternalArea) ? s.activeLayer.areas[elementId] : null, [elementId, isSurface, isExternalArea]));
    // External Area data
    const externalAreaElement = useSceneStore(useCallback(s => isExternalArea ? s.activeLayer.externalAreas[elementId] : null, [elementId, isExternalArea]));

    const vertices = useSceneStore(s => s.activeLayer.vertices);
    const allLines = useSceneStore(s => s.activeLayer.lines);
    const allHoles = useSceneStore(s => s.activeLayer.holes);
    const updateWall = useSceneStore(s => s.updateWall);
    const updateArea = useSceneStore(s => s.updateArea);
    const updateExternalArea = useSceneStore(s => s.updateExternalArea);
    const addItem = useSceneStore(s => s.addItem);
    const addHole = useSceneStore(s => s.addHole);
    const updateItem = useSceneStore(s => s.updateItem);
    const updateHole = useSceneStore(s => s.updateHole);
    const allItems = useSceneStore(s => s.activeLayer.items);
    const unit = useUIStore(s => s.unit);

    // 2D mode: user picks side in left panel (internal state)
    // 3D mode: side is fixed from prop
    // Floor mode: no sides
    const [localSide, setLocalSide] = useState<WallSide>(sideProp ?? 'inner');
    const activeSide: WallSide = localSide;

    // The 3D engine and underlying store use the opposite inner/outer convention
    // from what the editor displays (after the face-mapping fix in useEntityActions).
    // All reads/writes against the store (wallShapes, wallMaterials, wallTopOffsets, ...)
    // must go through storeSide so what the user sees on the active tab is what 3D
    // renders on that physical face.
    const storeSide: WallSide = activeSide === 'inner' ? 'outer' : 'inner';

    useEffect(() => {
        if (sideProp) {
            setLocalSide(sideProp);
        }
    }, [sideProp]);


    const [activeTab, setActiveTab] = useState<TextureTab>('textures');
    // Wall-editor only: which left-side menu is visible (Textures default, or Wall Decor).
    const [activeLeftMenu, setActiveLeftMenu] = useState<WallLeftMenu>('textures');

    // ── Floor/Ceiling drawing mode ──
    const floorPolygon = useMemo<Point2D[]>(() => {
        if (!isSurface) return [];
        const sourceElement = isExternalArea ? externalAreaElement : areaElement;
        if (!sourceElement) return [];
        const pts: Point2D[] = [];
        for (const vid of sourceElement.vertices) {
            const v = vertices[vid];
            if (v) pts.push({ x: v.x, y: v.y });
        }
        return pts;
    }, [isSurface, isExternalArea, areaElement, externalAreaElement, vertices]);

    // Compute half-wall-thickness per edge for floor rendering
    const floorEdgeThicknesses = useMemo<number[]>(() => {
        if (!isSurface) return [];
        const sourceElement = isExternalArea ? externalAreaElement : areaElement;
        if (!sourceElement) return [];
        const thicknesses: number[] = [];
        const areaVerts = sourceElement.vertices;
        for (let i = 0; i < areaVerts.length; i++) {
            if (isExternalArea) {
                // External areas don't have surrounding walls — use minimal inset
                thicknesses.push(DEFAULT_EDGE_HALF_THICKNESS_MM);
            } else {
                const v1 = areaVerts[i];
                const v2 = areaVerts[(i + 1) % areaVerts.length];
                // Find the wall (line) connecting these two vertices
                let wallThickness = DEFAULT_EDGE_HALF_THICKNESS_MM * 2;
                for (const lineId of Object.keys(allLines)) {
                    const line = allLines[lineId];
                    if ((line.vertices[0] === v1 && line.vertices[1] === v2) ||
                        (line.vertices[0] === v2 && line.vertices[1] === v1)) {
                        wallThickness = line.properties?.thickness?.length ?? (DEFAULT_EDGE_HALF_THICKNESS_MM * 2);
                        break;
                    }
                }
                thicknesses.push(wallThickness / 2);
            }
        }
        return thicknesses;
    }, [isSurface, isExternalArea, areaElement, externalAreaElement, allLines]);

    // Compute the inner floor polygon (inset from wall centerlines by half wall thickness + safety margin)
    // This matches the existing project's calculateInnerPolygonPointsWithIndividualThicknesses
    const innerFloorPolygon = useMemo<Point2D[]>(() => {
        if (floorPolygon.length < 3 || floorEdgeThicknesses.length === 0) return floorPolygon;
        // Add 0.5mm safety margin per edge, matching existing project
        const thicknessesWithMargin = floorEdgeThicknesses.map(t => t + INNER_POLYGON_SAFETY_MARGIN_MM);
        return calculateInnerPolygon(floorPolygon, thicknessesWithMargin);
    }, [floorPolygon, floorEdgeThicknesses]);

    // ── Wall surface polygon (rectangle boundary for drawing mode) ──
    const wallSurfaceMetrics = useMemo(() => {
        if (isSurface || !wallElement) return null;
        const va = vertices[wallElement.vertices[0]];
        const vb = vertices[wallElement.vertices[1]];
        if (!va || !vb) return null;
        const dx = vb.x - va.x, dy = vb.y - va.y;
        const centerW = Math.sqrt(dx * dx + dy * dy);
        const h = wallElement.properties.height.length;
        const joins = computeJoins(allLines, vertices);
        const j = joins.get(wallElement.id);
        const innerW = j ? Math.hypot(j.end.left.x - j.start.left.x, j.end.left.y - j.start.left.y) : centerW;
        const outerW = j ? Math.hypot(j.end.right.x - j.start.right.x, j.end.right.y - j.start.right.y) : centerW;
        return { innerW, outerW, h };
    }, [isSurface, wallElement, vertices, allLines]);

    const wallSurfacePolygon = useMemo<Point2D[]>(() => {
        if (!wallSurfaceMetrics) return [];
        const w = activeSide === 'inner' ? wallSurfaceMetrics.innerW : wallSurfaceMetrics.outerW;
        const h = wallSurfaceMetrics.h;
        return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
    }, [wallSurfaceMetrics, activeSide]);

    const storeWallMaterials = useMemo<{ inner: LineMaterial; outer: LineMaterial } | null>(() => {
        if (isSurface || !wallElement) return null;
        const defaultMat: LineMaterial = { code: 'DEFAULT', color: wallElement.properties.color };
        return {
            inner: { ...(wallElement.inner_properties?.material ?? defaultMat) },
            outer: { ...(wallElement.outer_properties?.material ?? defaultMat) },
        };
    }, [isSurface, wallElement]);

    const storeSurfaceMaterial = useMemo<AreaMaterialConfig | null>(() => {
        if (!isSurface) return null;
        if (isExternalArea) {
            if (!externalAreaElement) return null;
            return normalizeExternalMaterial(externalAreaElement.material);
        }
        if (!areaElement) return null;
        return { ...areaElement[surfaceKey].material };
    }, [isSurface, isExternalArea, areaElement, externalAreaElement, surfaceKey]);

    const storeSurfaceShapes = useMemo<import('../../../core/models/Area').CustomShape[]>(() => {
        if (!isSurface) return [];
        if (isExternalArea) return []; // External areas don't support custom shapes
        if (!areaElement) return [];
        return (areaElement[surfaceKey].customShapes ?? []).map(s => ({
            ...s,
            points: s.points.map(p => ({ ...p })),
            material: s.material ? { ...s.material } : undefined,
        }));
    }, [isSurface, isExternalArea, areaElement, surfaceKey]);

    /** Paving config stored on the surface. Only floor + external_area support paving. */
    const storeSurfacePaving = useMemo<PavingConfig>(() => {
        const empty: PavingConfig = { pattern: 'none' };
        if (!isSurface) return empty;
        if (isExternalArea) return externalAreaElement?.paving ? { ...externalAreaElement.paving } : empty;
        if (!areaElement || isCeiling) return empty;
        return areaElement.floor_properties?.paving ? { ...areaElement.floor_properties.paving } : empty;
    }, [isSurface, isExternalArea, isCeiling, areaElement, externalAreaElement]);

    // ── Per-side wall shape state ──
    const storeWallShapes = useMemo<{ inner: CustomShape[]; outer: CustomShape[] } | null>(() => {
        if (isSurface || !wallElement) return null;
        const copy = (arr?: CustomShape[]) => (arr ?? []).map(s => ({
            ...s,
            points: s.points.map(p => ({ ...p })),
            material: s.material ? { ...s.material } : undefined,
        }));
        return {
            inner: copy(wallElement.inner_properties?.customShapes),
            outer: copy(wallElement.outer_properties?.customShapes),
        };
    }, [isSurface, wallElement]);

    const storeWallTopOffsets = useMemo<{ left: number; center: number; right: number; centerX?: number } | null>(() => {
        if (isSurface || !wallElement) return null;
        const raw = wallElement.properties.customHeight;
        const h = wallElement.properties.height.length;
        if (!raw) return { left: h, center: h, right: h };
        const left = Number.isFinite(raw.left) ? Math.max(0, Number(raw.left)) : h;
        const center = Number.isFinite(raw.center) ? Math.max(0, Number(raw.center)) : h;
        const right = Number.isFinite(raw.right) ? Math.max(0, Number(raw.right)) : h;
        // Treat all-zeros as legacy "no offset" data → default to wall height
        if (left === 0 && center === 0 && right === 0) {
            return { left: h, center: h, right: h, centerX: Number.isFinite(raw.centerX) ? Number(raw.centerX) : undefined };
        }
        return { left, center, right, centerX: Number.isFinite(raw.centerX) ? Number(raw.centerX) : undefined };
    }, [isSurface, wallElement]);

    const [draftWallMaterials, setDraftWallMaterials] = useState<{ inner: LineMaterial; outer: LineMaterial } | null>(null);
    const [draftWallShapes, setDraftWallShapes] = useState<{ inner: CustomShape[]; outer: CustomShape[] }>({ inner: [], outer: [] });
    const [draftWallTopOffsets, setDraftWallTopOffsets] = useState<{ left: number; center: number; right: number; centerX?: number }>({ left: 0, center: 0, right: 0, centerX: undefined });
    const [draftSurfaceMaterial, setDraftSurfaceMaterial] = useState<AreaMaterialConfig | null>(null);
    const [draftSurfaceShapes, setDraftSurfaceShapes] = useState<import('../../../core/models/Area').CustomShape[]>([]);
    const [draftSurfacePaving, setDraftSurfacePaving] = useState<PavingConfig>({ pattern: 'none' });
    const [isPavingPanelOpen, setIsPavingPanelOpen] = useState(false);

    // Drag offset (px) applied on top of the centred paving/shape action menu so the
    // user can move it out of the way of the shape being edited.
    const [pavingMenuOffset, setPavingMenuOffset] = useState({ x: 0, y: 0 });
    const pavingMenuDragRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);

    const handlePavingMenuDragDown = useCallback((e: React.PointerEvent) => {
        pavingMenuDragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            baseX: pavingMenuOffset.x,
            baseY: pavingMenuOffset.y,
        };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }, [pavingMenuOffset]);

    const handlePavingMenuDragMove = useCallback((e: React.PointerEvent) => {
        const d = pavingMenuDragRef.current;
        if (!d) return;
        setPavingMenuOffset({ x: d.baseX + (e.clientX - d.startX), y: d.baseY + (e.clientY - d.startY) });
    }, []);

    const handlePavingMenuDragUp = useCallback(() => {
        pavingMenuDragRef.current = null;
    }, []);

    // ── Local undo/redo history ──
    const history = useMaterialEditorHistory();
    const showNotification = useNotificationStore(s => s.showNotification);
    /** Suppress history recording while we apply an undo/redo snapshot. */
    const applyingRef = useRef(false);

    const currentSnapshot = useMemo<MaterialEditorSnapshot>(() => ({
        wallMaterials: draftWallMaterials,
        wallShapes: draftWallShapes,
        wallTopOffsets: draftWallTopOffsets,
        surfaceMaterial: draftSurfaceMaterial,
        surfaceShapes: draftSurfaceShapes,
        surfacePaving: draftSurfacePaving,
    }), [draftWallMaterials, draftWallShapes, draftWallTopOffsets, draftSurfaceMaterial, draftSurfaceShapes, draftSurfacePaving]);

    /** Snapshot the latest draft state via a ref so callbacks don't need
     *  to depend on every draft field (which would break their memoization). */
    const snapshotRef = useRef(currentSnapshot);
    snapshotRef.current = currentSnapshot;

    const recordHistory = useCallback((coalesceKey?: string) => {
        if (applyingRef.current) return;
        history.record(snapshotRef.current, coalesceKey);
    }, [history]);

    const applySnapshot = useCallback((snap: MaterialEditorSnapshot) => {
        applyingRef.current = true;
        try {
            setDraftWallMaterials(snap.wallMaterials);
            setDraftWallShapes(snap.wallShapes);
            setDraftWallTopOffsets(snap.wallTopOffsets);
            setDraftSurfaceMaterial(snap.surfaceMaterial);
            setDraftSurfaceShapes(snap.surfaceShapes);
            setDraftSurfacePaving(snap.surfacePaving);
        } finally {
            // Release on next tick so React-batched state updates settle first.
            queueMicrotask(() => { applyingRef.current = false; });
        }
    }, []);

    const handleUndo = useCallback(() => {
        const prev = history.undo(snapshotRef.current);
        if (prev) applySnapshot(prev);
    }, [history, applySnapshot]);

    const handleRedo = useCallback(() => {
        const next = history.redo(snapshotRef.current);
        if (next) applySnapshot(next);
    }, [history, applySnapshot]);

    useEffect(() => {
        if (storeWallMaterials) {
            setDraftWallMaterials(storeWallMaterials);
        }
    }, [storeWallMaterials]);

    useEffect(() => {
        if (storeSurfaceMaterial) {
            setDraftSurfaceMaterial(storeSurfaceMaterial);
        }
    }, [storeSurfaceMaterial]);

    useEffect(() => {
        setDraftSurfaceShapes(storeSurfaceShapes);
    }, [storeSurfaceShapes]);

    useEffect(() => {
        setDraftSurfacePaving(storeSurfacePaving);
    }, [storeSurfacePaving]);

    useEffect(() => {
        if (storeWallShapes) setDraftWallShapes(storeWallShapes);
    }, [storeWallShapes]);

    useEffect(() => {
        if (storeWallTopOffsets) setDraftWallTopOffsets(storeWallTopOffsets);
    }, [storeWallTopOffsets]);

    const activeWallShapes = useMemo(() => draftWallShapes[storeSide] ?? [], [draftWallShapes, storeSide]);

    // Holes on the current wall — rendered as cut-outs in the wall editor canvas.
    // Defensive: try both wall.holes ids AND filtering activeLayer.holes by hole.line.
    const wallHoles = useMemo(() => {
        if (isSurface || !wallElement) return undefined;
        const wallId = wallElement.id;
        const idSet = new Set<string>(wallElement.holes ?? []);
        const resolved: import('../../../core/models/Hole').Hole[] = [];
        for (const h of Object.values(allHoles)) {
            if (!h) continue;
            if (idSet.has(h.id) || h.line === wallId) resolved.push(h);
        }
        return resolved;
    }, [isSurface, wallElement, allHoles]);

    // Items mounted on this wall (wall-decor) — rendered only on the face they
    // physically sit on. We derive the side from the item's world position
    // (perpendicular offset from the wall centerline) rather than the stored
    // parent_wall_side tag, so legacy items written with an inverted tag still
    // appear on the correct face. Convention (verified against 3D rendering):
    //   dot(itemRel, +CCW_normal) > 0  →  inner face
    //   dot(itemRel, +CCW_normal) < 0  →  outer face
    const wallItems = useMemo(() => {
        if (isSurface || !wallElement) return undefined;
        const wallId = wallElement.id;
        const va = vertices[wallElement.vertices[0]];
        const vb = vertices[wallElement.vertices[1]];
        if (!va || !vb) return [];
        const wdx = vb.x - va.x, wdy = vb.y - va.y;
        const wallLen = Math.hypot(wdx, wdy);
        if (wallLen <= 0) return [];
        const perpDx = -wdy / wallLen;
        const perpDy = wdx / wallLen;
        return Object.values(allItems).filter(it => {
            if (!it || it.parent_wall_id !== wallId) return false;
            const dot = (it.x - va.x) * perpDx + (it.y - va.y) * perpDy;
            const physicalSide: WallSide = dot >= 0 ? 'inner' : 'outer';
            return physicalSide === activeSide;
        }) as import('../../../core/models/Item').Item[];
    }, [isSurface, wallElement, allItems, activeSide, vertices]);

    // Selection state for wall objects (items or holes) clicked in the wall editor.
    const [selectedWallObject, setSelectedWallObject] = useState<{ kind: 'item' | 'hole'; id: string } | null>(null);
    // Keep refs to drag-start positions so cumulative deltas resolve against the original state.
    const wallObjectDragStartRef = useRef<{
        kind: 'item' | 'hole';
        id: string;
        // item snapshot
        worldX?: number; worldY?: number; altitude?: number;
        // hole snapshot
        offset?: number;
    } | null>(null);

    const handleWallObjectSelect = useCallback((sel: { kind: 'item' | 'hole'; id: string } | null) => {
        setSelectedWallObject(sel);
        if (sel) {
            // Capture starting position so the cumulative delta resolves against it.
            if (sel.kind === 'item') {
                const it = allItems[sel.id];
                if (it) {
                    wallObjectDragStartRef.current = {
                        kind: 'item', id: sel.id,
                        worldX: it.x, worldY: it.y,
                        altitude: it.properties?.altitude?.length ?? 0,
                    };
                }
            } else {
                const h = allHoles[sel.id];
                if (h) {
                    wallObjectDragStartRef.current = {
                        kind: 'hole', id: sel.id,
                        offset: h.offset ?? 0,
                        altitude: h.properties?.altitude?.length ?? 0,
                    };
                }
            }
        } else {
            wallObjectDragStartRef.current = null;
        }
    }, [allItems, allHoles]);

    const handleWallObjectDrag = useCallback((sel: { kind: 'item' | 'hole'; id: string }, deltaWallMm: { x: number; y: number }) => {
        if (!wallElement) return;
        const start = wallObjectDragStartRef.current;
        if (!start || start.kind !== sel.kind || start.id !== sel.id) return;
        const va = vertices[wallElement.vertices[0]];
        const vb = vertices[wallElement.vertices[1]];
        if (!va || !vb) return;
        const wdx = vb.x - va.x, wdy = vb.y - va.y;
        const wallLen = Math.sqrt(wdx * wdx + wdy * wdy);
        if (wallLen <= 0) return;
        const ux = wdx / wallLen, uy = wdy / wallLen;
        const faceH = wallSurfaceMetrics?.h ?? wallElement.properties.height.length;
        const innerLen = wallSurfaceMetrics?.innerW ?? wallLen;
        // When viewing from outer side, drag-x is mirrored relative to the data axis (va→vb).
        const dragSign = activeSide === 'outer' ? -1 : 1;
        const dxMm = deltaWallMm.x * dragSign;

        if (sel.kind === 'item') {
            const it = allItems[sel.id];
            if (!it || start.worldX === undefined || start.worldY === undefined || start.altitude === undefined) return;
            const hw = it.properties?.width?.length ?? 0;
            const hh = it.properties?.height?.length ?? 0;
            const startT = (start.worldX - va.x) * ux + (start.worldY - va.y) * uy;
            const nextT = Math.max(hw / 2, Math.min(wallLen - hw / 2, startT + dxMm));
            const dT = nextT - startT;
            const nextX = start.worldX + ux * dT;
            const nextY = start.worldY + uy * dT;
            const maxAlt = Math.max(0, faceH - hh);
            const nextAlt = Math.max(0, Math.min(maxAlt, start.altitude - deltaWallMm.y));
            updateItem(sel.id, {
                x: nextX,
                y: nextY,
                properties: {
                    ...it.properties,
                    altitude: { length: nextAlt },
                },
            });
        } else {
            const h = allHoles[sel.id];
            if (!h || start.offset === undefined || start.altitude === undefined) return;
            const hw = h.properties?.width?.length ?? 0;
            const hh = h.properties?.height?.length ?? 0;
            // Holes always use inner-side length (corner joins narrow the wall) regardless of activeSide.
            const nextOffset = Math.max(hw / 2, Math.min(innerLen - hw / 2, start.offset + dxMm));
            const maxAlt = Math.max(0, faceH - hh);
            const nextAlt = Math.max(0, Math.min(maxAlt, start.altitude - deltaWallMm.y));
            updateHole(sel.id, {
                offset: nextOffset,
                properties: {
                    ...h.properties,
                    altitude: { length: nextAlt },
                },
            });
        }
    }, [wallElement, vertices, allItems, allHoles, updateItem, updateHole, wallSurfaceMetrics, activeSide]);

    const handleWallObjectDragEnd = useCallback(() => {
        // Refresh snapshot so a subsequent drag (without re-click) starts from the new position.
        const sel = selectedWallObject;
        if (!sel) { wallObjectDragStartRef.current = null; return; }
        if (sel.kind === 'item') {
            const it = allItems[sel.id];
            if (it) {
                wallObjectDragStartRef.current = {
                    kind: 'item', id: sel.id,
                    worldX: it.x, worldY: it.y,
                    altitude: it.properties?.altitude?.length ?? 0,
                };
            }
        } else {
            const h = allHoles[sel.id];
            if (h) {
                wallObjectDragStartRef.current = {
                    kind: 'hole', id: sel.id,
                    offset: h.offset ?? 0,
                    altitude: h.properties?.altitude?.length ?? 0,
                };
            }
        }
    }, [selectedWallObject, allItems, allHoles]);

    const handleShapesChange = useCallback((shapes: import('../../../core/models/Area').CustomShape[]) => {
        recordHistory('shapes-change');
        if (isSurface) {
            setDraftSurfaceShapes(shapes);
        } else {
            setDraftWallShapes(prev => ({ ...prev, [storeSide]: shapes }));
        }
    }, [isSurface, storeSide, recordHistory]);

    const drawingPolygon = isSurface ? innerFloorPolygon : wallSurfacePolygon;
    const drawingShapes = isSurface ? draftSurfaceShapes : activeWallShapes;

    const floorDrawing = useFloorDrawingMode({
        floorPolygon: drawingPolygon,
        initialShapes: drawingShapes,
        onShapesChange: handleShapesChange,
    });

    // Ensure only one tool is active at a time
    const handleStartDrawing = useCallback((mode: 'polyline' | 'rectangle' | 'circle' | 'hexagon' = 'polyline') => {
        floorDrawing.startDrawing(mode);
    }, [floorDrawing]);

    const handleRightClick = useCallback(() => {
        if (floorDrawing.isDrawing) {
            floorDrawing.stopDrawing();
        }
    }, [floorDrawing]);



    // Unified click/move handlers that dispatch to the active tool
    const handleCanvasClick = useCallback((worldPt: { x: number; y: number }, zoom: number) => {
        if (floorDrawing.isDrawing) {
            floorDrawing.handleClick(worldPt, zoom);
        } else {
            // Selection mode — allow clicking shapes
            floorDrawing.handleClick(worldPt, zoom);
        }
    }, [floorDrawing]);

    const handleCanvasMouseMove = useCallback((worldPt: { x: number; y: number }, zoom: number) => {
        if (floorDrawing.isDrawing) {
            floorDrawing.handleMouseMove(worldPt, zoom);
        }
    }, [floorDrawing]);

    /** Copy a custom shape. Places the copy adjacent to the original (right → left → up → down),
     *  with a 10mm gap. If none of the four directions fit inside the surface polygon,
     *  shows the standard "not enough space" notification (parameterised by surface kind). */
    const handleCopyShape = useCallback((shapeId: string) => {
        const shape = floorDrawing.shapes.find(s => s.id === shapeId);
        if (!shape) return;
        const polygon = drawingPolygon;
        if (polygon.length < 3) return;

        // Bounding box of the source shape
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of shape.points) {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
        }
        const bw = maxX - minX;
        const bh = maxY - minY;
        const GAP_MM = 10;

        // Try right, left, up, down — first direction whose shifted polygon stays inside wins.
        const shifts: Array<{ dx: number; dy: number }> = [
            { dx: bw + GAP_MM, dy: 0 },   // right
            { dx: -(bw + GAP_MM), dy: 0 }, // left
            { dx: 0, dy: -(bh + GAP_MM) }, // up
            { dx: 0, dy: bh + GAP_MM },    // down
        ];

        let placedPoints: { x: number; y: number }[] | null = null;
        for (const s of shifts) {
            const candidate = shape.points.map(p => ({ x: p.x + s.dx, y: p.y + s.dy }));
            if (candidate.every(p => isPointInOrOnPolygon(p, polygon))) {
                placedPoints = candidate;
                break;
            }
        }

        if (!placedPoints) {
            const surface: 'floor' | 'ceiling' | 'wall' = isCeiling ? 'ceiling' : 'floor';
            showNotification(MSG_NOT_ENOUGH_SPACE(surface), 'warning', 4000);
            return;
        }

        const copy: CustomShape = {
            id: uuid(),
            points: placedPoints,
            material: shape.material ? { ...shape.material } : undefined,
            paving: shape.paving ? { ...shape.paving } : undefined,
        };
        const newShapes = [...floorDrawing.shapes, copy];
        // handleShapesChange records history + propagates to draft state; the hook
        // then resyncs internal shapes via its initialShapes effect.
        handleShapesChange(newShapes);
        // Select the new copy so subsequent menu actions (copy/delete) act on it,
        // not on the original.
        floorDrawing.setSelectedShapeId(copy.id);
    }, [floorDrawing, drawingPolygon, isCeiling, handleShapesChange, showNotification]);

    // Paving context menu handler
    const handlePavingMenuSelect = useCallback((action: string) => {
        if (!floorDrawing.selectedShapeId) return;
        if (action === 'delete') {
            floorDrawing.deleteShape(floorDrawing.selectedShapeId);
        } else if (action === 'copy') {
            handleCopyShape(floorDrawing.selectedShapeId);
        }
    }, [floorDrawing, handleCopyShape]);

    // Unified current material — both LineMaterial and AreaMaterialConfig share code, color, mapUrl, repeatX, repeatY, roughness, metalness
    const currentMaterial = useMemo<LineMaterial>(() => {
        if (isSurface && draftSurfaceMaterial) {
            const fm = draftSurfaceMaterial;
            return {
                code: fm.code ?? MATERIAL_CODE_DEFAULT,
                color: fm.color,
                mapUrl: fm.mapUrl,
                normalUrl: fm.normalUrl,
                roughnessUrl: fm.roughnessUrl,
                metalnessUrl: fm.metalnessUrl,
                aoUrl: fm.aoUrl,
                emissionUrl: fm.emissionUrl,
                displacementUrl: fm.displacementUrl,
                roughness: fm.roughness,
                metalness: fm.metalness,
                repeatX: fm.repeatX,
                repeatY: fm.repeatY,
            };
        }
        if (!isSurface && draftWallMaterials) {
            return storeSide === 'inner' ? draftWallMaterials.inner : draftWallMaterials.outer;
        }
        return { code: MATERIAL_CODE_DEFAULT, color: DEFAULT_WALL_COLOR_HASH };
    }, [storeSide, isSurface, draftSurfaceMaterial, draftWallMaterials]);

    const handleTextureSelect = useCallback((tex: TextureLibraryItem) => {
        const lowRes = tex.low_Resolution_Url || '';
        const baseUrl = getBaseTexture(lowRes) || tex.thumbnailIcon || '';
        const normalUrl = getNormalTexture(lowRes) || '';
        const roughnessUrl = getRoughnessTexture(lowRes) || '';
        const metalnessUrl = getMetallicTexture(lowRes) || '';

        const materialUpdate = {
            code: tex.textureLibraryName || MATERIAL_CODE_TEXTURE,
            mapUrl: baseUrl,
            normalUrl,
            roughnessUrl,
            metalnessUrl,
            color: TEXTURE_APPLIED_COLOR,
            aoUrl: '',
            emissionUrl: '',
            displacementUrl: '',
            roughness: currentMaterial.roughness ?? DEFAULT_ROUGHNESS,
            metalness: currentMaterial.metalness ?? DEFAULT_METALNESS,
            repeatX: (Number.isFinite(currentMaterial.repeatX) && currentMaterial.repeatX! > 0) ? currentMaterial.repeatX! : DEFAULT_REPEAT_MM,
            repeatY: (Number.isFinite(currentMaterial.repeatY) && currentMaterial.repeatY! > 0) ? currentMaterial.repeatY! : DEFAULT_REPEAT_MM,
        };

        if (isSurface) {
            // If a custom shape is selected, apply texture to that shape only
            if (floorDrawing.selectedShapeId) {
                floorDrawing.updateShapeMaterial(floorDrawing.selectedShapeId, materialUpdate);
                return;
            }
            recordHistory();
            setDraftSurfaceMaterial(materialUpdate as AreaMaterialConfig);
        } else {
            if (floorDrawing.selectedShapeId) {
                floorDrawing.updateShapeMaterial(floorDrawing.selectedShapeId, materialUpdate);
                return;
            }
            recordHistory();
            setDraftWallMaterials(prev => {
                if (!prev) return prev;
                return {
                    ...prev,
                    [storeSide]: materialUpdate,
                };
            });
        }
    }, [activeSide, storeSide, currentMaterial, isSurface, floorDrawing, recordHistory]);

    // Texture / wall-decor drag-and-drop handler — works for floor, wall, and wall-decor.
    const handleCanvasDrop = useCallback((worldPt: { x: number; y: number }, e: React.DragEvent) => {
        try {
            const data = e.dataTransfer.getData('application/json');
            if (!data) return;
            const parsed = JSON.parse(data);

            // Wall-decor asset drop (wall mode only) — create an Item mounted on this wall.
            if (parsed && parsed.kind === WALL_DECOR_DRAG_KIND && !isSurface && wallElement) {
                const payload = parsed as WallDecorDragPayload;
                const asset = payload.model.asset3D as any;
                if (!asset) return;
                // worldPt here is in wall-surface coords (x = mm along wall, y = mm height from floor).
                const va = vertices[wallElement.vertices[0]];
                const vb = vertices[wallElement.vertices[1]];
                if (!va || !vb) return;
                const wdx = vb.x - va.x;
                const wdy = vb.y - va.y;
                const wallLen = Math.sqrt(wdx * wdx + wdy * wdy);
                if (wallLen <= 0) return;
                // Holes/items live on the inner-face axis [0, innerLen]. The canvas spans the
                // active face width (innerLen on inner view, outerLen on outer view), with the
                // inner-range centered inside via a symmetric inset = (activeFaceW - innerLen)/2.
                // Convert drop display-x → inner-axis offset using that inset (and mirror on outer).
                const innerLen = wallSurfaceMetrics?.innerW ?? wallLen;
                const outerLen = wallSurfaceMetrics?.outerW ?? wallLen;
                const activeFaceW = activeSide === 'outer' ? outerLen : innerLen;
                const inset = Math.max(0, (activeFaceW - innerLen) / 2);
                const rawAlong = activeSide === 'outer'
                    ? (activeFaceW - inset - worldPt.x)
                    : (worldPt.x - inset);
                const dropAlongMm = Math.max(0, Math.min(innerLen, rawAlong));
                const tAlong = wallLen > 0 ? Math.max(0, Math.min(1, dropAlongMm / wallLen)) : 0;
                const worldX = va.x + wdx * tAlong;
                const worldY = va.y + wdy * tAlong;
                const wallAngle = Math.atan2(wdy, wdx);

                // Asset3D dimensions are stored in cm by the backend — multiply by 10 to convert
                // to mm. This matches the standard 2D placement path in ModelCard.tsx so items
                // appear at the same physical size in both the wall editor and the 2D plan.
                const widthMm = (asset?.width || 100) * 10;
                const depthMm = (asset?.thickness || 100) * 10;
                const heightMm = (asset?.height || 100) * 10;
                // worldPt.y is wall-surface Y where 0 = wall top and faceHeightMm = floor.
                // Altitude is measured from the FLOOR going up, so convert:
                //   altitude = faceHeightMm - worldPt.y - heightMm/2  (centers item on drop point)
                const faceH = wallSurfaceMetrics?.h ?? 0;
                const altitudeMm = Math.max(0, faceH - worldPt.y - heightMm / 2);

                // Classify by asset slug — slug === "hole" means it should pierce the wall
                // (door / window / sliding / opening). Anything else stays as a wall-mounted item.
                const isHole = asset.slug === 'hole';
                console.log('[WallDecor] drop classify', {
                    assetName: asset.label || asset.asset3D_Name,
                    slug: asset.slug,
                    isHole,
                    asset3D_Id: asset.asset3D_Id,
                });

                if (isHole) {
                    const nameLabel = `${asset.label || asset.asset3D_Name || ''}`.toLowerCase();
                    const holeType: 'door' | 'window' | 'sliding' | 'opening' =
                        nameLabel.includes('opening') ? 'opening'
                            : nameLabel.includes('sliding') ? 'sliding'
                                : nameLabel.includes('window') ? 'window'
                                    : 'door';
                    const offsetMm = Math.max(widthMm / 2, Math.min(innerLen - widthMm / 2, dropAlongMm));
                    const holeAltitudeMm = holeType === 'window' ? Math.max(0, altitudeMm) : 0;
                    addHole(wallElement.id, {
                        type: holeType,
                        line: wallElement.id,
                        offset: offsetMm,
                        flipX: false,
                        flipZ: false,
                        properties: {
                            width: { length: widthMm },
                            height: { length: heightMm },
                            altitude: { length: holeAltitudeMm },
                            thickness: { length: depthMm || 228.6 },
                        },
                        assetId: asset.asset3D_Id ? String(asset.asset3D_Id) : undefined,
                        name: asset.label || asset.asset3D_Name || holeType,
                        asset_urls: {
                            assetId_3D: asset.asset3D_Id,
                            SVG_URL: asset.svg_Url ?? null,
                            GLB_File_URL: asset.lowPoly_Glb ?? asset.glb_Url ?? null,
                        },
                    } as any);
                    return;
                }

                // Offset the item perpendicular to the wall on the active side.
                // Convention (verified against 3D + legacy data): inner face is on
                // the +CCW-normal side of va→vb, outer is the opposite. The wallItems
                // filter derives side from this same projection, so drops here must
                // use a sideSign consistent with that rule.
                const wallThickness = (wallElement as any).properties?.thickness?.length ?? 100;
                const perpDx = -wdy / wallLen;
                const perpDy = wdx / wallLen;
                const sideSign = activeSide === 'inner' ? 1 : -1;
                const offsetMag = wallThickness / 2 + depthMm / 2;
                const itemX = worldX + perpDx * offsetMag * sideSign;
                const itemY = worldY + perpDy * offsetMag * sideSign;

                const newItem: Omit<Item, 'id'> = {
                    type: 'item',
                    visible: true,
                    selected: false,
                    prototype: 'item',
                    name: asset.label || asset.asset3D_Name || 'Wall Decor',
                    x: itemX,
                    y: itemY,
                    rotation: -wallAngle,
                    mounting_type: asset.mounting_Type || 'wall_mount',
                    parent_wall_id: wallElement.id,
                    parent_wall_side: activeSide,
                    flipX: false,
                    flipZ: false,
                    assetId: asset.asset3D_Id ? String(asset.asset3D_Id) : 'wall-decor',
                    properties: {
                        width: { length: widthMm },
                        depth: { length: depthMm },
                        height: { length: heightMm },
                        altitude: { length: altitudeMm },
                    },
                    asset_urls: {
                        assetId_3D: asset.asset3D_Id,
                        SVG_URL: asset.svg_Url ?? null,
                        GLB_File_URL: asset.lowPoly_Glb ?? asset.glb_Url ?? null,
                        thumbnail_url: asset.thumbnail_Url ?? null,
                    },
                };
                console.log('[WallDecor] addItem call', {
                    wallId: wallElement.id,
                    activeSide,
                    worldPt,
                    worldX, worldY, itemX, itemY,
                    wallLen, wallThickness, depthMm, widthMm, heightMm, altitudeMm,
                    sideSign, offsetMag,
                    newItem,
                });
                addItem(newItem);
                // Verify the item actually landed in the store
                setTimeout(() => {
                    try {
                        const layer = (useSceneStore.getState() as any).activeLayer;
                        const items = layer?.items ?? {};
                        const ids = Object.keys(items);
                        console.log('[WallDecor] post-addItem layer items', {
                            count: ids.length,
                            ids,
                            wallDecorItems: ids.filter(id => items[id]?.parent_wall_id === wallElement.id).map(id => ({
                                id,
                                x: items[id].x, y: items[id].y,
                                mounting: items[id].mounting_type,
                                parent: items[id].parent_wall_id,
                            })),
                        });
                    } catch (err) { console.warn('[WallDecor] store inspect failed', err); }
                }, 0);
                return;
            }

            const tex = parsed as TextureLibraryItem;

            const lowRes = tex.low_Resolution_Url || '';
            const baseUrl = getBaseTexture(lowRes) || tex.thumbnailIcon || '';
            const normalUrl = getNormalTexture(lowRes) || '';
            const roughnessUrl = getRoughnessTexture(lowRes) || '';
            const metalnessUrl = getMetallicTexture(lowRes) || '';

            const materialUpdate = {
                code: tex.textureLibraryName || MATERIAL_CODE_TEXTURE,
                mapUrl: baseUrl,
                normalUrl,
                roughnessUrl,
                metalnessUrl,
                color: TEXTURE_APPLIED_COLOR,
                aoUrl: '',
                emissionUrl: '',
                displacementUrl: '',
                roughness: currentMaterial.roughness ?? DEFAULT_ROUGHNESS,
                metalness: currentMaterial.metalness ?? DEFAULT_METALNESS,
                repeatX: (Number.isFinite(currentMaterial.repeatX) && currentMaterial.repeatX! > 0) ? currentMaterial.repeatX! : DEFAULT_REPEAT_MM,
                repeatY: (Number.isFinite(currentMaterial.repeatY) && currentMaterial.repeatY! > 0) ? currentMaterial.repeatY! : DEFAULT_REPEAT_MM,
            };

            if (isSurface) {
                // Hit-test: find which custom shape the drop landed on
                const shapes = floorDrawing.shapes;
                let hitShapeId: string | null = null;
                for (let i = shapes.length - 1; i >= 0; i--) {
                    if (isPointInPolygon(worldPt, shapes[i].points)) {
                        hitShapeId = shapes[i].id;
                        break;
                    }
                }
                if (hitShapeId) {
                    floorDrawing.updateShapeMaterial(hitShapeId, materialUpdate);
                } else {
                    recordHistory();
                    setDraftSurfaceMaterial(materialUpdate as AreaMaterialConfig);
                }
            } else {
                // Hit-test wall shapes
                const shapes = floorDrawing.shapes;
                let hitShapeId: string | null = null;
                for (let i = shapes.length - 1; i >= 0; i--) {
                    if (isPointInPolygon(worldPt, shapes[i].points)) {
                        hitShapeId = shapes[i].id;
                        break;
                    }
                }
                if (hitShapeId) {
                    floorDrawing.updateShapeMaterial(hitShapeId, materialUpdate);
                } else {
                    recordHistory();
                    setDraftWallMaterials(prev => {
                        if (!prev) return prev;
                        return {
                            ...prev,
                            [storeSide]: materialUpdate,
                        };
                    });
                }
            }
        } catch (err) {
            console.error('Error parsing dropped texture', err);
        }
    }, [isSurface, activeSide, currentMaterial, floorDrawing, recordHistory, wallElement, vertices, addItem, addHole, wallSurfaceMetrics]);

    const handleColorChange = useCallback((color: string) => {
        const hexColor = color.startsWith('#') ? color : `#${color}`;
        const clearTextureUrls = activeTab === 'color';
        const materialUpdate = {
            ...currentMaterial,
            ...(clearTextureUrls ? EMPTY_MATERIAL_URLS : {}),
            color: hexColor,
        };

        if (isSurface) {
            if (floorDrawing.selectedShapeId) {
                floorDrawing.updateShapeMaterial(floorDrawing.selectedShapeId, materialUpdate);
                return;
            }
            recordHistory();
            setDraftSurfaceMaterial(materialUpdate as AreaMaterialConfig);
        } else {
            if (floorDrawing.selectedShapeId) {
                floorDrawing.updateShapeMaterial(floorDrawing.selectedShapeId, materialUpdate);
                return;
            }
            recordHistory();
            setDraftWallMaterials(prev => {
                if (!prev) return prev;
                return {
                    ...prev,
                    [storeSide]: materialUpdate,
                };
            });
        }
    }, [activeTab, activeSide, storeSide, currentMaterial, isSurface, floorDrawing, recordHistory]);

    const handleColorClear = useCallback(() => {
        const materialUpdate = {
            ...currentMaterial,
            ...EMPTY_MATERIAL_URLS,
            color: DEFAULT_WALL_COLOR,
        };

        if (isSurface) {
            if (floorDrawing.selectedShapeId) {
                floorDrawing.updateShapeMaterial(floorDrawing.selectedShapeId, materialUpdate);
                return;
            }
            recordHistory();
            setDraftSurfaceMaterial(materialUpdate as AreaMaterialConfig);
        } else {
            if (floorDrawing.selectedShapeId) {
                floorDrawing.updateShapeMaterial(floorDrawing.selectedShapeId, materialUpdate);
                return;
            }
            recordHistory();
            setDraftWallMaterials(prev => {
                if (!prev) return prev;
                return {
                    ...prev,
                    [storeSide]: materialUpdate,
                };
            });
        }
    }, [activeSide, storeSide, currentMaterial, isSurface, floorDrawing, recordHistory]);

    // Width/Depth inputs: value arrives already in mm from the right panel
    const handleRepeatXChange = useCallback((mmVal: number) => {
        if (!Number.isFinite(mmVal) || mmVal <= 0) return;
        recordHistory('repeat-x');
        if (isSurface) {
            setDraftSurfaceMaterial(prev => prev ? { ...prev, repeatX: mmVal } : prev);
        } else {
            setDraftWallMaterials(prev => {
                if (!prev) return prev;
                return {
                    ...prev,
                    [storeSide]: { ...prev[storeSide], repeatX: mmVal },
                };
            });
        }
    }, [activeSide, storeSide, isSurface, recordHistory]);

    const handleRepeatYChange = useCallback((mmVal: number) => {
        if (!Number.isFinite(mmVal) || mmVal <= 0) return;
        recordHistory('repeat-y');
        if (isSurface) {
            setDraftSurfaceMaterial(prev => prev ? { ...prev, repeatY: mmVal } : prev);
        } else {
            setDraftWallMaterials(prev => {
                if (!prev) return prev;
                return {
                    ...prev,
                    [storeSide]: { ...prev[storeSide], repeatY: mmVal },
                };
            });
        }
    }, [activeSide, storeSide, isSurface, recordHistory]);

    const handleReset = useCallback(() => {
        recordHistory();
        if (isSurface) {
            if (storeSurfaceMaterial) {
                setDraftSurfaceMaterial({ ...storeSurfaceMaterial });
            }
            setDraftSurfacePaving(storeSurfacePaving);
            floorDrawing.replaceShapes(storeSurfaceShapes);
        } else if (storeWallMaterials) {
            setDraftWallMaterials({
                inner: { ...storeWallMaterials.inner },
                outer: { ...storeWallMaterials.outer },
            });
            if (storeWallTopOffsets) {
                setDraftWallTopOffsets({ ...storeWallTopOffsets });
            }
            if (storeWallShapes) {
                setDraftWallShapes(storeWallShapes);
                floorDrawing.replaceShapes(storeWallShapes[storeSide] ?? []);
            }
        }
    }, [isSurface, storeSurfaceMaterial, storeSurfacePaving, storeSurfaceShapes, storeWallMaterials, storeWallTopOffsets, storeWallShapes, activeSide, storeSide, floorDrawing, recordHistory]);

    const handlePavingChange = useCallback((config: PavingConfig) => {
        recordHistory('paving');
        const selId = floorDrawing.selectedShapeId;
        if (selId && floorDrawing.shapes.some(s => s.id === selId)) {
            floorDrawing.updateShapePaving(selId, config);
        } else {
            setDraftSurfacePaving(config);
        }
    }, [recordHistory, floorDrawing]);

    /** Paving currently being edited — selected shape's paving, or the surface paving. */
    const activePaving = useMemo<PavingConfig>(() => {
        const selId = floorDrawing.selectedShapeId;
        if (selId) {
            const shape = floorDrawing.shapes.find(s => s.id === selId);
            if (shape) return shape.paving ?? { pattern: 'none' };
        }
        return draftSurfacePaving;
    }, [floorDrawing.selectedShapeId, floorDrawing.shapes, draftSurfacePaving]);

    const handleFinish = useCallback(() => {
        if (isSurface) {
            if (draftSurfaceMaterial) {
                if (isExternalArea) {
                    // Save directly — ExternalAreaMaterialConfig now has all fields
                    updateExternalArea(elementId, {
                        material: draftSurfaceMaterial as unknown as ExternalAreaMaterialConfig,
                        paving: { ...draftSurfacePaving },
                    } as any);
                } else {
                    updateArea(elementId, {
                        [surfaceKey]: {
                            material: draftSurfaceMaterial,
                            customShapes: draftSurfaceShapes,
                            ...(isFloor ? { paving: { ...draftSurfacePaving } } : {}),
                        },
                    } as Partial<Area>);
                }
            }
        } else if (draftWallMaterials) {
            updateWall(elementId, {
                properties: { customHeight: draftWallTopOffsets } as any,
                inner_properties: { material: draftWallMaterials.inner, customShapes: draftWallShapes.inner },
                outer_properties: { material: draftWallMaterials.outer, customShapes: draftWallShapes.outer },
            } as Partial<Line>);
        }
        onClose();
    }, [isSurface, isExternalArea, isFloor, draftSurfaceMaterial, draftSurfaceShapes, draftSurfacePaving, draftWallMaterials, draftWallShapes, draftWallTopOffsets, updateArea, updateExternalArea, updateWall, elementId, surfaceKey, onClose]);

    const handleCancel = useCallback(() => {
        onClose();
    }, [onClose]);

    // Local Undo/Redo keyboard handler — registered on capture phase so it always
    // wins over the global App.tsx handler while the Material Editor is open.
    // Ctrl/Cmd+Z = undo;  Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z = redo.
    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            const mod = e.ctrlKey || e.metaKey;
            if (!mod) return;
            const key = e.key.toLowerCase();
            const isUndo = key === 'z' && !e.shiftKey;
            const isRedo = key === 'y' || (key === 'z' && e.shiftKey);
            if (!isUndo && !isRedo) return;
            // Ignore when focus is in a text input (so users can use native undo in fields).
            const t = e.target as HTMLElement | null;
            const tag = t?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || t?.isContentEditable) return;
            e.stopImmediatePropagation();
            e.stopPropagation();
            e.preventDefault();
            if (isUndo) handleUndo();
            else handleRedo();
        };
        window.addEventListener('keydown', handleKey, true);
        return () => window.removeEventListener('keydown', handleKey, true);
    }, [handleUndo, handleRedo]);

    // Escape key handler — registered on the CAPTURE phase so it always
    // fires before Editor2D's bubble-phase handler on `window`, regardless
    // of listener registration order.
    // Escape only cancels active sub-operations (drawing, shape selection).
    // It does NOT close the editor — the user should use the Close/Cancel button.
    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                // Always consume Escape while the editor is open so it never
                // reaches the 2D canvas worker and triggers a mode switch.
                e.stopImmediatePropagation();
                e.stopPropagation();
                e.preventDefault();

                // Cancel any active drawing or shape selection.
                if (supportsShapes) {
                    floorDrawing.handleEscape();
                }
                // Do NOT call handleCancel() — Escape should not close the editor.
            }
        };
        window.addEventListener('keydown', handleKey, true);
        return () => window.removeEventListener('keydown', handleKey, true);
    }, [supportsShapes, floorDrawing]);

    const element = isExternalArea ? externalAreaElement : (isSurface ? areaElement : wallElement);
    if (!element) {
        return (
            <div style={overlayStyle} onClick={handleCancel}>
                <div style={{ color: '#fff', fontSize: 16 }}>Element not found</div>
            </div>
        );
    }

    return (
        <div style={overlayStyle}>
            <div style={editorShellStyle} onClick={e => e.stopPropagation()}>
                {/* Wall-editor rail (Textures / Wall Decor) — wall mode only */}
                {!isSurface && (
                    <WallEditorLeftRail active={activeLeftMenu} onChange={setActiveLeftMenu} />
                )}

                {/* Left Panel — Wall Decor when selected (wall mode), else Textures */}
                {!isSurface && activeLeftMenu === 'wall_decor' ? (
                    <WallDecorPanel onClose={handleCancel} />
                ) : (
                    <MaterialEditorLeftPanel
                        currentMaterial={currentMaterial}
                        onTextureSelect={handleTextureSelect}
                        onColorChange={handleColorChange}
                        onColorClear={handleColorClear}
                        onClose={handleCancel}
                        side={!isSurface ? localSide : undefined}
                        onSideChange={!isSurface ? setLocalSide : undefined}
                        editorMode={editorMode}
                        activeTab={activeTab}
                        onTabChange={setActiveTab}
                        selectedShapeMapUrl={supportsShapes && floorDrawing.selectedShapeId
                            ? floorDrawing.shapes.find(s => s.id === floorDrawing.selectedShapeId)?.material?.mapUrl ?? null
                            : null}
                    />
                )}

                {/* Center Canvas */}
                <div
                    style={{ flex: 1, position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
                >
                    {/* Floating Paving panel (Floor / Site Area only) */}
                    {(isFloor || isExternalArea) && isPavingPanelOpen && (
                        <PavingPanel
                            config={activePaving}
                            onChange={handlePavingChange}
                            onClose={() => setIsPavingPanelOpen(false)}
                        />
                    )}
                    <CurrentTextureIndicator
                        material={currentMaterial}
                        sideLabel={isSurface ? (isExternalArea ? "Site Area" : editorMode) : activeSide}

                    />
                    {(isFloor || isExternalArea) && (
                        <button
                            onClick={() => setIsPavingPanelOpen(o => !o)}
                            style={{
                                position: 'absolute',
                                top: 16,
                                left: 'calc(50% + 130px)',
                                zIndex: 11,
                                background: isPavingPanelOpen ? '#29B0A1' : '#fff',
                                color: isPavingPanelOpen ? '#fff' : '#1E293B',
                                border: '1px solid #E5E7EB',
                                borderRadius: 12,
                                padding: '8px 14px',
                                fontSize: 13,
                                fontWeight: 600,
                                cursor: 'pointer',
                                boxShadow: '0 2px 12px rgba(0,0,0,0.1)',
                                fontFamily: "'Nunito', sans-serif",
                            }}
                        >
                            Paving Editor
                        </button>
                    )}

                    {/* Floating Draw toolbar */}
                    {supportsShapes && (
                        <DrawToolbar
                            isDrawing={floorDrawing.isDrawing}
                            drawMode={floorDrawing.drawMode}
                            onStartDrawing={handleStartDrawing}
                            onStopDrawing={floorDrawing.stopDrawing}
                            onUndo={handleUndo}
                            onRedo={handleRedo}
                            canUndo={history.canUndo}
                            canRedo={history.canRedo}
                            hideShapeTools={isExternalArea}
                        />
                    )}
                    <MaterialEditorCanvas
                        element={isSurface ? undefined : wallElement!}
                        area={isSurface ? (isExternalArea ? externalAreaElement as any : areaElement!) : undefined}
                        vertices={vertices}
                        unit={unit}
                        side={activeSide}
                        allLines={allLines}
                        editorMode={editorMode}
                        currentMaterial={currentMaterial}
                        isDrawingMode={supportsShapes ? floorDrawing.isDrawing : undefined}
                        drawMode={supportsShapes ? floorDrawing.drawMode : undefined}
                        drawPoints={supportsShapes ? floorDrawing.drawPoints : undefined}
                        currentMousePos={supportsShapes ? floorDrawing.currentMousePos : undefined}
                        dragStart={supportsShapes ? floorDrawing.dragStart : undefined}
                        dragCurrent={supportsShapes ? floorDrawing.dragCurrent : undefined}
                        customShapes={supportsShapes ? floorDrawing.shapes : undefined}
                        selectedShapeId={supportsShapes ? floorDrawing.selectedShapeId : undefined}
                        splitLines={supportsShapes ? floorDrawing.splitLines : undefined}
                        selectedSplitLineId={supportsShapes ? floorDrawing.selectedSplitLineId : undefined}
                        onCanvasClick={supportsShapes ? handleCanvasClick : undefined}
                        onCanvasMouseMove={supportsShapes ? handleCanvasMouseMove : undefined}
                        onRightClick={supportsShapes ? handleRightClick : undefined}
                        onCanvasDrop={handleCanvasDrop}
                        onPrimitivePointerDown={supportsShapes ? floorDrawing.handlePrimitivePointerDown : undefined}
                        onPrimitivePointerUp={supportsShapes ? floorDrawing.handlePrimitivePointerUp : undefined}
                        innerFloorPolygon={supportsShapes ? drawingPolygon : undefined}
                        onSplitLineDragStart={supportsShapes ? floorDrawing.startMoveSplitLine : undefined}
                        onSplitLineDrag={supportsShapes ? floorDrawing.moveSplitLine : undefined}
                        onSplitLineDragEnd={supportsShapes ? floorDrawing.commitMoveSplitLine : undefined}
                        onShapeDragStart={supportsShapes ? floorDrawing.startMoveShape : undefined}
                        onShapeDrag={supportsShapes ? floorDrawing.moveShape : undefined}
                        onShapeDragEnd={supportsShapes ? floorDrawing.commitMoveShape : undefined}
                        hoveredEdge={supportsShapes ? floorDrawing.hoveredEdge : undefined}
                        onEdgeHover={supportsShapes ? floorDrawing.setHoveredEdge : undefined}
                        onEdgeDragStart={supportsShapes ? floorDrawing.startEdgeDrag : undefined}
                        onEdgeDragMove={supportsShapes ? floorDrawing.moveEdge : undefined}
                        onEdgeDragEnd={supportsShapes ? floorDrawing.commitEdgeDrag : undefined}
                        wallTopOffsets={!isSurface ? draftWallTopOffsets : undefined}
                        onWallTopOffsetsChange={!isSurface
                            ? ((updater) => {
                                recordHistory('topoffset-canvas');
                                setDraftWallTopOffsets(updater);
                            }) as typeof setDraftWallTopOffsets
                            : undefined}
                        paving={(isFloor || isExternalArea) ? draftSurfacePaving.pattern : undefined}
                        pavingGapMm={(isFloor || isExternalArea) ? (draftSurfacePaving.gapMm ?? 0) : undefined}
                        pavingGapColor={(isFloor || isExternalArea) ? (draftSurfacePaving.gapColorMode === 'material' ? (draftSurfaceMaterial?.color ?? '#000000') : (draftSurfacePaving.gapColor ?? '#000000')) : undefined}
                        wallHoles={wallHoles}
                        wallItems={wallItems}
                        selectedWallObject={selectedWallObject}
                        onWallObjectSelect={handleWallObjectSelect}
                        onWallObjectDrag={handleWallObjectDrag}
                        onWallObjectDragEnd={handleWallObjectDragEnd}
                    />

                    {/* Paving context menu — appears when a shape is selected */}
                    {supportsShapes && floorDrawing.selectedShapeId && !floorDrawing.isDrawing && (
                        <div style={{ ...pavingMenuStyle, transform: `translate(calc(-50% + ${pavingMenuOffset.x}px), calc(-50% + ${pavingMenuOffset.y}px))` }}>
                            <div
                                style={pavingMenuDragHandle}
                                onPointerDown={handlePavingMenuDragDown}
                                onPointerMove={handlePavingMenuDragMove}
                                onPointerUp={handlePavingMenuDragUp}
                                onPointerCancel={handlePavingMenuDragUp}
                            >
                                <DragIndicatorIcon style={{ fontSize: 16, color: '#fff', transform: 'rotate(90deg)' }} />
                            </div>
                            <div style={pavingMenuRow}>
                                <button
                                    onClick={handlePavingMenuSelect.bind(null, 'copy')}
                                    style={pavingMenuBtnStyle}
                                    title="Copy"
                                >
                                    <CopyIcon style={{ fontSize: 20, color: '#fff' }} />
                                </button>
                                <button
                                    onClick={handlePavingMenuSelect.bind(null, 'delete')}
                                    style={pavingMenuBtnStyle}
                                    title="Delete"
                                >
                                    <DeleteIcon style={{ fontSize: 20, color: '#fff' }} />
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Split-line context menu — appears when a split line is selected */}
                    {supportsShapes && floorDrawing.selectedSplitLineId && !floorDrawing.isDrawing && (
                        <div style={{ ...pavingMenuStyle, transform: `translate(calc(-50% + ${pavingMenuOffset.x}px), calc(-50% + ${pavingMenuOffset.y}px))` }}>
                            <div
                                style={pavingMenuDragHandle}
                                onPointerDown={handlePavingMenuDragDown}
                                onPointerMove={handlePavingMenuDragMove}
                                onPointerUp={handlePavingMenuDragUp}
                                onPointerCancel={handlePavingMenuDragUp}
                            >
                                <DragIndicatorIcon style={{ fontSize: 16, color: '#fff', transform: 'rotate(90deg)' }} />
                            </div>
                            <div style={pavingMenuRow}>
                                <button
                                    onClick={() => floorDrawing.deleteSplitLine(floorDrawing.selectedSplitLineId!)}
                                    style={pavingMenuBtnStyle}
                                    title="Remove split"
                                >
                                    <DeleteIcon style={{ fontSize: 20, color: '#fff' }} />
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Right Panel */}
                <MaterialEditorRightPanel
                    element={isSurface ? undefined : wallElement!}
                    area={isSurface ? (isExternalArea ? externalAreaElement as any : areaElement!) : undefined}
                    vertices={vertices}
                    unit={unit}
                    side={activeSide}
                    repeatX={Number.isFinite(currentMaterial.repeatX) && currentMaterial.repeatX! > 0 ? currentMaterial.repeatX! : DEFAULT_REPEAT_MM}
                    repeatY={Number.isFinite(currentMaterial.repeatY) && currentMaterial.repeatY! > 0 ? currentMaterial.repeatY! : DEFAULT_REPEAT_MM}
                    onRepeatXChange={handleRepeatXChange}
                    onRepeatYChange={handleRepeatYChange}
                    onReset={handleReset}
                    onFinish={handleFinish}
                    allLines={allLines}
                    editorMode={editorMode}
                    selectedShape={supportsShapes && floorDrawing.selectedShapeId
                        ? floorDrawing.shapes.find(s => s.id === floorDrawing.selectedShapeId) ?? null
                        : null}
                    onShapeRepeatChange={supportsShapes
                        ? (rx, ry) => {
                            if (floorDrawing.selectedShapeId) {
                                const shape = floorDrawing.shapes.find(s => s.id === floorDrawing.selectedShapeId);
                                if (shape) {
                                    floorDrawing.updateShapeMaterial(floorDrawing.selectedShapeId, {
                                        ...shape.material,
                                        code: shape.material?.code ?? '',
                                        repeatX: rx,
                                        repeatY: ry,
                                    });
                                }
                            }
                        }
                        : undefined}
                    wallHeight={!isSurface ? wallSurfaceMetrics?.h : undefined}
                    wallTopOffsets={!isSurface ? draftWallTopOffsets : undefined}
                    onWallTopOffsetChange={!isSurface
                        ? (key, value) => {
                            recordHistory(`topoffset-${key}`);
                            setDraftWallTopOffsets(prev => ({ ...prev, [key]: value }));
                        }
                        : undefined}
                    selectedItemId={selectedWallObject?.kind === 'item' ? selectedWallObject.id : undefined}
                    selectedHoleId={selectedWallObject?.kind === 'hole' ? selectedWallObject.id : undefined}
                    onItemDeleted={() => setSelectedWallObject(null)}
                    onHoleDeleted={() => setSelectedWallObject(null)}
                />
            </div>
        </div>
    );
});

MaterialEditor.displayName = 'MaterialEditor';

/* ── Styles ── */

const overlayStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 20000,
    display: 'flex',
    alignItems: 'stretch',
    justifyContent: 'stretch',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    backdropFilter: 'blur(2px)',
};

const editorShellStyle: React.CSSProperties = {
    display: 'flex',
    width: '100%',
    height: '100%',
    background: '#F8FAFC',
    fontFamily: "'Nunito', sans-serif",
};



const pavingMenuStyle: React.CSSProperties = {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: 300,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
};

const pavingMenuDragHandle: React.CSSProperties = {
    background: '#202020',
    borderTopLeftRadius: 10,
    borderTopRightRadius: 0,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    padding: 4,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'grab',
};

const pavingMenuRow: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'row',
    gap: 4,
    background: '#202020',
    borderRadius: 4,
    borderTopLeftRadius: 0,
    padding: '4px 4px',
};

const pavingMenuBtnStyle: React.CSSProperties = {
    background: 'transparent',
    border: 'none',
    padding: 8,
    cursor: 'pointer',
    borderRadius: 4,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
};
