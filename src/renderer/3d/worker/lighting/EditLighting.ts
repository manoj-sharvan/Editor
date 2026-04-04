import * as THREE from 'three';

export class EditLighting {
    private ambient: THREE.AmbientLight;
    private dir1: THREE.DirectionalLight;
    private dir2: THREE.DirectionalLight;

    constructor(scene: THREE.Scene) {
        this.ambient = new THREE.AmbientLight(0xffffff, 0.7);
        this.dir1 = new THREE.DirectionalLight(0xffffff, 1.0);
        this.dir1.position.set(20, 30, 20);
        this.dir1.castShadow = false;

        this.dir2 = new THREE.DirectionalLight(0xffffff, 0.6);
        this.dir2.position.set(-15, 20, -15);
        this.dir2.castShadow = false;

        scene.add(this.ambient, this.dir1, this.dir2);
        this.setVisible(false);
    }

    setVisible(visible: boolean): void {
        this.ambient.visible = visible;
        this.dir1.visible = visible;
        this.dir2.visible = visible;
    }

    dispose(scene: THREE.Scene): void {
        scene.remove(this.ambient, this.dir1, this.dir2);
        this.ambient.dispose();
        this.dir1.dispose();
        this.dir2.dispose();
    }
}
