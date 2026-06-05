import * as THREE from 'three';


export const SCALE = 1 / 1000;
export const EPS = 0.001;

export function sc(v: number) { return v * SCALE; }

export interface WallSnapResult {
    wallId: string;
    dist: number;
    snapX: number;  // metres
    snapZ: number;  // metres
    normalX: number;
    normalZ: number;
    thickness: number;
}

/**
 * Compute the actual bounding-box footprint for multi-flight staircases.
 * Returns { footprintW, footprintD } in metres — the full assembly size
 * that the snap logic should use instead of the single-flight width/depth.
 */
export function computeStairFootprint(
    config: WallSnapConfig,
): { footprintW: number; footprintD: number } {
    const wM = config.width / 1000;   // single-flight width in metres
    const dM = config.depth / 1000;   // store depth in metres

    const stairType = config.stairType ?? 'straight';
    const flights = config.stairFlights;

    if (!flights || flights.length < 2) {
        // Straight staircase or missing flight data — use store values as-is
        return { footprintW: wM, footprintD: dM };
    }

    const f1 = flights[0];
    const f2 = flights[1];
    const f1Count = f1.step_count ?? 10;
    const f2Count = f2.step_count ?? 10;
    const totalSteps = f1Count + f2Count;

    // Compute step sizing the same way StructureManager does
    const treadMm = (f1.tread_depth && f1.tread_depth > 0) ? f1.tread_depth : null;

    const effD = treadMm !== null ? (totalSteps * treadMm) / 1000 : dM;
    const stepD = effD / totalSteps;

    const f1D = f1Count * stepD;
    const f2D = f2Count * stepD;

    if (stairType === 'l_shaped') {
        // L-shaped: flight1 runs along Z, flight2 turns 90° along X
        const gap = (f1.landing_length ?? 0) / 1000;
        const totalW = wM + gap + f2D;
        const totalD = f1D + wM + gap;
        return { footprintW: totalW, footprintD: totalD };
    }

    if (stairType === 'u_shaped') {
        // U-shaped: two parallel flights side-by-side, connected by landing
        const gap = (f1.landing_length ?? 0) / 1000;
        const totalW = wM * 2 + gap;
        const totalD = Math.max(f1D, f2D) + wM;  // landing depth = flight width
        return { footprintW: totalW, footprintD: totalD };
    }

    if (stairType === 'winder') {
        // Winder: turn area is a square (wM x wM), flights overlap in X
        const totalW = wM + f2D;
        const totalD = f1D + wM;
        return { footprintW: totalW, footprintD: totalD };
    }

    // Other — use store values
    return { footprintW: wM, footprintD: dM };
}

/** Config for computeWallSnap with optional stair properties */
export interface WallSnapConfig {
    width: number;        // mm (single flight width)
    depth: number;        // mm (store depth value)
    structureType?: string;
    isStructure?: boolean;
    stairType?: string;
    stairFlights?: any;
    stairTurnDir?: string;
    currentRotation?: number;
    manualRotOffset?: number;
}

/**
 * Improved wall snapping that chooses between width and depth alignment
 * based on which one is closer to the wall face.
 * Includes a tiny 2mm overlap to ensure no visual gaps appear in 3D.
 */
