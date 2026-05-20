/**
 * CameraManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Production-grade camera architecture for the render worker.
 *
 * CORE PRINCIPLE: Mode ≠ Camera
 *   Mode     = Interaction behavior (EDIT / WALK / RENDER)
 *   CameraType = View configuration (PERSPECTIVE / WALK / TOP)
 *
 * MODE → DEFAULT CAMERA MAPPING:
 *   EDIT   → PERSPECTIVE  (orbit controls only)
 *   WALK   → WALK         (FPS controls only, Y locked to 1.6m)
 *   RENDER → last selected (PERSPECTIVE / WALK / TOP)
 */

import * as THREE from 'three';
import type { InteractionMode3D, CameraType } from './protocol';

// ── Camera default configs ────────────────────────────────────────────────────

export const CAMERA_DEFAULTS = {
    PERSPECTIVE: {
        fov: 50,
        near: 0.1,
        far: 500,
        position: new THREE.Vector3(7, 5, 7),
        target: new THREE.Vector3(0, 0, 0),
    },
    WALK: {
        fov: 65,
        near: 0.05,
        far: 500,
        position: new THREE.Vector3(0, 1.981, 5),
        target: new THREE.Vector3(0, 1.981, 0),
    },
    TOP: {
        // Orthographic — zoom measured as "world units visible half-height"
        zoom: 10,
        near: 0.1,
        far: 500,
        position: new THREE.Vector3(0, 50, 0),
        target: new THREE.Vector3(0, 0, 0),
    },
} as const;

const LERP_SPEED = 8; // higher = faster transition
const LERP_EPSILON = 0.001;

// ── CameraManager ─────────────────────────────────────────────────────────────

export class CameraManager {
    // The active camera reference used by the render loop
    activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera;

    // THREE camera instances (created once, reused)
    private _perspCam: THREE.PerspectiveCamera;
    private _walkCam: THREE.PerspectiveCamera;
    private _topCam: THREE.OrthographicCamera;

    // Current mode and camera type
    private _mode: InteractionMode3D = 'EDIT';
    private _cameraType: CameraType = 'PERSPECTIVE';

    // The render camera type chosen in RENDER mode (persists across non-render modes)
    private _renderCameraType: CameraType = 'PERSPECTIVE';

    // Orbit state (for PERSPECTIVE camera)
    readonly orbit = {
        spherical: new THREE.Spherical(14, Math.PI / 4, Math.PI / 4),
        target: new THREE.Vector3(0, 0, 0),
        isDragging: false,
        dragButton: -1,
        lastX: 0,
        lastY: 0,
    };

    // Walk state (for WALK camera)
    readonly walk = {
        yaw: 0,
        pitch: 0,
        isDragging: false,
        lastX: 0,
        lastY: 0,
        keys: new Set<string>(),
    };

    // Top view state (pan only, no rotation)
    readonly top = {
        target: new THREE.Vector3(0, 0, 0),
        isDragging: false,
        lastX: 0,
        lastY: 0,
    };

    // Lerp targets for smooth position transitions
    private _lerpPos = new THREE.Vector3();
    private _isLerping = false;

    // Walkthrough eye height (dynamic)
    private _walkEyeHeight = 1.6;

    // Canvas size for frustum calculations
    private _width = 1;
    private _height = 1;

