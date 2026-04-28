import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

export class RealisticLighting {
    private sun: THREE.DirectionalLight;
    private hemi: THREE.HemisphereLight;
    private ambient: THREE.AmbientLight;
    private sky: Sky;
    private assetGroup: THREE.Group;

    constructor(scene: THREE.Scene) {
        this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
        this.sun.castShadow = true;
        this.sun.shadow.mapSize.set(1024, 1024);
        this.sun.shadow.camera.near = 0.5;
        this.sun.shadow.camera.far = 500;
        const d = 50;
        this.sun.shadow.camera.left = -d;
        this.sun.shadow.camera.right = d;
        this.sun.shadow.camera.top = d;
        this.sun.shadow.camera.bottom = -d;
        this.sun.shadow.bias = -0.0005;

        scene.add(this.sun, this.sun.target);

        this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.5);
        this.ambient = new THREE.AmbientLight(0xffffff, 0.4);

        scene.add(this.hemi, this.ambient);

        this.sky = new Sky();
        this.sky.scale.setScalar(450000);
        scene.add(this.sky);

        this.assetGroup = new THREE.Group();
        scene.add(this.assetGroup);

        this.setVisible(false);
    }

    setVisible(v: boolean) {
        this.sun.visible = v;
        this.hemi.visible = v;
        this.ambient.visible = v;
        this.sky.visible = v;
        this.assetGroup.visible = v;
    }

    update(
        timeOfDay: string,
        azimuth: number,
        altitude: number,
        envEnabled: boolean = false
    ) {
        // 🌞 Sun position (sky model)
        const phi = THREE.MathUtils.degToRad(90 - altitude);
        const theta = THREE.MathUtils.degToRad(azimuth);

        const sunPosition = new THREE.Vector3();
        sunPosition.setFromSphericalCoords(1, phi, theta);

        // Update directional light (Sun)
        this.sun.position.copy(sunPosition.multiplyScalar(100));
        this.sun.target.position.set(0, 0, 0); // ensure it points at center or follow camera
        this.sun.target.updateMatrixWorld();

        if (this.sky) {
            this.sky.material.uniforms['sunPosition'].value.copy(sunPosition);
        }

        // 🌤️ Day/Night intensity
        const isNight = altitude < 0;

        if (timeOfDay === 'night') {
            // 🌙 NIGHT MODE
            this.sun.intensity = 0;
            this.sky.visible = false;
            this.hemi.intensity = 0.1;
            // Optional moonlight tint
            this.hemi.color.set(0x223355);
            this.hemi.groundColor.set(0x111111);
        } else {
            // ☀️ DAY MODE
            this.sun.intensity = envEnabled ? 0 : 4;
            // Only show Sky if Environment is DISABLED
            this.sky.visible = !isNight && !envEnabled; 
            this.hemi.intensity = envEnabled ? 0 : 0.6;

            this.hemi.color.set(0xffffff);
            this.hemi.groundColor.set(0x888866);
        }

        // 🎯 Exposure control removed per request
        // renderer.toneMappingExposure = isNight ? 0.5 : 0.8;
    }

    getSun() { return this.sun; }
    getAssetGroup() { return this.assetGroup; }

    dispose(scene: THREE.Scene) {
        scene.remove(this.sun, this.hemi, this.ambient, this.sky, this.assetGroup);
    }
}