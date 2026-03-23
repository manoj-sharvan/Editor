/**
 * SceneManager3D.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Singleton that owns:
 *  • The geometry worker (geometry.worker.ts)
 *  • A map of id → Three.js Mesh (walls) or Group (areas)
 *  • Promise-based API: requestWall / requestArea
 *
 * Main-thread components call these methods, which:
 *  1. Post a BUILD_* message to the worker
 *  2. Resolve the promise when the worker responds with WALL_DONE / AREA_DONE
 *  3. Apply the raw ArrayBuffers directly to a BufferGeometry without rebuilding
 *     the mesh (no GC spike, no React re-render)
 *
 * ──────────────────────────────────────────────────────────────────────────────
 * Rules:
 *  ✅ No geometry building on the main thread
 *  ✅ Three.js objects live here (not in the worker)
 *  ✅ Shared materials — no per-wall material instances
 *  ✅ Disposals are tracked to prevent WebGL leaks
 */

import * as THREE from 'three';
import type { GeoBuffers, WallBuildParams, AreaBuildParams } from './geometry.worker';

// ─── Worker singleton ─────────────────────────────────────────────────────────

let _worker: Worker | null = null;

function getWorker(): Worker {
    if (_worker) return _worker;
    _worker = new Worker(
        new URL('./geometry.worker.ts', import.meta.url),
        { type: 'module' },
    );
    _worker.onmessage = handleWorkerMessage;
    _worker.onerror   = (e) => console.error('[GeometryWorker]', e.message);
    return _worker;
}

// ─── Pending promise registry ─────────────────────────────────────────────────

interface WallResolve { resolve: (b: GeoBuffers) => void; reject: (e: string) => void; }
interface AreaResolve { resolve: (f: GeoBuffers, c: GeoBuffers) => void; reject: (e: string) => void; }

const wallPending = new Map<string, WallResolve>();
const areaPending = new Map<string, AreaResolve>();

function handleWorkerMessage(e: MessageEvent) {
    const { type, id, buffers, floorBuffers, ceilBuffers, message } = e.data;
    switch (type) {
        case 'WALL_DONE': {
            const p = wallPending.get(id);
            wallPending.delete(id);
            p?.resolve(buffers);
            break;
        }
        case 'AREA_DONE': {
            const p = areaPending.get(id);
            areaPending.delete(id);
            p?.resolve(floorBuffers, ceilBuffers);
            break;
        }
        case 'ERROR': {
            wallPending.get(id)?.reject(message);
            areaPending.get(id)?.reject(message);
            wallPending.delete(id);
            areaPending.delete(id);
            console.error('[GeometryWorker] error for', id, ':', message);
            break;
        }
    }
}

// ─── Apply buffers to an existing BufferGeometry ─────────────────────────────

export function applyBuffersToGeometry(geo: THREE.BufferGeometry, buf: GeoBuffers): void {
    // Dispose old attributes to free GPU memory before replacing
    geo.dispose();

    geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.position, 3));
    geo.setAttribute('normal',   new THREE.Float32BufferAttribute(buf.normal,   3));
    geo.setAttribute('uv',       new THREE.Float32BufferAttribute(buf.uv,        2));
    geo.setIndex(new THREE.BufferAttribute(buf.index, 1));

    // Groups: flat array of [start, count, matIdx, start, count, matIdx …]
    geo.clearGroups();
    for (let i = 0; i < buf.groups.length; i += 3) {
        geo.addGroup(buf.groups[i], buf.groups[i + 1], buf.groups[i + 2]);
    }

    geo.computeBoundingBox();
    geo.computeBoundingSphere();
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Request wall geometry from the worker.
 * Returns a promise that resolves with GeoBuffers.
 * The caller is responsible for calling applyBuffersToGeometry.
 */
export function requestWallGeometry(id: string, params: WallBuildParams): Promise<GeoBuffers> {
    // Cancel any in-flight request for the same id by replacing its resolver
    const prev = wallPending.get(id);
    if (prev) prev.reject('superseded');

    return new Promise<GeoBuffers>((resolve, reject) => {
        wallPending.set(id, { resolve, reject });
        getWorker().postMessage({ type: 'BUILD_WALL', id, params });
    });
}

/**
 * Request area (floor + ceiling) geometry from the worker.
 * Returns a promise that resolves with { floor, ceil } GeoBuffers.
 */
export function requestAreaGeometry(id: string, params: AreaBuildParams): Promise<{ floor: GeoBuffers; ceil: GeoBuffers }> {
    const prev = areaPending.get(id);
    if (prev) prev.reject('superseded');

    return new Promise((resolve, reject) => {
        areaPending.set(id, {
            resolve: (floor, ceil) => resolve({ floor, ceil }),
            reject,
        });
        getWorker().postMessage({ type: 'BUILD_AREA', id, params });
    });
}

/** Clear all pending requests (on scene reset / unmount). */
export function cancelAllPending(): void {
    for (const p of wallPending.values()) p.reject('cancelled');
    for (const p of areaPending.values()) p.reject('cancelled');
    wallPending.clear();
    areaPending.clear();
    getWorker().postMessage({ type: 'CLEAR_ALL' });
}

/** Terminate the worker completely (app unmount). */
export function disposeGeometryWorker(): void {
    cancelAllPending();
    _worker?.terminate();
    _worker = null;
}
