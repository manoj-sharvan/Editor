import type { CustomStairDefinition } from '../models/Structure';

export interface ValidationResult {
    valid: boolean;
    errors: string[];
    warnings: string[];
}

export interface ComputedSegment {
    type: "flight" | "landing" | "winder";
}

export interface ComputedFlight extends ComputedSegment {
    type: "flight";
    id: string;
    startX: number;
    startY: number;
    endX: number;
    endY: number;
    angle: number;
    width: number;
    stepCount: number;
    run: number;
}

export interface ComputedLanding extends ComputedSegment {
    type: "landing";
    id: string;
    x: number;
    y: number;
    width: number;
    depth: number;
    angle: number;
}

export interface ComputedWinder extends ComputedSegment {
    type: "winder";
    id: string;
    x: number;
    y: number;
    width: number;
    depth: number;
    angle: number;
    winderCount: number;
    turnSign: number; // 1 for left, -1 for right
}

export interface ComputedCustomStair {
    segments: ComputedSegment[];
}

class CustomStairGeometryCache {
    private cache = new Map<string, ComputedCustomStair>();

    get(key: string): ComputedCustomStair | undefined {
        return this.cache.get(key);
    }

    set(key: string, data: ComputedCustomStair) {
        this.cache.set(key, data);
    }

    clear() {
        this.cache.clear();
    }
}

export const computedCustomStairCache = new CustomStairGeometryCache();

