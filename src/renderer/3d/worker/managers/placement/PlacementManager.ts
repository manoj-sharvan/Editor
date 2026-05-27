/**
 * PlacementManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Worker-side placement preview system.
 *
 * Renders a semi-transparent ghost object that follows the cursor when a tool
 * (item / door / window / structure) is active in the 3D viewport.
 *
 * For items & structures : Projects cursor onto the floor plane.
 * For holes (doors/windows): Raycasts against wall meshes and snaps the ghost
 *   to the nearest wall face.
 *
 * API:
 *   setConfig(cfg)                 — activate / change / deactivate placement
 *   updatePosition(…)              — call every POINTER_MOVE
 *   rotate(deltaRad)               — rotate ghost (R key)
 *   getResult()                    — returns the commit payload
 *   cancel()                       — deactivate + remove ghost
 */

import * as THREE from 'three';
import { workerAssetCache } from '../common/WorkerAssetCache';
import { computeWallSnap, computeStairFootprint, type WallSnapResult } from '../common/Utils';

const MMTOM = 1 / 1000;

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PlacementConfig {
    mode: 'item' | 'hole' | 'structure' | 'customLight' | null;
    glbUrl?: string | null;
    width: number;    // mm
    depth: number;    // mm
    height: number;   // mm
    altitude: number; // mm  (floor altitude override)
    holeType?: 'door' | 'window';
    structure_type?: string;
    lightType?: string;
    layerAltitude?: number; // mm  (layer base height)
    // Stair-specific (for correct multi-flight wall snap footprint)
    stairType?: string;
    stairFlights?: Array<{ step_count: number; riser_height: number; tread_depth: number; landing_length?: number }>;
    stairTurnDir?: string;
}

export interface PlacementResult {
    mode: 'item' | 'hole' | 'structure' | 'customLight';
    /** World X in mm (2D plan x) */
    x: number;
    /** World Y in mm (2D plan y) */
    y: number;
    /** Rotation in radians */
    rotation: number;
    /** Altitude in mm */
    altitude: number;
    /** Hole-specific: wall id */
    wallId?: string;
    /** Hole-specific: distance along wall centre-line in mm */
    offset?: number;
}

// ── Types ─────────────────────────────────────────────────────────────────────

// ── PlacementManager ─────────────────────────────────────────────────────────

export class PlacementManager {
    isActive(): boolean { return this._active; }

    private readonly scene: THREE.Scene;

    private _active = false;
    private _config: PlacementConfig | null = null;

    // Ghost root group
    private _ghost: THREE.Group | null = null;
    private _ghostConfigId = 0; // guard for async GLB load

    // Computed floor plane height for raycasting (metres)
    private _floorY = 0;

    // Current committed position (metres)
    private _posX = 0;
    private _posZ = 0;
    private _posY = 0; // elevated visual placement
    private _rotY = 0;

    // Hole-specific
    private _wallId: string | null = null;
    private _wallOffset = 0;   // mm along wall centre-line
    private _wallRotY = 0;     // wall direction rotation

    // Validity
    private _valid = true;
    private _lastAppliedValid: boolean | null = null; // cache to avoid redundant traverse

    // Raycasting
    private readonly _rc = new THREE.Raycaster();
    private readonly _ndc = new THREE.Vector2();
    private readonly _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    private readonly _hitPt = new THREE.Vector3();

    // Wall raycast (for hole snapping)
    private _wallMeshes: THREE.Object3D[] = [];

    private readonly WALL_SNAP_RADIUS = 0.3; //30 centi  metres

    private _manualRotOffset: number = 0;

    constructor(scene: THREE.Scene) {
        this.scene = scene;
    }

    // ── Public API ────────────────────────────────────────────────────────────

    /** Set wall meshes for hole snapping (passed from RenderSceneManager) */
    setWallMeshes(meshes: THREE.Object3D[]): void {
        this._wallMeshes = meshes;
    }