    constructor(width: number, height: number) {
        this._width = width;
        this._height = height;
        const aspect = width / height;

        // Perspective camera (orbit)
        this._perspCam = new THREE.PerspectiveCamera(
            CAMERA_DEFAULTS.PERSPECTIVE.fov,
            aspect,
            CAMERA_DEFAULTS.PERSPECTIVE.near,
            CAMERA_DEFAULTS.PERSPECTIVE.far,
        );
        this._perspCam.position.copy(CAMERA_DEFAULTS.PERSPECTIVE.position);
        this._perspCam.lookAt(CAMERA_DEFAULTS.PERSPECTIVE.target);

        // Walk camera (FPS)
        this._walkCam = new THREE.PerspectiveCamera(
            CAMERA_DEFAULTS.WALK.fov,
            aspect,
            CAMERA_DEFAULTS.WALK.near,
            CAMERA_DEFAULTS.WALK.far,
        );
        this._walkCam.position.copy(CAMERA_DEFAULTS.WALK.position);
        this._walkCam.lookAt(CAMERA_DEFAULTS.WALK.target);
        
        // Initial setup for walk height
        this._walkEyeHeight = CAMERA_DEFAULTS.WALK.position.y;

        // Top camera (orthographic, looking straight down)
        const zoom = CAMERA_DEFAULTS.TOP.zoom;
        this._topCam = new THREE.OrthographicCamera(
            -zoom * aspect, zoom * aspect, zoom, -zoom,
            CAMERA_DEFAULTS.TOP.near,
            CAMERA_DEFAULTS.TOP.far,
        );
        this._topCam.position.copy(CAMERA_DEFAULTS.TOP.position);
        this._topCam.lookAt(CAMERA_DEFAULTS.TOP.target);

        // Initialise orbit spherical from default perspective position
        const offset = new THREE.Vector3().subVectors(
            CAMERA_DEFAULTS.PERSPECTIVE.position,
            CAMERA_DEFAULTS.PERSPECTIVE.target,
        );
        this.orbit.spherical.setFromVector3(offset);
        this.orbit.target.copy(CAMERA_DEFAULTS.PERSPECTIVE.target);

        // Walk yaw from default walk position → target
        const dir = new THREE.Vector3().subVectors(
            CAMERA_DEFAULTS.WALK.target,
            CAMERA_DEFAULTS.WALK.position,
        ).normalize();
        this.walk.yaw = Math.atan2(dir.x, dir.z);

        this.activeCamera = this._perspCam;
    }

    // ── Accessors ─────────────────────────────────────────────────────────────

    get mode() { return this._mode; }
    get cameraType() { return this._cameraType; }
    get perspCamera() { return this._perspCam; }
    get walkCamera() { return this._walkCam; }
    get topCamera() { return this._topCam; }

    // ── Mode switching ────────────────────────────────────────────────────────

    /**
     * Change the interaction mode.
     * EDIT  → forces PERSPECTIVE camera + orbit controls
     * WALK  → forces WALK camera + FPS controls, locks Y to eye-height
     * RENDER → restores last render camera type (default: PERSPECTIVE)
     */
    setMode(mode: InteractionMode3D): void {
        const prev = this._mode;
        this._mode = mode;

        if (mode === 'EDIT') {
            // Save walk position if we came from walk
            if (prev === 'WALK') {
                this._saveWalkState();
            }
            this._switchToCamera('PERSPECTIVE', /* smooth */ true);

        } else if (mode === 'WALK') {
            // Save perspective orbit state if we came from perspective view
            if (prev === 'EDIT' || (prev === 'RENDER' && this._renderCameraType === 'PERSPECTIVE')) {
                this._savePerspState();
            }
            this._switchToCamera('WALK', true);
            // Lock Y to current eye-height
            this._walkCam.position.y = this._walkEyeHeight;

        } else if (mode === 'RENDER') {
            // Switch to whatever camera was last selected for render
            this._switchToCamera(this._renderCameraType, true);
        }
    }

    /**
     * Select a camera type within RENDER mode.
     * Has no effect if mode is not RENDER (EDIT forces PERSPECTIVE, WALK forces WALK).
     */
    setRenderCameraType(type: CameraType): void {
        this._renderCameraType = type;
        if (this._mode === 'RENDER') {
            this._switchToCamera(type, true);
        }
    }

    // ── Per-frame update ──────────────────────────────────────────────────────

    /**
     * Called every frame. Drives orbit / walk / top movement and handles lerp.
     */
    update(delta: number): void {
        if (this._isLerping) {
            this._tickLerp(delta);
        }

        switch (this._cameraType) {
            case 'PERSPECTIVE':
                this._updateOrbit();
                break;
            case 'WALK':
                this._updateWalk(delta);
                break;
            case 'TOP':
                // Top camera is static — only panned via input, no auto-update
                break;
        }
    }