export const customStairEngine = {
    validateCustomStair: (def: CustomStairDefinition): ValidationResult => {
        const errors: string[] = [];
        const warnings: string[] = [];

        if (!def || !def.nodes || def.nodes.length < 2) {
            errors.push("A custom stair must have at least 2 nodes.");
            return { valid: false, errors, warnings };
        }

        // Check for duplicates
        const seen = new Set<string>();
        for (let i = 0; i < def.nodes.length; i++) {
            const node = def.nodes[i];
            const posKey = `${Math.round(node.x)},${Math.round(node.y)}`;
            if (seen.has(posKey)) {
                errors.push(`Duplicate node position detected at (${node.x}, ${node.y}).`);
            }
            seen.add(posKey);
        }

        // Check flight lengths
        for (let i = 0; i < def.nodes.length - 1; i++) {
            const dx = def.nodes[i + 1].x - def.nodes[i].x;
            const dy = def.nodes[i + 1].y - def.nodes[i].y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            const minFlightLength = (def.treadDepth || 250) * 3;
            if (dist < minFlightLength) {
                warnings.push(`Flight between nodes ${i} and ${i+1} is short (run: ${dist.toFixed(1)}).`);
            }
        }

        // Self intersection check (simplified bounding box overlap for flights)
        // A robust intersection check would do line segment intersection testing.
        for (let i = 0; i < def.nodes.length - 1; i++) {
            const p1 = def.nodes[i];
            const p2 = def.nodes[i + 1];
            for (let j = i + 2; j < def.nodes.length - 1; j++) {
                const p3 = def.nodes[j];
                const p4 = def.nodes[j + 1];
                if (doLineSegmentsIntersect(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y, p4.x, p4.y)) {
                    errors.push(`Path self-intersection detected between flights ${i} and ${j}.`);
                }
            }
        }

        return { valid: errors.length === 0, errors, warnings };
    },

    computeCustomStair: (def: CustomStairDefinition): ComputedCustomStair => {
        const segments: ComputedSegment[] = [];
        
        if (!def || !def.nodes || def.nodes.length < 2) {
            return { segments };
        }

        customStairEngine.beforeCompute(def);

        let currentSteps = 0;

        // Pre-compute landing info for each turn node so flights can
        // derive their startAdjust / endAdjust from the actual geometry.
        interface LandingInfo {
            cx: number; cy: number;
            lWidth: number; lDepth: number;
            inAngle: number; // incoming flight angle (landing depth axis)
        }
        const landingInfoByNode: (LandingInfo | null)[] = new Array(def.nodes.length).fill(null);

        for (let i = 1; i < def.nodes.length - 1; i++) {
            const prev = def.nodes[i - 1];
            const cur  = def.nodes[i];
            const next = def.nodes[i + 1];
            const inAngle  = Math.atan2(cur.y - prev.y, cur.x - prev.x);
            const outAngle = Math.atan2(next.y - cur.y, next.x - cur.x);

            let angleDiff = outAngle - inAngle;
            while (angleDiff >  Math.PI) angleDiff -= Math.PI * 2;
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            const turnSign = angleDiff > 0 ? 1 : -1;

            const lWidth = cur.landingWidth  ?? def.stairWidth;
            const lDepth = cur.landingDepth   ?? def.stairWidth;

            // Shift so step-side edges stay fixed, expansion goes outward
            const depthShift = (lDepth - def.stairWidth) / 2;
            const widthShift = turnSign * (lWidth - def.stairWidth) / 2;
            const perpAngle  = inAngle + Math.PI / 2;
            const cx = cur.x + Math.cos(inAngle) * depthShift + Math.cos(perpAngle) * widthShift;
            const cy = cur.y + Math.sin(inAngle) * depthShift + Math.sin(perpAngle) * widthShift;

            landingInfoByNode[i] = { cx, cy, lWidth, lDepth, inAngle };
        }

        // Top landing (last node)
        if (def.hasTopLanding && def.nodes.length >= 2) {
            const lastIdx  = def.nodes.length - 1;
            const lastNode = def.nodes[lastIdx];
            const prevNode = def.nodes[lastIdx - 1];
            const inAngle  = Math.atan2(lastNode.y - prevNode.y, lastNode.x - prevNode.x);
            const lWidth = lastNode.landingWidth ?? def.stairWidth;
            const lDepth = lastNode.landingDepth ?? def.stairWidth;
            const depthShift = (lDepth - def.stairWidth) / 2;
            const cx = lastNode.x + Math.cos(inAngle) * depthShift;
            const cy = lastNode.y + Math.sin(inAngle) * depthShift;
            landingInfoByNode[lastIdx] = { cx, cy, lWidth, lDepth, inAngle };
        }

        // Generate flight + landing segments
        for (let i = 0; i < def.nodes.length - 1; i++) {
            const n1 = def.nodes[i];
            const n2 = def.nodes[i + 1];
            
            const dx_nodes = n2.x - n1.x;
            const dy_nodes = n2.y - n1.y;
            const nodeAngle = Math.atan2(dy_nodes, dx_nodes);
            
            let pStartX = n1.x;
            let pStartY = n1.y;

            // If starting from a turn landing, anchor to the expanded outer corner
            if (i > 0 && landingInfoByNode[i]) {
                const li = landingInfoByNode[i]!;
                const fwdAngle = li.inAngle;
                
                let angleDiff = nodeAngle - fwdAngle;
                while (angleDiff >  Math.PI) angleDiff -= Math.PI * 2;
                while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
                const turnSign = angleDiff > 0 ? 1 : -1;
                
                const latAngle = fwdAngle + turnSign * Math.PI / 2;
                const depthExpansion = Math.max(0, li.lDepth - def.stairWidth);
                const widthExpansion = Math.max(0, li.lWidth - def.stairWidth);
                
                pStartX += Math.cos(fwdAngle) * depthExpansion;
                pStartY += Math.sin(fwdAngle) * depthExpansion;
                pStartX += Math.cos(latAngle) * widthExpansion;
                pStartY += Math.sin(latAngle) * widthExpansion;
                
                pStartX += Math.cos(nodeAngle) * (def.stairWidth / 2);
                pStartY += Math.sin(nodeAngle) * (def.stairWidth / 2);
            }

            let pEndX = n2.x;
            let pEndY = n2.y;

            // If ending at a turn landing, anchor to the START of the landing (the non-expanded edge)
            if (landingInfoByNode[i + 1]) {
                const li = landingInfoByNode[i + 1]!;
                const fwdAngle = li.inAngle;
                
                // The previous flight should always anchor to the non-expanded edge (the start)
                // So we do not apply any lateral widthExpansion shift to pEndX, pEndY.
                
                pEndX -= Math.cos(fwdAngle) * (def.stairWidth / 2);
                pEndY -= Math.sin(fwdAngle) * (def.stairWidth / 2);
            }

            const dx = pEndX - pStartX;
            const dy = pEndY - pStartY;
            const run = Math.sqrt(dx * dx + dy * dy);
            // The flight will naturally tilt if the start and end anchors shifted differently
            const actualAngle = Math.atan2(dy, dx);
            
            const treadDepth = def.treadDepth || 250;
            const stepCount = Math.max(1, Math.floor(run / treadDepth));

            segments.push({
                type: "flight",
                id: `flight_${i}`,
                startX: pStartX,
                startY: pStartY,
                endX: pEndX,
                endY: pEndY,
                angle: actualAngle,
                width: def.stairWidth,
                stepCount,
                run: run
            } as ComputedFlight);

            currentSteps += stepCount;

            // Emit the landing/winder segment at n2 (if it's a turn node)
            if (i < def.nodes.length - 2 && landingInfoByNode[i + 1]) {
                const li = landingInfoByNode[i + 1]!;
                const n3 = def.nodes[i + 2];
                const nextAngle = Math.atan2(n3.y - n2.y, n3.x - n2.x);
                let angleDiff = nextAngle - nodeAngle;
                while (angleDiff >  Math.PI) angleDiff -= Math.PI * 2;
                while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
                const turnSign = angleDiff > 0 ? 1 : -1;

                const turnMode = n2.turnMode || def.defaultTurnMode || "landing";

                if (turnMode === "landing") {
                    segments.push({
                        type: "landing", id: `turn_${i}`,
                        x: li.cx, y: li.cy,
                        width: li.lWidth, depth: li.lDepth,
                        angle: li.inAngle,
                    } as ComputedLanding);
                } else if (turnMode === "winder") {
                    segments.push({
                        type: "winder", id: `turn_${i}`,
                        x: li.cx, y: li.cy,
                        width: li.lWidth, depth: li.lDepth,
                        angle: li.inAngle,
                        winderCount: 3,
                        turnSign
                    } as ComputedWinder);
                    currentSteps += 3;
                }
            }
        }

        // Emit top landing segment
        if (def.hasTopLanding && landingInfoByNode[def.nodes.length - 1]) {
            const li = landingInfoByNode[def.nodes.length - 1]!;
            segments.push({
                type: "landing", id: `turn_end`,
                x: li.cx, y: li.cy,
                width: li.lWidth, depth: li.lDepth,
                angle: li.inAngle,
            } as ComputedLanding);
        }

        customStairEngine.afterCompute(def, { segments });

        return { segments };
    },

    beforeCompute: (_def: CustomStairDefinition) => {
        // Plugin hook
    },

    afterCompute: (_def: CustomStairDefinition, _result: ComputedCustomStair) => {
        // Plugin hook
    }
};

// Helper for self-intersection check
function doLineSegmentsIntersect(
    p0_x: number, p0_y: number, p1_x: number, p1_y: number, 
    p2_x: number, p2_y: number, p3_x: number, p3_y: number
): boolean {
    const s1_x = p1_x - p0_x;     const s1_y = p1_y - p0_y;
    const s2_x = p3_x - p2_x;     const s2_y = p3_y - p2_y;

    const s = (-s1_y * (p0_x - p2_x) + s1_x * (p0_y - p2_y)) / (-s2_x * s1_y + s1_x * s2_y);
    const t = ( s2_x * (p0_y - p2_y) - s2_y * (p0_x - p2_x)) / (-s2_x * s1_y + s1_x * s2_y);

    if (s >= 0 && s <= 1 && t >= 0 && t <= 1) {
        // Intersection detected
        return true;
    }

    return false; // No collision
}
