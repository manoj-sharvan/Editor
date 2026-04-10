import * as THREE from 'three';

export class EditLighting {
    private ambient: THREE.AmbientLight;
    private dir1: THREE.DirectionalLight;
    private dir2: THREE.DirectionalLight;

    constructor(scene: THREE.Scene) {
        this.ambient = new THREE.AmbientLight(0xffffff, 0.25);

        this.dir1 = new THREE.DirectionalLight(0xffffff, 0.8);
        this.dir1.position.set(20, 30, 20);

        this.dir2 = new THREE.DirectionalLight(0xffffff, 0.4);
        this.dir2.position.set(-15, 20, -15);

        scene.add(this.ambient, this.dir1, this.dir2);
        this.setVisible(false);
    }

    setVisible(v: boolean) {
        this.ambient.visible = v;
        this.dir1.visible = v;
        this.dir2.visible = v;
    }



    dispose(scene: THREE.Scene) {
        scene.remove(this.ambient, this.dir1, this.dir2);
        this.ambient.dispose();
        this.dir1.dispose();
        this.dir2.dispose();
    }
}