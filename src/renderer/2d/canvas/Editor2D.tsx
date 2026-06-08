import React, { useRef, useEffect, useState, useCallback } from 'react';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { pushAction } from '../../../store/actionStack';
import { areaEngine } from '../../../core/engine/areaEngine';
import { setEditor2DWorker } from './editor2dWorkerRef';
import { resolveWallIntersections } from '../../../core/geometry/wallGeometry';
import type { DomEventPayload, PatchFloorPayload, PatchUIPayload, DimensionEditRequestPayload, DrawingDimensionUpdatePayload, HoleDimensionEditRequestPayload } from '../worker/types';
import { v4 as uuid } from 'uuid';
import type { Layer } from '../../../core/models/Scene';
import { DimensionEditOverlay } from '../components/DimensionEditOverlay';
import { HoleDimensionEditOverlay } from '../components/HoleDimensionEditOverlay';
import { DrawingDimensionInput } from '../components/DrawingDimensionInput';
import { CameraOverlay2D } from '../components/CameraOverlay2D';
// import { ZoomControls2D } from '../components/ZoomControls2D';

// ─────────────────────────────────────────────────────────────────────────────
// computeDelta: diff two Layer objects → emit only what changed.
// Runs outside the React lifecycle (inside a Zustand subscription).
// ─────────────────────────────────────────────────────────────────────────────
function computeFloorDelta(prev: Layer, next: Layer): PatchFloorPayload | null {
    const patch: PatchFloorPayload = {};

    // Per-collection short-circuit: if the reference didn't change, skip the O(n) scan.
    // mutate() always shallow-clones the layer's collections, so same-reference = no mutation.

    if (prev.lines !== next.lines) {
        const changedWalls = Object.entries(next.lines).filter(([id, w]) => prev.lines[id] !== w);
        if (changedWalls.length) patch.lines = Object.fromEntries(changedWalls);
        const removedWalls = Object.keys(prev.lines).filter(id => !next.lines[id]);
        if (removedWalls.length) patch.removed = { ...patch.removed, lines: removedWalls };
    }

    if (prev.vertices !== next.vertices) {
        const changedVerts = Object.entries(next.vertices).filter(([id, v]) => prev.vertices[id] !== v);
        if (changedVerts.length) patch.vertices = Object.fromEntries(changedVerts);
        const removedVerts = Object.keys(prev.vertices).filter(id => !next.vertices[id]);
        if (removedVerts.length) patch.removed = { ...patch.removed, vertices: removedVerts };
    }

    if (prev.areas !== next.areas) {
        const changedAreas = Object.entries(next.areas).filter(([id, a]) => prev.areas[id] !== a);
        if (changedAreas.length) patch.areas = Object.fromEntries(changedAreas);
        const removedAreas = Object.keys(prev.areas).filter(id => !next.areas[id]);
        if (removedAreas.length) patch.removed = { ...patch.removed, areas: removedAreas };
    }

    if (prev.externalAreas !== next.externalAreas) {
        const changedExternalAreas = Object.entries(next.externalAreas || {}).filter(([id, a]) => prev.externalAreas?.[id] !== a);
        if (changedExternalAreas.length) patch.externalAreas = Object.fromEntries(changedExternalAreas);
        const removedExternalAreas = Object.keys(prev.externalAreas || {}).filter(id => !next.externalAreas?.[id]);
        if (removedExternalAreas.length) patch.removed = { ...patch.removed, externalAreas: removedExternalAreas };
    }

    if (prev.holes !== next.holes) {
        const changedHoles = Object.entries(next.holes).filter(([id, h]) => prev.holes[id] !== h);
        if (changedHoles.length) patch.holes = Object.fromEntries(changedHoles);
        const removedHoles = Object.keys(prev.holes).filter(id => !next.holes[id]);
        if (removedHoles.length) patch.removed = { ...patch.removed, holes: removedHoles };
    }

    if (prev.items !== next.items) {
        const changedItems = Object.entries(next.items).filter(([id, i]) => prev.items[id] !== i);
        if (changedItems.length) patch.items = Object.fromEntries(changedItems);
        const removedItems = Object.keys(prev.items).filter(id => !next.items[id]);
        if (removedItems.length) patch.removed = { ...patch.removed, items: removedItems };
    }

    if ((prev.structures || {}) !== (next.structures || {})) {
        const prevStructures = prev.structures || {};
        const nextStructures = next.structures || {};
        const changedStructures = Object.entries(nextStructures).filter(([id, s]) => prevStructures[id] !== s);
        if (changedStructures.length) patch.structures = Object.fromEntries(changedStructures);
        const removedStructures = Object.keys(prevStructures).filter(id => !nextStructures[id]);
        if (removedStructures.length) patch.removed = { ...patch.removed, structures: removedStructures };
    }

    if ((prev.groups || {}) !== (next.groups || {})) {
        const prevGroups = prev.groups || {};
        const nextGroups = next.groups || {};
        const changedGroups = Object.entries(nextGroups).filter(([id, g]) => prevGroups[id] !== g);
        if (changedGroups.length) patch.groups = Object.fromEntries(changedGroups);
        const removedGroups = Object.keys(prevGroups).filter(id => !nextGroups[id]);
        if (removedGroups.length) patch.removed = { ...patch.removed, groups: removedGroups };
    }

    const hasChanges = patch.lines || patch.vertices || patch.areas || patch.externalAreas
        || patch.holes || patch.items || patch.structures || patch.groups || patch.removed;
    return hasChanges ? patch : null;
}