export function computeWallSnap(
    x: number,
    z: number,
    nearbyWalls: WallSnapResult[],
    snapThreshold: number,
    config: WallSnapConfig,
    checkInRoom?: (x: number, z: number) => boolean
) {
    if (nearbyWalls.length === 0) return null;

    // For multi-flight staircases, compute the actual assembly footprint
    const isStaircase = config.structureType === 'staircase';
    const isMultiFlight = isStaircase && (
        ['l_shaped', 'u_shaped', 'winder'].includes(config.stairType ?? '') ||
        ((config.stairFlights?.length ?? 0) >= 2)
    );

    let wM: number, dM: number;
    if (isMultiFlight) {
        const fp = computeStairFootprint(config);
        wM = fp.footprintW;
        dM = fp.footprintD;
    } else {
        wM = config.width / 1000;
        dM = config.structureType === 'circlecolumn' ? wM : config.depth / 1000;
    }

    const isBackPivot = (isStaircase && !isMultiFlight);
    const overlap = 0.020; // 20mm overlap to ensure zero-gap snapping at corners

    // ── Find potential wall-side snaps ──────────────────────────────────────
    interface SnapCandidate {
        snap: WallSnapResult;
        side: number;
        extent: number;
        rotOffset: number;
        edgeDist: number;
        totalOffset: number;
        finalRotY?: number;
    }

    const candidates: SnapCandidate[] = [];
    for (const snap of nearbyWalls) {
        if (isStaircase && checkInRoom) {
            const testOffset = (snap.thickness / 2) + 0.1;
            const p1x = snap.snapX + snap.normalX * testOffset;
            const p1z = snap.snapZ + snap.normalZ * testOffset;
            const p2x = snap.snapX - snap.normalX * testOffset;
            const p2z = snap.snapZ - snap.normalZ * testOffset;
            if (checkInRoom(p1x, p1z) && checkInRoom(p2x, p2z)) {
                continue;
            }
        }

        const dot = (x - snap.snapX) * snap.normalX + (z - snap.snapZ) * snap.normalZ;

        const isColOrBeam = ['column', 'squarecolumn', 'circlecolumn', 'beam'].includes(config.structureType ?? '');
        const isRamp = config.structureType === 'ramp';
        const options: { extent: number, rotOffset: number, dynamicExtent?: boolean }[] = [];
        if (isStaircase) {
            const corners = getStaircaseLocalCorners(config);
            const orientations = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
            for (const rotOffset of orientations) {
                const nxLocal = Math.sin(-rotOffset);
                const nzLocal = Math.cos(-rotOffset);
                let minProj = Infinity;
                for (const c of corners) {
                    const p = c.x * nxLocal + c.z * nzLocal;
                    if (p < minProj) minProj = p;
                }
                options.push({ extent: -minProj, rotOffset });
            }
        } else if (isRamp) {
            // Ramp only snaps on its back face (z = -d/2)
            options.push({ extent: dM / 2, rotOffset: 0 });
        } else if (config.isStructure) {
            options.push(
                { extent: isBackPivot ? 0 : dM / 2, rotOffset: 0 },
                { extent: wM / 2, rotOffset: Math.PI / 2 }
            );
        } else {
            // ITEMS: Continuous bounding box projection
            options.push({ extent: 0, rotOffset: 0, dynamicExtent: true });
        }

        for (const opt of options) {
            // We now generate candidates for both sides (+1 and -1) and focus on 
            // keeping the column INSIDE the wall boundary (between outer and inner lines).
            for (const s of [1, -1]) {
                const sType = config.structureType ?? '';
                const isOnlyInner = ['falseceiling', 'flooropening'].includes(sType);
                if (isOnlyInner && s !== -1) continue;

                const isOutside = !isColOrBeam && config.structureType !== 'niche';
                if (isOutside) {
                    // For ANY structure: only treat the cursor as "outside" (outer face)
                    const cursorSide = (dot >= 0 ? 1 : -1);
                    if (s !== cursorSide) continue;
                }

                // Distance of cursor to the wall face (to allow robust snap activation for large items)
                const cursorDistToWallFace = Math.abs(dot) - snap.thickness / 2;

                let currentExtent = opt.extent;
                let finalRotY: number | undefined = undefined;

                if (opt.dynamicExtent) {
                    const pushX = snap.normalX * s;
                    const pushZ = snap.normalZ * s;
                    
                    if (config.currentRotation !== undefined) {
                        finalRotY = config.currentRotation;
                    } else {
                        finalRotY = Math.atan2(pushX, pushZ);
                        if (config.manualRotOffset !== undefined) {
                            finalRotY += config.manualRotOffset;
                        }
                    }

                    const nv = new THREE.Vector3(pushX, 0, pushZ);
                    const qInv = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -finalRotY);
                    nv.applyQuaternion(qInv);
                    
                    currentExtent = 0.5 * (wM * Math.abs(nv.x) + dM * Math.abs(nv.z));
                }

                // 1. Flush with Face
                if (isColOrBeam) {
                    const targets = [
                        snap.thickness / 2 - currentExtent, // Flush inner (embedded)
                        snap.thickness / 2,                 // Center on wall face line
                        snap.thickness / 2 + currentExtent  // Flush outer (in-room/out-of-room)
                    ];
                    for (const target of targets) {
                        const distIn = Math.abs(dot - (s * target));
                        // Require cursor to NOT be too deep inside the wall if it's an outside snap
                        if (distIn < snapThreshold && cursorDistToWallFace > -0.1) {
                            candidates.push({
                                snap, side: s, extent: currentExtent, rotOffset: opt.rotOffset, edgeDist: distIn,
                                totalOffset: target, finalRotY
                            });
                        }
                    }
                } else {
                    let target;
                    let totalOffset;
                    if (config.structureType === 'niche') {
                        // Niches are recesses embedded inside the wall
                        target = (snap.thickness / 2) - currentExtent;
                        totalOffset = target + overlap;
                    } else {
                        // For structures (staircases, steps, sunshades, ramps, partition walls) and items,
                        target = (snap.thickness / 2) + currentExtent;
                        totalOffset = target - overlap;
                    }

                    const distIn = Math.abs(dot - (s * target));
                    // Prevent items from snapping if the cursor is deeply embedded inside the wall thickness.
                    if (distIn < snapThreshold && cursorDistToWallFace > -0.1) {
                        candidates.push({
                            snap, side: s, extent: currentExtent, rotOffset: opt.rotOffset, edgeDist: distIn,
                            totalOffset: totalOffset, finalRotY
                        });
                    }
                }
            }
        }
    }

    if (candidates.length === 0) return null;

    // ── Corner Snap Priority ────────────────────────────────────────────────
    const supportsCorner = ['squarecolumn', 'circlecolumn', 'beam', 'column', 'niche', 'partitionwall', 'flue', 'ramp', 'falseceiling', 'flooropening'].includes(config.structureType ?? '');

    if (supportsCorner && candidates.length >= 2) {
        let bestCorner = null;
        let minCornerScore = Infinity;
        let foundLateralLateral = false;

        // Try all pairs to find the best corner junction
        for (let i = 0; i < candidates.length; i++) {
            for (let j = i + 1; j < candidates.length; j++) {
                const c1 = candidates[i];
                const c2 = candidates[j];

                // Allow snapping between side and end of the same wall, or different walls
                const isDifferentWall = c1.snap.wallId !== c2.snap.wallId;
                const isEndCapOfSameWall = c1.snap.wallId.includes(c2.snap.wallId) || c2.snap.wallId.includes(c1.snap.wallId);

                if (!isDifferentWall && !isEndCapOfSameWall) continue;

                const isLateralLateral = c1.snap.thickness > 0 && c2.snap.thickness > 0;

                // If we already found a lateral-lateral corner, skip any non-lateral-lateral ones
                if (foundLateralLateral && !isLateralLateral) continue;

                const n1x = c1.snap.normalX, n1z = c1.snap.normalZ;
                const n2x = c2.snap.normalX, n2z = c2.snap.normalZ;
                const dotNormals = n1x * n2x + n1z * n2z;

                // High tolerance for corner detection (approx 20 to 160 degrees)
                if (Math.abs(dotNormals) < 0.94) {
                    const C1 = (n1x * c1.snap.snapX + n1z * c1.snap.snapZ) + c1.side * c1.totalOffset;
                    const C2 = (n2x * c2.snap.snapX + n2z * c2.snap.snapZ) + c2.side * c2.totalOffset;

                    const det = n1x * n2z - n1z * n2x;
                    if (Math.abs(det) > 0.001) {
                        const cornerX = (C1 * n2z - C2 * n1z) / det;
                        const cornerZ = (n1x * C2 - n2x * C1) / det;

                        // Distance from original cursor to the corner point
                        const distToCorner = Math.sqrt((cornerX - x) ** 2 + (cornerZ - z) ** 2);

                        const cornerScore = distToCorner * 0.5 + (c1.edgeDist + c2.edgeDist);
                        
                        const cornerSnapThreshold = Math.min(snapThreshold, 0.8); // 80cm max radius for corners

                        if (distToCorner < cornerSnapThreshold) {
                            if (isLateralLateral && !foundLateralLateral) {
                                // Discard any cap corners we found previously
                                foundLateralLateral = true;
                                minCornerScore = Infinity;
                                bestCorner = null;
                            }

                            if (cornerScore < minCornerScore) {
                                minCornerScore = cornerScore;
                                // Prefer lateral wall (thickness > 0) for rotation basis
                                const rotBasis = (c1.snap.thickness > 0) ? c1 : c2;
                                bestCorner = { x: cornerX, z: cornerZ, rotBasis };
                            }
                        }
                    }
                }
            }
        }

        if (bestCorner) {
            const { rotBasis } = bestCorner;
            const pushX = rotBasis.snap.normalX * rotBasis.side;
            const pushZ = rotBasis.snap.normalZ * rotBasis.side;
            const baseRotation = Math.atan2(pushX, pushZ) + rotBasis.rotOffset;
            const rotation = config.isStructure ? -baseRotation : baseRotation;

            return {
                x: bestCorner.x,
                z: bestCorner.z,
                rotation,
                wallId: rotBasis.snap.wallId,
                side: rotBasis.side > 0 ? ('outer' as const) : ('inner' as const)
            };
        }
    }

    // ── Single Wall Fallback ────────────────────────────────────────────────
    candidates.sort((a, b) => a.edgeDist - b.edgeDist);
    const best = candidates[0];
    const pushX = best.snap.normalX * best.side;
    const pushZ = best.snap.normalZ * best.side;
    let rotation: number;
    if (best.finalRotY !== undefined) {
        rotation = best.finalRotY;
    } else {
        const baseRotation = Math.atan2(pushX, pushZ) + best.rotOffset;
        rotation = config.isStructure ? -baseRotation : baseRotation;
    }

    return {
        x: best.snap.snapX + pushX * best.totalOffset,
        z: best.snap.snapZ + pushZ * best.totalOffset,
        rotation,
        wallId: best.snap.wallId,
        side: best.side > 0 ? ('outer' as const) : ('inner' as const)
    };
}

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

