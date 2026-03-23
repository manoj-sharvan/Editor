import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { get, set } from 'idb-keyval';
import { AssetRegistry } from './AssetRegistry';

const DEBUG = import.meta.env.DEV;

/**
 * ⚡ MAX_TEXTURE_SIZE: Downscale any texture larger than this during load.
 * 512 is the sweet spot for room furniture at typical viewing distances.
 * Saves massive VRAM — a 2048×2048 RGBA texture = 16MB → 512×512 = 1MB
 */
const MAX_TEXTURE_SIZE = 1024;

class ResourceCache {
    private glbCache = new Map<string, THREE.Group>();
    private loader: GLTFLoader;

    constructor() {
        this.loader = new GLTFLoader();

        const dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
        dracoLoader.setDecoderConfig({ type: 'js' });
        dracoLoader.preload();
        this.loader.setDRACOLoader(dracoLoader);
    }

    private async parseGLB(buffer: ArrayBuffer, assetId: string): Promise<THREE.Group> {
        if (DEBUG) console.log(`[ResourceCache] Parsing GLB for ${assetId}...`);
        return new Promise((resolve, reject) => {
            this.loader.parse(buffer, '', (gltf: any) => {
                resolve(gltf.scene);
            }, (error: any) => {
                reject(error);
            });
        });
    }

    /**
     * ⚡ Optimize a loaded model:
     * 1. Downscale oversized textures to save VRAM
     * 2. Log triangle/mesh count for debugging
     */
    private optimizeModel(model: THREE.Group, source: string): void {
        let totalTriangles = 0;
        let originalMeshCount = 0;
        let texturesDownscaled = 0;

        // Force matrix update to ensure world matrices are correct before merging
        model.updateMatrixWorld(true);

        const meshesByMaterial = new Map<THREE.Material, THREE.Mesh[]>();

        model.traverse((child: THREE.Object3D) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;

            originalMeshCount++;

            // Count triangles
            const geo = mesh.geometry;
            if (geo.index) {
                totalTriangles += geo.index.count / 3;
            } else if (geo.attributes.position) {
                totalTriangles += geo.attributes.position.count / 3;
            }

            // Downscale textures
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of materials) {
                const stdMat = mat as THREE.MeshStandardMaterial;
                texturesDownscaled += this.downscaleTexture(stdMat.map);
                texturesDownscaled += this.downscaleTexture(stdMat.normalMap);
                texturesDownscaled += this.downscaleTexture(stdMat.roughnessMap);
                texturesDownscaled += this.downscaleTexture(stdMat.metalnessMap);
                texturesDownscaled += this.downscaleTexture(stdMat.aoMap);
                texturesDownscaled += this.downscaleTexture(stdMat.emissiveMap);
            }

            // Collect for merging (skipping multi-material meshes for simplicity)
            if (!Array.isArray(mesh.material)) {
                if (!meshesByMaterial.has(mesh.material)) {
                    meshesByMaterial.set(mesh.material, []);
                }
                meshesByMaterial.get(mesh.material)!.push(mesh);
            }
        });

        if (DEBUG) {
            const warn = totalTriangles > 10000 ? '⚠️ HIGH' : totalTriangles > 3000 ? '🟡 MID' : '✅ LOW';
            console.log(
                `[ResourceCache] ${warn} "${source}" → ${totalTriangles.toLocaleString()} tris, ${originalMeshCount} meshes, ${texturesDownscaled} texts downscaled`
            );
        }
    }

    /**
     * ⚡ Downscale a texture if it exceeds MAX_TEXTURE_SIZE.
     * Uses OffscreenCanvas for zero-DOM-impact resizing.
     * Returns 1 if downscaled, 0 if not needed.
     */
    private downscaleTexture(texture: THREE.Texture | null): number {
        if (!texture || !texture.image) return 0;
        const img = texture.image as any;
        const w: number = img.width || 0;
        const h: number = img.height || 0;

        if (w <= MAX_TEXTURE_SIZE && h <= MAX_TEXTURE_SIZE) return 0;

        // Calculate new dimensions (maintain aspect ratio)
        const scale = MAX_TEXTURE_SIZE / Math.max(w, h);
        const newW = Math.floor(w * scale);
        const newH = Math.floor(h * scale);

        try {
            // Use OffscreenCanvas if available, otherwise regular canvas
            let canvas: HTMLCanvasElement | OffscreenCanvas;
            let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;

            if (typeof OffscreenCanvas !== 'undefined') {
                canvas = new OffscreenCanvas(newW, newH);
                ctx = canvas.getContext('2d');
            } else {
                canvas = document.createElement('canvas');
                canvas.width = newW;
                canvas.height = newH;
                ctx = canvas.getContext('2d');
            }

            if (!ctx) return 0;

            ctx.drawImage(img as CanvasImageSource, 0, 0, newW, newH);
            texture.image = canvas;
            texture.needsUpdate = true;

            if (DEBUG) {
                console.log(`[ResourceCache] 📐 Texture downscaled: ${w}×${h} → ${newW}×${newH}`);
            }
            return 1;
        } catch {
            return 0;
        }
    }

    async loadAsset(source: string): Promise<THREE.Group> {
        // 1. Memory cache
        const mem = this.glbCache.get(source);
        if (mem) {
            if (DEBUG) console.log(`[ResourceCache] Memory hit for ${source}`);
            return mem.clone(true);
        }

        // 2. IndexedDB
        const buffer = await get<ArrayBuffer>(source);
        if (buffer) {
            try {
                const scene = await this.parseGLB(buffer, source);
                this.optimizeModel(scene, source);
                this.glbCache.set(source, scene);
                return scene.clone(true);
            } catch (e) {
                console.warn(`Failed to parse cached GLB for ${source}, refetching...`, e);
            }
        }

        // 3. Resolve URL
        let glbUrl = source;
        const def = AssetRegistry[source];
        if (def) {
            glbUrl = def.glbSource;
        }

        const basePath = import.meta.env.VITE_BLOB_BASE_URL || '';
        const apiKey = import.meta.env.VITE_BLOB_KEY || '';
        const base = basePath.endsWith('/') ? basePath : `${basePath}/`;

        let fullUrl = glbUrl;
        if (!glbUrl.startsWith('http') && !glbUrl.startsWith('blob:') && !glbUrl.startsWith('data:')) {
            const relUrl = glbUrl.startsWith('/') ? glbUrl.substring(1) : glbUrl;
            fullUrl = `${base}${relUrl}${apiKey}`;
        }

        if (DEBUG) console.log(`[ResourceCache] Fetching ${source} from ${fullUrl}...`);

        const res = await fetch(fullUrl);
        if (!res.ok) throw new Error(`Failed to fetch asset from ${fullUrl} (HTTP ${res.status})`);

        const arrayBuffer = await res.arrayBuffer();

        await set(source, arrayBuffer);

        const scene = await this.parseGLB(arrayBuffer, source);
        this.optimizeModel(scene, source);
        this.glbCache.set(source, scene);

        return scene.clone(true);
    }

    // Texture cache
    private textureCache = new Map<string, THREE.Texture>();
    private textureLoader = new THREE.TextureLoader();

    async loadTexture(url: string): Promise<THREE.Texture> {
        if (this.textureCache.has(url)) {
            return this.textureCache.get(url)!;
        }

        const texture = await this.textureLoader.loadAsync(url);
        this.textureCache.set(url, texture);
        return texture;
    }

    clearMemory() {
        this.glbCache.clear();
        this.textureCache.clear();
    }
}

export const resourceCache = new ResourceCache();
