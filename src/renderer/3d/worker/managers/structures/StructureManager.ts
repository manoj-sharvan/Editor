/**
 * StructureManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Worker-side manager for structural elements.
 *
 * All input values are in MILLIMETRES (matching the app's sceneStore).
 * Conversion to Three.js world units (1 unit = 1 metre) is done here via sc():
 *   sc(mm) = mm / 1000
 *
 * Mirrors the reference createStructure3D() logic from the old R3F implementation
 * but runs entirely inside the render worker thread — no React, no hooks.
 */

import * as THREE from 'three';
import type { WireStructure, WireEntityUpdate, WireStructureMaterial } from '../../protocol';
import { customStairGeometryCache } from './CustomStairGeometryCache';
import { customStairEngine } from '../../../../../core/engine/customStairEngine';
import type { ComputedFlight, ComputedLanding, ComputedWinder } from '../../../../../core/engine/customStairEngine';
import { workerTextureCache } from '../common/WorkerTextureCache';
import { addGlobalEdges } from '../common/Utils';

// ── Unit helper ───────────────────────────────────────────────────────────────
/** Convert millimetres → metres (Three.js world units) */
const sc = (mm: number) => mm / 1000;

// ── Material helpers ──────────────────────────────────────────────────────────

function structMat(cfg?: WireStructureMaterial, defaultColor = '#808080'): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color: cfg?.color ? `#${cfg.color.replace('#', '')}` : defaultColor,
        roughness: cfg?.roughness ?? 0.85,
        metalness: cfg?.metalness ?? 0.0,
        opacity: cfg?.opacity ?? 1.0,
        transparent: (cfg?.opacity ?? 1.0) < 1,
    });
}

/**
 * Apply a material override to a single mesh.
 * Supports BOTH formats:
 *   - WireStructureMaterial  (repeatX/repeatY in mm)
 *   - WireItemMaterialOverride (repeat: [x,y] as UV multiplier, normalUrl, roughnessUrl, etc.)
 */
async function applyStructTexture(
    mesh: THREE.Mesh,
    cfg: any,
    matIndex = 0,
): Promise<void> {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const mat = mats[matIndex] as THREE.MeshStandardMaterial;
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;

    // Apply scalar properties
    if (cfg.color) mat.color.set(`#${(cfg.color as string).replace('#', '')}`);
    if (cfg.roughness !== undefined) mat.roughness = cfg.roughness;
    if (cfg.metalness !== undefined) mat.metalness = cfg.metalness;
    if (cfg.opacity !== undefined) {
        mat.opacity = cfg.opacity;
        mat.transparent = cfg.opacity < 1;
    }

    // isColorEdited means color-only, clear all texture maps
    if (cfg.isColorEdited) {
        mat.map = null;
        mat.normalMap = null;
        mat.roughnessMap = null;
        mat.metalnessMap = null;
        mat.needsUpdate = true;
        return;
    }

    if (!cfg.mapUrl) return;

    try {
        // Support both repeat formats:
        //   WireStructureMaterial:      repeatX/repeatY in mm → UV = 1000/mm
        //   WireItemMaterialOverride:   repeat: [x, y] as direct UV multiplier
        let rx: number, ry: number;
        if (Array.isArray(cfg.repeat)) {
            rx = cfg.repeat[0] ?? 1;
            ry = cfg.repeat[1] ?? 1;
        } else {
            rx = 1000 / (cfg.repeatX || 1000);
            ry = 1000 / (cfg.repeatY || 1000);
        }
        const rot = ((cfg.rotation ?? 0) * Math.PI) / 180;
        const flipY = cfg.flipY ?? true;

        const tex = await workerTextureCache.load(cfg.mapUrl, { repeatX: rx, repeatY: ry, rotation: rot, flipY });
        if (!mesh.parent && !mesh.name) return; // disposed

        mat.map = tex;
        if (!cfg.color) mat.color.set(0xffffff);
        mat.needsUpdate = true;

        // PBR maps (from material editor WireItemMaterialOverride format)
        const pbrSlots: [string, string][] = [
            ['normalUrl', 'normalMap'],
            ['roughnessUrl', 'roughnessMap'],
            ['metalnessUrl', 'metalnessMap'],
        ];
        for (const [urlKey, slotKey] of pbrSlots) {
            const url = cfg[urlKey] as string | undefined;
            if (!url) continue;
            workerTextureCache.load(url, { repeatX: rx, repeatY: ry, rotation: rot, flipY })
                .then(pbrTex => {
                    pbrTex.colorSpace = THREE.NoColorSpace;
                    (mat as any)[slotKey] = pbrTex;
                    mat.needsUpdate = true;
                })
                .catch(() => { });
        }
    } catch {
        // texture load failed — keep solid color
    }
}

/** Apply material overrides to all named meshes inside a group */
async function applyGroupTextures(
    group: THREE.Group,
    materials: Record<string, any>,
): Promise<void> {
    for (const [partName, cfg] of Object.entries(materials)) {
        // Skip entries with no visual changes
        if (!cfg.mapUrl && !cfg.isColorEdited && !cfg.color &&
            cfg.roughness === undefined && cfg.metalness === undefined && cfg.opacity === undefined) continue;

        group.traverse(child => {
            if (!(child instanceof THREE.Mesh)) return;
            // Match by mesh name or material name (material editor uses std.name || mesh.name)
            const childMats = Array.isArray(child.material) ? child.material : [child.material];
            const matName = (childMats[0] as THREE.MeshStandardMaterial)?.name;
            if (child.name !== partName && matName !== partName) return;
            applyStructTexture(child, cfg, 0).catch(() => { });
        });
    }
}

// ── Geometry builders ─────────────────────────────────────────────────────────

