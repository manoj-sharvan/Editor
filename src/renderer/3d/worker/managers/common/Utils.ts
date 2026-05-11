import * as THREE from 'three';


export const SCALE = 1 / 1000;
export const EPS = 0.001;

export function sc(v: number) { return v * SCALE; }

export function normalInline(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
): [number, number, number] {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return [nx / len, ny / len, nz / len];
}

export interface GeoBuffers {
    position: Float32Array;
    normal: Float32Array;
    uv: Float32Array;
    index: Uint32Array;
    groups: number[];
}

export function emptyBuffers(): GeoBuffers {
    return { position: new Float32Array(0), normal: new Float32Array(0), uv: new Float32Array(0), index: new Uint32Array(0), groups: [] };
}

export function applyBuffers(geo: THREE.BufferGeometry, buf: GeoBuffers): void {
    geo.dispose();
    geo.setAttribute('position', new THREE.BufferAttribute(buf.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(buf.normal, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(buf.uv, 2));
    geo.setIndex(new THREE.BufferAttribute(buf.index, 1));
    geo.clearGroups();
    for (let i = 0; i < buf.groups.length; i += 3) {
        geo.addGroup(buf.groups[i], buf.groups[i + 1], buf.groups[i + 2]);
    }
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
}

export function makeMaterial(transparent: boolean, opacity: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color: 0xdde0e3,
        roughness: 0.85,
        metalness: 0.0,
        transparent,
        opacity,
        side: THREE.DoubleSide,
    });
}

export function disposeObject(obj: THREE.Object3D): void {
    obj.traverse(child => {
        const m = child as THREE.Mesh;
        if (m.isMesh) {
            m.geometry?.dispose();
            const mat = m.material;
            if (Array.isArray(mat)) mat.forEach(x => x.dispose());
            else mat?.dispose();
        }
    });
}

const _sharedEdgeMat = new THREE.LineBasicMaterial({ color: 0x595959 });
const _edgeQueue: THREE.Mesh[] = [];
let _isProcessingEdges = false;

function _processEdgeQueue() {
    if (_edgeQueue.length === 0) {
        _isProcessingEdges = false;
        return;
    }

    // Process edges for a maximum of 5ms to prevent frame drops / freezing
    const start = performance.now();
    while (_edgeQueue.length > 0 && performance.now() - start < 5) {
        const mesh = _edgeQueue.shift()!;
        if (!mesh.geometry) continue;

        try {
            const edges = new THREE.LineSegments(
                new THREE.EdgesGeometry(mesh.geometry, 30),
                _sharedEdgeMat
            );
            edges.layers.set(1);
            edges.matrixAutoUpdate = false;
            edges.castShadow = false;
            edges.receiveShadow = false;

            mesh.add(edges);
            mesh.userData.edges = edges;
        } catch (e) {
            console.warn('[Utils] Global edge generation failed for mesh:', e);
        }
    }

    if (_edgeQueue.length > 0) {
        // Yield to the event loop so rendering occurs flawlessly
        setTimeout(_processEdgeQueue, 16);
    } else {
        _isProcessingEdges = false;
    }
}

export function addGlobalEdges(obj: THREE.Object3D, isenable: boolean): void {
    if (!isenable) return;
    obj.traverse(child => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && !mesh.userData.edges) {
            // Ignore placeholder or proxy geometries which we don't want edges on
            if (mesh.name === 'item-placeholder' || mesh.parent?.name.startsWith('proxy')) return;
            // Ignore utility meshes explicitly tagged to skip edges
            if (mesh.userData.noEdges || mesh.name === 'invisible-raycast-box') return;

            // Critical Performance Guard: Do not compute edges for complex models (e.g. furniture)
            const positionAttr = mesh.geometry?.attributes?.position;
            if (positionAttr && positionAttr.count > 5000) {
                return;
            }

            _edgeQueue.push(mesh);
        }
    });

    if (!_isProcessingEdges && _edgeQueue.length > 0) {
        _isProcessingEdges = true;
        // initial delay allows immediate render (no white screen fix effect applied here!)
        setTimeout(_processEdgeQueue, 15);
    }
}

/**
 * Remove a specific mesh from the pending edge queue AND detach + dispose any
 * already-attached edges child. Call this BEFORE rebuilding geometry so stale
 * edge LineSegments from a previous deferred job never get applied to the new shape.
 */
export function removeEdgesFromMesh(mesh: THREE.Mesh): void {
    // 1. Purge from the deferred queue (not yet processed)
    const idx = _edgeQueue.indexOf(mesh);
    if (idx !== -1) _edgeQueue.splice(idx, 1);

    // 2. Remove & dispose already-attached edges child
    const edges = mesh.userData.edges as THREE.LineSegments | undefined;
    if (edges) {
        mesh.remove(edges);
        edges.geometry?.dispose();
        // Material is shared (_sharedEdgeMat) — do NOT dispose it
        delete mesh.userData.edges;
    }
}