    /** Activate / change placement mode. Pass null to deactivate. */
    setConfig(cfg: PlacementConfig | null): void {
        this._clearGhost();
        this._active = false;
        this._config = null;
        this._manualRotOffset = 0;

        if (!cfg || !cfg.mode) return;

        this._config = cfg;
        this._active = true;

        // Raycast intersects the physical layer floor
        this._floorY = (cfg.layerAltitude ?? 0) * MMTOM;
        // Visual ghost includes the item/hole intrinsic altitude
        this._posY = this._floorY + ((cfg.altitude ?? 0) * MMTOM);

        this._rotY = 0;
        this._valid = true;
        this._ghostConfigId++;

        this._createGhost();
    }

    /**
     * Move ghost to cursor position.
     * Call on every POINTER_MOVE while placement is active.
     *
     * @param getNearbyWalls  - callback from RenderSceneManager (wall snap data)
     */
    updatePosition(
        screenX: number,
        screenY: number,
        _canvasLeft: number,   // kept for API compat — NOT used in NDC (screenX is already canvas-relative)
        _canvasTop: number,    // kept for API compat — NOT used in NDC (screenY is already canvas-relative)
        canvasWidth: number,
        canvasHeight: number,
        camera: THREE.Camera,
        getNearbyWalls: (x: number, z: number, radius: number) => WallSnapResult[],
        checkInRoom?: (x: number, z: number) => boolean,
    ): void {
        if (!this._active || !this._config) return;

        // ── NDC FIX ──────────────────────────────────────────────────────────
        // screenX / screenY are ALREADY canvas-relative (dispatched from
        // OffscreenScene3D as `e.clientX - rect.left`).  We must NOT subtract
        // canvasLeft again — that would double-subtract the panel offset and
        // throw the ghost far off-screen in split-view layouts.
        this._ndc.set(
            (screenX / canvasWidth) * 2 - 1,
            -(screenY / canvasHeight) * 2 + 1,
        );

        // Ensure camera matrices are up-to-date for the raycast
        camera.updateMatrixWorld();
        this._rc.setFromCamera(this._ndc, camera);

        if (this._config.mode === 'hole') {
            this._updateHolePosition(getNearbyWalls);
        } else if (this._config.mode === 'customLight') {
            this._updateCustomLightPosition(getNearbyWalls);
        } else {
            this._updateItemStructurePosition(getNearbyWalls, checkInRoom);
        }

        this._applyGhostTransform();
    }

    /** Rotate ghost (R key / scroll override). */
    rotate(deltaRad: number): void {
        if (!this._active || this._config?.mode === 'hole') return;
        this._manualRotOffset = (this._manualRotOffset + deltaRad) % (Math.PI * 2);
        this._rotY += deltaRad;
        this._applyGhostTransform();
    }

    /** Get current placement result for committing. Returns null if invalid. */
    getResult(): PlacementResult | null {
        if (!this._active || !this._config || !this._valid) return null;

        const mode = this._config.mode!;

        if (mode === 'hole') {
            if (!this._wallId) return null;
            return {
                mode: 'hole',
                x: this._posX * 1000, // metres → mm
                y: this._posZ * 1000,
                rotation: this._wallRotY,
                altitude: (this._config.altitude ?? 0),
                wallId: this._wallId,
                offset: this._wallOffset,
            };
        }

        return {
            mode,
            x: this._posX * 1000, // metres → mm
            y: this._posZ * 1000,
            rotation: this._rotY,
            altitude: (this._posY - this._floorY) * 1000,
        };
    }

    /** Cancel and remove ghost. */
    cancel(): void {
        this._clearGhost();
        this._active = false;
        this._config = null;
        this._wallId = null;
    }

    dispose(): void {
        this._clearGhost();
    }

    // ── Position update helpers ───────────────────────────────────────────────