// (Unused geometry builders removed)

function buildWinderGeometry(
    winderCount: number, stepH: number, w: number, turnSign: number
): THREE.BufferGeometry[] {
    const geometries: THREE.BufferGeometry[] = [];
    
    // In XY plane (which maps to XZ after rotateX(-PI/2)):
    // RIGHT turn (turnSign = 1): center is (-w/2, w/2). Angle from 0 to -0.5*PI.
    // LEFT turn (turnSign = -1): center is (w/2, w/2). Angle from PI to 1.5*PI.
    const cx = turnSign === -1 ? w / 2 : -w / 2;
    const cy = w / 2;
    const startAngle = turnSign === -1 ? Math.PI : 0;
    const endAngle = turnSign === -1 ? 1.5 * Math.PI : -0.5 * Math.PI;
    const totalAngle = endAngle - startAngle;
    const winderAngle = totalAngle / winderCount;

    for (let i = 0; i < winderCount; i++) {
        const a0 = startAngle + i * winderAngle;
        const a1 = startAngle + (i + 1) * winderAngle;
        
        const pie = new THREE.Shape();
        pie.moveTo(cx, cy);
        
        const minA = Math.min(a0, a1);
        const maxA = Math.max(a0, a1);
        const segs = 4;
        // Draw CCW for Three.js Shape
        for (let s = 0; s <= segs; s++) {
            const a = minA + (maxA - minA) * (s / segs);
            pie.lineTo(cx + w * Math.cos(a), cy + w * Math.sin(a));
        }
        pie.lineTo(cx, cy);

        const pieGeo = new THREE.ExtrudeGeometry(pie, { steps: 1, depth: stepH, bevelEnabled: false });
        pieGeo.rotateX(-Math.PI / 2);
        // Do NOT translate vertically here, it's handled when placing the mesh
        pieGeo.computeVertexNormals();
        
        pieGeo.clearGroups();
        const piePos = pieGeo.attributes.position;
        const pieIdx = pieGeo.index;
        const pA = new THREE.Vector3(), pB = new THREE.Vector3(), pC = new THREE.Vector3();
        const pCb = new THREE.Vector3(), pAb = new THREE.Vector3();
        const count = pieIdx ? pieIdx.count : piePos.count;
        for (let ii = 0; ii < count; ii += 3) {
            const a = pieIdx ? pieIdx.getX(ii) : ii;
            const b = pieIdx ? pieIdx.getX(ii + 1) : ii + 1;
            const c = pieIdx ? pieIdx.getX(ii + 2) : ii + 2;
            pA.fromBufferAttribute(piePos, a); pB.fromBufferAttribute(piePos, b); pC.fromBufferAttribute(piePos, c);
            pCb.subVectors(pC, pB); pAb.subVectors(pA, pB); pCb.cross(pAb).normalize();
            const mi = pCb.y > 0.5 ? 1 : pCb.y < -0.5 ? 2 : 0;
            pieGeo.addGroup(ii, 3, mi);
        }
        
        geometries.push(pieGeo);
    }
    return geometries;
}

/**
 * Build a single straight flight sub-group.
 * Flight runs from z=0 to z=fD, rise from y=0 to y=fH.
 * Width is centred on X axis.
 */
function buildStraightFlight(
    stepCount: number, stepH: number, stepD: number,
    fW: number, fH: number, fD: number,
    bottomType: string,
    mats: THREE.MeshStandardMaterial[],       // [sides, top/treads, bottom/soffits]
    matArrBox: THREE.MeshStandardMaterial[],  // [+X,-X,+Y,-Y,+Z,-Z]
): THREE.Group {
    const fg = new THREE.Group();

    if (bottomType === 'flat') {
        const L = Math.sqrt(fD * fD + fH * fH);
        const soffitT = Math.max(stepH * 0.6, 0.002);
        const backClipX = Math.min(fD, soffitT * L / fH);
        const frontClipY = Math.max(0, fH - soffitT * L / fD);

        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        for (let i = 0; i < stepCount; i++) {
            const riseY = (i + 1) * stepH;
            const treadX = (i + 1) * stepD;
            shape.lineTo(i * stepD, riseY);
            shape.lineTo(treadX, riseY);
        }
        shape.lineTo(fD, frontClipY);
        shape.lineTo(backClipX, 0);
        shape.lineTo(0, 0);

        const geo = new THREE.ExtrudeGeometry(shape, { steps: 1, depth: fW, bevelEnabled: false });
        geo.translate(0, 0, -fW / 2);
        geo.rotateY(-Math.PI / 2);

        // Assign material groups by face normal
        geo.computeVertexNormals();
        geo.clearGroups();
        const pos = geo.attributes.position;
        const idx = geo.index;
        const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
        const cb = new THREE.Vector3(), ab = new THREE.Vector3();

        const count = idx ? idx.count : pos.count;
        for (let i = 0; i < count; i += 3) {
            const a = idx ? idx.getX(i) : i;
            const b = idx ? idx.getX(i + 1) : i + 1;
            const c = idx ? idx.getX(i + 2) : i + 2;

            vA.fromBufferAttribute(pos, a); vB.fromBufferAttribute(pos, b); vC.fromBufferAttribute(pos, c);
            cb.subVectors(vC, vB); ab.subVectors(vA, vB); cb.cross(ab).normalize();
            const matIdx = Math.abs(cb.x) > 0.5 ? 0 : (cb.y > 0.01 || cb.z > 0.01 ? 1 : 2);
            geo.addGroup(i, 3, matIdx);
        }

        const mesh = new THREE.Mesh(geo, mats);
        mesh.name = 'Staircase';
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        fg.add(mesh);
    } else {
        const nosingStepped = stepD * 0.1;
        for (let i = 0; i < stepCount; i++) {
            const isLast = i === stepCount - 1;
            const actualD = isLast ? stepD : stepD + nosingStepped;
            const geo = new THREE.BoxGeometry(fW, stepH, actualD);
            const mesh = new THREE.Mesh(geo, matArrBox);
            mesh.name = 'Staircase';
            mesh.position.y = i * stepH + stepH / 2;
            mesh.position.z = i * stepD + actualD / 2;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            fg.add(mesh);
        }
    }
    return fg;
}

