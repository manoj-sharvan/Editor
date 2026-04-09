import { create } from 'zustand';
import type { Project, Layer, Line, Area, Item, Hole, ExternalArea, Structure, ProjectTool } from '../core/models/Scene';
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
    flipHoleHorizontal: (id: string) => void;
    flipHoleVertical: (id: string) => void;
    centerHole: (id: string) => void;

    addItem: (item: Omit<Item, 'id'>) => void;
    updateItem: (id: string, updates: Partial<Item>) => void;
    deleteItem: (id: string) => void;
    updateMaterialOverride: (itemId: string, meshName: string, config: Partial<MaterialConfig>) => void;
    copyItem: (id: string) => void;
    mirrorItem: (id: string) => void;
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

    moveVertex: (id: string, x: number, y: number, silent?: boolean) => void;
    moveVertices: (moves: Array<{ id: string; x: number; y: number }>, silent?: boolean) => void;
    importProject: (project: Project) => void;
    setToolData: (toolData: ProjectTool) => void;

    // Transient cached adjacency map for 3D lines (avoids O(N^2) hook loops)
    getConnectedWalls: (vIds: string[]) => Record<string, Line>;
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
});

const USE_STRESS_TEST = false;
const initialFloor = USE_STRESS_TEST ? generateStressTestFloor(5000) : createInitialFloor();