    private _updateItemStructurePosition(
        getNearbyWalls: (x: number, z: number, radius: number) => WallSnapResult[],
        checkInRoom?: (x: number, z: number) => boolean,
    ): void {
        const floorY = this._floorY;
        this._floorPlane.constant = -floorY;
        const ok = this._rc.ray.intersectPlane(this._floorPlane, this._hitPt);

        if (!ok) {
            const ray = this._rc.ray;
            const t = (floorY - ray.origin.y);
            if (Math.abs(ray.direction.y) > 1e-6) {
                const lambda = t / ray.direction.y;
                if (lambda > 0) {
                    this._posX = ray.origin.x + ray.direction.x * lambda;
                    this._posZ = ray.origin.z + ray.direction.z * lambda;
                }
            }
            return;
        }

        let targetX = this._hitPt.x;
        let targetZ = this._hitPt.z;

        // Apply item wall snapping if very close to a wall
        const sType = this._config?.structure_type;
        const structuresToSnap = ['sunshade', 'staircase', 'step', 'beam', 'squarecolumn', 'circlecolumn', 'ramp', 'column', 'niche', 'partitionwall', 'flue', 'falseceiling', 'flooropening'];
        const isSnappableStructure = !!(sType && structuresToSnap.includes(sType));

        if (this._config && (this._config.mode === 'item' || isSnappableStructure)) {
            const nearby = getNearbyWalls(targetX, targetZ, this.WALL_SNAP_RADIUS);
            const snapResult = computeWallSnap(targetX, targetZ, nearby, 0.5, {
                width: this._config.width,
                depth: this._config.depth,
                structureType: sType,
                isStructure: isSnappableStructure,
                stairType: this._config.stairType,
                stairFlights: this._config.stairFlights,
                stairTurnDir: this._config.stairTurnDir,
                manualRotOffset: this._manualRotOffset,
            }, checkInRoom);

            if (snapResult) {
                targetX = snapResult.x;
                targetZ = snapResult.z;
                this._rotY = snapResult.rotation;
            }
        }


        this._posX = targetX;
        this._posZ = targetZ;
        this._valid = true;

        if (this._config) {
            const isOnlyInner = ['falseceiling', 'flooropening'].includes(sType ?? '');
            if (isOnlyInner && checkInRoom) {
                if (!checkInRoom(targetX, targetZ)) {
                    this._valid = false;
                }
            }
        }
    }

    private _updateCustomLightPosition(
        getNearbyWalls: (x: number, z: number, radius: number) => WallSnapResult[],
    ): void {
        // 1. Precise 3D snapping against all meshes (walls, floors, ceilings)
        if (this._wallMeshes.length > 0) {
            const hits = this._rc.intersectObjects(this._wallMeshes, false);
            if (hits.length > 0) {
                const hit = hits[0];
                this._posX = hit.point.x;
                this._posY = hit.point.y;
                this._posZ = hit.point.z;

                // For wall hits, orient light to face away from surface
                const name = hit.object.name || '';
                if (name.startsWith('wall-')) {
                    const faceNormal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : null;
                    if (faceNormal) {
                        this._rotY = Math.atan2(faceNormal.x, faceNormal.z);
                    }
                }
                this._valid = true;
                return;
            }
        }

        // 2. Fallback to floor projection at default altitude if no surface is hit
        this._updateItemStructurePosition(getNearbyWalls);
        if (this._config) {
            const floorY = (this._config.layerAltitude ?? 0) * MMTOM;
            this._posY = floorY + ((this._config.altitude ?? 0) * MMTOM);
        }
    }

