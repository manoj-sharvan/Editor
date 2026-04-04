/**
 * render.worker.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * The RENDER THREAD. Lives entirely off the main thread.
 *
 * Receives OffscreenCanvas from main thread, owns WebGLRenderer,
 * drives RenderSceneManager and WorkerLightingManager.
 *
 * Main → Worker: WorkerInMessage  (see protocol.ts)
 * Worker → Main: WorkerOutMessage (see protocol.ts)
 */

import * as THREE from 'three';

import type {
    WorkerInMessage,
    WorkerOutMessage,
    InitPayload,
    SceneUpdatePayload,
    CameraUpdatePayload,
    LightingUpdatePayload,
    RenderControlPayload,
    InputEventPayload,
} from './protocol';

import { RenderSceneManager } from './RenderSceneManager';
import { WorkerLightingManager } from './lighting/WorkerLightingManager';
import { workerAssetCache } from './managers/common/WorkerAssetCache';
import { setKTX2Loader } from '../../../core/engine/TextureManager';

// ── State ─────────────────────────────────────────────────────────────────────

let renderer: THREE.WebGLRenderer | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let sceneManager: RenderSceneManager | null = null;
let lightingManager: WorkerLightingManager | null = null;
let running = false;
let loopRunning = false; // prevents duplicate rAF chains from RENDER_CONTROL start
let lastTime = 0;

// Orbit-like state driven by input events
const orbitState = {
    isOrbitDragging: false,
    dragButton: -1,          // which mouse button started the drag (-1 = none)
    lastX: 0,
    lastY: 0,
    spherical: new THREE.Spherical(14, Math.PI / 4, Math.PI / 4),
    target: new THREE.Vector3(0, 0, 0),
    mode: 'EDIT' as 'EDIT' | 'WALK' | 'PANORAMA' | 'RENDER',
};

// Walk state
const walkState = {
    keys: new Set<string>(),
    yaw: 0,
    pitch: 0,
    isDragging: false,
    lastX: 0,
    lastY: 0,
};

// Hover throttle
let lastHoverMs = 0;

// Worker-local visual highlight tracking (source of truth for 3D glow)
const hoverHL = {
    wallId: null as string | null,
    face:   null as number | null,
    holeId: null as string | null,
    areaId: null as string | null,
    isFloor: null as boolean | null,
};
const selectHL = {
    wallId: null as string | null,
    face:   null as number | null,   // null = full wall
    holeId: null as string | null,
    full:   false,
    areaId: null as string | null,
    isFloor: null as boolean | null,
};

// Item hover tracked in worker
let hoverItemId: string | null = null;
let selectItemId: string | null = null;

// ── Gizmo drag state (item transform) ──────────────────────────────────────────
const WALL_SNAP_RADIUS = 0.5;  // metres — snap within 50 cm
const WALL_SNAP_DIST   = 0.25; // metres — lock-on distance

const gizmoDrag = {
    active:      false,
    itemId:      null as string | null,
    mode:        'translate' as 'translate' | 'rotate',
    // Drag plane: Y=altitude when translating on floor plane
    startWorldX: 0,
    startWorldZ: 0,
    startRotY:   0,
    startPosX:   0,
    startPosY:   0,
    startPosZ:   0,
    // Rotation: pivot angle from centre to first pointer for delta calculation
    pivotAngle0: 0,
    // Screen-space drag start for rotate
    startScreenX: 0,
    startScreenY: 0,
};

// Pre-alloc raycaster for gizmo drag (avoid GC)
const _gizmoRaycaster = new THREE.Raycaster();
const _gizmoFloorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _gizmoHitPt = new THREE.Vector3();
const _gizmoNDC = new THREE.Vector2();

function _worldFromScreen(
    x: number, y: number,
    planeY: number,
    camera: THREE.PerspectiveCamera,
    cRect: { left: number; top: number; width: number; height: number },
): THREE.Vector3 | null {
    _gizmoNDC.set(
        ((x - cRect.left) / cRect.width) * 2 - 1,
        -((y - cRect.top) / cRect.height) * 2 + 1,
    );
    _gizmoRaycaster.setFromCamera(_gizmoNDC, camera);
    _gizmoFloorPlane.constant = -planeY;
    const ok = _gizmoRaycaster.ray.intersectPlane(_gizmoFloorPlane, _gizmoHitPt);
    return ok ? _gizmoHitPt.clone() : null;
}