const initialProject: Project = {
    id: uuid(),
    name: 'New Project',
    unit: 'mm',
    selectedLayer: initialFloor.id,
    layers: { [initialFloor.id]: initialFloor },
    directionangle: 0,
    version: '1.0.0',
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
        set((state) => ({
            project: { ...state.project, selectedLayer: id },
            activeLayer: state.project.layers[id],
        }));
    },

    addLayer: (name) => {
        const id = uuid();
        const layerCount = Object.keys(get().project.layers).length;

        const newFloor: Layer = {
            id,
            name: name ?? `Floor ${layerCount + 1}`,
            altitude: layerCount * 300,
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
        set((state) => {
            const layerIds = Object.keys(state.project.layers);
            if (layerIds.length <= 1) return state; // prevent deleting last layer

            const nextLayers = { ...state.project.layers };
            delete nextLayers[id];

            // Reorder remaining layers sequentially and recalc altitudes
            const sorted = Object.values(nextLayers).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            sorted.forEach((l, i) => {
                nextLayers[l.id] = { ...l, order: i, altitude: i * 300 };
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
        set((state) => {
            const source = state.project.layers[id];
            if (!source) return state;

            const newId = uuid();
            // Deep clone and remap all IDs
            const cloned: Layer = JSON.parse(JSON.stringify(source));
            cloned.id = newId;
            cloned.name = `${source.name} Copy`;

            const maxOrder = Math.max(...Object.values(state.project.layers).map(l => l.order ?? 0));
            cloned.order = maxOrder + 1;
            cloned.altitude = cloned.order * 300;

            // Generate new IDs for all sub-entities to prevent collisions
            const remapRecord = <T extends { id: string }>(rec: Record<string, T>): Record<string, T> => {
                const result: Record<string, T> = {};
                const idMap: Record<string, string> = {};
                for (const [oldId, entity] of Object.entries(rec)) {
                    const nid = uuid();
                    idMap[oldId] = nid;
                    result[nid] = { ...entity, id: nid };
                }
                return result;
            };

            cloned.vertices = remapRecord(cloned.vertices);
            // Build vertex ID map for wall vertex references
            const vertexIdMap: Record<string, string> = {};
            const srcVertexIds = Object.keys(source.vertices);
            const clonedVertexIds = Object.keys(cloned.vertices);
            srcVertexIds.forEach((oldId, i) => { vertexIdMap[oldId] = clonedVertexIds[i]; });

            // Remap lines with updated vertex references
            const newLines: Record<string, Line> = {};
            for (const [, line] of Object.entries(source.lines)) {
                const nid = uuid();
                newLines[nid] = {
                    ...JSON.parse(JSON.stringify(line)),
                    id: nid,
                    vertices: line.vertices.map(v => vertexIdMap[v] || v),
                };
            }
            cloned.lines = newLines;

            // Build line ID map
            const lineIdMap: Record<string, string> = {};
            const srcLineIds = Object.keys(source.lines);
            const clonedLineIds = Object.keys(cloned.lines);
            srcLineIds.forEach((oldId, i) => { lineIdMap[oldId] = clonedLineIds[i]; });

            // Remap holes with updated line references
            const newHoles: Record<string, Hole> = {};
            for (const [, hole] of Object.entries(source.holes)) {
                const nid = uuid();
                newHoles[nid] = {
                    ...JSON.parse(JSON.stringify(hole)),
                    id: nid,
                    line: lineIdMap[hole.line] || hole.line,
                };
            }
            cloned.holes = newHoles;

            // Remap areas with updated vertex references
            const newAreas: Record<string, Area> = {};
            for (const [, area] of Object.entries(source.areas)) {
                const nid = uuid();
                newAreas[nid] = {
                    ...JSON.parse(JSON.stringify(area)),
                    id: nid,
                    vertices: area.vertices.map(v => vertexIdMap[v] || v),
                };
            }
            cloned.areas = newAreas;

            cloned.items = remapRecord(cloned.items);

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
            const updated = { ...layer, ...updates };
            const nextLayers = { ...state.project.layers, [id]: updated };
            const nextProject = { ...state.project, layers: nextLayers };
            return {
                project: nextProject,
                activeLayer: id === state.project.selectedLayer ? updated : state.activeLayer,
                past: historyStore.push(state.past, state.project),
                future: [],
            };
        });
    },

    updateLayerOrder: (layerId, newOrder) => {
        set((state) => {
            const sorted = Object.values(state.project.layers).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            const oldIndex = sorted.findIndex(l => l.id === layerId);
            if (oldIndex === -1 || newOrder === oldIndex) return state;

            const reordered = [...sorted];
            const [moved] = reordered.splice(oldIndex, 1);
            reordered.splice(newOrder, 0, moved);

            const nextLayers: Record<string, Layer> = {};
            reordered.forEach((l, i) => {
                nextLayers[l.id] = { ...l, order: i, altitude: i * 300 };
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
    recomputeAreas: () => get().mutate((f) => areaEngine.recomputeAreas(f), false),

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
    copyHole: (id) => get().mutate((f) => holeEngine.copyHole(f, id)),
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

    addItem: (item) => get().mutate((f) => itemEngine.addItem(f, item)),
    updateItem: (id, updates) => get().mutate((f) => itemEngine.updateItem(f, id, updates)),
    deleteItem: (id) => get().mutate((f) => itemEngine.deleteItem(f, id)),
    updateMaterialOverride: (itemId, meshName, config) =>
        get().mutate((f) => itemEngine.updateMaterialOverride(f, itemId, meshName, config)),
    copyItem: (id) => get().mutate((f) => itemEngine.copyItem(f, id)),
    mirrorItem: (id) => get().mutate((f) => itemEngine.mirrorItem(f, id)),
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
        if (p.unit === 'cm') {
            const scale = 10;
            Object.values(p.layers).forEach(layer => {
                layer.altitude *= scale;
                Object.values(layer.vertices).forEach(v => { v.x *= scale; v.y *= scale; });
                Object.values(layer.lines).forEach(w => {
                    if (w.properties?.height) w.properties.height.length *= scale;
                    if (w.properties?.thickness) w.properties.thickness.length *= scale;
                });
                Object.values(layer.areas).forEach(a => {
                    if (a.properties?.height) a.properties.height.length *= scale;
                    if (a.floor_properties) {
                        if (a.floor_properties.thickness) a.floor_properties.thickness *= scale;
                        if (a.floor_properties.height) a.floor_properties.height *= scale;
                    }
                    if (a.ceiling_properties) {
                        if (a.ceiling_properties.thickness) a.ceiling_properties.thickness *= scale;
                        if (a.ceiling_properties.height) a.ceiling_properties.height *= scale;
                    }
                });
                Object.values(layer.items).forEach(i => {
                    i.x *= scale; i.y *= scale;

                    // Legacy projects stored rotation in degrees. 
                    // The new editor uses radians. Convert degrees -> radians.
                    if (typeof i.rotation === 'number') {
                        i.rotation = (i.rotation * Math.PI) / 180;
                    }

                    if (i.properties) {
                        if (i.properties.width) i.properties.width.length *= scale;
                        if (i.properties.depth) i.properties.depth.length *= scale;
                        if (i.properties.height) i.properties.height.length *= scale;
                        if (i.properties.altitude) i.properties.altitude.length *= scale;
                    }
                });
                Object.values(layer.holes).forEach(h => {
                    // If the project is from an older version, hole.offset might be a 0..1 ratio 
                    // instead of an absolute length in cm. If it's a ratio, multiply by wallLen (mm).
                    // If it's in cm, just multiply by 10.
                    // We detect ratio if h.offset <= 1.0.
                    if (h.offset <= 1.0) {
                        const wall = layer.lines[h.line];
                        if (wall) {
                            const v0 = layer.vertices[wall.vertices[0]];
                            const v1 = layer.vertices[wall.vertices[1]];
                            if (v0 && v1) {
                                const wallLen = Math.sqrt((v1.x - v0.x) ** 2 + (v1.y - v0.y) ** 2);
                                h.offset *= wallLen;
                            }
                        }
                    } else {
                        // It was already an absolute coordinate in cm
                        h.offset *= scale;
                    }

                    if (h.properties) {
                        if (h.properties.width) h.properties.width.length *= scale;
                        if (h.properties.height) h.properties.height.length *= scale;
                        if (h.properties.altitude) h.properties.altitude.length *= scale;
                        if (h.properties.thickness) h.properties.thickness.length *= scale;
                    }
                });
            });
            p.unit = 'mm';
            console.log('[SceneStore] Project converted from CM to MM');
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
}));