    private _updateHolePosition(
        getNearbyWalls: (x: number, z: number, radius: number) => WallSnapResult[],
    ): void {
        // First project to floor to get approximate position
        const floorY = this._floorY;
        this._floorPlane.constant = -floorY;
        const ok = this._rc.ray.intersectPlane(this._floorPlane, this._hitPt);

        if (!ok) {
            // Parallel ray — use closest-approach fallback so ghost follows
            const ray = this._rc.ray;
            if (Math.abs(ray.direction.y) > 1e-6) {
                const lambda = (floorY - ray.origin.y) / ray.direction.y;
                if (lambda > 0) {
                    this._posX = ray.origin.x + ray.direction.x * lambda;
                    this._posZ = ray.origin.z + ray.direction.z * lambda;
                }
            }
            this._valid = false;
            return;
        }

        const cursorX = this._hitPt.x;
        const cursorZ = this._hitPt.z;

        // Try wall mesh raycast first for precise face hit
        let foundWall = false;

        // ── Wall-mesh priority raycast ────────────────────────────────────────
        if (this._wallMeshes.length > 0) {
            const wallHits = this._rc.intersectObjects(this._wallMeshes, false);
            if (wallHits.length > 0) {
                const hit = wallHits[0];
                // Find the wall this mesh belongs to
                const meshName = hit.object.name; // format: 'wall-<id>'
                if (meshName.startsWith('wall-')) {
                    const wallId = meshName.slice('wall-'.length);
                    const wallHit = hit.point;
                    // Project onto wall centerline via getNearbyWalls
                    const nearby = getNearbyWalls(wallHit.x, wallHit.z, this.WALL_SNAP_RADIUS);
                    const snap = nearby.find(w => w.wallId === wallId) ?? nearby[0];
                    if (snap) {
                        this._snapToWall(snap);
                        foundWall = true;
                    }
                }
            }
        }

        // ── Fallback: nearest wall by distance ───────────────────────────────
        if (!foundWall) {
            const nearby = getNearbyWalls(cursorX, cursorZ, this.WALL_SNAP_RADIUS);
            if (nearby.length > 0) {
                this._snapToWall(nearby[0]);
                foundWall = true;
            }
        }

        if (!foundWall) {
            // Ghost floats at cursor with invalid state
            this._posX = cursorX;
            this._posZ = cursorZ;
            this._valid = false;
            this._wallId = null;
        }
    }

    private _snapToWall(snap: WallSnapResult): void {
        // Snap position to wall centre-line closest point
        this._posX = snap.snapX;
        this._posZ = snap.snapZ;

        // Wall direction angle
        const wallDirX = -snap.normalZ;
        const wallDirZ = snap.normalX;
        this._wallRotY = -Math.atan2(wallDirZ, wallDirX);
        this._rotY = this._wallRotY;

        this._wallId = snap.wallId;

        // Compute offset along wall centre-line from wall start
        // We need to calculate offset in mm from the wall's start vertex
        // getNearbyWalls gives us 't' implicitly via snapX/snapZ
        // We store the snap world position (metres) and will convert to mm offset at commit time
        // Store raw metres offset so getResult can compute mm
        this._wallOffset = this._computeWallOffsetMm();

        this._valid = true;
    }

    /**
     * Compute the mm offset from the wall start to the snap point.
     * Since WallManager stores footprint in mm (converted via sc() = /1000),
     * we know: snapX/snapZ are in metres. The wall runs from footprint[0..1] to footprint[2..3]
     * (outer start → outer end). We need the wall's centre-line start/end.
     * We'll use the snap info: snapX, snapZ are the closest point on the centreline.
     * The offset is snapX in scene-metres, which needs to be turned into mm-from-wall-start.
     * 
     * For now we use the cursor Y offset along the wall direction vector.
     */
    private _computeWallOffsetMm(): number {
        // The snap point is at (snap.snapX, snap.snapZ) on the wall centreline.
        // We need the raw mm position along the centreline from the wall start.
        // Unfortunately we don't have wall start here, but we do have snapX/snapZ.
        // We return the snap position projected as metres-based offset which
        // getResult() will interpret as mm offset from wall start.
        // This is set by the caller in SceneBridge → holeEngine.addHole opts.offset (in mm).
        // The WallManager's getNearbyWalls returns t param implicitly via snapX/Z.
        // We'll store the snap point world coords so commit can compute offset from
        // wall.start vertex. The SceneBridge/OffscreenScene3D must convert.

        // Return a raw world-space projection (metres). The main thread receives
        // PlacementResult.offset in mm — so we convert here by multiplying by 1000.
        // This will be used directly as Hole.offset (mm from wall vertex[0]).
        // For now, return a large value that the main thread will interpret from world coords.
        // We'll mark this as -1 to signal "use x/y world coords to find offset".
        return -1; // Sentinel — main thread will compute from world coords
    }

