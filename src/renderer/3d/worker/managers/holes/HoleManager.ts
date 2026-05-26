import * as THREE from 'three';
import { workerAssetCache } from '../common/WorkerAssetCache';
import type { WireHole } from '../../protocol';
import { sc, disposeObject, addGlobalEdges } from '../common/Utils';
import { applyItemMaterialOverrides, buildSafeGLBMaterialSlot } from '../common/MaterialUtils';
import { InstanceGroupManager } from '../assets/InstanceGroupManager';
import { computeGroupKey, computeMaterialHash, type InstanceMode } from '../assets/InstanceRecord';

interface HoleRecord {
    id: string;
    wallId: string;
    wireData: WireHole;
    mode: InstanceMode;
    groupKey: string | null;
    slotIndex: number;
    lodObject: THREE.Object3D | null;
    pose: { x: number; z: number; rotationY: number };
    layerAltitude: number;
    glbUrl: string;
}

const LOD_HIDE_DIST = 45;
const _tempPos = new THREE.Vector3();
const _tempQuat = new THREE.Quaternion();
const _tempScale = new THREE.Vector3();
const _tempPosMat = new THREE.Matrix4();
const _tempScaleMat = new THREE.Matrix4();
const _tempTransMat = new THREE.Matrix4();

export class HoleManager {
    private _records = new Map<string, HoleRecord>();
    private _wallToHoles = new Map<string, string[]>();
    private _hoverHoleId: string | null = null;
    private _selectHoleId: string | null = null;
    private readonly scene: THREE.Scene;
    private _igm: InstanceGroupManager;

    private _rawBboxCache = new Map<string, { size: THREE.Vector3; center: THREE.Vector3 }>();

    constructor(scene: THREE.Scene) {
        this.scene = scene;
        this._igm = new InstanceGroupManager(scene);
    }

    getHoleModels() {
        const map = new Map<string, THREE.Object3D[]>();
        this._records.forEach(rec => {
            if (rec.mode === 'UNIQUE' && rec.lodObject) {
                const list = map.get(rec.wallId) ?? [];
                list.push(rec.lodObject);
                map.set(rec.wallId, list);
            }
        });
        return map;
    }

    getInstanceGroupManager(): InstanceGroupManager {
        return this._igm;
    }

    updateLOD(camera: THREE.Camera): void {
        const camPos = camera.position;
        const hideDistSq = LOD_HIDE_DIST * LOD_HIDE_DIST;

        for (const rec of this._records.values()) {
            if (rec.mode === 'INSTANCED' && rec.groupKey && rec.slotIndex >= 0) {
                const dx = camPos.x - rec.pose.x;
                const dz = camPos.z - rec.pose.z;
                const distSq = dx * dx + dz * dz;
                const shouldHide = distSq > hideDistSq;
                const wasHidden = (rec as any)._hidden === true;

                if (shouldHide !== wasHidden) {
                    const group = this._igm.getGroup(rec.groupKey);
                    if (group) {
                        group.updateMatrix(
                            rec.slotIndex,
                            shouldHide ? _tempScaleMat.makeScale(0, 0, 0) : this._buildMatrix(rec)
                        );
                        (rec as any)._hidden = shouldHide;
                    }
                }
            } else if (rec.mode === 'UNIQUE' && rec.lodObject) {
                if (rec.lodObject.userData.isLODGroup) {
                    rec.lodObject.children.forEach(child => {
                        if ((child as any).isLOD) {
                            (child as THREE.LOD).update(camera);
                        }
                    });

                    if (!rec.lodObject.userData._loaded) {
                        const dx = camPos.x - rec.pose.x;
                        const dz = camPos.z - rec.pose.z;
                        const distSq = dx * dx + dz * dz;
                        const priority = rec.lodObject.visible ? distSq : distSq + 100000;
                        const d = rec.wireData;
                        if (d.glbUrl) {
                            const lod0Url = d.glbUrl.replace(/\.glb$/, '_LOD0.glb');
                            const lod1Url = d.glbUrl.replace(/\.glb$/, '_LOD1.glb');
                            workerAssetCache.setPriority(lod0Url, priority);
                            workerAssetCache.setPriority(lod1Url, priority);
                        }
                    }
                }
            }
        }
        this._igm.flush();
    }

