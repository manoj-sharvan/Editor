import * as THREE from 'three';
import { workerAssetCache } from '../common/WorkerAssetCache';
import type { WireHole } from '../../protocol';
import { sc, disposeObject, addGlobalEdges } from '../common/Utils';
import { applyItemMaterialOverrides } from '../common/MaterialUtils';

export class HoleManager {
    private wallHoleModels = new Map<string, THREE.Object3D[]>();
    private _hoverHoleId: string | null = null;
    private _selectHoleId: string | null = null;
    private readonly scene: THREE.Scene;

    constructor(scene: THREE.Scene) {
        this.scene = scene;
    }

    getHoleModels() {
        return this.wallHoleModels;
    }

    updateLOD(camera: THREE.Camera): void {
        this.wallHoleModels.forEach(list => {
            list.forEach(group => {
                if (group.userData.isLODGroup) {
                    group.children.forEach(child => {
                        if ((child as any).isLOD) {
                            (child as THREE.LOD).update(camera);
                        }
                    });
                }
            });
        });
    }

    loadHoleModels(wallId: string, footprint: number[], holes: WireHole[], hasWall: (id: string) => boolean, layerAltitude: number = 0): void {
        for (const hole of holes) {
            if (!hole.glbUrl) continue;
            const baseUrl = hole.glbUrl;
            const lod0Url = baseUrl.replace(/\.glb$/, '_LOD0.glb');
            const lod1Url = baseUrl.replace(/\.glb$/, '_LOD1.glb');
            const pose = this._computeHolePose(footprint, hole);

            const loadLOD0 = workerAssetCache.load(lod0Url).catch(() => null);
            const loadLOD1 = workerAssetCache.load(lod1Url).catch(() => null);
            const loadBase = workerAssetCache.load(baseUrl).catch(() => null);

            Promise.all([loadLOD0, loadLOD1, loadBase]).then(([lod0, lod1, base]) => {
                const primary = lod0 || base;
                if (!primary) return;
                
                if (hasWall(wallId)) {
                    this._placeHoleModel(wallId, primary, lod1 as THREE.Object3D | null, hole, pose, layerAltitude);
                }
            }).catch((err: any) => {
                console.error('[HoleManager] Hole GLB failed:', baseUrl, err);
            });
        }
    }

    /** Re-apply material overrides to an already-placed hole model */
    applyHoleMaterials(holeId: string, materials: Record<string, any>): void {
        this.wallHoleModels.forEach(list => {
            for (const group of list) {
                if (group.name !== `hole-${holeId}`) continue;
                applyItemMaterialOverrides(group, materials);
            }
        });
    }

    removeHoleModels(wallId: string): void {
        const list = this.wallHoleModels.get(wallId);
        if (!list) return;
        for (const obj of list) { this.scene.remove(obj); disposeObject(obj); }
        this.wallHoleModels.delete(wallId);
    }

    applyHoleHighlight(holeId: string, on: boolean, isSelect: boolean): void {
        if (isSelect) this._selectHoleId = on ? holeId : null;
        else this._hoverHoleId = on ? holeId : null;

        this.wallHoleModels.forEach(list => {
            for (const group of list) {
                if (group.name !== `hole-${holeId}`) continue;
                group.traverse(child => {
                    const m = child as THREE.Mesh;
                    if (!m.isMesh) return;
                    const mats = Array.isArray(m.material) ? m.material : [m.material];
                    (mats as THREE.MeshStandardMaterial[]).forEach(mat => {
                        if (!mat || !('emissive' in mat)) return;
                        if (on) {
                            mat.emissive.setHex(isSelect ? 0x00aa33 : 0x44cc44);
                            mat.emissiveIntensity = isSelect ? 0.5 : 0.3;
                        } else {
                            mat.emissive.setHex(0x000000);
                            mat.emissiveIntensity = 0;
                        }
                    });
                });
            }
        });
    }

    findHoleGroup(holeId: string): THREE.Group | null {
        for (const list of this.wallHoleModels.values()) {
            for (const group of list) {
                if (group.name === `hole-${holeId}`) return group as THREE.Group;
            }
        }
        return null;
    }

    dispose(): void {
        this.wallHoleModels.forEach((list) => list.forEach(obj => { this.scene.remove(obj); disposeObject(obj); }));
        this.wallHoleModels.clear();
        this._hoverHoleId = null;
        this._selectHoleId = null;
    }