    // ── Ghost creation ────────────────────────────────────────────────────────

    private _createGhost(): void {
        if (!this._config) return;
        const cfg = this._config;

        const sType = cfg.structure_type;
        let W = Math.max(cfg.width * MMTOM, 0.08);
        let D = Math.max(cfg.depth * MMTOM, 0.08);
        const H = Math.max(cfg.height * MMTOM, 0.08);

        const isStaircase = sType === 'staircase';
        const isMultiFlight = isStaircase && (
            ['l_shaped', 'u_shaped', 'winder'].includes(cfg.stairType ?? '') ||
            ((cfg.stairFlights?.length ?? 0) >= 2)
        );

        if (isMultiFlight) {
            const fp = computeStairFootprint({
                width: cfg.width,
                depth: cfg.depth,
                structureType: sType,
                isStructure: true,
                stairType: cfg.stairType,
                stairFlights: cfg.stairFlights,
                stairTurnDir: cfg.stairTurnDir,
            });
            W = Math.max(fp.footprintW, 0.08);
            D = Math.max(fp.footprintD, 0.08);
        }

        const group = new THREE.Group();
        group.name = 'placement-ghost';

        // ── Bounding box ghost ────────────────────────────────────────────────
        let box: THREE.Object3D;
        if (cfg.mode === 'customLight') {
            const lightGeo = new THREE.SphereGeometry(0.15, 16, 16);
            const lightMat = new THREE.MeshBasicMaterial({ color: 0xffff00, wireframe: true });
            box = new THREE.Mesh(lightGeo, lightMat);
        } else if (cfg.structure_type === 'sunshade' || cfg.structure_type === 'ramp') {
            const isRamp = cfg.structure_type === 'ramp';
            const slopeDeg = isRamp ? (cfg as any).slope ?? 15 : 8; // Default ramp slope 15, sunshade 8
            const slopeRad = (slopeDeg * Math.PI) / 180;
            const dh = D * Math.tan(slopeRad);

            const shape = new THREE.Shape();
            if (isRamp) {
                // Simple triangular ramp
                shape.moveTo(-D / 2, 0);
                shape.lineTo(D / 2, H);
                shape.lineTo(D / 2, 0);
                shape.lineTo(-D / 2, 0);
            } else {
                // Tapered sunshade
                const wallTop = H;
                const wallBottom = 0;
                const frontTop = H - dh;
                const frontThickness = Math.max(H * 0.5, 0.04);
                const frontBottom = frontTop - frontThickness;

                shape.moveTo(-D / 2, wallBottom);
                shape.lineTo(-D / 2, wallTop);
                shape.lineTo(D / 2, frontTop);
                shape.lineTo(D / 2, frontBottom);
                shape.closePath();
            }

            const geo = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false });
            geo.translate(0, 0, -W / 2);
            geo.rotateY(-Math.PI / 2);

