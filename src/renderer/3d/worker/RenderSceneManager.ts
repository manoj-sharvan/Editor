import * as THREE from 'three';
import type { WireWall, WireItem, WireArea, WireStructure, WireEntityUpdate } from './protocol';
import { AreaManager } from './managers/areas/AreaManager';
import { ExternalAreaManager } from './managers/areas/ExternalAreaManager';
import { ItemManager } from './managers/assets/ItemManager';
import { WallManager } from './managers/walls/WallManager';
import { HoleManager } from './managers/holes/HoleManager';
import { HighlightManager } from './managers/common/HighlightManager';
import { StructureManager } from './managers/structures/StructureManager';
import { LightSymbolManager } from './managers/lights/LightSymbolManager';

export class RenderSceneManager {
    readonly scene = new THREE.Scene();

    private areaManager: AreaManager;
    private externalAreaManager: ExternalAreaManager;
    private itemManager: ItemManager;
    private holeManager: HoleManager;
    private wallManager: WallManager;
    private highlightManager: HighlightManager;
    private structureManager: StructureManager;
    private lightSymbolManager: LightSymbolManager;

    private _cachedSunLight: THREE.DirectionalLight | null = null;
    private _raycaster = new THREE.Raycaster();
    private _ndcVec = new THREE.Vector2();


    constructor() {
        this.areaManager = new AreaManager(this.scene);
        this.externalAreaManager = new ExternalAreaManager(this.scene);
        this.itemManager = new ItemManager(this.scene);
        this.holeManager = new HoleManager(this.scene);
        this.wallManager = new WallManager(this.scene, this.holeManager);
        this.highlightManager = new HighlightManager(this.scene, this.wallManager, this.holeManager, this.areaManager, this.externalAreaManager);
        this.structureManager = new StructureManager(this.scene);
        this.lightSymbolManager = new LightSymbolManager(this.scene);
    }

    setSunLight(light: THREE.DirectionalLight): void {
        this._cachedSunLight = light;
        this.wallManager.setSunLight(light);
    }

    updateLOD(camera: THREE.Camera): void {
        this.itemManager.updateLOD(camera);
        this.holeManager.updateLOD(camera);
    }

    /** Upload dirty InstancedMesh matrices to GPU — call once per frame. */
    flushInstanced(): void {
        this.itemManager.getInstanceGroupManager().flush();
    }

    getInstanceGroupManager() {
        return this.itemManager.getInstanceGroupManager();
    }

    private _frustum = new THREE.Frustum();
    private _projMatrix = new THREE.Matrix4();
    private _sphere = new THREE.Sphere();

    private _intersectsGroup(group: THREE.Object3D): boolean {
        // If it's a Mesh with geometry, we can use intersectsObject directly
        if ((group as THREE.Mesh).isMesh && (group as THREE.Mesh).geometry) {
            return this._frustum.intersectsObject(group);
        }

        if (!group.userData.localSphere) {
            // Compute local bounding sphere and cache it
            const oldPos = group.position.clone();
            const oldQuat = group.quaternion.clone();
            const oldScale = group.scale.clone();
            
            group.position.set(0, 0, 0);
            group.quaternion.identity();
            group.scale.set(1, 1, 1);
            group.updateMatrixWorld(true);
            
            const box = new THREE.Box3().setFromObject(group);
            const sphere = new THREE.Sphere();
            
            if (!box.isEmpty()) {
                box.getBoundingSphere(sphere);
            } else {
                sphere.radius = 2; // fallback 2m radius
            }
            
            // Restore transform
            group.position.copy(oldPos);
            group.quaternion.copy(oldQuat);
            group.scale.copy(oldScale);
            group.updateMatrixWorld(true);
            
            group.userData.localSphere = sphere;
        }

        this._sphere.copy(group.userData.localSphere).applyMatrix4(group.matrixWorld);
        return this._frustum.intersectsSphere(this._sphere);
    }

