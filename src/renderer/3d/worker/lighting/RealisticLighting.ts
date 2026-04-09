import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

export class RealisticLighting {
    private sun: THREE.DirectionalLight;
    private hemi: THREE.HemisphereLight;
    private ambient: THREE.AmbientLight;
    private sky: Sky;
    private assetGroup: THREE.Group;

    constructor(scene: THREE.Scene) {
        // Sun
        this.sun = new THREE.DirectionalLight(0xfff1d6, 4.0);
        this.sun.castShadow = true;
        this.sun.shadow.mapSize.set(1024, 1024);
        this.sun.shadow.camera.left = -25;
        this.sun.shadow.camera.right = 25;
        this.sun.shadow.camera.top = 25;
        this.sun.shadow.camera.bottom = -25;
        this.sun.shadow.camera.near = 1;
        this.sun.shadow.camera.far = 60;
        // Fix shadow acne and striping on walls by pushing shadows out along surfaces
        this.sun.shadow.bias = -0.0001;
        this.sun.shadow.normalBias = 0.05;
        scene.add(this.sun);
        scene.add(this.sun.target);

        // Hemi
        this.hemi = new THREE.HemisphereLight(0xcae9ff, 0x444455, 0.25);
        scene.add(this.hemi);

        // Ambient
        this.ambient = new THREE.AmbientLight(0xffffff, 0.2);
        scene.add(this.ambient);

        // Sky
        this.sky = new Sky();
        this.sky.scale.setScalar(450000);
        const phi = THREE.MathUtils.degToRad(75);
        const theta = THREE.MathUtils.degToRad(225);
        const sunPos = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
        this.sky.material.uniforms['sunPosition'].value.copy(sunPos);
        scene.add(this.sky);

        // Asset Lights
        this.assetGroup = new THREE.Group();
        scene.add(this.assetGroup);

        this.setVisible(false);
    }

    setVisible(visible: boolean): void {
        this.sun.visible = visible;
        this.hemi.visible = visible;
        this.ambient.visible = visible;
        this.sky.visible = visible;
        this.assetGroup.visible = visible;
    }

    update(timeOfDay: 'day' | 'night', renderer: THREE.WebGLRenderer, sunAzimuth: number, sunAltitude: number, _nightLightOn: boolean): void {
        const isDay = timeOfDay === 'day';

        if (isDay) {
            // Lower sun slightly to prevent blowing out exteriors
            this.sun.intensity = 2.8;
            // Significantly boost ambient and hemi lights so indoor shadows are well-lit
            this.ambient.intensity = 0.5;
            this.hemi.intensity = 0.5;
            this.sky.visible = true;
            renderer.toneMappingExposure = 0.95;

            // Update sun position using azimuth and altitude
            const phi = THREE.MathUtils.degToRad(90 - sunAltitude);
            const theta = THREE.MathUtils.degToRad(sunAzimuth);
            const sunPos = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
            this.sky.material.uniforms['sunPosition'].value.copy(sunPos);
            // WorkerLightingManager will handle translating this direction based on camera pos
        } else {
            this.sun.intensity = 0.0;
            this.ambient.intensity = 0.01;
            this.hemi.intensity = 0.02;
            this.sky.visible = false;
            renderer.toneMappingExposure = 1.1;
        }
    }

    getAssetGroup(): THREE.Group {
        return this.assetGroup;
    }

    getSun(): THREE.DirectionalLight {
        return this.sun;
    }

    dispose(scene: THREE.Scene): void {
        scene.remove(this.sun, this.sun.target, this.hemi, this.ambient, this.sky, this.assetGroup);
        this.sun.dispose();
        this.hemi.dispose();
        this.ambient.dispose();
        this.sky.material.dispose();
        this.sky.geometry.dispose();
        // Point lights in assetGroup should be disposed separately
    }
}
