import type { structureType } from "../../../core/models/Structure";

export interface SnapResult {
    x: number;
    y: number;
    rotation: number;
    altitude: number;
    valid: boolean;
}

export interface CornerPoint {
    x: number;
    y: number;
    angle: number;
    isStart: boolean;
    wallId: string;
    vertexId: string;
    outDir?: { x: number; y: number };
}

function isPointInPolygon(px: number, py: number, polygon: { x: number; y: number }[]): boolean {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i].x, yi = polygon[i].y;
        const xj = polygon[j].x, yj = polygon[j].y;
        if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) {
            inside = !inside;
        }
    }
    return inside;
}

function isPointInAnyArea(px: number, py: number, activeLayer: any): boolean {
    if (!activeLayer || !activeLayer.areas) return false;
    for (const area of Object.values<any>(activeLayer.areas)) {
        if (!area || !area.vertices || !area.vertices.length) continue;
        const polyVerts = area.vertices.map((vId: string) => activeLayer.vertices[vId]).filter(Boolean);
        if (polyVerts.length > 0 && isPointInPolygon(px, py, polyVerts)) {
            return true;
        }
    }
    return false;
}






function getStructureSolidVertices(struct: any): { x: number; y: number }[] {
    const fx = struct.flipX ? -1 : 1;
    const fz = struct.flipZ ? -1 : 1;
    const base = getBaseStructureSolidVertices(struct);
    return base.map(v => ({ x: v.x * fx, y: v.y * fz }));
}

function getBaseStructureSolidVertices(struct: any): { x: number; y: number }[] {
    const structureType = struct.structure_type || 'squarecolumn';
    const w = Math.abs(struct.properties?.width?.length ?? struct.width ?? 500);
    const d = Math.abs(struct.properties?.depth?.length ?? struct.depth ?? 500);

    if (structureType !== 'staircase') {
        return [
            { x: -w / 2, y: -d / 2 },
            { x: w / 2, y: -d / 2 },
            { x: w / 2, y: d / 2 },
            { x: -w / 2, y: d / 2 }
        ];
    }

    const stairType = struct.properties?.stair?.stair_type || struct.stair_subtype || 'straight';
    const flight1 = struct.properties?.stair?.flights?.[0];
    const flight2 = struct.properties?.stair?.flights?.[1];
    const isMultiFlight = ['l_shaped', 'u_shaped', 'winder'].includes(stairType);

    const f1Count = flight1?.step_count || 10;
    const f2Count = flight2?.step_count || 10;
    const stepCount = isMultiFlight ? (f1Count + f2Count) : f1Count;

    const treadDepth = (flight1?.tread_depth && flight1.tread_depth > 0) ? flight1.tread_depth : null;
    const effectiveD = treadDepth !== null ? stepCount * treadDepth : d;
    const stepDepth = effectiveD / stepCount;

    const turnDir = struct.properties?.stair?.turn_direction || 'left';
    const turnSign = turnDir === 'left' ? 1 : -1;

    const f1Steps = isMultiFlight ? f1Count : stepCount;
    const f2Steps = isMultiFlight ? f2Count : 0;
    const f1D = f1Steps * stepDepth;
    const f2D = f2Steps * stepDepth;

    if (stairType === 'straight') {
        return [
            { x: -w / 2, y: -effectiveD / 2 },
            { x: w / 2, y: -effectiveD / 2 },
            { x: w / 2, y: effectiveD / 2 },
            { x: -w / 2, y: effectiveD / 2 }
        ];
    }

    if (stairType === 'l_shaped') {
        const customLanding = flight1?.landing_length || 0;
        const landingLen = w + customLanding;

        const f2X = turnSign * w / 2;
        const f2Y = -effectiveD / 2 + f1D + landingLen - w / 2;
        const angle = turnSign * -Math.PI / 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const f2corners = [
            { x: f2X + cos * (-w / 2) - sin * 0, y: f2Y + sin * (-w / 2) + cos * 0 },
            { x: f2X + cos * (w / 2) - sin * 0, y: f2Y + sin * (w / 2) + cos * 0 },
            { x: f2X + cos * (w / 2) - sin * f2D, y: f2Y + sin * (w / 2) + cos * f2D },
            { x: f2X + cos * (-w / 2) - sin * f2D, y: f2Y + sin * (-w / 2) + cos * f2D },
        ];

        return [
            // Flight 1
            { x: -w / 2, y: -effectiveD / 2 },
            { x: w / 2, y: -effectiveD / 2 },
            { x: w / 2, y: -effectiveD / 2 + f1D },
            { x: -w / 2, y: -effectiveD / 2 + f1D },
            // Landing
            { x: -w / 2, y: -effectiveD / 2 + f1D + landingLen },
            { x: w / 2, y: -effectiveD / 2 + f1D + landingLen },
            // Flight 2
            ...f2corners
        ];
    }

    if (stairType === 'u_shaped') {
        const customLanding = flight1?.landing_length || 0;
        const landingLen = w;
        const landingGap = customLanding;
        const landingWidth = w * 2 + landingGap;
        const landingX = turnSign === 1 ? -w / 2 : -w / 2 - w - landingGap;

        const f2X = turnSign * (w + landingGap);
        const f2Y = -effectiveD / 2 + f1D;
        const f2corners = [
            { x: f2X + w / 2, y: f2Y },
            { x: f2X - w / 2, y: f2Y },
            { x: f2X - w / 2, y: f2Y - f2D },
            { x: f2X + w / 2, y: f2Y - f2D }
        ];

        return [
            // Flight 1
            { x: -w / 2, y: -effectiveD / 2 },
            { x: w / 2, y: -effectiveD / 2 },
            { x: w / 2, y: -effectiveD / 2 + f1D },
            { x: -w / 2, y: -effectiveD / 2 + f1D },
            // Landing
            { x: landingX, y: -effectiveD / 2 + f1D },
            { x: landingX + landingWidth, y: -effectiveD / 2 + f1D },
            { x: landingX + landingWidth, y: -effectiveD / 2 + f1D + landingLen },
            { x: landingX, y: -effectiveD / 2 + f1D + landingLen },
            // Flight 2
            ...f2corners
        ];
    }

    if (stairType === 'winder') {
        const landingLen = w;
        const f2X = turnSign * w / 2;
        const f2Y = -effectiveD / 2 + f1D + w / 2;
        const angle = turnSign * -Math.PI / 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const f2corners = [
            { x: f2X + cos * (-w / 2) - sin * 0, y: f2Y + sin * (-w / 2) + cos * 0 },
            { x: f2X + cos * (w / 2) - sin * 0, y: f2Y + sin * (w / 2) + cos * 0 },
            { x: f2X + cos * (w / 2) - sin * f2D, y: f2Y + sin * (w / 2) + cos * f2D },
            { x: f2X + cos * (-w / 2) - sin * f2D, y: f2Y + sin * (-w / 2) + cos * f2D },
        ];

        return [
            // Flight 1
            { x: -w / 2, y: -effectiveD / 2 },
            { x: w / 2, y: -effectiveD / 2 },
            { x: w / 2, y: -effectiveD / 2 + f1D },
            { x: -w / 2, y: -effectiveD / 2 + f1D },
            // Landing
            { x: -w / 2, y: -effectiveD / 2 + f1D + landingLen },
            { x: w / 2, y: -effectiveD / 2 + f1D + landingLen },
            // Flight 2
            ...f2corners
        ];
    }

    return [
        { x: -w / 2, y: -d / 2 },
        { x: w / 2, y: -d / 2 },
        { x: w / 2, y: d / 2 },
        { x: -w / 2, y: d / 2 }
    ];
}

