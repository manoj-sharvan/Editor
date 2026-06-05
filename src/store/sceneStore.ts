import { create } from 'zustand';
import type { Project, Layer, Line, Area, Item, Hole, ExternalArea, Structure, ProjectTool, Vertex, CustomLight, Group } from '../core/models/Scene';
import type { GroupChild } from '../core/models/Group';
import type { MaterialConfig } from '../core/models/Item';
import type { HoleMaterialConfig } from '../core/models/Hole';
import { wallEngine } from '../core/engine/wallEngine';
import { areaEngine } from '../core/engine/areaEngine';
import { holeEngine } from '../core/engine/holeEngine';
import { itemEngine } from '../core/engine/itemEngine';
import { structureEngine } from '../core/engine/structureEngine';
import { historyStore } from './historyStore';
import { v4 as uuid } from 'uuid';
import { generateStressTestFloor } from '../core/utils/stressTest';
import { UnitConverter } from '../core/utils/unitConversion';
import { sanitizeHoles } from '../core/geometry/wallGeometry';
import { stableId } from '../core/geometry/areaBuilder';
import { useUIStore } from './uiStore';
import { useNotificationStore } from './notificationStore';
import { MSG_NOT_ENOUGH_SPACE } from '../core/constants/uiConstants';

// ─────────────────────────────────────────────────────────────────────────────
// NOTE: computeJoins has been EVICTED from the main thread.
// It now lives exclusively in the Web Worker (editor.worker.ts).
// The main thread does NOT hold or compute joins — this eliminates
// the O(N²) synchronous geometry calculation from the UI thread.
// ─────────────────────────────────────────────────────────────────────────────

interface SceneStore {
    project: Project;
    past: Project[];
    future: Project[];
    activeLayer: Layer;

    mutate: (fn: (layer: Layer) => void, saveHistory?: boolean) => void;
    undo: () => void;
    redo: () => void;

    setActiveLayer: (id: string) => void;
    addLayer: (name?: string) => void;
    deleteLayer: (id: string) => void;
    duplicateLayer: (id: string) => void;
    updateLayer: (id: string, updates: Partial<Pick<Layer, 'name' | 'altitude' | 'visible' | 'locked' | 'color' | 'opacity'>>) => void;
    updateLayerOrder: (layerId: string, newOrder: number) => void;
    addBasement: (sourceLayerId: string, basementHeight: number) => void;
    updateBasement: (sourceLayerId: string, basementHeight: number) => void;
    toggleShowAllFloors: () => void;

    addWall: (startId: string, endId: string, opts?: Partial<Line>) => void;
    addWallSmart: (startId: string, endId: string, opts?: Partial<Line>) => void;
    updateWall: (id: string, updates: Partial<Line>) => void;
    changeWallAlignment: (id: string, alignment: 'center' | 'left' | 'right') => void;
    deleteWall: (id: string) => void;
    splitWall: (id: string) => void;
    toggleWallVisibility: (id: string) => void;

    addArea: (vertexIds: string[], type: Area['properties']['type'], label?: string) => void;
    updateArea: (id: string, updates: Partial<Area>) => void;
    deleteArea: (id: string) => void;
    copyArea: (id: string) => void;
    recomputeAreas: () => void;

    addExternalArea: (vertexIds: string[], properties?: Partial<ExternalArea['properties']>) => void;
    updateExternalArea: (id: string, updates: Partial<ExternalArea>) => void;
    deleteExternalArea: (id: string) => void;
    moveExternalArea: (id: string, dx: number, dy: number) => void;
    copyExternalArea: (id: string) => void;
    lockExternalArea: (id: string) => void;

    addHole: (wallId: string, hole: Omit<Hole, 'id'>) => void;
    updateHole: (id: string, updates: Partial<Hole>) => void;
    updateHoleMaterialOverride: (holeId: string, meshName: string, config: Partial<HoleMaterialConfig>) => void;
    deleteHole: (wallId: string, holeId: string) => void;
    copyHole: (id: string) => void;
    lockHole: (id: string) => void;
    flipHoleHorizontal: (id: string) => void;
    flipHoleVertical: (id: string) => void;
    centerHole: (id: string) => void;
    setMainDoor: (id: string, value: boolean) => void;

    addItem: (item: Omit<Item, 'id'>) => void;
    updateItem: (id: string, updates: Partial<Item>) => void;
    deleteItem: (id: string) => void;
    updateMaterialOverride: (itemId: string, meshName: string, config: Partial<MaterialConfig>) => void;
    copyItem: (id: string) => void;
    mirrorItem: (id: string) => void;
    advancedMirrorEntity: (id: string, entityType: 'item' | 'structure', direction: 'Right' | 'Left' | 'Top' | 'Bottom', distance: number, count: number) => void;
    flipItemHorizontal: (id: string) => void;
    flipItemVertical: (id: string) => void;
    lockItem: (id: string) => void;

    addStructure: (structure: Omit<Structure, 'id'>) => void;
    updateStructure: (id: string, updates: Partial<Structure>) => void;
    deleteStructure: (id: string) => void;
    copyStructure: (id: string) => void;
    flipStructureHorizontal: (id: string) => void;
    flipStructureVertical: (id: string) => void;
    lockStructure: (id: string) => void;

    createGroup: (children: Array<{ id: string; type: 'item' | 'structure' | 'group' }>) => string | undefined;
    ungroupGroup: (groupId: string) => void;
    moveGroup: (groupId: string, x: number, y: number) => void;
    moveGroupAlt: (groupId: string, altitude: number) => void;
    rotateGroup: (groupId: string, rotation: number) => void;
    deleteGroup: (groupId: string) => void;
    lockGroup: (groupId: string) => void;
    copyGroup: (groupId: string) => void;
    updateGroup: (groupId: string, updates: Partial<Group>) => void;

    addCustomLight: (light: Omit<CustomLight, 'id'>) => void;
    updateCustomLight: (id: string, updates: Partial<CustomLight>) => void;
    deleteCustomLight: (id: string) => void;

    moveVertex: (id: string, x: number, y: number, silent?: boolean) => void;
    moveVertices: (moves: Array<{ id: string; x: number; y: number }>, silent?: boolean) => void;
    importProject: (project: Project) => void;
    setToolData: (toolData: ProjectTool) => void;

    // Transient cached adjacency map for 3D lines (avoids O(N^2) hook loops)
    getConnectedWalls: (vIds: string[]) => Record<string, Line>;
    setDirectionAngle: (angle: number) => void;
}