const _sharedEdgeMat = new THREE.LineBasicMaterial({ color: 0x595959 });
const _edgeQueue: THREE.Mesh[] = [];
let _isProcessingEdges = false;

function _processEdgeQueue() {
    if (_edgeQueue.length === 0) {
        _isProcessingEdges = false;
        return;
    }

    // Process edges for a maximum of 5ms to prevent frame drops / freezing
    const start = performance.now();
    while (_edgeQueue.length > 0 && performance.now() - start < 5) {
        const mesh = _edgeQueue.shift()!;
        if (!mesh.geometry) continue;

        try {
            const edges = new THREE.LineSegments(
                new THREE.EdgesGeometry(mesh.geometry, 30),
                _sharedEdgeMat
            );
            edges.layers.set(1);
            edges.matrixAutoUpdate = false;
            edges.castShadow = false;
            edges.receiveShadow = false;
            // Prevent edge lines from intercepting raycasts (which have a huge 1-metre threshold by default)
            edges.raycast = () => {};

            mesh.add(edges);
            mesh.userData.edges = edges;
        } catch (e) {
            console.warn('[Utils] Global edge generation failed for mesh:', e);
        }
    }

    if (_edgeQueue.length > 0) {
        // Yield to the event loop so rendering occurs flawlessly
        setTimeout(_processEdgeQueue, 16);
    } else {
        _isProcessingEdges = false;
    }
}

