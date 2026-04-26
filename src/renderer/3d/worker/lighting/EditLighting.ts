import * as THREE from 'three';

export class EditLighting {
    private ambient: THREE.AmbientLight;
    private hemi: THREE.HemisphereLight;

    constructor(scene: THREE.Scene) {
        // Strong ambient removed — replaced with balanced lighting for better depth
        this.ambient = new THREE.AmbientLight(0xffffff, 0.4);

        // Soft top-down light
        this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.4);

        // Add a simple Sun for Edit mode to provide depth and contrast
        this.sun = new THREE.DirectionalLight(0xffffff, 1.2);
        this.sun.position.set(50, 100, 50);
        this.sun.castShadow = true;
        this.sun.shadow.mapSize.set(1024, 1024);
        
        // Match shadow camera to typical scene size
        const d = 50;
        this.sun.shadow.camera.left = -d;
        this.sun.shadow.camera.right = d;
        this.sun.shadow.camera.top = d;
        this.sun.shadow.camera.bottom = -d;
        this.sun.shadow.bias = -0.0005;

        scene.add(this.ambient, this.hemi, this.sun, this.sun.target);
        this.setVisible(false);
    }

    private sun: THREE.DirectionalLight;

    setVisible(v: boolean) {
        this.ambient.visible = v;
        this.hemi.visible = v;
        this.sun.visible = v;
    }

    dispose(scene: THREE.Scene) {
        scene.remove(this.ambient, this.hemi);
        this.ambient.dispose();
        this.hemi.dispose();
    }
}