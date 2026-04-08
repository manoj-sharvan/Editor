import * as THREE from 'three';
import type { WireWall, WireEntityUpdate } from '../../protocol';
import { applyBuffers, makeMaterial, sc } from '../common/Utils';
import { buildWallGeometry } from './WallBuilder';
import type { HoleManager } from '../holes/HoleManager';

// ── Inline material factory (avoids importing materialManager which pulls idb-keyval) ──
function _wallMat(color: string, roughness = 0.85): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.0, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
}

export class WallManager {
    private walls = new Map<string, THREE.Mesh>();
    private wallMatsTransparent = [makeMaterial(true, 0.3), makeMaterial(true, 0.3), makeMaterial(true, 0.3)];
    private wallTransparency = false;
    private sunLight: THREE.DirectionalLight | null = null;

    private readonly scene: THREE.Scene;
    private readonly holeManager: HoleManager;

    constructor(scene: THREE.Scene, holeManager: HoleManager) {
        this.scene = scene;
        this.holeManager = holeManager;
    }

    getWalls() {
        return this.walls;
    }

    setSunLight(light: THREE.DirectionalLight): void {
        this.sunLight = light;
    }

    setWallTransparency(transparent: boolean): void {
        this.wallTransparency = transparent;
        this.walls.forEach((mesh) => {
            if (transparent) {
                mesh.material = this.wallMatsTransparent;
            } else {
                const data = mesh.userData as WireWall;
                const outerMat = _wallMat(data.outerMaterial?.color ?? '#dde0e3', data.outerMaterial?.roughness);
                const innerMat = _wallMat(data.innerMaterial?.color ?? '#dde0e3', data.innerMaterial?.roughness);
                const capMat = _wallMat('#eef0f2');
                mesh.material = [outerMat, innerMat, capMat];
            }
        });
    }

    getNearbyWalls(x: number, z: number, radius: number): Array<{ wallId: string; dist: number; snapX: number; snapZ: number; normalX: number; normalZ: number; thickness: number }> {
        const results: Array<{ wallId: string; dist: number; snapX: number; snapZ: number; normalX: number; normalZ: number; thickness: number }> = [];
        this.walls.forEach((mesh, wallId) => {
            const data = mesh.userData as WireWall;
            if (!data.footprint || data.footprint.length < 8) return;
            const cx0 = (sc(data.footprint[0]) + sc(data.footprint[6])) / 2;
            const cz0 = (sc(data.footprint[1]) + sc(data.footprint[7])) / 2;
            const cx1 = (sc(data.footprint[2]) + sc(data.footprint[4])) / 2;
            const cz1 = (sc(data.footprint[3]) + sc(data.footprint[5])) / 2;
            const dx = cx1 - cx0, dz = cz1 - cz0;
            const lenSq = dx * dx + dz * dz;
            if (lenSq < 1e-8) return;
            const t = Math.max(0, Math.min(1, ((x - cx0) * dx + (z - cz0) * dz) / lenSq));
            const nx = cx0 + t * dx, nz = cz0 + t * dz;
            const dist = Math.sqrt((x - nx) ** 2 + (z - nz) ** 2);
            if (dist < radius) {
                const len = Math.sqrt(lenSq);
                const thickness = Math.sqrt((sc(data.footprint[0]) - sc(data.footprint[6])) ** 2 + (sc(data.footprint[1]) - sc(data.footprint[7])) ** 2);
                results.push({ wallId, dist, snapX: nx, snapZ: nz, normalX: -dz / len, normalZ: dx / len, thickness });
            }
        });
        return results.sort((a, b) => a.dist - b.dist);
    }

    getWallMeshes(): THREE.Mesh[] {
        return [...this.walls.values()];
    }

    addWall(data: WireWall): void {
        if (!data.visible) return;
        const geo = new THREE.BufferGeometry();
        applyBuffers(geo, buildWallGeometry(data.footprint, data.height, data.holes));

        const outerMat = _wallMat(data.outerMaterial?.color ?? '#dde0e3', data.outerMaterial?.roughness);
        const innerMat = _wallMat(data.innerMaterial?.color ?? '#dde0e3', data.innerMaterial?.roughness);
        const capMat = _wallMat('#eef0f2');

        const mats = this.wallTransparency ? this.wallMatsTransparent : [outerMat, innerMat, capMat];
        const mesh = new THREE.Mesh(geo, mats);
        mesh.name = `wall-${data.id}`;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.userData = { ...data };

        this.scene.add(mesh);
        this.walls.set(data.id, mesh);
        if (this.sunLight) this.sunLight.shadow.needsUpdate = true;

        this.holeManager.loadHoleModels(data.id, data.footprint, data.holes ?? [], (id: string) => this.walls.has(id));
    }

    updateWall(update: WireEntityUpdate): void {
        const mesh = this.walls.get(update.id);
        if (!mesh) return;

        const ch = update.changes as Partial<WireWall>;
        const prev = mesh.userData as WireWall;

        if (ch.footprint !== undefined || ch.height !== undefined || ch.holes !== undefined) {
            const footprint = ch.footprint ?? prev.footprint;
            const height = ch.height ?? prev.height;
            const holes = ch.holes ?? prev.holes;
            applyBuffers(mesh.geometry as THREE.BufferGeometry, buildWallGeometry(footprint, height, holes));
            if (this.sunLight) this.sunLight.shadow.needsUpdate = true;
        }

        if (ch.visible !== undefined) mesh.visible = ch.visible;

        if (ch.innerMaterial !== undefined || ch.outerMaterial !== undefined) {
            const om = ch.outerMaterial ?? prev.outerMaterial;
            const im = ch.innerMaterial ?? prev.innerMaterial;
            const outerMat = _wallMat(om?.color ?? '#dde0e3', om?.roughness);
            const innerMat = _wallMat(im?.color ?? '#dde0e3', im?.roughness);
            const capMat = _wallMat('#eef0f2');
            mesh.material = this.wallTransparency ? this.wallMatsTransparent : [outerMat, innerMat, capMat];
        }

        Object.assign(mesh.userData, ch);

        if (ch.holes !== undefined || ch.footprint !== undefined) {
            this.holeManager.removeHoleModels(update.id);
            const footprint = (ch.footprint ?? prev.footprint) ?? [];
            const holes = (ch.holes ?? prev.holes) ?? [];
            this.holeManager.loadHoleModels(update.id, footprint, holes, (id: string) => this.walls.has(id));
        }
    }

    removeWall(id: string): void {
        this.holeManager.removeHoleModels(id);
        const mesh = this.walls.get(id);
        if (!mesh) return;
        this.scene.remove(mesh);
        (mesh.geometry as THREE.BufferGeometry).dispose();
        this.walls.delete(id);
    }

    dispose(): void {
        this.walls.forEach(m => { this.scene.remove(m); m.geometry.dispose(); });
        this.walls.clear();
        this.wallMatsTransparent.forEach(m => m.dispose());
    }
}