    updateVisibility(camera: THREE.Camera): void {
        this.areaManager.updateVisibility(camera);

        // Build frustum
        this._projMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this._frustum.setFromProjectionMatrix(this._projMatrix);

        // Frustum cull items
        this.itemManager.getItems().forEach((lod) => {
            const baseVisible = lod.userData.visible !== false;
            lod.visible = baseVisible && this._intersectsGroup(lod);
        });

        // Frustum cull structures
        this.structureManager.getStructures().forEach((group) => {
            const baseVisible = group.userData.visible !== false;
            group.visible = baseVisible && this._intersectsGroup(group);
        });

        // Frustum cull holes
        this.holeManager.getHoleModels().forEach((lists) => {
            lists.forEach(group => {
                const baseVisible = group.userData.visible !== false;
                group.visible = baseVisible && this._intersectsGroup(group);
            });
        });

        // Frustum cull walls (using bounding spheres via intersectObject, assuming walls have them)
        this.wallManager.getWallMeshes().forEach((mesh) => {
            const baseVisible = mesh.userData.visible !== false;
            mesh.visible = baseVisible && this._frustum.intersectsObject(mesh);
        });
    }

    // ── Walls ─────────────────────────────────────────────────────────────

    addWall(data: WireWall): void { this.wallManager.addWall(data); }
    updateWall(update: WireEntityUpdate): void { this.wallManager.updateWall(update); }
    removeWall(id: string): void { this.wallManager.removeWall(id); }
    mergeStaticWalls(): void { this.wallManager.mergeStaticWalls(); }
    setWallTransparency(transparent: boolean): void { this.wallManager.setWallTransparency(transparent); }
    getNearbyWalls(x: number, z: number, radius: number) { return this.wallManager.getNearbyWalls(x, z, radius); }

    // ── Items ─────────────────────────────────────────────────────────────

    addItem(data: WireItem): void { this.itemManager.addItem(data); }
    updateItem(update: WireEntityUpdate): void { this.itemManager.updateItem(update); }
    removeItem(id: string): void { this.itemManager.removeItem(id); }
    setItemHover(itemId: string | null): void { this.itemManager.setItemHover(itemId); }
    setItemSelected(itemId: string | null): void { this.itemManager.setItemSelected(itemId); }
    setItemsSelected(itemIds: string[]): void { this.itemManager.setItemsSelected(itemIds); }
    getItemWorldPos(itemId: string): THREE.Vector3 | null { return this.itemManager.getItemWorldPos(itemId); }
    setItemPosition(itemId: string, x: number, y: number, z: number): void { this.itemManager.setItemPosition(itemId, x, y, z); }
    setItemRotationY(itemId: string, radY: number): void { this.itemManager.setItemRotationY(itemId, radY); }
    setItemRotation(itemId: string, rx: number, ry: number, rz: number): void { this.itemManager.setItemRotation(itemId, rx, ry, rz); }
    getItems() { return this.itemManager.getItems(); }
    getWallMeshes(): THREE.Mesh[] { return this.wallManager.getWallMeshes(); }
    getInteractableMeshes(): THREE.Mesh[] {
        return [
            ...this.wallManager.getWallMeshes(),
            ...this.areaManager.getMeshes(),
            ...this.externalAreaManager.getMeshes()
        ];
    }
    findHoleGroup(holeId: string): THREE.Group | null { return this.holeManager.findHoleGroup(holeId); }

    // ── Areas & External Areas ─────────────────────────────────────────────────────────────

    addArea(data: WireArea): void {
        if (data.type === 'externalArea') this.externalAreaManager.addArea(data);
        else this.areaManager.addArea(data);
    }
    updateArea(update: WireEntityUpdate): void {
        if (this.externalAreaManager.getAreas().has(update.id)) this.externalAreaManager.updateArea(update);
        else this.areaManager.updateArea(update);
    }
    removeArea(id: string): void {
        if (this.externalAreaManager.getAreas().has(id)) this.externalAreaManager.removeArea(id);
        else this.areaManager.removeArea(id);
    }
    getAreas() {
        return this.areaManager.getAreas();
    }

    // ── Structures ────────────────────────────────────────────────────────

    addStructure(data: WireStructure): void { this.structureManager.addStructure(data); }
    updateStructure(update: WireEntityUpdate): void { this.structureManager.updateStructure(update); }
    removeStructure(id: string): void { this.structureManager.removeStructure(id); }
    setStructureHover(id: string | null): void { this.structureManager.setHover(id); }
    setStructureSelected(id: string | null): void { this.structureManager.setSelected(id); }
    setStructuresSelected(ids: string[]): void { this.structureManager.setStructuresSelected(ids); }
    getStructureWorldPos(structureId: string): THREE.Vector3 | null { return this.structureManager.getStructureWorldPos(structureId); }
    setStructurePosition(structureId: string, x: number, y: number, z: number): void { this.structureManager.setStructurePosition(structureId, x, y, z); }
    setStructureRotationY(structureId: string, radY: number): void { this.structureManager.setStructureRotationY(structureId, radY); }
    setStructureRotation(structureId: string, rx: number, ry: number, rz: number): void { this.structureManager.setStructureRotation(structureId, rx, ry, rz); }
    getStructures() { return this.structureManager.getStructures(); }