            const mat = new THREE.MeshStandardMaterial({
                color: 0x4fc3f7,
                roughness: 0.55,
                metalness: 0.05,
                transparent: true,
                opacity: 0.38,
                depthWrite: false,
            });
            box = new THREE.Mesh(geo, mat);
            const edgeGeo = new THREE.EdgesGeometry(geo);
            const edgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthTest: false });
            const edges = new THREE.LineSegments(edgeGeo, edgeMat);
            box.add(edges);
        } else {
            const geo = new THREE.BoxGeometry(W, H, D);
            const mat = new THREE.MeshStandardMaterial({
                color: cfg.mode === 'hole' ? 0x64b5f6 : 0x4fc3f7,
                roughness: 0.55,
                metalness: 0.05,
                transparent: true,
                opacity: 0.38,
                depthWrite: false,
            });
            box = new THREE.Mesh(geo, mat);
            if (sType === 'staircase' || sType === 'step') {
                const isMultiFlight = ['l_shaped', 'u_shaped', 'winder'].includes(cfg.stairType ?? '');
                let transX = 0;
                let transZ = 0;
                
                if (isMultiFlight) {
                    const flights = cfg.stairFlights ?? [];
                    const f1 = flights[0];
                    const f2 = flights[1];
                    const f1Count = f1?.step_count ?? 10;
                    const f2Count = f2?.step_count ?? 10;
                    const totalSteps = f1Count + f2Count;
                    const treadMm = (f1?.tread_depth && f1.tread_depth > 0) ? f1.tread_depth : null;
                    const effD = treadMm !== null ? (totalSteps * treadMm) / 1000 : cfg.depth / 1000;
                    const stepD = effD / totalSteps;
                    const f1D = f1Count * stepD;
                    const f2D = f2Count * stepD;
                    const wM = cfg.width / 1000;
                    const turnSign = cfg.stairTurnDir === 'right' ? -1 : 1;
                    
                    if (cfg.stairType === 'l_shaped' || cfg.stairType === 'winder') {
                        const gap = cfg.stairType === 'l_shaped' ? (f1?.landing_length ?? 0) / 1000 : 0;
                        transX = turnSign * f2D / 2;
                        transZ = (wM + gap - f2D) / 2;
                    } else if (cfg.stairType === 'u_shaped') {
                        const gap = (f1?.landing_length ?? 0) / 1000;
                        transX = turnSign * (wM + gap) / 2;
                        const minZ = Math.min(-(f1D + f2D) / 2, (f1D - 3 * f2D) / 2);
                        const maxZ = f1D + wM - (f1D + f2D) / 2;
                        transZ = (minZ + maxZ) / 2;
                    }
                }
                
                if (transX !== 0 || transZ !== 0) {
                    geo.translate(transX, 0, transZ);
                }
            }
            box.position.y = H / 2;
            const edgeGeo = new THREE.EdgesGeometry(geo);
            const edgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthTest: false });
            const edges = new THREE.LineSegments(edgeGeo, edgeMat);
            edges.position.y = H / 2;
            box.add(edges);
        }
        box.name = 'ghost-box';
        group.add(box);

        // ── Floor ring indicator ──────────────────────────────────────────────
        const maxR = Math.max(W, D) * 0.55 + 0.04;
        const minR = maxR - 0.03;
        const ringGeo = new THREE.RingGeometry(minR, maxR, 64);
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0x4fc3f7,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.65,
            depthWrite: false,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.002;
        ring.name = 'ghost-ring';
        group.add(ring);

        // ── Direction arrow (forward indicator) ──────────────────────────────
        const arrowLen = Math.max(W, D) * 0.4;
        const arrowGeo = new THREE.ConeGeometry(0.04, arrowLen, 8);
        const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 });
        const arrow = new THREE.Mesh(arrowGeo, arrowMat);
        arrow.position.set(0, 0.02, -(D / 2 + arrowLen / 2));
        arrow.rotation.x = Math.PI / 2;
        group.add(arrow);

        this._ghost = group;
        this.scene.add(group);

        // ── Load GLB preview asynchronously ──────────────────────────────────
        if (cfg.glbUrl) {
            const configId = this._ghostConfigId;
            workerAssetCache.load(cfg.glbUrl).then((rawModel: THREE.Object3D) => {
                // Guard: config may have changed while loading
                if (configId !== this._ghostConfigId || !this._ghost) return;

                // ── Clone so we don't reparent the cache's shared reference ──
                const model = rawModel.clone(true);

                // Scale GLB to target dimensions
                model.scale.set(1, 1, 1);
                model.position.set(0, 0, 0);
                model.updateMatrixWorld(true);

                const bbox = new THREE.Box3().setFromObject(model);

                // Guard: skip if model has no geometry (empty bbox)
                if (bbox.isEmpty()) return;

                const size = new THREE.Vector3(); bbox.getSize(size);
                const center = new THREE.Vector3(); bbox.getCenter(center);

                // Mimic ItemManager robust scaling (don't early return on flat objects like rugs!)
                const sx = size.x > 0.0001 ? W / size.x : 1;
                const sy = size.y > 0.0001 ? H / size.y : 1;
                const sz = size.z > 0.0001 ? D / size.z : 1;

                model.scale.set(sx, sy, sz);
                model.position.set(-center.x * sx, -bbox.min.y * sy, -center.z * sz);

                // Apply ghost material (Basic material ignores lighting so it's always bright)
                const ghostColor = cfg.mode === 'hole' ? 0x64b5f6 : 0x4fc3f7;
                model.traverse((child) => {
                    const m = child as THREE.Mesh;
                    if (!m.isMesh) return;

                    const isArray = Array.isArray(m.material);
                    const mats = (isArray ? m.material : [m.material]) as THREE.Material[];

                    const newMats = mats.map(() => new THREE.MeshBasicMaterial({
                        color: ghostColor,
                        transparent: true,
                        opacity: 0.42,
                        depthWrite: false,
                        wireframe: false,
                    }));

                    m.material = isArray ? newMats : newMats[0];
                });

                // Remove placeholder box + edges, then add GLB
                const placeholder = this._ghost!.getObjectByName('ghost-box');
                const edgeObj = this._ghost!.children.find(c => c instanceof THREE.LineSegments);
                if (placeholder) this._ghost!.remove(placeholder);
                if (edgeObj) this._ghost!.remove(edgeObj);

                model.name = 'ghost-glb';
                this._ghost!.add(model);
            }).catch(() => {
                // GLB failed — keep box placeholder
            });
        }

        this._applyGhostTransform();
    }

    private _applyGhostTransform(): void {
        if (!this._ghost) return;
        this._ghost.position.set(this._posX, this._posY, this._posZ);
        const isStructure = this._config?.mode === 'structure';
        this._ghost.rotation.y = isStructure ? -this._rotY : this._rotY;

        // Tint: blue=valid, red=invalid — only update materials when state changes
        if (this._valid !== this._lastAppliedValid) {
            this._lastAppliedValid = this._valid;
            const color = this._valid ? 0x4fc3f7 : 0xff5252;
            this._ghost.traverse(child => {
                const m = child as THREE.Mesh;
                if (!m.isMesh) return;
                const mats = Array.isArray(m.material) ? m.material : [m.material];
                mats.forEach(mat => {
                    if (mat && 'color' in mat) {
                        (mat as THREE.MeshStandardMaterial).color.setHex(color);
                    }
                });
            });

            // Ring color
            const ring = this._ghost.getObjectByName('ghost-ring') as THREE.Mesh;
            if (ring) {
                (ring.material as THREE.MeshBasicMaterial).color.setHex(color);
            }
        }
    }

    private _clearGhost(): void {
        this._ghostConfigId++;
        this._lastAppliedValid = null; // reset so next ghost gets fresh color applied
        if (!this._ghost) return;
        this.scene.remove(this._ghost);
        this._ghost.traverse(child => {
            const m = child as THREE.Mesh;
            if (m.isMesh) {
                m.geometry?.dispose();
                const mat = m.material;
                if (Array.isArray(mat)) mat.forEach(x => x.dispose());
                else (mat as THREE.Material)?.dispose();
            }
        });
        this._ghost = null;
    }
}