function buildLanding(
    lW: number, lD: number, lH: number,
    mats: THREE.MeshStandardMaterial[],
): THREE.Mesh {
    const geo = new THREE.BoxGeometry(lW, lH, lD);
    const mesh = new THREE.Mesh(geo, mats);
    mesh.name = 'Staircase';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
}

/** Main geometry factory — converts a WireStructure to a THREE.Group */
function buildStructureGroup(data: WireStructure): THREE.Group {
    const group = new THREE.Group();
    group.name = `structure-${data.id}`;

    const w = sc(data.width);
    const d = sc(data.depth);
    const h = sc(data.height);

    const getMat = (key: string, fallback = '#808080') =>
        structMat(data.materials?.[key], fallback);

    switch (data.structure_type) {

        // ── Square Column ─────────────────────────────────────────────────────
        case 'column':
        case 'squarecolumn': {
            const mat = getMat('Column');
            mat.name = 'Column';
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            mesh.name = 'Column';
            mesh.position.y = h / 2;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            break;
        }

        // ── Circular Column ───────────────────────────────────────────────────
        case 'circlecolumn': {
            const mat = getMat('Column');
            mat.name = 'Column';
            const mesh = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 32), mat);
            mesh.name = 'Column';
            mesh.position.y = h / 2;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            break;
        }

        // ── Beam ──────────────────────────────────────────────────────────────
        case 'beam': {
            const mat = getMat('Beam');
            mat.name = 'Beam';
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            mesh.name = 'Beam';
            mesh.position.y = h / 2;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            break;
        }

        // ── Sunshade ──────────────────────────────────────────────────────────
        case 'sunshade': {
            const mat = getMat('Sun Shade');
            mat.name = 'Sun Shade';

            // Default slope of 8 degrees for rainwater drainage
            const slopeDeg = data.slope ?? 5;
            const slopeRad = (slopeDeg * Math.PI) / 180;
            const dh = d * Math.tan(slopeRad);

            const shape = new THREE.Shape();
            // Profile in XY: X is depth (front/back), Y is height
            // Wall-side at X = -d/2, Front at X = d/2

            // Realistic construction proportions: 1:2 tapering (front is 50% of wall thickness)
            const wallTop = h;
            const wallBottom = 0;
            const frontTop = h - dh;
            // Front thickness is 50% of wall thickness for a solid construction look
            const frontThickness = Math.max(h * 0.5, 0.04); // Min 40mm for realistic structural integrity
            const frontBottom = frontTop - frontThickness;

            shape.moveTo(-d / 2, wallBottom);    // Bottom wall-side
            shape.lineTo(-d / 2, wallTop);       // Top wall-side
            shape.lineTo(d / 2, frontTop);       // Top front-side
            shape.lineTo(d / 2, frontBottom);    // Bottom front-side
            shape.closePath();

            const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
            geo.translate(0, 0, -w / 2);
            geo.rotateY(-Math.PI / 2);

            const mesh = new THREE.Mesh(geo, mat);
            mesh.name = 'Sun Shade';
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            break;
        }

        // ── Floor Opening ─────────────────────────────────────────────────────
        case 'flooropening': {
            // Invisible thin plate for raycasting selection only.
            // Must be named 'invisible-raycast-box' with noEdges=true so the
            // edge renderer skips it and no wireframe box appears in the scene.
            const geo = new THREE.BoxGeometry(w, sc(20), d);
            const mat = new THREE.MeshBasicMaterial({ visible: false });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.name = 'invisible-raycast-box';
            mesh.userData.noEdges = true;
            mesh.position.y = 0; // centered at floor level
            group.add(mesh);
            break;
        }

        // ── Niche ─────────────────────────────────────────────────────────────
        case 'niche': {
            const mat = getMat('Niche', '#dddddd');
            mat.name = 'Niche';
            const nicheGroup = new THREE.Group();

            const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
            back.position.set(0, 0, -d / 2);
            back.castShadow = true; back.receiveShadow = true;
            nicheGroup.add(back);

            const sideH = new THREE.PlaneGeometry(d, h);
            const left = new THREE.Mesh(sideH, mat);
            left.position.set(-w / 2, 0, 0);
            left.rotation.y = Math.PI / 2;
            left.receiveShadow = true;
            nicheGroup.add(left);

            const right = new THREE.Mesh(sideH, mat);
            right.position.set(w / 2, 0, 0);
            right.rotation.y = -Math.PI / 2;
            right.receiveShadow = true;
            nicheGroup.add(right);

            const sideV = new THREE.PlaneGeometry(w, d);
            const top = new THREE.Mesh(sideV, mat);
            top.position.set(0, h / 2, 0);
            top.rotation.x = Math.PI / 2;
            top.receiveShadow = true;
            nicheGroup.add(top);

            const bottom = new THREE.Mesh(sideV, mat);
            bottom.position.set(0, -h / 2, 0);
            bottom.rotation.x = -Math.PI / 2;
            bottom.receiveShadow = true;
            nicheGroup.add(bottom);

            nicheGroup.position.y = h / 2;
            group.add(nicheGroup);
            break;
        }

        // ── Staircase ─────────────────────────────────────────────────────────
        case 'staircase': {
            const stairType = data.stairType ?? 'straight';
            const isMultiFlight = ['l_shaped', 'u_shaped', 'winder'].includes(stairType);

            const flights = data.stairFlights ?? [];
            const f1 = flights[0];
            const f2 = flights[1];

            const f1Count = f1?.step_count ?? 10;
            const f2Count = f2?.step_count ?? 10;
            const stepCount = isMultiFlight ? f1Count + f2Count : f1Count;
            const bottomType = data.stairBottomType ?? 'stepped';

            const riserMm = (f1?.riser_height && f1.riser_height > 0) ? f1.riser_height : null;
            const treadMm = (f1?.tread_depth && f1.tread_depth > 0) ? f1.tread_depth : null;

            const effH = riserMm !== null ? sc(stepCount * riserMm) : h;
            const effD = treadMm !== null ? sc(stepCount * treadMm) : d;

            const stepH = effH / stepCount;
            const stepD = effD / stepCount;

            const mk = (key: string) => {
                const m = getMat(key);
                m.name = key;
                return m;
            };

            const mats = [mk('StaircaseSides'), mk('StaircaseTop'), mk('StaircaseBottom')];
            const matArrBox = [mk('StaircaseSides'), mk('StaircaseSides'), mk('StaircaseTop'), mk('StaircaseBottom'), mk('StaircaseTop'), mk('StaircaseBottom')];
            const matLArrBox = [mk('LandingSides'), mk('LandingSides'), mk('LandingTop'), mk('LandingBottom'), mk('LandingSides'), mk('LandingSides')];

            if (stairType === 'straight') {
                const fg = buildStraightFlight(f1Count, stepH, stepD, w, effH, effD, bottomType, mats, matArrBox);
                fg.position.z = -effD / 2;
                group.add(fg);

            } else if (stairType === 'l_shaped') {
                const turnSign = data.stairTurnDir === 'right' ? -1 : 1;
                const f1Steps = f1Count;
                const f2Steps = f2Count;
                const f1H = f1Steps * stepH;
                const f1D = f1Steps * stepD;
                const f2H = f2Steps * stepH;
                const f2D = f2Steps * stepD;
                const gap = sc(f1?.landing_length ?? 0);
                const landLen = w + gap;
                const landThick = stepH;

                const centerX = 0;
                const centerZ = effD / 2;

                const f1x = 0;
                const f2x = turnSign * w / 2;

                const fg1 = buildStraightFlight(f1Steps, stepH, stepD, w, f1H, f1D, bottomType, mats, matArrBox);
                fg1.position.x = f1x - centerX;
                fg1.position.z = -centerZ;
                group.add(fg1);

                const landing = buildLanding(w, landLen, landThick, matLArrBox);
                landing.position.x = f1x - centerX;
                landing.position.y = f1H - landThick / 2;
                landing.position.z = f1D + landLen / 2 - centerZ;
                group.add(landing);

                const fg2 = buildStraightFlight(f2Steps, stepH, stepD, w, f2H, f2D, bottomType, mats, matArrBox);
                fg2.rotation.y = turnSign * (Math.PI / 2);
                fg2.position.x = f2x - centerX;
                fg2.position.y = f1H;
                fg2.position.z = f1D + landLen - w / 2 - centerZ;
                group.add(fg2);

            } else if (stairType === 'u_shaped') {
                const turnSign = data.stairTurnDir === 'right' ? -1 : 1;
                const f1Steps = f1Count;
                const f2Steps = f2Count;
                const f1H = f1Steps * stepH;
                const f1D = f1Steps * stepD;
                const f2H = f2Steps * stepH;
                const f2D = f2Steps * stepD;
                const gap = sc(f1?.landing_length ?? 0);
                const landWidth = w * 2 + gap;
                const landLen = w;
                const landThick = stepH;

                const zOffset = Math.max(0, f2D - f1D);
                const centerX = 0;
                const centerZ = effD / 2 + zOffset;
                const xShift = 0;

                const fg1 = buildStraightFlight(f1Steps, stepH, stepD, w, f1H, f1D, bottomType, mats, matArrBox);
                fg1.position.x = xShift - centerX;
                fg1.position.z = zOffset - centerZ;
                group.add(fg1);

                const landing = buildLanding(landWidth, landLen, landThick, matLArrBox);
                landing.position.x = turnSign * (w + gap) / 2;
                landing.position.y = f1H - landThick / 2;
                landing.position.z = zOffset + f1D + landLen / 2 - centerZ;
                group.add(landing);

                const fg2 = buildStraightFlight(f2Steps, stepH, stepD, w, f2H, f2D, bottomType, mats, matArrBox);
                fg2.rotation.y = Math.PI;
                fg2.position.x = xShift + turnSign * (w + gap) - centerX;
                fg2.position.y = f1H;
                fg2.position.z = zOffset + f1D - centerZ;
                group.add(fg2);

            } else if (stairType === 'winder') {
                const turnSign = data.stairTurnDir === 'right' ? -1 : 1;
                const fallback = Math.max(1, Math.floor((stepCount - 3) / 2));
                const f1Steps = f1Count || fallback;
                const f2Steps = f2Count || fallback;
                const winderCount = Math.max(1, stepCount - f1Steps - f2Steps);
                const f1H = f1Steps * stepH;
                const f1D = f1Steps * stepD;
                const f2H = f2Steps * stepH;
                const f2D = f2Steps * stepD;

                const centerX = 0;
                const centerZ = effD / 2;

                const f1x = 0;
                const f2x = turnSign * w / 2;

                const fg1 = buildStraightFlight(f1Steps, stepH, stepD, w, f1H, f1D, bottomType, mats, matArrBox);
                fg1.position.x = f1x - centerX;
                fg1.position.z = -centerZ;
                group.add(fg1);

                const winderR = w;
                const winderAngle = (Math.PI / 2) / winderCount;
                const winderCenterZ = f1D;

                for (let i = 0; i < winderCount; i++) {
                    const a0 = i * winderAngle;
                    const a1 = (i + 1) * winderAngle;
                    const pie = new THREE.Shape();
                    pie.moveTo(0, 0);
                    const segs = 4;
                    for (let s = 0; s <= segs; s++) {
                        const a = a0 + (a1 - a0) * (s / segs);
                        pie.lineTo(-turnSign * winderR * Math.cos(a), -winderR * Math.sin(a));
                    }
                    pie.lineTo(0, 0);

                    const pieGeo = new THREE.ExtrudeGeometry(pie, { steps: 1, depth: stepH, bevelEnabled: false });
                    pieGeo.rotateX(-Math.PI / 2);
                    pieGeo.computeVertexNormals();
                    pieGeo.clearGroups();
                    const piePos = pieGeo.attributes.position;
                    const pieIdx = pieGeo.index;
                    const pA = new THREE.Vector3(), pB = new THREE.Vector3(), pC = new THREE.Vector3();
                    const pCb = new THREE.Vector3(), pAb = new THREE.Vector3();
                    const count = pieIdx ? pieIdx.count : piePos.count;
                    for (let ii = 0; ii < count; ii += 3) {
                        const a = pieIdx ? pieIdx.getX(ii) : ii;
                        const b = pieIdx ? pieIdx.getX(ii + 1) : ii + 1;
                        const c = pieIdx ? pieIdx.getX(ii + 2) : ii + 2;
                        pA.fromBufferAttribute(piePos, a); pB.fromBufferAttribute(piePos, b); pC.fromBufferAttribute(piePos, c);
                        pCb.subVectors(pC, pB); pAb.subVectors(pA, pB); pCb.cross(pAb).normalize();
                        const mi = pCb.y > 0.5 ? 1 : pCb.y < -0.5 ? 2 : 0;
                        pieGeo.addGroup(ii, 3, mi);
                    }

                    const pieMesh = new THREE.Mesh(pieGeo, mats);
                    pieMesh.name = 'Staircase';
                    pieMesh.position.y = f1H + i * stepH;
                    pieMesh.position.z = winderCenterZ - centerZ;
                    pieMesh.position.x = f2x - centerX;
                    pieMesh.castShadow = true;
                    pieMesh.receiveShadow = true;
                    group.add(pieMesh);
                }

                const winderTopY = f1H + winderCount * stepH;
                const fg2 = buildStraightFlight(f2Steps, stepH, stepD, w, f2H, f2D, bottomType, mats, matArrBox);
                fg2.rotation.y = turnSign * (Math.PI / 2);
                fg2.position.x = f2x - centerX;
                fg2.position.y = winderTopY;
                fg2.position.z = winderCenterZ + w / 2 - centerZ;
                group.add(fg2);
            } else if (stairType === 'custom') {
                console.log('Building custom stair! data.customStairDef:', data.customStairDef);
                if (data.customStairDef) {
                    const customDef = data.customStairDef;
                    const cacheKey = data.id + '_' + customDef.version;
                    let cachedData = customStairGeometryCache.get(cacheKey);
    
                    if (!cachedData) {
                        const validation = customStairEngine.validateCustomStair(customDef);
                        console.log('Custom Stair Validation:', validation);
                        if (true) { // Bypass validation temporarily to see what's generated
                        const computed = customStairEngine.computeCustomStair(customDef);
                        const customStairGroup = new THREE.Group();
                        let currentElevation = 0;

                        for (const segment of computed.segments) {
                            if (segment.type === 'flight') {
                                const flight = segment as ComputedFlight;
                                const rH = customDef.riserHeight ? sc(customDef.riserHeight) : stepH;
                                const fW = sc(flight.width);
                                const fR = sc(flight.run);
                                
                                // Ensure the tread depth exactly fills the run to prevent horizontal gaps
                                const exactTD = flight.stepCount > 0 ? (fR / flight.stepCount) : stepD;
                                const fH = flight.stepCount * rH;
                                const sX = sc(flight.startX);
                                const sY = sc(flight.startY);
                                
                                const fg = buildStraightFlight(
                                    flight.stepCount, rH, exactTD, fW, fH, fR, customDef.bottomType || 'stepped', mats, matArrBox
                                );
                                
                                fg.rotation.y = -flight.angle + Math.PI / 2;
                                fg.position.set(sX, currentElevation, sY);
                                customStairGroup.add(fg);
                                
                                currentElevation += fH;
                            } else if (segment.type === 'landing') {
                                const landing = segment as ComputedLanding;
                                const lW = sc(landing.width);
                                const lD = sc(landing.depth);
                                const lX = sc(landing.x);
                                const lY = sc(landing.y);
                                
                                const mesh = buildLanding(lW, lD, stepH, matLArrBox);
                                mesh.rotation.y = -landing.angle + Math.PI / 2;
                                mesh.position.set(lX, currentElevation - stepH / 2, lY);
                                customStairGroup.add(mesh);
                                
                            } else if (segment.type === 'winder') {
                                const winder = segment as ComputedWinder;
                                const wW = sc(winder.width);
                                const wX = sc(winder.x);
                                const wY = sc(winder.y);
                                const geos = buildWinderGeometry(winder.winderCount, stepH, wW, winder.turnSign);
                                geos.forEach((geo, idx) => {
                                    const mesh = new THREE.Mesh(geo, mats);
                                    mesh.name = 'Staircase';
                                    mesh.castShadow = true;
                                    mesh.receiveShadow = true;
                                    mesh.rotation.y = -winder.angle + Math.PI / 2;
                                    mesh.position.set(wX, currentElevation + idx * stepH, wY);
                                    customStairGroup.add(mesh);
                                });
                                currentElevation += winder.winderCount * stepH;
                            }
                        }

                        if (customStairGroup.children.length > 0) {
                            const box = new THREE.Box3().setFromObject(customStairGroup);
                            cachedData = {
                                group: customStairGroup,
                                bounds: { minX: box.min.x, minY: box.min.z, maxX: box.max.x, maxY: box.max.z }
                            };
                            customStairGeometryCache.set(cacheKey, cachedData);
                        }
                    }
                }

                if (cachedData && cachedData.group) {
                    // clone the group so we can add it to the scene (in case it's instanced)
                    const meshGroup = cachedData.group.clone();
                    
                    // Center it similar to other stairs
                    const bounds = cachedData.bounds;
                    const cx = (bounds.minX + bounds.maxX) / 2;
                    const cz = (bounds.minY + bounds.maxY) / 2;
                    meshGroup.position.set(-cx, 0, -cz);
                    group.add(meshGroup);
                }
                }
            }
            break;
        }

        // ── Step ──────────────────────────────────────────────────────────────
        case 'step': {
            const mat = getMat('Step');
            mat.name = 'Step';
            const stepCount = (data.stairFlights?.[0]?.step_count) ?? 5;
            const stepHs = h / stepCount;
            const stepDs = d / stepCount;

            const shape = new THREE.Shape();
            shape.moveTo(0, 0);
            shape.lineTo(0, h);
            for (let i = 0; i < stepCount; i++) {
                const curY = h - i * stepHs;
                const nxtY = h - (i + 1) * stepHs;
                const nxtX = (i + 1) * stepDs;
                shape.lineTo(i * stepDs, curY);
                shape.lineTo(nxtX, curY);
                shape.lineTo(nxtX, nxtY);
            }
            shape.lineTo(0, 0);

            const geo = new THREE.ExtrudeGeometry(shape, { steps: 1, depth: w, bevelEnabled: false });
            geo.translate(0, 0, -w / 2);
            geo.rotateY(-Math.PI / 2);
            geo.translate(0, 0, -d / 2);

            const mesh = new THREE.Mesh(geo, mat);
            mesh.name = 'Step';
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            break;
        }

        // ── Ramp ──────────────────────────────────────────────────────────────
        case 'ramp': {
            const mat = getMat('Ramp', '#999999');
            mat.name = 'Ramp';
            const runLen = data.runLength ? sc(data.runLength) : d;
            let effH = h;
            if (data.slope && data.slope > 0) {
                effH = runLen * Math.tan(data.slope * Math.PI / 180);
            }

            const shape = new THREE.Shape();
            shape.moveTo(-runLen / 2, 0);
            shape.lineTo(runLen / 2, effH);
            shape.lineTo(runLen / 2, 0);
            shape.lineTo(-runLen / 2, 0);
            const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
            geo.translate(0, 0, -w / 2);
            geo.rotateY(Math.PI / 2);

            const mesh = new THREE.Mesh(geo, mat);
            mesh.name = 'Ramp';
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            break;
        }

        // ── False Ceiling ─────────────────────────────────────────────────────
        case 'falseceiling': {
            const dropH = sc(data.dropHeight ?? 200);
            const pattern = data.patternType ?? 'plain';

            const matCeil = getMat('False Ceiling', '#f0f0f0');
            matCeil.name = 'False Ceiling';
            const thickM = sc(2); // 2 mm slab thickness → 0.002 m

            const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(w, thickM, d), matCeil);
            baseMesh.name = 'False Ceiling';
            baseMesh.position.y = 0;
            baseMesh.castShadow = true;
            baseMesh.receiveShadow = true;
            group.add(baseMesh);

            if (pattern === 'coffered') {
                const matDrop = getMat('Drop Section', '#f0f0f0');
                matDrop.name = 'Drop Section';
                const innerMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, dropH, d * 0.5), matDrop);
                innerMesh.name = 'Drop Section';
                innerMesh.position.y = thickM / 2 + dropH / 2;
                innerMesh.castShadow = true;
                innerMesh.receiveShadow = true;
                group.add(innerMesh);
            }
            break;
        }

        // ── Flue ──────────────────────────────────────────────────────────────
        case 'flue': {
            const mat = new THREE.MeshStandardMaterial({ color: 0xbbbbbb });
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            mesh.position.y = h / 2;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            break;
        }

        // ── Partition Wall ────────────────────────────────────────────────────
        case 'partitionwall': {
            const mat = new THREE.MeshStandardMaterial({ color: 0xdddddd });
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            mesh.position.y = h / 2;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            break;
        }

        // ── Bay Window Sill ───────────────────────────────────────────────────
        case 'baywindowsill': {
            const mat = new THREE.MeshStandardMaterial({ color: 0xffffff });
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, sc(5), d), mat);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            break;
        }
    }

    return group;
}