    // ── Custom Lights ─────────────────────────────────────────────────────

    addCustomLight(data: any): void { this.lightSymbolManager.addSymbol(data); }
    updateCustomLight(update: WireEntityUpdate): void {
        if (update.changes) {
            this.lightSymbolManager.updateSymbol(update.id, update.changes as any);
        }
    }
    removeCustomLight(id: string): void { this.lightSymbolManager.removeSymbol(id); }
    getCustomLightWorldPos(id: string): THREE.Vector3 | null {
        const group = this.lightSymbolManager.getSymbol(id);
        return group ? group.position.clone() : null;
    }
    setCustomLightPosition(id: string, x: number, y: number, z: number): void {
        const group = this.lightSymbolManager.getSymbol(id);
        if (group) group.position.set(x, y, z);
    }
    setCustomLightRotationY(id: string, radY: number): void {
        const group = this.lightSymbolManager.getSymbol(id);
        if (group) group.rotation.y = radY;
    }
    getCustomLightRotationY(id: string): number {
        const group = this.lightSymbolManager.getSymbol(id);
        return group ? group.rotation.y : 0;
    }
    getLightSymbolMeshes(): THREE.Mesh[] {
        return this.lightSymbolManager.getRaycastTargets();
    }

    setCustomLightsVisible(v: boolean): void {
        this.lightSymbolManager.setLightsVisible(v);
    }

    setRealisticLightPreview(v: boolean): void {
        this.lightSymbolManager.setRealisticLightPreview(v);
    }

    setCustomLightSelected(id: string | null): void {
        this.lightSymbolManager.setSelected(id);
    }

    // ── Highlights ────────────────────────────────────────────────────────

    updateOutlineResolution(width: number, height: number): void { this.highlightManager.updateOutlineResolution(width, height); }
    setHover(wallId: string | null, faceGroup: number | null, holeId: string | null, areaId: string | null = null, isFloor: boolean | null = null): void { this.highlightManager.setHover(wallId, faceGroup, holeId, areaId, isFloor); }
    setSelected(wallId: string | null, faceGroup: number | null, holeId: string | null, fullWall: boolean, areaId: string | null = null, isFloor: boolean | null = null): void { this.highlightManager.setSelected(wallId, faceGroup, holeId, fullWall, areaId, isFloor); }
    clearAllHighlights(): void { this.highlightManager.clearAllHighlights(); }

    // ── Raycasting ────────────────────────────────────────────────────────