    private _placeHoleModel(
        wallId: string,
        lod0: THREE.Object3D,
        lod1: THREE.Object3D | null,
        hole: WireHole,
        pose: { x: number; z: number; rotationY: number },
        layerAltitude: number,
    ): void {
        const w = sc(hole.width);
        const h = sc(hole.height);
        const d = sc(hole.thickness);
        const alt = sc(hole.altitude);

        const lod = new THREE.LOD();

        // Prepare Base/LOD0 Object
        lod0.scale.set(1, 1, 1);
        lod0.position.set(0, 0, 0);
        lod0.updateMatrixWorld(true);

        const bbox = new THREE.Box3();
        lod0.traverse(child => {
            if ((child as THREE.Mesh).isMesh) bbox.expandByObject(child);
        });
        if (bbox.isEmpty()) bbox.setFromObject(lod0);

        const size = new THREE.Vector3(); bbox.getSize(size);
        const center = new THREE.Vector3(); bbox.getCenter(center);

        const scaleX = size.x > 0 ? w / size.x : 1;
        const scaleY = size.y > 0 ? h / size.y : 1;
        const scaleZ = size.z > 0 ? d / size.z : 1;

        const fx = hole.flipX ? -1 : 1;
        const fz = hole.flipZ ? -1 : 1;

        const cloned0 = lod0.clone(true);
        cloned0.scale.set(scaleX * fx, scaleY, scaleZ * fz);
        cloned0.position.set(-center.x * scaleX * fx, -center.y * scaleY, -center.z * scaleZ * fz);
        cloned0.updateMatrixWorld(true);

        cloned0.traverse(child => {
            const m = child as THREE.Mesh;
            if (!m.isMesh) return;
            if (Array.isArray(m.material)) m.material = m.material.map(mat => mat.clone());
            else if (m.material) m.material = (m.material as THREE.Material).clone();
            m.castShadow = true; m.receiveShadow = true;
        });

        lod.addLevel(cloned0, 0);

        // Prepare LOD1 Object
        if (lod1) {
            const cloned1 = lod1.clone(true);
            cloned1.scale.set(scaleX * fx, scaleY, scaleZ * fz);
            cloned1.position.set(-center.x * scaleX * fx, -center.y * scaleY, -center.z * scaleZ * fz);
            cloned1.traverse(child => {
                const m = child as THREE.Mesh;
                if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
            });
            lod.addLevel(cloned1, 8);
        }

        // Add Proxy Cube for performance at distance
        const proxyGeo = new THREE.BoxGeometry(w, h, d);
        const proxyMat = new THREE.MeshStandardMaterial({ color: 0xc8b89a, roughness: 0.9 });
        const proxy = new THREE.Mesh(proxyGeo, proxyMat);
        proxy.position.set(0, 0, 0); 
        lod.addLevel(proxy, lod1 ? 24 : 12);
        
        lod.addLevel(new THREE.Object3D(), 45); // Hide distance

        // Wrap the LOD in our group
        const group = new THREE.Group();
        group.position.set(pose.x, alt + h / 2 + sc(layerAltitude), pose.z);
        group.rotation.y = pose.rotationY;
        group.name = `hole-${hole.id}`;
        group.userData = {
            glbUrl: hole.glbUrl,
            holeWidth: hole.width,
            holeHeight: hole.height,
            holeThickness: hole.thickness,
            isLODGroup: true,
        };
        group.add(lod);

        this.scene.add(group);
        const list = this.wallHoleModels.get(wallId) ?? [];
        list.push(group);
        this.wallHoleModels.set(wallId, list);

        addGlobalEdges(group , false);

        if (this._selectHoleId === hole.id) {
            this.applyHoleHighlight(hole.id, true, true);
        } else if (this._hoverHoleId === hole.id) {
            this.applyHoleHighlight(hole.id, true, false);
        }

        if (hole.materials && Object.keys(hole.materials).length > 0) {
            applyItemMaterialOverrides(group, hole.materials);
        }
    }

    private _computeHolePose(footprint: number[], hole: WireHole): { x: number; z: number; rotationY: number } {
        const cx0 = (sc(footprint[0]) + sc(footprint[6])) / 2;
        const cz0 = (sc(footprint[1]) + sc(footprint[7])) / 2;
        const cx1 = (sc(footprint[2]) + sc(footprint[4])) / 2;
        const cz1 = (sc(footprint[3]) + sc(footprint[5])) / 2;
        const dx = cx1 - cx0, dz = cz1 - cz0;
        const len = Math.sqrt(dx * dx + dz * dz) || 1;
        const ux = dx / len, uz = dz / len;
        const t = sc(hole.offset);
        return {
            x: cx0 + ux * t,
            z: cz0 + uz * t,
            rotationY: -Math.atan2(uz, ux),
        };
    }
}
