import { create } from 'zustand';
import type { Project, Floor, Wall, Area, Item, Hole } from '../core/models/Scene';
import type { MaterialConfig } from '../core/models/Item';
import { wallEngine } from '../core/engine/wallEngine';
import { areaEngine } from '../core/engine/areaEngine';
import { holeEngine } from '../core/engine/holeEngine';
import { itemEngine } from '../core/engine/itemEngine';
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
    activeFloor: Floor;

    mutate: (fn: (floor: Floor) => void, saveHistory?: boolean) => void;
    undo: () => void;
    redo: () => void;

    setActiveFloor: (id: string) => void;
    addFloor: (name?: string) => void;

    addWall: (startId: string, endId: string, opts?: Partial<Wall>) => void;
    addWallSmart: (startId: string, endId: string, opts?: Partial<Wall>) => void;
    updateWall: (id: string, updates: Partial<Wall>) => void;
    deleteWall: (id: string) => void;

    addArea: (vertexIds: string[], type: Area['properties']['type'], label?: string) => void;
    updateArea: (id: string, updates: Partial<Area>) => void;
    deleteArea: (id: string) => void;
    recomputeAreas: () => void;

    addHole: (wallId: string, hole: Omit<Hole, 'id'>) => void;
    updateHole: (id: string, updates: Partial<Hole>) => void;
    deleteHole: (wallId: string, holeId: string) => void;

    addItem: (item: Omit<Item, 'id'>) => void;
    updateItem: (id: string, updates: Partial<Item>) => void;
    deleteItem: (id: string) => void;
    updateMaterialOverride: (itemId: string, meshName: string, config: Partial<MaterialConfig>) => void;

    moveVertex: (id: string, x: number, y: number, silent?: boolean) => void;
    importProject: (project: Project) => void;

    // Transient cached adjacency map for 3D walls (avoids O(N^2) hook loops)
    getConnectedWalls: (vIds: string[]) => Record<string, Wall>;
}

// Global cache for O(1) lookups during React renders
let adjacencyCache: { wallsRef: Record<string, Wall>, map: Map<string, Record<string, Wall>> } | null = null;

const createInitialFloor = (): Floor => ({
    id: uuid(),
    name: 'Ground Floor',
    elevation: 0,
    visible: true,
    locked: false,
    color: '#00d4ff',
    vertices: {},
    walls: {},
    areas: {},
    items: {},
    holes: {},
});

const USE_STRESS_TEST = false;
const initialFloor = USE_STRESS_TEST ? generateStressTestFloor(5000) : createInitialFloor();

const initialProject: Project = {
    id: uuid(),
    name: 'New Project',
    units: 'mm',
    activeFloorId: initialFloor.id,
    floors: { [initialFloor.id]: initialFloor },
};