/**
 * Pure helper function implementing the CAD-grade structural wall snapping approach
 * for columns, circle columns, beams, and sun shades.
 */
export function computeStructureSnapHelper(
    x: number,
    y: number,
    struct: any,
    activeLayer: any,
    activeJoins: Map<string, any>,
    spatialIdx: any,
    dragState: any
): SnapResult {
    const structureType: structureType = struct.structure_type || 'squarecolumn';
    const insideOnly = ['flue', 'falseceiling', 'flooropening'].includes(structureType);

    // Get structure dimensions first (needed for corner snapping)
    const w = Math.abs(struct.properties?.width?.length ?? struct.width ?? 500);
    let d = Math.abs(struct.properties?.depth?.length ?? struct.depth ?? 500);
    let structDepth = d;

    // Circle Column diameter normalization
    if (structureType === 'circlecolumn') {
        const structWidth = Math.abs(struct.properties?.width?.length ?? struct.width ?? 500);
        structDepth = structWidth;
        d = structWidth;
    }

    const isColumn = structureType === 'squarecolumn' || structureType === 'circlecolumn';
    const isColumnOrBeam = isColumn || structureType === 'beam';
    const isCornerSnapAllowed = isColumnOrBeam || insideOnly;

    const SNAP_RADIUS = 400;
    let searchRadius = SNAP_RADIUS;
    if (insideOnly || structureType === 'ramp') {
        const maxExtent = Math.max(w, d) / 2;
        searchRadius = SNAP_RADIUS + maxExtent;
    }
    const nearbyWalls: string[] = spatialIdx.wallsNear(x, y, searchRadius);

    // --------------------------------------------------------------------
    // 1. CORNER SNAPPING (COLUMNS, BEAMS, FLUES, FALSE CEILINGS, FLOOR OPENINGS, RAMPS)
    // --------------------------------------------------------------------
    if (isCornerSnapAllowed) {
        let closestCorner: CornerPoint | null = null;
        let minCornerDist = Infinity;

        // Check if we already have a locked corner from this drag session
        if (dragState && dragState.type === 'structure' && dragState.id === struct.id && dragState.lockedCornerPt) {
            const lpt = dragState.lockedCornerPt;
            const dist = Math.hypot(x - lpt.x, y - lpt.y);
            const exitThreshold = 350; // 350mm stable exit threshold

            // Ensure cached locked point is not a centerline vertex
            let isCenterLineVertex = false;
            if (lpt.vertexId) {
                const V = activeLayer.vertices[lpt.vertexId];
                const wall = lpt.wallId ? activeLayer.lines[lpt.wallId] : null;
                const align = wall?.properties?.alignment ?? 'center';
                if (align === 'center' && V && Math.hypot(lpt.x - V.x, lpt.y - V.y) < 2.0) {
                    isCenterLineVertex = true;
                }
            }

            if (dist < exitThreshold && !isCenterLineVertex) {
                closestCorner = lpt;
            } else {
                dragState.lockedCornerPt = null;
            }
        }

        // Search or match closest corner point
        let matchedCorner: CornerPoint | null = null;
        const threshold = 300; // 300mm stable magnetic radius
        let bestMatchDist = Infinity;

        const hasAreas = activeLayer.areas && Object.keys(activeLayer.areas).length > 0;

        for (const wid of nearbyWalls) {
            const wall = activeLayer.lines[wid];
            if (!wall) continue;
            const v0 = activeLayer.vertices[wall.vertices[0]];
            const v1 = activeLayer.vertices[wall.vertices[1]];
            if (!v0 || !v1) continue;
            const wallAngle = Math.atan2(v1.y - v0.y, v1.x - v0.x);

            const dx = v1.x - v0.x;
            const dy = v1.y - v0.y;
            const len = Math.hypot(dx, dy) || 1;
            const ux = dx / len;
            const uy = dy / len;

            // Left and Right Normals
            const nLeft = { x: -uy, y: ux };
            const nRight = { x: uy, y: -ux };

            
            const join = activeJoins.get(wid);
            if (!join) continue;
            const corners = [
                { x: join.start.left.x, y: join.start.left.y, angle: wallAngle, isStart: true, wallId: wid, vertexId: wall.vertices[0], outDir: nLeft },
                { x: join.start.right.x, y: join.start.right.y, angle: wallAngle, isStart: true, wallId: wid, vertexId: wall.vertices[0], outDir: nRight },
                { x: join.end.left.x, y: join.end.left.y, angle: wallAngle, isStart: false, wallId: wid, vertexId: wall.vertices[1], outDir: nLeft },
                { x: join.end.right.x, y: join.end.right.y, angle: wallAngle, isStart: false, wallId: wid, vertexId: wall.vertices[1], outDir: nRight }
            ];

            for (const c of corners) {
                // Ignore center corner completely for snapping
                const V = activeLayer.vertices[c.vertexId];
                const wall = activeLayer.lines[c.wallId];
                const align = wall?.properties?.alignment ?? 'center';
                if (align === 'center' && V && Math.hypot(c.x - V.x, c.y - V.y) < 2.0) {
                    continue;
                }

                // Inside-only / Inner corner snap only check
                if (insideOnly && hasAreas) {
                    const testX = c.x + (c.outDir ? c.outDir.x : 0) * 10;
                    const testY = c.y + (c.outDir ? c.outDir.y : 0) * 10;
                    if (!isPointInAnyArea(testX, testY, activeLayer)) {
                        continue; // Skip outer corner snap
                    }
                }

                const distToCorner = Math.hypot((closestCorner ? closestCorner.x : x) - c.x, (closestCorner ? closestCorner.y : y) - c.y);
                if (closestCorner) {
                    if (distToCorner < 1.0 && distToCorner < bestMatchDist) {
                        bestMatchDist = distToCorner;
                        matchedCorner = c;
                    }
                } else {
                    if (distToCorner < threshold && distToCorner < minCornerDist) {
                        minCornerDist = distToCorner;
                        matchedCorner = c;
                    }
                }
            }
        }

        if (matchedCorner) {
            closestCorner = matchedCorner;
            if (dragState && dragState.type === 'structure' && dragState.id === struct.id) {
                dragState.lockedCornerPt = closestCorner;
            }
        }

        if (closestCorner) {
            const cx = closestCorner.x;
            const cy = closestCorner.y;
            const vertexId = closestCorner.vertexId;
            const wallIdA = closestCorner.wallId;

            const V = activeLayer.vertices[vertexId];
            if (V) {
                const connectedWallIds: string[] = [];
                for (const [wid, wall] of Object.entries<any>(activeLayer.lines)) {
                    if (wall.vertices.includes(vertexId)) {
                        connectedWallIds.push(wid);
                    }
                }

                let wallIdB = connectedWallIds.find(wid => wid !== wallIdA);
                if (connectedWallIds.length > 2) {
                    let bestPerp = -1;
                    const wallA = activeLayer.lines[wallIdA];
                    const vA_other = activeLayer.vertices[wallA.vertices[0] === vertexId ? wallA.vertices[1] : wallA.vertices[0]];
                    const dirA = { x: vA_other.x - V.x, y: vA_other.y - V.y };
                    const lenA = Math.hypot(dirA.x, dirA.y) || 1;
                    const uA = { x: dirA.x / lenA, y: dirA.y / lenA };

                    for (const wid of connectedWallIds) {
                        if (wid === wallIdA) continue;
                        const wallW = activeLayer.lines[wid];
                        const vW_other = activeLayer.vertices[wallW.vertices[0] === vertexId ? wallW.vertices[1] : wallW.vertices[0]];
                        const dirW = { x: vW_other.x - V.x, y: vW_other.y - V.y };
                        const lenW = Math.hypot(dirW.x, dirW.y) || 1;
                        const uW = { x: dirW.x / lenW, y: dirW.y / lenW };

                        const dot = Math.abs(uA.x * uW.x + uA.y * uW.y);
                        if (bestPerp === -1 || dot < bestPerp) {
                            bestPerp = dot;
                            wallIdB = wid;
                        }
                    }
                }

                const wallA = activeLayer.lines[wallIdA];
                const vA_other = activeLayer.vertices[wallA.vertices[0] === vertexId ? wallA.vertices[1] : wallA.vertices[0]];
                const dirA = { x: vA_other.x - V.x, y: vA_other.y - V.y };
                const lenA = Math.hypot(dirA.x, dirA.y) || 1;
                const uA = { x: dirA.x / lenA, y: dirA.y / lenA };

                let uB = { x: 0, y: 0 };
                if (wallIdB) {
                    const wallB = activeLayer.lines[wallIdB];
                    const vB_other = activeLayer.vertices[wallB.vertices[0] === vertexId ? wallB.vertices[1] : wallB.vertices[0]];
                    const dirB = { x: vB_other.x - V.x, y: vB_other.y - V.y };
                    const lenB = Math.hypot(dirB.x, dirB.y) || 1;
                    uB = { x: dirB.x / lenB, y: dirB.y / lenB };
                }

                const wallAngleA = Math.atan2(uA.y, uA.x);
                const wallAngleB = wallIdB ? Math.atan2(uB.y, uB.x) : (wallAngleA + Math.PI / 2);

                const diffAngle = (a: number, b: number) => {
                    let d = a - b;
                    while (d < -Math.PI) d += 2 * Math.PI;
                    while (d > Math.PI) d -= 2 * Math.PI;
                    return Math.abs(d);
                };

                const currentRot = struct.rotation || 0;
                const diffA = diffAngle(currentRot, wallAngleA);
                const diffB = diffAngle(currentRot, wallAngleB);

                let finalRotation = wallAngleA;
                if (diffA <= diffB) {
                    finalRotation = wallAngleA;
                } else {
                    finalRotation = wallAngleB;
                }

                const cos = Math.cos(finalRotation);
                const sin = Math.sin(finalRotation);

                const halfW = w / 2;
                const halfD = d / 2;

                const fx = struct.flipX ? -1 : 1;
                const fz = struct.flipZ ? -1 : 1;

                const localCorners = [
                    { lx: -halfW * fx, ly: -halfD * fz }, // top-left
                    { lx: halfW * fx, ly: -halfD * fz },  // top-right
                    { lx: halfW * fx, ly: halfD * fz },   // bottom-right
                    { lx: -halfW * fx, ly: halfD * fz }   // bottom-left
                ];

                let inDir = { x: uA.x, y: uA.y };
                if (wallIdB) {
                    inDir = { x: uA.x + uB.x, y: uA.y + uB.y };
                } else {
                    const nlA = { x: -uA.y, y: uA.x };
                    const nrA = { x: uA.y, y: -uA.x };
                    const dotLeftA = nlA.x * (cx - V.x) + nlA.y * (cy - V.y);
                    const normalA = dotLeftA >= 0 ? nlA : nrA;
                    inDir = { x: uA.x - normalA.x, y: uA.y - normalA.y };
                }

                let bestCorner = localCorners[0];
                let maxDot = -Infinity;

                for (const lc of localCorners) {
                    const rx = lc.lx * cos - lc.ly * sin;
                    const ry = lc.lx * sin + lc.ly * cos;
                    const dot = -rx * inDir.x - ry * inDir.y;
                    if (dot > maxDot) {
                        maxDot = dot;
                        bestCorner = lc;
                    }
                }

                const rx = bestCorner.lx * cos - bestCorner.ly * sin;
                const ry = bestCorner.lx * sin + bestCorner.ly * cos;

                let bestCenterX = cx - rx;
                let bestCenterY = cy - ry;

                const getWallOffsets = (w: any) => {
                    const thickness = w.properties?.thickness?.length ?? 200;
                    const align = w.properties?.alignment ?? 'center';
                    const lineOffset = w.properties?.lineOffset ?? 0;
                    const baseLo = align === 'left' ? thickness : (align === 'right' ? 0 : thickness / 2);
                    const baseRo = align === 'left' ? 0 : (align === 'right' ? thickness : thickness / 2);
                    return { lo: baseLo + lineOffset, ro: baseRo - lineOffset };
                };

                const offsetsA = getWallOffsets(wallA);
                const isFlippedA = wallA.vertices[1] === vertexId;
                const nLeftA = { x: -uA.y, y: uA.x };
                const nRightA = { x: uA.y, y: -uA.x };
                const dotLeftA = nLeftA.x * inDir.x + nLeftA.y * inDir.y;
                const outNormalA = dotLeftA < 0 ? nLeftA : nRightA;
                const offsetA = dotLeftA < 0 ? (isFlippedA ? offsetsA.ro : offsetsA.lo) : (isFlippedA ? offsetsA.lo : offsetsA.ro);
                const outerPtA = { x: V.x + outNormalA.x * offsetA, y: V.y + outNormalA.y * offsetA };

                let outNormalB = { x: 0, y: 0 };
                let outerPtB = { x: 0, y: 0 };
                if (wallIdB) {
                    const wallB = activeLayer.lines[wallIdB];
                    const offsetsB = getWallOffsets(wallB);
                    const isFlippedB = wallB.vertices[1] === vertexId;
                    const nLeftB = { x: -uB.y, y: uB.x };
                    const nRightB = { x: uB.y, y: -uB.x };
                    const dotLeftB = nLeftB.x * inDir.x + nLeftB.y * inDir.y;
                    outNormalB = dotLeftB < 0 ? nLeftB : nRightB;
                    const offsetB = dotLeftB < 0 ? (isFlippedB ? offsetsB.ro : offsetsB.lo) : (isFlippedB ? offsetsB.lo : offsetsB.ro);
                    outerPtB = { x: V.x + outNormalB.x * offsetB, y: V.y + outNormalB.y * offsetB };
                }

                for (let iter = 0; iter < 2; iter++) {
                    const worldCorners = localCorners.map(lc => {
                        const wx = bestCenterX + lc.lx * cos - lc.ly * sin;
                        const wy = bestCenterY + lc.lx * sin + lc.ly * cos;
                        return { x: wx, y: wy };
                    });

                    let maxViolA = 0;
                    for (const pt of worldCorners) {
                        const viol = (pt.x - outerPtA.x) * outNormalA.x + (pt.y - outerPtA.y) * outNormalA.y;
                        if (viol > maxViolA) {
                            maxViolA = viol;
                        }
                    }
                    if (maxViolA > 0.001) {
                        bestCenterX -= outNormalA.x * maxViolA;
                        bestCenterY -= outNormalA.y * maxViolA;
                    }

                    if (wallIdB) {
                        const worldCornersB = localCorners.map(lc => {
                            const wx = bestCenterX + lc.lx * cos - lc.ly * sin;
                            const wy = bestCenterY + lc.lx * sin + lc.ly * cos;
                            return { x: wx, y: wy };
                        });

                        let maxViolB = 0;
                        for (const pt of worldCornersB) {
                            const viol = (pt.x - outerPtB.x) * outNormalB.x + (pt.y - outerPtB.y) * outNormalB.y;
                            if (viol > maxViolB) {
                                maxViolB = viol;
                            }
                        }
                        if (maxViolB > 0.001) {
                            bestCenterX -= outNormalB.x * maxViolB;
                            bestCenterY -= outNormalB.y * maxViolB;
                        }
                    }
                }

                let allowCorner = true;
                if (insideOnly) {
                    const hasAreas = activeLayer.areas && Object.keys(activeLayer.areas).length > 0;
                    if (hasAreas) {
                        const dx = bestCenterX - closestCorner.x;
                        const dy = bestCenterY - closestCorner.y;
                        const dist = Math.hypot(dx, dy);
                        const testX = closestCorner.x + (dist > 0.1 ? (dx / dist) * 10 : 0);
                        const testY = closestCorner.y + (dist > 0.1 ? (dy / dist) * 10 : 0);
                        allowCorner = isPointInAnyArea(testX, testY, activeLayer);
                    }
                }

                if (allowCorner) {
                    const altitude = struct.properties?.altitude?.length ?? struct.altitude ?? 0;
                    return { x: bestCenterX, y: bestCenterY, rotation: finalRotation, altitude, valid: true };
                }
            }
        }
    }

    // --------------------------------------------------------------------
    // 2. STAIRS, STEPS & RAMPS SNAP (SUNSHADE-LIKE WALL FACE SNAPPING ONLY)
    // --------------------------------------------------------------------
    const isStairOrRamp = structureType === 'staircase' || structureType === 'step' || structureType === 'ramp';
    if (isStairOrRamp) {
        const SNAP_RADIUS_FACE = 400;
        const EXIT_THRESHOLD = 450;
        const preLocalCorners = getStructureSolidVertices(struct);
        // Expand search radius by structure actual footprint half-diagonal so walls near the preview edges are found
        let maxDist = 0;
        for (const pt of preLocalCorners) {
            const dist = Math.hypot(pt.x, pt.y);
            if (dist > maxDist) maxDist = dist;
        }
        const structHalfDiag = maxDist > 0 ? maxDist : Math.hypot(w, d) / 2;
        const expandedRadius = SNAP_RADIUS_FACE + structHalfDiag;
        const nearbyWallIds = spatialIdx.wallsNear(x, y, expandedRadius);

        const getWallOffsets = (w: any) => {
            const thickness = w.properties?.thickness?.length ?? 200;
            const align = w.properties?.alignment ?? 'center';
            const lineOffset = w.properties?.lineOffset ?? 0;
            const baseLo = align === 'left' ? thickness : (align === 'right' ? 0 : thickness / 2);
            const baseRo = align === 'left' ? 0 : (align === 'right' ? thickness : thickness / 2);
            return { lo: baseLo + lineOffset, ro: baseRo - lineOffset };
        };

        const getWallFaceEndpoints = (wall: any, side: number, join: any, v0: any, v1: any) => {
            let faceStart = v0;
            let faceEnd = v1;
            if (join && join.start && join.end) {
                if (side === 1) {
                    if (join.start.left && join.end.left) {
                        faceStart = join.start.left;
                        faceEnd = join.end.left;
                    }
                } else {
                    if (join.start.right && join.end.right) {
                        faceStart = join.start.right;
                        faceEnd = join.end.right;
                    }
                }
            }
            return { start: faceStart, end: faceEnd };
        };

        // Extract shape parameters and get valid local edges
        const stairType = struct.properties?.stair?.stair_type || struct.stair_subtype || 'straight';
        const flight1 = struct.properties?.stair?.flights?.[0];
        const flight2 = struct.properties?.stair?.flights?.[1];
        const f1Count = flight1?.step_count || 10;
        const f2Count = flight2?.step_count || 10;
        const stepCount = f1Count + f2Count;
        const treadDepth = (flight1?.tread_depth && flight1.tread_depth > 0) ? flight1.tread_depth : null;
        const effectiveD = treadDepth !== null ? stepCount * treadDepth : d;
        const stepDepth = effectiveD / stepCount;
        const turnDir = struct.properties?.stair?.turn_direction || 'left';
        const turnSign = turnDir === 'left' ? 1 : -1;
        const f1D = f1Count * stepDepth;
        const f2D = f2Count * stepDepth;
        const landingLen = (stairType === 'winder') ? w : (w + (flight1?.landing_length || 0));

        const fx = struct.flipX ? -1 : 1;
        const fz = struct.flipZ ? -1 : 1;
        const flipPt = (pt: { x: number; y: number }) => ({ x: pt.x * fx, y: pt.y * fz });

        let validLocalEdges: { p1: { x: number; y: number }; p2: { x: number; y: number } }[] = [];

        if (structureType !== 'staircase' || stairType === 'straight') {
            const v0 = { x: -w / 2, y: -d / 2 };
            const v1 = { x: w / 2, y: -d / 2 };
            const v2 = { x: w / 2, y: d / 2 };
            const v3 = { x: -w / 2, y: d / 2 };
            if (structureType === 'ramp' || structureType === 'step') {
                validLocalEdges = [
                    { p1: flipPt(v0), p2: flipPt(v1) }
                ];
            } else {
                validLocalEdges = [
                    { p1: flipPt(v3), p2: flipPt(v0) },
                    { p1: flipPt(v1), p2: flipPt(v2) }
                ];
            }
        } else if (stairType === 'l_shaped' || stairType === 'winder') {
            if (turnSign === 1) {
                const v_entry_left = { x: -w / 2, y: -effectiveD / 2 };
                const v_entry_right = { x: w / 2, y: -effectiveD / 2 };
                const v_f1_right_end = { x: w / 2, y: -effectiveD / 2 + f1D + landingLen - w };
                const v_f2_inner_end = { x: w / 2 + f2D, y: -effectiveD / 2 + f1D + landingLen - w };
                const v_f2_outer_end = { x: w / 2 + f2D, y: -effectiveD / 2 + f1D + landingLen };
                const v_landing_outer_left = { x: -w / 2, y: -effectiveD / 2 + f1D + landingLen };

                validLocalEdges = [
                    { p1: v_entry_right, p2: v_f1_right_end },
                    { p1: v_f1_right_end, p2: v_f2_inner_end },
                    { p1: v_f2_outer_end, p2: v_landing_outer_left },
                    { p1: v_landing_outer_left, p2: v_entry_left }
                ];
            } else {
                const v_entry_left = { x: -w / 2, y: -effectiveD / 2 };
                const v_entry_right = { x: w / 2, y: -effectiveD / 2 };
                const v_f1_left_end = { x: -w / 2, y: -effectiveD / 2 + f1D + landingLen - w };
                const v_f2_inner_end = { x: -w / 2 - f2D, y: -effectiveD / 2 + f1D + landingLen - w };
                const v_f2_outer_end = { x: -w / 2 - f2D, y: -effectiveD / 2 + f1D + landingLen };
                const v_landing_outer_right = { x: w / 2, y: -effectiveD / 2 + f1D + landingLen };

                validLocalEdges = [
                    { p1: v_entry_left, p2: v_f1_left_end },
                    { p1: v_f1_left_end, p2: v_f2_inner_end },
                    { p1: v_f2_outer_end, p2: v_landing_outer_right },
                    { p1: v_landing_outer_right, p2: v_entry_right }
                ];
            }
            validLocalEdges = validLocalEdges.map(e => ({ p1: flipPt(e.p1), p2: flipPt(e.p2) }));
        } else if (stairType === 'u_shaped') {
            const customLanding = flight1?.landing_length || 0;
            const landingGap = customLanding;
            const landingWidth = w * 2 + landingGap;
            const landingX = turnSign === 1 ? -w / 2 : -w / 2 - w - landingGap;

            if (turnSign === 1) {
                const v_f1_entry_left = { x: -w / 2, y: -effectiveD / 2 };
                const v_f1_entry_right = { x: w / 2, y: -effectiveD / 2 };
                const v_f2_entry_left = { x: w / 2 + landingGap, y: -effectiveD / 2 + f1D - f2D };
                const v_f2_entry_right = { x: 1.5 * w + landingGap, y: -effectiveD / 2 + f1D - f2D };
                const v_landing_top_left = { x: -w / 2, y: -effectiveD / 2 + f1D + landingLen };
                const v_landing_top_right = { x: 1.5 * w + landingGap, y: -effectiveD / 2 + f1D + landingLen };

                validLocalEdges = [
                    { p1: v_f1_entry_left, p2: v_landing_top_left },
                    { p1: v_landing_top_left, p2: v_landing_top_right },
                    { p1: v_landing_top_right, p2: v_f2_entry_right },
                    { p1: v_f1_entry_right, p2: { x: w / 2, y: -effectiveD / 2 + f1D } },
                    { p1: v_f2_entry_left, p2: { x: w / 2 + landingGap, y: -effectiveD / 2 + f1D } }
                ];
            } else {
                const v_f1_entry_left = { x: -w / 2, y: -effectiveD / 2 };
                const v_f1_entry_right = { x: w / 2, y: -effectiveD / 2 };
                const v_f2_entry_left = { x: -1.5 * w - landingGap, y: -effectiveD / 2 + f1D - f2D };
                const v_f2_entry_right = { x: -w / 2 - landingGap, y: -effectiveD / 2 + f1D - f2D };
                const v_landing_top_left = { x: -1.5 * w - landingGap, y: -effectiveD / 2 + f1D + landingLen };
                const v_landing_top_right = { x: w / 2, y: -effectiveD / 2 + f1D + landingLen };

                validLocalEdges = [
                    { p1: v_f1_entry_right, p2: v_landing_top_right },
                    { p1: v_landing_top_right, p2: v_landing_top_left },
                    { p1: v_landing_top_left, p2: v_f2_entry_left },
                    { p1: v_f1_entry_left, p2: { x: -w / 2, y: -effectiveD / 2 + f1D } },
                    { p1: v_f2_entry_right, p2: { x: -w / 2 - landingGap, y: -effectiveD / 2 + f1D } }
                ];
            }
            validLocalEdges = validLocalEdges.map(e => ({ p1: flipPt(e.p1), p2: flipPt(e.p2) }));
        }

        const projectToFaceLocal = (px: number, py: number, faceStart: { x: number; y: number }, faceEnd: { x: number; y: number }) => {
            const fdx = faceEnd.x - faceStart.x;
            const fdy = faceEnd.y - faceStart.y;
            const flen = Math.hypot(fdx, fdy);
            if (flen < 0.1) return { x: faceStart.x, y: faceStart.y };
            const fux = fdx / flen;
            const fuy = fdy / flen;
            const vx = px - faceStart.x;
            const vy = py - faceStart.y;
            let t = (vx * fux + vy * fuy) / flen;
            t = Math.max(0, Math.min(1, t));
            return { x: faceStart.x + fux * t * flen, y: faceStart.y + fuy * t * flen };
        };

        const lastSnappedId = (dragState && dragState.type === 'structure' && dragState.id === struct.id)
            ? dragState.lastSnappedWallId
            : struct.lastSnappedWallId;

        const getBestCandidateForWalls = (wallIds: string[], snapRadius: number) => {
            let bestCand: any = null;

            for (const wid of wallIds) {
                const wall = activeLayer.lines[wid];
                if (!wall) continue;

                const v0 = activeLayer.vertices[wall.vertices[0]];
                const v1 = activeLayer.vertices[wall.vertices[1]];
                if (!v0 || !v1) continue;

                const dx = v1.x - v0.x;
                const dy = v1.y - v0.y;
                const wallLen = Math.hypot(dx, dy);
                if (wallLen < 0.1) continue;

                const ux = dx / wallLen;
                const uy = dy / wallLen;
                const nx = -uy;
                const ny = ux;
                const wallAngle = Math.atan2(dy, dx);

                const centerlineSnap = projectToFaceLocal(x, y, v0, v1);
                const dot = (x - centerlineSnap.x) * nx + (y - centerlineSnap.y) * ny;
                const side = dot >= 0 ? 1 : -1;
                const nxSide = nx * side;
                const nySide = ny * side;

                const offsets = getWallOffsets(wall);
                const wallFaceOffset = side === 1 ? offsets.lo : offsets.ro;

                const join = activeJoins.get(wid);
                const faceEndpoints = getWallFaceEndpoints(wall, side, join, v0, v1);
                const faceStart = faceEndpoints.start;
                const faceEnd = faceEndpoints.end;

                const distStart = (faceStart.x - v0.x) * ux + (faceStart.y - v0.y) * uy;
                const distEnd = (faceEnd.x - v0.x) * ux + (faceEnd.y - v0.y) * uy;
                const dMin = Math.min(distStart, distEnd);
                const dMax = Math.max(distStart, distEnd);

                const currRot = struct.rotation || 0;
                const currCos = Math.cos(currRot);
                const currSin = Math.sin(currRot);

                for (const edge of validLocalEdges) {
                    const L1 = edge.p1;
                    const L2 = edge.p2;

                    const lx = L2.x - L1.x;
                    const ly = L2.y - L1.y;
                    const lenLocal = Math.hypot(lx, ly);
                    if (lenLocal < 0.1) continue;

                    const alpha_local = Math.atan2(ly, lx);
                    const theta_1 = wallAngle - alpha_local;
                    const theta_2 = wallAngle - alpha_local + Math.PI;

                    for (const theta of [theta_1, theta_2]) {
                        let normTheta = theta;
                        while (normTheta > Math.PI) normTheta -= 2 * Math.PI;
                        while (normTheta < -Math.PI) normTheta += 2 * Math.PI;

                        const cos = Math.cos(normTheta);
                        const sin = Math.sin(normTheta);

                        // Penetration check: check that all structure corners are on the cursor side of the wall face
                        const projNormal = (L1.x * cos - L1.y * sin) * nxSide + (L1.x * sin + L1.y * cos) * nySide;
                        let penetrates = false;
                        for (const vc of preLocalCorners) {
                            const r_vc_x = vc.x * cos - vc.y * sin;
                            const r_vc_y = vc.x * sin + vc.y * cos;
                            const projV = r_vc_x * nxSide + r_vc_y * nySide;
                            if (projV < projNormal - 10) {
                                penetrates = true;
                                break;
                            }
                        }
                        if (penetrates) continue;

                        const wL1 = { x: x + L1.x * currCos - L1.y * currSin, y: y + L1.x * currSin + L1.y * currCos };
                        const wL2 = { x: x + L2.x * currCos - L2.y * currSin, y: y + L2.x * currSin + L2.y * currCos };

                        // --- Priority 1: Vertex-to-Vertex snaps ---
                        const vSnaps = [
                            { shapePt: L1, wShapePt: wL1, wallPt: faceStart },
                            { shapePt: L1, wShapePt: wL1, wallPt: faceEnd },
                            { shapePt: L2, wShapePt: wL2, wallPt: faceStart },
                            { shapePt: L2, wShapePt: wL2, wallPt: faceEnd }
                        ];

                        for (const snap of vSnaps) {
                            const d = Math.hypot(snap.wShapePt.x - snap.wallPt.x, snap.wShapePt.y - snap.wallPt.y);
                            if (d < snapRadius) {
                                const rLk_x = snap.shapePt.x * cos - snap.shapePt.y * sin;
                                const rLk_y = snap.shapePt.x * sin + snap.shapePt.y * cos;
                                let cx = snap.wallPt.x - rLk_x;
                                let cy = snap.wallPt.y - rLk_y;
                                cx += nxSide * 2;
                                cy += nySide * 2;

                                const cand = { priority: 1, snapDist: d, x: cx, y: cy, rotation: normTheta, wallId: wid };
                                if (!bestCand || cand.priority < bestCand.priority || (cand.priority === bestCand.priority && cand.snapDist < bestCand.snapDist)) {
                                    bestCand = cand;
                                }
                            }
                        }

                        // --- Priority 2 & 3: Edge-to-Edge and Midpoint snaps ---
                        const wMid = { x: (wL1.x + wL2.x) / 2, y: (wL1.y + wL2.y) / 2 };
                        const wMidSnap = projectToFaceLocal(wMid.x, wMid.y, faceStart, faceEnd);
                        const dEdge = Math.hypot(wMid.x - wMidSnap.x, wMid.y - wMidSnap.y);

                        if (dEdge < snapRadius) {
                            const t_cursor = (wMidSnap.x - v0.x) * ux + (wMidSnap.y - v0.y) * uy;
                            const p1 = (L1.x * cos - L1.y * sin) * ux + (L1.x * sin + L1.y * cos) * uy;
                            const p2 = (L2.x * cos - L2.y * sin) * ux + (L2.x * sin + L2.y * cos) * uy;
                            const p_min = Math.min(p1, p2);
                            const p_max = Math.max(p1, p2);

                            let t_center = t_cursor;
                            if (dMax - dMin > p_max - p_min) {
                                t_center = Math.max(dMin - p_min, Math.min(dMax - p_max, t_cursor));
                            } else {
                                t_center = (dMin + dMax) / 2 - (p_min + p_max) / 2;
                            }

                            const cx2 = v0.x + ux * t_center + nxSide * (wallFaceOffset - projNormal + 2);
                            const cy2 = v0.y + uy * t_center + nySide * (wallFaceOffset - projNormal + 2);

                            const cand2 = { priority: 2, snapDist: dEdge, x: cx2, y: cy2, rotation: normTheta, wallId: wid };
                            if (!bestCand || cand2.priority < bestCand.priority || (cand2.priority === bestCand.priority && cand2.snapDist < bestCand.snapDist)) {
                                bestCand = cand2;
                            }

                            const wFaceMid = { x: (faceStart.x + faceEnd.x) / 2, y: (faceStart.y + faceEnd.y) / 2 };
                            const dMidpoint = Math.hypot(wMid.x - wFaceMid.x, wMid.y - wFaceMid.y);
                            if (dMidpoint < snapRadius) {
                                const t_center_mid = (dMin + dMax) / 2 - (p_min + p_max) / 2;
                                const cx3 = v0.x + ux * t_center_mid + nxSide * (wallFaceOffset - projNormal + 2);
                                const cy3 = v0.y + uy * t_center_mid + nySide * (wallFaceOffset - projNormal + 2);

                                const cand3 = { priority: 3, snapDist: dMidpoint, x: cx3, y: cy3, rotation: normTheta, wallId: wid };
                                if (!bestCand || cand3.priority < bestCand.priority || (cand3.priority === bestCand.priority && cand3.snapDist < bestCand.snapDist)) {
                                    bestCand = cand3;
                                }
                            }
                        }
                    }
                }
            }
            return bestCand;
        };

        let chosenCand: any = null;

        if (lastSnappedId && nearbyWallIds.includes(lastSnappedId)) {
            chosenCand = getBestCandidateForWalls([lastSnappedId], EXIT_THRESHOLD);
        }

        if (!chosenCand) {
            chosenCand = getBestCandidateForWalls(nearbyWallIds, SNAP_RADIUS_FACE);
        }

        if (chosenCand) {
            let finalX = chosenCand.x;
            let finalY = chosenCand.y;
            const finalRotation = chosenCand.rotation;
            const closestWallId = chosenCand.wallId;
            const closestWall = activeLayer.lines[closestWallId];

            const v0 = activeLayer.vertices[closestWall.vertices[0]];
            const v1 = activeLayer.vertices[closestWall.vertices[1]];
            const dx = v1.x - v0.x;
            const dy = v1.y - v0.y;
            const wallLen = Math.hypot(dx, dy);
            const ux = dx / wallLen;
            const uy = dy / wallLen;

            const snapCenterline = projectToFaceLocal(finalX, finalY, v0, v1);
            const dot = (finalX - snapCenterline.x) * (-uy) + (finalY - snapCenterline.y) * ux;
            const side = dot >= 0 ? 1 : -1;
            const nxSide = -uy * side;
            const nySide = ux * side;

            const cosR = Math.cos(finalRotation);
            const sinR = Math.sin(finalRotation);

            const globalCorners = preLocalCorners.map(lc => ({
                x: finalX + (lc.x * cosR - lc.y * sinR),
                y: finalY + (lc.x * sinR + lc.y * cosR)
            }));

            const _isMultiFlight = structureType === 'staircase' && ['l_shaped', 'u_shaped', 'winder'].includes(stairType);
            let perpWallIds = nearbyWallIds;
            if (_isMultiFlight) {
                let gcMinX = Infinity, gcMaxX = -Infinity, gcMinY = Infinity, gcMaxY = -Infinity;
                for (const gc of globalCorners) {
                    if (gc.x < gcMinX) gcMinX = gc.x;
                    if (gc.x > gcMaxX) gcMaxX = gc.x;
                    if (gc.y < gcMinY) gcMinY = gc.y;
                    if (gc.y > gcMaxY) gcMaxY = gc.y;
                }
                const gcCx = (gcMinX + gcMaxX) / 2;
                const gcCy = (gcMinY + gcMaxY) / 2;
                const gcRadius = Math.hypot(gcMaxX - gcMinX, gcMaxY - gcMinY) / 2 + 200;
                const extendedIds: string[] = spatialIdx.wallsNear(gcCx, gcCy, gcRadius);
                const idSet = new Set(nearbyWallIds);
                for (const eid of extendedIds) idSet.add(eid);
                perpWallIds = Array.from(idSet);
            }

            for (const widPerp of perpWallIds) {
                if (widPerp === closestWall.id) continue;
                const perpWall = activeLayer.lines[widPerp];
                if (!perpWall) continue;

                const pv0 = activeLayer.vertices[perpWall.vertices[0]];
                const pv1 = activeLayer.vertices[perpWall.vertices[1]];
                if (!pv0 || !pv1) continue;
                const pdx = pv1.x - pv0.x;
                const pdy = pv1.y - pv0.y;
                const pLen = Math.hypot(pdx, pdy);
                if (pLen < 0.1) continue;
                const pux = pdx / pLen;
                const puy = pdy / pLen;

                if (Math.abs(ux * pux + uy * puy) > 0.7) continue;

                const pvx = finalX - pv0.x;
                const pvy = finalY - pv0.y;
                let pt = (pvx * pux + pvy * puy) / pLen;
                pt = Math.max(0, Math.min(1, pt));
                const perpSnappedPt = { x: pv0.x + pux * pt * pLen, y: pv0.y + puy * pt * pLen };

                const sharedVertexId = closestWall.vertices.find((vid: any) => perpWall.vertices.includes(vid));
                if (sharedVertexId) {
                    const sharedVertex = activeLayer.vertices[sharedVertexId];
                    if (sharedVertex) {
                        const distToShared = Math.hypot(perpSnappedPt.x - sharedVertex.x, perpSnappedPt.y - sharedVertex.y);
                        if (distToShared < 5.0) {
                            continue;
                        }
                    }
                }

                const pnx = -puy;
                const pny = pux;
                const pdot = (finalX - perpSnappedPt.x) * pnx + (finalY - perpSnappedPt.y) * pny;
                const pside = pdot >= 0 ? 1 : -1;
                const pnxSide = pnx * pside;
                const pnySide = pny * pside;

                const perpWallThickness = perpWall.properties?.thickness?.length ?? 200;
                const perpAlign = perpWall.properties?.alignment ?? 'center';
                const perpLineOffset = perpWall.properties?.lineOffset ?? 0;
                const perpBaseLo = perpAlign === 'left' ? perpWallThickness : (perpAlign === 'right' ? 0 : perpWallThickness / 2);
                const perpBaseRo = perpAlign === 'left' ? 0 : (perpAlign === 'right' ? perpWallThickness : perpWallThickness / 2);
                const perpFaceOffset = pside === 1 ? (perpBaseLo + perpLineOffset) : (perpBaseRo - perpLineOffset);

                let minProjPerp = Infinity;
                for (const gc of globalCorners) {
                    const proj = (gc.x - perpSnappedPt.x) * pnxSide + (gc.y - perpSnappedPt.y) * pnySide;
                    if (proj < minProjPerp) {
                        minProjPerp = proj;
                    }
                }

                const targetOffset = perpFaceOffset + 2;
                if (minProjPerp < targetOffset) {
                    const pushDist = targetOffset - minProjPerp;
                    finalX += pnxSide * pushDist;
                    finalY += pnySide * pushDist;

                    for (const gc of globalCorners) {
                        gc.x += pnxSide * pushDist;
                        gc.y += pnySide * pushDist;
                    }
                }
            }

            if (dragState && dragState.type === 'structure' && dragState.id === struct.id) {
                dragState.lastSnappedWallId = closestWallId;
            }
            struct.lastSnappedWallId = closestWallId;

            const altitude = struct.properties?.altitude?.length ?? struct.altitude ?? 0;
            return { x: finalX, y: finalY, rotation: finalRotation, altitude, valid: true };
        } else {
            if (dragState && dragState.type === 'structure' && dragState.id === struct.id) {
                dragState.lastSnappedWallId = null;
            }
            struct.lastSnappedWallId = null;

            const altitude = struct.properties?.altitude?.length ?? struct.altitude ?? 0;
            return { x, y, rotation: struct.rotation || 0, altitude, valid: true };
        }
    }

    // B. Face and Centerline snaps - Constrained to cursor side of the wall
    // Allow certain structure types (sunshade/sunset) to be placed anywhere.
    // They should not be forcibly constrained to wall faces — return early
    // so the UI can place them at the cursor location while preserving
    // wall snap behaviour for other types.
    const freePlaceTypes = ['sunshade', 'sunset', 'sun_set', 'sun set'];
    if (freePlaceTypes.includes(structureType)) {
        if (dragState && dragState.type === 'structure' && dragState.id === struct.id) {
            dragState.lastSnappedWallId = null;
            dragState.lastSnappedFace = null;
        }
        struct.lastSnappedWallId = null;
        const altitude = struct.properties?.altitude?.length ?? struct.altitude ?? 0;
        return { x, y, rotation: struct.rotation || 0, altitude, valid: true };
    }
    let bestDist = Infinity;
    let bestSnapX = x;
    let bestSnapY = y;
    let bestRotation = struct.rotation || 0;
    let isSnapped = false;
    let bestWallId: string | null = null;
    let bestFaceType: 'left' | 'left_inside' | 'right' | 'right_inside' | 'center' | 'center_min' | 'center_max' | null = null;

    const projectToFace = (px: number, py: number, faceStart: { x: number; y: number }, faceEnd: { x: number; y: number }) => {
        const fdx = faceEnd.x - faceStart.x;
        const fdy = faceEnd.y - faceStart.y;
        const flen = Math.hypot(fdx, fdy);
        if (flen < 0.1) return { x: faceStart.x, y: faceStart.y };
        const fux = fdx / flen;
        const fuy = fdy / flen;
        const vx = px - faceStart.x;
        const vy = py - faceStart.y;
        let t = (vx * fux + vy * fuy) / flen;
        t = Math.max(0, Math.min(1, t));
        return { x: faceStart.x + fux * t * flen, y: faceStart.y + fuy * t * flen };
    };

    const snapToWallLine = (pt: { x: number; y: number }, wall: any, vertices: any) => {
        const v0 = vertices[wall.vertices[0]];
        const v1 = vertices[wall.vertices[1]];
        if (!v0 || !v1) return null;
        return projectToFace(pt.x, pt.y, v0, v1);
    };

    for (const wid of nearbyWalls) {
        const wall = activeLayer.lines[wid];
        if (!wall) continue;
        const join = activeJoins.get(wid);
        if (!join) continue;

        const centerlineSnap = snapToWallLine({ x, y }, wall, activeLayer.vertices);
        if (!centerlineSnap) continue;

        const v0 = activeLayer.vertices[wall.vertices[0]];
        const v1 = activeLayer.vertices[wall.vertices[1]];
        const dx = v1.x - v0.x;
        const dy = v1.y - v0.y;
        const wallLen = Math.hypot(dx, dy);
        if (wallLen < 0.1) continue;
        const ux = dx / wallLen;
        const uy = dy / wallLen;
        const nx = -uy;
        const ny = ux;
        const wallAngle = Math.atan2(dy, dx);

        // 1. Left Face Snap (1st line of wall)
        const leftFace = { start: join.start.left, end: join.end.left };
        const snapLeft = projectToFace(x, y, leftFace.start, leftFace.end);
        const dirLeftX = nx;
        const dirLeftY = ny;

        let targetLeftX = snapLeft.x + dirLeftX * (structDepth / 2);
        let targetLeftY = snapLeft.y + dirLeftY * (structDepth / 2);

        let allowLeft = true;
        if (insideOnly) {
            const hasAreas = activeLayer.areas && Object.keys(activeLayer.areas).length > 0;
            if (hasAreas) {
                const isLeftInside = isPointInAnyArea(snapLeft.x + dirLeftX * 10, snapLeft.y + dirLeftY * 10, activeLayer);
                allowLeft = isLeftInside;
            }
        }

        const isCurrentlyLeft = dragState &&
            dragState.type === 'structure' &&
            dragState.id === struct.id &&
            dragState.lastSnappedWallId === wid &&
            dragState.lastSnappedFace === 'left';
        const distLeft = Math.hypot(x - targetLeftX, y - targetLeftY) - (isCurrentlyLeft ? 30 : 0);

        let targetLeftInsideX = targetLeftX;
        let targetLeftInsideY = targetLeftY;
        let distLeftInside = Infinity;
        if (isColumnOrBeam) {
            targetLeftInsideX = snapLeft.x - dirLeftX * (structDepth / 2);
            targetLeftInsideY = snapLeft.y - dirLeftY * (structDepth / 2);
            const isCurrentlyLeftInside = dragState &&
                dragState.type === 'structure' &&
                dragState.id === struct.id &&
                dragState.lastSnappedWallId === wid &&
                dragState.lastSnappedFace === 'left_inside';
            distLeftInside = Math.hypot(x - targetLeftInsideX, y - targetLeftInsideY) - (isCurrentlyLeftInside ? 30 : 0);
        }

        // 2. Right Face Snap (2nd line of wall)
        const rightFace = { start: join.start.right, end: join.end.right };
        const snapRight = projectToFace(x, y, rightFace.start, rightFace.end);
        const dirRightX = -nx;
        const dirRightY = -ny;

        let targetRightX = snapRight.x + dirRightX * (structDepth / 2);
        let targetRightY = snapRight.y + dirRightY * (structDepth / 2);

        let allowRight = true;
        if (insideOnly) {
            const hasAreas = activeLayer.areas && Object.keys(activeLayer.areas).length > 0;
            if (hasAreas) {
                const isRightInside = isPointInAnyArea(snapRight.x + dirRightX * 10, snapRight.y + dirRightY * 10, activeLayer);
                allowRight = isRightInside;
            }
        }

        const isCurrentlyRight = dragState &&
            dragState.type === 'structure' &&
            dragState.id === struct.id &&
            dragState.lastSnappedWallId === wid &&
            dragState.lastSnappedFace === 'right';
        const distRight = Math.hypot(x - targetRightX, y - targetRightY) - (isCurrentlyRight ? 30 : 0);

        let targetRightInsideX = targetRightX;
        let targetRightInsideY = targetRightY;
        let distRightInside = Infinity;
        if (isColumnOrBeam) {
            targetRightInsideX = snapRight.x - dirRightX * (structDepth / 2);
            targetRightInsideY = snapRight.y - dirRightY * (structDepth / 2);
            const isCurrentlyRightInside = dragState &&
                dragState.type === 'structure' &&
                dragState.id === struct.id &&
                dragState.lastSnappedWallId === wid &&
                dragState.lastSnappedFace === 'right_inside';
            distRightInside = Math.hypot(x - targetRightInsideX, y - targetRightInsideY) - (isCurrentlyRightInside ? 30 : 0);
        }

        if (allowLeft && distLeft < bestDist) {
            bestDist = distLeft;
            bestSnapX = targetLeftX;
            bestSnapY = targetLeftY;
            bestRotation = wallAngle;
            isSnapped = true;
            bestWallId = wid;
            bestFaceType = 'left';
        }

        if (isColumnOrBeam && allowLeft && distLeftInside < bestDist) {
            bestDist = distLeftInside;
            bestSnapX = targetLeftInsideX;
            bestSnapY = targetLeftInsideY;
            bestRotation = wallAngle;
            isSnapped = true;
            bestWallId = wid;
            bestFaceType = 'left_inside';
        }

        if (allowRight && distRight < bestDist) {
            bestDist = distRight;
            bestSnapX = targetRightX;
            bestSnapY = targetRightY;
            bestRotation = wallAngle;
            isSnapped = true;
            bestWallId = wid;
            bestFaceType = 'right';
        }

        if (isColumnOrBeam && allowRight && distRightInside < bestDist) {
            bestDist = distRightInside;
            bestSnapX = targetRightInsideX;
            bestSnapY = targetRightInsideY;
            bestRotation = wallAngle;
            isSnapped = true;
            bestWallId = wid;
            bestFaceType = 'right_inside';
        }

        // 3. Centerline Snap (Fallback) - SKIP FOR INSIDE-ONLY STRUCTURES AND COLUMNS/BEAMS
        if (!insideOnly && !isColumnOrBeam) {
            const isCurrentlyCenter = dragState &&
                dragState.type === 'structure' &&
                dragState.id === struct.id &&
                dragState.lastSnappedWallId === wid &&
                dragState.lastSnappedFace === 'center';

            const wallThickness = wall.properties?.thickness?.length ?? 200;
            const align = wall.properties?.alignment ?? 'center';
            const lineOffset = wall.properties?.lineOffset ?? 0;
            const baseLo = align === 'left' ? wallThickness : (align === 'right' ? 0 : wallThickness / 2);
            const baseRo = align === 'left' ? 0 : (align === 'right' ? wallThickness : wallThickness / 2);
            const centerOffset = ((baseLo + lineOffset) - (baseRo - lineOffset)) / 2;

            const physicalCenterSnapX = centerlineSnap.x + nx * centerOffset;
            const physicalCenterSnapY = centerlineSnap.y + ny * centerOffset;

            const distCenter = Math.hypot(x - physicalCenterSnapX, y - physicalCenterSnapY) - (isCurrentlyCenter ? 30 : 0);

            if (distCenter < bestDist) {
                bestDist = distCenter;
                bestSnapX = physicalCenterSnapX;
                bestSnapY = physicalCenterSnapY;
                bestRotation = wallAngle;
                isSnapped = true;
                bestWallId = wid;
                bestFaceType = 'center';
            }
        }
    }

    let finalX = x;
    let finalY = y;
    let finalRotation = struct.rotation || 0;
    let valid = true;

    if (isSnapped && bestDist < SNAP_RADIUS) {
        finalX = bestSnapX;
        finalY = bestSnapY;
        finalRotation = bestRotation;
        valid = true;
        if (dragState && dragState.type === 'structure' && dragState.id === struct.id) {
            dragState.lastSnappedWallId = bestWallId;
            dragState.lastSnappedFace = bestFaceType;
        }
    } else {
        if (dragState && dragState.type === 'structure' && dragState.id === struct.id) {
            dragState.lastSnappedWallId = null;
            dragState.lastSnappedFace = null;
        }
    }

    const altitude = struct.properties?.altitude?.length ?? struct.altitude ?? 0;
    return { x: finalX, y: finalY, rotation: finalRotation, altitude, valid };
}