    raycast(
        clientX: number, clientY: number,
        canvasLeft: number, canvasTop: number,
        canvasWidth: number, canvasHeight: number,
        camera: THREE.Camera,
        activeFilter: Set<string> | null = null
    ): { wallId: string | null; itemId: string | null; structureId: string | null; customLightId?: string | null; point: THREE.Vector3; faceNormal: THREE.Vector3 | null; faceGroup: number | null; holeId: string | null; areaId: string | null; isFloor: boolean | null } {
        this._ndcVec.set(
            ((clientX - canvasLeft) / canvasWidth) * 2 - 1,
            -((clientY - canvasTop) / canvasHeight) * 2 + 1,
        );
        this.scene.updateMatrixWorld(true);
        this._raycaster.setFromCamera(this._ndcVec, camera);
        this._raycaster.layers.mask = camera.layers.mask; // Respect camera visibility layers

        const allHits: THREE.Intersection[] = [];

        // ── Custom Lights ────────────────────────────────────────────
        // We check these first so they take priority over other geometry
        const lightObjects = this.lightSymbolManager.getRaycastTargets();
        this._raycaster.intersectObjects(lightObjects, false, allHits);

        // ── Holes (take priority for clicking through walls) ────────────────
        const holeObjects: THREE.Object3D[] = [];
        this.holeManager.getHoleModels().forEach((list) => list.forEach((g) => {
            if (g.visible) holeObjects.push(g);
        }));
        this._raycaster.intersectObjects(holeObjects, true, allHits);

        // ── UNIQUE items (standalone LOD objects) ──────────────────────────
        const itemObjects: THREE.Object3D[] = [];
        this.itemManager.getItems().forEach((lod) => {
            if (lod.visible) itemObjects.push(lod);
        });
        this._raycaster.intersectObjects(itemObjects, true, allHits);

        // ── INSTANCED items & holes (InstancedMesh batch) ──────────────────────────
        const itemInstances = this.itemManager.getInstanceGroupManager().getAllInstancedMeshes();
        const holeInstances = this.holeManager.getInstanceGroupManager().getAllInstancedMeshes();
        const instancedMeshes = [...itemInstances, ...holeInstances];
        
        if (instancedMeshes.length > 0) {
            const instanceHits: THREE.Intersection[] = [];
            this._raycaster.intersectObjects(instancedMeshes, false, instanceHits);
            for (const hit of instanceHits) {
                if (hit.instanceId !== undefined) {
                    const instancedMesh = hit.object as THREE.InstancedMesh;
                    const groupKey = instancedMesh.userData.groupKey as string;
                    
                    if (itemInstances.includes(instancedMesh)) {
                        const instanceId = this.itemManager.getInstanceGroupManager()
                            .getInstanceIdBySlot(groupKey, hit.instanceId);
                        if (instanceId && (!activeFilter || activeFilter.has(instanceId))) {
                            // Tag the object so the sorting loop can identify it
                            const dummyObj = new THREE.Object3D();
                            dummyObj.name = `item-${instanceId}`;
                            dummyObj.matrixWorld.copy(instancedMesh.matrixWorld);
                            allHits.push({ ...hit, object: dummyObj });
                        }
                    } else if (holeInstances.includes(instancedMesh)) {
                        const instanceId = this.holeManager.getInstanceGroupManager()
                            .getInstanceIdBySlot(groupKey, hit.instanceId);
                        if (instanceId && (!activeFilter || activeFilter.has(instanceId))) {
                            const dummyObj = new THREE.Object3D();
                            dummyObj.name = `hole-${instanceId}`;
                            dummyObj.matrixWorld.copy(instancedMesh.matrixWorld);
                            allHits.push({ ...hit, object: dummyObj });
                        }
                    }
                }
            }
        }

        // ── Structures ───────────────────────────────────────────────
        const structureObjects: THREE.Object3D[] = [];
        this.structureManager.getStructures().forEach(group => {
            if (group.visible) structureObjects.push(group);
        });
        this._raycaster.intersectObjects(structureObjects, true, allHits);



        // ── Walls & Areas ──────────────────────────────────────────────
        const wallMeshes = this.wallManager.getWallMeshes();
        const areaMeshes = this.areaManager.getMeshes();
        const extAreaMeshes = this.externalAreaManager.getMeshes();
        const combinedMeshes = [...wallMeshes, ...areaMeshes, ...extAreaMeshes];
        this._raycaster.intersectObjects(combinedMeshes, false, allHits);

        if (allHits.length === 0) {
            return { wallId: null, itemId: null, structureId: null, point: new THREE.Vector3(), faceNormal: null, faceGroup: null, holeId: null, areaId: null, isFloor: null };
        }

        // Sort all hits by distance
        allHits.sort((a, b) => a.distance - b.distance);

        // Find first valid hit
        for (const hit of allHits) {
            let obj: THREE.Object3D | null = hit.object;
            let hitItemId: string | null = null;
            let hitStructureId: string | null = null;
            let hitHoleId: string | null = null;
            
            while (obj) {
                // Check Item
                if (obj.name.startsWith('item-')) {
                    hitItemId = obj.name.slice('item-'.length);
                    if (activeFilter && !activeFilter.has(hitItemId)) { hitItemId = null; obj = obj.parent; continue; }
                    const faceNormal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : null;
                    return { wallId: null, itemId: hitItemId, structureId: null, point: hit.point, faceNormal, faceGroup: null, holeId: null, areaId: null, isFloor: null };
                }
                // Check Structure
                if (obj.name.startsWith('structure-')) {
                    hitStructureId = obj.name.slice('structure-'.length);
                    if (activeFilter && !activeFilter.has(hitStructureId)) { hitStructureId = null; obj = obj.parent; continue; }
                    const faceNormal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : null;
                    return { wallId: null, itemId: null, structureId: hitStructureId, point: hit.point, faceNormal, faceGroup: null, holeId: null, areaId: null, isFloor: null };
                }
                // Check Hole
                if (obj.name.startsWith('hole-')) {
                    hitHoleId = obj.name.slice('hole-'.length);
                    if (activeFilter && !activeFilter.has(hitHoleId)) { hitHoleId = null; obj = obj.parent; continue; }
                    const faceNormal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : null;
                    return { wallId: null, itemId: null, structureId: null, point: hit.point, faceNormal, faceGroup: null, holeId: hitHoleId, areaId: null, isFloor: null };
                }
                // Check Custom Light
                if (obj.userData?.type === 'customLight') {
                    const lightId = obj.userData.id;
                    if (activeFilter && !activeFilter.has(lightId)) { obj = obj.parent; continue; }
                    return { wallId: null, itemId: null, structureId: null, customLightId: lightId, point: hit.point, faceNormal: null, faceGroup: null, holeId: null, areaId: null, isFloor: null };
                }
                obj = obj.parent;
            }

            // Check Areas
            if (hit.object.userData.areaId !== undefined) {
                const areaId = hit.object.userData.areaId;
                if (!activeFilter || activeFilter.has(areaId)) {
                    const faceNormal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : null;
                    return { wallId: null, itemId: null, structureId: null, point: hit.point, faceNormal, faceGroup: null, holeId: null, areaId, isFloor: hit.object.userData.isFloor };
                }
            }
            if (hit.object.userData.externalAreaId !== undefined) {
                const areaId = hit.object.userData.externalAreaId;
                if (!activeFilter || activeFilter.has(areaId)) {
                    const faceNormal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : null;
                    return { wallId: null, itemId: null, structureId: null, point: hit.point, faceNormal, faceGroup: null, holeId: null, areaId, isFloor: true };
                }
            }

            // Check Walls
            const wallId = this._findWallIdFromMesh(hit.object as THREE.Mesh);
            if (wallId) {
                if (!activeFilter || activeFilter.has(wallId)) {
                    const faceNormal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : null;
                    const faceGroup = hit.face ? (hit.face.materialIndex < 2 ? hit.face.materialIndex : null) : null;
                    return { wallId, itemId: null, structureId: null, point: hit.point, faceNormal, faceGroup, holeId: null, areaId: null, isFloor: null };
                }
            }
        }

        return { wallId: null, itemId: null, structureId: null, point: allHits[0].point, faceNormal: null, faceGroup: null, holeId: null, areaId: null, isFloor: null };
    }