    loadHoleModels(wallId: string, footprint: number[], holes: WireHole[], hasWall: (id: string) => boolean, layerAltitude: number = 0): void {
        const holeIds: string[] = [];
        for (const hole of holes) {
            if (!hole.glbUrl) continue;
            holeIds.push(hole.id);
            const pose = this._computeHolePose(footprint, hole);
            const matHash = computeMaterialHash(hole.materials);
            const mode: InstanceMode = matHash === 'default' ? 'INSTANCED' : 'UNIQUE';

            const rec: HoleRecord = {
                id: hole.id,
                wallId,
                wireData: hole,
                mode,
                groupKey: null,
                slotIndex: -1,
                lodObject: null,
                pose,
                layerAltitude,
                glbUrl: hole.glbUrl
            };
            this._records.set(hole.id, rec);

            if (mode === 'INSTANCED') {
                this._spawnInstanced(rec, matHash);
            } else {
                this._spawnUnique(rec, hasWall);
            }
        }
        this._wallToHoles.set(wallId, holeIds);
    }

    private _spawnInstanced(rec: HoleRecord, matHash: string): void {
        const baseUrl = rec.glbUrl;
        const lod0Url = baseUrl.replace(/\.glb$/, '_LOD0.glb');
        
        workerAssetCache.load(lod0Url).catch(() => workerAssetCache.load(baseUrl)).then(template => {
            if (this._records.get(rec.id) !== rec || rec.mode !== 'INSTANCED') return;
            if (!template) return;

            const key = computeGroupKey(baseUrl, 0, matHash);
            rec.groupKey = key;

            if (!this._rawBboxCache.has(baseUrl)) {
                const bboxTemp = new THREE.Box3();
                const sizeTemp = new THREE.Vector3();
                const centerTemp = new THREE.Vector3();
                template.scale.set(1, 1, 1);
                template.position.set(0, 0, 0);
                template.updateMatrixWorld(true);
                template.traverse(c => { if ((c as THREE.Mesh).isMesh) bboxTemp.expandByObject(c); });
                if (bboxTemp.isEmpty()) bboxTemp.setFromObject(template);
                bboxTemp.getSize(sizeTemp);
                bboxTemp.getCenter(centerTemp);
                this._rawBboxCache.set(baseUrl, { size: sizeTemp.clone(), center: centerTemp.clone() });
            }

            const group = this._igm.getOrCreate(key, template);
            const matrix = this._buildMatrix(rec);
            rec.slotIndex = group.addInstance(rec.id, matrix);
            this._applyHighlightToInstance(rec);
            this._igm.flush();
        }).catch(err => console.error('[HoleManager] Instanced GLB failed:', baseUrl, err));
    }

    private _buildMatrix(rec: HoleRecord): THREE.Matrix4 {
        const bbox = this._rawBboxCache.get(rec.glbUrl);
        if (!bbox) return new THREE.Matrix4();

        const w = sc(rec.wireData.width);
        const h = sc(rec.wireData.height);
        const d = sc(rec.wireData.thickness);
        const alt = sc(rec.wireData.altitude);

        const sx = bbox.size.x > 0 ? w / bbox.size.x : 1;
        const sy = bbox.size.y > 0 ? h / bbox.size.y : 1;
        const sz = bbox.size.z > 0 ? d / bbox.size.z : 1;

        const fx = rec.wireData.flipX ? -1 : 1;
        const fz = rec.wireData.flipZ ? -1 : 1;

        _tempScale.set(sx * fx, sy, sz * fz);
        _tempScaleMat.makeScale(_tempScale.x, _tempScale.y, _tempScale.z);

        // We already scaled the translation vector by sx, sy, sz.
        // So we want the matrix to be T * S. (Translate AFTER scaling).
        _tempTransMat.makeTranslation(
            -bbox.center.x * sx * fx,
            -bbox.center.y * sy,
            -bbox.center.z * sz * fz
        );
        _tempTransMat.multiply(_tempScaleMat);

        _tempPos.set(rec.pose.x, alt + h / 2 + sc(rec.layerAltitude), rec.pose.z);
        _tempQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rec.pose.rotationY);

        _tempPosMat.compose(_tempPos, _tempQuat, new THREE.Vector3(1, 1, 1));
        _tempPosMat.multiply(_tempTransMat);

