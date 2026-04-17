import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { HoleManager } from '../holes/HoleManager';
import type { WallManager } from '../walls/WallManager';
import type { AreaManager } from '../areas/AreaManager';
import type { ExternalAreaManager } from '../areas/ExternalAreaManager';

export class HighlightManager {
    private _outlines = new Map<string, LineSegments2>();
    private _outlineRes = new THREE.Vector2(1280, 720);
    private _hoverKey: string | null = null;
    private _selectKey: string | null = null;
    private _hoverHoleId: string | null = null;
    private _selectHoleId: string | null = null;
    private _hoverAreaId: string | null = null;
    private _hoverAreaIsFloor: boolean | null = null;
    private _selectAreaId: string | null = null;
    private _selectAreaIsFloor: boolean | null = null;
    private readonly scene: THREE.Scene;
    private readonly wallManager: WallManager;
    private readonly holeManager: HoleManager;
    private readonly areaManager: AreaManager;
    private readonly externalAreaManager: ExternalAreaManager;

    constructor(
        scene: THREE.Scene,
        wallManager: WallManager,
        holeManager: HoleManager,
        areaManager: AreaManager,
        externalAreaManager: ExternalAreaManager
    ) {
        this.scene = scene;
        this.wallManager = wallManager;
        this.holeManager = holeManager;
        this.areaManager = areaManager;
        this.externalAreaManager = externalAreaManager;
    }

    updateOutlineResolution(width: number, height: number): void {
        this._outlineRes.set(width, height);
        this._outlines.forEach(ls => {
            (ls.material as LineMaterial).resolution.set(width, height);
        });
    }

    setHover(wallId: string | null, faceGroup: number | null, holeId: string | null, areaId: string | null = null, isFloor: boolean | null = null): void {
        // Clear previous wall hover outline
        if (this._hoverKey) {
            const ol = this._outlines.get(this._hoverKey);
            if (ol) ol.visible = false;
            this._hoverKey = null;
        }
        // Clear previous hole hover
        if (this._hoverHoleId) {
            this.holeManager.applyHoleHighlight(this._hoverHoleId, false, false);
            this._hoverHoleId = null;
        }
        // Clear previous area hover outline (only if it's not also the selected area)
        if (this._hoverAreaId !== null) {
            const prevKey = `area-${this._hoverAreaId}-${this._hoverAreaIsFloor}`;
            // Only hide if this outline is not the selected one
            const selKey = `area-${this._selectAreaId}-${this._selectAreaIsFloor}`;
            if (prevKey !== selKey) {
                const ol = this._outlines.get(prevKey);
                if (ol) ol.visible = false;
            }
            this._hoverAreaId = null;
            this._hoverAreaIsFloor = null;
        }

        if (holeId) {
            this._hoverHoleId = holeId;
            this.holeManager.applyHoleHighlight(holeId, true, false);
            return;
        }

        if (areaId) {
            const key = `area-${areaId}-${isFloor}`;
            // Don't re-apply hover style if this area+face is already selected
            const selKey = `area-${this._selectAreaId}-${this._selectAreaIsFloor}`;
            if (key === selKey) return;
            const ol = this._getOrBuildAreaOutline(areaId, !!isFloor, false);
            if (ol) {
                ol.visible = true;
                this._hoverAreaId = areaId;
                this._hoverAreaIsFloor = isFloor;
            }
            return;
        }

        if (wallId === null || faceGroup === null) return;

        const selectKey = this._selectKey;
        const key = `${wallId}:${faceGroup}`;
        if (key === selectKey) return;

        const ol = this._getOrBuildOutline(wallId, faceGroup, false);
        if (ol) { ol.visible = true; this._hoverKey = key; }
    }

