import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { getKTX2Loader } from '../../../../core/engine/TextureManager';

export class HDRLighting {
    private envMap: THREE.Texture | null = null;
    private envEnabled = false;
    private backgroundEnabled = false;
    private defaultBg = new THREE.Color('#f0f0f0');

    async load(scene: THREE.Scene, renderer: THREE.WebGLRenderer, url: string) {
        if (url.toLowerCase().endsWith('.ktx2')) {
            const ktx2Loader = getKTX2Loader();
            if (!ktx2Loader) {
                console.warn('[HDRLighting] KTX2Loader not initialized yet');
                return;
            }

            const pmrem = new THREE.PMREMGenerator(renderer);
            try {
                // KTX2Loader.loadAsync returns a CompressedTexture (texture object)
                const ktxTex = await ktx2Loader.loadAsync(url);
                const env = pmrem.fromEquirectangular(ktxTex).texture;

                if (this.envMap) this.envMap.dispose();
                this.envMap = env;
                this.apply(scene);

                ktxTex.dispose();
                pmrem.dispose();
            } catch (e) {
                console.error('[HDRLighting] Failed to load KTX2 environment:', e);
                pmrem.dispose();
            }
            return;
        }

        const loader = new RGBELoader();
        const pmrem = new THREE.PMREMGenerator(renderer);

        return new Promise<void>((resolve) => {
            loader.load(url, (hdr: THREE.DataTexture) => {
                const env = pmrem.fromEquirectangular(hdr).texture;

                if (this.envMap) this.envMap.dispose();
                this.envMap = env;
                
                this.apply(scene);

                hdr.dispose();
                pmrem.dispose();
                resolve();
            });
        });
    }

    private apply(scene: THREE.Scene) {
        scene.environment = (this.envEnabled && this.envMap) ? this.envMap : null;
        
        if (this.backgroundEnabled && this.envMap) {
            scene.background = this.envMap;
        } else {
            scene.background = this.defaultBg;
        }
    }

    setEnabled(scene: THREE.Scene, enabled: boolean) {
        this.envEnabled = enabled;
        this.apply(scene);
    }

    setBackground(scene: THREE.Scene, enabled: boolean) {
        this.backgroundEnabled = enabled;
        this.apply(scene);
    }

    setDefaultBackground(scene: THREE.Scene, color: string | number) {
        this.defaultBg.set(color);
        this.apply(scene);
    }

    dispose(scene: THREE.Scene) {
        scene.environment = null;
        scene.background = this.defaultBg;
        this.envMap?.dispose();
    }
}