// ── StructureManager ──────────────────────────────────────────────────────────

export class StructureManager {
    private groups = new Map<string, THREE.Group>();
    private readonly scene: THREE.Scene;

    private _hoverBoxHelper = new THREE.BoxHelper(new THREE.Object3D(), 0x6dff6d);
    private _selectBoxHelper = new THREE.BoxHelper(new THREE.Object3D(), 0x00cc44);
    private _selectBoxHelpers = new Map<string, THREE.BoxHelper>();
    private _hoverStructureId: string | null = null;
    private _selectStructureId: string | null = null;

    private _tempProxyGeometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    private _tempProxyMesh = new THREE.Mesh(this._tempProxyGeometry);

    private _updateProxyMesh(group: THREE.Group, data: WireStructure): void {
        const w = Math.max(sc(data.width), 0.001);
        const h = Math.max(sc(data.height), 0.001);
        const d = Math.max(sc(data.depth), 0.001);

        this._tempProxyMesh.position.copy(group.position);
        this._tempProxyMesh.rotation.copy(group.rotation);
        this._tempProxyMesh.scale.set(w * group.scale.x, h * group.scale.y, d * group.scale.z);
        this._tempProxyMesh.updateMatrixWorld(true);
    }

    private _updateHelper(bh: THREE.BoxHelper, group: THREE.Group, data: WireStructure): void {
        this._updateProxyMesh(group, data);
        bh.setFromObject(this._tempProxyMesh);
    }