// Collect vertices from all floors except the active one for cross-floor snapping
function collectCrossFloorVertices(project: { layers: Record<string, Layer>; selectedLayer: string }): import('../../../core/models/Scene').Vertex[] {
    const result: import('../../../core/models/Scene').Vertex[] = [];
    for (const [layerId, layer] of Object.entries(project.layers)) {
        if (layerId === project.selectedLayer) continue;
        for (const v of Object.values(layer.vertices)) {
            result.push(v);
        }
    }
    return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// Editor2D Component
// ─────────────────────────────────────────────────────────────────────────────
// CACHE BUSTER EXTENSION: 99428591_REV2
export const Editor2D: React.FC = () => {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const workerRef = useRef<Worker | null>(null);

    // ── Dimension edit overlay state ─────────────────────────────────────────
    const [dimensionEdit, setDimensionEdit] = useState<DimensionEditRequestPayload | null>(null);
    const [drawingDimension, setDrawingDimension] = useState<(DrawingDimensionUpdatePayload & { initialDigit?: string }) | null>(null);
    const [holeDimEdit, setHoleDimEdit] = useState<HoleDimensionEditRequestPayload | null>(null);

    // ── Grid Line context menu state ──────────────────────────────────────────
    const [gridLineMenu, setGridLineMenu] = useState<{ open: boolean; lineId: string | null; screenX: number; screenY: number }>({ open: false, lineId: null, screenX: 0, screenY: 0 });

    // ── Dimension annotation context menu state ────────────────────────────────
    const [dimMenu, setDimMenu] = useState<{ open: boolean; dimId: string | null; screenX: number; screenY: number }>({ open: false, dimId: null, screenX: 0, screenY: 0 });

    // ── Dimension annotation editable label state ────────────────────────────
    const [dimAnnotEdit, setDimAnnotEdit] = useState<{ dimId: string; lengthMm: number; screenMidX: number; screenMidY: number; wallAngle: number } | null>(null);
    const [isShiftPressed, setIsShiftPressed] = useState(false);

    // ── Dimension tool live input state ───────────────────────────────────────
    const [dimToolInput, setDimToolInput] = useState<{ lengthMm: number; screenMidX: number; screenMidY: number; wallAngle: number; initialDigit?: string } | null>(null);

    // Scene store — subscribe directly (no activeJoins subscription)
    const addWallSmart = useSceneStore(s => s.addWallSmart);
    const mutate = useSceneStore(s => s.mutate);
    const moveVertex = useSceneStore(s => s.moveVertex);
    const moveVertices = useSceneStore(s => s.moveVertices);
    const addHole = useSceneStore(s => s.addHole);
    const addItem = useSceneStore(s => s.addItem);
    const addStructure = useSceneStore(s => s.addStructure);
    const addExternalArea = useSceneStore(s => s.addExternalArea);
    const moveExternalArea = useSceneStore(s => s.moveExternalArea);
    const viewMode = useUIStore(s => s.viewMode);
    const previewExpanded = useUIStore(s => s.previewExpanded);

    // UI store - Granular subscriptions to prevent heavy re-renders
    const tool = useUIStore(s => s.tool);
    // (We also need initial state to send to the worker on mount)

    // Cancel draw mode when switching away from the wall tool
    useEffect(() => {
        if (tool !== 'wall') {
            workerRef.current?.postMessage({ type: 'CANCEL_DRAW' });
        }
    }, [tool]);

    useEffect(() => {
        if (!containerRef.current) return;

        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;';
        canvas.setAttribute('data-editor2d', 'true');
        canvasRef.current = canvas;
        containerRef.current.appendChild(canvas);

        const worker = new Worker(
            new URL('../worker/editor.worker.ts', import.meta.url),
            { type: 'module' }
        );
        workerRef.current = worker;
        setEditor2DWorker(worker);

        const containerW = Math.max(100, Math.floor(containerRef.current.clientWidth));
        const containerH = Math.max(100, Math.floor(containerRef.current.clientHeight));



        const offscreen = canvas.transferControlToOffscreen();

        const initUIObj = useUIStore.getState();
        worker.postMessage({
            type: 'INIT',
            payload: {
                canvas: offscreen,
                width: containerW,
                height: containerH,
                resolution: Math.floor(window.devicePixelRatio || 1),
                theme: initUIObj.theme,
                zoom: initUIObj.zoom,
                panX: initUIObj.panX,
                panY: initUIObj.panY,
                editor2DMode: initUIObj.editor2DMode,
            }
        }, [offscreen]);

        // Send initial full layer state as a "patch" (first time, everything is new)
        const initialFloor = useSceneStore.getState().activeLayer;
        const initState = useSceneStore.getState();
        const initSorted = Object.values(initState.project.layers).sort((a, b) => {
            if (a.isBasement) return -1;
            if (b.isBasement) return 1;
            return (a.order ?? 0) - (b.order ?? 0);
        });
        const initActiveIdx = initSorted.findIndex(l => l.id === initState.project.selectedLayer);
        const initPrevFloor = initActiveIdx > 0 ? initSorted[initActiveIdx - 1] : null;
        const initPatch: PatchFloorPayload = {
            lines: { ...initialFloor.lines },
            vertices: { ...initialFloor.vertices },
            areas: { ...initialFloor.areas },
            externalAreas: { ...initialFloor.externalAreas },
            holes: { ...initialFloor.holes },
            items: { ...initialFloor.items },
            structures: { ...(initialFloor.structures || {}) },
            groups: { ...(initialFloor.groups || {}) },
            referenceFloor: initPrevFloor ? { lines: initPrevFloor.lines, vertices: initPrevFloor.vertices, externalAreas: initPrevFloor.externalAreas } : null,
            crossFloorVertices: collectCrossFloorVertices(initState.project),
        };
        worker.postMessage({ type: 'PATCH_FLOOR', payload: initPatch });

        // Initial UI payload sync
        worker.postMessage({
            type: 'PATCH_UI', payload: {
                tool: initUIObj.tool,
                selectedId: initUIObj.selectedId,
                selectedType: initUIObj.selectedType,
                gridVisible: initUIObj.gridVisible,
                snapToGrid: initUIObj.snapToGrid,
                snapToVertex: initUIObj.snapToVertex,
                showDimensions: initUIObj.showDimensions,
                zoom: initUIObj.zoom,
                panX: initUIObj.panX,
                panY: initUIObj.panY,
                theme: initUIObj.theme,
                unit: initUIObj.unit,
                lineVisibility: initUIObj.lineVisibility,
                areaVisibility: initUIObj.areaVisibility,
                defaultWallThickness: initUIObj.defaultWallThickness,
                defaultWallHeight: initUIObj.defaultWallHeight,
                defaultWallColor: initUIObj.defaultWallColor,
                defaultWallAlignment: initUIObj.defaultWallAlignment,
                editor2DMode: initUIObj.editor2DMode,
                placementMode: initUIObj.placementMode,
                viewMode: initUIObj.viewMode,
                visibilitySettings: initUIObj.visibilitySettings,
            }
        });

        // Load saved overlay data (dimensions + grid lines) from active layer if available
        if (initialFloor.tool) {
            worker.postMessage({
                type: 'LOAD_OVERLAY_DATA',
                payload: initialFloor.tool
            });
        }

        // ── Worker → Main message handler ───────────────────────────────────
        worker.onmessage = (e: MessageEvent<any>) => {
            const data = e.data;
            switch (data.type) {

                case 'COMMIT_CUSTOM_STAIR': {
                    const st = useUIStore.getState();
                    const points: Array<{ x: number, y: number }> = data.payload.points;
                    
                    const nodes = points.map((p, i) => ({
                        id: i === 0 ? 'start' : (i === points.length - 1 ? 'end' : `turn-${i}`),
                        x: p.x,
                        y: p.y,
                        nodeType: i === 0 ? 'start' : (i === points.length - 1 ? 'end' : 'turn')
                    }));

                    // Find bounds
                    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                    for (const p of points) {
                        if (p.x < minX) minX = p.x;
                        if (p.x > maxX) maxX = p.x;
                        if (p.y < minY) minY = p.y;
                        if (p.y > maxY) maxY = p.y;
                    }
                    const cx = (minX + maxX) / 2;
                    const cy = (minY + maxY) / 2;
                    const w = maxX - minX || 1000;
                    const d = maxY - minY || 2000;

                    const defaultMat = { color: '#999999', repeat: [1, 1] as [number, number] };
                    
                    // Shift nodes so they are relative to the center
                    const relativeNodes = nodes.map(n => ({
                        ...n,
                        x: n.x - cx,
                        y: n.y - cy
                    }));

                    addStructure({
                        type: 'structure',
                        structure_type: 'staircase',
                        x: cx,
                        y: cy,
                        rotation: 0,
                        properties: {
                            width: { length: w },
                            depth: { length: d },
                            height: { length: 3048 },
                            altitude: { length: 0 },
                            stair: {
                                stair_type: 'custom',
                                bottom_type: 'stepped',
                                total_height: 3048,
                                width: 1000,
                                flights: [],
                                custom_stair: {
                                    version: 1,
                                    nodes: relativeNodes as any,
                                    stairWidth: 1000,
                                    floorHeight: 3048,
                                    riserHeight: 152.4,
                                    treadDepth: 254,
                                    bottomType: 'stepped',
                                    defaultTurnMode: 'landing'
                                }
                            }
                        },
                        materials: {
                            StaircaseTop: defaultMat, StaircaseBottom: defaultMat, StaircaseSides: defaultMat,
                            LandingTop: defaultMat, LandingBottom: defaultMat, LandingSides: defaultMat,
                        }
                    } as any);

                    
                    st.clearSelection();
                    st.setTool('select');
                    break;
                }

                case 'COMMIT_WALL': {
                    // Worker signals: a wall point was clicked. Create vertex + wall on main.
                    const st = useUIStore.getState();
                    const { startId, x, y, existingVertId, endChain } = data.payload;

                    // Resolve or create the end vertex
                    let endId = existingVertId as string | undefined;
                    if (!endId) {
                        endId = uuid();
                        mutate((f) => { f.vertices[endId!] = { id: endId!, x, y }; }, false);
                    }

                    // If we have a chain start, create the wall segment
                    if (startId && endId && startId !== endId) {
                        addWallSmart(startId, endId, {
                            properties: {
                                thickness: { length: st.defaultWallThickness },
                                height: { length: st.defaultWallHeight },
                                bearingType: false,
                                color: st.defaultWallColor,
                                alignment: st.defaultWallAlignment || 'center',
                            },
                        });
                        // Ensure areas update after topology change (T-junctions, splits)
                        useSceneStore.getState().recomputeAreas();
                    }

                    // ✅ Critical: tell the worker the new draw-chain start vertex.
                    // Without this, drawStartId stays undefined on every click
                    // and addWallSmart is never called on subsequent clicks.
                    // Skip when endChain=true (e.g. typed-length commit) — the
                    // worker explicitly wants the chain to terminate so the
                    // user can click a new start point.
                    if (!endChain) {
                        workerRef.current?.postMessage({
                            type: 'DRAW_START',
                            payload: { startId: endId, x, y }
                        });
                    }
                    workerRef.current?.postMessage({ type: 'FORCE_RENDER' });
                    break;
                }


                case 'COMMIT_HOLE': {
                    // Detect hole subtype from name for proper type assignment
                    const holeName = (data.payload.name || '').toLowerCase();
                    let holeType = data.payload.type || 'door';
                    if (holeName.includes('opening')) holeType = 'opening';
                    else if (holeName.includes('sliding')) holeType = 'sliding';
                    else if (holeName.includes('window')) holeType = 'window';

                    const isWindowLike = holeType === 'window';
                    addHole(data.payload.wallId, {
                        ...data.payload,
                        type: holeType,
                        line: data.payload.wallId,
                        flipX: false,
                        flipZ: false,
                        properties: {
                            width: { length: data.payload.width },
                            height: { length: data.payload.height },
                            altitude: { length: isWindowLike ? 900 : 0 },
                            thickness: { length: data.payload.thickness || 228.6 }
                        },
                        assetId: data.payload.assetId || undefined,
                        name: data.payload.name || undefined,
                        asset_urls: data.payload.asset_urls || undefined
                    });
                    useUIStore.getState().clearSelection();
                    useUIStore.getState().setTool('select');
                    break;
                }

                case 'COMMIT_ITEM': {
                    const st = useUIStore.getState();
                    const pi = st.previewItem;
                    addItem({
                        ...data.payload,
                        id: uuid(),
                        name: pi?.name || data.payload.name || 'Item',
                        assetId: pi?.assetId || st.selectedId || data.payload.assetId || 'default-furniture',
                        asset_urls: pi?.asset_urls || data.payload.asset_urls,
                        mounting_type: pi?.mounting_type || data.payload.mounting_type || 'general',
                        properties: {
                            width: { length: pi?.width || data.payload.width || 1000 },
                            depth: { length: pi?.depth || data.payload.depth || 600 },
                            height: { length: pi?.height || 800 },
                            altitude: { length: data.payload.altitude ?? pi?.altitude ?? 0 },
                        }
                    });
                    st.clearSelection();
                    st.setTool('select');
                    st.setActivePopoverId(null);
                    break;
                }

                case 'COMMIT_ITEM_MOVE': {
                    const { id, x, y, rotation, done, parent_wall_id, parent_wall_side } = data.payload;
                    if (!done) break;
                    useSceneStore.getState().mutate(state => {
                        const item = state.items[id];
                        if (item && !item.isLock) {
                            const next: any = { ...item, x, y, rotation };
                            if (parent_wall_id !== undefined) {
                                next.parent_wall_id = parent_wall_id ?? undefined;
                            }
                            if (parent_wall_side !== undefined) {
                                next.parent_wall_side = parent_wall_side ?? undefined;
                            }
                            state.items[id] = next;
                        }
                    }, done);
                    break;
                }

                case 'COMMIT_STRUCTURE': {
                    const st = useUIStore.getState();
                    const ps = st.previewStructure;
                    const sType = ps?.structure_type || data.payload.structure_type;
                    const stairSub = ps?.stair_subtype;

                    // Build properties with type-specific defaults (all in MM)
                    const baseProps: any = {
                        width: { length: ps?.width || 500 },
                        depth: { length: ps?.depth || 500 },
                        height: { length: ps?.height || 3048 },
                        altitude: { length: ps?.altitude || 0 },
                    };

                    // Add stair properties for staircases (values in MM)
                    if (sType === 'staircase') {
                        const isMultiFlight = stairSub && ['l_shaped', 'u_shaped', 'winder'].includes(stairSub);
                        baseProps.stair = {
                            total_height: 3048,
                            stair_type: stairSub || 'straight',
                            width: ps?.width || 1000,
                            flights: isMultiFlight ? [
                                { id: 'flight-1', step_count: 6, riser_height: 152.4, tread_depth: 254, width: ps?.width || 1000, direction: 'forward' },
                                { id: 'flight-2', step_count: 6, riser_height: 152.4, tread_depth: 254, width: ps?.width || 1000, direction: 'left' },
                            ] : [
                                { id: 'flight-1', step_count: 12, riser_height: 152.4, tread_depth: 254, width: ps?.width || 1000, direction: 'forward' },
                            ],
                            auto_calculate_steps: true,
                            bottom_type: 'stepped',
                            turn_direction: 'left',
                        };
                    }

                    // Add step properties (values in MM)
                    if (sType === 'step') {
                        baseProps.stair = {
                            total_height: 750,
                            stair_type: 'straight',
                            width: ps?.width || 1000,
                            flights: [
                                { id: 'flight-1', step_count: 5, riser_height: 150, tread_depth: 250, width: ps?.width || 1000, direction: 'forward' },
                            ],
                            auto_calculate_steps: true,
                        };
                    }

                    // Add ramp properties (slope in degrees, run_length in MM)
                    if (sType === 'ramp') {
                        baseProps.slope = 10;
                        baseProps.run_length = { length: 2000 };
                    }

                    // Add false ceiling properties (values in MM)
                    if (sType === 'falseceiling') {
                        baseProps.drop_height = { length: 200 };
                        baseProps.pattern_type = 'coffered';
                    }

                    // Build materials
                    const defaultMat = { color: '#999999', repeat: [1, 1] as [number, number] };
                    let materials: any = undefined;
                    if (sType === 'squarecolumn' || sType === 'circlecolumn') materials = { Column: defaultMat };
                    else if (sType === 'beam') materials = { Beam: defaultMat };
                    else if (sType === 'sunshade') materials = { 'Sun Shade': defaultMat };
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

                    addStructure({
                        ...data.payload,
                        type: 'structure',
                        structure_type: sType,
                        visible: true,
                        selected: false,
                        prototype: 'structures',
                        flipX: data.payload.flipX ?? false,
                        flipZ: data.payload.flipZ ?? false,
                        offset: 0,
                        properties: { ...baseProps, ...(data.payload.properties || {}) },
                        materials: data.payload.materials || materials,
                    });
                    st.clearSelection();
                    st.setTool('select');
                    st.setPreviewStructure(null);
                    break;
                }

                case 'COMMIT_STRUCTURE_MOVE': {
                    const { id, x, y, rotation, width, depth, properties, done } = data.payload;

                    // Skip store mutation during drag — only commit on drop to avoid performance lag
                    if (!done) break;

                    useSceneStore.getState().mutate(state => {
                        const s = state.structures[id];
                        if (s) {
                            const nextStructure = {
                                ...s,
                                x,
                                y,
                                rotation,
                                properties: properties !== undefined ? properties : s.properties,
                            };
                            if (width !== undefined) {
                                nextStructure.properties = {
                                    ...nextStructure.properties,
                                    width: { length: width },
                                };
                            }
                            if (depth !== undefined) {
                                nextStructure.properties = {
                                    ...nextStructure.properties,
                                    depth: { length: depth },
                                };
                            }
                            state.structures[id] = nextStructure;
                        }
                    }, true); // saveHistory on drop
                    break;
                }

                case 'COMMIT_EXTERNAL_AREA': {
                    const st = useUIStore.getState();
                    const vertexIds: string[] = [];
                    useSceneStore.getState().mutate(state => {
                        for (const p of data.payload.points) {
                            if (p.id && state.vertices[p.id]) {
                                vertexIds.push(p.id);
                            } else {
                                const newId = uuid();
                                state.vertices[newId] = { id: newId, x: p.x, y: p.y };
                                vertexIds.push(newId);
                            }
                        }
                    }, false);
                    addExternalArea(vertexIds);
                    st.clearSelection();
                    st.setTool('select');
                    break;
                }

                case 'COMMIT_EXTERNAL_AREA_MOVE': {
                    const { id, dx, dy, done } = data.payload;
                    const eaLayer = useSceneStore.getState().activeLayer;
                    const eaEntity = eaLayer.externalAreas[id];
                    if (eaEntity?.isLock) break;
                    // Skip store mutation during drag — only commit on drop
                    if (!done) break;
                    moveExternalArea(id, dx, dy);
                    break;
                }

                case 'COMMIT_HOLE_MOVE': {
                    const { id, offset, width, done } = data.payload;
                    // Skip store mutation during drag — only commit on drop
                    if (!done) break;
                    const updates: any = { offset };
                    if (width !== undefined) {
                        updates.properties = { width: { length: width } };
                    }
                    useSceneStore.getState().updateHole(id, updates);
                    break;
                }

                case 'COMMIT_HOLE_WALL_TRANSFER': {
                    const { id, fromWallId, toWallId, offset, done } = data.payload;
                    // Skip store mutation during drag — only commit on drop
                    if (!done) break;
                    useSceneStore.getState().mutate(state => {
                        // Remove hole from old wall
                        const oldWall = state.lines[fromWallId];
                        if (oldWall) {
                            state.lines[fromWallId] = {
                                ...oldWall,
                                holes: (oldWall.holes as string[]).filter((h: string) => h !== id)
                            };
                        }
                        // Add hole to new wall (if not already there)
                        const newWall = state.lines[toWallId];
                        if (newWall && !(newWall.holes as string[]).includes(id)) {
                            state.lines[toWallId] = {
                                ...newWall,
                                holes: [...(newWall.holes as string[]), id]
                            };
                        }
                        // Update hole's parent reference and offset
                        const hole = state.holes[id];
                        if (hole) {
                            state.holes[id] = { ...hole, line: toWallId, offset };
                        }
                    }, true); // saveHistory on drop
                    break;
                }

                case 'COMMIT_ZOOM':
                    useUIStore.getState().setZoom(data.payload.zoom);
                    useUIStore.getState().setPan(data.payload.panX, data.payload.panY);
                    break;

                case 'COMMIT_PAN':
                    useUIStore.getState().setPan(data.payload.x, data.payload.y);
                    break;

                case 'SELECT_ENTITY':
                    useUIStore.getState().select(data.payload.type, data.payload.id);
                    break;

                case 'MULTI_SELECT_ENTITY': {
                    const { type, id, screenX, screenY } = data.payload;
                    const ui = useUIStore.getState();
                    ui.addToSelection(type, id);
                    const nextSel = useUIStore.getState().multiSelection;
                    if (nextSel.length > 1) {
                        ui.showFloatingToolbar('multi_selection', null, { x: screenX, y: screenY });
                    } else if (nextSel.length === 1) {
                        ui.showFloatingToolbar(nextSel[0].type as any, nextSel[0].id, { x: screenX, y: screenY });
                    } else {
                        ui.hideFloatingToolbar();
                    }
                    break;
                }

                case 'COMMIT_GROUP_MOVE': {
                    const { id, x, y, done } = data.payload;
                    if (!done) break;
                    useSceneStore.getState().moveGroup(id, x, y);
                    break;
                }

                case 'COMMIT_MULTI_MOVE': {
                    const { dx, dy, done } = data.payload;
                    if (!done) break;
                    const multiSelection = useUIStore.getState().multiSelection;
                    useSceneStore.getState().mutate(state => {
                        for (const ent of multiSelection) {
                            if (ent.type === 'item') {
                                const item = state.items[ent.id];
                                if (item && !item.isLock) {
                                    state.items[ent.id] = { ...item, x: item.x + dx, y: item.y + dy };
                                }
                            } else if (ent.type === 'structure') {
                                const struct = state.structures[ent.id];
                                if (struct && !struct.isLock) {
                                    state.structures[ent.id] = { ...struct, x: struct.x + dx, y: struct.y + dy };
                                }
                            }
                        }
                    }, true);
                    break;
                }

                case 'COMMIT_GROUP_ROTATE': {
                    const { id, rotation, done } = data.payload;
                    if (!done) break;
                    useSceneStore.getState().rotateGroup(id, rotation);
                    break;
                }

                case 'ENTER_GROUP_EDIT': {
                    const { groupId } = data.payload;
                    useUIStore.getState().enterGroupEditMode(groupId);
                    break;
                }

                case 'EXIT_GROUP_EDIT': {
                    useUIStore.getState().exitGroupEditMode();
                    break;
                }

                case 'SHOW_FLOATING_TOOLBAR':
                    useUIStore.getState().showFloatingToolbar(
                        data.payload.entityType,
                        data.payload.entityId,
                        { x: data.payload.screenX, y: data.payload.screenY }
                    );
                    break;

                case 'CLEAR_SELECTION':
                    useUIStore.getState().clearSelection();
                    useUIStore.getState().hideFloatingToolbar();
                    break;

                case 'COMMIT_VERTEX_MOVE': {
                    const { id: vmId, x: vmX, y: vmY, done: vmDone, snappedVertexId: vmSnapId } = data.payload;
                    if (vmDone) {
                        useSceneStore.getState().mutate((layer) => {
                            if (layer.vertices[vmId]) {
                                layer.vertices[vmId] = { ...layer.vertices[vmId], x: vmX, y: vmY };
                            }
                            if (vmSnapId && vmSnapId !== vmId && layer.vertices[vmSnapId]) {
                                // Merge dragged vertex into snapped vertex
                                for (const [wid, w] of Object.entries(layer.lines)) {
                                    const v0 = w.vertices[0] === vmId ? vmSnapId : w.vertices[0];
                                    const v1 = w.vertices[1] === vmId ? vmSnapId : w.vertices[1];
                                    if (v0 !== w.vertices[0] || v1 !== w.vertices[1]) {
                                        layer.lines[wid] = { ...w, vertices: [v0, v1] };
                                    }
                                }
                                delete layer.vertices[vmId];
                                // Remove duplicate walls (same vertex pair), transferring holes
                                const seen = new Set<string>();
                                const wallByKey = new Map<string, any>();
                                for (const [wid, w] of Object.entries(layer.lines)) {
                                    const key = [w.vertices[0], w.vertices[1]].sort().join('|');
                                    if (seen.has(key)) {
                                        // Transfer holes from duplicate to surviving wall
                                        const survivor = wallByKey.get(key);
                                        if (survivor && w.holes?.length) {
                                            for (const hid of w.holes) {
                                                if (!(survivor.holes as string[]).includes(hid)) {
                                                    (survivor.holes as string[]).push(hid);
                                                    if (layer.holes[hid]) {
                                                        layer.holes[hid] = { ...layer.holes[hid], line: survivor.id };
                                                    }
                                                }
                                            }
                                        }
                                        delete layer.lines[wid];
                                    } else {
                                        seen.add(key);
                                        wallByKey.set(key, w);
                                    }
                                }
                                // Remove degenerate walls (same start and end)
                                for (const [wid, w] of Object.entries(layer.lines)) {
                                    if (w.vertices[0] === w.vertices[1]) delete layer.lines[wid];
                                }
                                resolveWallIntersections(layer, [vmSnapId], [vmSnapId]);
                            } else if (layer.vertices[vmId]) {
                                resolveWallIntersections(layer, [vmId], [vmId]);
                            }
                            // Recompute areas in the same mutation so detectRooms sees updated topology
                            areaEngine.recomputeAreas(layer, useSceneStore.getState().project.layers);
                        });
                    } else {
                        moveVertex(vmId, vmX, vmY, true);
                    }
                    break;
                }

                case 'COMMIT_LINE_MOVE': {
                    const { vertexMoves, done: lmDone } = data.payload;
                    if (lmDone) {
                        useSceneStore.getState().mutate((layer) => {
                            for (const m of vertexMoves) {
                                if (layer.vertices[m.id]) {
                                    layer.vertices[m.id] = { ...layer.vertices[m.id], x: m.x, y: m.y };
                                }
                            }
                            const moveIds = vertexMoves.map((m: any) => m.id);
                            resolveWallIntersections(layer, moveIds, moveIds);
                            // Recompute areas in the same mutation
                            areaEngine.recomputeAreas(layer, useSceneStore.getState().project.layers);
                        });
                    } else {
                        moveVertices(vertexMoves, true);
                    }
                    break;
                }

                case 'CANCEL_DRAW':
                    // Worker signals right-click cancel — switch to select tool
                    useUIStore.getState().setTool('select');
                    break;

                case 'DIMENSION_EDIT_REQUEST':
                    setDimensionEdit(data.payload as DimensionEditRequestPayload);
                    break;

                case 'HOLE_DIMENSION_EDIT_REQUEST':
                    setHoleDimEdit(data.payload as HoleDimensionEditRequestPayload);
                    break;

                case 'DRAWING_DIMENSION_UPDATE':
                    setDrawingDimension(prev => {
                        const p = data.payload as DrawingDimensionUpdatePayload;
                        // Preserve initialDigit only if still on the same segment
                        const sameSegment = prev
                            && prev.drawStartX === p.drawStartX
                            && prev.drawStartY === p.drawStartY;
                        return { ...p, initialDigit: sameSegment ? prev?.initialDigit : undefined };
                    });
                    break;

                case 'DRAWING_DIMENSION_CLEAR':
                    setDrawingDimension(null);
                    break;

                case 'GRID_LINE_CONTEXT_MENU': {
                    const { lineId, screenX, screenY } = data.payload;
                    setGridLineMenu({ open: true, lineId, screenX, screenY });
                    setDimMenu({ open: false, dimId: null, screenX: 0, screenY: 0 }); // close dim menu
                    break;
                }

                case 'DIMENSION_TOOL_INPUT_UPDATE':
                    setDimToolInput(data.payload);
                    break;

                case 'DIMENSION_TOOL_INPUT_CLEAR':
                    setDimToolInput(null);
                    break;

                case 'DIMENSION_CONTEXT_MENU': {
                    const { dimId, screenX, screenY } = data.payload;
                    setDimMenu({ open: true, dimId, screenX, screenY });
                    setGridLineMenu({ open: false, lineId: null, screenX: 0, screenY: 0 }); // close grid menu
                    break;
                }

                case 'DIMENSION_ANNOTATION_EDIT_REQUEST': {
                    setDimAnnotEdit(data.payload);
                    break;
                }

                case 'OVERLAY_ACTION_PUSHED': {
                    pushAction('overlay');
                    break;
                }

                case 'SYNC_OVERLAY_DATA': {
                    const { setToolData } = useSceneStore.getState();
                    setToolData(data.payload);
                    break;
                }

                case 'LOAD_IMAGE_URL': {
                    const { id, url } = data.payload;
                    // Fetch → fix MIME → createImageBitmap pipeline.
                    // Azure Blob Storage often serves assets as application/octet-stream
                    // when Content-Type wasn't set during upload, causing both
                    // createImageBitmap and Image to fail decoding.
                    fetch(url)
                        .then(res => {
                            if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
                            return res.blob();
                        })
                        .then(blob => {
                            // Fix MIME type: Azure may serve files as application/octet-stream
                            let typedBlob = blob;
                            if (!blob.type || blob.type === 'application/octet-stream' || blob.type === 'application/xml') {
                                const lower = url.split('?')[0].toLowerCase();
                                let mime = '';
                                if (lower.endsWith('.svg')) mime = 'image/svg+xml';
                                else if (lower.endsWith('.png')) mime = 'image/png';
                                else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
                                else if (lower.endsWith('.webp')) mime = 'image/webp';
                                else if (lower.endsWith('.gif')) mime = 'image/gif';
                                if (mime) typedBlob = new Blob([blob], { type: mime });
                            }

                            // For SVGs, always use Image + canvas path (createImageBitmap
                            // regularly fails on SVGs without intrinsic width/height)
                            const isSvg = url.split('?')[0].toLowerCase().endsWith('.svg');
                            if (isSvg) {
                                const svgBlobUrl = URL.createObjectURL(typedBlob);
                                return new Promise<ImageBitmap>((resolve, reject) => {
                                    const img = new Image();
                                    img.onload = () => {
                                        URL.revokeObjectURL(svgBlobUrl);
                                        const w = img.naturalWidth || 1024;
                                        const h = img.naturalHeight || 1024;
                                        const cvs = document.createElement('canvas');
                                        cvs.width = w;
                                        cvs.height = h;
                                        const ctx = cvs.getContext('2d');
                                        if (!ctx) { reject(new Error('no 2d context')); return; }
                                        ctx.drawImage(img, 0, 0, w, h);
                                        createImageBitmap(cvs).then(resolve, reject);
                                    };
                                    img.onerror = () => {
                                        URL.revokeObjectURL(svgBlobUrl);
                                        reject(new Error('SVG Image element failed'));
                                    };
                                    img.src = svgBlobUrl;
                                });
                            }

                            // Raster images: direct createImageBitmap (fast path)
                            return createImageBitmap(typedBlob);
                        })
                        .then(bmp => {
                            worker.postMessage({ type: 'IMAGE_LOADED', payload: { id, bitmap: bmp } }, [bmp]);
                        })
                        .catch((e) => {
                            console.error('[Main] Image load failed:', url, 'blob-type:', e.message || e);
                            worker.postMessage({ type: 'IMAGE_ERROR', payload: { id } });
                        });
                    break;
                }
            }
        };

        return () => {
            setEditor2DWorker(null);
            worker.terminate();
            canvas.remove();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── 2. Zustand Subscription — Delta Patching (NOT useEffect) ───────────
    //
    // We subscribe directly to Zustand OUTSIDE React's render lifecycle.
    // Zustand gives us prev and next states precisely, so the diff is always
    // in sync — no risk of missed frames or stale refs that useEffect would risk.
    useEffect(() => {
        // Zustand v5: subscribe takes a single callback (state) => void.
        // We track the previous layer in a ref so we can compute a precise diff
        // without going through React's render cycle.
        const prevFloorRef = { current: useSceneStore.getState().activeLayer };
        const prevSelectedRef = { current: useSceneStore.getState().project.selectedLayer };
        const prevProjectIdRef = { current: useSceneStore.getState().project.id };

        const unsubFloor = useSceneStore.subscribe((state) => {
            const newFloor: Layer = state.activeLayer;
            const prevFloor: Layer = prevFloorRef.current;

            // Detect project import (project id changed — mutate() preserves id,
            // only importProject() sets a completely new project with a different id)
            if (state.project.id !== prevProjectIdRef.current) {
                prevProjectIdRef.current = state.project.id;
                const worker = workerRef.current;
                if (worker) {
                    // Load overlay data from the active layer of the imported project
                    const activeLayer = state.project.layers[state.project.selectedLayer];
                    if (activeLayer?.tool) {
                        worker.postMessage({
                            type: 'LOAD_OVERLAY_DATA',
                            payload: activeLayer.tool
                        });
                    } else {
                        // Clear overlay data if new project has none
                        worker.postMessage({
                            type: 'LOAD_OVERLAY_DATA',
                            payload: { Dimension: {}, GridLine: {} }
                        });
                    }
                    // Center the 2D view on the imported project's plan.
                    // Small delay so the PATCH_FLOOR with new geometry is processed first.
                    setTimeout(() => {
                        workerRef.current?.postMessage({ type: 'FIT_TO_VIEW' });
                    }, 150);
                }
            }

            if (newFloor === prevFloor) return;
            prevFloorRef.current = newFloor;
            const worker = workerRef.current;
            if (!worker) return;
            let patch = computeFloorDelta(prevFloor, newFloor);
            const newSelected = state.project.selectedLayer;
            const isLayerChanged = newSelected !== prevSelectedRef.current;
            if (!patch && !isLayerChanged) return;

            if (!patch) patch = {};

            // When the selected layer changes, attach reference floor data to the patch
            if (isLayerChanged) {
                prevSelectedRef.current = newSelected;
                const sorted = Object.values(state.project.layers).sort((a, b) => {
                    if (a.isBasement) return -1;
                    if (b.isBasement) return 1;
                    return (a.order ?? 0) - (b.order ?? 0);
                });
                const activeIdx = sorted.findIndex(l => l.id === newSelected);
                const prevLayer = activeIdx > 0 ? sorted[activeIdx - 1] : null;
                patch.referenceFloor = prevLayer
                    ? { lines: { ...prevLayer.lines }, vertices: { ...prevLayer.vertices }, externalAreas: { ...prevLayer.externalAreas } }
                    : null;
                // Also send cross-floor vertices for snapping on layer switch
                patch.crossFloorVertices = collectCrossFloorVertices(state.project);

                // Load overlay data (dimensions + grid lines) for the new layer
                const newLayer = state.project.layers[newSelected];
                if (newLayer?.tool) {
                    worker.postMessage({
                        type: 'LOAD_OVERLAY_DATA',
                        payload: newLayer.tool
                    });
                } else {
                    // Clear overlay data when switching to a layer with none
                    worker.postMessage({
                        type: 'LOAD_OVERLAY_DATA',
                        payload: { Dimension: {}, GridLine: {} }
                    });
                }
            }

            if (patch.items || (patch.removed && patch.removed.items)) {
                console.log('[Editor2D] PATCH_FLOOR items', {
                    added: patch.items ? Object.keys(patch.items) : [],
                    removed: patch.removed?.items ?? [],
                    sample: patch.items ? Object.values(patch.items)[0] : null,
                });
            }
            worker.postMessage({ type: 'PATCH_FLOOR', payload: patch });
        });
        // On initial mount, if the project was already loaded (e.g. from API)
        // before this component mounted, the subscription above won't fire.
        // Send FIT_TO_VIEW so the plan is centered on first render.
        const initialLayer = useSceneStore.getState().activeLayer;
        if (initialLayer && Object.keys(initialLayer.vertices).length > 0) {
            setTimeout(() => {
                workerRef.current?.postMessage({ type: 'FIT_TO_VIEW' });
            }, 200);
        }

        return () => unsubFloor();
    }, []);

    // ── 3. UI Sync — only when UI settings actually change (OUTSIDE React cycle)
    useEffect(() => {
        const unsubUI = useUIStore.subscribe((state) => {
            const worker = workerRef.current;
            if (!worker) return;
            // Send full patch payload; worker's applyUIpatch will handle dirty checks internally.
            const patch: PatchUIPayload = {
                tool: state.tool,
                selectedId: state.selectedId,
                selectedType: state.selectedType,
                gridVisible: state.gridVisible,
                snapToGrid: state.snapToGrid,
                snapToVertex: state.snapToVertex,
                showDimensions: state.showDimensions,
                zoom: state.zoom,
                panX: state.panX,
                panY: state.panY,
                theme: state.theme,
                unit: state.unit,
                lineVisibility: state.lineVisibility,
                areaVisibility: state.areaVisibility,
                defaultWallThickness: state.defaultWallThickness,
                defaultWallHeight: state.defaultWallHeight,
                defaultWallColor: state.defaultWallColor,
                defaultWallAlignment: state.defaultWallAlignment,
                editor2DMode: state.editor2DMode,
                placementMode: state.placementMode,
                viewMode: state.viewMode,
                previewItem: state.previewItem ? {
                    ...state.previewItem,
                    name: state.previewItem.name || 'UNKNOWN_NAME_CACHE_BUSTED'
                } : null,
                previewHole: state.previewHole ? { ...state.previewHole } : null,
                previewStructure: state.previewStructure ? { ...state.previewStructure } : null,
                visibilitySettings: state.visibilitySettings,
                multiSelection: state.multiSelection,
                groupEditMode: state.groupEditMode,
            };
            worker.postMessage({ type: 'PATCH_UI', payload: patch });
        });
        return () => unsubUI();
    }, []);

    // ── 3b. Overlay Undo/Redo — forward DOM events to worker ──────────
    useEffect(() => {
        const onUndo = () => workerRef.current?.postMessage({ type: 'UNDO_OVERLAY' });
        const onRedo = () => workerRef.current?.postMessage({ type: 'REDO_OVERLAY' });
        window.addEventListener('overlay-undo', onUndo);
        window.addEventListener('overlay-redo', onRedo);
        return () => {
            window.removeEventListener('overlay-undo', onUndo);
            window.removeEventListener('overlay-redo', onRedo);
        };
    }, []);

    // ── 3c. Scene mutation tracking — record 'scene' actions in unified stack ──
    useEffect(() => {
        let prevPastLen = useSceneStore.getState().past.length;
        const unsub = useSceneStore.subscribe((state) => {
            if (state.past.length > prevPastLen) {
                pushAction('scene');
            }
            prevPastLen = state.past.length;
        });
        return () => unsub();
    }, []);

    // ── 3d. Camera Studio overlay sync — forward lens data to 2D worker ──
    useEffect(() => {
        const unsub = useUIStore.subscribe((state) => {
            const worker = workerRef.current;
            if (!worker) return;

            if (state.isCameraStudioOpen) {
                worker.postMessage({ type: 'ENTER_CAMERA_STUDIO' });

                // Build camera path data for the 2D overlay
                const studio = state.cameraStudio;
                const lenses = studio.lenses.map((lens: any) => {
                    const points: Array<{ x: number; y: number }> = [];
                    if (lens.type === 'STRAIGHT') {
                        points.push(lens.path.start, lens.path.end);
                    } else if (lens.type === 'CURVED') {
                        points.push(lens.path.start, lens.path.control, lens.path.end);
                    } else if (lens.type === 'VERTICAL') {
                        points.push(lens.path.start);
                    }
                    const colors: Record<string, string> = {
                        STRAIGHT: '#2196F3',
                        CURVED: '#14b8a6',
                        VERTICAL: '#E91E63',
                    };
                    return {
                        id: lens.id,
                        type: lens.type,
                        points,
                        color: colors[lens.type] || '#1E8F82',
                        selected: lens.id === studio.selectedLensId,
                        startHeight: (lens as any).startHeight ?? 0.80,
                        endHeight: (lens as any).endHeight ?? 0.80,
                    };
                });

                // Build camera position from selected lens or from playback state
                let cameraPosition: { x: number; y: number } | undefined;
                let cameraRotation: number | undefined;
                let cameraFov: number | undefined;
                let cameraHeight: number | undefined;

                // During playback, use the interpolated camera state
                // so the 2D camera indicator animates along the path.
                if (studio.isPlaying && studio.currentCameraState) {
                    const camState = studio.currentCameraState;
                    if (camState) {
                        // currentCameraState.position is in 3D world coords (meters).
                        // Convert back to 2D canvas coords (mm):
                        //   worldX = canvasX * 0.001  →  canvasX = worldX / 0.001 = worldX * 1000
                        cameraPosition = {
                            x: camState.position.x / 0.001,
                            y: camState.position.z / 0.001,
                        };
                        // Compute rotation from lookAt direction
                        const dx3d = camState.lookAt.x - camState.position.x;
                        const dz3d = camState.lookAt.z - camState.position.z;
                        cameraRotation = Math.atan2(dz3d, dx3d);
                        cameraFov = camState.fov;
                        cameraHeight = camState.position.y;
                    }
                }

                // If no playback state, fall back to selected lens static position
                if (!cameraPosition && studio.selectedLensId) {
                    const selectedLens = studio.lenses.find((l: any) => l.id === studio.selectedLensId);
                    if (selectedLens) {
                        cameraPosition = selectedLens.path.start;
                        cameraRotation = selectedLens.rotation != null
                            ? (selectedLens.rotation * Math.PI) / 180
                            : 0;
                        cameraFov = selectedLens.fov ?? 50;
                        cameraHeight = selectedLens.type === 'VERTICAL'
                            ? ((selectedLens.path as any).startHeight ?? 0.80)
                            : ((selectedLens as any).startHeight ?? 0.80);
                    }
                }

                worker.postMessage({
                    type: 'CAMERA_PATH_UPDATE',
                    payload: {
                        lenses,
                        cameraPosition,
                        cameraRotation,
                        cameraFov,
                        cameraHeight,
                        // Draft path being drawn
                        draftPoints: studio.draftPoints.length > 0 ? studio.draftPoints : undefined,
                        draftMode: studio.draftMode || undefined,
                    },
                });
            } else {
                worker.postMessage({ type: 'EXIT_CAMERA_STUDIO' });
            }
        });
        return () => unsub();
    }, []);

    // ── 4. Resize Listener ──────────────────────────────────────────────────
    useEffect(() => {
        const obs = new ResizeObserver(entries => {
            if (entries[0] && workerRef.current) {
                workerRef.current.postMessage({
                    type: 'RESIZE',
                    payload: {
                        width: Math.max(100, Math.floor(entries[0].contentRect.width)),
                        height: Math.max(100, Math.floor(entries[0].contentRect.height)),
                    }
                });
            }
        });
        if (containerRef.current) obs.observe(containerRef.current);
        return () => obs.disconnect();
    }, []);

    // ── 4b. Auto fit-to-view when the canvas changes from full viewport to
    // docked preview (and vice-versa) so the plan is always centered for the
    // user instead of showing leftover pan/zoom from the previous size.
    // Triggers on:
    //   • viewMode toggle (2d ⇄ 3d) — resizes between full and ~290px preview
    //   • previewExpanded toggle    — preview collapses to header-only / restores
    // Skips the initial mount run because the mount-time effect (above) and
    // the project-import path already send FIT_TO_VIEW on first load.
    const didMountFitRef = useRef(false);
    useEffect(() => {
        if (!didMountFitRef.current) {
            didMountFitRef.current = true;
            // Still need to sync preview-mode label visibility on first mount
            // (initial viewMode may already be '3d').
            workerRef.current?.postMessage({
                type: 'SET_PREVIEW_MODE',
                payload: { enabled: viewMode === '3d' },
            });
            return;
        }
        // Toggle label visibility: hide when 2D is shown as the small docked
        // preview (viewMode === '3d'), show when 2D is the full viewport.
        workerRef.current?.postMessage({
            type: 'SET_PREVIEW_MODE',
            payload: { enabled: viewMode === '3d' },
        });

        const layer = useSceneStore.getState().activeLayer;
        if (!layer || Object.keys(layer.vertices).length === 0) return;
        // Delay so the ResizeObserver/CSS transition has applied the new
        // canvas dimensions before the worker computes the fit transform.
        // Mode selection:
        //  • viewMode === '3d' → the 2D canvas is the small docked preview.
        //    Use 'fit' so the entire plan is scaled into the panel.
        //  • viewMode === '2d' → the 2D canvas is the full viewport.
        //    Use 'reset' (100%) so we don't end up at a fractional zoom
        //    just because the bbox is taller than the available height.
        const fitMode: 'fit' | 'reset' = viewMode === '3d' ? 'fit' : 'reset';
        const t = window.setTimeout(() => {
            workerRef.current?.postMessage({ type: 'FIT_TO_VIEW', payload: { mode: fitMode } });
        }, 350);
        return () => window.clearTimeout(t);
    }, [viewMode, previewExpanded]);

    // ── 5. Event Proxy with rAF pointermove gate ────────────────────────────
    useEffect(() => {
        const canvas = canvasRef.current;
        const worker = workerRef.current;
        if (!canvas || !worker) return;

        // rAF gate: skip pointermove if the previous one hasn't been processed yet.
        // pointerdown / pointerup / wheel are NEVER dropped.
        let pendingMove = false;

        const proxy = (e: Event) => {
            e.preventDefault();
            // Suppress the browser context menu but do NOT forward it to the worker.
            // The native 'pointerdown' with button=2 already fires for right-clicks and
            // is the single authoritative signal. Forwarding contextmenu as a second
            // pointerdown caused handleEscape() to fire twice on every right-click,
            // immediately exiting draw mode instead of just cancelling the current chain.
            if (e.type === 'contextmenu') {
                e.stopPropagation();
                return; // skip worker dispatch — pointerdown already handled it
            }
            const me = e as PointerEvent & WheelEvent;

            // Capture the pointer on pointerdown so that pointerup is always
            // delivered to this element even if the cursor leaves the canvas.
            // Skip for synthetic (forwarded) events — capturing a forwarded pointer
            // would steal events from the overlay's window-level pan handlers.
            if (e.type === 'pointerdown' && me.pointerId !== undefined && e.isTrusted) {
                try { canvas.setPointerCapture(me.pointerId); } catch (_) { /* ignore */ }
            }

            if (e.type === 'pointermove') {
                if (pendingMove) return;
                pendingMove = true;
                requestAnimationFrame(() => { pendingMove = false; });
            }

            const rect = canvas.getBoundingClientRect();
            const payload: DomEventPayload = {
                type: me.type,
                clientX: me.clientX - rect.left,
                clientY: me.clientY - rect.top,
                deltaY: 'deltaY' in me ? me.deltaY : undefined,
                button: me.button,
                pointerId: 'pointerId' in me ? me.pointerId : undefined,
                shiftKey: me.shiftKey,
                ctrlKey: me.ctrlKey,
                altKey: me.altKey,
            };
            worker.postMessage({ type: 'DOM_EVENT', payload });
        };

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Shift' && !e.repeat) {
                setIsShiftPressed(true);
                worker.postMessage({ type: 'DOM_EVENT', payload: { type: 'keydown', shiftKey: true, clientX: 0, clientY: 0 } });
            }
        };
        const handleKeyUp = (e: KeyboardEvent) => {
            if (e.key === 'Shift') {
                setIsShiftPressed(false);
                worker.postMessage({ type: 'DOM_EVENT', payload: { type: 'keyup', shiftKey: false, clientX: 0, clientY: 0 } });
            }
        };
        const handleBlur = () => {
            setIsShiftPressed(false);
        };

        const handleDragOver = (e: DragEvent) => {
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';

            // Emulate pointermove so worker draws ghost precisely under pointer
            const rect = canvas.getBoundingClientRect();
            workerRef.current?.postMessage({
                type: 'DOM_EVENT',
                payload: {
                    type: 'pointermove',
                    clientX: e.clientX - rect.left,
                    clientY: e.clientY - rect.top,
                    button: 0,
                    shiftKey: e.shiftKey,
                    ctrlKey: e.ctrlKey,
                    altKey: e.altKey,
                }
            });
        };

        const handleDrop = (e: DragEvent) => {
            e.preventDefault();
            const data = e.dataTransfer?.getData('application/json');
            if (data) {
                try {
                    const model = JSON.parse(data);
                    const rect = canvas.getBoundingClientRect();

                    workerRef.current?.postMessage({
                        type: 'DROP_ITEM',
                        payload: {
                            clientX: e.clientX - rect.left,
                            clientY: e.clientY - rect.top,
                            model
                        }
                    });
                } catch (err) {
                    console.error('Drag drop error', err);
                }
            }
        };

        const events = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'mouseleave', 'contextmenu', 'dblclick'];
        events.forEach(ev => canvas.addEventListener(ev, proxy as EventListener, { passive: false }));
        canvas.addEventListener('dragover', handleDragOver);
        canvas.addEventListener('drop', handleDrop);
        window.addEventListener('keydown', handleKeyDown, true);
        window.addEventListener('keyup', handleKeyUp, true);
        window.addEventListener('blur', handleBlur);

        return () => {
            events.forEach(ev => canvas.removeEventListener(ev, proxy as EventListener));
            canvas.removeEventListener('dragover', handleDragOver);
            canvas.removeEventListener('drop', handleDrop);
            window.removeEventListener('keydown', handleKeyDown, true);
            window.removeEventListener('keyup', handleKeyUp, true);
            window.removeEventListener('blur', handleBlur);
        };
    }, []);

    // ── 5b. WSAD / Arrow key panning + selected entity nudge ────────────────
    useEffect(() => {
        const handlePanKey = (e: KeyboardEvent) => {
            // Do not pan the 2D minimap with WASD if we are in 3D View (where WASD navigates the 3D scene)
            if (useUIStore.getState().viewMode !== '2d') return;

            const target = e.target as HTMLElement;
            // Allow WASD/Arrow through when the drawing dimension input is focused
            // (it already called preventDefault to suppress the character).
            // Block for all other input fields.
            const isDrawingInput = target.hasAttribute('data-drawing-input');
            if (!isDrawingInput && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
                return;
            }

            const isArrowKey = e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight';

            // ── Selected entity nudge (item / structure) — Arrow keys only ──
            // When an item or structure is selected, arrow keys move the entity
            // instead of panning the editor. Matches existing 3D editor behavior.
            if (isArrowKey) {
                const ui = useUIStore.getState();
                const { selectedType, selectedId } = ui;
                if ((selectedType === 'item' || selectedType === 'structure') && selectedId) {
                    const layer = useSceneStore.getState().activeLayer;
                    const entity = selectedType === 'item'
                        ? layer.items[selectedId]
                        : layer.structures?.[selectedId];
                    // Skip locked entities
                    if (!entity || (entity as any).isLock) return;

                    e.preventDefault();
                    // Increment in mm: 10mm (1cm) default, 100mm with Shift
                    const inc = e.shiftKey ? 100 : 10;
                    let dxItem = 0;
                    let dyItem = 0;
                    switch (e.key) {
                        case 'ArrowUp': dyItem = -inc; break;
                        case 'ArrowDown': dyItem = inc; break;
                        case 'ArrowLeft': dxItem = -inc; break;
                        case 'ArrowRight': dxItem = inc; break;
                    }
                    const newX = (entity as any).x + dxItem;
                    const newY = (entity as any).y + dyItem;
                    if (selectedType === 'item') {
                        useSceneStore.getState().updateItem(selectedId, { x: newX, y: newY });
                    } else {
                        useSceneStore.getState().updateStructure(selectedId, { x: newX, y: newY });
                    }
                    return;
                }
            }

            const step = 30;
            let dx = 0;
            let dy = 0;

            switch (e.key) {
                case 'w': case 'W': case 'ArrowUp':
                    dy = step; break;
                case 's': case 'S': case 'ArrowDown':
                    dy = -step; break;
                case 'a': case 'A': case 'ArrowLeft':
                    dx = step; break;
                case 'd': case 'D': case 'ArrowRight':
                    dx = -step; break;
                default:
                    return;
            }

            e.preventDefault();
            // Send to worker — it owns the pan values and will sync
            // to the main-thread store via syncUIToMain (same path as
            // mouse-drag panning, which renders correctly).
            workerRef.current?.postMessage({ type: 'PAN_BY_KEY', payload: { dx, dy } });
        };

        window.addEventListener('keydown', handlePanKey);
        return () => window.removeEventListener('keydown', handlePanKey);
    }, []);

    // ── 6. ESC key — cancel drawing; digit keys → drawing dimension input ──
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Don't intercept if typing in an input field
            const target = e.target as HTMLElement;
            if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
                return;
            }

            if (e.key === 'Escape') {
                // Close dimension edit overlay first, then pass to worker
                if (dimensionEdit) {
                    setDimensionEdit(null);
                    return;
                }
                if (drawingDimension) {
                    setDrawingDimension(null);
                    workerRef.current?.postMessage({ type: 'ESCAPE_KEY' });
                    return;
                }
                if (dimToolInput) {
                    setDimToolInput(null);
                    workerRef.current?.postMessage({ type: 'ESCAPE_KEY' });
                    return;
                }
                workerRef.current?.postMessage({ type: 'ESCAPE_KEY' });
                return;
            }

            // Forward Delete/Backspace to worker for grid line & dimension deletion
            if (e.key === 'Delete' || e.key === 'Backspace') {
                workerRef.current?.postMessage({ type: 'DELETE_KEY' });
                return;
            }

            // Forward digit keys during wall, external_area, or dimension drawing to trigger floating input
            const currentTool = useUIStore.getState().tool;
            if (/^\d$/.test(e.key) && (currentTool === 'wall' || currentTool === 'external_area')) {
                setDrawingDimension(prev => {
                    if (prev) {
                        return { ...prev, initialDigit: e.key };
                    }
                    return prev;
                });
            }
            if (/^\d$/.test(e.key) && currentTool === 'dimension') {
                setDimToolInput(prev => {
                    if (prev) {
                        return { ...prev, initialDigit: e.key };
                    }
                    return prev;
                });
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [dimensionEdit, drawingDimension, dimToolInput]);

    // ── Close grid line context menu on outside click or tool change ──────
    useEffect(() => {
        if (!gridLineMenu.open) return;
        const handleClickOutside = (e: MouseEvent) => {
            // Check if clicked inside the context menu
            const target = e.target as HTMLElement;
            if (target.closest('[data-gridline-menu]')) return;
            setGridLineMenu({ open: false, lineId: null, screenX: 0, screenY: 0 });
        };
        // Small delay so the original click doesn't immediately close it
        const timer = setTimeout(() => {
            window.addEventListener('pointerdown', handleClickOutside);
        }, 50);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('pointerdown', handleClickOutside);
        };
    }, [gridLineMenu.open]);

    // ── Close dimension context menu on outside click or tool change ──────
    useEffect(() => {
        if (!dimMenu.open) return;
        const handleClickOutside = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (target.closest('[data-dim-menu]') || target.closest('[data-dim-annot-edit]')) return;
            setDimMenu({ open: false, dimId: null, screenX: 0, screenY: 0 });
            setDimAnnotEdit(null);
        };
        const timer = setTimeout(() => {
            window.addEventListener('pointerdown', handleClickOutside);
        }, 50);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('pointerdown', handleClickOutside);
        };
    }, [dimMenu.open]);

    // ── Cursor styling ──────────────────────────────────────────────────────
    let cursorStyle = 'default';
    if (tool === 'select' && isShiftPressed) {
        cursorStyle = `url("data:image/svg+xml,%3Csvg width='32' height='32' viewBox='0 0 32 32' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M5 2v17.5l4-4 3.5 7 2-1-3.5-7 5.5.01L5 2z' fill='black' stroke='white' stroke-width='1.5' stroke-linejoin='round'/%3E%3Crect x='17' y='9' width='8' height='2' fill='black'/%3E%3Crect x='20' y='6' width='2' height='8' fill='black'/%3E%3Crect x='18' y='9.6' width='6' height='0.8' fill='white'/%3E%3Crect x='20.6' y='7' width='0.8' height='6' fill='white'/%3E%3Crect x='17' y='16' width='8' height='2' fill='black'/%3E%3Crect x='18' y='16.6' width='6' height='0.8' fill='white'/%3E%3C/svg%3E") 5 2, default`;
    } else if (tool === 'pan') {
        cursorStyle = 'grab';
    } else if (['wall', 'area', 'door', 'window', 'item', 'measure', 'external_area', 'gridLine', 'dimension'].includes(tool)) {
        cursorStyle = `url("data:image/svg+xml,%3Csvg width='64' height='64' viewBox='0 0 64 64' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cline x1='32' y1='0' x2='32' y2='64' stroke='%2329b0a1' stroke-width='1'/%3E%3Cline x1='0' y1='32' x2='64' y2='32' stroke='%2329b0a1' stroke-width='1'/%3E%3C/svg%3E") 32 32, crosshair`;
    }

    // ── Dimension edit callbacks ─────────────────────────────────────────────
    const handleDimensionEditConfirm = useCallback((newLengthMm: number, mode: 'start' | 'end' | 'both') => {
        if (!dimensionEdit) return;
        workerRef.current?.postMessage({
            type: 'CONFIRM_DIMENSION_EDIT',
            payload: {
                wallId: dimensionEdit.wallId,
                newLengthMm,
                displayedLengthMm: dimensionEdit.currentLengthMm,
                mode
            }
        });
        setDimensionEdit(null);
    }, [dimensionEdit]);

    const handleDrawingLengthConfirm = useCallback((lengthMm: number) => {
        workerRef.current?.postMessage({
            type: 'CONFIRM_DRAWING_LENGTH',
            payload: { lengthMm }
        });
        // Do NOT clear drawingDimension here — let the worker's
        // DRAWING_DIMENSION_CLEAR message handle it. The worker renders a
        // fresh frame before sending that message, so Chrome's compositor
        // won't show a stale/blank OffscreenCanvas texture.
    }, []);

    const handleHoleDimEditConfirm = useCallback((newLengthMm: number, segmentType: 'start' | 'width' | 'end', _mode: 'start' | 'end' | 'both') => {
        if (!holeDimEdit) return;
        const { holeId, wallId } = holeDimEdit;
        const sceneState = useSceneStore.getState();
        const layer = sceneState.activeLayer;
        const hole = layer.holes[holeId];
        const wall = layer.lines[wallId];
        if (!hole || !wall) { setHoleDimEdit(null); return; }

        const v0 = layer.vertices[wall.vertices[0]];
        const v1 = layer.vertices[wall.vertices[1]];
        if (!v0 || !v1) { setHoleDimEdit(null); return; }

        const wallLen = Math.hypot(v1.x - v0.x, v1.y - v0.y);
        const holeWidth = hole.properties?.width?.length ?? 900;

        if (segmentType === 'width') {
            // Update hole width
            sceneState.updateHole(holeId, {
                properties: {
                    ...hole.properties,
                    width: { ...hole.properties.width, length: newLengthMm },
                }
            });
        } else if (segmentType === 'start') {
            // Move hole so the start distance equals newLengthMm
            const newOffset = newLengthMm + holeWidth / 2;
            sceneState.updateHole(holeId, { offset: newOffset });
        } else if (segmentType === 'end') {
            // Move hole so the end distance equals newLengthMm
            const newOffset = wallLen - newLengthMm - holeWidth / 2;
            sceneState.updateHole(holeId, { offset: newOffset });
        }
        setHoleDimEdit(null);
    }, [holeDimEdit]);

    const unit = useUIStore(s => s.unit);

    return (
        <div
            ref={containerRef}
            className="canvas-container"
            style={{ width: '100%', height: '100%', cursor: cursorStyle, overflow: 'hidden', position: 'relative' }}
        >
            {/* ── Dimension Edit Overlay (click label to edit) ── */}
            {dimensionEdit && (
                <DimensionEditOverlay
                    key={`${dimensionEdit.wallId}_${dimensionEdit.currentLengthMm}`}
                    wallId={dimensionEdit.wallId}
                    currentLengthMm={dimensionEdit.currentLengthMm}
                    wallAngle={dimensionEdit.wallAngle}
                    screenX={dimensionEdit.screenX}
                    screenY={dimensionEdit.screenY}
                    unit={unit}
                    onConfirm={handleDimensionEditConfirm}
                    onCancel={() => setDimensionEdit(null)}
                />
            )}

            {/* ── Hole Dimension Edit Overlay ── */}
            {holeDimEdit && (
                <HoleDimensionEditOverlay
                    key={`hole_${holeDimEdit.holeId}_${holeDimEdit.segmentType}`}
                    holeId={holeDimEdit.holeId}
                    segmentType={holeDimEdit.segmentType}
                    currentLengthMm={holeDimEdit.currentLengthMm}
                    wallAngle={holeDimEdit.wallAngle}
                    screenX={holeDimEdit.screenX}
                    screenY={holeDimEdit.screenY}
                    unit={unit}
                    onConfirm={handleHoleDimEditConfirm}
                    onCancel={() => setHoleDimEdit(null)}
                />
            )}

            {/* ── Drawing Dimension Input (type number during drawing) ── */}
            {drawingDimension && !dimensionEdit && (
                <DrawingDimensionInput
                    lengthMm={drawingDimension.lengthMm}
                    screenX={drawingDimension.screenMidX}
                    screenY={drawingDimension.screenMidY}
                    wallAngle={drawingDimension.wallAngle}
                    unit={unit}
                    initialDigit={drawingDimension.initialDigit}
                    onConfirm={handleDrawingLengthConfirm}
                    onCancel={() => {
                        setDrawingDimension(null);
                        workerRef.current?.postMessage({ type: 'ESCAPE_KEY' });
                    }}
                />
            )}
            {/* <ZoomControls2D /> */}
            {viewMode === '3d' && <CameraOverlay2D />}

            {/* ── Grid Line Context Menu (dark popup with delete) ── */}
            {gridLineMenu.open && gridLineMenu.lineId && (
                <div
                    data-gridline-menu="true"
                    style={{
                        position: 'fixed',
                        left: gridLineMenu.screenX,
                        top: gridLineMenu.screenY,
                        transform: 'translate(-50%, -120%)',
                        zIndex: 10000,
                        background: '#202020',
                        borderRadius: 8,
                        padding: '6px 8px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
                        cursor: 'default',
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                >
                    {/* Drag handle dots */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, opacity: 0.4, padding: '0 4px', cursor: 'grab' }}>
                        <div style={{ display: 'flex', gap: 2 }}>
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                        </div>
                        <div style={{ display: 'flex', gap: 2 }}>
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                        </div>
                        <div style={{ display: 'flex', gap: 2 }}>
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                        </div>
                    </div>
                    {/* Delete button */}
                    <button
                        onClick={() => {
                            if (gridLineMenu.lineId) {
                                workerRef.current?.postMessage({
                                    type: 'GRID_LINE_DELETE_BY_ID',
                                    payload: { lineId: gridLineMenu.lineId }
                                });
                            }
                            setGridLineMenu({ open: false, lineId: null, screenX: 0, screenY: 0 });
                        }}
                        style={{
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                            padding: '6px 8px',
                            borderRadius: 6,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#fff',
                        }}
                        onMouseEnter={(e) => { (e.target as HTMLElement).style.background = '#333'; }}
                        onMouseLeave={(e) => { (e.target as HTMLElement).style.background = 'transparent'; }}
                        title="Delete grid line"
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                        </svg>
                    </button>
                </div>
            )}

            {/* ── Dimension Annotation Context Menu (dark popup with delete) ── */}
            {dimMenu.open && dimMenu.dimId && (
                <div
                    data-dim-menu="true"
                    style={{
                        position: 'fixed',
                        left: dimMenu.screenX,
                        top: dimMenu.screenY,
                        transform: 'translate(-50%, -120%)',
                        zIndex: 10000,
                        background: '#202020',
                        borderRadius: 8,
                        padding: '6px 8px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
                        cursor: 'default',
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                >
                    {/* Drag handle dots */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, opacity: 0.4, padding: '0 4px', cursor: 'grab' }}>
                        <div style={{ display: 'flex', gap: 2 }}>
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                        </div>
                        <div style={{ display: 'flex', gap: 2 }}>
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                        </div>
                        <div style={{ display: 'flex', gap: 2 }}>
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                            <div style={{ width: 3, height: 3, borderRadius: '50%', background: '#aaa' }} />
                        </div>
                    </div>
                    {/* Delete button */}
                    <button
                        onClick={() => {
                            if (dimMenu.dimId) {
                                workerRef.current?.postMessage({
                                    type: 'DIMENSION_DELETE_BY_ID',
                                    payload: { dimId: dimMenu.dimId }
                                });
                            }
                            setDimMenu({ open: false, dimId: null, screenX: 0, screenY: 0 });
                            setDimAnnotEdit(null);
                        }}
                        style={{
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                            padding: '6px 8px',
                            borderRadius: 6,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#fff',
                        }}
                        onMouseEnter={(e) => { (e.target as HTMLElement).style.background = '#333'; }}
                        onMouseLeave={(e) => { (e.target as HTMLElement).style.background = 'transparent'; }}
                        title="Delete dimension"
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                        </svg>
                    </button>
                </div>
            )}

            {/* ── Dimension Annotation Editable Input ── */}
            {dimAnnotEdit && (
                <div
                    data-dim-annot-edit="true"
                    style={{
                        position: 'fixed',
                        left: dimAnnotEdit.screenMidX,
                        top: dimAnnotEdit.screenMidY - 40,
                        transform: 'translate(-50%, -100%)',
                        zIndex: 10001,
                    }}
                    onMouseDown={(ev) => ev.stopPropagation()}
                >
                    <form
                        onSubmit={(ev) => {
                            ev.preventDefault();
                            const input = (ev.target as HTMLFormElement).elements.namedItem('dimAnnotLen') as HTMLInputElement;
                            const val = parseFloat(input.value);
                            if (!isNaN(val) && val > 0 && dimAnnotEdit) {
                                // Convert from display unit back to mm
                                let newLenMm = val;
                                if (unit === 'cm') newLenMm = val * 10;
                                else if (unit === 'm') newLenMm = val * 1000;
                                else if (unit === 'ft') newLenMm = val * 304.8;
                                else if (unit === 'inch') newLenMm = val * 25.4;
                                workerRef.current?.postMessage({
                                    type: 'CONFIRM_DIMENSION_ANNOTATION_EDIT',
                                    payload: { dimId: dimAnnotEdit.dimId, newLengthMm: newLenMm }
                                });
                            }
                            setDimAnnotEdit(null);
                        }}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            background: 'white',
                            borderRadius: 6,
                            padding: '4px 8px',
                            border: '1.5px solid #29B0A1',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                        }}
                    >
                        <input
                            name="dimAnnotLen"
                            type="text"
                            autoFocus
                            defaultValue={(() => {
                                const len = dimAnnotEdit.lengthMm;
                                if (unit === 'cm') return (len / 10).toFixed(1);
                                if (unit === 'm') return (len / 1000).toFixed(2);
                                if (unit === 'ft') return (len / 304.8).toFixed(2);
                                if (unit === 'inch') return (len / 25.4).toFixed(1);
                                return len.toFixed(0); // mm
                            })()}
                            onKeyDown={(ev) => {
                                if (ev.key === 'Escape') {
                                    setDimAnnotEdit(null);
                                }
                            }}
                            style={{
                                width: 60,
                                border: 'none',
                                outline: 'none',
                                fontSize: 13,
                                fontWeight: 600,
                                color: '#29B0A1',
                                fontFamily: 'Inter, sans-serif',
                                textAlign: 'center',
                                background: 'transparent',
                            }}
                        />
                        <span style={{ color: '#666', fontWeight: 600, fontSize: 11 }}>
                            {unit === 'mm' ? 'mm' : unit === 'cm' ? 'cm' : unit === 'm' ? 'm' : unit === 'ft' ? 'ft' : unit === 'inch' ? 'in' : 'mm'}
                        </span>
                    </form>
                </div>
            )}

            {/* ── Dimension Tool Live Input (editable during phase 2 drawing) ── */}
            {dimToolInput && (
                <DrawingDimensionInput
                    lengthMm={dimToolInput.lengthMm}
                    screenX={dimToolInput.screenMidX}
                    screenY={dimToolInput.screenMidY}
                    wallAngle={dimToolInput.wallAngle}
                    unit={unit}
                    initialDigit={dimToolInput.initialDigit}
                    onConfirm={handleDrawingLengthConfirm}
                    onCancel={() => {
                        setDimToolInput(null);
                        workerRef.current?.postMessage({ type: 'ESCAPE_KEY' });
                    }}
                />
            )}
        </div>
    );
};
