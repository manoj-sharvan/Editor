import * as THREE from 'three';
import type { WireWall, WireItem, WireArea, WireStructure, WireEntityUpdate } from './protocol';
import { AreaManager } from './managers/areas/AreaManager';
import { ExternalAreaManager } from './managers/areas/ExternalAreaManager';
import { ItemManager } from './managers/assets/ItemManager';
import { WallManager } from './managers/walls/WallManager';
import { HoleManager } from './managers/holes/HoleManager';
import { HighlightManager } from './managers/common/HighlightManager';
import { StructureManager } from './managers/structures/StructureManager';
import { sc } from './managers/common/Utils';

export class RenderSceneManager {
    readonly scene = new THREE.Scene();

    private areaManager: AreaManager;
    private externalAreaManager: ExternalAreaManager;
    private itemManager: ItemManager;
    private holeManager: HoleManager;
    private wallManager: WallManager;
    private highlightManager: HighlightManager;
    private structureManager: StructureManager;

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
    }

    setSunLight(light: THREE.DirectionalLight): void {
        this.wallManager.setSunLight(light);
    }

    updateLOD(camera: THREE.Camera): void {
        this.itemManager.updateLOD(camera);
    }

    updateVisibility(camera: THREE.Camera): void {
        this.areaManager.updateVisibility(camera);
    }

    // ── Walls ─────────────────────────────────────────────────────────────

    addWall(data: WireWall): void { this.wallManager.addWall(data); }
    updateWall(update: WireEntityUpdate): void { this.wallManager.updateWall(update); }
    removeWall(id: string): void { this.wallManager.removeWall(id); }
    setWallTransparency(transparent: boolean): void { this.wallManager.setWallTransparency(transparent); }
    getNearbyWalls(x: number, z: number, radius: number) { return this.wallManager.getNearbyWalls(x, z, radius); }

    // ── Items ─────────────────────────────────────────────────────────────

    addItem(data: WireItem): void { this.itemManager.addItem(data); }
    updateItem(update: WireEntityUpdate): void { this.itemManager.updateItem(update); }
    removeItem(id: string): void { this.itemManager.removeItem(id); }
    setItemHover(itemId: string | null): void { this.itemManager.setItemHover(itemId); }
    setItemSelected(itemId: string | null): void { this.itemManager.setItemSelected(itemId); }
    getItemWorldPos(itemId: string): THREE.Vector3 | null { return this.itemManager.getItemWorldPos(itemId); }
    setItemPosition(itemId: string, x: number, y: number, z: number): void { this.itemManager.setItemPosition(itemId, x, y, z); }
    setItemRotationY(itemId: string, radY: number): void { this.itemManager.setItemRotationY(itemId, radY); }
    getItems() { return this.itemManager.getItems(); }
    getWallMeshes(): THREE.Mesh[] { return this.wallManager.getWallMeshes(); }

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

    // ── Structures ────────────────────────────────────────────────────────

    addStructure(data: WireStructure): void { this.structureManager.addStructure(data); }
    updateStructure(update: WireEntityUpdate): void { this.structureManager.updateStructure(update); }
    removeStructure(id: string): void { this.structureManager.removeStructure(id); }
    setStructureHover(id: string | null): void { this.structureManager.setHover(id); }
    setStructureSelected(id: string | null): void { this.structureManager.setSelected(id); }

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
    ): { wallId: string | null; itemId: string | null; structureId: string | null; point: THREE.Vector3; faceNormal: THREE.Vector3 | null; faceGroup: number | null; holeId: string | null; areaId: string | null; isFloor: boolean | null } {
        this._ndcVec.set(
            ((clientX - canvasLeft) / canvasWidth) * 2 - 1,
            -((clientY - canvasTop) / canvasHeight) * 2 + 1,
        );
        this._raycaster.setFromCamera(this._ndcVec, camera);

        // ── Holes ──────────────────────────────────────────────────
        const holeObjects: THREE.Object3D[] = [];
        this.holeManager.getHoleModels().forEach((list: THREE.Object3D[]) => list.forEach((g: THREE.Object3D) => holeObjects.push(g)));
        const holeHits = this._raycaster.intersectObjects(holeObjects, true);
        if (holeHits.length > 0) {
            let obj: THREE.Object3D | null = holeHits[0].object;
            while (obj) {
                if (obj.name.startsWith('hole-')) {
                    const holeId = obj.name.slice('hole-'.length);
                    return { wallId: null, itemId: null, structureId: null, point: holeHits[0].point, faceNormal: null, faceGroup: null, holeId, areaId: null, isFloor: null };
                }
                obj = obj.parent;
            }
            const hitObj = holeHits[0].object;
            for (const list of this.holeManager.getHoleModels().values()) {
                for (const group of list) {
                    if (group.name.startsWith('hole-')) {
                        let cur: THREE.Object3D | null = hitObj;
                        while (cur) {
                            if (cur === group) {
                                const holeId = group.name.slice('hole-'.length);
                                return { wallId: null, itemId: null, structureId: null, point: holeHits[0].point, faceNormal: null, faceGroup: null, holeId, areaId: null, isFloor: null };
                            }
                            cur = cur.parent;
                        }
                    }
                }
            }
        }

        // ── Items ──────────────────────────────────────────────────
        const itemObjects: THREE.Object3D[] = [];
        this.itemManager.getItems().forEach((lod: THREE.LOD) => itemObjects.push(lod));
        const itemHits = this._raycaster.intersectObjects(itemObjects, true);
        if (itemHits.length > 0) {
            let obj: THREE.Object3D | null = itemHits[0].object;
            while (obj) {
                if (obj.name.startsWith('item-')) {
                    const itemId = obj.name.slice('item-'.length);
                    return { wallId: null, itemId, structureId: null, point: itemHits[0].point, faceNormal: null, faceGroup: null, holeId: null, areaId: null, isFloor: null };
                }
                obj = obj.parent;
            }
        }

        // ── Structures ───────────────────────────────────────────────
        const structureObjects: THREE.Object3D[] = [];
        this.structureManager.getStructures().forEach(group => structureObjects.push(group));
        const structureHits = this._raycaster.intersectObjects(structureObjects, true);
        if (structureHits.length > 0) {
            let obj: THREE.Object3D | null = structureHits[0].object;
            while (obj) {
                // userData is set on the root group in StructureManager
                if (obj.userData && obj.userData.type === 'structure' && obj.userData.id) {
                    return { wallId: null, itemId: null, structureId: obj.userData.id, point: structureHits[0].point, faceNormal: null, faceGroup: null, holeId: null, areaId: null, isFloor: null };
                }
                obj = obj.parent;
            }
        }

        // ── Walls & Areas (Combined to natively sort by distance) ─────────
        const wallMeshes = this.wallManager.getWallMeshes();
        const areaMeshes = this.areaManager.getMeshes();
        const extAreaMeshes = this.externalAreaManager.getMeshes();

        const combinedMeshes = [...wallMeshes, ...areaMeshes, ...extAreaMeshes];
        if (combinedMeshes.length === 0) return { wallId: null, itemId: null, structureId: null, point: new THREE.Vector3(), faceNormal: null, faceGroup: null, holeId: null, areaId: null, isFloor: null };

        const hits = this._raycaster.intersectObjects(combinedMeshes, false);
        if (hits.length === 0) return { wallId: null, itemId: null, structureId: null, point: new THREE.Vector3(), faceNormal: null, faceGroup: null, holeId: null, areaId: null, isFloor: null };


        const hit = hits[0];

        // 1. Check if the closest hit is an Area or ExternalArea
        if (hit.object.userData.areaId !== undefined) {
            const faceNormal = hit.face
                ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
                : null;
            return {
                wallId: null,
                itemId: null,
                structureId: null,
                point: hit.point,
                faceNormal,
                faceGroup: null,
                holeId: null,
                areaId: hit.object.userData.areaId,
                isFloor: hit.object.userData.isFloor,
            };
        }
        if (hit.object.userData.externalAreaId !== undefined) {
            const faceNormal = hit.face
                ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
                : null;
            return {
                wallId: null,
                itemId: null,
                structureId: null,
                point: hit.point,
                faceNormal,
                faceGroup: null,
                holeId: null,
                areaId: hit.object.userData.externalAreaId, // Treated same as regular area ID!
                isFloor: true, 
            };
        }

        // Otherwise it's a Wall
        const faceNormal = hit.face
            ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
            : null;

        const faceGroup: number | null = hit.face ? (hit.face.materialIndex < 2 ? hit.face.materialIndex : null) : null;

        let bestWallId: string | null = null;
        let bestDist = Infinity;
        this.wallManager.getWalls().forEach((mesh, wallId) => {
            const data = mesh.userData as WireWall;
            if (!data.footprint || data.footprint.length < 8) return;
            const ax = sc(data.footprint[0]), az = sc(data.footprint[1]);
            const bx = sc(data.footprint[2]), bz = sc(data.footprint[3]);
            const wallH = sc(data.height);
            const ddx = bx - ax, ddz = bz - az;
            const lenSq = ddx * ddx + ddz * ddz;
            if (lenSq < 1e-8) return;
            const t = Math.max(0, Math.min(1, ((hit.point.x - ax) * ddx + (hit.point.z - az) * ddz) / lenSq));
            const cy = Math.max(0, Math.min(wallH, hit.point.y));
            const d3 = Math.sqrt((hit.point.x - (ax + t * ddx)) ** 2 + (hit.point.y - cy) ** 2 + (hit.point.z - (az + t * ddz)) ** 2);
            const wallT = sc(data.thickness ?? 200);
            const normDist = d3 / wallT;
            if (normDist < bestDist) { bestDist = normDist; bestWallId = wallId; }
        });

        return { wallId: bestWallId, itemId: null, structureId: null, point: hit.point, faceNormal, faceGroup, holeId: null, areaId: null, isFloor: null };
    }

    // ── Dispose ──────────────────────────────────────────────────────────

    dispose(): void {
        this.highlightManager.dispose();
        this.wallManager.dispose();
        this.holeManager.dispose();
        this.itemManager.dispose();
        this.areaManager.dispose();
        this.structureManager.dispose();
    }

    clearAllEntities(): void {
        this.dispose();
    }
}