    constructor(scene: THREE.Scene) {
        this.scene = scene;

        [this._hoverBoxHelper, this._selectBoxHelper].forEach(bh => {
            bh.visible = false;
            const mat = bh.material as THREE.LineBasicMaterial;
            mat.depthTest = false;
            mat.transparent = true;
            mat.opacity = 0.8;
            bh.frustumCulled = false;
            bh.renderOrder = 999;
            this.scene.add(bh);
        });
    }

    setHover(structureId: string | null): void {
        this._hoverStructureId = structureId;
        if (structureId && structureId !== this._selectStructureId) {
            const group = this.groups.get(structureId);
            const data = group?.userData as WireStructure;
            if (group && data) {
                group.updateMatrixWorld(true);
                this._updateHelper(this._hoverBoxHelper, group, data);
                this._hoverBoxHelper.visible = true;
                return;
            }
        }
        this._hoverBoxHelper.visible = false;
    }

    setSelected(structureId: string | null): void {
        this.setStructuresSelected(structureId ? [structureId] : []);
    }

    setStructuresSelected(structureIds: string[]): void {
        // Clear old selection helpers
        this._selectBoxHelpers.forEach(bh => {
            this.scene.remove(bh);
            bh.dispose();
        });
        this._selectBoxHelpers.clear();

        this._selectStructureId = structureIds[0] ?? null;
        this._selectBoxHelper.visible = false;

        structureIds.forEach(id => {
            const group = this.groups.get(id);
            const data = group?.userData as WireStructure;
            if (group && data) {
                group.updateMatrixWorld(true);
                this._updateProxyMesh(group, data);
                const bh = new THREE.BoxHelper(this._tempProxyMesh, 0x00cc44);
                const mat = bh.material as THREE.LineBasicMaterial;
                mat.depthTest = false;
                mat.transparent = true;
                mat.opacity = 0.8;
                bh.frustumCulled = false;
                bh.renderOrder = 999;
                this.scene.add(bh);
                this._selectBoxHelpers.set(id, bh);
            }
        });
    }