    setSelected(wallId: string | null, faceGroup: number | null, holeId: string | null, fullWall: boolean, areaId: string | null = null, isFloor: boolean | null = null): void {
        // Clear previous wall selection outlines
        if (this._selectKey && !this._selectKey.startsWith('area-')) {
            const [wid] = this._selectKey.split(':');
            [0, 1].forEach(fg => {
                const ol = this._outlines.get(`${wid}:${fg}`);
                if (ol) ol.visible = false;
            });
            this._selectKey = null;
        }
        // Clear previous area selection outline
        if (this._selectAreaId !== null) {
            const prevKey = `area-${this._selectAreaId}-${this._selectAreaIsFloor}`;
            const ol = this._outlines.get(prevKey);
            if (ol) ol.visible = false;
            this._selectAreaId = null;
            this._selectAreaIsFloor = null;
            if (this._selectKey?.startsWith('area-')) this._selectKey = null;
        }
        // Clear previous hole selection
        if (this._selectHoleId) {
            this.holeManager.applyHoleHighlight(this._selectHoleId, false, true);
            this._selectHoleId = null;
        }

        if (holeId) {
            this._selectHoleId = holeId;
            this.holeManager.applyHoleHighlight(holeId, true, true);
            return;
        }

        if (areaId) {
            this._selectAreaId = areaId;
            this._selectAreaIsFloor = isFloor;
            const key = `area-${areaId}-${isFloor}`;
            const ol = this._getOrBuildAreaOutline(areaId, !!isFloor, true);
            if (ol) { ol.visible = true; this._selectKey = key; }
            return;
        }

        if (wallId === null) return;

        if (fullWall) {
            [0, 1].forEach(fg => {
                const ol = this._getOrBuildOutline(wallId, fg, true);
                if (ol) ol.visible = true;
            });
            this._selectKey = `${wallId}:both`;
        } else if (faceGroup !== null) {
            const ol = this._getOrBuildOutline(wallId, faceGroup, true);
            if (ol) { ol.visible = true; this._selectKey = `${wallId}:${faceGroup}`; }
        }

        // Also clear any hover outline that overlaps the new selection
        if (this._hoverKey) {
            const ol = this._outlines.get(this._hoverKey);
            if (ol) ol.visible = false;
            this._hoverKey = null;
        }
    }

    clearAllHighlights(): void {
        this.setHover(null, null, null);
        this.setSelected(null, null, null, false);
    }

    dispose(): void {
        this._outlines.forEach(ls => {
            this.scene.remove(ls);
            ls.geometry.dispose();
            (ls.material as LineMaterial).dispose();
        });
        this._outlines.clear();
    }

    private _getOrBuildAreaOutline(areaId: string, isFloor: boolean, isSelect: boolean): LineSegments2 | null {
        const key = `area-${areaId}-${isFloor}`;
        
        // Use getAreaMesh() so we can build the outline even when the mesh is
        // temporarily hidden by updateVisibility() (e.g. floor when cam is below ground).
        let mesh = this.areaManager.getAreaMesh(areaId, isFloor);
        if (!mesh) {
            const ext = this.externalAreaManager.getAreas().get(areaId);
            if (ext && ext.mesh) mesh = ext.mesh;
        }
        if (!mesh) return null;

        if (this._outlines.has(key)) {
            const existing = this._outlines.get(key)!;
            const mat = existing.material as LineMaterial;
            mat.color.set(isSelect ? 0x00cc44 : 0x6dff6d);
            existing.position.y = mesh.position.y;
            return existing;
        }
        
        const geo = mesh.geometry as THREE.BufferGeometry;
        const pos = geo.getAttribute('position') as THREE.BufferAttribute;
        const idx = geo.getIndex();
        if (!pos || !idx) return null;

        const OFFSET = 0.005;
        const groups = geo.groups; // area only has 2 groups: 0 (face), 1 (side)
        if (!groups || groups.length === 0) return null;
        
        const faceGrp = groups[0]; // the top/bottom face
        const edges: number[] = [];
        
        const normY = isFloor ? 1 : -1;

        // Collect contour edges
        const edgeMap = new Map<string, { count: number; coords: number[] }>();
        const hashPtRound = (x: number, y: number, z: number) => `${Math.round(x*1000)},${Math.round(y*1000)},${Math.round(z*1000)}`;
        
        for (let i = faceGrp.start; i < faceGrp.start + faceGrp.count; i += 3) {
            const ia = idx.getX(i), ib = idx.getX(i + 1), ic = idx.getX(i + 2);
            const tri = [ia, ib, ic];
            for (let e = 0; e < 3; e++) {
                const vi0 = tri[e], vi1 = tri[(e+1)%3];
                const x0 = pos.getX(vi0), y0 = pos.getY(vi0), z0 = pos.getZ(vi0);
                const x1 = pos.getX(vi1), y1 = pos.getY(vi1), z1 = pos.getZ(vi1);
                
                const h0 = hashPtRound(x0, y0, z0);
                const h1 = hashPtRound(x1, y1, z1);
                const ekey = h0 < h1 ? `${h0}|${h1}` : `${h1}|${h0}`;
                if (!edgeMap.has(ekey)) {
                    edgeMap.set(ekey, { count: 1, coords: [
                        x0, y0 + normY * OFFSET, z0,
                        x1, y1 + normY * OFFSET, z1
                    ]});
                } else {
                    edgeMap.get(ekey)!.count++;
                }
            }
        }

        for (const [_, edge] of edgeMap) {
            if (edge.count === 1) edges.push(...edge.coords);
        }

        if (edges.length === 0) return null;

        const lGeo = new LineSegmentsGeometry();
        lGeo.setPositions(edges);

        const mat = new LineMaterial({
            color: isSelect ? 0x00cc44 : 0x6dff6d,
            linewidth: 3,
            worldUnits: false,
        });
        mat.resolution.copy(this._outlineRes);

        const ls = new LineSegments2(lGeo, mat);
        ls.visible = false;
        ls.name = `outline-${key}`;
        ls.frustumCulled = false;
        ls.position.setY(mesh.position.y); // Area ceiling mesh has position offset
        this.scene.add(ls);
        this._outlines.set(key, ls);
        return ls;
    }

