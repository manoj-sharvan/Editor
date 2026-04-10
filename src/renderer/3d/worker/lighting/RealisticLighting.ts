import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

export class RealisticLighting {
    private sun: THREE.DirectionalLight;
    private hemi: THREE.HemisphereLight;
    private ambient: THREE.AmbientLight;
    private sky: Sky;
    private assetGroup: THREE.Group;

    constructor(scene: THREE.Scene) {
        this.sun = new THREE.DirectionalLight(0xffffff, 3.5);
        this.sun.castShadow = true;
        this.sun.shadow.mapSize.set(2048, 2048);

        scene.add(this.sun, this.sun.target);

        this.hemi = new THREE.HemisphereLight(0xcae9ff, 0x999966, 0.3);
        this.ambient = new THREE.AmbientLight(0xffffff, 0.15);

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
        renderer: THREE.WebGLRenderer,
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
            this.sun.intensity = 3;
            // Only show Sky if Environment is DISABLED
            this.sky.visible = !isNight && !envEnabled; 
            this.hemi.intensity = 0.6;

            this.hemi.color.set(0xffffff);
            this.hemi.groundColor.set(0x888866);
        }

        // 🎯 Exposure control
        renderer.toneMappingExposure = isNight ? 0.6 : 1.0;
    }

    getSun() { return this.sun; }
    getAssetGroup() { return this.assetGroup; }

    dispose(scene: THREE.Scene) {
        scene.remove(this.sun, this.hemi, this.ambient, this.sky, this.assetGroup);
    }
}