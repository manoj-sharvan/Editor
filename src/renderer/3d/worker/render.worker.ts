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
import { WorkerLightingManager } from './WorkerLightingManager';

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
};
const selectHL = {
    wallId: null as string | null,
    face:   null as number | null,   // null = full wall
    holeId: null as string | null,
    full:   false,
};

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

    // Camera sync to main thread at ~15fps
    if (now % 66 < 20 && camera) {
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
            if (mode === 'EDIT' || mode === 'RENDER') {
                orbitState.isOrbitDragging = true;
                orbitState.dragButton = btn;    // remember which button started the drag
                orbitState.lastX = payload.x ?? 0;
                orbitState.lastY = payload.y ?? 0;
            } else if (mode === 'WALK' || mode === 'PANORAMA') {
                walkState.isDragging = true;
                walkState.lastX = payload.x ?? 0;
                walkState.lastY = payload.y ?? 0;
            }
            break;
        }

        case 'POINTER_UP': {
            orbitState.isOrbitDragging = false;
            orbitState.dragButton = -1;
            walkState.isDragging = false;
            break;
        }

        case 'POINTER_MOVE': {
            const x = payload.x ?? 0, y = payload.y ?? 0;
            // buttons bitmask: 1=left, 2=right, 4=middle. button is -1 during move so use buttons.
            const btns = payload.buttons ?? 0;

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
                        const hw = hit.wallId, hf = hit.faceGroup, hh = hit.holeId;
                        if (hw !== hoverHL.wallId || hf !== hoverHL.face || hh !== hoverHL.holeId) {
                            hoverHL.wallId = hw;
                            hoverHL.face   = hf;
                            hoverHL.holeId = hh;
                            sceneManager!.setHover(hw, hf, hh);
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

                if (hit.wallId) {
                    // face click  → highlight that face
                    // Ctrl+click  → highlight whole wall
                    const fullWall  = ctrlKey;
                    const faceGroup = fullWall ? null : (hit.faceGroup !== null && hit.faceGroup < 2 ? hit.faceGroup : null);
                    selectHL.wallId = hit.wallId;
                    selectHL.face   = faceGroup;
                    selectHL.full   = fullWall;
                    selectHL.holeId = null;
                    sceneManager!.setSelected(hit.wallId, faceGroup, null, fullWall);
                } else if (hit.holeId) {
                    selectHL.holeId = hit.holeId;
                    selectHL.wallId = null;
                    selectHL.face   = null;
                    selectHL.full   = false;
                    sceneManager!.setSelected(null, null, hit.holeId, false);
                } else {
                    // Clicked empty space — clear selection
                    selectHL.wallId = null;
                    selectHL.face   = null;
                    selectHL.full   = false;
                    selectHL.holeId = null;
                    sceneManager!.setSelected(null, null, null, false);
                }

                // Project hit point to screen for tooltip
                let screenX = x, screenY = y;
                if (hit.wallId && hit.point) {
                    const proj = hit.point.clone().project(camera!);
                    screenX = ((proj.x + 1) / 2) * canvasRect.width + canvasRect.left;
                    screenY = ((-proj.y + 1) / 2) * canvasRect.height + canvasRect.top;
                }

                send({
                    type: 'RAYCAST_HIT',
                    payload: {
                        wallId: hit.wallId,
                        itemId: hit.itemId,
                        point: [hit.point.x, hit.point.y, hit.point.z],
                        faceNormal: hit.faceNormal
                            ? [hit.faceNormal.x, hit.faceNormal.y, hit.faceNormal.z]
                            : null,
                        screenX, screenY,
                        ctrlKey,
                        isClick: true,
                        wallFaceCenter: hit.wallId ? [screenX, screenY] : undefined,
                    },
                });
            }
            break;
        }

        case 'KEY_DOWN': walkState.keys.add(payload.key ?? ''); break;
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