// Global cache for O(1) lookups during React renders
let adjacencyCache: { wallsRef: Record<string, Line>, map: Map<string, Record<string, Line>> } | null = null;

const createInitialFloor = (): Layer => ({
    id: uuid(),
    name: 'Ground Floor',
    altitude: 0,
    visible: true,
    locked: false,
    color: '#00d4ff',
    vertices: {},
    lines: {},
    areas: {},
    items: {},
    holes: {},
    order: 0,
    opacity: 1,
    externalAreas: {},
    structures: {},
    customLights: {},
});

const USE_STRESS_TEST = false;
const initialFloor = USE_STRESS_TEST ? generateStressTestFloor(5000) : createInitialFloor();
const EDITORVERSION = import.meta.env.VITE_EDITOR_VERSION || '2.0.0';
const initialProject: Project = {
    id: uuid(),
    name: 'New Project',
    unit: 'mm',
    selectedLayer: initialFloor.id,
    layers: { [initialFloor.id]: initialFloor },
    directionangle: 0,
    version: EDITORVERSION,
};

const cloneWallStructureOnly = (source: Layer): Pick<Layer, 'vertices' | 'lines' | 'areas' | 'items' | 'holes' | 'externalAreas' | 'structures' | 'customLights' | 'groups' | 'opacity' | 'visible' | 'locked' | 'color'> => {
    const vertexIdMap: Record<string, string> = {};
    const vertices: Record<string, Vertex> = {};
    for (const [oldId, vertex] of Object.entries(source.vertices)) {
        const nid = uuid();
        vertexIdMap[oldId] = nid;
        vertices[nid] = JSON.parse(JSON.stringify({ ...vertex, id: nid }));
    }

    const lines: Record<string, Line> = {};
    for (const [, line] of Object.entries(source.lines)) {
        const nid = uuid();
        const clonedLine = JSON.parse(JSON.stringify(line));
        lines[nid] = {
            ...clonedLine,
            id: nid,
            vertices: clonedLine.vertices.map((v: string) => vertexIdMap[v] || v),
            holes: [],
        };
    }

    return {
        vertices,
        lines,
        areas: {},
        items: {},
        holes: {},
        externalAreas: {},
        structures: {},
        customLights: {},
        groups: {},
        opacity: source.opacity ?? 1,
        visible: true,
        locked: source.locked ?? false,
        color: '#6b7280',
    };
};

const isWallStructureEqual = (layerA: Layer, layerB: Layer): boolean => {
    const getWallKey = (line: Line, layer: Layer) => {
        const v1 = layer.vertices[line.vertices[0]];
        const v2 = layer.vertices[line.vertices[1]];
        if (!v1 || !v2) return '';
        const p1 = (v1.x < v2.x || (v1.x === v2.x && v1.y < v2.y)) ? v1 : v2;
        const p2 = p1 === v1 ? v2 : v1;
        const thickness = line.properties?.thickness?.length ?? 0;
        const alignment = line.properties?.alignment ?? 'center';
        return `${p1.x.toFixed(2)},${p1.y.toFixed(2)}->${p2.x.toFixed(2)},${p2.y.toFixed(2)}|${thickness}|${alignment}`;
    };

    const linesA = Object.values(layerA.lines || {});
    const linesB = Object.values(layerB.lines || {});

    const wallsA = new Set(linesA.map(l => getWallKey(l, layerA)).filter(Boolean));
    const wallsB = new Set(linesB.map(l => getWallKey(l, layerB)).filter(Boolean));

    if (wallsA.size !== wallsB.size) return false;
    for (const wall of wallsA) {
        if (!wallsB.has(wall)) return false;
    }
    return true;
};