export function addGlobalEdges(obj: THREE.Object3D, isenable: boolean): void {
    if (!isenable) return;
    obj.traverse(child => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && !mesh.userData.edges) {
            // Ignore placeholder or proxy geometries which we don't want edges on
            if (mesh.name === 'item-placeholder' || mesh.parent?.name.startsWith('proxy')) return;
            // Ignore utility meshes explicitly tagged to skip edges
            if (mesh.userData.noEdges || mesh.name === 'invisible-raycast-box') return;

            // Critical Performance Guard: Do not compute edges for complex models (e.g. furniture)
            const positionAttr = mesh.geometry?.attributes?.position;
            if (positionAttr && positionAttr.count > 5000) {
                return;
            }

            _edgeQueue.push(mesh);
        }
    });

    if (!_isProcessingEdges && _edgeQueue.length > 0) {
        _isProcessingEdges = true;
        // initial delay allows immediate render (no white screen fix effect applied here!)
        setTimeout(_processEdgeQueue, 15);
    }
}

/**
 * Remove a specific mesh from the pending edge queue AND detach + dispose any
 * already-attached edges child. Call this BEFORE rebuilding geometry so stale
 * edge LineSegments from a previous deferred job never get applied to the new shape.
 */
export function removeEdgesFromMesh(mesh: THREE.Mesh): void {
    // 1. Purge from the deferred queue (not yet processed)
    const idx = _edgeQueue.indexOf(mesh);
    if (idx !== -1) _edgeQueue.splice(idx, 1);

    // 2. Remove & dispose already-attached edges child
    const edges = mesh.userData.edges as THREE.LineSegments | undefined;
    if (edges) {
        mesh.remove(edges);
        edges.geometry?.dispose();
        // Material is shared (_sharedEdgeMat) — do NOT dispose it
        delete mesh.userData.edges;
    }
}

