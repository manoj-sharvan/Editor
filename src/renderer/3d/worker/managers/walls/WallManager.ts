import * as THREE from 'three';
import type { WireWall, WireEntityUpdate } from '../../protocol';
import { applyBuffers, sc, addGlobalEdges, removeEdgesFromMesh } from '../common/Utils';
import { createMaterial, applyTexture } from '../common/MaterialUtils';
import { buildWallGeometry } from './WallBuilder';
import type { HoleManager } from '../holes/HoleManager';

// ── Inline material factory ──
function _wallMat(cfg: any, doubleSide: boolean = false): THREE.MeshStandardMaterial {
    return createMaterial(cfg || {}, doubleSide);
}

export class WallManager {
    private walls = new Map<string, THREE.Mesh>();
    private wallMatsTransparent = [createMaterial({ opacity: 0.3 }), createMaterial({ opacity: 0.3 }), createMaterial({ opacity: 0.3 })];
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
                const outerMat = _wallMat(data.materialOuter); // Outer
                const innerMat = _wallMat(data.materialInner); // Inner
                const capMat = _wallMat({ color: '#f5f5f5' });
                mesh.material = [outerMat, innerMat, capMat];
                applyTexture(mesh, data.materialOuter ?? {}, 0).catch(() => { });
                applyTexture(mesh, data.materialInner ?? {}, 1).catch(() => { });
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
                const thickness = data.thickness !== undefined
                    ? sc(data.thickness)
                    : Math.sqrt((sc(data.footprint[0]) - sc(data.footprint[6])) ** 2 + (sc(data.footprint[1]) - sc(data.footprint[7])) ** 2);

                // 1. Lateral Side Snap (Standard wall face)
                results.push({ wallId, dist, snapX: nx, snapZ: nz, normalX: -dz / len, normalZ: dx / len, thickness });

                // 2. Longitudinal Cap Snaps (For wall ends/edges)
                // If cursor is near an end, add a snap candidate for the end face.
                const distToStart = Math.sqrt((x - cx0) ** 2 + (z - cz0) ** 2);
                const distToEnd = Math.sqrt((x - cx1) ** 2 + (z - cz1) ** 2);

                if (distToStart < radius) {
                    results.push({
                        wallId: `${wallId}_start`,
                        dist: distToStart,
                        snapX: cx0,
                        snapZ: cz0,
                        normalX: -dx / len,
                        normalZ: -dz / len,
                        thickness: 0 // End face is treated as a plane at the segment boundary
                    });
                }
                if (distToEnd < radius) {
                    results.push({
                        wallId: `${wallId}_end`,
                        dist: distToEnd,
                        snapX: cx1,
                        snapZ: cz1,
                        normalX: dx / len,
                        normalZ: dz / len,
                        thickness: 0
                    });
                }
            }
        });
        return results.sort((a, b) => a.dist - b.dist);
    }

    getWallMeshes(): THREE.Mesh[] {
        return [...this.walls.values()];
    }

    addWall(data: WireWall): void {
        this.removeWall(data.id);
        if (!data.visible) return;
        const geo = new THREE.BufferGeometry();
        applyBuffers(geo, buildWallGeometry(data.footprint, data.height, data.holes));

        const outerMat = _wallMat(data.materialOuter);
        const innerMat = _wallMat(data.materialInner);
        const capMat = _wallMat({ color: '#f5f5f5' });

        const mats = this.wallTransparency ? this.wallMatsTransparent : [outerMat, innerMat, capMat];
        const mesh = new THREE.Mesh(geo, mats);
        mesh.name = `wall-${data.id}`;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.userData = { ...data };
        mesh.position.y = sc(data.layerAltitude ?? 0);

        this.scene.add(mesh);
        this.walls.set(data.id, mesh);
        addGlobalEdges(mesh, true);

        if (this.sunLight) this.sunLight.shadow.needsUpdate = true;

        if (!this.wallTransparency) {
            applyTexture(mesh, data.materialOuter ?? {}, 0).catch(() => { });
            applyTexture(mesh, data.materialInner ?? {}, 1).catch(() => { });
        }

        this.holeManager.loadHoleModels(data.id, data.footprint, data.holes ?? [], (id: string) => this.walls.has(id), data.layerAltitude ?? 0);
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

            // ── Remove stale edges BEFORE rebuilding geometry ───────────────
            // removeEdgesFromMesh purges both the deferred _edgeQueue entry AND
            // any already-attached LineSegments child, eliminating the ghost
            // wireframe that appears when height/footprint changes faster than
            // the deferred edge-build setTimeout fires.
            removeEdgesFromMesh(mesh);

            applyBuffers(mesh.geometry as THREE.BufferGeometry, buildWallGeometry(footprint, height, holes));
            addGlobalEdges(mesh, true);

            if (this.sunLight) this.sunLight.shadow.needsUpdate = true;
        }

        if (ch.visible !== undefined) mesh.visible = ch.visible;

        if (ch.materialInner !== undefined || ch.materialOuter !== undefined) {
            const om = ch.materialOuter ?? prev.materialOuter;
            const im = ch.materialInner ?? prev.materialInner;
            const outerMat = _wallMat(om);
            const innerMat = _wallMat(im);
            const capMat = _wallMat({ color: '#f5f5f5' });
            mesh.material = this.wallTransparency ? this.wallMatsTransparent : [outerMat, innerMat, capMat];
            if (!this.wallTransparency) {
                applyTexture(mesh, om ?? {}, 0).catch(() => { });
                applyTexture(mesh, im ?? {}, 1).catch(() => { });
            }
        }

        if (ch.layerAltitude !== undefined) {
            mesh.position.y = sc(ch.layerAltitude);
        }

        Object.assign(mesh.userData, ch);

        if (ch.holes !== undefined || ch.footprint !== undefined) {
            this.holeManager.removeHoleModels(update.id);
            const footprint = (ch.footprint ?? prev.footprint) ?? [];
            const holes = (ch.holes ?? prev.holes) ?? [];
            this.holeManager.loadHoleModels(update.id, footprint, holes, (id: string) => this.walls.has(id), ch.layerAltitude ?? prev.layerAltitude ?? 0);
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
        this.walls.forEach(m => {
            this.scene.remove(m);
            m.geometry.dispose();
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            mats.forEach(mat => mat?.dispose());
        });
        this.walls.clear();
        this.wallMatsTransparent.forEach(m => m.dispose());
    }
}
