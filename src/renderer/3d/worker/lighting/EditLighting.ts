import * as THREE from 'three';

export class EditLighting {
    private ambient: THREE.AmbientLight;
    private hemi: THREE.HemisphereLight;

    constructor(scene: THREE.Scene) {
        // Strong ambient removes the gray look and provides uniform brightness
        this.ambient = new THREE.AmbientLight(0xffffff, 0.9);

        // Soft top-down light provides clean definition without harsh shadows
        this.hemi = new THREE.HemisphereLight(
            0xffffff,   // sky
            0xffffff,   // ground
            0.6
        );

        scene.add(this.ambient, this.hemi);
        this.setVisible(false);
    }

    setVisible(v: boolean) {
        this.ambient.visible = v;
        this.hemi.visible = v;
    }

    dispose(scene: THREE.Scene) {
        scene.remove(this.ambient, this.hemi);
        this.ambient.dispose();
        this.hemi.dispose();
    }
}