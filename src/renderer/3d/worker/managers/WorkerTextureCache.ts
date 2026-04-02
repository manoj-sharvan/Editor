/**
 * WorkerTextureCache.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Worker-safe texture loader for floor / ceiling materials.
 *
 * Rules (same as WorkerAssetCache's design rationale):
 *   ✅  fetch() + createImageBitmap() — both available in Web Workers
 *   ✅  OffscreenCanvas — available in Web Workers
 *   ❌  idb-keyval — banned (uses window.IDBKeyRange at module-load time)
 *   ❌  document.createElement — banned in workers
 *
 * Keeps a memory-only cache. Textures are small (~100–500 KB) and session-lived.
 * URL resolution mirrors WorkerAssetCache.resolveUrl() exactly.
 */

import * as THREE from 'three';
import { workerAssetCache } from '../WorkerAssetCache';

const DEBUG = import.meta.env.DEV;

// ── URL resolver (mirrors WorkerAssetCache) ───────────────────────────────────

function resolveTextureUrl(source: string): string {
    if (!source) return source;
    if (source.startsWith('blob:') || source.startsWith('data:') || source.startsWith('http')) {
        return source;
    }
    const basePath = (import.meta.env.VITE_BLOB_BASE_URL as string | undefined)
        ?? 'https://zrealtystoragedev.blob.core.windows.net/';
    const apiKeyRaw = (import.meta.env.VITE_BLOB_KEY as string | undefined) ?? '';
    const apiKey = apiKeyRaw.startsWith('?') ? apiKeyRaw.substring(1) : apiKeyRaw;
    const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
    const relUrl = source.startsWith('/') ? source.substring(1) : source;
    let urlStr = `${base}${relUrl}`;
    if (apiKey) {
        const sep = urlStr.includes('?') ? '&' : '?';
        urlStr = `${urlStr}${sep}${apiKey}`;
    }
    return urlStr;
}

// ── Public types ──────────────────────────────────────────────────────────────

export interface TextureLoadOpts {
    repeatX: number;
    repeatY: number;
    rotation: number;  // radians
    flipY: boolean;
}

// ── WorkerTextureCache ────────────────────────────────────────────────────────

class WorkerTextureCache {
    private cache = new Map<string, THREE.Texture>();
    private inflight = new Map<string, Promise<THREE.Texture>>();

    /**
     * Load a texture from a URL. Returns a Promise<Texture>.
     * Concurrent requests for the same key are coalesced.
     */
    async load(url: string, opts: TextureLoadOpts): Promise<THREE.Texture> {
        const key = `${url}|${opts.repeatX}|${opts.repeatY}|${opts.rotation}|${opts.flipY ? 1 : 0}`;
        const cached = this.cache.get(key);
        if (cached) return cached;

        const existing = this.inflight.get(key);
        if (existing) return existing;

        const promise = this._fetchTex(url, opts, key);
        this.inflight.set(key, promise);
        try {
            return await promise;
        } finally {
            this.inflight.delete(key);
        }
    }

    private async _fetchTex(url: string, opts: TextureLoadOpts, key: string): Promise<THREE.Texture> {
        const resolved = resolveTextureUrl(url);
        if (DEBUG) console.log('[WorkerTextureCache] Fetching texture:', resolved);

        let tex: THREE.Texture;

        if (resolved.toLowerCase().includes('.ktx2')) {
            // Use the shared KTX2Loader from workerAssetCache for BASIS textures
            const loader = workerAssetCache.getKTX2Loader();
            tex = await loader.loadAsync(resolved);
        } else {
            // Standard fetch + createImageBitmap for JPG/PNG/WEBP
            const res = await fetch(resolved);
            if (!res.ok) throw new Error(`[WorkerTextureCache] HTTP ${res.status} for ${resolved}`);
            const blob = await res.blob();
            const bitmap = await createImageBitmap(blob);
            tex = new THREE.Texture(bitmap as unknown as HTMLImageElement);
        }

        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(opts.repeatX, opts.repeatY);
        tex.rotation = opts.rotation;
        tex.flipY = opts.flipY;
        tex.needsUpdate = true;

        this.cache.set(key, tex);
        return tex;
    }

    createDefaultPaving(): THREE.Texture {
        const W = 512;
        const H = 512;
        const canvas = new OffscreenCanvas(W, H);
        const ctx = canvas.getContext('2d', { alpha: false })!;

        // Base fill (This is the GAP / Crevice color)
        ctx.fillStyle = '#9b8f7e'; // darker, very visible grout
        ctx.fillRect(0, 0, W, H);

        const colW = 128;  // Thicker planks (W/4)
        const rowH = 256;  // Plank length (H/2)
        const gap = 8;     // Wide gap

        for (let x = 0; x < W; x += colW) {
            let colIndex = x / colW;
            const offsets = [0, 85, 170, 42]; // Staggering for 4 columns
            const offset = offsets[colIndex % 4];
            
            for (let y = -rowH; y < H; y += rowH) {
                const drawY = y + offset;
                
                const vary = Math.random() * 20 - 10;
                const r = Math.min(255, Math.max(0, 212 + vary));
                const g = Math.min(255, Math.max(0, 199 + vary));
                const b = Math.min(255, Math.max(0, 181 + vary));
                const plankColor = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
                
                const px = x + gap/2;
                const py = drawY + gap/2;
                const pw = colW - gap;
                const ph = rowH - gap;

                ctx.fillStyle = plankColor;
                ctx.fillRect(px, py, pw, ph);
                
                ctx.fillStyle = `rgba(0,0,0,0.035)`;
                for (let i = 0; i < 12; i++) {
                    const lineX = px + Math.random() * pw;
                    ctx.fillRect(lineX, py, 1, ph);
                }

                ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
                ctx.fillRect(px, py, pw, 3);
                ctx.fillRect(px, py, 3, ph);
                
                ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
                ctx.fillRect(px, py + ph - 3, pw, 3);
                ctx.fillRect(px + pw - 3, py, 3, ph);
                
                if (drawY + rowH > H) {
                    const wrapY = drawY - H;
                    const wpy = wrapY + gap/2;
                    ctx.fillStyle = plankColor;
                    ctx.fillRect(px, wpy, pw, ph);
                    
                    ctx.fillStyle = `rgba(0,0,0,0.035)`;
                    for (let i = 0; i < 12; i++) {
                       const lineX = px + Math.random() * pw;
                       ctx.fillRect(lineX, wpy, 1, ph);
                    }
                    
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
                    ctx.fillRect(px, wpy, pw, 3);
                    ctx.fillRect(px, wpy, 3, ph);
                    
                    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
                    ctx.fillRect(px, wpy + ph - 3, pw, 3);
                    ctx.fillRect(px + pw - 3, wpy, 3, ph);
                }
            }
        }

        // THREE.CanvasTexture handles OffscreenCanvas correctly in Web Workers
        const tex = new THREE.CanvasTexture(canvas as any);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        // 512x512 with repeat=1 covers 1 physical meter.
        // Therefore, plank width = 1/8 m = 12.5 cm. Plank length = 1/2 m = 50 cm.
        // This is perfectly scaled!
        tex.repeat.set(1, 1);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4; // Make it look sharp at glancing angles
        tex.needsUpdate = true;
        return tex;
    }

    dispose(): void {
        this.cache.forEach(t => t.dispose());
        this.cache.clear();
    }
}

/** Singleton — one instance per worker thread. */
export const workerTextureCache = new WorkerTextureCache();
