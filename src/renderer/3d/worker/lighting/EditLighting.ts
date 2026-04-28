import * as THREE from 'three';

// Pre-allocated, never recreated — avoid GC pressure
const _sunOffset  = new THREE.Vector3(50, 100, 50);   // matches constructor position
const _fillOffset = new THREE.Vector3(-50, 80, -50);   // opposite side fill

export class EditLighting {
    private ambient: THREE.AmbientLight;
    private hemi: THREE.HemisphereLight;
    private sun: THREE.DirectionalLight;
    private fill: THREE.DirectionalLight;

    // Threshold: only re-position lights when target moves > 0.5 units
    private readonly _lastTarget = new THREE.Vector3(Infinity, Infinity, Infinity);
    private readonly _MOVE_THRESHOLD_SQ = 0.25; // 0.5² units²

    constructor(scene: THREE.Scene) {
        this.ambient = new THREE.AmbientLight(0xffffff, 0.4);
        this.hemi    = new THREE.HemisphereLight(0xffffff, 0x444444, 0.4);

        // Primary sun — depth + contrast, shadows disabled in edit mode by WorkerLightingManager
        this.sun = new THREE.DirectionalLight(0xffffff, 3);
        this.sun.position.copy(_sunOffset);
        this.sun.castShadow = true;
        this.sun.shadow.mapSize.set(1024, 1024);
        const d = 50;
        this.sun.shadow.camera.left   = -d;
        this.sun.shadow.camera.right  =  d;
        this.sun.shadow.camera.top    =  d;
        this.sun.shadow.camera.bottom = -d;
        this.sun.shadow.bias = -0.0005;

        // Fill light — opposite side, no shadow (performance-free)
        this.fill = new THREE.DirectionalLight(0xfff8f0, 1.2);
        this.fill.position.copy(_fillOffset);
        this.fill.castShadow = false;

        scene.add(this.ambient, this.hemi, this.sun, this.sun.target, this.fill);
        this.setVisible(false);
    }

    /**
     * Called every frame in edit mode.
     * Moves the sun + fill so they always illuminate the area the camera is looking at.
     * Cost: essentially zero — edit mode has shadowMap disabled, so no shadow re-render.
     * The threshold guard skips even the cheap Vector3 ops when the camera is stationary.
     */
    tick(cameraTarget: THREE.Vector3): void {
        if (this._lastTarget.distanceToSquared(cameraTarget) < this._MOVE_THRESHOLD_SQ) return;
        this._lastTarget.copy(cameraTarget);

        // Sun: target + offset
        this.sun.position.copy(cameraTarget).add(_sunOffset);
        this.sun.target.position.copy(cameraTarget);
        this.sun.target.updateMatrixWorld();

        // Fill: opposite side of target (no target object needed for fill)
        this.fill.position.copy(cameraTarget).add(_fillOffset);
    }

    setVisible(v: boolean) {
        this.ambient.visible = v;
        this.hemi.visible    = v;
        this.sun.visible     = v;
        this.fill.visible    = v;
    }

    dispose(scene: THREE.Scene) {
        scene.remove(this.ambient, this.hemi, this.sun, this.sun.target, this.fill);
        this.ambient.dispose();
        this.hemi.dispose();
        this.sun.dispose();
        this.fill.dispose();
    }
}
