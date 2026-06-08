/**
 * render.worker.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * The RENDER THREAD. Lives entirely off the main thread.
 *
 * Receives OffscreenCanvas from main thread, owns WebGLRenderer,
 * drives RenderSceneManager and WorkerLightingManager.
 *
 * Camera architecture: CameraManager (Mode ≠ CameraType)
 *   Mode     = interaction behaviour (EDIT / WALK / RENDER)
 *   CameraType = view config (PERSPECTIVE / WALK / TOP)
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
    PlacementModePayload,
    PlacementMovePayload,
    EnterMaterialEditorPayload,
    MaterialOverridePayload,
    CommitMaterialEditPayload,
    CameraStudioUpdatePayload,
    SelectionUpdatePayload,
} from './protocol';

import { RenderSceneManager } from './RenderSceneManager';
import { WorkerLightingManager } from './lighting/WorkerLightingManager';
import { workerAssetCache } from './managers/common/WorkerAssetCache';
import { setKTX2Loader } from '../../../core/engine/TextureManager';
import { CameraManager } from './CameraManager';
import { AdaptiveQualityController } from './AdaptiveQualityController';
import { computeWallSnap, isPointInRoom } from './managers/common/Utils';
import { PlacementManager } from './managers/placement/PlacementManager';
import { MaterialEditorManager, type MaterialEditorTarget } from './managers/assets/MaterialEditorManager';
import { applyItemMaterialOverrides } from './managers/common/MaterialUtils';

// ── State ─────────────────────────────────────────────────────────────────────

let renderer: THREE.WebGLRenderer | null = null;
let camMgr: CameraManager | null = null;
let sceneManager: RenderSceneManager | null = null;
let lightingManager: WorkerLightingManager | null = null;
let matEditor: MaterialEditorManager | null = null;
let adaptiveQuality: AdaptiveQualityController | null = null;
let running = false;
let previewMode = false;   // throttled 10fps preview (docked panel in 2D view)
let cameraStudioMode = false;  // true when camera studio is driving the camera
// Cached camera studio state — re-applied every frame to prevent orbit overrides
let _csPos: [number, number, number] | null = null;
let _csLookAt: [number, number, number] | null = null;
let _csFov: number | null = null;
let loopRunning = false;   // prevents duplicate rAF chains
let lastTime = 0;
let _lastPreviewFrame = 0;
let _lastCamSync = 0;

// ── Visual highlight tracking (worker-local, source of truth for 3D glow) ────

const hoverHL = {
    wallId: null as string | null,
    face: null as number | null,
    holeId: null as string | null,
    areaId: null as string | null,
    isFloor: null as boolean | null,
};
const selectHL = {
    wallId: null as string | null,
    face: null as number | null,
    holeId: null as string | null,
    full: false,
    areaId: null as string | null,
    isFloor: null as boolean | null,
};

let hoverItemId: string | null = null;
let selectItemId: string | null = null;
let hoverStructureId: string | null = null;
let selectStructureId: string | null = null;
let selectCustomLightId: string | null = null;
let selectGroupId: string | null = null;
let selectGroupX = 0; // mm
let selectGroupY = 0; // mm
let selectGroupAltitude = 0; // mm
let selectGroupRotation = 0; // rad
let selectGroupChildren: Array<{
    id: string;
    type: 'item' | 'structure';
    offsetX: number;
    offsetY: number;
    originalRotation: number;
}> = [];
const selectGroupChildItems = new Set<string>();
const selectGroupChildStructures = new Set<string>();
const groupChildDragStarts = new Map<string, {
    startPosX: number;
    startPosY: number;
    startPosZ: number;
    startRotY: number;
}>();
let currentGroupPosX = 0;
let currentGroupPosY = 0;
let currentGroupPosZ = 0;
let currentGroupRotY = 0;
let lastHoverMs = 0;
let activeEntityIds: Set<string> | null = null;

// ── Placement state ───────────────────────────────────────────────────────────

let placementMgr: PlacementManager | null = null;

// ── Gizmo drag state (item transform) ────────────────────────────────────────

const WALL_SNAP_RADIUS  = 0.3; //30 centi  metres

const gizmoDrag = {
    active: false,
    itemId: null as string | null,
    structureId: null as string | null,
    customLightId: null as string | null,
    groupId: null as string | null,
    mode: 'translate' as 'translate' | 'rotate',
    /** Axis constraint: translate = 'X'|'Z'|'XZ'|'Y'|'FREE', rotate = 'ROT_X'|'ROT_Y'|'ROT_Z'|'ROT_FREE' */
    axisMode: 'XZ' as 'X' | 'Z' | 'XZ' | 'Y' | 'FREE' | 'ROT_X' | 'ROT_Y' | 'ROT_Z' | 'ROT_FREE',
    startWorldX: 0,
    startWorldZ: 0,
    startRotY: 0,
    startRotX: 0,
    startRotZ: 0,
    startPosX: 0,
    startPosY: 0,
    startPosZ: 0,
    startScreenX: 0,
    startScreenY: 0,
};

// ── Pre-alloc raycaster ───────────────────────────────────────────────────────

const _gizmoRaycaster = new THREE.Raycaster();
const _gizmoFloorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _gizmoHitPt = new THREE.Vector3();
const _gizmoNDC = new THREE.Vector2();

// Canvas rect (updated on resize from main thread)
let canvasRect = { left: 0, top: 0, width: 1, height: 1 };

// ── Helper: project screen → world ───────────────────────────────────────────

function _worldFromScreen(
    x: number, y: number,
    planeY: number,
    cam: THREE.PerspectiveCamera | THREE.OrthographicCamera,
    cRect: { left: number; top: number; width: number; height: number },
): THREE.Vector3 | null {
    _gizmoNDC.set(
        ((x - cRect.left) / cRect.width) * 2 - 1,
        -((y - cRect.top) / cRect.height) * 2 + 1,
    );
    _gizmoRaycaster.setFromCamera(_gizmoNDC, cam);
    _gizmoFloorPlane.constant = -planeY;
    const ok = _gizmoRaycaster.ray.intersectPlane(_gizmoFloorPlane, _gizmoHitPt);
    return ok ? _gizmoHitPt.clone() : null;
}

// ── Helper: post message to main thread ───────────────────────────────────────

function send(msg: WorkerOutMessage, transfer?: Transferable[]): void {
    (self as any).postMessage(msg, transfer);
}

// ── INIT ──────────────────────────────────────────────────────────────────────