    private _findWallIdFromMesh(mesh: THREE.Mesh): string | null {
        for (const [id, m] of this.wallManager.getWalls().entries()) {
            if (m === mesh) return id;
        }
        return null;
    }

    // ── Dispose ──────────────────────────────────────────────────────────

    dispose(): void {
        this.highlightManager.dispose();
        this.wallManager.dispose();
        this.holeManager.dispose();
        this.itemManager.dispose();
        this.areaManager.dispose();
        this.externalAreaManager.dispose();
        this.structureManager.dispose();
        this.lightSymbolManager.clearAll();
    }

    clearAllEntities(): void {
        // Dispose all existing objects and reset internal Maps
        this.highlightManager.dispose();
        this.wallManager.dispose();
        this.holeManager.dispose();
        this.itemManager.dispose();
        this.areaManager.dispose();
        this.externalAreaManager.dispose();
        this.structureManager.dispose();
        this.lightSymbolManager.clearAll();

        // Re-create managers with clean state so subsequent SCENE_UPDATE adds work correctly
        this.holeManager = new HoleManager(this.scene);
        this.wallManager = new WallManager(this.scene, this.holeManager);
        this.itemManager = new ItemManager(this.scene);
        this.areaManager = new AreaManager(this.scene);
        this.externalAreaManager = new ExternalAreaManager(this.scene);
        this.highlightManager = new HighlightManager(this.scene, this.wallManager, this.holeManager, this.areaManager, this.externalAreaManager);
        this.structureManager = new StructureManager(this.scene);

        // Restore sun light reference on the new WallManager
        if (this._cachedSunLight) this.wallManager.setSunLight(this._cachedSunLight);
    }
}
