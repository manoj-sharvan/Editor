import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';

export class GizmoController {
    private controls: TransformControls;
    private scene: THREE.Scene;
    private camera: THREE.Camera;
    private domElement: HTMLElement;

    constructor(camera: THREE.Camera, domElement: HTMLElement, scene: THREE.Scene) {
        this.camera = camera;
        this.domElement = domElement;
        this.scene = scene;

        this.controls = new TransformControls(this.camera, this.domElement);

        // ⚡ Patch: Guard setPointerCapture calls from InvalidStateError.
        // Happens when switching EDIT → PANORAMA/WALK while TransformControls is active.
        const origSetPointerCapture = this.domElement.setPointerCapture.bind(this.domElement);
        this.domElement.setPointerCapture = (pointerId: number) => {
            try {
                origSetPointerCapture(pointerId);
            } catch (e: any) {
                if (e?.name === 'InvalidStateError') {
                    // Swallow — pointer was released before capture
                } else {
                    throw e;
                }
            }
        };
    }

    public attach(mesh: THREE.Object3D) {
        this.controls.attach(mesh);
        this.scene.add(this.controls.getHelper());
    }

    public detach() {
        this.controls.detach();
        const helper = this.controls.getHelper();
        if (helper.parent) {
            helper.parent.remove(helper);
        }
    }

    /** Fully disable/enable the gizmo and its event handling */
    public setEnabled(enabled: boolean) {
        this.controls.enabled = enabled;
        const helper = this.controls.getHelper();
        helper.visible = enabled;
    }

    public setMode(mode: 'translate' | 'rotate' | 'scale') {
        this.controls.setMode(mode);
    }

    public getControls() {
        return this.controls;
    }

    public dispose() {
        this.detach();
        this.controls.dispose();
    }
}