    getStructures() { return this.groups; }

    getStructureWorldPos(structureId: string): THREE.Vector3 | null {
        const group = this.groups.get(structureId);
        if (!group) return null;
        return group.position.clone();
    }

    setStructurePosition(structureId: string, x: number, y: number, z: number): void {
        const group = this.groups.get(structureId);
        const data = group?.userData as WireStructure;
        if (!group || !data) return;
        group.position.set(x, y, z);
        if (this._selectStructureId === structureId) this._updateHelper(this._selectBoxHelper, group, data);
        if (this._hoverStructureId === structureId) this._updateHelper(this._hoverBoxHelper, group, data);
        const bh = this._selectBoxHelpers.get(structureId);
        if (bh) this._updateHelper(bh, group, data);
    }

    setStructureRotationY(structureId: string, radY: number): void {
        const group = this.groups.get(structureId);
        const data = group?.userData as WireStructure;
        if (!group || !data) return;
        // Preserve existing X and Z so a Y-only drag doesn't reset the other axes
        group.rotation.set(group.rotation.x, radY, group.rotation.z);
        if (this._selectStructureId === structureId) this._updateHelper(this._selectBoxHelper, group, data);
        if (this._hoverStructureId === structureId) this._updateHelper(this._hoverBoxHelper, group, data);
        const bh = this._selectBoxHelpers.get(structureId);
        if (bh) this._updateHelper(bh, group, data);
    }