    // ── External camera updates (from main thread payload) ────────────────────

    /**
     * Apply a CAMERA_UPDATE message from the main thread.
     */
    applyPayload(payload: {
        mode?: InteractionMode3D;
        cameraType?: CameraType;
        position?: [number, number, number];
        target?: [number, number, number];
        fov?: number;
        height?: number;
        clipping?: number;
        tilt?: number;
        correction?: boolean;
    }): void {
        // Mode change takes priority — fires camera switch logic
        if (payload.mode && payload.mode !== this._mode) {
            this.setMode(payload.mode);
        }

        // Render camera type switch (RENDER mode only from RenderTopBar)
        if (payload.cameraType && this._mode === 'RENDER') {
            this.setRenderCameraType(payload.cameraType);
        }

        const cam = this.activeCamera;

        // Position (skip if camera was already placed by setMode)
        if (payload.position) {
            cam.position.set(...payload.position);
            if (this._cameraType !== 'WALK' && payload.target) {
                this.orbit.target.set(...payload.target);
                const off = new THREE.Vector3().subVectors(cam.position, this.orbit.target);
                this.orbit.spherical.setFromVector3(off);
            }
        }

        // Height override (from UI altitude slider)
        if (payload.height !== undefined && this._cameraType !== 'TOP') {
            const newY = payload.height / 1000;
            const dy = newY - cam.position.y;
            cam.position.y = newY;
            
            // If we're in WALK mode, also update the walk height lock
            if (this._cameraType === 'WALK') {
                this._walkEyeHeight = newY;
            }

            if (this._cameraType === 'PERSPECTIVE') {
                this.orbit.target.y += dy;
            }
        }

        // FOV
        if (payload.fov !== undefined && cam instanceof THREE.PerspectiveCamera) {
            cam.fov = payload.fov;
            cam.updateProjectionMatrix();
        }

        // Near clipping
        if (payload.clipping !== undefined) {
            cam.near = Math.max(0.01, payload.clipping / 1000);
            cam.updateProjectionMatrix();
        }

        // Vertical correction (2-point perspective lens shift)
        if (payload.correction !== undefined || payload.tilt !== undefined) {
            if (cam instanceof THREE.PerspectiveCamera) {
                if (payload.correction) {
                    const tiltRad = THREE.MathUtils.degToRad(payload.tilt ?? 0);
                    cam.setViewOffset(
                        this._width, this._height,
                        0, -Math.tan(tiltRad) * this._height * 0.5,
                        this._width, this._height,
                    );
                } else {
                    cam.clearViewOffset();
                }
                cam.updateProjectionMatrix();
            }
        }
    }

    // ── Resize ────────────────────────────────────────────────────────────────

    resize(width: number, height: number): void {
        this._width = width;
        this._height = height;
        const aspect = width / height;

        this._perspCam.aspect = aspect;
        this._perspCam.updateProjectionMatrix();

        this._walkCam.aspect = aspect;
        this._walkCam.updateProjectionMatrix();

        // Ortho: keep same world-height, update width
        const h = this._topCam.top;
        this._topCam.left = -h * aspect;
        this._topCam.right = h * aspect;
        this._topCam.updateProjectionMatrix();
    }

    // ── Input integration ─────────────────────────────────────────────────────

    /** Whether orbit controls should be active this frame. */
    get orbitEnabled(): boolean {
        return this._cameraType === 'PERSPECTIVE';
    }

    /** Whether walk controls should be active this frame. */
    get walkEnabled(): boolean {
        return this._cameraType === 'WALK';
    }

    /** Whether top/pan controls should be active this frame. */
    get topEnabled(): boolean {
        return this._cameraType === 'TOP';
    }

