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
