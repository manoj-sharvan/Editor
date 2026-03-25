/**
 * ResourceCache.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Singleton GLB cache with:
 *  • Memory cache (Map) — instant clone() on hit
 *  • IndexedDB cache (idb-keyval) — survives page refresh
 *  • DRACO decoder
 *  • Texture downscaling (OffscreenCanvas)
 *  • loadAsset()        — original full-GLB load (used by streaming after fetch)
 *  • parseFromBuffer()  — parse ArrayBuffer already in hand (from stream queue)
 *  • cloneFromCache()   — non-async clone for cached models
 *
 * STREAMING INTEGRATION:
 *  The AssetStreamQueue fetches raw ArrayBuffers.
 *  When a buffer arrives it calls resourceCache.parseFromBuffer(url, buffer)
 *  which parses + optimizes + stores in both caches.
 *  Subsequent requests hit the memory cache instantly.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { get, set } from 'idb-keyval';
import { AssetRegistry } from './AssetRegistry';

const DEBUG = import.meta.env.DEV;

/** Downscale any texture larger than this. 1024 = ~1 MB RGBA. */
const MAX_TEXTURE_SIZE = 512;

export class ResourceCache {
    private glbCache = new Map<string, THREE.Group>();
    /** Inflight parse promises — prevents duplicate parses for same URL */
    private inflight = new Map<string, Promise<THREE.Group>>();
    private loader: GLTFLoader;

    constructor() {
        this.loader = new GLTFLoader();
        const draco = new DRACOLoader();
        draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
        draco.setDecoderConfig({ type: 'js' });
        draco.preload();
        this.loader.setDRACOLoader(draco);
    }

    // ── Helpers ───────────────────────────────────────────────────────────

    private parseGLB(buffer: ArrayBuffer, label: string): Promise<THREE.Group> {
        if (DEBUG) console.log(`[ResourceCache] Parsing GLB: ${label}`);
        return new Promise((resolve, reject) => {
            this.loader.parse(buffer, '', (gltf: GLTF) => resolve(gltf.scene as THREE.Group), reject);
        });
    }