    /** Set full 3-axis rotation (rx=pitch, ry=yaw, rz=roll) in radians.
     *  Used by gizmo X and Z axis rotation handles on structures. */
    setStructureRotation(structureId: string, rx: number, ry: number, rz: number): void {
        const group = this.groups.get(structureId);
        const data = group?.userData as WireStructure;
        if (!group || !data) return;
        group.rotation.set(rx, ry, rz);
        if (this._selectStructureId === structureId) this._updateHelper(this._selectBoxHelper, group, data);
        if (this._hoverStructureId === structureId) this._updateHelper(this._hoverBoxHelper, group, data);
        const bh = this._selectBoxHelpers.get(structureId);
        if (bh) this._updateHelper(bh, group, data);
    }

    addStructure(data: WireStructure): void {
        if (!data.visible) return;
        this._removeExisting(data.id);

        console.log('[StructureManager] addStructure', data.id, data.structure_type, { x: data.x, y: data.y, w: data.width, h: data.height, d: data.depth });

        const group = buildStructureGroup(data);
        this._placeGroup(group, data);
        group.userData = { ...data };

        this.scene.add(group);
        this.groups.set(data.id, group);

        addGlobalEdges(group, true);

        if (this._selectStructureId === data.id) {
            this._updateHelper(this._selectBoxHelper, group, data);
            this._selectBoxHelper.visible = true;
        }
        if (this._hoverStructureId === data.id) {
            this._updateHelper(this._hoverBoxHelper, group, data);
            this._hoverBoxHelper.visible = true;
        }

        // Async textures
        if (data.materials) {
            applyGroupTextures(group, data.materials).catch(() => { });
        }
    }