        return _tempPosMat.clone();
    }

    private _spawnUnique(rec: HoleRecord, hasWall: (id: string) => boolean): void {
        const baseUrl = rec.glbUrl;
        const lod0Url = baseUrl.replace(/\.glb$/, '_LOD0.glb');
        const lod1Url = baseUrl.replace(/\.glb$/, '_LOD1.glb');

        const loadLOD0 = workerAssetCache.load(lod0Url).catch(() => null);
        const loadLOD1 = workerAssetCache.load(lod1Url).catch(() => null);
        const loadBase = workerAssetCache.load(baseUrl).catch(() => null);

        Promise.all([loadLOD0, loadLOD1, loadBase]).then(([lod0, lod1, base]) => {
            if (this._records.get(rec.id) !== rec || rec.mode !== 'UNIQUE') return;
            const primary = lod0 || base;
            if (!primary) return;

            if (hasWall(rec.wallId)) {
                this._placeHoleModel(rec, primary, lod1 as THREE.Object3D | null);
                if (rec.lodObject) {
                    rec.lodObject.userData._loaded = true;
                }
            }
        }).catch(err => console.error('[HoleManager] Unique GLB failed:', baseUrl, err));
    }

    applyHoleMaterials(holeId: string, materials: Record<string, any>): void {
        const rec = this._records.get(holeId);
        if (!rec) return;

        rec.wireData.materials = materials;

        // Keep lodObject.userData.materials in sync so the material editor
        // can read saved overrides when re-opened.
        if (rec.lodObject) {
            rec.lodObject.userData.materials = materials;
        }

        const matHash = computeMaterialHash(materials);
        
        if (matHash !== 'default' && rec.mode === 'INSTANCED') {
            this._removeInstancedSlot(rec);
            rec.mode = 'UNIQUE';
            this._spawnUnique(rec, () => true); // Assume wall still exists
        } else if (matHash === 'default' && rec.mode === 'UNIQUE' && this._selectHoleId !== holeId) {
            if (rec.lodObject) {
                this.scene.remove(rec.lodObject);
                disposeObject(rec.lodObject);
                rec.lodObject = null;
            }
            rec.mode = 'INSTANCED';
            this._spawnInstanced(rec, matHash);
        } else if (rec.mode === 'UNIQUE' && rec.lodObject) {
            applyItemMaterialOverrides(rec.lodObject, materials);
        }
    }

    private _removeInstancedSlot(rec: HoleRecord): void {
        if (rec.groupKey && rec.slotIndex >= 0) {
            this._igm.getGroup(rec.groupKey)?.removeInstance(rec.slotIndex);
            rec.groupKey = null;
            rec.slotIndex = -1;
        }
    }

    removeHoleModels(wallId: string): void {
        const holeIds = this._wallToHoles.get(wallId);
        if (!holeIds) return;
        
        for (const id of holeIds) {
            const rec = this._records.get(id);
            if (!rec) continue;
            
            if (rec.mode === 'INSTANCED') {
                this._removeInstancedSlot(rec);
            } else if (rec.lodObject) {
                this.scene.remove(rec.lodObject);
                disposeObject(rec.lodObject);
            }
            this._records.delete(id);
        }
        this._wallToHoles.delete(wallId);
        this._igm.flush();
    }

    applyHoleHighlight(holeId: string, on: boolean, isSelect: boolean): void {
        if (isSelect) {
            if (this._selectHoleId && this._selectHoleId !== holeId) {
                const prevRec = this._records.get(this._selectHoleId);
                if (prevRec && prevRec.mode === 'UNIQUE' && computeMaterialHash(prevRec.wireData.materials) === 'default') {
                    if (prevRec.lodObject) { this.scene.remove(prevRec.lodObject); disposeObject(prevRec.lodObject); prevRec.lodObject = null; }
                    prevRec.mode = 'INSTANCED';
                    this._spawnInstanced(prevRec, 'default');
                }
            }
            this._selectHoleId = on ? holeId : null;
        } else {
            this._hoverHoleId = on ? holeId : null;
        }

        const rec = this._records.get(holeId);
        if (!rec) return;

        if (rec.mode === 'INSTANCED') {
            if (on) {
                this._removeInstancedSlot(rec);
                rec.mode = 'UNIQUE';
                this._spawnUnique(rec, () => true);
            } else {
                this._applyHighlightToInstance(rec);
            }
        } else if (rec.lodObject) {
            this._applyHighlightToObject(rec.lodObject, on, isSelect);
        }
    }

    private _applyHighlightToInstance(rec: HoleRecord): void {
        const isHover = this._hoverHoleId === rec.id;
        const isSelect = this._selectHoleId === rec.id;
        if ((isHover || isSelect) && rec.mode === 'INSTANCED') {
            this._removeInstancedSlot(rec);
            rec.mode = 'UNIQUE';
            this._spawnUnique(rec, () => true);
        }
    }

    private _applyHighlightToObject(group: THREE.Object3D, on: boolean, isSelect: boolean): void {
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

    findHoleGroup(holeId: string): THREE.Group | null {
        const rec = this._records.get(holeId);
        if (rec && rec.mode === 'UNIQUE' && rec.lodObject) return rec.lodObject as THREE.Group;
        return null;
    }

    dispose(): void {
        this._records.forEach(rec => {
            if (rec.lodObject) {
                this.scene.remove(rec.lodObject);
                disposeObject(rec.lodObject);
            }
        });
        this._records.clear();
        this._wallToHoles.clear();
        this._igm.dispose();
        this._hoverHoleId = null;
        this._selectHoleId = null;
    }

    private _placeHoleModel(
        rec: HoleRecord,
        lod0: THREE.Object3D,
        lod1: THREE.Object3D | null
    ): void {
        const hole = rec.wireData;
        const w = sc(hole.width);
        const h = sc(hole.height);
        const d = sc(hole.thickness);
        const alt = sc(hole.altitude);

        const lod = new THREE.LOD();

        lod0.scale.set(1, 1, 1);
        lod0.position.set(0, 0, 0);
        lod0.updateMatrixWorld(true);

        const bbox = new THREE.Box3();
        lod0.traverse(child => { if ((child as THREE.Mesh).isMesh) bbox.expandByObject(child); });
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
            // Use buildSafeGLBMaterialSlot to get fully isolated MeshStandardMaterial
            // instances — prevents emissive highlight & custom material bleeding
            // across all instances of the same cached GLB asset.
            m.material = buildSafeGLBMaterialSlot(m.material) as any;
            m.castShadow = true; m.receiveShadow = false;
        });

        lod.addLevel(cloned0, 0);

        if (lod1) {
            const cloned1 = lod1.clone(true);
            cloned1.scale.set(scaleX * fx, scaleY, scaleZ * fz);
            cloned1.position.set(-center.x * scaleX * fx, -center.y * scaleY, -center.z * scaleZ * fz);
            cloned1.traverse(child => {
                const m = child as THREE.Mesh;
                if (m.isMesh) {
                    m.material = buildSafeGLBMaterialSlot(m.material) as any;
                    m.castShadow = true; m.receiveShadow = false;
                }
            });
            lod.addLevel(cloned1, 8);
        }

        const proxyGeo = new THREE.BoxGeometry(w, h, d);
        const proxyMat = new THREE.MeshStandardMaterial({ color: 0xc8b89a, roughness: 0.9 });
        const proxy = new THREE.Mesh(proxyGeo, proxyMat);
        proxy.position.set(0, 0, 0); 
        lod.addLevel(proxy, lod1 ? 24 : 12);
        
        lod.addLevel(new THREE.Object3D(), 45);

        const group = new THREE.Group();
        group.position.set(rec.pose.x, alt + h / 2 + sc(rec.layerAltitude), rec.pose.z);
        group.rotation.y = rec.pose.rotationY;
        group.name = `hole-${hole.id}`;
        group.userData = {
            glbUrl: hole.glbUrl,
            holeWidth: hole.width,
            holeHeight: hole.height,
            holeThickness: hole.thickness,
            materials: hole.materials ?? undefined,
            isLODGroup: true,
        };
        group.add(lod);

        this.scene.add(group);
        rec.lodObject = group;

        addGlobalEdges(group , false);

        const isHover = this._hoverHoleId === hole.id;
        const isSelect = this._selectHoleId === hole.id;
        if (isHover || isSelect) {
            this._applyHighlightToObject(group, true, isSelect);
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