    private optimizeModel(model: THREE.Group, label: string): void {
        let tris = 0, meshes = 0, texDownscaled = 0;
        model.updateMatrixWorld(true);

        model.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            meshes++;
            const geo = mesh.geometry;
            const posCount = geo.attributes.position?.count;
            tris += geo.index ? geo.index.count / 3 : (posCount !== undefined ? posCount / 3 : 0);

            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of mats) {
                const m = mat as THREE.MeshStandardMaterial;
                texDownscaled += this.downscaleTexture(m.map);
                texDownscaled += this.downscaleTexture(m.normalMap);
                texDownscaled += this.downscaleTexture(m.roughnessMap);
                texDownscaled += this.downscaleTexture(m.metalnessMap);
                texDownscaled += this.downscaleTexture(m.aoMap);
                texDownscaled += this.downscaleTexture(m.emissiveMap);
            }
        });

        if (DEBUG) {
            const tag = tris > 10000 ? '⚠️ HIGH' : tris > 3000 ? '🟡 MID' : '✅ LOW';
            console.log(`[ResourceCache] ${tag} "${label}" → ${tris.toLocaleString()} tris, ${meshes} meshes, ${texDownscaled} tex ↓`);
        }
    }

    private downscaleTexture(texture: THREE.Texture | null): number {
        if (!texture?.image) return 0;
        // texture.image can be HTMLImageElement, ImageBitmap, or HTMLVideoElement
        const img = texture.image as HTMLImageElement & { width?: number; height?: number };
        const w: number = img.width || 0;
        const h: number = img.height || 0;
        if (w <= MAX_TEXTURE_SIZE && h <= MAX_TEXTURE_SIZE) return 0;

        const scale = MAX_TEXTURE_SIZE / Math.max(w, h);
        const nw = Math.floor(w * scale), nh = Math.floor(h * scale);
        try {
            let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
            let canvas: HTMLCanvasElement | OffscreenCanvas;
            if (typeof OffscreenCanvas !== 'undefined') {
                canvas = new OffscreenCanvas(nw, nh);
                ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | null;
            } else {
                canvas = document.createElement('canvas');
                canvas.width = nw;
                canvas.height = nh;
                ctx = canvas.getContext('2d');
            }
            if (!ctx) return 0;
            ctx.drawImage(img as CanvasImageSource, 0, 0, nw, nh);
            texture.image = canvas;
            texture.needsUpdate = true;
            return 1;
        } catch { return 0; }
    }

    /** Build the full CDN URL from a relative or absolute GLB path. */
    resolveUrl(source: string): string {
        const def = AssetRegistry[source];
        const raw = def ? def.glbSource : source;

        if (raw.startsWith('http') || raw.startsWith('blob:') || raw.startsWith('data:')) {
            return raw;
        }
        const base = import.meta.env.VITE_BLOB_BASE_URL ?? '';
        const apiKey = import.meta.env.VITE_BLOB_KEY ?? '';
        const b = base.endsWith('/') ? base : `${base}/`;
        const rel = raw.startsWith('/') ? raw.slice(1) : raw;
        return `${b}${rel}${apiKey}`;
    }

    // ── Public API ────────────────────────────────────────────────────────

    /** Synchronous check — true if already in memory cache. */
    isCached(source: string): boolean {
        return this.glbCache.has(source);
    }

    /**
     * Return a clone of a cached model without any async work.
     * Returns null if not in memory cache yet.
     */
    cloneFromCache(source: string): THREE.Group | null {
        const cached = this.glbCache.get(source);
        return cached ? cached.clone(true) : null;
    }

    /**
     * Parse + optimize + cache an ArrayBuffer that was already fetched
     * (e.g. by AssetStreamQueue). This is the hot path in streaming mode.
     */
    async parseFromBuffer(source: string, buffer: ArrayBuffer): Promise<THREE.Group> {
        // Check cache first — another call might have beaten us
        const existing = this.glbCache.get(source);
        if (existing) return existing.clone(true);

        // Coalesce concurrent parses for the same source
        const inflight = this.inflight.get(source);
        if (inflight) return (await inflight).clone(true);

        const promise = this.parseGLB(buffer, source).then(scene => {
            this.optimizeModel(scene, source);
            this.glbCache.set(source, scene);
            this.inflight.delete(source);
            // Persist to IDB in the background (non-blocking)
            set(source, buffer).catch(() => {/* storage quota — ignore */ });
            return scene;
        });
        this.inflight.set(source, promise);

        const scene = await promise;
        return scene.clone(true);
    }

    /**
     * Full load: memory → IDB → fetch → parse.
     * Kept for backward-compat and non-streaming paths.
     */
    async loadAsset(source: string): Promise<THREE.Group> {
        // 1. Memory cache
        const mem = this.glbCache.get(source);
        if (mem) return mem.clone(true);

        // 2. Coalesce
        const inflight = this.inflight.get(source);
        if (inflight) return (await inflight).clone(true);

        const promise = this._loadFull(source);
        this.inflight.set(source, promise);

        try {
            const scene = await promise;
            return scene.clone(true);
        } finally {
            this.inflight.delete(source);
        }
    }

    private async _loadFull(source: string): Promise<THREE.Group> {
        // IDB check
        const idbBuffer = await get<ArrayBuffer>(source);
        if (idbBuffer) {
            try {
                const scene = await this.parseGLB(idbBuffer, source);
                this.optimizeModel(scene, source);
                this.glbCache.set(source, scene);
                return scene;
            } catch (e) {
                console.warn(`[ResourceCache] IDB parse failed for ${source}, re-fetching...`, e);
            }
        }

        // Network fetch
        const url = this.resolveUrl(source);
        if (DEBUG) console.log(`[ResourceCache] Fetching ${source} → ${url}`);
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        const buffer = await res.arrayBuffer();

        // Persist to IDB
        await set(source, buffer).catch(() => {/* ignore quota */ });

        const scene = await this.parseGLB(buffer, source);
        this.optimizeModel(scene, source);
        this.glbCache.set(source, scene);
        return scene;
    }

    // ── Texture cache ─────────────────────────────────────────────────────

    private textureCache = new Map<string, THREE.Texture>();
    private textureLoader = new THREE.TextureLoader();

    async loadTexture(url: string): Promise<THREE.Texture> {
        const cached = this.textureCache.get(url);
        if (cached) return cached;
        const tex = await this.textureLoader.loadAsync(url);
        this.textureCache.set(url, tex);
        return tex;
    }

    clearMemory(): void {
        this.glbCache.clear();
        this.textureCache.clear();
    }
}

export const resourceCache = new ResourceCache();