function handleInit(payload: InitPayload): void {
    const { canvas, dpr, size, antialias } = payload;
    console.log(`[render.worker] INIT: ${size.width}x${size.height} @ ${dpr}dpr`);

    try {
        renderer = new THREE.WebGLRenderer({
            canvas,
            antialias,
            powerPreference: 'default',
        });

        canvas.addEventListener('webglcontextlost', (e: any) => {
            e.preventDefault();
            console.warn('[render.worker] WebGL Context Lost. Pausing render loop.');
            running = false;
        }, false);

        canvas.addEventListener('webglcontextrestored', () => {
            console.log('[render.worker] WebGL Context Restored. Re-initializing engine...');
            // Force re-init of all managers with the same payload
            handleInit(payload);
        }, false);

    } catch (err: any) {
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

    const safeDpr = (typeof dpr === 'number' && Number.isFinite(dpr)) ? dpr :
        (typeof self !== 'undefined' && 'devicePixelRatio' in self ? (self as any).devicePixelRatio : 1);

    (self as any).renderer = renderer;
    renderer.setPixelRatio(Math.min(safeDpr || 1, 2));
    renderer.setSize(size.width, size.height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0xf0f0f0, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    workerAssetCache.setRenderer(renderer);
    setKTX2Loader(workerAssetCache.getKTX2Loader());

    canvasRect = { left: 0, top: 0, width: size.width, height: size.height };

    // ── CameraManager replaces raw camera instances ───────────────────────────
    camMgr = new CameraManager(size.width, size.height);

    sceneManager = new RenderSceneManager();
    lightingManager = new WorkerLightingManager(sceneManager.scene);
    placementMgr = new PlacementManager(sceneManager.scene);
    matEditor = new MaterialEditorManager();
    adaptiveQuality = new AdaptiveQualityController();
    sceneManager.setSunLight(lightingManager.getSunLight());
    sceneManager.updateOutlineResolution(size.width, size.height);

    sceneManager.scene.background = new THREE.Color('#f0f0f0');

    const gridHelper = new THREE.GridHelper(700, 700, 0xffffff, 0xffffff);
    gridHelper.name = 'platformGrid';
    gridHelper.position.y = -0.01;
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

    if (previewMode && !cameraStudioMode && now - _lastPreviewFrame < 100) return;
    if (previewMode && !cameraStudioMode) _lastPreviewFrame = now;

    const delta = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    if (!renderer || !camMgr || !sceneManager || !lightingManager) return;

    // ── CameraManager drives all camera movement ──────────────────────────────
    // In camera studio mode, the camera is driven externally by
    // CAMERA_STUDIO_UPDATE messages — skip ALL camera manager updates to avoid
    // overwriting the externally-driven camera position.
    if (!previewMode && !cameraStudioMode) {
        camMgr.update(delta);
    } else if (previewMode && !cameraStudioMode) {
        // Preview mode (docked panel): only orbit update
        if (camMgr.orbitEnabled) camMgr.update(delta);
    }

    const cam = camMgr.activeCamera;

    // When cameraStudioMode: re-apply the cached camera state every frame.
    // This guarantees position/orientation stay correct even if any other
    // code path (orbit, input, viewMode effect) touches the camera.
    if (cameraStudioMode && _csPos && _csLookAt) {
        const pcam = cam as THREE.PerspectiveCamera;
        pcam.position.set(_csPos[0], _csPos[1], _csPos[2]);
        pcam.lookAt(_csLookAt[0], _csLookAt[1], _csLookAt[2]);
        if (_csFov != null && pcam.fov !== _csFov) {
            pcam.fov = _csFov;
        }
        pcam.updateProjectionMatrix();
    }

    sceneManager.updateLOD(cam as any);
    sceneManager.flushInstanced(); // upload dirty InstancedMesh matrices to GPU
    sceneManager.updateVisibility(cam as any);

    // Re-hide any objects added asynchronously (e.g. hole GLBs) while the
    // material editor is showing — must run every frame to catch late arrivals.
    if (matEditor?.isActive) {
        matEditor.rehideNewObjects(sceneManager.scene);
    }

    if (adaptiveQuality) {
        const newLevel = adaptiveQuality.tick(delta);
        if (newLevel) {
            console.log(`[render.worker] Adaptive Quality changed to ${newLevel}`);
            const config = adaptiveQuality.getConfig();
            lightingManager.applyQualityConfig(config, renderer, cam as THREE.PerspectiveCamera);
            const safeDpr = (typeof self !== 'undefined' && 'devicePixelRatio' in self ? (self as any).devicePixelRatio : 1);
            renderer.setPixelRatio(Math.min(safeDpr || 1, config.maxPixelRatio));
        }
    }

    // Actual illumination from custom lights
    sceneManager.setCustomLightsVisible(camMgr.mode !== 'EDIT');

    lightingManager.tick(delta, cam as THREE.PerspectiveCamera, renderer);

    if (previewMode && !cameraStudioMode) {
        renderer.shadowMap.enabled = false;
    }

    // Toggle global edges on Layer 1 natively via camera bitmask
    if (camMgr.mode === 'EDIT') {
        cam.layers.enable(1);
    } else {
        cam.layers.disable(1);
    }

    // Layer 2: Custom Light Symbols
    if (camMgr.mode === 'RENDER') {
        cam.layers.enable(2);
    } else {
        cam.layers.disable(2);
    }


    renderer.render(sceneManager.scene, cam);

    // Camera sync — skip in preview mode
    if (!previewMode && !cameraStudioMode && now - _lastCamSync > 33) {
        _lastCamSync = now;
        const sync = camMgr.getSyncPayload();
        send({ type: 'CAMERA_SYNC', payload: sync });
    }

    // Camera studio: the 3D OffscreenCanvas is shown directly in the right
    // panel via CSS positioning — no bitmap capture needed. The browser
    // composites the canvas at vsync, giving zero-copy instant preview.
}

// ── SCENE UPDATE ──────────────────────────────────────────────────────────────

function handleSceneUpdate(payload: SceneUpdatePayload): void {
    if (!sceneManager) return;

    if ('activeEntityIds' in payload) {
        const nextIds = payload.activeEntityIds ? new Set(payload.activeEntityIds) : null;
        activeEntityIds = nextIds;

        // Strip out hover highlights that no longer belong to the active layer
        if (nextIds) {
            if (hoverItemId && !nextIds.has(hoverItemId)) { hoverItemId = null; sceneManager.setItemHover(null); }
            if (hoverStructureId && !nextIds.has(hoverStructureId)) { hoverStructureId = null; sceneManager.setStructureHover(null); }

            let changedHL = false;
            if (hoverHL.wallId && !nextIds.has(hoverHL.wallId)) { hoverHL.wallId = null; changedHL = true; }
            if (hoverHL.holeId && !nextIds.has(hoverHL.holeId)) { hoverHL.holeId = null; changedHL = true; }
            if (hoverHL.areaId && !nextIds.has(hoverHL.areaId)) { hoverHL.areaId = null; changedHL = true; }
            if (changedHL) sceneManager.setHover(hoverHL.wallId, hoverHL.face, hoverHL.holeId, hoverHL.areaId, hoverHL.isFloor);

            // Strip out selection highlights that no longer belong to the active layer
            if (selectItemId && !nextIds.has(selectItemId)) {
                sceneManager.setItemSelected(null); selectItemId = null;
                send({ type: 'CLEAR_SELECTION', payload: {} });
            }
            if (selectStructureId && !nextIds.has(selectStructureId)) {
                sceneManager.setStructureSelected(null); selectStructureId = null;
                send({ type: 'CLEAR_SELECTION', payload: {} });
            }
            if (selectCustomLightId && !nextIds.has(selectCustomLightId)) {
                sceneManager.setCustomLightSelected(null);
                selectCustomLightId = null;
                send({ type: 'CLEAR_SELECTION', payload: {} });
            }
            let changedSel = false;
            if (selectHL.wallId && !nextIds.has(selectHL.wallId)) { selectHL.wallId = null; selectHL.face = null; selectHL.full = false; changedSel = true; }
            if (selectHL.holeId && !nextIds.has(selectHL.holeId)) { selectHL.holeId = null; changedSel = true; }
            if (selectHL.areaId && !nextIds.has(selectHL.areaId)) { selectHL.areaId = null; selectHL.isFloor = null; changedSel = true; }
            if (changedSel) {
                sceneManager.setSelected(selectHL.wallId, selectHL.face, selectHL.holeId, selectHL.full, selectHL.areaId, selectHL.isFloor);
                send({ type: 'CLEAR_SELECTION', payload: {} });
            }
        }
    }

    if (payload.clearAll) {
        sceneManager.clearAllEntities();
        // Clear highlights locally too
        hoverHL.wallId = null; hoverHL.face = null; hoverHL.holeId = null;
        hoverHL.areaId = null; hoverHL.isFloor = null;
        selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
        selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
        hoverItemId = null; selectItemId = null;
        hoverStructureId = null; selectStructureId = null;
        selectCustomLightId = null;
        gizmoDrag.active = false;
    }

    if (payload.wallTransparency !== undefined) {
        sceneManager.setWallTransparency(payload.wallTransparency);
    }

    payload.removes?.forEach(id => {
        sceneManager!.removeWall(id);
        sceneManager!.removeItem(id);
        sceneManager!.removeArea(id);
        sceneManager!.removeStructure(id);
        sceneManager!.removeCustomLight(id);
    });

    payload.adds?.forEach(entity => {
        if (entity.type === 'wall') sceneManager!.addWall(entity as any);
        else if (entity.type === 'item') sceneManager!.addItem(entity as any);
        else if (entity.type === 'area' || entity.type === 'externalArea') {
            sceneManager!.addArea(entity as any);
        } else if (entity.type === 'structure') {
            console.log('[render.worker] addStructure', (entity as any).id, (entity as any).structure_type);
            sceneManager!.addStructure(entity as any);
        } else if (entity.type === 'customLight') {
            sceneManager!.addCustomLight(entity as any);
        }
    });

    payload.updates?.forEach(update => {
        sceneManager!.updateWall(update);
        sceneManager!.updateItem(update);
        sceneManager!.updateArea(update);
        sceneManager!.updateStructure(update);
        sceneManager!.updateCustomLight(update);
    });

    // Re-hide any newly added objects while material editor is active
    if (matEditor?.isActive) {
        matEditor.rehideNewObjects(sceneManager.scene);
    }
}

// ── CAMERA UPDATE ─────────────────────────────────────────────────────────────

function handleCameraUpdate(payload: CameraUpdatePayload): void {
    if (!camMgr) return;

    // Delegate everything to CameraManager
    camMgr.applyPayload(payload);

    // Clear highlights when leaving EDIT mode
    if (payload.mode && payload.mode !== 'EDIT' && sceneManager) {
        hoverHL.wallId = null; hoverHL.face = null; hoverHL.holeId = null;
        hoverHL.areaId = null; hoverHL.isFloor = null;
        selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
        selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
        sceneManager.setHover(null, null, null, null, null);
        sceneManager.setSelected(null, null, null, false);
    }
}

// ── LIGHTING UPDATE ───────────────────────────────────────────────────────────

function handleLightingUpdate(payload: LightingUpdatePayload): void {
    lightingManager?.update(payload);

    if (payload.realisticLightPreview !== undefined) {
        sceneManager?.setRealisticLightPreview(payload.realisticLightPreview);
    }

    // In camera studio mode, lighting changes must trigger an immediate re-render
    // so the 3D canvas (shown directly in the right panel) reflects the new
    // day/night state right away without waiting for the next RAF frame.
    if (cameraStudioMode && camMgr && renderer && sceneManager && lightingManager) {
        const cam = camMgr.activeCamera as THREE.PerspectiveCamera;
        lightingManager.tick(0, cam, renderer);
        if (camMgr.mode === 'EDIT') cam.layers.enable(1);
        else cam.layers.disable(1);
        renderer.render(sceneManager.scene, cam);
    }
}

// ── PLACEMENT MODE ────────────────────────────────────────────────────────────────

function handlePlacementMode(payload: PlacementModePayload): void {
    if (!placementMgr) return;
    if (!payload.mode) {
        placementMgr.cancel();
        return;
    }
    placementMgr.setConfig({
        mode: payload.mode,
        glbUrl: payload.glbUrl ?? null,
        width: payload.width ?? 500,
        depth: payload.depth ?? 500,
        height: payload.height ?? 500,
        altitude: payload.altitude ?? 0,
        holeType: payload.holeType,
        structure_type: payload.structure_type,
        lightType: payload.lightType,
        layerAltitude: payload.layerAltitude ?? 0,
        stairType: payload.stairType,
        stairFlights: payload.stairFlights,
        stairTurnDir: payload.stairTurnDir,
    });
}

// ── RENDER CONTROL ────────────────────────────────────────────────────────────

function handleRenderControl(payload: RenderControlPayload): void {
    if (!renderer || !camMgr) return;

    if (payload.action === 'resize' && payload.size) {
        let { width, height } = payload.size;
        if (width < 1) width = 1;
        if (height < 1) height = 1;

        renderer.setSize(width, height, false);
        if (payload.dpr) renderer.setPixelRatio(Math.min(payload.dpr, 2));

        camMgr.resize(width, height);
        canvasRect.width = width;
        canvasRect.height = height;
        sceneManager?.updateOutlineResolution(width, height);

    } else if (payload.action === 'stop') {
        running = false;
        previewMode = false;

    } else if (payload.action === 'start') {
        previewMode = false;
        if (!loopRunning) {
            running = true;
            loopRunning = true;
            _loop(performance.now());
        } else {
            running = true;
        }

    } else if (payload.action === 'preview') {
        previewMode = true;
        if (!loopRunning) {
            running = true;
            loopRunning = true;
            _loop(performance.now());
        } else {
            running = true;
        }
    } else if (payload.action === 'screenshot' && payload.renderParams) {
        const { width, height, clearAreaPercentage = 100 } = payload.renderParams;
        if (!width || !height || width < 1 || height < 1) return;
        const cam = camMgr.activeCamera as THREE.PerspectiveCamera | THREE.OrthographicCamera;

        // Save original camera state
        const originalAspect = (cam as THREE.PerspectiveCamera).aspect;

        const clearAreaWidth = Math.max(1, Math.round((clearAreaPercentage / 100) * width));
        const clearAreaHeight = Math.max(1, Math.round((clearAreaPercentage / 100) * height));

        const offsetX = Math.round((width - clearAreaWidth) / 2);
        const offsetY = Math.round((height - clearAreaHeight) / 2);

        // Update camera projection for the high-res target ratio
        if (cam.type === 'PerspectiveCamera') {
            const pCam = cam as THREE.PerspectiveCamera;
            pCam.aspect = width / height;
            pCam.updateProjectionMatrix();
        } else if (cam.type === 'OrthographicCamera') {
            const oCam = cam as THREE.OrthographicCamera;
            const aspect = width / height;
            const zoom = oCam.zoom; // assume zoom is height based
            oCam.left = -zoom * aspect;
            oCam.right = zoom * aspect;
            oCam.top = zoom;
            oCam.bottom = -zoom;
            oCam.updateProjectionMatrix();
        }

        // Frame the exact aspect-ratio matched center area if needed
        if (clearAreaPercentage < 100) {
            (cam as any).setViewOffset(width, height, offsetX, offsetY, clearAreaWidth, clearAreaHeight);
        }

        // Create render target with sRGB color space so readRenderTargetPixels()
        // captures gamma-corrected values that match the on-screen display.
        const rt = new THREE.WebGLRenderTarget(clearAreaWidth, clearAreaHeight, {
            type: THREE.UnsignedByteType,
            colorSpace: THREE.SRGBColorSpace,
        });
        renderer.setRenderTarget(rt);

        // Preserve current tone mapping settings so screenshot matches live view
        const savedToneMapping = renderer.toneMapping;
        const savedExposure = renderer.toneMappingExposure;
        const savedOutputColorSpace = renderer.outputColorSpace;

        // Apply same tone mapping + sRGB output as the display pipeline
        renderer.toneMapping = savedToneMapping; // keep as-is
        renderer.outputColorSpace = THREE.SRGBColorSpace;

        // Use tickForScreenshot — skips the shadow-compilation guard in tick()
        // which can early-return and leave lights un-updated (causing dark screenshots).
        lightingManager?.tickForScreenshot(cam as THREE.PerspectiveCamera, renderer);
        renderer.render(sceneManager!.scene, cam);

        // Restore renderer state
        renderer.outputColorSpace = savedOutputColorSpace;
        renderer.toneMapping = savedToneMapping;
        renderer.toneMappingExposure = savedExposure;


        // Restore camera
        if (clearAreaPercentage < 100) {
            (cam as any).clearViewOffset();
        }

        if (cam.type === 'PerspectiveCamera') {
            (cam as THREE.PerspectiveCamera).aspect = originalAspect;
            (cam as THREE.PerspectiveCamera).updateProjectionMatrix();
        } else if (cam.type === 'OrthographicCamera') {
            const oCam = cam as THREE.OrthographicCamera;
            const aspect = canvasRect.width / canvasRect.height;
            oCam.left = -oCam.zoom * aspect;
            oCam.right = oCam.zoom * aspect;
            oCam.top = oCam.zoom;
            oCam.bottom = -oCam.zoom;
            oCam.updateProjectionMatrix();
        }

        renderer.setRenderTarget(null);

        const buffer = new Uint8Array(clearAreaWidth * clearAreaHeight * 4);
        renderer.readRenderTargetPixels(rt, 0, 0, clearAreaWidth, clearAreaHeight, buffer);
        rt.dispose();

        // Flip pixels vertically (WebGL reads bottom-left, Canvas requires top-left)
        const flippedBuffer = new Uint8ClampedArray(clearAreaWidth * clearAreaHeight * 4);
        const rowBytes = clearAreaWidth * 4;
        for (let y = 0; y < clearAreaHeight; y++) {
            const srcRow = (clearAreaHeight - 1 - y) * rowBytes;
            const dstRow = y * rowBytes;
            flippedBuffer.set(buffer.subarray(srcRow, srcRow + rowBytes), dstRow);
        }

        send({
            type: 'SCREENSHOT_READY',
            payload: {
                imageData: flippedBuffer,
                width: clearAreaWidth,
                height: clearAreaHeight
            }
        }, [flippedBuffer.buffer]);

    } else if (payload.action === 'render_data') {
        const cam = camMgr.activeCamera as THREE.PerspectiveCamera;
        let targetVec = new THREE.Vector3(0, 0, 0);

        if (camMgr.mode === 'EDIT') {
            targetVec = camMgr.orbit.target.clone();
        } else {
            // WALK or TOP - use direction
            const direction = new THREE.Vector3();
            cam.getWorldDirection(direction);
            const distance = 10;
            targetVec = cam.position.clone().add(direction.multiplyScalar(distance));
        }

        send({
            type: 'RENDER_DATA_READY',
            payload: {
                camera: {
                    position: [cam.position.x, Math.max(cam.position.y, 0), cam.position.z],
                    rotation: [cam.rotation.x, cam.rotation.y, cam.rotation.z],
                    target: [targetVec.x, targetVec.y, targetVec.z],
                    fov: cam.fov || 50,
                    near: cam.near || 0.1,
                    far: cam.far || 1000
                },
                lighting: lightingManager?.getRenderLightingData() ?? {
                    timeOfDay: 'day', sunAzimuth: 225, sunAltitude: 45, nightLightOn: true
                }
            }
        });
    }
}

// ── INPUT EVENTS ──────────────────────────────────────────────────────────────

function handleInput(payload: InputEventPayload): void {
    if (!camMgr || !sceneManager) return;

    if (payload.canvasWidth) canvasRect.width = payload.canvasWidth;
    if (payload.canvasHeight) canvasRect.height = payload.canvasHeight;
    if (payload.canvasLeft !== undefined) canvasRect.left = payload.canvasLeft;
    if (payload.canvasTop !== undefined) canvasRect.top = payload.canvasTop;

    const cam = camMgr.activeCamera;
    const mode = camMgr.mode;

    switch (payload.eventType) {

        case 'POINTER_DOWN': {
            const btn = payload.button ?? 0;
            const x = payload.x ?? 0;
            const y = payload.y ?? 0;

            if (camMgr.orbitEnabled) {
                // Gizmo drag — EDIT mode only. If an item or structure is selected... (Note: currently gizmo only applies to items, but we keep the logic)
                // ── Group gizmo drag start ────────────────────────────────────────
                if (mode === 'EDIT' && btn === 0 && selectGroupId && !payload.shiftKey) {
                    const hit = sceneManager!.raycast(x, y, canvasRect.left, canvasRect.top, canvasRect.width, canvasRect.height, cam!, mode === 'EDIT' ? activeEntityIds : null);
                    const isHitChild = (hit.itemId && selectGroupChildItems.has(hit.itemId)) ||
                                       (hit.structureId && selectGroupChildStructures.has(hit.structureId));
                    if (isHitChild) {
                        gizmoDrag.active = true;
                        gizmoDrag.groupId = selectGroupId;
                        gizmoDrag.itemId = null;
                        gizmoDrag.structureId = null;
                        gizmoDrag.mode = payload.gizmoMode || 'translate';
                        gizmoDrag.axisMode = (payload.gizmoAxis as typeof gizmoDrag.axisMode) ||
                            (gizmoDrag.mode === 'rotate' ? 'ROT_Y' : 'XZ');
                        
                        const groupPos3 = new THREE.Vector3(
                            selectGroupX / 1000,
                            selectGroupAltitude / 1000,
                            selectGroupY / 1000
                        );
                        
                        const wp = _worldFromScreen(x, y, groupPos3.y, cam, canvasRect);
                        gizmoDrag.startWorldX = wp?.x ?? groupPos3.x;
                        gizmoDrag.startWorldZ = wp?.z ?? groupPos3.z;
                        gizmoDrag.startPosX = groupPos3.x;
                        gizmoDrag.startPosY = groupPos3.y;
                        gizmoDrag.startPosZ = groupPos3.z;
                        gizmoDrag.startRotY = -selectGroupRotation; // Convert store negated radians to THREE.js rotationY
                        gizmoDrag.startRotX = 0;
                        gizmoDrag.startRotZ = 0;
                        gizmoDrag.startScreenX = x;
                        gizmoDrag.startScreenY = y;

                        // Cache starting position and rotation of all children in the group
                        groupChildDragStarts.clear();
                        for (const child of selectGroupChildren) {
                            if (child.type === 'item') {
                                const pos3 = sceneManager!.getItemWorldPos(child.id);
                                const lod = sceneManager!.getItems().get(child.id);
                                if (pos3 && lod) {
                                    groupChildDragStarts.set(child.id, {
                                        startPosX: pos3.x,
                                        startPosY: pos3.y,
                                        startPosZ: pos3.z,
                                        startRotY: lod.rotation.y
                                    });
                                }
                            } else if (child.type === 'structure') {
                                const pos3 = sceneManager!.getStructureWorldPos(child.id);
                                const sObj = sceneManager!.getStructures().get(child.id);
                                if (pos3 && sObj) {
                                    groupChildDragStarts.set(child.id, {
                                        startPosX: pos3.x,
                                        startPosY: pos3.y,
                                        startPosZ: pos3.z,
                                        startRotY: sObj.rotation.y
                                    });
                                }
                            }
                        }
                        return;
                    }
                }
                // ── Item gizmo drag start ─────────────────────────────────────────
                if (mode === 'EDIT' && btn === 0 && selectItemId && !payload.shiftKey) {
                    const hit = sceneManager!.raycast(x, y, canvasRect.left, canvasRect.top, canvasRect.width, canvasRect.height, cam!, mode === 'EDIT' ? activeEntityIds : null);
                    if (hit.itemId === selectItemId) {
                        const itemLOD = sceneManager!.getItems().get(selectItemId);
                        if (itemLOD && !itemLOD.userData.isLock) {
                            gizmoDrag.active = true;
                            gizmoDrag.itemId = selectItemId;
                            gizmoDrag.structureId = null;
                            gizmoDrag.mode = payload.gizmoMode || 'translate';
                            gizmoDrag.axisMode = (payload.gizmoAxis as typeof gizmoDrag.axisMode) ||
                                (gizmoDrag.mode === 'rotate' ? 'ROT_Y' : 'XZ');
                            const pos3 = sceneManager!.getItemWorldPos(selectItemId);
                            if (pos3) {
                                const wp = _worldFromScreen(x, y, pos3.y, cam, canvasRect);
                                gizmoDrag.startWorldX = wp?.x ?? pos3.x;
                                gizmoDrag.startWorldZ = wp?.z ?? pos3.z;
                                gizmoDrag.startPosX = pos3.x;
                                gizmoDrag.startPosY = pos3.y;
                                gizmoDrag.startPosZ = pos3.z;
                                gizmoDrag.startRotY = itemLOD.rotation.y;
                                gizmoDrag.startRotX = itemLOD.rotation.x;
                                gizmoDrag.startRotZ = itemLOD.rotation.z;
                                gizmoDrag.startScreenX = x;
                                gizmoDrag.startScreenY = y;
                            }
                        }
                        return;
                    }
                }
                // ── Structure gizmo drag start ────────────────────────────────────
                if (mode === 'EDIT' && btn === 0 && selectStructureId && !payload.shiftKey) {
                    const hit = sceneManager!.raycast(x, y, canvasRect.left, canvasRect.top, canvasRect.width, canvasRect.height, cam!, activeEntityIds);
                    if (hit.structureId === selectStructureId) {
                        gizmoDrag.active = true;
                        gizmoDrag.structureId = selectStructureId;
                        gizmoDrag.itemId = null;
                        gizmoDrag.mode = payload.gizmoMode || 'translate';
                        gizmoDrag.axisMode = (payload.gizmoAxis as typeof gizmoDrag.axisMode) ||
                            (gizmoDrag.mode === 'rotate' ? 'ROT_Y' : 'XZ');
                        const pos3 = sceneManager!.getStructureWorldPos(selectStructureId);
                        if (pos3) {
                            const wp = _worldFromScreen(x, y, pos3.y, cam, canvasRect);
                            gizmoDrag.startWorldX = wp?.x ?? pos3.x;
                            gizmoDrag.startWorldZ = wp?.z ?? pos3.z;
                            gizmoDrag.startPosX = pos3.x;
                            gizmoDrag.startPosY = pos3.y;
                            gizmoDrag.startPosZ = pos3.z;
                            const group = sceneManager!.getStructures().get(selectStructureId);
                            gizmoDrag.startRotY = group?.rotation.y ?? 0;
                            gizmoDrag.startRotX = group?.rotation.x ?? 0;
                            gizmoDrag.startRotZ = group?.rotation.z ?? 0;
                            gizmoDrag.startScreenX = x;
                            gizmoDrag.startScreenY = y;
                        }
                        return;
                    }
                }


                // ── Custom Light gizmo drag start ─────────────────────────────────
                if ((mode === 'EDIT' || mode === 'RENDER') && btn === 0 && selectCustomLightId) {
                    const hit = sceneManager!.raycast(x, y, canvasRect.left, canvasRect.top, canvasRect.width, canvasRect.height, cam!, mode === 'EDIT' ? activeEntityIds : null);
                    if (hit.customLightId === selectCustomLightId) {
                        gizmoDrag.active = true;
                        gizmoDrag.customLightId = selectCustomLightId;
                        gizmoDrag.structureId = null;
                        gizmoDrag.itemId = null;
                        gizmoDrag.mode = payload.gizmoMode || 'translate';
                        gizmoDrag.axisMode = (payload.gizmoAxis as typeof gizmoDrag.axisMode) ||
                            (gizmoDrag.mode === 'rotate' ? 'ROT_Y' : 'XZ');
                        const pos3 = sceneManager!.getCustomLightWorldPos(selectCustomLightId);
                        if (pos3) {
                            const wp = _worldFromScreen(x, y, pos3.y, cam, canvasRect);
                            gizmoDrag.startWorldX = wp?.x ?? pos3.x;
                            gizmoDrag.startWorldZ = wp?.z ?? pos3.z;
                            gizmoDrag.startPosX = pos3.x;
                            gizmoDrag.startPosY = pos3.y;
                            gizmoDrag.startPosZ = pos3.z;
                            gizmoDrag.startRotY = sceneManager!.getCustomLightRotationY(selectCustomLightId);
                            gizmoDrag.startRotX = 0;
                            gizmoDrag.startRotZ = 0;
                            gizmoDrag.startScreenX = x;
                            gizmoDrag.startScreenY = y;
                        }
                        return;
                    }
                }

                camMgr.orbit.isDragging = true;
                camMgr.orbit.dragButton = btn;
                camMgr.orbit.lastX = x;
                camMgr.orbit.lastY = y;

            } else if (camMgr.walkEnabled) {
                camMgr.walk.isDragging = true;
                camMgr.walk.lastX = x;
                camMgr.walk.lastY = y;

            } else if (camMgr.topEnabled) {
                camMgr.top.isDragging = true;
                camMgr.top.lastX = x;
                camMgr.top.lastY = y;
            }
            break;
        }

        case 'POINTER_UP': {
            if (gizmoDrag.active) {
                if (gizmoDrag.itemId) {
                    const pos = sceneManager!.getItemWorldPos(gizmoDrag.itemId);
                    const iLOD = sceneManager!.getItems().get(gizmoDrag.itemId);
                    const rotY = iLOD?.rotation.y ?? 0;
                    const rotX = iLOD?.rotation.x ?? 0;
                    const rotZ = iLOD?.rotation.z ?? 0;
                    const lastWallSnapped = (gizmoDrag as any).lastWallSnapped ?? false;
                    const lastWallId = (gizmoDrag as any).lastWallId ?? null;
                    const lastWallSide = (gizmoDrag as any).lastWallSide ?? null;
                    send({
                        type: 'ITEM_TRANSFORM',
                        payload: {
                            itemId: gizmoDrag.itemId,
                            position: pos ? [pos.x, pos.y, pos.z] : [gizmoDrag.startPosX, gizmoDrag.startPosY, gizmoDrag.startPosZ],
                            rotationY: rotY,
                            rotation: [rotX, rotY, rotZ],
                            delta: [0, 0, 0],
                            isDragging: false,
                            wallSnapped: lastWallSnapped,
                            walls: [],
                            parentWallId: lastWallId,
                            parentWallSide: lastWallSide,
                        },
                    });
                } else if (gizmoDrag.structureId) {
                    const pos = sceneManager!.getStructureWorldPos(gizmoDrag.structureId);
                    const group = sceneManager!.getStructures().get(gizmoDrag.structureId);
                    const rotY = group?.rotation.y ?? 0;
                    const rotX = group?.rotation.x ?? 0;
                    const rotZ = group?.rotation.z ?? 0;
                    send({
                        type: 'STRUCTURE_TRANSFORM',
                        payload: {
                            structureId: gizmoDrag.structureId,
                            x: (pos?.x ?? gizmoDrag.startPosX) * 1000,
                            y: (pos?.z ?? gizmoDrag.startPosZ) * 1000,
                            altitude: (pos?.y ?? gizmoDrag.startPosY) * 1000,
                            rotation: rotY,
                            rotation_full: [rotX, rotY, rotZ],
                            isDragging: false,
                        },
                    });
                } else if (gizmoDrag.customLightId) {
                    const pos = sceneManager!.getCustomLightWorldPos(gizmoDrag.customLightId);
                    const group = sceneManager!.getLightSymbolMeshes().find(m => m.userData.id === gizmoDrag.customLightId)?.parent;
                    send({
                        type: 'CUSTOM_LIGHT_TRANSFORM',
                        payload: {
                            lightId: gizmoDrag.customLightId,
                            x: (pos?.x ?? gizmoDrag.startPosX) * 1000,
                            y: (pos?.z ?? gizmoDrag.startPosZ) * 1000,
                            altitude: (pos?.y ?? gizmoDrag.startPosY) * 1000,
                            rotationY: group?.rotation.y ?? gizmoDrag.startRotY,
                            isDragging: false,
                        },
                    });
                } else if (gizmoDrag.groupId) {
                    send({
                        type: 'GROUP_TRANSFORM',
                        payload: {
                            groupId: gizmoDrag.groupId,
                            x: currentGroupPosX * 1000,
                            y: currentGroupPosZ * 1000,
                            altitude: currentGroupPosY * 1000,
                            rotation: -currentGroupRotY, // Convert THREE.js rotationY back to store negated radians
                            isDragging: false,
                        },
                    });
                }
                gizmoDrag.active = false;
                gizmoDrag.itemId = null;
                gizmoDrag.structureId = null;
                gizmoDrag.customLightId = null;
                gizmoDrag.groupId = null;
            }
            camMgr.orbit.isDragging = false;
            camMgr.orbit.dragButton = -1;
            camMgr.walk.isDragging = false;
            camMgr.top.isDragging = false;
            break;
        }

        case 'POINTER_MOVE': {
            const x = payload.x ?? 0;
            const y = payload.y ?? 0;
            const btns = payload.buttons ?? 0;

            const snapRot = (rad: number): number => {
                const SNAP_RAD = 10 * Math.PI / 180; // 10 deg snap
                let norm = ((rad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
                const piOver2 = Math.PI / 2;
                const closest = Math.round(norm / piOver2) * piOver2;
                if (Math.abs(norm - closest) <= SNAP_RAD) {
                    norm = closest;
                }
                if (Math.abs(norm - Math.PI * 2) < 0.0001) norm = 0;
                return norm;
            };

            // ── Gizmo drag (axis-constrained) ────────────────────────────────
            if (gizmoDrag.active && cam) {
                const ROT_SENS = 0.01;  // radians per pixel
                const ALT_SENS = 0.005; // metres per pixel for Y-altitude drag

                // ── GROUP drag ────────────────────────────────────────────────
                if (gizmoDrag.groupId) {
                    const groupId = gizmoDrag.groupId;
                    const axisM = gizmoDrag.axisMode;

                    let nx = gizmoDrag.startPosX;
                    let ny = gizmoDrag.startPosY;
                    let nz = gizmoDrag.startPosZ;
                    let newRotY = gizmoDrag.startRotY;

                    if (gizmoDrag.mode === 'translate') {
                        if (axisM === 'Y') {
                            const pixelDelta = gizmoDrag.startScreenY - y;
                            ny = Math.max(0, gizmoDrag.startPosY + pixelDelta * ALT_SENS);
                        } else {
                            const wp = _worldFromScreen(x, y, gizmoDrag.startPosY, cam, canvasRect);
                            if (!wp) return;
                            const dxW = wp.x - gizmoDrag.startWorldX;
                            const dzW = wp.z - gizmoDrag.startWorldZ;

                            if (axisM === 'X') {
                                nx = gizmoDrag.startPosX + dxW;
                            } else if (axisM === 'Z') {
                                nz = gizmoDrag.startPosZ + dzW;
                            } else {
                                nx = gizmoDrag.startPosX + dxW;
                                nz = gizmoDrag.startPosZ + dzW;
                            }
                        }

                        // Apply standard delta translation to all children
                        const dxM = nx - gizmoDrag.startPosX;
                        const dyM = ny - gizmoDrag.startPosY;
                        const dzM = nz - gizmoDrag.startPosZ;

                        for (const child of selectGroupChildren) {
                            const startState = groupChildDragStarts.get(child.id);
                            if (startState) {
                                const nxChild = startState.startPosX + dxM;
                                const nyChild = startState.startPosY + dyM;
                                const nzChild = startState.startPosZ + dzM;
                                if (child.type === 'item') {
                                    sceneManager!.setItemPosition(child.id, nxChild, nyChild, nzChild);
                                } else if (child.type === 'structure') {
                                    sceneManager!.setStructurePosition(child.id, nxChild, nyChild, nzChild);
                                }
                            }
                        }
                    } else if (gizmoDrag.mode === 'rotate') {
                        // RotationY: drag screen X
                        newRotY = snapRot(gizmoDrag.startRotY + (x - gizmoDrag.startScreenX) * ROT_SENS);
                        const deltaRotY = newRotY - gizmoDrag.startRotY;

                        for (const child of selectGroupChildren) {
                            const startState = groupChildDragStarts.get(child.id);
                            if (startState) {
                                // Rotate around group starting center (startPosX, startPosZ)
                                const pos = new THREE.Vector3(startState.startPosX, startState.startPosY, startState.startPosZ);
                                pos.sub(new THREE.Vector3(gizmoDrag.startPosX, startState.startPosY, gizmoDrag.startPosZ));
                                pos.applyAxisAngle(new THREE.Vector3(0, 1, 0), deltaRotY);
                                pos.add(new THREE.Vector3(gizmoDrag.startPosX, startState.startPosY, gizmoDrag.startPosZ));

                                const newChildRotY = startState.startRotY + deltaRotY;

                                if (child.type === 'item') {
                                    sceneManager!.setItemPosition(child.id, pos.x, pos.y, pos.z);
                                    sceneManager!.setItemRotationY(child.id, newChildRotY);
                                } else if (child.type === 'structure') {
                                    sceneManager!.setStructurePosition(child.id, pos.x, pos.y, pos.z);
                                    sceneManager!.setStructureRotationY(child.id, newChildRotY);
                                }
                            }
                        }
                    }

                    // Save to active worker group drag state
                    currentGroupPosX = nx;
                    currentGroupPosY = ny;
                    currentGroupPosZ = nz;
                    currentGroupRotY = newRotY;

                    send({
                        type: 'GROUP_TRANSFORM',
                        payload: {
                            groupId,
                            x: nx * 1000,
                            y: nz * 1000,
                            altitude: ny * 1000,
                            rotation: -newRotY, // Convert THREE.js rotationY back to store negated radians
                            isDragging: true
                        }
                    });
                }
                // ── ITEM drag ─────────────────────────────────────────────────
                else if (gizmoDrag.itemId) {
                    const itemId = gizmoDrag.itemId;
                    const axisM = gizmoDrag.axisMode;

                    if (gizmoDrag.mode === 'translate') {
                        let nx = gizmoDrag.startPosX;
                        let ny = gizmoDrag.startPosY;
                        let nz = gizmoDrag.startPosZ;
                        let wallSnapped = false;
                        let snappedRotY = gizmoDrag.startRotY;
                        let wallsPayload: Array<{ wallId: string; dist: number }> = [];
                        let deltaPayload: [number, number, number] = [0, 0, 0];
                        let snappedWallId: string | null = null;
                        let snappedSide: 'inner' | 'outer' | null = null;

                        if (axisM === 'Y') {
                            // Altitude: screen Y ↑ → world Y ↑
                            const pixelDelta = gizmoDrag.startScreenY - y;
                            ny = Math.max(0, gizmoDrag.startPosY + pixelDelta * ALT_SENS);
                            deltaPayload = [0, ny - gizmoDrag.startPosY, 0];
                            sceneManager!.setItemPosition(itemId, nx, ny, nz);
                        } else {
                            const wp = _worldFromScreen(x, y, gizmoDrag.startPosY, cam, canvasRect);
                            if (!wp) return;
                            const dxW = wp.x - gizmoDrag.startWorldX;
                            const dzW = wp.z - gizmoDrag.startWorldZ;

                            if (axisM === 'X') {
                                nx = gizmoDrag.startPosX + dxW;
                                // nz locked
                            } else if (axisM === 'Z') {
                                nz = gizmoDrag.startPosZ + dzW;
                                // nx locked
                            } else {
                                // XZ or FREE — full floor plane + wall snap
                                nx = gizmoDrag.startPosX + dxW;
                                nz = gizmoDrag.startPosZ + dzW;
                                const nearby = sceneManager!.getNearbyWalls(nx, nz, WALL_SNAP_RADIUS);
                                wallsPayload = nearby.map(w => ({ wallId: w.wallId, dist: w.dist }));
                                if (nearby.length > 0) {
                                    const lod = sceneManager!.getItems().get(itemId);
                                    const itemW = lod?.userData.itemWidth ?? 1000;
                                    const itemD = lod?.userData.itemDepth ?? 1000;

                                    const snapResult = computeWallSnap(nx, nz, nearby, 0.5, {
                                        width: itemW,
                                        depth: itemD,
                                    }, (px, pz) => isPointInRoom(px, pz, sceneManager!.getAreas()));

                                    if (snapResult) {
                                        nx = snapResult.x;
                                        nz = snapResult.z;
                                        snappedRotY = snapResult.rotation;
                                        wallSnapped = true;
                                        snappedWallId = snapResult.wallId ?? null;
                                        snappedSide = snapResult.side ?? null;
                                    }
                                }
                            }
                            // Cache snap state for POINTER_UP (resets each drag tick — null when off-wall).
                            (gizmoDrag as any).lastWallSnapped = wallSnapped;
                            (gizmoDrag as any).lastWallId = snappedWallId;
                            (gizmoDrag as any).lastWallSide = snappedSide;
                            deltaPayload = [nx - gizmoDrag.startPosX, 0, nz - gizmoDrag.startPosZ];
                            sceneManager!.setItemPosition(itemId, nx, ny, nz);
                            if (wallSnapped) sceneManager!.setItemRotationY(itemId, snappedRotY);
                        }

                        send({
                            type: 'ITEM_TRANSFORM',
                            payload: {
                                itemId,
                                position: [nx, ny, nz],
                                rotationY: wallSnapped ? snappedRotY : gizmoDrag.startRotY,
                                rotation: [gizmoDrag.startRotX, wallSnapped ? snappedRotY : gizmoDrag.startRotY, gizmoDrag.startRotZ],
                                delta: deltaPayload,
                                isDragging: true,
                                wallSnapped,
                                walls: wallsPayload,
                                parentWallId: snappedWallId,
                                parentWallSide: snappedSide,
                            },
                        });

                    } else if (gizmoDrag.mode === 'rotate') {

                        if (axisM === 'ROT_X') {
                            // Pitch: screen Y ↓ → rotate X+
                            const newRotX = snapRot(gizmoDrag.startRotX + (y - gizmoDrag.startScreenY) * ROT_SENS);
                            sceneManager!.setItemRotation(itemId, newRotX, gizmoDrag.startRotY, gizmoDrag.startRotZ);
                            send({
                                type: 'ITEM_TRANSFORM',
                                payload: {
                                    itemId,
                                    position: [gizmoDrag.startPosX, gizmoDrag.startPosY, gizmoDrag.startPosZ],
                                    rotationY: gizmoDrag.startRotY,
                                    rotation: [newRotX, gizmoDrag.startRotY, gizmoDrag.startRotZ],
                                    delta: [0, 0, 0],
                                    isDragging: true,
                                    wallSnapped: false,
                                    walls: [],
                                }
                            });

                        } else if (axisM === 'ROT_Z') {
                            // Roll: screen X → → rotate Z+
                            const newRotZ = snapRot(gizmoDrag.startRotZ + (x - gizmoDrag.startScreenX) * ROT_SENS);
                            sceneManager!.setItemRotation(itemId, gizmoDrag.startRotX, gizmoDrag.startRotY, newRotZ);
                            send({
                                type: 'ITEM_TRANSFORM',
                                payload: {
                                    itemId,
                                    position: [gizmoDrag.startPosX, gizmoDrag.startPosY, gizmoDrag.startPosZ],
                                    rotationY: gizmoDrag.startRotY,
                                    rotation: [gizmoDrag.startRotX, gizmoDrag.startRotY, newRotZ],
                                    delta: [0, 0, 0],
                                    isDragging: true,
                                    wallSnapped: false,
                                    walls: [],
                                }
                            });

                        } else {
                            // ROT_Y or ROT_FREE: horizontal drag → yaw
                            const newRotY = snapRot(gizmoDrag.startRotY + (x - gizmoDrag.startScreenX) * ROT_SENS);
                            sceneManager!.setItemRotationY(itemId, newRotY);
                            send({
                                type: 'ITEM_TRANSFORM',
                                payload: {
                                    itemId,
                                    position: [gizmoDrag.startPosX, gizmoDrag.startPosY, gizmoDrag.startPosZ],
                                    rotationY: newRotY,
                                    rotation: [gizmoDrag.startRotX, newRotY, gizmoDrag.startRotZ],
                                    delta: [0, 0, 0],
                                    isDragging: true,
                                    wallSnapped: false,
                                    walls: [],
                                }
                            });
                        }
                    }

                    // ── STRUCTURE drag ────────────────────────────────────────────
                } else if (gizmoDrag.structureId) {
                    const structureId = gizmoDrag.structureId;
                    const axisM = gizmoDrag.axisMode;

                    if (gizmoDrag.mode === 'translate') {
                        let nx = gizmoDrag.startPosX;
                        let ny = gizmoDrag.startPosY;
                        let nz = gizmoDrag.startPosZ;
                        let wallSnapped = false;
                        let snappedRotY = gizmoDrag.startRotY;

                        if (axisM === 'Y') {
                            const pixelDelta = gizmoDrag.startScreenY - y;
                            ny = Math.max(0, gizmoDrag.startPosY + pixelDelta * ALT_SENS);
                        } else {
                            const wp = _worldFromScreen(x, y, gizmoDrag.startPosY, cam, canvasRect);
                            if (!wp) return;
                            const dxW = wp.x - gizmoDrag.startWorldX;
                            const dzW = wp.z - gizmoDrag.startWorldZ;
                            if (axisM === 'X') { nx = gizmoDrag.startPosX + dxW; }
                            else if (axisM === 'Z') { nz = gizmoDrag.startPosZ + dzW; }
                            else {
                                nx = gizmoDrag.startPosX + dxW;
                                nz = gizmoDrag.startPosZ + dzW;

                                // Apply wall snapping for structures
                                const group = sceneManager!.getStructures().get(structureId);
                                const sType = group?.userData?.structure_type;
                                const structuresToSnap = ['sunshade', 'staircase', 'step', 'beam', 'squarecolumn', 'circlecolumn', 'ramp', 'column', 'niche', 'partitionwall', 'flue', 'falseceiling', 'flooropening'];
                                if (sType && structuresToSnap.includes(sType)) {
                                    const nearby = sceneManager!.getNearbyWalls(nx, nz, WALL_SNAP_RADIUS);
                                    const snapResult = computeWallSnap(nx, nz, nearby, 0.5, {
                                        width: group?.userData?.width ?? 1000,
                                        depth: group?.userData?.depth ?? 1000,
                                        structureType: sType,
                                        isStructure: true,
                                        stairType: group?.userData?.stairType,
                                        stairFlights: group?.userData?.stairFlights,
                                        stairTurnDir: group?.userData?.stairTurnDir,
                                    }, (px, pz) => isPointInRoom(px, pz, sceneManager!.getAreas()));

                                    if (snapResult) {
                                        nx = snapResult.x;
                                        nz = snapResult.z;
                                        // computeWallSnap returns the store-ready rotation
                                        snappedRotY = snapResult.rotation;
                                        wallSnapped = true;
                                    }
                                }
                            }
                        }

                        const groupObj = sceneManager!.getStructures().get(structureId);
                        const sTypeObj = groupObj?.userData?.structure_type;
                        const isOnlyInner = ['falseceiling', 'flooropening'].includes(sTypeObj ?? '');
                        if (isOnlyInner) {
                            if (!isPointInRoom(nx, nz, sceneManager!.getAreas())) {
                                nx = gizmoDrag.startPosX;
                                nz = gizmoDrag.startPosZ;
                                wallSnapped = false;
                            }
                        }

                        sceneManager!.setStructurePosition(structureId, nx, ny, nz);
                        if (wallSnapped) sceneManager!.setStructureRotationY(structureId, -snappedRotY);

                        send({
                            type: 'STRUCTURE_TRANSFORM',
                            payload: {
                                structureId,
                                x: nx * 1000,
                                y: nz * 1000,
                                altitude: ny * 1000,
                                rotation: wallSnapped ? snappedRotY : gizmoDrag.startRotY,
                                rotation_full: [gizmoDrag.startRotX, wallSnapped ? snappedRotY : gizmoDrag.startRotY, gizmoDrag.startRotZ],
                                isDragging: true,
                            },
                        });

                    } else if (gizmoDrag.mode === 'rotate') {
                        if (axisM === 'ROT_X') {
                            const newRotX = snapRot(gizmoDrag.startRotX + (y - gizmoDrag.startScreenY) * ROT_SENS);
                            sceneManager!.setStructureRotation(structureId, newRotX, gizmoDrag.startRotY, gizmoDrag.startRotZ);
                            send({
                                type: 'STRUCTURE_TRANSFORM',
                                payload: {
                                    structureId,
                                    x: gizmoDrag.startPosX * 1000,
                                    y: gizmoDrag.startPosZ * 1000,
                                    altitude: gizmoDrag.startPosY * 1000,
                                    rotation: gizmoDrag.startRotY,
                                    rotation_full: [newRotX, gizmoDrag.startRotY, gizmoDrag.startRotZ],
                                    isDragging: true,
                                },
                            });
                        } else if (axisM === 'ROT_Z') {
                            const newRotZ = snapRot(gizmoDrag.startRotZ + (x - gizmoDrag.startScreenX) * ROT_SENS);
                            sceneManager!.setStructureRotation(structureId, gizmoDrag.startRotX, gizmoDrag.startRotY, newRotZ);
                            send({
                                type: 'STRUCTURE_TRANSFORM',
                                payload: {
                                    structureId,
                                    x: gizmoDrag.startPosX * 1000,
                                    y: gizmoDrag.startPosZ * 1000,
                                    altitude: gizmoDrag.startPosY * 1000,
                                    rotation: gizmoDrag.startRotY,
                                    rotation_full: [gizmoDrag.startRotX, gizmoDrag.startRotY, newRotZ],
                                    isDragging: true,
                                },
                            });
                        } else {
                            // ROT_Y or ROT_FREE
                            const newRotY = snapRot(gizmoDrag.startRotY + (x - gizmoDrag.startScreenX) * ROT_SENS);
                            sceneManager!.setStructureRotationY(structureId, newRotY);
                            send({
                                type: 'STRUCTURE_TRANSFORM',
                                payload: {
                                    structureId,
                                    x: gizmoDrag.startPosX * 1000,
                                    y: gizmoDrag.startPosZ * 1000,
                                    altitude: gizmoDrag.startPosY * 1000,
                                    rotation: newRotY,
                                    rotation_full: [gizmoDrag.startRotX, newRotY, gizmoDrag.startRotZ],
                                    isDragging: true,
                                },
                            });
                        }
                    }

                    // ── CUSTOM LIGHT drag ─────────────────────────────────────────
                } else if (gizmoDrag.customLightId) {
                    const lightId = gizmoDrag.customLightId;
                    const axisM = gizmoDrag.axisMode;

                    if (gizmoDrag.mode === 'translate') {
                        let nx = gizmoDrag.startPosX;
                        let ny = gizmoDrag.startPosY;
                        let nz = gizmoDrag.startPosZ;

                        if (axisM === 'Y') {
                            const pixelDelta = gizmoDrag.startScreenY - y;
                            ny = Math.max(0, gizmoDrag.startPosY + pixelDelta * ALT_SENS);
                        } else {
                            const wp = _worldFromScreen(x, y, gizmoDrag.startPosY, cam, canvasRect);
                            if (!wp) return;
                            const dxW = wp.x - gizmoDrag.startWorldX;
                            const dzW = wp.z - gizmoDrag.startWorldZ;
                            if (axisM === 'X') { nx = gizmoDrag.startPosX + dxW; }
                            else if (axisM === 'Z') { nz = gizmoDrag.startPosZ + dzW; }
                            else { nx = gizmoDrag.startPosX + dxW; nz = gizmoDrag.startPosZ + dzW; }
                        }

                        sceneManager!.setCustomLightPosition(lightId, nx, ny, nz);
                        send({
                            type: 'CUSTOM_LIGHT_TRANSFORM',
                            payload: {
                                lightId,
                                x: nx * 1000,
                                y: nz * 1000,
                                altitude: ny * 1000,
                                rotationY: gizmoDrag.startRotY,
                                isDragging: true,
                            },
                        });

                    } else if (gizmoDrag.mode === 'rotate') {
                        // Only rotate Y supported for lights via gizmo
                        const newRotY = snapRot(gizmoDrag.startRotY + (x - gizmoDrag.startScreenX) * ROT_SENS);
                        sceneManager!.setCustomLightRotationY(lightId, newRotY);
                        send({
                            type: 'CUSTOM_LIGHT_TRANSFORM',
                            payload: {
                                lightId,
                                x: gizmoDrag.startPosX * 1000,
                                y: gizmoDrag.startPosZ * 1000,
                                altitude: gizmoDrag.startPosY * 1000,
                                rotationY: newRotY,
                                isDragging: true,
                            },
                        });
                    }
                }
                return;
            }

            // ── Orbit drag (PERSPECTIVE — EDIT or RENDER) ─────────────────────
            if (camMgr.orbitEnabled && camMgr.orbit.isDragging && btns !== 0) {
                const dx = x - camMgr.orbit.lastX;
                const dy = y - camMgr.orbit.lastY;

                const isPan = (btns & 4) !== 0 || (btns & 2) !== 0 || ((btns & 1) !== 0 && payload.shiftKey);

                if (isPan) {
                    // True screen-space exact-match panning (like standard 3D editors)
                    const fovMult = Math.tan(THREE.MathUtils.degToRad((cam as any).fov / 2)) * 2;
                    const panScale = (camMgr.orbit.spherical.radius * fovMult) / Math.max(canvasRect.height, 1);

                    const right = new THREE.Vector3();
                    const up = new THREE.Vector3();
                    cam.getWorldDirection(up);
                    right.crossVectors(up, cam.up).normalize();
                    const camUp = new THREE.Vector3().crossVectors(right, up).normalize();
                    camMgr.orbit.target.addScaledVector(right, -dx * panScale);
                    camMgr.orbit.target.addScaledVector(camUp, dy * panScale);
                } else {
                    // Reduced orbit rotation sensitivity for smoother control
                    camMgr.orbit.spherical.theta -= dx * 0.003;
                    camMgr.orbit.spherical.phi -= dy * 0.003;
                    camMgr.orbit.spherical.phi = Math.max(0.05, Math.min(Math.PI - 0.05, camMgr.orbit.spherical.phi));
                }
                camMgr.orbit.lastX = x;
                camMgr.orbit.lastY = y;

                // ── Walk look drag ────────────────────────────────────────────────
            } else if (camMgr.walkEnabled && camMgr.walk.isDragging && btns !== 0) {
                const dx = x - camMgr.walk.lastX;
                const dy = y - camMgr.walk.lastY;
                camMgr.walk.yaw -= dx * 0.003;
                camMgr.walk.pitch -= dy * 0.003;
                camMgr.walk.pitch = Math.max(-Math.PI / 2.5, Math.min(Math.PI / 2.5, camMgr.walk.pitch));
                camMgr.walk.lastX = x;
                camMgr.walk.lastY = y;

                // ── Top view pan drag ─────────────────────────────────────────────
            } else if (camMgr.topEnabled && camMgr.top.isDragging && btns !== 0) {
                const dx = x - camMgr.top.lastX;
                const dy = y - camMgr.top.lastY;
                const topCam = camMgr.topCamera;
                const worldH = topCam.top - topCam.bottom;
                const panScaleX = worldH / canvasRect.height;
                const panScaleZ = worldH / canvasRect.height;
                topCam.position.x -= dx * panScaleX;
                topCam.position.z -= dy * panScaleZ;
                camMgr.top.target.x -= dx * panScaleX;
                camMgr.top.target.z -= dy * panScaleZ;
                camMgr.top.lastX = x;
                camMgr.top.lastY = y;

                // ── Hover raycast — EDIT mode, no button held ─────────────────────
            } else if (mode === 'EDIT' && btns === 0 && !matEditor?.isActive) {
                const now = performance.now();
                if (now - lastHoverMs > 50) {
                    lastHoverMs = now;
                    const hit = sceneManager?.raycast(x, y, canvasRect.left, canvasRect.top, canvasRect.width, canvasRect.height, cam!, activeEntityIds);
                    if (hit !== undefined) {
                        const newItemHover = hit.itemId ?? null;
                        if (newItemHover !== hoverItemId) {
                            hoverItemId = newItemHover;
                            sceneManager!.setItemHover(hoverItemId);
                        }

                        const newStructureHover = hit.structureId ?? null;
                        if (newStructureHover !== hoverStructureId) {
                            hoverStructureId = newStructureHover;
                            sceneManager!.setStructureHover(hoverStructureId);
                        }

                        const hw = hit.wallId, hf = hit.faceGroup, hh = hit.holeId;
                        const ha = hit.areaId ?? null, hFloor = hit.isFloor ?? null;
                        if (hw !== hoverHL.wallId || hf !== hoverHL.face || hh !== hoverHL.holeId || ha !== hoverHL.areaId || hFloor !== hoverHL.isFloor) {
                            hoverHL.wallId = hw; hoverHL.face = hf; hoverHL.holeId = hh;
                            hoverHL.areaId = ha; hoverHL.isFloor = hFloor;
                            sceneManager!.setHover(hw, hf, hh, ha, hFloor);
                        }
                    }
                }
            }

            // ── Placement ghost (always update when active) ───────────────────────────────
            if (placementMgr?.isActive() && cam) {
                placementMgr.setWallMeshes(sceneManager!.getInteractableMeshes());
                placementMgr.updatePosition(
                    x, y,
                    canvasRect.left, canvasRect.top,
                    canvasRect.width, canvasRect.height,
                    cam,
                    (wx, wz, r) => sceneManager!.getNearbyWalls(wx, wz, r),
                    (wx, wz) => isPointInRoom(wx, wz, sceneManager!.getAreas()),
                );
            }
            break;
        }

        case 'WHEEL': {
            if (camMgr.orbitEnabled) {
                // ✅ deltaMode-aware zoom: trackpads use DOM_DELTA_PIXEL (0) with small values,
                // mice use DOM_DELTA_LINE (1) with values ~3, DOM_DELTA_PAGE (2) is rare.
                // Normalise so both feel equally smooth.
                const deltaMode = (payload as any).deltaMode ?? 0;
                const rawDelta = payload.deltaY ?? 0;
                const normDelta = deltaMode === 1 ? rawDelta * 30   // line-based mouse
                    : deltaMode === 2 ? rawDelta * 300  // page-based (rare)
                        : rawDelta;                          // pixel-based trackpad

                // Exponential zoom: small steps near the target, larger steps further away.
                // Clamped to [0.01, 0.15] per-event to prevent lurch from big deltaY bursts.
                const zoomFactor = THREE.MathUtils.clamp(normDelta * 0.001, -0.15, 0.15);
                camMgr.orbit.spherical.radius = THREE.MathUtils.clamp(
                    camMgr.orbit.spherical.radius * (1 + zoomFactor),
                    1, 100,
                );
            } else if (camMgr.topEnabled) {
                // Top view zoom (ortho frustum scale) — same deltaMode normalisation
                const deltaMode = (payload as any).deltaMode ?? 0;
                const rawDelta = payload.deltaY ?? 0;
                const normDelta = deltaMode === 1 ? rawDelta * 30 : deltaMode === 2 ? rawDelta * 300 : rawDelta;
                const zoomFactor = THREE.MathUtils.clamp(normDelta * 0.001, -0.15, 0.15);
                const topCam = camMgr.topCamera;
                const h = THREE.MathUtils.clamp(topCam.top * (1 + zoomFactor), 1, 200);
                const aspect = (canvasRect.width / canvasRect.height) || 1;
                topCam.top = h;
                topCam.bottom = -h;
                topCam.left = -h * aspect;
                topCam.right = h * aspect;
                topCam.updateProjectionMatrix();
            }
            break;
        }

        case 'CLICK': {
            // Skip click selection when material editor is active
            if (matEditor?.isActive) break;
            // ── Placement commit: ghost click → sceneStore via PLACEMENT_RESULT ────────
            if (placementMgr?.isActive()) {
                const result = placementMgr.getResult();
                if (result) send({ type: 'PLACEMENT_RESULT', payload: result });
                // Ghost stays visible — user can keep placing until Escape / tool change
                return;
            }

            if (mode === 'EDIT' || mode === 'RENDER') {
                const x = payload.x ?? 0, y = payload.y ?? 0;

                const hit = sceneManager!.raycast(x, y, canvasRect.left, canvasRect.top, canvasRect.width, canvasRect.height, cam!, mode === 'EDIT' ? activeEntityIds : null);
                const ctrlKey = payload.ctrlKey ?? false;

                // ── Selection Logic ─────────────────────────────────────────────
                if (mode === 'RENDER' && !hit.customLightId) {
                    if (selectCustomLightId) {
                        selectCustomLightId = null;
                        sceneManager!.setCustomLightSelected(null);
                        send({ type: 'CLEAR_SELECTION', payload: {} });
                    }
                    return;
                }

                if (!hit.itemId && !hit.structureId && !hit.areaId && !hit.wallId && !hit.holeId && !hit.customLightId) {
                    selectItemId = null;
                    selectStructureId = null;
                    if (selectCustomLightId) { sceneManager!.setCustomLightSelected(null); selectCustomLightId = null; }
                    sceneManager!.setItemSelected(null);
                    sceneManager!.setStructureSelected(null);
                    sceneManager!.setSelected(null, null, null, false);
                    selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
                    selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
                    send({ type: 'CLEAR_SELECTION', payload: {} });
                } else if (hit.itemId) {
                    if (selectStructureId) { sceneManager!.setStructureSelected(null); selectStructureId = null; }
                    if (selectCustomLightId) { sceneManager!.setCustomLightSelected(null); selectCustomLightId = null; }
                    selectItemId = hit.itemId;
                    sceneManager!.setItemSelected(selectItemId);
                    sceneManager!.setSelected(null, null, null, false);
                    selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
                    selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
                    send({ type: 'SELECT_ENTITY', payload: { id: hit.itemId, type: 'item' } });
                } else if (hit.structureId) {
                    if (selectItemId) { sceneManager!.setItemSelected(null); selectItemId = null; }
                    if (selectCustomLightId) { sceneManager!.setCustomLightSelected(null); selectCustomLightId = null; }
                    selectStructureId = hit.structureId;
                    sceneManager!.setStructureSelected(selectStructureId);
                    sceneManager!.setSelected(null, null, null, false);
                    selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
                    selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
                    send({ type: 'SELECT_ENTITY', payload: { id: hit.structureId, type: 'structure' } });
                } else if (hit.customLightId) {
                    if (selectItemId) { sceneManager!.setItemSelected(null); selectItemId = null; }
                    if (selectStructureId) { sceneManager!.setStructureSelected(null); selectStructureId = null; }
                    selectCustomLightId = hit.customLightId;
                    sceneManager!.setCustomLightSelected(selectCustomLightId);
                    sceneManager!.setSelected(null, null, null, false);
                    selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
                    selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
                    send({ type: 'SELECT_ENTITY', payload: { id: hit.customLightId, type: 'customLight' } });
                } else if (hit.areaId) {
                    if (selectItemId) { sceneManager!.setItemSelected(null); selectItemId = null; }
                    if (selectStructureId) { sceneManager!.setStructureSelected(null); selectStructureId = null; }
                    const full = ctrlKey;
                    sceneManager!.setSelected(null, null, null, true, hit.areaId, hit.isFloor);
                    selectHL.wallId = null; selectHL.face = null; selectHL.full = full;
                    selectHL.holeId = null; selectHL.areaId = hit.areaId; selectHL.isFloor = hit.isFloor;
                    send({ type: 'SELECT_ENTITY', payload: { id: hit.areaId, type: hit.isFloor ? 'area' : 'ceiling' } });
                } else if (hit.holeId) {
                    if (selectItemId) { sceneManager!.setItemSelected(null); selectItemId = null; }
                    if (selectStructureId) { sceneManager!.setStructureSelected(null); selectStructureId = null; }
                    sceneManager!.setSelected(null, null, hit.holeId, false);
                    selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
                    selectHL.holeId = hit.holeId; selectHL.areaId = null; selectHL.isFloor = null;
                    send({ type: 'SELECT_ENTITY', payload: { id: hit.holeId, type: 'hole' } });
                } else if (hit.wallId) {
                    if (selectItemId) { sceneManager!.setItemSelected(null); selectItemId = null; }
                    if (selectStructureId) { sceneManager!.setStructureSelected(null); selectStructureId = null; }
                    if (selectCustomLightId) { sceneManager!.setCustomLightSelected(null); selectCustomLightId = null; }
                    const full = ctrlKey;
                    sceneManager!.setSelected(hit.wallId, hit.faceGroup, null, full);
                    selectHL.wallId = hit.wallId; selectHL.face = hit.faceGroup; selectHL.full = full;
                    selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
                    send({ type: 'SELECT_ENTITY', payload: { id: hit.wallId, type: 'line', faceIndex: hit.faceGroup ?? undefined } });
                }

                if (hit.point) {
                    const proj = hit.point.clone().project(cam!);
                    const screenX = ((proj.x + 1) / 2) * canvasRect.width + canvasRect.left;
                    const screenY = ((-proj.y + 1) / 2) * canvasRect.height + canvasRect.top;
                    send({
                        type: 'RAYCAST_HIT',
                        payload: {
                            wallId: mode === 'RENDER' ? null : hit.wallId,
                            holeId: mode === 'RENDER' ? null : hit.holeId,
                            itemId: mode === 'RENDER' ? null : hit.itemId,
                            structureId: mode === 'RENDER' ? null : (hit.structureId ?? null),
                            areaId: mode === 'RENDER' ? undefined : (hit.areaId ?? undefined),
                            isFloor: mode === 'RENDER' ? undefined : (hit.isFloor ?? undefined),
                            customLightId: hit.customLightId ?? null,
                            point: [hit.point.x, hit.point.y, hit.point.z],
                            faceNormal: hit.faceNormal ? [hit.faceNormal.x, hit.faceNormal.y, hit.faceNormal.z] : null,
                            faceGroup: hit.faceGroup ?? undefined,
                            screenX, screenY, ctrlKey, shiftKey: payload.shiftKey ?? false, isClick: true,
                        },
                    });
                }
            }
            break;
        }

        case 'CONTEXT_MENU': {
            // Cancel placement on right-click
            if (placementMgr?.isActive()) {
                placementMgr.cancel();
                break;
            }
            if (mode === 'EDIT') {
                if (hoverItemId) { sceneManager!.setItemHover(null); hoverItemId = null; }
                if (hoverHL.wallId || hoverHL.areaId) { sceneManager!.setHover(null, null, null, null, null); hoverHL.wallId = null; }
            }
            break;
        }

        case 'KEY_DOWN': {
            const key = payload.key ?? '';
            camMgr.walk.keys.add(key.toLowerCase());

            // Rotate placement ghost with R key (15° CW per press)
            if ((key === 'r' || key === 'R') && placementMgr?.isActive()) {
                placementMgr.rotate(Math.PI / 12);
            }

            // Rotate selected item/structure with R key (10° CW per press)
            if ((key === 'r' || key === 'R') && !placementMgr?.isActive() && mode === 'EDIT') {
                if (selectItemId) {
                    const lod = sceneManager!.getItems().get(selectItemId);
                    if (lod) {
                        lod.rotation.y += Math.PI / 18; // 10 degrees
                        send({
                            type: 'ITEM_TRANSFORM',
                            payload: {
                                itemId: selectItemId,
                                position: [lod.position.x, lod.position.y, lod.position.z],
                                rotationY: lod.rotation.y,
                                rotation: [lod.rotation.x, lod.rotation.y, lod.rotation.z],
                                delta: [0, 0, 0],
                                isDragging: false,
                                wallSnapped: false,
                                walls: [],
                            }
                        });
                    }
                } else if (selectStructureId) {
                    const group = sceneManager!.getStructures().get(selectStructureId);
                    if (group) {
                        group.rotation.y += Math.PI / 18;
                        send({
                            type: 'STRUCTURE_TRANSFORM',
                            payload: {
                                structureId: selectStructureId,
                                x: group.position.x * 1000,
                                y: group.position.z * 1000,
                                altitude: group.position.y * 1000,
                                rotation: group.rotation.y,
                                rotation_full: [group.rotation.x, group.rotation.y, group.rotation.z],
                                isDragging: false,
                            }
                        });
                    }
                } else if (selectGroupId) {
                    const deltaRot = Math.PI / 18; // 10 degrees CW
                    const cx = selectGroupX / 1000;
                    const cy = selectGroupAltitude / 1000;
                    const cz = selectGroupY / 1000;
                    for (const child of selectGroupChildren) {
                        if (child.type === 'item') {
                            const lod = sceneManager!.getItems().get(child.id);
                            const pos3 = sceneManager!.getItemWorldPos(child.id);
                            if (lod && pos3) {
                                const pos = new THREE.Vector3(pos3.x, pos3.y, pos3.z);
                                pos.sub(new THREE.Vector3(cx, cy, cz));
                                pos.applyAxisAngle(new THREE.Vector3(0, 1, 0), deltaRot);
                                pos.add(new THREE.Vector3(cx, cy, cz));
                                sceneManager!.setItemPosition(child.id, pos.x, pos.y, pos.z);
                                sceneManager!.setItemRotationY(child.id, lod.rotation.y + deltaRot);
                            }
                        } else if (child.type === 'structure') {
                            const sObj = sceneManager!.getStructures().get(child.id);
                            const pos3 = sceneManager!.getStructureWorldPos(child.id);
                            if (sObj && pos3) {
                                const pos = new THREE.Vector3(pos3.x, pos3.y, pos3.z);
                                pos.sub(new THREE.Vector3(cx, cy, cz));
                                pos.applyAxisAngle(new THREE.Vector3(0, 1, 0), deltaRot);
                                pos.add(new THREE.Vector3(cx, cy, cz));
                                sceneManager!.setStructurePosition(child.id, pos.x, pos.y, pos.z);
                                sceneManager!.setStructureRotationY(child.id, sObj.rotation.y + deltaRot);
                            }
                        }
                    }
                    selectGroupRotation += deltaRot;
                    send({
                        type: 'GROUP_TRANSFORM',
                        payload: {
                            groupId: selectGroupId,
                            x: selectGroupX,
                            y: selectGroupY,
                            altitude: selectGroupAltitude,
                            rotation: selectGroupRotation, // already negated
                            isDragging: false,
                        }
                    });
                }
            }

            // Nudge selected item/structure with Arrow Keys (1 inch / 25.4mm)
            if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key) && mode === 'EDIT' && !placementMgr?.isActive()) {
                const nudgeDist = 0.0254; // 1 inch in meters
                let dx = 0, dz = 0;
                if (key === 'ArrowUp') dz = -nudgeDist;
                if (key === 'ArrowDown') dz = nudgeDist;
                if (key === 'ArrowLeft') dx = -nudgeDist;
                if (key === 'ArrowRight') dx = nudgeDist;

                if (selectItemId) {
                    const lod = sceneManager!.getItems().get(selectItemId);
                    if (lod) {
                        lod.position.x += dx;
                        lod.position.z += dz;
                        send({
                            type: 'ITEM_TRANSFORM',
                            payload: {
                                itemId: selectItemId,
                                position: [lod.position.x, lod.position.y, lod.position.z],
                                rotationY: lod.rotation.y,
                                rotation: [lod.rotation.x, lod.rotation.y, lod.rotation.z],
                                delta: [0, 0, 0],
                                isDragging: false,
                                wallSnapped: false,
                                walls: [],
                            }
                        });
                    }
                } else if (selectStructureId) {
                    const group = sceneManager!.getStructures().get(selectStructureId);
                    if (group) {
                        group.position.x += dx;
                        group.position.z += dz;
                        send({
                            type: 'STRUCTURE_TRANSFORM',
                            payload: {
                                structureId: selectStructureId,
                                x: group.position.x * 1000,
                                y: group.position.z * 1000,
                                altitude: group.position.y * 1000,
                                rotation: group.rotation.y,
                                rotation_full: [group.rotation.x, group.rotation.y, group.rotation.z],
                                isDragging: false,
                            }
                        });
                    }
                } else if (selectGroupId) {
                    for (const child of selectGroupChildren) {
                        if (child.type === 'item') {
                            const lod = sceneManager!.getItems().get(child.id);
                            if (lod) {
                                lod.position.x += dx;
                                lod.position.z += dz;
                            }
                        } else if (child.type === 'structure') {
                            const sObj = sceneManager!.getStructures().get(child.id);
                            if (sObj) {
                                sObj.position.x += dx;
                                sObj.position.z += dz;
                            }
                        }
                    }
                    selectGroupX += dx * 1000;
                    selectGroupY += dz * 1000;
                    send({
                        type: 'GROUP_TRANSFORM',
                        payload: {
                            groupId: selectGroupId,
                            x: selectGroupX,
                            y: selectGroupY,
                            altitude: selectGroupAltitude,
                            rotation: selectGroupRotation, // already negated
                            isDragging: false,
                        }
                    });
                }
            }

            if (key === 'Escape') {
                if (matEditor?.isActive) {
                    handleExitMaterialEditor();
                    break;

                } else if (mode === 'EDIT') {
                    // Cancel placement first if active
                    if (placementMgr?.isActive()) {
                        placementMgr.cancel();
                        // Main thread detects previewItem/tool reset and sends PLACEMENT_MODE null
                        break;
                    }
                    selectItemId = null;
                    selectGroupId = null;
                    sceneManager!.setItemSelected(null);
                    sceneManager!.setSelected(null, null, null, false);
                    selectHL.wallId = null; selectHL.face = null; selectHL.full = false;
                    selectHL.holeId = null; selectHL.areaId = null; selectHL.isFloor = null;
                    send({ type: 'CLEAR_SELECTION', payload: {} });
                }

            }
            break;
        }

        case 'KEY_UP': {
            camMgr.walk.keys.delete((payload.key ?? '').toLowerCase());
            break;
        }

        default: break;
    }
}

// ── MATERIAL EDITOR HANDLERS ─────────────────────────────────────────────────

/** Monotonic counter to discard stale async ENTER completions. */
let _matEditorSeq = 0;

async function handleEnterMaterialEditor(payload: EnterMaterialEditorPayload): Promise<void> {
    if (!matEditor || !sceneManager || !camMgr) return;
    const seq = ++_matEditorSeq;

    // Pause the render loop immediately so the full scene is never painted
    // at full-viewport while we set up the isolated material editor view.
    running = false;

    try {
        let target: MaterialEditorTarget;

        if (payload.entityType === 'hole') {
            const group = sceneManager.findHoleGroup(payload.entityId);
            if (!group) throw new Error(`Hole ${payload.entityId} not found in scene`);
            const ud = group.userData;
            if (!ud.glbUrl) throw new Error(`Hole ${payload.entityId} has no glbUrl`);
            target = {
                entityId: payload.entityId,
                entityType: 'hole',
                glbUrl: ud.glbUrl,
                width: ud.holeWidth,
                height: ud.holeHeight,
                depth: ud.holeThickness,
            };
        } else if (payload.entityType === 'structure') {
            const group = sceneManager.getStructures().get(payload.entityId);
            if (!group) throw new Error(`Structure ${payload.entityId} not found`);
            target = {
                entityId: payload.entityId,
                entityType: 'structure',
                glbUrl: '',
                structureGroup: group,
                width: 0,
                height: 0,
                depth: 0,
            };
        } else {
            const lod = sceneManager.getItems().get(payload.entityId);
            if (!lod) throw new Error(`Item ${payload.entityId} not found`);
            const ud = lod.userData;
            if (!ud.glbUrl) throw new Error(`Item ${payload.entityId} has no glbUrl`);
            target = {
                entityId: payload.entityId,
                entityType: 'item',
                glbUrl: ud.glbUrl,
                width: ud.itemWidth,
                height: ud.itemHeight,
                depth: ud.itemDepth,
            };
        }

        const masterMaterials = await matEditor.enter(target, sceneManager.scene, camMgr);
        // If another ENTER or EXIT bumped the sequence, drop this stale result
        if (seq !== _matEditorSeq) return;

        // Apply previously-saved material overrides to the edit clone so that
        // the user sees their existing textures/colors when re-opening the editor.
        // For structures this is already handled (clone is from the live scene group
        // which has textures applied). For items/holes the clone comes from the bare
        // GLB cache, so we need to apply the stored overrides explicitly.
        if (payload.entityType !== 'structure') {
            const savedMaterials = (payload.entityType === 'hole')
                ? sceneManager.findHoleGroup(payload.entityId)?.userData?.materials
                : sceneManager.getItems().get(payload.entityId)?.userData?.materials;
            if (savedMaterials && Object.keys(savedMaterials).length > 0 && matEditor.editClone) {
                await applyItemMaterialOverrides(matEditor.editClone, savedMaterials);
            }
        }

        // Scene is now set up (old objects hidden, clone visible) — resume rendering.
        running = true;
        if (!loopRunning) { loopRunning = true; _loop(performance.now()); }

        send({ type: 'MATERIAL_EDITOR_READY', payload: { masterMaterials } });
    } catch (err: any) {
        if (seq !== _matEditorSeq) return;
        // Resume rendering so the scene doesn't stay frozen on error
        running = true;
        if (!loopRunning) { loopRunning = true; _loop(performance.now()); }
        send({ type: 'ERROR', payload: { message: err.message, context: 'handleEnterMaterialEditor' } });
    }
}

async function handleMaterialOverride(payload: MaterialOverridePayload): Promise<void> {
    if (!matEditor?.isActive) return;
    await matEditor.applyOverride(payload.meshName, payload.override);
}

async function handleCommitMaterialEdit(payload: CommitMaterialEditPayload): Promise<void> {
    if (!matEditor?.isActive || !sceneManager || !camMgr) return;

    console.log('[render.worker] COMMIT_MATERIAL_EDIT', payload.entityId, payload.entityType,
        'override keys:', Object.keys(payload.overrides),
        'sample:', JSON.stringify(Object.values(payload.overrides)[0])?.slice(0, 200));

    try {
        if (payload.entityType === 'hole') {
            const realModel = sceneManager.findHoleGroup(payload.entityId);
            await matEditor.commit(payload.overrides, realModel, sceneManager.scene, camMgr);
        } else if (payload.entityType === 'structure') {
            const realModel = sceneManager.getStructures().get(payload.entityId) ?? null;
            await matEditor.commit(payload.overrides, realModel, sceneManager.scene, camMgr);
        } else {
            // Items: apply overrides to ALL LOD geometry levels, not just levels[0].
            // levels[1] (LOD1) is visible at medium distance — if overrides are only
            // applied to levels[0], the change disappears as the camera pulls back.
            const lod = sceneManager.getItems().get(payload.entityId);
            if (lod) {
                for (const level of lod.levels) {
                    const obj = level.object;
                    if (!obj) continue;
                    // Detect GLB mesh levels (skip proxy BoxGeometry and hide Object3D)
                    let hasMesh = (obj as THREE.Mesh).isMesh;
                    if (!hasMesh) obj.traverse((c: THREE.Object3D) => { if ((c as THREE.Mesh).isMesh) hasMesh = true; });
                    if (!hasMesh) continue;
                    if ((obj as THREE.Mesh).isMesh &&
                        (obj as THREE.Mesh).geometry?.type === 'BoxGeometry') continue;
                    await applyItemMaterialOverrides(obj, payload.overrides);
                }
            }
            // commit with null realModel — we already applied; just need _cleanup
            await matEditor.commit(payload.overrides, null, sceneManager.scene, camMgr);
        }
    } catch (err) {
        console.error('[render.worker] commitMaterialEdit failed:', err);
        // Still clean up even if commit failed
        if (matEditor?.isActive) {
            matEditor.exit(sceneManager.scene, camMgr);
        }
    }
    send({ type: 'MATERIAL_EDITOR_CLOSED', payload: {} });
}

function handleExitMaterialEditor(): void {
    // Bump sequence to invalidate any in-flight ENTER
    ++_matEditorSeq;
    if (!matEditor?.isActive || !sceneManager || !camMgr) return;
    try {
        matEditor.exit(sceneManager.scene, camMgr);
    } catch (err) {
        console.error('[render.worker] exitMaterialEditor failed:', err);
    }
    send({ type: 'MATERIAL_EDITOR_CLOSED', payload: {} });
}

// ── CAMERA STUDIO (Video Render) ─────────────────────────────────────────────

function handleEnterCameraStudio(): void {
    if (!camMgr || !renderer) return;
    cameraStudioMode = true;

    // Ensure render loop is running (may be stopped if 3D panel was hidden)
    running = true;
    if (!loopRunning) {
        loopRunning = true;
        _loop(performance.now());
    }

    // Switch lighting to RENDER mode so the live preview has proper illumination
    if (lightingManager) {
        lightingManager.update({ mode: 'RENDER' });
    }
}

function handleExitCameraStudio2(): void {
    if (!camMgr) return;
    cameraStudioMode = false;
    _csPos = null;
    _csLookAt = null;
    _csFov = null;

    // Restore lighting to EDIT mode
    if (lightingManager) {
        lightingManager.update({ mode: 'EDIT' });
    }
}

function handleCameraStudioUpdate(payload: CameraStudioUpdatePayload): void {
    if (!camMgr || !renderer || !sceneManager || !lightingManager) return;

    // Cache state so the render loop can re-apply it every frame
    _csPos = payload.position;
    _csLookAt = payload.lookAt;
    _csFov = payload.fov;

    // Ensure cameraStudioMode is active (safety net if ENTER message was missed)
    cameraStudioMode = true;

    const cam = camMgr.activeCamera as THREE.PerspectiveCamera;
    cam.position.set(payload.position[0], payload.position[1], payload.position[2]);
    cam.lookAt(payload.lookAt[0], payload.lookAt[1], payload.lookAt[2]);
    if (cam.fov !== payload.fov) {
        cam.fov = payload.fov;
    }
    cam.updateProjectionMatrix();
}

function handleSelectionUpdate(payload: SelectionUpdatePayload): void {
    if (!sceneManager) return;

    // Clear legacy single select items/structures/etc
    selectItemId = null;
    selectStructureId = null;
    if (selectCustomLightId) {
        sceneManager.setCustomLightSelected(null);
        selectCustomLightId = null;
    }

    // Clear group selection variables
    selectGroupId = null;
    selectGroupX = 0;
    selectGroupY = 0;
    selectGroupAltitude = 0;
    selectGroupRotation = 0;
    selectGroupChildren = [];
    selectGroupChildItems.clear();
    selectGroupChildStructures.clear();

    // Reset HL outlines
    selectHL.wallId = null;
    selectHL.face = null;
    selectHL.full = false;
    selectHL.holeId = null;
    selectHL.areaId = null;
    selectHL.isFloor = null;

    // Reset managers selected states
    sceneManager.setItemSelected(null);
    sceneManager.setStructureSelected(null);
    sceneManager.setSelected(null, null, null, false);

    const itemIds: string[] = [];
    const structureIds: string[] = [];

    payload.highlightEntities.forEach(ent => {
        if (ent.type === 'item') {
            itemIds.push(ent.id);
        } else if (ent.type === 'structure') {
            structureIds.push(ent.id);
        } else if (ent.type === 'customLight') {
            selectCustomLightId = ent.id;
            sceneManager!.setCustomLightSelected(ent.id);
        } else if (ent.type === 'wall' || ent.type === 'line' || ent.type === 'face') {
            selectHL.wallId = ent.id;
            sceneManager!.setSelected(ent.id, null, null, true);
        } else if (ent.type === 'hole') {
            selectHL.holeId = ent.id;
            sceneManager!.setSelected(null, null, ent.id, false);
        } else if (ent.type === 'area' || ent.type === 'floor' || ent.type === 'ceiling') {
            const isFloor = ent.type !== 'ceiling';
            selectHL.areaId = ent.id;
            selectHL.isFloor = isFloor;
            sceneManager!.setSelected(null, null, null, false, ent.id, isFloor);
        }
    });

    sceneManager.setItemsSelected(itemIds);
    sceneManager.setStructuresSelected(structureIds);

    if (itemIds.length === 1) {
        selectItemId = itemIds[0];
        const lod = sceneManager.getItems().get(selectItemId);
        if (lod) {
            send({
                type: 'ITEM_TRANSFORM',
                payload: {
                    itemId: selectItemId,
                    position: [lod.position.x, lod.position.y, lod.position.z],
                    rotationY: lod.rotation.y,
                    rotation: [lod.rotation.x, lod.rotation.y, lod.rotation.z],
                    isDragging: true,
                    wallSnapped: false,
                    walls: []
                }
            });
        }
    }
    if (structureIds.length === 1) {
        selectStructureId = structureIds[0];
        const group = sceneManager.getStructures().get(selectStructureId);
        if (group) {
            send({
                type: 'STRUCTURE_TRANSFORM',
                payload: {
                    structureId: selectStructureId,
                    x: group.position.x * 1000,
                    y: group.position.z * 1000,
                    altitude: group.position.y * 1000,
                    rotation: group.rotation.y,
                    rotation_full: [group.rotation.x, group.rotation.y, group.rotation.z],
                    isDragging: true
                }
            });
        }
    }

    if (payload.selectedType === 'group' && payload.selectedId) {
        selectGroupId = payload.selectedId;
        selectGroupX = payload.groupX ?? 0;
        selectGroupY = payload.groupY ?? 0;
        selectGroupAltitude = payload.groupAltitude ?? 0;
        selectGroupRotation = payload.groupRotation ?? 0;
        selectGroupChildren = payload.groupChildren ?? [];
        selectGroupChildren.forEach(child => {
            if (child.type === 'item') {
                selectGroupChildItems.add(child.id);
            } else if (child.type === 'structure') {
                selectGroupChildStructures.add(child.id);
            }
        });
        currentGroupPosX = selectGroupX / 1000;
        currentGroupPosY = selectGroupAltitude / 1000;
        currentGroupPosZ = selectGroupY / 1000;
        currentGroupRotY = -selectGroupRotation;
        send({
            type: 'GROUP_TRANSFORM',
            payload: {
                groupId: selectGroupId,
                x: selectGroupX,
                y: selectGroupY,
                altitude: selectGroupAltitude,
                rotation: selectGroupRotation,
                isDragging: true
            }
        });
    }
}

// ── Message router ─────────────────────────────────────────────────────────────

self.onmessage = (e: MessageEvent<WorkerInMessage>) => {
    const msg = e.data;
    switch (msg.type) {
        case 'INIT': handleInit(msg.payload as InitPayload); break;
        case 'SCENE_UPDATE': handleSceneUpdate(msg.payload as SceneUpdatePayload); break;
        case 'CAMERA_UPDATE': handleCameraUpdate(msg.payload as CameraUpdatePayload); break;
        case 'LIGHTING_UPDATE': handleLightingUpdate(msg.payload as LightingUpdatePayload); break;
        case 'RENDER_CONTROL': handleRenderControl(msg.payload as RenderControlPayload); break;
        case 'INPUT_EVENT': handleInput(msg.payload as InputEventPayload); break;
        // ── Placement ────────────────────────────────────────────────────────
        case 'PLACEMENT_MODE': handlePlacementMode(msg.payload as PlacementModePayload); break;
        case 'PLACEMENT_MOVE': {
            if (placementMgr?.isActive() && camMgr && sceneManager) {
                const p = msg.payload as PlacementMovePayload;
                const cam = camMgr.activeCamera;
                placementMgr.setWallMeshes(sceneManager.getInteractableMeshes());
                placementMgr.updatePosition(
                    p.x, p.y, p.canvasLeft, p.canvasTop, p.canvasWidth, p.canvasHeight,
                    cam, (wx, wz, r) => sceneManager!.getNearbyWalls(wx, wz, r),
                    (wx, wz) => isPointInRoom(wx, wz, sceneManager!.getAreas()),
                );
            }
            break;
        }
        case 'PLACEMENT_ROTATE': placementMgr?.rotate((msg.payload as { deltaRad: number }).deltaRad); break;
        case 'PLACEMENT_COMMIT': {
            if (placementMgr?.isActive()) {
                const result = placementMgr.getResult();
                if (result) send({ type: 'PLACEMENT_RESULT', payload: result });
            }
            break;
        }
        case 'PLACEMENT_CANCEL': placementMgr?.cancel(); break;
        case 'ENTER_MATERIAL_EDITOR': handleEnterMaterialEditor(msg.payload as EnterMaterialEditorPayload); break;
        case 'MATERIAL_OVERRIDE': handleMaterialOverride(msg.payload as MaterialOverridePayload); break;
        case 'COMMIT_MATERIAL_EDIT': handleCommitMaterialEdit(msg.payload as CommitMaterialEditPayload); break;
        case 'EXIT_MATERIAL_EDITOR': handleExitMaterialEditor(); break;
        case 'HIGHLIGHT_MESH': if (matEditor?.isActive) matEditor.highlightMesh((msg.payload as any).meshName); break;
        // ── Camera Studio (Video Render) ─────────────────────────────────
        case 'ENTER_CAMERA_STUDIO': handleEnterCameraStudio(); break;
        case 'EXIT_CAMERA_STUDIO': handleExitCameraStudio2(); break;
        case 'CAMERA_STUDIO_UPDATE': handleCameraStudioUpdate(msg.payload as CameraStudioUpdatePayload); break;
        case 'SELECTION_UPDATE': handleSelectionUpdate(msg.payload as SelectionUpdatePayload); break;
        default: break;
    }
};