    private _getOrBuildOutline(wallId: string, faceGroup: number, isSelect: boolean): LineSegments2 | null {
        const key = `${wallId}:${faceGroup}`;
        const mesh = this.wallManager.getWalls().get(wallId);
        if (!mesh) return null;

        if (this._outlines.has(key)) {
            const existing = this._outlines.get(key)!;
            const mat = existing.material as LineMaterial;
            mat.color.set(isSelect ? 0x00cc44 : 0x6dff6d);
            existing.position.y = mesh.position.y;
            return existing;
        }

        const geo = mesh.geometry as THREE.BufferGeometry;

        const pos = geo.getAttribute('position') as THREE.BufferAttribute;
        const idx = geo.getIndex();
        if (!pos || !idx) return null;

        const OFFSET = 0.003;
        const faceNormalMap = new Map<string, THREE.Vector3>();
        const edgeMap = new Map<string, { count: number; coords: number[] }>();
        const edges: number[] = [];

        const groups = geo.groups.filter(g => g.materialIndex === faceGroup);
        const tempV = new THREE.Vector3();
        const tempN = new THREE.Vector3();
        
        const hashPtRound = (x: number, y: number, z: number) => `${Math.round(x*1000)},${Math.round(y*1000)},${Math.round(z*1000)}`;
        const hashPtKey = (x: number, y: number, z: number) => `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;

        for (const grp of groups) {
            for (let i = grp.start; i < grp.start + grp.count; i += 3) {
                const ia = idx.getX(i), ib = idx.getX(i + 1), ic = idx.getX(i + 2);

                const ax = pos.getX(ia), ay = pos.getY(ia), az = pos.getZ(ia);
                const bx = pos.getX(ib), by = pos.getY(ib), bz = pos.getZ(ib);
                const cx = pos.getX(ic), cy = pos.getY(ic), cz = pos.getZ(ic);

                const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
                const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
                const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
                const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;

                const tri = [ia, ib, ic];
                for (let vi = 0; vi < 3; vi++) {
                    const vidx = tri[vi];
                    const px = pos.getX(vidx), py = pos.getY(vidx), pz = pos.getZ(vidx);
                    const vkey = hashPtKey(px, py, pz);
                    if (!faceNormalMap.has(vkey)) faceNormalMap.set(vkey, new THREE.Vector3());
                    faceNormalMap.get(vkey)!.add(tempN.set(nx / len, ny / len, nz / len));
                }

                for (let e = 0; e < 3; e++) {
                    const vi0 = tri[e], vi1 = tri[(e + 1) % 3];
                    const x0 = pos.getX(vi0), y0 = pos.getY(vi0), z0 = pos.getZ(vi0);
                    const x1 = pos.getX(vi1), y1 = pos.getY(vi1), z1 = pos.getZ(vi1);
                    
                    const h0 = hashPtRound(x0, y0, z0);
                    const h1 = hashPtRound(x1, y1, z1);
                    const ekey = h0 < h1 ? `${h0}|${h1}` : `${h1}|${h0}`;
                    
                    if (!edgeMap.has(ekey)) {
                        edgeMap.set(ekey, { count: 1, coords: [x0, y0, z0, x1, y1, z1] });
                    } else {
                        edgeMap.get(ekey)!.count++;
                    }
                }
            }
        }

        for (const [_, edge] of edgeMap) {
            if (edge.count === 1) {
                edges.push(...edge.coords);
            }
        }

        if (edges.length === 0) return null;

        for (let i = 0; i < edges.length; i += 3) {
            const px = edges[i], py = edges[i + 1], pz = edges[i + 2];
            const vkey = hashPtKey(px, py, pz);
            const n = faceNormalMap.get(vkey);
            if (n) {
                tempV.copy(n).normalize();
                edges[i] += tempV.x * OFFSET;
                edges[i + 1] += tempV.y * OFFSET;
                edges[i + 2] += tempV.z * OFFSET;
            }
        }

        const lGeo = new LineSegmentsGeometry();
        lGeo.setPositions(edges);

        const mat = new LineMaterial({
            color: isSelect ? 0x00cc44 : 0x6dff6d,
            linewidth: 3,
            worldUnits: false,
        });
        mat.resolution.copy(this._outlineRes);

        const ls = new LineSegments2(lGeo, mat);
        ls.visible = false;
        ls.name = `outline-${key}`;
        ls.frustumCulled = false;
        ls.position.y = mesh.position.y;
        this.scene.add(ls);
        this._outlines.set(key, ls);
        return ls;
    }
}
