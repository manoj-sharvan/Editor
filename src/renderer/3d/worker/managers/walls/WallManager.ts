import * as THREE from 'three';
import type { WireWall, WireEntityUpdate, WireWallCustomShape } from '../../protocol';
import { applyBuffers, sc, addGlobalEdges, removeEdgesFromMesh, type GeoBuffers } from '../common/Utils';
import { createMaterial, applyTexture } from '../common/MaterialUtils';
import { buildWallGeometry, mergeGeoBuffers } from './WallBuilder';
import type { HoleManager } from '../holes/HoleManager';

// ── Inline material factory ──
function _wallMat(cfg: any, doubleSide: boolean = false): THREE.MeshStandardMaterial {
    return createMaterial(cfg || {}, doubleSide);
}

// ── Entry storing the base mesh + custom-shape overlay groups ──
interface WallEntry {
    mesh: THREE.Mesh;
    outerShapes: THREE.Mesh[];
    innerShapes: THREE.Mesh[];
}

export class WallManager {
    private walls = new Map<string, WallEntry>();
    private wallMatsTransparent = [createMaterial({ opacity: 0.3 }), createMaterial({ opacity: 0.3 }), createMaterial({ opacity: 0.3 })];
    private wallTransparency = false;
    private sunLight: THREE.DirectionalLight | null = null;
    private chunkMeshes: THREE.Mesh[] = [];

    private readonly scene: THREE.Scene;
    private readonly holeManager: HoleManager;

    constructor(scene: THREE.Scene, holeManager: HoleManager) {
        this.scene = scene;
        this.holeManager = holeManager;
    }

    getWalls() {
        return new Map([...this.walls.entries()].map(([k, v]) => [k, v.mesh]));
    }

    setSunLight(light: THREE.DirectionalLight): void {
        this.sunLight = light;
    }

    setWallTransparency(transparent: boolean): void {
        this.wallTransparency = transparent;
        this.unmergeStaticWalls();
        this.walls.forEach((entry) => {
            const { mesh, data } = { mesh: entry.mesh, data: entry.mesh.userData as WireWall };
            if (transparent) {
                mesh.material = this.wallMatsTransparent;
            } else {
                const outerMat = _wallMat(data.materialOuter);
                const innerMat = _wallMat(data.materialInner);
                const capMat = _wallMat({ color: '#f5f5f5' });
                mesh.material = [outerMat, innerMat, capMat];
                applyTexture(mesh, data.materialOuter ?? {}, 0).catch(() => { });
                applyTexture(mesh, data.materialInner ?? {}, 1).catch(() => { });
            }
            // Hide or show custom shape overlays (they have their own materials)
            for (const m of entry.outerShapes) m.visible = !transparent;
            for (const m of entry.innerShapes) m.visible = !transparent;
        });
    }