export const useSceneStore = create<SceneStore>((set, get) => ({
    project: initialProject,
    past: [],
    future: [],
    activeLayer: initialFloor,

    mutate: (fn, saveHistory = true) => {
        set((state) => {
            const nextProject = { ...state.project, layers: { ...state.project.layers } };
            const floorId = nextProject.selectedLayer;

            // Snapshot the pre-mutation references for change tracking
            const prevFloor = nextProject.layers[floorId];
            const layer = {
                ...prevFloor,
                vertices: { ...prevFloor.vertices },
                lines: { ...prevFloor.lines },
                areas: { ...prevFloor.areas },
                externalAreas: { ...(prevFloor.externalAreas || {}) },
                items: { ...prevFloor.items },
                holes: { ...prevFloor.holes },
                structures: { ...(prevFloor.structures || {}) },
                customLights: { ...(prevFloor.customLights || {}) },
                groups: { ...(prevFloor.groups || {}) },
            };

            fn(layer);
            nextProject.layers[floorId] = layer;

            // NOTE: No computeJoins here — the worker handles geometry.
            const newState: Partial<SceneStore> = {
                project: nextProject,
                activeLayer: layer,
            };

            if (saveHistory) {
                newState.past = historyStore.push(state.past, state.project);
                newState.future = [];
            }
            return newState as SceneStore;
        });
    },

    undo: () => {
        const { past, project, future } = get();
        const res = historyStore.undo(past, project, future);
        if (res) {
            set({
                project: res.project,
                past: res.past,
                future: res.future,
                activeLayer: res.project.layers[res.project.selectedLayer],
            });
        }
    },

    redo: () => {
        const { past, project, future } = get();
        const res = historyStore.redo(past, project, future);
        if (res) {
            set({
                project: res.project,
                past: res.past,
                future: res.future,
                activeLayer: res.project.layers[res.project.selectedLayer],
            });
        }
    },

    setActiveLayer: (id) => {
        // Clear any active selection — the selected entity belongs to the
        // old floor and won't exist on the new one.  Without this, property
        // panels try to read stale IDs and can crash (e.g. the "fewer hooks"
        // error in StructurePropertiesSection).
        useUIStore.getState().clearSelection();
        set((state) => ({
            project: { ...state.project, selectedLayer: id },
            activeLayer: state.project.layers[id],
        }));
    },

    addLayer: (name) => {
        useUIStore.getState().clearSelection();
        const id = uuid();
        const layerCount = Object.keys(get().project.layers).length;
        const defaultWallHeight = useUIStore.getState().defaultWallHeight;

        const newFloor: Layer = {
            id,
            name: name ?? `Floor ${layerCount + 1}`,
            altitude: layerCount * defaultWallHeight,
            visible: true,
            locked: false,
            color: layerCount === 1 ? '#ffd93d' : layerCount === 2 ? '#ff6b6b' : '#a78bfa',
            vertices: {},
            lines: {},
            areas: {},
            items: {},
            holes: {},
            order: layerCount,
            opacity: 1,
            externalAreas: {},
            structures: {},
            customLights: {},
        };

        set((s) => {
            const p = { ...s.project, layers: { ...s.project.layers, [id]: newFloor } };
            p.selectedLayer = id;
            return {
                project: p,
                activeLayer: newFloor,
                past: historyStore.push(s.past, s.project),
                future: [],
            };
        });
    },

    deleteLayer: (id) => {
        useUIStore.getState().clearSelection();
        set((state) => {
            const layerIds = Object.keys(state.project.layers);
            if (layerIds.length <= 1) return state; // prevent deleting last layer

            const nextLayers = { ...state.project.layers };
            delete nextLayers[id];

            // Reorder remaining layers sequentially and recalc altitudes
            const defaultWallHeight = useUIStore.getState().defaultWallHeight;
            const sorted = Object.values(nextLayers).sort((a, b) => {
                if (a.isBasement) return -1;
                if (b.isBasement) return 1;
                return (a.order ?? 0) - (b.order ?? 0);
            });
            const basement = sorted.find(l => l.isBasement);
            const basementHeight = basement?.basementHeight ?? 0;
            let normalFloorCount = 0;
            sorted.forEach((l, i) => {
                if (l.isBasement) {
                    nextLayers[l.id] = { ...l, order: i, altitude: 0 };
                } else {
                    const altitude = basement
                        ? basementHeight + normalFloorCount * defaultWallHeight
                        : normalFloorCount * defaultWallHeight;
                    nextLayers[l.id] = { ...l, order: i, altitude };
                    normalFloorCount++;
                }
            });

            const nextSelected = id === state.project.selectedLayer
                ? sorted[0].id
                : state.project.selectedLayer;

            const nextProject = { ...state.project, layers: nextLayers, selectedLayer: nextSelected };
            return {
                project: nextProject,
                activeLayer: nextProject.layers[nextSelected],
                past: historyStore.push(state.past, state.project),
                future: [],
            };
        });
    },

    duplicateLayer: (id) => {
        useUIStore.getState().clearSelection();
        set((state) => {
            const source = state.project.layers[id];
            if (!source || source.isBasement) return state;

            const newId = uuid();
            // Deep clone and remap all IDs
            const cloned: Layer = JSON.parse(JSON.stringify(source));
            cloned.id = newId;
            cloned.name = `${source.name} Copy`;

            const maxOrder = Math.max(...Object.values(state.project.layers).map(l => l.order ?? 0));
            const defaultWallHeight = useUIStore.getState().defaultWallHeight;
            cloned.order = maxOrder + 1;
            cloned.altitude = cloned.order * defaultWallHeight;

            // Regenerate ids on per-surface customShapes so the clone never
            // shares shape ids with the Selected Floor.
            const remapShapes = <T extends { id: string } | undefined>(arr?: T[]): T[] | undefined =>
                arr ? arr.map(s => (s ? { ...(s as object), id: uuid() } as T : s)) : arr;

            // Build maps for all entities
            const vertexIdMap: Record<string, string> = {};
            const newVertices: Record<string, Vertex> = {};
            for (const [oldId, vertex] of Object.entries(cloned.vertices)) {
                const nid = uuid();
                vertexIdMap[oldId] = nid;
                newVertices[nid] = { ...vertex, id: nid };
            }
            cloned.vertices = newVertices;

            const holeIdMap: Record<string, string> = {};
            for (const oldId of Object.keys(cloned.holes)) {
                holeIdMap[oldId] = uuid();
            }

            const lineIdMap: Record<string, string> = {};
            const newLines: Record<string, Line> = {};
            for (const [oldId, line] of Object.entries(cloned.lines)) {
                const nid = uuid();
                lineIdMap[oldId] = nid;
                newLines[nid] = {
                    ...line,
                    id: nid,
                    vertices: line.vertices.map((v: string) => vertexIdMap[v] || v),
                    holes: (line.holes as string[] || []).map((h: string) => holeIdMap[h] || h),
                    inner_properties: line.inner_properties ? {
                        ...line.inner_properties,
                        customShapes: remapShapes(line.inner_properties.customShapes),
                    } : line.inner_properties,
                    outer_properties: line.outer_properties ? {
                        ...line.outer_properties,
                        customShapes: remapShapes(line.outer_properties.customShapes),
                    } : line.outer_properties,
                };
            }
            cloned.lines = newLines;

            const newHoles: Record<string, Hole> = {};
            for (const [oldId, hole] of Object.entries(cloned.holes)) {
                const nid = holeIdMap[oldId];
                newHoles[nid] = {
                    ...hole,
                    id: nid,
                    line: lineIdMap[hole.line] || hole.line,
                };
            }
            cloned.holes = newHoles;

            const newAreas: Record<string, Area> = {};
            for (const [oldId, area] of Object.entries(cloned.areas)) {
                const mappedVertices = area.vertices.map((v: string) => vertexIdMap[v] || v);
                const nid = oldId.startsWith('auto_') ? stableId(mappedVertices) : uuid();
                newAreas[nid] = {
                    ...area,
                    id: nid,
                    vertices: mappedVertices,
                    floor_properties: area.floor_properties ? {
                        ...area.floor_properties,
                        customShapes: remapShapes(area.floor_properties.customShapes),
                    } : area.floor_properties,
                    ceiling_properties: area.ceiling_properties ? {
                        ...area.ceiling_properties,
                        customShapes: remapShapes(area.ceiling_properties.customShapes),
                    } : area.ceiling_properties,
                };
            }
            cloned.areas = newAreas;

            const newItems: Record<string, Item> = {};
            for (const [, item] of Object.entries(cloned.items)) {
                const nid = uuid();
                newItems[nid] = { ...item, id: nid };
            }
            cloned.items = newItems;

            const newStructures: Record<string, Structure> = {};
            for (const [, structure] of Object.entries(cloned.structures || {})) {
                const nid = uuid();
                // `structure` is already a deep clone (JSON.parse(JSON.stringify(source)) at top),
                // so `properties` (incl. stair flights, slope, drop_height, pattern_type) and
                // `materials` are independent copies. We still rebuild the outer object and
                // regenerate nested ids (parentId, stair flight ids) so the clone shares no
                // identifiers with the source structure.
                const newStruct: Structure = { ...structure, id: nid };
                if (newStruct.parentId && lineIdMap[newStruct.parentId]) {
                    newStruct.parentId = lineIdMap[newStruct.parentId];
                }
                if (newStruct.properties?.stair?.flights?.length) {
                    newStruct.properties = {
                        ...newStruct.properties,
                        stair: {
                            ...newStruct.properties.stair,
                            flights: newStruct.properties.stair.flights.map(f => ({ ...f, id: uuid() })),
                        },
                    };
                }
                newStructures[nid] = newStruct;
            }
            cloned.structures = newStructures;

            const newExternalAreas: Record<string, ExternalArea> = {};
            for (const [, extArea] of Object.entries(cloned.externalAreas || {})) {
                // Locked externalAreas (e.g. the Site Area boundary) belong to the
                // building and must not be duplicated onto every floor.
                if ((extArea as ExternalArea).isLock) continue;
                const nid = uuid();
                newExternalAreas[nid] = {
                    ...extArea,
                    id: nid,
                    vertices: (extArea.vertices || []).map((v: string) => vertexIdMap[v] || v),
                };
            }
            cloned.externalAreas = newExternalAreas;

            // Remap customLights so the clone has its own unique IDs.
            const newCustomLights: Record<string, CustomLight> = {};
            for (const [, light] of Object.entries(cloned.customLights || {})) {
                const nid = uuid();
                newCustomLights[nid] = { ...light, id: nid };
            }
            cloned.customLights = newCustomLights;

            const nextProject = {
                ...state.project,
                layers: { ...state.project.layers, [newId]: cloned },
                selectedLayer: newId,
            };

            return {
                project: nextProject,
                activeLayer: cloned,
                past: historyStore.push(state.past, state.project),
                future: [],
            };
        });
    },

    updateLayer: (id, updates) => {
        set((state) => {
            const layer = state.project.layers[id];
            if (!layer) return state;

            const nextLayers = { ...state.project.layers };
            const updated = { ...layer, ...updates };
            nextLayers[id] = updated;

            if (updates.altitude !== undefined) {
                const oldAltitude = layer.altitude ?? 0;
                const delta = updates.altitude - oldAltitude;
                if (delta !== 0) {
                    const targetOrder = layer.order ?? 0;
                    for (const [key, l] of Object.entries(nextLayers)) {
                        if (key !== id && (l.order ?? 0) > targetOrder) {
                            nextLayers[key] = {
                                ...l,
                                altitude: (l.altitude ?? 0) + delta,
                            };
                        }
                    }
                }
            }

            const nextProject = { ...state.project, layers: nextLayers };
            return {
                project: nextProject,
                activeLayer: id === state.project.selectedLayer ? nextLayers[id] : state.activeLayer,
                past: historyStore.push(state.past, state.project),
                future: [],
            };
        });
    },

    updateLayerOrder: (layerId, newOrder) => {
        set((state) => {
            const sorted = Object.values(state.project.layers).sort((a, b) => {
                if (a.isBasement) return -1;
                if (b.isBasement) return 1;
                return (a.order ?? 0) - (b.order ?? 0);
            });
            const oldIndex = sorted.findIndex(l => l.id === layerId);
            if (oldIndex === -1) return state;

            // Prevent reordering the basement itself
            if (sorted[oldIndex].isBasement) return state;

            // Prevent placing any floor above the basement
            const basementExists = sorted.some(l => l.isBasement);
            let targetOrder = newOrder;
            if (basementExists && targetOrder === 0) {
                targetOrder = 1;
            }

            if (targetOrder === oldIndex) return state;

            const reordered = [...sorted];
            const [moved] = reordered.splice(oldIndex, 1);
            reordered.splice(targetOrder, 0, moved);

            const nextLayers: Record<string, Layer> = {};
            const defaultWallHeight = useUIStore.getState().defaultWallHeight;
            const basement = reordered.find(l => l.isBasement);
            const basementHeight = basement?.basementHeight ?? 0;
            let normalFloorCount = 0;
            reordered.forEach((l, i) => {
                if (l.isBasement) {
                    nextLayers[l.id] = { ...l, order: i, altitude: 0 };
                } else {
                    const altitude = basement
                        ? basementHeight + normalFloorCount * defaultWallHeight
                        : normalFloorCount * defaultWallHeight;
                    nextLayers[l.id] = { ...l, order: i, altitude };
                    normalFloorCount++;
                }
            });

            const nextProject = { ...state.project, layers: nextLayers };
            return {
                project: nextProject,
                activeLayer: nextProject.layers[state.project.selectedLayer],
                past: historyStore.push(state.past, state.project),
                future: [],
            };
        });
    },

    addBasement: (sourceLayerId, basementHeight) => {
        useUIStore.getState().clearSelection();
        set((state) => {
            const sourceLayer = state.project.layers[sourceLayerId];
            if (!sourceLayer || sourceLayer.isBasement) return state;

            const hasLinesOrAreas = Object.keys(sourceLayer.lines || {}).length > 0 || Object.keys(sourceLayer.areas || {}).length > 0;
            if (!hasLinesOrAreas) return state;

            // Check if basement already exists
            const basementExists = Object.values(state.project.layers).some(l => l.isBasement);
            if (basementExists) return state;

            const newId = uuid();
            const clonedWallOnly = cloneWallStructureOnly(sourceLayer);
            for (const lineId in clonedWallOnly.lines) {
                const line = clonedWallOnly.lines[lineId];
                if (line.properties) {
                    line.properties.height = { length: basementHeight };
                    if ('customHeight' in line.properties) {
                        delete line.properties.customHeight;
                    }
                }
            }
            const newBasement: Layer = {
                ...clonedWallOnly,
                id: newId,
                name: 'Basement',
                isBasement: true,
                basementSourceLayerId: sourceLayerId,
                basementHeight: basementHeight,
                order: 0,
                altitude: 0,
            };

            const nextLayers: Record<string, Layer> = {};
            const sorted = Object.values(state.project.layers).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            
            // Basement goes first at order 0
            nextLayers[newId] = newBasement;
            
            const defaultWallHeight = useUIStore.getState().defaultWallHeight;
            sorted.forEach((l, i) => {
                nextLayers[l.id] = { ...l, order: i + 1, altitude: basementHeight + i * defaultWallHeight };
            });

            areaEngine.recomputeAreas(newBasement, nextLayers);

            const nextProject = {
                ...state.project,
                layers: nextLayers,
                selectedLayer: newId,
            };

            return {
                project: nextProject,
                activeLayer: newBasement,
                past: historyStore.push(state.past, state.project),
                future: [],
            };
        });
    },

    updateBasement: (sourceLayerId, basementHeight) => {
        useUIStore.getState().clearSelection();
        set((state) => {
            const sourceLayer = state.project.layers[sourceLayerId];
            if (!sourceLayer || sourceLayer.isBasement) return state;

            const hasLinesOrAreas = Object.keys(sourceLayer.lines || {}).length > 0 || Object.keys(sourceLayer.areas || {}).length > 0;
            if (!hasLinesOrAreas) return state;

            // Find the basement layer
            const basementLayer = Object.values(state.project.layers).find(l => l.isBasement);
            if (!basementLayer) return state;

            // Prevent updating if the selected floor is already the source of this basement AND height is the same AND there are no wall changes
            if (basementLayer.basementSourceLayerId === sourceLayerId && basementLayer.basementHeight === basementHeight && isWallStructureEqual(sourceLayer, basementLayer)) return state;

            const sourceVertices = Object.values(sourceLayer.vertices);
            const existingVertices = Object.values(basementLayer.vertices);

            const vertexIdMap: Record<string, string> = {};
            const newVertices: Record<string, Vertex> = {};

            for (const sv of sourceVertices) {
                const match = existingVertices.find(ev => Math.hypot(ev.x - sv.x, ev.y - sv.y) < 5.0);
                if (match) {
                    vertexIdMap[sv.id] = match.id;
                    newVertices[match.id] = { ...match, x: sv.x, y: sv.y };
                } else {
                    const nid = uuid();
                    vertexIdMap[sv.id] = nid;
                    newVertices[nid] = { ...sv, id: nid };
                }
            }

            const sourceLines = Object.values(sourceLayer.lines);
            const existingLines = Object.values(basementLayer.lines);

            const newLines: Record<string, Line> = {};
            const preservedHoleIds = new Set<string>();

            for (const sl of sourceLines) {
                const sv0 = sl.vertices[0];
                const sv1 = sl.vertices[1];
                const bv0 = vertexIdMap[sv0];
                const bv1 = vertexIdMap[sv1];

                if (!bv0 || !bv1) continue;

                const match = existingLines.find(el =>
                    (el.vertices[0] === bv0 && el.vertices[1] === bv1) ||
                    (el.vertices[0] === bv1 && el.vertices[1] === bv0)
                );

                if (match) {
                    const sameOrder = (match.vertices[0] === bv0 && match.vertices[1] === bv1);
                    newLines[match.id] = {
                        ...JSON.parse(JSON.stringify(sl)),
                        id: match.id,
                        vertices: sameOrder ? [bv0, bv1] : [bv1, bv0],
                        holes: match.holes || [],
                    };
                    if (match.holes) {
                        for (const hid of match.holes) {
                            preservedHoleIds.add(hid);
                        }
                    }
                } else {
                    const nid = uuid();
                    newLines[nid] = {
                        ...JSON.parse(JSON.stringify(sl)),
                        id: nid,
                        vertices: [bv0, bv1],
                        holes: [],
                    };
                }
            }

            const newHoles: Record<string, Hole> = {};
            for (const hid of preservedHoleIds) {
                const hole = basementLayer.holes[hid];
                if (hole) {
                    newHoles[hid] = hole;
                }
            }

            for (const lineId in newLines) {
                const line = newLines[lineId];
                if (line.properties) {
                    line.properties.height = { length: basementHeight };
                    if ('customHeight' in line.properties) {
                        delete line.properties.customHeight;
                    }
                }
            }

            const updatedAreas: Record<string, Area> = {};
            for (const [areaId, area] of Object.entries(basementLayer.areas || {})) {
                updatedAreas[areaId] = {
                    ...area,
                    properties: {
                        ...area.properties,
                        height: { length: basementHeight }
                    },
                    ceiling_properties: {
                        ...area.ceiling_properties,
                        height: basementHeight
                    }
                };
            }

            const updatedBasement: Layer = {
                ...basementLayer,
                vertices: newVertices,
                lines: newLines,
                holes: newHoles,
                areas: updatedAreas,
                basementSourceLayerId: sourceLayerId,
                basementHeight: basementHeight,
            };

            const nextLayers = {
                ...state.project.layers,
                [basementLayer.id]: updatedBasement,
            };

            // Adjust other layers' altitudes based on the delta basement height
            const oldBasementHeight = basementLayer.basementHeight ?? 0;
            const deltaHeight = basementHeight - oldBasementHeight;

            if (deltaHeight !== 0) {
                for (const [key, l] of Object.entries(nextLayers)) {
                    if (key !== basementLayer.id) {
                        nextLayers[key] = {
                            ...l,
                            altitude: (l.altitude ?? 0) + deltaHeight,
                        };
                    }
                }
            }

            areaEngine.recomputeAreas(updatedBasement, nextLayers);

            const nextProject = {
                ...state.project,
                layers: nextLayers,
                selectedLayer: basementLayer.id,
            };

            return {
                project: nextProject,
                activeLayer: updatedBasement,
                past: historyStore.push(state.past, state.project),
                future: [],
            };
        });
    },

    toggleShowAllFloors: () => {
        set((state) => ({
            project: { ...state.project, showAllFloors: !state.project.showAllFloors },
        }));
    },

    addWall: (sid, eid, opts) => get().mutate((f) => wallEngine.addWall(f, sid, eid, opts)),
    addWallSmart: (sid, eid, opts) => get().mutate((f) => wallEngine.addWallSmart(f, sid, eid, opts)),
    updateWall: (id, updates) => get().mutate((f) => wallEngine.updateWall(f, id, updates)),
    changeWallAlignment: (id, alignment) => get().mutate((f) => wallEngine.changeAlignment(f, id, alignment)),
    deleteWall: (id) => get().mutate((f) => wallEngine.deleteWall(f, id)),
    splitWall: (id) => get().mutate((f) => wallEngine.splitWall(f, id)),
    toggleWallVisibility: (id) => get().mutate((f) => {
        const wall = f.lines[id];
        if (wall) wallEngine.updateWall(f, id, { visible: !wall.visible });
    }),

    addArea: (vids, type, label) => get().mutate((f) => areaEngine.addArea(f, vids, type, label)),
    updateArea: (id, updates) => get().mutate((f) => areaEngine.updateArea(f, id, updates)),
    deleteArea: (id) => get().mutate((f) => areaEngine.deleteArea(f, id)),
    copyArea: (id) => get().mutate((f) => areaEngine.copyArea(f, id)),
    recomputeAreas: () => get().mutate((f) => areaEngine.recomputeAreas(f, get().project.layers), false),

    addExternalArea: (vids, props) => get().mutate((f) => areaEngine.addExternalArea(f, vids, props)),
    updateExternalArea: (id, updates) => get().mutate((f) => areaEngine.updateExternalArea(f, id, updates)),
    deleteExternalArea: (id) => get().mutate((f) => areaEngine.deleteExternalArea(f, id)),
    moveExternalArea: (id, dx, dy) => get().mutate((f) => areaEngine.moveExternalArea(f, id, dx, dy)),
    copyExternalArea: (id) => get().mutate((f) => areaEngine.copyExternalArea(f, id)),
    lockExternalArea: (id) => get().mutate((f) => {
        if (!f.externalAreas) return;
        const area = f.externalAreas[id];
        if (area) areaEngine.updateExternalArea(f, id, { isLock: !area.isLock });
    }),

    addHole: (wid, hole) => get().mutate((f) => holeEngine.addHole(f, wid, hole)),
    updateHole: (id, updates) => get().mutate((f) => holeEngine.updateHole(f, id, updates)),
    updateHoleMaterialOverride: (holeId, meshName, config) =>
        get().mutate((f) => holeEngine.updateMaterialOverride(f, holeId, meshName, config)),
    deleteHole: (wid, hid) => get().mutate((f) => holeEngine.deleteHole(f, wid, hid)),
    copyHole: (id) => get().mutate((f) => {
        const result = holeEngine.copyHole(f, id);
        if (result === null) {
            // Deferred so the toast fires after mutate() completes its synchronous set()
            setTimeout(() => {
                useNotificationStore.getState().showNotification(
                    MSG_NOT_ENOUGH_SPACE('wall'), 'warning', 4000
                );
            }, 0);
        }
    }),
    lockHole: (id) => get().mutate((f) => {
        const hole = f.holes[id];
        if (hole) holeEngine.updateHole(f, id, { isLock: !hole.isLock });
    }),
    flipHoleHorizontal: (id) => get().mutate((f) => {
        const hole = f.holes[id];
        if (hole) holeEngine.updateHole(f, id, { flipX: !hole.flipX });
    }),
    flipHoleVertical: (id) => get().mutate((f) => {
        const hole = f.holes[id];
        if (hole) holeEngine.updateHole(f, id, { flipZ: !hole.flipZ });
    }),
    centerHole: (id) => get().mutate((f) => {
        const hole = f.holes[id];
        if (!hole) return;
        const wall = f.lines[hole.line];
        if (!wall) return;
        const va = f.vertices[wall.vertices[0]];
        const vb = f.vertices[wall.vertices[1]];
        if (!va || !vb) return;
        const wallLen = Math.sqrt((vb.x - va.x) ** 2 + (vb.y - va.y) ** 2);
        holeEngine.updateHole(f, id, { offset: wallLen / 2 });
    }),
    setMainDoor: (id, value) => get().mutate((f) => {
        if (value) {
            // Clear is_maindoor from all other holes in the current floor
            for (const holeId of Object.keys(f.holes)) {
                if (holeId !== id && f.holes[holeId].is_maindoor) {
                    holeEngine.updateHole(f, holeId, { is_maindoor: false });
                }
            }
        }
        holeEngine.updateHole(f, id, { is_maindoor: value });
    }),

    addItem: (item) => get().mutate((f) => itemEngine.addItem(f, item)),
    updateItem: (id, updates) => get().mutate((f) => itemEngine.updateItem(f, id, updates)),
    deleteItem: (id) => get().mutate((f) => itemEngine.deleteItem(f, id)),
    updateMaterialOverride: (itemId, meshName, config) =>
        get().mutate((f) => itemEngine.updateMaterialOverride(f, itemId, meshName, config)),
    copyItem: (id) => get().mutate((f) => itemEngine.copyItem(f, id)),
    mirrorItem: (id) => get().mutate((f) => itemEngine.mirrorItem(f, id)),
    advancedMirrorEntity: (id, entityType, direction, distance, count) => get().mutate((f) => {
        if (entityType === 'item') {
            itemEngine.advancedMirrorItem(f, id, direction, distance, count);
        } else if (entityType === 'structure') {
            structureEngine.advancedMirrorStructure(f, id, direction, distance, count);
        }
    }),
    flipItemHorizontal: (id) => get().mutate((f) => {
        const item = f.items[id];
        if (item) itemEngine.updateItem(f, id, { flipX: !item.flipX });
    }),
    flipItemVertical: (id) => get().mutate((f) => {
        const item = f.items[id];
        if (item) itemEngine.updateItem(f, id, { flipZ: !item.flipZ });
    }),
    lockItem: (id) => get().mutate((f) => {
        const item = f.items[id];
        if (item) itemEngine.updateItem(f, id, { isLock: !item.isLock });
    }),

    addStructure: (structure) => get().mutate((f) => structureEngine.addStructure(f, structure)),
    updateStructure: (id, updates) => get().mutate((f) => structureEngine.updateStructure(f, id, updates)),
    deleteStructure: (id) => get().mutate((f) => structureEngine.deleteStructure(f, id)),
    copyStructure: (id) => get().mutate((f) => structureEngine.copyStructure(f, id)),
    flipStructureHorizontal: (id) => get().mutate((f) => {
        const s = f.structures[id];
        if (s) structureEngine.updateStructure(f, id, { flipX: !s.flipX });
    }),
    flipStructureVertical: (id) => get().mutate((f) => {
        const s = f.structures[id];
        if (s) structureEngine.updateStructure(f, id, { flipZ: !s.flipZ });
    }),
    lockStructure: (id) => get().mutate((f) => {
        const s = f.structures[id];
        if (s) structureEngine.updateStructure(f, id, { isLock: !s.isLock });
    }),

    // ── Group operations ─────────────────────────────────────────────────
    createGroup: (children) => {
        let newGroupId: string | undefined = undefined;
        get().mutate((f) => {
            if (!f.groups) f.groups = {};
            const groupId = uuid();
            let sumX = 0, sumY = 0, sumAlt = 0, count = 0;
            const childEntries: GroupChild[] = [];

            const processChild = (cId: string, cType: string) => {
                if (cType === 'group') {
                    const subGroup = f.groups?.[cId];
                    if (subGroup) {
                        for (const subChild of subGroup.children) {
                            processChild(subChild.id, subChild.type);
                        }
                        if (f.groups) delete f.groups[cId];
                    }
                } else if (cType === 'item') {
                    const item = f.items[cId];
                    if (item) {
                        sumX += item.x;
                        sumY += item.y;
                        sumAlt += item.properties?.altitude?.length ?? 0;
                        count++;
                        childEntries.push({ id: cId, type: 'item', offsetX: 0, offsetY: 0, originalRotation: item.rotation || 0 });
                    }
                } else if (cType === 'structure') {
                    const s = f.structures[cId];
                    if (s) {
                        sumX += s.x;
                        sumY += s.y;
                        sumAlt += s.properties?.altitude?.length ?? 0;
                        count++;
                        childEntries.push({ id: cId, type: 'structure', offsetX: 0, offsetY: 0, originalRotation: s.rotation || 0 });
                    }
                }
            };

            for (const c of children) {
                processChild(c.id, c.type);
            }

            if (count < 2) return;
            newGroupId = groupId;
            const cx = sumX / count;
            const cy = sumY / count;
            const averageAlt = sumAlt / count;
            // Compute offsets and bounding box (accounting for rotated child corners)
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const child of childEntries) {
                let ex = 0, ey = 0, hw = 500, hd = 300, rot = 0;
                if (child.type === 'item') {
                    const item = f.items[child.id];
                    if (!item) continue;
                    ex = item.x; ey = item.y;
                    hw = (item.properties?.width?.length ?? 1000) / 2;
                    hd = (item.properties?.depth?.length ?? 600) / 2;
                    rot = item.rotation || 0;
                    f.items[child.id] = { ...item, groupId };
                } else if (child.type === 'structure') {
                    const s = f.structures[child.id];
                    if (!s) continue;
                    ex = s.x; ey = s.y;
                    hw = (s.properties?.width?.length ?? 500) / 2;
                    hd = (s.properties?.depth?.length ?? 500) / 2;
                    rot = s.rotation || 0;
                    f.structures[child.id] = { ...s, groupId };
                }
                child.offsetX = ex - cx;
                child.offsetY = ey - cy;

                const cosC = Math.cos(rot);
                const sinC = Math.sin(rot);
                const localCorners = [
                    { lx: hw, ly: hd },
                    { lx: -hw, ly: hd },
                    { lx: -hw, ly: -hd },
                    { lx: hw, ly: -hd },
                ];
                for (const lc of localCorners) {
                    const rx = lc.lx * cosC - lc.ly * sinC;
                    const ry = lc.lx * sinC + lc.ly * cosC;
                    minX = Math.min(minX, child.offsetX + rx);
                    minY = Math.min(minY, child.offsetY + ry);
                    maxX = Math.max(maxX, child.offsetX + rx);
                    maxY = Math.max(maxY, child.offsetY + ry);
                }
            }
            f.groups[groupId] = {
                id: groupId, name: 'Group', type: 'group', visible: true, selected: false,
                prototype: 'groups', x: cx, y: cy, rotation: 0, scaleX: 1, scaleY: 1,
                altitude: averageAlt,
                children: childEntries,
                boundingBox: { minX, minY, maxX, maxY },
            };
        });
        return newGroupId;
    },

    ungroupGroup: (groupId) => get().mutate((f) => {
        if (!f.groups) return;
        const group = f.groups[groupId];
        if (!group || group.isLock || group.isPredefined) return;
        for (const child of group.children) {
            if (child.type === 'item' && f.items[child.id]) {
                f.items[child.id] = { ...f.items[child.id], groupId: undefined };
            } else if (child.type === 'structure' && f.structures[child.id]) {
                f.structures[child.id] = { ...f.structures[child.id], groupId: undefined };
            }
        }
        delete f.groups[groupId];
    }),

    moveGroup: (groupId, x, y) => get().mutate((f) => {
        if (!f.groups) return;
        const group = f.groups[groupId];
        if (!group) return;
        const dx = x - group.x;
        const dy = y - group.y;
        for (const child of group.children) {
            if (child.type === 'item' && f.items[child.id]) {
                const item = f.items[child.id];
                f.items[child.id] = { ...item, x: item.x + dx, y: item.y + dy };
            } else if (child.type === 'structure' && f.structures[child.id]) {
                const s = f.structures[child.id];
                f.structures[child.id] = { ...s, x: s.x + dx, y: s.y + dy };
            }
        }
        f.groups[groupId] = { ...group, x, y };
    }, true),

    moveGroupAlt: (groupId, altitude) => get().mutate((f) => {
        if (!f.groups) return;
        const group = f.groups[groupId];
        if (!group) return;
        const currentAlt = group.altitude ?? 0;
        const dAlt = altitude - currentAlt;
        for (const child of group.children) {
            if (child.type === 'item' && f.items[child.id]) {
                const item = f.items[child.id];
                const newAlt = (item.properties?.altitude?.length ?? 0) + dAlt;
                f.items[child.id] = {
                    ...item,
                    properties: {
                        ...item.properties,
                        altitude: { ...item.properties?.altitude, length: newAlt }
                    }
                };
            } else if (child.type === 'structure' && f.structures[child.id]) {
                const s = f.structures[child.id];
                const newAlt = (s.properties?.altitude?.length ?? 0) + dAlt;
                f.structures[child.id] = {
                    ...s,
                    properties: {
                        ...s.properties,
                        altitude: { ...s.properties?.altitude, length: newAlt }
                    }
                };
            }
        }
        f.groups[groupId] = { ...group, altitude };
    }, true),

    rotateGroup: (groupId, rotation) => get().mutate((f) => {
        if (!f.groups) return;
        const group = f.groups[groupId];
        if (!group) return;
        const deltaRot = rotation - group.rotation;
        const cos = Math.cos(deltaRot);
        const sin = Math.sin(deltaRot);
        const newChildren = group.children.map(child => {
            const newOx = child.offsetX * cos - child.offsetY * sin;
            const newOy = child.offsetX * sin + child.offsetY * cos;
            const newX = group.x + newOx;
            const newY = group.y + newOy;
            const newRot = child.originalRotation + rotation;
            if (child.type === 'item' && f.items[child.id]) {
                f.items[child.id] = { ...f.items[child.id], x: newX, y: newY, rotation: newRot };
            } else if (child.type === 'structure' && f.structures[child.id]) {
                f.structures[child.id] = { ...f.structures[child.id], x: newX, y: newY, rotation: newRot };
            }
            return { ...child, offsetX: newOx, offsetY: newOy };
        });
        f.groups[groupId] = { ...group, rotation, children: newChildren };
    }, true),

    deleteGroup: (groupId) => get().mutate((f) => {
        if (!f.groups) return;
        const group = f.groups[groupId];
        if (!group) return;
        for (const child of group.children) {
            if (child.type === 'item') delete f.items[child.id];
            else if (child.type === 'structure') delete f.structures[child.id];
        }
        delete f.groups[groupId];
    }),

    lockGroup: (groupId) => get().mutate((f) => {
        if (!f.groups) return;
        const group = f.groups[groupId];
        if (group) f.groups[groupId] = { ...group, isLock: !group.isLock };
    }),

    copyGroup: (groupId) => get().mutate((f) => {
        if (!f.groups) return;
        const group = f.groups[groupId];
        if (!group) return;
        const newGroupId = uuid();
        const COPY_OFFSET = 200;
        const newChildren: GroupChild[] = [];
        for (const child of group.children) {
            const newChildId = uuid();
            if (child.type === 'item' && f.items[child.id]) {
                const item = f.items[child.id];
                f.items[newChildId] = { ...item, id: newChildId, x: item.x + COPY_OFFSET, y: item.y + COPY_OFFSET, groupId: newGroupId };
            } else if (child.type === 'structure' && f.structures[child.id]) {
                const s = f.structures[child.id];
                f.structures[newChildId] = { ...s, id: newChildId, x: s.x + COPY_OFFSET, y: s.y + COPY_OFFSET, groupId: newGroupId };
            }
            newChildren.push({ ...child, id: newChildId });
        }
        f.groups[newGroupId] = {
            ...group, id: newGroupId, x: group.x + COPY_OFFSET, y: group.y + COPY_OFFSET,
            children: newChildren, isLock: false,
        };
    }),

    updateGroup: (groupId, updates) => get().mutate((f) => {
        if (!f.groups) return;
        const group = f.groups[groupId];
        if (group) f.groups[groupId] = { ...group, ...updates };
    }),

    addCustomLight: (light) => get().mutate((f) => {
        const id = uuid();
        if (!f.customLights) f.customLights = {};
        f.customLights[id] = { ...light, id };
    }),
    updateCustomLight: (id, updates) => get().mutate((f) => {
        if (f.customLights?.[id]) {
            f.customLights[id] = { ...f.customLights[id], ...updates };
        }
    }),
    deleteCustomLight: (id) => get().mutate((f) => {
        if (f.customLights?.[id]) {
            delete f.customLights[id];
        }
    }),

    moveVertex: (id, x, y, silent = false) => {
        if (silent) {
            const state = get();
            const prevV = state.activeLayer.vertices[id];
            if (!prevV) return;
            const nextVertices = { ...state.activeLayer.vertices, [id]: { ...prevV, x, y } };
            // Silent move: no joins recompute on main thread. Worker handles it via PATCH_FLOOR.
            set({ activeLayer: { ...state.activeLayer, vertices: nextVertices } });
        } else {
            get().mutate((f) => {
                if (f.vertices[id]) {
                    // Replace the object (not mutate) so computeFloorDelta sees a new reference
                    f.vertices[id] = { ...f.vertices[id], x, y };
                }
            });
        }
    },

    moveVertices: (moves, silent = false) => {
        if (silent) {
            const state = get();
            const nextVertices = { ...state.activeLayer.vertices };
            for (const m of moves) {
                const prevV = nextVertices[m.id];
                if (prevV) nextVertices[m.id] = { ...prevV, x: m.x, y: m.y };
            }
            set({ activeLayer: { ...state.activeLayer, vertices: nextVertices } });
        } else {
            get().mutate((f) => {
                for (const m of moves) {
                    if (f.vertices[m.id]) {
                        // Replace the object (not mutate) so computeFloorDelta sees a new reference
                        f.vertices[m.id] = { ...f.vertices[m.id], x: m.x, y: m.y };
                    }
                }
            });
        }
    },

    importProject: (p: Project) => {
        // Convert CM → MM if needed
        UnitConverter.convertCmToMm(p);

        // Normalize materialType properties for legacy plans
        for (const layer of Object.values(p.layers)) {
            if (!layer.groups) layer.groups = {};
            // Repair any corrupted hole↔wall references
            sanitizeHoles(layer as Layer);

            // Normalize walls
            for (const wall of Object.values(layer.lines)) {
                if (!wall.properties) wall.properties = {} as any;
                if (!wall.properties.materialType) {
                    wall.properties.materialType = 'brick';
                }
            }

            // Normalize areas (rooms)
            for (const area of Object.values(layer.areas)) {
                if (!area.ceiling_properties) area.ceiling_properties = {} as any;
                if (!area.ceiling_properties.materialType) {
                    area.ceiling_properties.materialType = 'concrete';
                }
                if (!area.floor_properties) area.floor_properties = {} as any;
                if (!area.floor_properties.materialType) {
                    area.floor_properties.materialType = 'stone';
                }
            }
        }

        const floorId = p.selectedLayer || Object.keys(p.layers)[0];
        set({
            project: p,
            activeLayer: p.layers[floorId],
            past: [],
            future: []
        });
    },

    setToolData: (toolData: ProjectTool) => {
        const state = get();
        const layerId = state.project.selectedLayer;
        // Update the layer's Tool data directly in project.layers
        // without changing activeLayer reference (avoids triggering PATCH_FLOOR)
        set({
            project: {
                ...state.project,
                layers: {
                    ...state.project.layers,
                    [layerId]: {
                        ...state.project.layers[layerId],
                        tool: toolData
                    }
                }
            }
        });
    },

    getConnectedWalls: (vIds: string[]) => {
        const lines = get().activeLayer.lines;
        if (!adjacencyCache || adjacencyCache.wallsRef !== lines) {
            const map = new Map<string, Record<string, Line>>();
            for (const [id, w] of Object.entries(lines)) {
                for (const v of w.vertices) {
                    if (!map.has(v)) map.set(v, {});
                    map.get(v)![id] = w;
                }
            }
            adjacencyCache = { wallsRef: lines, map };
        }

        const relevant: Record<string, Line> = {};
        for (const v of vIds) {
            const connected = adjacencyCache.map.get(v);
            if (connected) {
                Object.assign(relevant, connected);
            }
        }
        return relevant;
    },
    setDirectionAngle: (angle: number) => {
        set((state) => ({
            project: { ...state.project, directionangle: angle },
            past: historyStore.push(state.past, state.project),
            future: [],
        }));
    },
}));