// Canvas rect (updated on resize from main thread)
let canvasRect = { left: 0, top: 0, width: 1, height: 1 };

// ── Helper: post message to main thread ──────────────────────────────────────

function send(msg: WorkerOutMessage): void {
    (self as any).postMessage(msg);
}

// ── INIT ─────────────────────────────────────────────────────────────────────

function handleInit(payload: InitPayload): void {
    const { canvas, dpr, size, antialias } = payload;

    try {
        renderer = new THREE.WebGLRenderer({
            canvas,
            antialias,
            powerPreference: 'high-performance',
        });
    } catch (err: any) {
        // WebGL context creation failed (e.g. Edge with GPU sandboxed/disabled).
        // Report back to main thread so Scene3D can fall back to the R3F renderer.
        send({
            type: 'ERROR',
            payload: {
                message: `WebGL context creation failed: ${err?.message ?? String(err)}`,
                context: 'handleInit',
            },
        });
        console.error('[render.worker] WebGL init failed:', err);
        return;
    }

    renderer.setSize(size.width, size.height, false);
    renderer.setPixelRatio(Math.min(dpr, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    // ── KTX2 / Basis Universal support ─────────────────────────────────────
    // Must happen immediately after renderer creation so GPU-format detection
    // (ASTC / DXT / ETC1S) happens before any GLBs or textures are decoded.
    workerAssetCache.setRenderer(renderer);
    setKTX2Loader(workerAssetCache.getKTX2Loader());
    // ───────────────────────────────────────────────────────────────────────

    canvasRect = { left: 0, top: 0, width: size.width, height: size.height };

    camera = new THREE.PerspectiveCamera(50, size.width / size.height, 0.1, 500);
    camera.position.set(7, 5, 7);
    camera.lookAt(0, 0, 0);

    sceneManager = new RenderSceneManager();
    lightingManager = new WorkerLightingManager(sceneManager.scene);
    sceneManager.setSunLight(lightingManager.getSunLight());
    sceneManager.updateOutlineResolution(size.width, size.height);

    // Background color (Light Gray)
    sceneManager.scene.background = new THREE.Color('#f0f0f0');

    // Platform Grid (White color, slightly lowered to avoid Z-fighting)
    const gridHelper = new THREE.GridHelper(700, 700, 0xffffff, 0xffffff);
    gridHelper.name = 'platformGrid';
    gridHelper.position.y = -0.001;
    sceneManager.scene.add(gridHelper);

    running = true;
    loopRunning = true;
    _loop(performance.now());

    send({ type: 'READY', payload: { version: '1.0.0' } });
}

// ── RENDER LOOP ───────────────────────────────────────────────────────────────

function _loop(now: number): void {
    if (!running) {
        loopRunning = false;
        return;
    }
    requestAnimationFrame(_loop);

    const delta = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    if (!renderer || !camera || !sceneManager || !lightingManager) return;

    // Walk mode camera movement
    if (orbitState.mode === 'WALK') {
        _updateWalkCamera(delta);
    } else if (orbitState.mode === 'EDIT' || orbitState.mode === 'RENDER') {
        _updateOrbitCamera();
    }

    // LOD level selection & Ceiling Visibility — must run after camera position is updated
    sceneManager.updateLOD(camera);
    sceneManager.updateVisibility(camera);

    // Lighting tick
    lightingManager.tick(delta, camera, renderer);

    renderer.render(sceneManager.scene, camera);

    // Camera sync to main thread (throttled to ~30fps for UI overlays)
    if (now - _lastCamSync > 33 && camera) {
        _lastCamSync = now;
        const target = orbitState.target;
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        send({
            type: 'CAMERA_SYNC',
            payload: {
                position: [camera.position.x, camera.position.y, camera.position.z],
                target: [target.x, target.y, target.z],
                fov: camera.fov,
                rotationY: Math.atan2(dir.x, dir.z),
            },
        });
    }
}

let _lastCamSync = 0;

// ── SCENE UPDATE ──────────────────────────────────────────────────────────────

function handleSceneUpdate(payload: SceneUpdatePayload): void {
    if (!sceneManager) return;

    if (payload.wallTransparency !== undefined) {
        sceneManager.setWallTransparency(payload.wallTransparency);
    }

    payload.removes?.forEach(id => {
        // Try remove from walls, items, areas
        sceneManager!.removeWall(id);
        sceneManager!.removeItem(id);
        sceneManager!.removeArea(id);
    });

    payload.adds?.forEach(entity => {
        if (entity.type === 'wall') sceneManager!.addWall(entity as any);
        else if (entity.type === 'item') sceneManager!.addItem(entity as any);
        else if (entity.type === 'area' || entity.type === 'externalArea') {
            sceneManager!.addArea(entity as any);
        }
    });

    payload.updates?.forEach(update => {
        sceneManager!.updateWall(update);
        sceneManager!.updateItem(update);
        sceneManager!.updateArea(update);
    });
}

// ── CAMERA UPDATE ─────────────────────────────────────────────────────────────

function handleCameraUpdate(payload: CameraUpdatePayload): void {
    if (!camera) return;

    camera.position.set(...payload.position);
    orbitState.target.set(...payload.target);
    if (payload.fov) {
        camera.fov = payload.fov;
        camera.updateProjectionMatrix();
    }
    if (payload.mode) {
        orbitState.mode = payload.mode;
        // Reset walk yaw when entering walk mode
        if (payload.mode === 'WALK') {
            const dir = new THREE.Vector3().subVectors(orbitState.target, camera.position).normalize();
            walkState.yaw = Math.atan2(dir.x, dir.z);
            walkState.pitch = 0;
        }
        if (payload.mode === 'WALK' || payload.mode === 'PANORAMA') {
            camera.fov = 60;
            camera.updateProjectionMatrix();
        } else {
            camera.fov = payload.fov ?? 50;
            camera.updateProjectionMatrix();
        }
        // Outlines are EDIT-only — clear all highlights when leaving EDIT mode
        if (payload.mode !== 'EDIT' && sceneManager) {
            hoverHL.wallId = null; hoverHL.face = null; hoverHL.holeId = null;
            selectHL.wallId = null; selectHL.face = null; selectHL.full = false; selectHL.holeId = null;
            sceneManager.setHover(null, null, null);
            sceneManager.setSelected(null, null, null, false);
        }
    }
    if (orbitState.mode !== 'WALK') {
        // Recompute spherical from new position/target
        const offset = new THREE.Vector3().subVectors(camera.position, orbitState.target);
        orbitState.spherical.setFromVector3(offset);
    }
}

// ── LIGHTING UPDATE ───────────────────────────────────────────────────────────

function handleLightingUpdate(payload: LightingUpdatePayload): void {
    lightingManager?.update(payload);
}

// ── RENDER CONTROL ────────────────────────────────────────────────────────────

function handleRenderControl(payload: RenderControlPayload): void {
    if (!renderer || !camera) return;

    if (payload.action === 'resize' && payload.size) {
        const { width, height } = payload.size;
        renderer.setSize(width, height, false);
        if (payload.dpr) renderer.setPixelRatio(Math.min(payload.dpr, 2));
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        canvasRect.width = width;
        canvasRect.height = height;
        sceneManager?.updateOutlineResolution(width, height);
    } else if (payload.action === 'stop') {
        running = false;
        // loopRunning will be cleared on the next _loop call that sees running=false
    } else if (payload.action === 'start') {
        if (!loopRunning) {
            running = true;
            loopRunning = true;
            _loop(performance.now());
        } else {
            running = true; // re-set in case it was paused but loop is still alive
        }
    }
}

// ── INPUT EVENTS ──────────────────────────────────────────────────────────────

function handleInput(payload: InputEventPayload): void {
    if (!camera || !sceneManager) return;

    // Update canvas rect from proxied info
    if (payload.canvasWidth) canvasRect.width = payload.canvasWidth;
    if (payload.canvasHeight) canvasRect.height = payload.canvasHeight;
    if (payload.canvasLeft !== undefined) canvasRect.left = payload.canvasLeft;
    if (payload.canvasTop !== undefined) canvasRect.top = payload.canvasTop;

    const mode = orbitState.mode;

    switch (payload.eventType) {
        case 'POINTER_DOWN': {
            const btn = payload.button ?? 0;
            const x = payload.x ?? 0;
            const y = payload.y ?? 0;

            if (mode === 'EDIT' || mode === 'RENDER') {
                // Check if user clicked exactly ON the selected item to start Gizmo Drag
                if (mode === 'EDIT' && btn === 0 && selectItemId) {
                    const hit = sceneManager!.raycast(x, y, canvasRect.left, canvasRect.top, canvasRect.width, canvasRect.height, camera!);
                    if (hit.itemId === selectItemId) {
                        gizmoDrag.active = true;
                        gizmoDrag.itemId = selectItemId;
                        gizmoDrag.mode = payload.gizmoMode || 'translate';
                        const pos3 = sceneManager!.getItemWorldPos(selectItemId);
                        if (pos3) {
                            const wp = _worldFromScreen(x, y, pos3.y, camera!, canvasRect);
                            gizmoDrag.startWorldX = wp?.x ?? pos3.x;
                            gizmoDrag.startWorldZ = wp?.z ?? pos3.z;
                            gizmoDrag.startPosX   = pos3.x;
                            gizmoDrag.startPosY   = pos3.y;
                            gizmoDrag.startPosZ   = pos3.z;
                            gizmoDrag.startRotY   = sceneManager!.getItems().get(selectItemId)?.rotation.y ?? 0;
                            gizmoDrag.startScreenX = x;
                            gizmoDrag.startScreenY = y;
                        }
                        return; // Prevent Orbit Drag if dragging gizmo
                    }
                }

                orbitState.isOrbitDragging = true;
                orbitState.dragButton = btn;    // remember which button started the drag
                orbitState.lastX = x;
                orbitState.lastY = y;
            } else if (mode === 'WALK' || mode === 'PANORAMA') {
                walkState.isDragging = true;
                walkState.lastX = x;
                walkState.lastY = y;
            }
            break;
        }

        case 'POINTER_UP': {
            if (gizmoDrag.active && gizmoDrag.itemId) {
                const pos = sceneManager!.getItemWorldPos(gizmoDrag.itemId);
                const rotY = sceneManager!.getItems().get(gizmoDrag.itemId)?.rotation.y ?? 0;
                // Final commit
                send({
                    type: 'ITEM_TRANSFORM',
                    payload: {
                        itemId: gizmoDrag.itemId,
                        position: pos ? [pos.x, pos.y, pos.z] : [gizmoDrag.startPosX, gizmoDrag.startPosY, gizmoDrag.startPosZ],
                        rotationY: rotY,
                        isDragging: false,   // false = this is the final commit
                        wallSnapped: false,
                        walls: [],
                    },
                });
                gizmoDrag.active = false;
                gizmoDrag.itemId = null;
            }

            orbitState.isOrbitDragging = false;
            orbitState.dragButton = -1;
            walkState.isDragging = false;
            break;
        }

        case 'POINTER_MOVE': {
            const x = payload.x ?? 0, y = payload.y ?? 0;
            // buttons bitmask: 1=left, 2=right, 4=middle. button is -1 during move so use buttons.
            const btns = payload.buttons ?? 0;

            if (gizmoDrag.active && gizmoDrag.itemId && camera) {
                const itemId = gizmoDrag.itemId;

                if (gizmoDrag.mode === 'translate') {
                    // Project current pointer onto item's altitude plane
                    const wp = _worldFromScreen(x, y, gizmoDrag.startPosY, camera, canvasRect);
                    if (!wp) break;
                    const dx = wp.x - gizmoDrag.startWorldX;
                    const dz = wp.z - gizmoDrag.startWorldZ;
                    let nx = gizmoDrag.startPosX + dx;
                    let nz = gizmoDrag.startPosZ + dz;
                    let wallSnapped = false;

                    // Wall snap — pull towards nearest wall centre-line within radius
                    const nearby = sceneManager!.getNearbyWalls(nx, nz, WALL_SNAP_RADIUS);
                    if (nearby.length > 0 && nearby[0].dist < WALL_SNAP_DIST) {
                        const w = nearby[0];
                        const lod = sceneManager!.getItems().get(itemId);
                        const itemW = (lod?.userData.itemWidth ?? 1000) / 1000;
                        const itemD = (lod?.userData.itemDepth ?? 1000) / 1000;
                        const itemRot = lod?.rotation.y ?? 0;

                        // Calculate direction from the wall center-line to the pointer
                        let wx = nx - w.snapX;
                        let wz = nz - w.snapZ;
                        if (wx * wx + wz * wz < 1e-6) {
                            wx = w.normalX;
                            wz = w.normalZ;
                        }
                        const pushLen = Math.sqrt(wx * wx + wz * wz);
                        const pushX = wx / pushLen;
                        const pushZ = wz / pushLen;

                        // Calculate item bounding extent in the push direction based on its current rotation
                        const normVec = new THREE.Vector3(pushX, 0, pushZ);
                        const qInv = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -itemRot);
                        normVec.applyQuaternion(qInv);
                        const assetExtent = 0.5 * (itemW * Math.abs(normVec.x) + itemD * Math.abs(normVec.z));

                        // Offset = half wall thickness + item bounding extent towards the wall face
                        const totalOffset = (w.thickness / 2) + assetExtent;

                        // Snap position flush with the wall face
                        nx = w.snapX + pushX * totalOffset;
                        nz = w.snapZ + pushZ * totalOffset;
                        wallSnapped = true;
                    }

                    sceneManager!.setItemPosition(itemId, nx, gizmoDrag.startPosY, nz);
                    send({
                        type: 'ITEM_TRANSFORM',
                        payload: {
                            itemId,
                            position: [nx, gizmoDrag.startPosY, nz],
                            rotationY: gizmoDrag.startRotY,
                            isDragging: true,
                            wallSnapped,
                            walls: nearby.slice(0, 3).map(w => ({ wallId: w.wallId, dist: w.dist })),
                        },
                    });
                } else {
                    // Rotate — use screen-space horizontal drag as rotation delta
                    // 1 full screen-width drag = 2π rotation (360°)
                    const sdx = x - gizmoDrag.startScreenX;
                    const rotDelta = (sdx / canvasRect.width) * Math.PI * 2;
                    const newRotY = gizmoDrag.startRotY + rotDelta;
                    sceneManager!.setItemRotationY(itemId, newRotY);
                    send({
                        type: 'ITEM_TRANSFORM',
                        payload: {
                            itemId,
                            position: [gizmoDrag.startPosX, gizmoDrag.startPosY, gizmoDrag.startPosZ],
                            rotationY: newRotY,
                            isDragging: true,
                            wallSnapped: false,
                            walls: [],
                        },
                    });
                }
                return; // Early return to avoid hover raycast processing
            }

            if ((mode === 'EDIT' || mode === 'RENDER') && orbitState.isOrbitDragging && btns !== 0) {
                const dx = x - orbitState.lastX;
                const dy = y - orbitState.lastY;

                // Pan: middle button (buttons & 4), right button (buttons & 2), or Shift+left
                const isPan = (btns & 4) !== 0 || (btns & 2) !== 0 || ((btns & 1) !== 0 && payload.shiftKey);

                if (isPan) {
                    // Move orbit target in the camera's local XZ plane.
                    // Scale by distance so pan speed feels consistent regardless of zoom level.
                    const panScale = orbitState.spherical.radius * 0.001;
                    const right = new THREE.Vector3();
                    const up = new THREE.Vector3();
                    camera!.getWorldDirection(up);
                    right.crossVectors(up, camera!.up).normalize();
                    // Horizontal pan along camera right, vertical pan along world "up" mapped to camera
                    const camUp = new THREE.Vector3();
                    camUp.crossVectors(right, up).normalize();
                    orbitState.target.addScaledVector(right, -dx * panScale);
                    orbitState.target.addScaledVector(camUp, dy * panScale);
                } else {
                    // Orbit rotate: left button only
                    orbitState.spherical.theta -= dx * 0.005;
                    orbitState.spherical.phi -= dy * 0.005;
                    orbitState.spherical.phi = Math.max(0.05, Math.min(Math.PI - 0.05, orbitState.spherical.phi));
                }
                orbitState.lastX = x; orbitState.lastY = y;

            } else if ((mode === 'WALK' || mode === 'PANORAMA') && walkState.isDragging) {
                const dx = x - walkState.lastX;
                const dy = y - walkState.lastY;
                walkState.yaw -= dx * 0.003;
                walkState.pitch -= dy * 0.003;
                walkState.pitch = Math.max(-Math.PI / 2.5, Math.min(Math.PI / 2.5, walkState.pitch));
                walkState.lastX = x; walkState.lastY = y;

            } else if (mode === 'EDIT' && btns === 0) {
                // Hover raycast — throttled to 50 ms, only when no button held
                const now = performance.now();
                if (now - lastHoverMs > 50) {
                    lastHoverMs = now;
                    const hit = sceneManager?.raycast(x, y, canvasRect.left, canvasRect.top, canvasRect.width, canvasRect.height, camera!);
                    if (hit !== undefined) {
                        // Item hover
                        const newItemHover = hit.itemId ?? null;
                        if (newItemHover !== hoverItemId) {
                            hoverItemId = newItemHover;
                            sceneManager!.setItemHover(hoverItemId);
                        }
                        // Wall / hole / area hover
                        const hw = hit.wallId, hf = hit.faceGroup, hh = hit.holeId;
                        const ha = hit.areaId ?? null, hFloor = hit.isFloor ?? null;
                        if (
                            hw !== hoverHL.wallId ||
                            hf !== hoverHL.face ||
                            hh !== hoverHL.holeId ||
                            ha !== hoverHL.areaId ||
                            hFloor !== hoverHL.isFloor
                        ) {
                            hoverHL.wallId  = hw;
                            hoverHL.face    = hf;
                            hoverHL.holeId  = hh;
                            hoverHL.areaId  = ha;
                            hoverHL.isFloor = hFloor;
                            sceneManager!.setHover(hw, hf, hh, ha, hFloor);
                        }
                    }
                }
            }
            break;
        }

        case 'WHEEL': {
            if (mode === 'EDIT' || mode === 'RENDER') {
                const delta = (payload.deltaY ?? 0) * 0.002;
                orbitState.spherical.radius = Math.max(1, Math.min(100, orbitState.spherical.radius * (1 + delta)));
            }
            break;
        }

        case 'CLICK': {
            if (mode === 'EDIT') {
                const x = payload.x ?? 0, y = payload.y ?? 0;
                const hit = sceneManager!.raycast(x, y, canvasRect.left, canvasRect.top, canvasRect.width, canvasRect.height, camera!);
                const ctrlKey = payload.ctrlKey ?? false;

                if (hit.itemId) {
                    // Select item — highlight it, clear wall/area selection
                    selectItemId = hit.itemId;
                    sceneManager!.setItemSelected(selectItemId);
                    sceneManager!.setSelected(null, null, null, false);
                    selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
                    selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
                } else if (hit.areaId) {
                    // Select floor / ceiling
                    if (selectItemId) { sceneManager!.setItemSelected(null); selectItemId = null; }
                    selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
                    selectHL.holeId = null;
                    selectHL.areaId = hit.areaId; selectHL.isFloor = hit.isFloor;
                    sceneManager!.setSelected(null, null, null, false, hit.areaId, hit.isFloor);
                } else if (hit.wallId) {
                    // Deselect item/area first
                    if (selectItemId) { sceneManager!.setItemSelected(null); selectItemId = null; }
                    if (selectHL.areaId) { sceneManager!.setSelected(null, null, null, false); selectHL.areaId = null; selectHL.isFloor = null; }
                    const fullWall  = ctrlKey;
                    const faceGroup = fullWall ? null : (hit.faceGroup !== null && hit.faceGroup < 2 ? hit.faceGroup : null);
                    selectHL.wallId = hit.wallId; selectHL.face = faceGroup; selectHL.full = fullWall;
                    selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
                    sceneManager!.setSelected(hit.wallId, faceGroup, null, fullWall);
                } else if (hit.holeId) {
                    if (selectItemId) { sceneManager!.setItemSelected(null); selectItemId = null; }
                    if (selectHL.areaId) { sceneManager!.setSelected(null, null, null, false); selectHL.areaId = null; selectHL.isFloor = null; }
                    selectHL.holeId = hit.holeId; selectHL.wallId = null; selectHL.face = null;
                    selectHL.full = false; selectHL.areaId = null; selectHL.isFloor = null;
                    sceneManager!.setSelected(null, null, hit.holeId, false);
                } else {
                    // Empty space — clear all
                    if (selectItemId) { sceneManager!.setItemSelected(null); selectItemId = null; }
                    selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
                    selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
                    sceneManager!.setSelected(null, null, null, false);
                }

                let screenX = x, screenY = y;
                if (hit.point) {
                    const proj = hit.point.clone().project(camera!);
                    screenX = ((proj.x + 1) / 2) * canvasRect.width + canvasRect.left;
                    screenY = ((-proj.y + 1) / 2) * canvasRect.height + canvasRect.top;
                }

                send({
                    type: 'RAYCAST_HIT',
                    payload: {
                        wallId: hit.wallId,
                        holeId: hit.holeId,
                        itemId: hit.itemId,
                        areaId: hit.areaId ?? undefined,
                        isFloor: hit.isFloor ?? undefined,
                        point: [hit.point.x, hit.point.y, hit.point.z],
                        faceNormal: hit.faceNormal ? [hit.faceNormal.x, hit.faceNormal.y, hit.faceNormal.z] : null,
                        screenX, screenY, ctrlKey, isClick: true,
                        wallFaceCenter: (hit.wallId || hit.holeId || hit.itemId || hit.areaId)
                            ? [screenX, screenY]
                            : undefined,
                    },
                });

                if (hit.itemId) {
                    const pos = sceneManager!.getItemWorldPos(hit.itemId);
                    const rotY = sceneManager!.getItems().get(hit.itemId)?.rotation.y ?? 0;
                    if (pos) {
                        send({
                            type: 'ITEM_TRANSFORM',
                            payload: {
                                itemId: hit.itemId,
                                position: [pos.x, pos.y, pos.z],
                                rotationY: rotY,
                                isDragging: false,
                                wallSnapped: false,
                                walls: [],
                            },
                        });
                    }
                }
            }
            break;
        }

        case 'CONTEXT_MENU': {
            if (mode === 'EDIT' || mode === 'RENDER') {
                if (selectItemId) { sceneManager!.setItemSelected(null); selectItemId = null; }
                selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
                selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
                sceneManager!.setSelected(null, null, null, false);
                send({
                    type: 'RAYCAST_HIT',
                    payload: { point: [0, 0, 0], screenX: 0, screenY: 0, ctrlKey: false, isClick: true, wallId: null, holeId: null, itemId: null, faceNormal: null },
                });
            }
            break;
        }

        case 'KEY_DOWN': {
            const key = payload.key ?? '';
            walkState.keys.add(key);
            if (key === 'Escape') {
                if (mode === 'EDIT' || mode === 'RENDER') {
                    if (selectItemId) { sceneManager!.setItemSelected(null); selectItemId = null; }
                    selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
                    selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
                    sceneManager!.setSelected(null, null, null, false);
                    send({
                        type: 'RAYCAST_HIT',
                        payload: { point: [0, 0, 0], screenX: 0, screenY: 0, ctrlKey: false, isClick: true, wallId: null, holeId: null, itemId: null, faceNormal: null },
                    });
                }
            }
            break;
        }

        case 'KEY_UP': walkState.keys.delete(payload.key ?? ''); break;

        default: break;
    }
}


// ── Camera update helpers ─────────────────────────────────────────────────────

const _camPos = new THREE.Vector3();

function _updateOrbitCamera(): void {
    if (!camera) return;
    THREE.Vector3.prototype.setFromSpherical.call(_camPos, orbitState.spherical);
    _camPos.add(orbitState.target);
    camera.position.copy(_camPos);
    camera.lookAt(orbitState.target);
}

function _updateWalkCamera(delta: number): void {
    if (!camera) return;
    // Apply yaw/pitch
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), walkState.yaw);
    const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), walkState.pitch);
    camera.quaternion.copy(qYaw).multiply(qPitch);

    // WASD movement
    const speed = 3 * delta;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(qYaw);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(qYaw);

    if (walkState.keys.has('w') || walkState.keys.has('W')) camera.position.addScaledVector(fwd, speed);
    if (walkState.keys.has('s') || walkState.keys.has('S')) camera.position.addScaledVector(fwd, -speed);
    if (walkState.keys.has('a') || walkState.keys.has('A')) camera.position.addScaledVector(right, -speed);
    if (walkState.keys.has('d') || walkState.keys.has('D')) camera.position.addScaledVector(right, speed);
}

// ── Message router ────────────────────────────────────────────────────────────

self.onmessage = (e: MessageEvent<WorkerInMessage>) => {
    const msg = e.data;
    switch (msg.type) {
        case 'INIT': handleInit(msg.payload as InitPayload); break;
        case 'SCENE_UPDATE': handleSceneUpdate(msg.payload as SceneUpdatePayload); break;
        case 'CAMERA_UPDATE': handleCameraUpdate(msg.payload as CameraUpdatePayload); break;
        case 'LIGHTING_UPDATE': handleLightingUpdate(msg.payload as LightingUpdatePayload); break;
        case 'RENDER_CONTROL': handleRenderControl(msg.payload as RenderControlPayload); break;
        case 'INPUT_EVENT': handleInput(msg.payload as InputEventPayload); break;
        default: break;
    }
};
