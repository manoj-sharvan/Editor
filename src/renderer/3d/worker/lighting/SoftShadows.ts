import * as THREE from 'three';

type SoftShadowOptions = {
    size?: number;     // shadow map resolution
    focus?: number;    // camera frustum tightening
    samples?: number;  // blur quality (for future extension)
};

export function applySoftShadows(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    _camera: THREE.Camera,
    options: SoftShadowOptions = {}
) {
    const {
        size = 1024,
        focus = 0.5,
    } = options;

    // ✅ Enable shadow system
    renderer.shadowMap.enabled = true;

    // 🔥 BEST soft shadow type
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Traverse scene lights
    scene.traverse((obj: any) => {
        if (obj.isLight && obj.castShadow) {
            const light = obj as THREE.Light & { shadow: THREE.LightShadow };

            // Shadow map resolution
            light.shadow.mapSize.width = size;
            light.shadow.mapSize.height = size;

            // Bias to avoid acne
            light.shadow.bias = -0.0001;
            light.shadow.normalBias = 0.02;

            // Blur radius (softness)
            if ('radius' in light.shadow) {
                light.shadow.radius = 4;
            }

            // 🔥 Focus shadow camera (important for quality)
            if (light.shadow.camera instanceof THREE.OrthographicCamera) {
                const cam = light.shadow.camera;

                const range = 20 * focus;

                cam.left = -range;
                cam.right = range;
                cam.top = range;
                cam.bottom = -range;

                cam.near = 0.5;
                cam.far = 100;

                cam.updateProjectionMatrix();
            }

            if (light.shadow.camera instanceof THREE.PerspectiveCamera) {
                const cam = light.shadow.camera;

                cam.near = 0.5;
                cam.far = 100;

                cam.updateProjectionMatrix();
            }
        }
    });
}