export const useSceneStore = create<SceneStore>((set, get) => ({
    project: initialProject,
    past: [],
    future: [],
    activeFloor: initialFloor,

    mutate: (fn, saveHistory = true) => {
        set((state) => {
            const nextProject = { ...state.project, floors: { ...state.project.floors } };
            const floorId = nextProject.activeFloorId;

            // Snapshot the pre-mutation references for change tracking
            const prevFloor = nextProject.floors[floorId];
            const floor = {
                ...prevFloor,
                vertices: { ...prevFloor.vertices },
                walls: { ...prevFloor.walls },
                areas: { ...prevFloor.areas },
                items: { ...prevFloor.items },
                holes: { ...prevFloor.holes },
            };

            fn(floor);
            nextProject.floors[floorId] = floor;

            // NOTE: No computeJoins here — the worker handles geometry.
            const newState: Partial<SceneStore> = {
                project: nextProject,
                activeFloor: floor,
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
                activeFloor: res.project.floors[res.project.activeFloorId],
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
                activeFloor: res.project.floors[res.project.activeFloorId],
            });
        }
    },

    setActiveFloor: (id) => {
        set((state) => ({
            project: { ...state.project, activeFloorId: id },
            activeFloor: state.project.floors[id],
        }));
    },

    addFloor: (name) => {
        const id = uuid();
        const newFloor: Floor = {
            id,
            name: name ?? `Floor ${Object.keys(get().project.floors).length + 1}`,
            elevation: Object.keys(get().project.floors).length * 300,
            visible: true,
            locked: false,
            color: '#ffd93d',
            vertices: {},
            walls: {},
            areas: {},
            items: {},
            holes: {},
        };
        set((state) => {
            const p = { ...state.project, floors: { ...state.project.floors, [id]: newFloor } };
            p.activeFloorId = id;
            return {
                project: p,
                activeFloor: newFloor,
                past: historyStore.push(state.past, state.project),
                future: [],
            };
        });
    },

    addWall: (sid, eid, opts) => get().mutate((f) => wallEngine.addWall(f, sid, eid, opts)),
    addWallSmart: (sid, eid, opts) => get().mutate((f) => wallEngine.addWallSmart(f, sid, eid, opts)),
    updateWall: (id, updates) => get().mutate((f) => wallEngine.updateWall(f, id, updates)),
    deleteWall: (id) => get().mutate((f) => wallEngine.deleteWall(f, id)),

    addArea: (vids, type, label) => get().mutate((f) => areaEngine.addArea(f, vids, type, label)),
    updateArea: (id, updates) => get().mutate((f) => areaEngine.updateArea(f, id, updates)),
    deleteArea: (id) => get().mutate((f) => areaEngine.deleteArea(f, id)),
    recomputeAreas: () => get().mutate((f) => areaEngine.recomputeAreas(f), false),

    addHole: (wid, hole) => get().mutate((f) => holeEngine.addHole(f, wid, hole)),
    updateHole: (id, updates) => get().mutate((f) => holeEngine.updateHole(f, id, updates)),
    deleteHole: (wid, hid) => get().mutate((f) => holeEngine.deleteHole(f, wid, hid)),

    addItem: (item) => get().mutate((f) => itemEngine.addItem(f, item)),
    updateItem: (id, updates) => get().mutate((f) => itemEngine.updateItem(f, id, updates)),
    deleteItem: (id) => get().mutate((f) => itemEngine.deleteItem(f, id)),
    updateMaterialOverride: (itemId, meshName, config) =>
        get().mutate((f) => itemEngine.updateMaterialOverride(f, itemId, meshName, config)),

    moveVertex: (id, x, y, silent = false) => {
        if (silent) {
            const state = get();
            const prevV = state.activeFloor.vertices[id];
            if (!prevV) return;
            const nextVertices = { ...state.activeFloor.vertices, [id]: { ...prevV, x, y } };
            // Silent move: no joins recompute on main thread. Worker handles it via PATCH_FLOOR.
            set({ activeFloor: { ...state.activeFloor, vertices: nextVertices } });
        } else {
            get().mutate((f) => {
                if (f.vertices[id]) {
                    f.vertices[id].x = x;
                    f.vertices[id].y = y;
                }
            });
        }
    },

    importProject: (p: Project) => {
        // Convert CM → MM if needed
        if (p.units === 'cm') {
            const scale = 10;
            Object.values(p.floors).forEach(floor => {
                floor.elevation *= scale;
                Object.values(floor.vertices).forEach(v => { v.x *= scale; v.y *= scale; });
                Object.values(floor.walls).forEach(w => {
                    if (w.properties?.height) w.properties.height.length *= scale;
                    if (w.properties?.thickness) w.properties.thickness.length *= scale;
                });
                Object.values(floor.areas).forEach(a => {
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
                Object.values(floor.items).forEach(i => {
                    i.x *= scale; i.y *= scale;
                    if (i.properties) {
                        if (i.properties.width) i.properties.width.length *= scale;
                        if (i.properties.depth) i.properties.depth.length *= scale;
                        if (i.properties.height) i.properties.height.length *= scale;
                        if (i.properties.altitude) i.properties.altitude.length *= scale;
                    }
                });
                Object.values(floor.holes).forEach(h => {
                    h.offset *= scale;
                    if (h.properties) {
                        if (h.properties.width) h.properties.width.length *= scale;
                        if (h.properties.height) h.properties.height.length *= scale;
                        if (h.properties.altitude) h.properties.altitude.length *= scale;
                        if (h.properties.thickness) h.properties.thickness.length *= scale;
                    }
                });
            });
            p.units = 'mm';
            console.log('[SceneStore] Project converted from CM to MM');
        }

        const floorId = p.activeFloorId || Object.keys(p.floors)[0];
        set({
            project: p,
            activeFloor: p.floors[floorId],
            past: [],
            future: []
        });
    },

    getConnectedWalls: (vIds: string[]) => {
        const walls = get().activeFloor.walls;
        if (!adjacencyCache || adjacencyCache.wallsRef !== walls) {
            const map = new Map<string, Record<string, Wall>>();
            for (const [id, w] of Object.entries(walls)) {
                for (const v of w.vertices) {
                    if (!map.has(v)) map.set(v, {});
                    map.get(v)![id] = w;
                }
            }
            adjacencyCache = { wallsRef: walls, map };
        }

        const relevant: Record<string, Wall> = {};
        for (const v of vIds) {
            const connected = adjacencyCache.map.get(v);
            if (connected) {
                Object.assign(relevant, connected);
            }
        }
        return relevant;
    },
}));