export function isPointInRoom(x: number, z: number, areas: Map<string, any>): boolean {
    for (const [_, entry] of areas) {
        const poly = entry.data.perimeter;
        if (!poly || poly.length < 6) continue;

        let inside = false;
        const n = poly.length / 2;
        for (let i = 0, j = n - 1; i < n; j = i++) {
            const xi = poly[i * 2] * 0.001;
            const zi = poly[i * 2 + 1] * 0.001;
            const xj = poly[j * 2] * 0.001;
            const zj = poly[j * 2 + 1] * 0.001;
            if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) {
                inside = !inside;
            }
        }
        if (inside) return true;
    }
    return false;
}

export function getStaircaseLocalCorners(config: WallSnapConfig): {x: number, z: number}[] {
    const stairType = config.stairType ?? 'straight';
    const isMultiFlight = ['l_shaped', 'u_shaped', 'winder'].includes(stairType);
    const flights = config.stairFlights ?? [];
    const f1 = flights[0];
    const f2 = flights[1];
    
    const w = config.width / 1000;
    const d = config.depth / 1000;
    
    if (!isMultiFlight) {
        const treadMm = (f1?.tread_depth && f1.tread_depth > 0) ? f1.tread_depth : null;
        const totalSteps = (f1?.step_count ?? 10);
        const effD = treadMm !== null ? (totalSteps * treadMm) / 1000 : d;
        return [
            {x: -w/2, z: -effD/2},
            {x: w/2, z: -effD/2},
            {x: w/2, z: effD/2},
            {x: -w/2, z: effD/2}
        ];
    }
    
    const turnSign = config.stairTurnDir === 'right' ? -1 : 1;
    const f1Count = f1?.step_count ?? 10;
    const f2Count = f2?.step_count ?? 10;
    const totalSteps = f1Count + f2Count;
    const treadMm = (f1?.tread_depth && f1.tread_depth > 0) ? f1.tread_depth : null;
    const stepD = treadMm !== null ? (treadMm / 1000) : (d / totalSteps);
    
    const f1D = f1Count * stepD;
    const f2D = f2Count * stepD;
    const gap = (f1?.landing_length ?? 0) / 1000;
    
    let minX = 0, maxX = 0, minZ = 0, maxZ = 0;
    
    if (stairType === 'l_shaped' || stairType === 'winder') {
        const centerZ = (f1D + f2D) / 2;
        minZ = -centerZ;
        maxZ = f1D + w + gap - centerZ;
        if (turnSign === 1) {
            minX = -w/2;
            maxX = w/2 + f2D;
        } else {
            minX = -w/2 - f2D;
            maxX = w/2;
        }
    } else if (stairType === 'u_shaped') {
        const zOffset = Math.max(0, f2D - f1D);
        const centerZ = (f1D + f2D) / 2 + zOffset;
        minZ = -centerZ;
        maxZ = zOffset + f1D + w - centerZ;
        if (turnSign === 1) {
            minX = -w/2;
            maxX = 1.5 * w + gap;
        } else {
            minX = -1.5 * w - gap;
            maxX = w/2;
        }
    }
    
    return [
        {x: minX, z: minZ},
        {x: maxX, z: minZ},
        {x: maxX, z: maxZ},
        {x: minX, z: maxZ}
    ];
}