    updateStructure(update: WireEntityUpdate): void {
        const ch = update.changes as Partial<WireStructure>;

        // Resolve previous state — fall back to add if not yet tracked
        const existing = this.groups.get(update.id);
        if (!existing) {
            // First time we've received this structure — treat as an add
            if (ch.structure_type && ch.x !== undefined && ch.width !== undefined) {
                this.addStructure(ch as WireStructure);
            }
            return;
        }

        // Merge changes into stored userData
        const prev = existing.userData as WireStructure;
        const merged: WireStructure = { ...prev, ...ch } as WireStructure;

        // Check if any geometry-defining property actually changed
        const geometryChanged =
            (ch.structure_type !== undefined && ch.structure_type !== prev.structure_type) ||
            (ch.width !== undefined && ch.width !== prev.width) ||
            (ch.height !== undefined && ch.height !== prev.height) ||
            (ch.depth !== undefined && ch.depth !== prev.depth) ||
            (ch.slope !== undefined && ch.slope !== prev.slope) ||
            (ch.stairType !== undefined && ch.stairType !== prev.stairType) ||
            (ch.stairFlights !== undefined && JSON.stringify(ch.stairFlights) !== JSON.stringify(prev.stairFlights)) ||
            (ch.stairBottomType !== undefined && ch.stairBottomType !== prev.stairBottomType) ||
            (ch.stairTurnDir !== undefined && ch.stairTurnDir !== prev.stairTurnDir) ||
            (ch.customStairDef !== undefined && JSON.stringify(ch.customStairDef) !== JSON.stringify(prev.customStairDef)) ||
            (ch.dropHeight !== undefined && ch.dropHeight !== prev.dropHeight) ||
            (ch.patternType !== undefined && ch.patternType !== prev.patternType) ||
            (ch.runLength !== undefined && ch.runLength !== prev.runLength) ||
            (ch.materials !== undefined && JSON.stringify(ch.materials) !== JSON.stringify(prev.materials)) ||
            (ch.visible !== undefined && ch.visible !== prev.visible);

        if (geometryChanged) {
            const wasSelected = this._selectBoxHelpers.has(update.id);
            this._removeExisting(update.id);
            this.addStructure(merged);

            if (wasSelected) {
                const group = this.groups.get(update.id);
                if (group) {
                    group.updateMatrixWorld(true);
                    this._updateProxyMesh(group, merged);
                    const bh = new THREE.BoxHelper(this._tempProxyMesh, 0x00cc44);
                    const mat = bh.material as THREE.LineBasicMaterial;
                    mat.depthTest = false;
                    mat.transparent = true;
                    mat.opacity = 0.8;
                    bh.frustumCulled = false;
                    bh.renderOrder = 999;
                    this.scene.add(bh);
                    this._selectBoxHelpers.set(update.id, bh);
                }
            }
        } else {
            // No geometry change! Just update position, rotation, altitude and metadata
            existing.userData = merged;
            this._placeGroup(existing, merged);
            existing.updateMatrixWorld(true);

            // Update box helpers if selected/hovered
            const bh = this._selectBoxHelpers.get(update.id);
            if (bh) this._updateHelper(bh, existing, merged);
            if (this._selectStructureId === update.id) this._updateHelper(this._selectBoxHelper, existing, merged);
            if (this._hoverStructureId === update.id) this._updateHelper(this._hoverBoxHelper, existing, merged);
        }
    }

    removeStructure(id: string): void {
        this._removeExisting(id);
    }

    private _removeExisting(id: string): void {
        const group = this.groups.get(id);
        if (group) {
            // Clean up meshes
            group.traverse(child => {
                if (child instanceof THREE.Mesh) {
                    child.geometry.dispose();
                    if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
                    else child.material.dispose();
                }
            });
            this.scene.remove(group);
            this.groups.delete(id);

            if (this._selectStructureId === id) this._selectBoxHelper.visible = false;
            if (this._hoverStructureId === id) this._hoverBoxHelper.visible = false;
            const bh = this._selectBoxHelpers.get(id);
            if (bh) {
                this.scene.remove(bh);
                bh.dispose();
                this._selectBoxHelpers.delete(id);
            }
        }
    }

    /** Set world position & rotation from mm-based WireStructure data */
    private _placeGroup(group: THREE.Group, data: WireStructure): void {
        const alt = sc(data.altitude) + sc(data.layerAltitude ?? 0);
        group.position.set(sc(data.x), alt, sc(data.y));
        // Y-axis comes from data.rotation (degrees → radians, negated convention)
        // X and Z axes come from rotationX / rotationZ (radians, stored as-is)
        const radY = -(data.rotation ?? 0);
        const radX = (data.rotationX ?? 0);
        const radZ = (data.rotationZ ?? 0);
        group.rotation.set(radX, radY, radZ);
        
        const scaleX = (data.structure_type === 'ramp' && data.flipX) ? -1 : 1;
        const scaleZ = (data.structure_type === 'ramp' && data.flipZ) ? -1 : 1;
        group.scale.set(scaleX, 1, scaleZ);
    }

    dispose(): void {
        this.groups.forEach((_, id) => this._removeExisting(id));
        this._hoverStructureId = null;
        this._selectStructureId = null;
        this._hoverBoxHelper.visible = false;
        this._selectBoxHelper.visible = false;
        this._selectBoxHelpers.forEach(bh => {
            this.scene.remove(bh);
            bh.dispose();
        });
        this._selectBoxHelpers.clear();
        // Note: We do NOT remove _hoverBoxHelper or _selectBoxHelper from the scene
        // because the manager instance is reused after a clearAllEntities() call.
    }
}