    /** Returns the active camera position + target for CAMERA_SYNC. */
    getSyncPayload(): { position: [number, number, number]; target: [number, number, number]; fov: number; rotationY: number } {
        const cam = this.activeCamera;
        const fov = (cam as any).fov ?? 50;

        let target: THREE.Vector3;
        if (this._cameraType === 'PERSPECTIVE') {
            target = this.orbit.target;
        } else if (this._cameraType === 'WALK') {
            // Look-at is 1m ahead
            const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
            target = cam.position.clone().addScaledVector(ahead, 1);
        } else {
            target = this.top.target;
        }

        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
        const rotationY = Math.atan2(dir.x, dir.z);

        return {
            position: [cam.position.x, cam.position.y, cam.position.z],
            target: [target.x, target.y, target.z],
            fov,
            rotationY,
        };
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    private _switchToCamera(type: CameraType, smooth: boolean): void {
        const prev = this._cameraType;
        this._cameraType = type;

        switch (type) {
            case 'PERSPECTIVE':
                this.activeCamera = this._perspCam;
                // Rebuild spherical from current position relative to orbit target
                {
                    const off = new THREE.Vector3().subVectors(this._perspCam.position, this.orbit.target);
                    this.orbit.spherical.setFromVector3(off);
                }
                break;

            case 'WALK':
                this.activeCamera = this._walkCam;
                // When entering walk from edit, step camera to where look-at was, at eye height
                if (prev === 'PERSPECTIVE' || prev === 'TOP') {
                    const startPos = this.orbit.target.clone();
                    startPos.y = this._walkEyeHeight;
                    this._walkCam.position.copy(startPos);
                    // Keep facing toward old orbit target (flatten to horizon)
                    const dir = new THREE.Vector3().subVectors(
                        this.orbit.target, this._perspCam.position,
                    ).setY(0).normalize();
                    this.walk.yaw = Math.atan2(dir.x, dir.z);
                    this.walk.pitch = 0;
                }
                break;

            case 'TOP': {
                this.activeCamera = this._topCam;
                // Position ortho camera directly above the current orbit target
                const t = this.orbit.target;
                this._topCam.position.set(t.x, 50, t.z);
                this._topCam.lookAt(t.x, 0, t.z);
                this.top.target.set(t.x, 0, t.z);
                break;
            }
        }

        if (smooth) {
            this._startLerp();
        }
    }

    private _savePerspState(): void {
        // Nothing extra needed — orbit.spherical + orbit.target already current
    }

    private _saveWalkState(): void {
        // Nothing extra needed — walk.yaw/pitch already current
    }

    private _startLerp(): void {
        // We don't lerp camera positions for now (instant switch, but smooth per-frame orbit)
        // Lerp is reserved for future smooth-transition work
        this._isLerping = false;
    }

    private _tickLerp(delta: number): void {
        const cam = this.activeCamera;
        const t = Math.min(1, LERP_SPEED * delta);
        cam.position.lerp(this._lerpPos, t);
        if (cam.position.distanceTo(this._lerpPos) < LERP_EPSILON) {
            cam.position.copy(this._lerpPos);
            this._isLerping = false;
        }
    }

    private _updateOrbit(): void {
        const s = this.orbit.spherical;
        const pos = new THREE.Vector3().setFromSphericalCoords(s.radius, s.phi, s.theta);
        pos.add(this.orbit.target);
        this._perspCam.position.copy(pos);
        this._perspCam.lookAt(this.orbit.target);
    }

    private _updateWalk(delta: number): void {
        const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.walk.yaw);
        const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), this.walk.pitch);
        this._walkCam.quaternion.copy(qYaw).multiply(qPitch);

        const speed = 4 * delta;
        const keys = this.walk.keys;
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(qYaw);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(qYaw);

        if (keys.has('w') || keys.has('arrowup'))    this._walkCam.position.addScaledVector(fwd, speed);
        if (keys.has('s') || keys.has('arrowdown'))  this._walkCam.position.addScaledVector(fwd, -speed);
        if (keys.has('a') || keys.has('arrowleft'))  this._walkCam.position.addScaledVector(right, -speed);
        if (keys.has('d') || keys.has('arrowright')) this._walkCam.position.addScaledVector(right, speed);

        // Always lock Y to eye height in walk mode
        this._walkCam.position.y = this._walkEyeHeight;
    }
}