    getNearbyWalls(x: number, z: number, radius: number): Array<{ wallId: string; dist: number; snapX: number; snapZ: number; normalX: number; normalZ: number; thickness: number }> {
        const results: Array<{ wallId: string; dist: number; snapX: number; snapZ: number; normalX: number; normalZ: number; thickness: number }> = [];
        this.walls.forEach((entry, wallId) => {
            const mesh = entry.mesh;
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
        return [...this.walls.values()].map(e => e.mesh);
    }

    addWall(data: WireWall): void {
        this.unmergeStaticWalls();
        this.removeWall(data.id);
        if (!data.visible) return;
        const geo = new THREE.BufferGeometry();
        applyBuffers(geo, buildWallGeometry(data.footprint, data.height, data.holes, data.customHeight));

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
        // this.walls.set(data.id, mesh);
        addGlobalEdges(mesh, true);

        if (this.sunLight) this.sunLight.shadow.needsUpdate = true;

        if (!this.wallTransparency) {
            applyTexture(mesh, data.materialOuter ?? {}, 0).catch(() => { });
            applyTexture(mesh, data.materialInner ?? {}, 1).catch(() => { });
        }

        // ── Custom shape overlays ─────────────────────────────────────────────
        const outerShapes = this._buildShapeOverlays(data, 'outer');
        const innerShapes = this._buildShapeOverlays(data, 'inner');
        // Attach overlays to the base mesh so they move with it
        for (const s of [...outerShapes, ...innerShapes]) mesh.add(s);

        this.walls.set(data.id, { mesh, outerShapes, innerShapes });

        this.holeManager.loadHoleModels(data.id, data.footprint, data.holes ?? [], (id: string) => this.walls.has(id), data.layerAltitude ?? 0);
    }

    updateWall(update: WireEntityUpdate): void {
        this.unmergeStaticWalls();
        const entry = this.walls.get(update.id);
        if (!entry) return;
        const { mesh } = entry;

        const ch = update.changes as Partial<WireWall>;
        const prev = mesh.userData as WireWall;

        if (ch.footprint !== undefined || ch.height !== undefined || ch.customHeight !== undefined || ch.holes !== undefined) {
            const footprint = ch.footprint ?? prev.footprint;
            const height = ch.height ?? prev.height;
            const holes = ch.holes ?? prev.holes;
            const customHeightRaw = ch.customHeight !== undefined ? ch.customHeight : prev.customHeight;
            const finalCustomHeight = customHeightRaw === null ? undefined : customHeightRaw;

            removeEdgesFromMesh(mesh);
            applyBuffers(mesh.geometry as THREE.BufferGeometry, buildWallGeometry(footprint, height, holes, finalCustomHeight));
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

        // ── Rebuild custom shape overlays if they changed ─────────────────────
        const merged = mesh.userData as WireWall;
        const shapesChanged =
            ch.customOuterShapes !== undefined ||
            ch.customInnerShapes !== undefined ||
            ch.footprint !== undefined ||
            ch.height !== undefined;

        if (shapesChanged) {
            // Remove old overlays
            for (const s of [...entry.outerShapes, ...entry.innerShapes]) {
                mesh.remove(s);
                s.geometry.dispose();
                const mats = Array.isArray(s.material) ? s.material : [s.material];
                mats.forEach((m: THREE.Material) => m.dispose());
            }
            // Build fresh overlays from merged data
            entry.outerShapes = this._buildShapeOverlays(merged, 'outer');
            entry.innerShapes = this._buildShapeOverlays(merged, 'inner');
            for (const s of [...entry.outerShapes, ...entry.innerShapes]) mesh.add(s);
        }

        if (ch.holes !== undefined || ch.footprint !== undefined) {
            this.holeManager.removeHoleModels(update.id);
            const footprint = (ch.footprint ?? prev.footprint) ?? [];
            const holes = (ch.holes ?? prev.holes) ?? [];
            this.holeManager.loadHoleModels(update.id, footprint, holes, (id: string) => this.walls.has(id), ch.layerAltitude ?? prev.layerAltitude ?? 0);
        }
    }

    removeWall(id: string): void {
        this.unmergeStaticWalls();
        this.holeManager.removeHoleModels(id);
        const entry = this.walls.get(id);
        if (!entry) return;
        const { mesh } = entry;
        // Dispose custom shape overlays
        for (const s of [...entry.outerShapes, ...entry.innerShapes]) {
            s.geometry.dispose();
            const mats = Array.isArray(s.material) ? s.material : [s.material];
            mats.forEach((m: THREE.Material) => m.dispose());
        }
        this.scene.remove(mesh);
        (mesh.geometry as THREE.BufferGeometry).dispose();
        this.walls.delete(id);
    }

    dispose(): void {
        this.unmergeStaticWalls();
        [...this.walls.keys()].forEach(id => this.removeWall(id));
        this.walls.clear();
        this.wallMatsTransparent.forEach(m => m.dispose());
    }

    unmergeStaticWalls(): void {
        if (this.chunkMeshes.length === 0) return;
        
        for (const chunk of this.chunkMeshes) {
            this.scene.remove(chunk);
            chunk.geometry.dispose();
            const mats = Array.isArray(chunk.material) ? chunk.material : [chunk.material];
            mats.forEach(m => m.dispose());
        }
        this.chunkMeshes = [];

        this.walls.forEach(entry => {
            entry.mesh.geometry.setDrawRange(0, Infinity);
        });
    }

    mergeStaticWalls(): void {
        this.unmergeStaticWalls();
        if (this.wallTransparency || this.walls.size === 0) return;

        const groups = new Map<string, {
            data: WireWall;
            buffers: GeoBuffers[];
        }>();

        this.walls.forEach(entry => {
            const data = entry.mesh.userData as WireWall;
            if (!data.visible) return;

            // Generate GeoBuffers for this wall
            const buffers = buildWallGeometry(data.footprint, data.height, data.holes, data.customHeight);
            
            // Adjust buffers to match world altitude if layerAltitude exists
            const alt = sc(data.layerAltitude ?? 0);
            if (alt !== 0) {
                for (let i = 1; i < buffers.position.length; i += 3) {
                    buffers.position[i] += alt;
                }
            }

            // Simple hash of material state
            const hash = JSON.stringify({ o: data.materialOuter, i: data.materialInner });
            
            if (!groups.has(hash)) {
                groups.set(hash, { data, buffers: [] });
            }
            groups.get(hash)!.buffers.push(buffers);
            
            // Hide the base mesh geometry so it doesn't render, but children (shapes) still do!
            entry.mesh.geometry.setDrawRange(0, 0);
        });

        groups.forEach(group => {
            const merged = mergeGeoBuffers(group.buffers);
            if (!merged) return;

            const geo = new THREE.BufferGeometry();
            applyBuffers(geo, merged);

            const outerMat = _wallMat(group.data.materialOuter);
            const innerMat = _wallMat(group.data.materialInner);
            const capMat = _wallMat({ color: '#f5f5f5' });
            
            const chunk = new THREE.Mesh(geo, [outerMat, innerMat, capMat]);
            chunk.name = 'wall-chunk';
            chunk.castShadow = true;
            chunk.receiveShadow = true;
            chunk.frustumCulled = false;
            
            applyTexture(chunk, group.data.materialOuter ?? {}, 0).catch(() => {});
            applyTexture(chunk, group.data.materialInner ?? {}, 1).catch(() => {});

            this.scene.add(chunk);
            this.chunkMeshes.push(chunk);
        });
    }

    // ── Custom shape overlay builder ───────────────────────────────────────────
    //
    // Wall custom shapes are stored in the Material Editor's UV-space:
    //   x = distance along the wall centre-line from the left vertex (mm)
    //   y = height from the floor (mm)
    //
    // Strategy:
    //   1. Compute the outer (or inner) face's 3D corners from the footprint.
    //   2. Build a pair of basis vectors: `uAxis` (along wall) and `vAxis` (up).
    //   3. For each shape point, lerp along uAxis and vAxis to get world XZ.
    //   4. Triangulate the polygon via ShapeUtils.triangulateShape.
    //   5. Offset by a tiny epsilon on the normal so z-fighting is avoided.
    //
    private _buildShapeOverlays(data: WireWall, side: 'outer' | 'inner'): THREE.Mesh[] {
        const shapes: WireWallCustomShape[] = side === 'outer'
            ? (data.customOuterShapes ?? [])
            : (data.customInnerShapes ?? []);

        if (!shapes.length || !data.footprint || data.footprint.length < 8) return [];

        const fp = data.footprint;

        // Face axis: Material Editor UV x=0 is left side as the viewer faces the wall.
        //   Outer: p0 (start-left)  → p1 (end-left)
        //   Inner: p3 (start-right) → p2 (end-right)
        let ax: number, az: number, bx: number, bz: number;
        if (side === 'outer') {
            ax = sc(fp[0]); az = sc(fp[1]); // p0
            bx = sc(fp[2]); bz = sc(fp[3]); // p1
        } else {
            ax = sc(fp[6]); az = sc(fp[7]); // p3
            bx = sc(fp[4]); bz = sc(fp[5]); // p2
        }

        const wallLen = Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2);
        if (wallLen < 1e-6) return [];

        const ux = (bx - ax) / wallLen;
        const uz = (bz - az) / wallLen;

        // nx, nz point towards the OUTER face
        const nx = -uz;
        const nz = ux;

        let normalX: number, normalZ: number;
        if (side === 'outer') {
            normalX = nx;
            normalZ = nz;
        } else {
            // Inner face normal points inward (away from center)
            normalX = -nx;
            normalZ = -nz;
        }

        const OVERLAY_OFFSET = 0.002; // Front face pushed 2mm from wall
        const THICKNESS = 0.015; // 15mm thick

        // Wall dimensions in mm (face specific length)
        const wallLenMm = wallLen * 1000;
        const wallHeightMm = data.height; // mm
        const wallHeightM = sc(data.height); // metres

        // Center line for hole projection
        const cx0 = (sc(fp[0]) + sc(fp[6])) / 2;
        const cz0 = (sc(fp[1]) + sc(fp[7])) / 2;
        const cx1 = (sc(fp[2]) + sc(fp[4])) / 2;
        const cz1 = (sc(fp[3]) + sc(fp[5])) / 2;
        const cdx = cx1 - cx0, cdz = cz1 - cz0;
        const cLen = Math.sqrt(cdx * cdx + cdz * cdz);
        const c_ux = cLen > 1e-6 ? cdx / cLen : 0;
        const c_uz = cLen > 1e-6 ? cdz / cLen : 0;

        const meshes: THREE.Mesh[] = [];

        shapes.forEach((shape, idx) => {
            if (!shape.points || shape.points.length < 3) return;

            const contour: THREE.Vector2[] = shape.points.map(pt =>
                new THREE.Vector2(pt.x, pt.y)
            );

            // ── Compute shape bounding box for hole overlap test ─────────────
            let sxMin = Infinity, sxMax = -Infinity, syMin = Infinity, syMax = -Infinity;
            for (const p of contour) {
                if (p.x < sxMin) sxMin = p.x;
                if (p.x > sxMax) sxMax = p.x;
                if (p.y < syMin) syMin = p.y;
                if (p.y > syMax) syMax = p.y;
            }

            // ── Build hole contours in UV-space ──────────────────────────────
            const holeContours: THREE.Vector2[][] = [];
            for (const hole of (data.holes ?? [])) {
                // Hole center in 3D world (center line)
                const hxWorld = cx0 + c_ux * (hole.offset / 1000);
                const hzWorld = cz0 + c_uz * (hole.offset / 1000);

                // Project onto the ax->bx face vector to find distance from ax
                // This accounts for any miter offsets at the corners!
                const distFromAxMm = ((hxWorld - ax) * ux + (hzWorld - az) * uz) * 1000;

                let hCenter = distFromAxMm; 
                if (side === 'inner') {
                    // Inner canvas x=0 is bx (left), x=wallLenMm is ax (right)
                    // So distance from canvas x=0 is wallLenMm - distFromAxMm
                    hCenter = wallLenMm - distFromAxMm; 
                }

                const hHalfW = hole.width / 2;
                const hAltCanvasB = wallHeightMm - (hole.altitude + hole.height); 
                const hAltCanvasT = wallHeightMm - hole.altitude;                 

                const hxL = Math.max(0, hCenter - hHalfW);
                const hxR = Math.min(wallLenMm, hCenter + hHalfW);
                if (hxR <= hxL || hAltCanvasT <= hAltCanvasB) continue;

                if (hxR <= sxMin || hxL >= sxMax || hAltCanvasT <= syMin || hAltCanvasB >= syMax) continue;

                const cxL = Math.max(hxL, sxMin);
                const cxR = Math.min(hxR, sxMax);
                const cyB = Math.max(hAltCanvasB, syMin);
                const cyT = Math.min(hAltCanvasT, syMax);
                if (cxR <= cxL || cyT <= cyB) continue;

                holeContours.push([
                    new THREE.Vector2(cxL, cyB),
                    new THREE.Vector2(cxL, cyT),
                    new THREE.Vector2(cxR, cyT),
                    new THREE.Vector2(cxR, cyB),
                ]);
            }

            // ── Build combined vertex list (contour + hole vertices) ─────────
            const allPoints: THREE.Vector2[] = [...contour];
            for (const h of holeContours) for (const p of h) allPoints.push(p);

            const baseVerts: number[] = [];
            for (const pt of allPoints) {
                let u = pt.x / 1000;
                if (side === 'inner') u = wallLen - u;
                const v = wallHeightM - (pt.y / 1000);
                // base 3D coordinate on the face plane
                baseVerts.push(ax + ux * u, v, az + uz * u);
            }

            let faces: number[][];
            try {
                faces = THREE.ShapeUtils.triangulateShape(contour, holeContours);
            } catch {
                return;
            }

            const positions: number[] = [];
            const normals: number[] = [];
            const uvsFinal: number[] = [];
            const frontIndices: number[] = [];

            const vertexCount = baseVerts.length / 3;

            // Winding check for base 2D triangulation (ensure outward facing)
            for (const face of faces) {
                let a = face[0], b = face[1], c = face[2];
                const e1x = baseVerts[b * 3] - baseVerts[a * 3];
                const e1y = baseVerts[b * 3 + 1] - baseVerts[a * 3 + 1];
                const e1z = baseVerts[b * 3 + 2] - baseVerts[a * 3 + 2];
                const e2x = baseVerts[c * 3] - baseVerts[a * 3];
                const e2y = baseVerts[c * 3 + 1] - baseVerts[a * 3 + 1];
                const e2z = baseVerts[c * 3 + 2] - baseVerts[a * 3 + 2];
                const cnx = e1y * e2z - e1z * e2y;
                const cnz = e1x * e2y - e1y * e2x;
                if (cnx * normalX + cnz * normalZ < 0) { const t = b; b = c; c = t; }
                frontIndices.push(a, b, c);
            }

            // 1. Build Front Vertices (pushed out by OVERLAY_OFFSET)
            for (let i = 0; i < vertexCount; i++) {
                positions.push(
                    baseVerts[i * 3] + normalX * OVERLAY_OFFSET,
                    baseVerts[i * 3 + 1],
                    baseVerts[i * 3 + 2] + normalZ * OVERLAY_OFFSET
                );
                normals.push(normalX, 0, normalZ);
                uvsFinal.push(allPoints[i].x / 1000, allPoints[i].y / 1000);
            }

            // 2. Build Back Vertices (pushed in by THICKNESS)
            for (let i = 0; i < vertexCount; i++) {
                positions.push(
                    baseVerts[i * 3] + normalX * (OVERLAY_OFFSET - THICKNESS),
                    baseVerts[i * 3 + 1],
                    baseVerts[i * 3 + 2] + normalZ * (OVERLAY_OFFSET - THICKNESS)
                );
                normals.push(-normalX, 0, -normalZ); // Backface normal
                uvsFinal.push(allPoints[i].x / 1000, allPoints[i].y / 1000);
            }

            const indices: number[] = [...frontIndices];

            // 3. Add Back Face Indices (reverse winding)
            for (let i = 0; i < frontIndices.length; i += 3) {
                const a = frontIndices[i];
                const b = frontIndices[i + 1];
                const c = frontIndices[i + 2];
                indices.push(a + vertexCount, c + vertexCount, b + vertexCount);
            }

            // 4. Stitch Boundary Edges to form sides
            const edgeCounts = new Map<string, number>();
            for (let i = 0; i < frontIndices.length; i += 3) {
                const a = frontIndices[i], b = frontIndices[i + 1], c = frontIndices[i + 2];
                const edges = [[a, b], [b, c], [c, a]];
                for (const [v1, v2] of edges) {
                    const key = v1 < v2 ? `${v1}_${v2}` : `${v2}_${v1}`;
                    edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
                }
            }

            for (let i = 0; i < frontIndices.length; i += 3) {
                const a = frontIndices[i], b = frontIndices[i + 1], c = frontIndices[i + 2];
                const edges = [[a, b], [b, c], [c, a]];
                for (const [v1, v2] of edges) {
                    const key = v1 < v2 ? `${v1}_${v2}` : `${v2}_${v1}`;
                    if (edgeCounts.get(key) === 1) {
                        // Boundary edge v1 -> v2 (CCW on front face)
                        const v1b = v1 + vertexCount, v2b = v2 + vertexCount;
                        indices.push(v1, v2, v2b);
                        indices.push(v1, v2b, v1b);
                    }
                }
            }

            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
            geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3)); 
            geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvsFinal), 2));
            geo.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
            geo.computeVertexNormals(); 
            geo.computeBoundingSphere();

            const mat = new THREE.MeshStandardMaterial({
                color: shape.material?.color
                    ? new THREE.Color(shape.material.color.startsWith('#') ? shape.material.color : `#${shape.material.color}`)
                    : new THREE.Color(0xffffff),
                roughness: shape.material?.roughness ?? 0.88,
                metalness: shape.material?.metalness ?? 0.0,
                opacity: shape.material?.opacity ?? 1,
                transparent: (shape.material?.opacity ?? 1) < 1,
                side: THREE.DoubleSide,
                polygonOffset: true,
                polygonOffsetFactor: -4 - idx,
                polygonOffsetUnits: -4 - idx,
            });

            const overlayMesh = new THREE.Mesh(geo, mat);
            overlayMesh.name = `wall-${data.id}-${side}-shape-${shape.id}`;
            overlayMesh.frustumCulled = false;
            overlayMesh.userData = { wallId: data.id, side, shapeId: shape.id, isWallShape: true };
            overlayMesh.visible = !this.wallTransparency;

            meshes.push(overlayMesh);

            // Async texture load
            if (shape.material?.mapUrl) {
                applyTexture(overlayMesh, shape.material as any, 0).catch(() => { });
            }
        });

        return meshes;
    }
}

