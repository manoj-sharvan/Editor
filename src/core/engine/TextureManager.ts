import * as THREE from 'three';
import { get, set } from 'idb-keyval';

/**
 * High-Performance Texture Management
 * ⚡ Off-main-thread decoding via createImageBitmap
 * 🧠 Memoized Shared Textures (Proper Three.js Pattern)
 * 💾 Persistence via IndexedDB
 * 🪄 KTX2 / Basis Universal support for GPU-compressed textures
 */

const DEBUG = import.meta.env.DEV;
const textureCache = new Map<string, THREE.Texture>();
const MAX_TEXTURES = 50;

// ── KTX2 Loader reference ─────────────────────────────────────────────────────
// Injected lazily from WorkerAssetCache after the renderer is available.
// We store it as a module-level singleton so it can be shared by all consumers.
let _ktx2Loader: import('three/addons/loaders/KTX2Loader.js').KTX2Loader | null = null;

/**
 * Called by render.worker.ts after the WebGLRenderer is ready.
 * Injects the already-initialized KTX2Loader (with detectSupport already called)
 * so we never create a second transcoder instance.
 */
export function setKTX2Loader(loader: import('three/addons/loaders/KTX2Loader.js').KTX2Loader): void {
    _ktx2Loader = loader;
}

export function getKTX2Loader(): import('three/addons/loaders/KTX2Loader.js').KTX2Loader | null {
    return _ktx2Loader;
}

// ── URL helpers ───────────────────────────────────────────────────────────────

function isKTX2(url: string): boolean {
    return url.toLowerCase().includes('.ktx2');
}

function resolveFullUrl(url: string): string {
    if (url.startsWith('http') || url.startsWith('blob:') || url.startsWith('data:')) {
        // Append SAS key if it's a remote URL without one
        const apiKey = import.meta.env.VITE_BLOB_KEY || '';
        if (apiKey && url.startsWith('http') && !url.includes('sig=') && !url.includes('sv=')) {
            return `${url}${apiKey}`;
        }
        return url;
    }
    const basePath = import.meta.env.VITE_BLOB_BASE_URL || '';
    const apiKey = import.meta.env.VITE_BLOB_KEY || '';
    const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
    const relUrl = url.startsWith('/') ? url.substring(1) : url;
    return `${base}${relUrl}${apiKey}`;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Main function to get a texture.
 * Returns a texture object IMMEDIATELY.
 * The image data is loaded asynchronously and injected into the object.
 *
 * Supports:
 *  - Standard web formats (JPG, PNG, WebP, AVIF) via createImageBitmap
 *  - KTX2 / Basis Universal compressed textures via KTX2Loader
 */
export function getSmartTexture(
    url: string,
    repeatX = 1,
    repeatY = 1,
    renderer?: THREE.WebGLRenderer
): THREE.Texture {
    const cacheKey = `tex_${url}_${repeatX}_${repeatY}`;

    // 1. Return from Memory Cache if available
    if (textureCache.has(cacheKey)) {
        if (DEBUG) console.log(`[TextureManager] Memory Cache Hit: ${url}`);
        return textureCache.get(cacheKey)!;
    }

    // 2. Create an empty "Proxy" texture object immediately (Sync)
    const texture = new THREE.Texture();
    texture.name = url;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 8;

    // 3. Route to the correct async loader based on format
    if (isKTX2(url)) {
        _loadKTX2Async(texture, url);
    } else {
        initiateAsyncLoad(texture, url);
    }

    // 4. Save to cache and manage limits
    maintainCacheLimit();
    textureCache.set(cacheKey, texture);

    return texture;
}

// ── KTX2 async load path ─────────────────────────────────────────────────────

async function _loadKTX2Async(texture: THREE.Texture, url: string): Promise<void> {
    if (!_ktx2Loader) {
        console.warn('[TextureManager] KTX2Loader not yet available — skipping KTX2 texture:', url);
        _applyErrorPixel(texture);
        return;
    }

    try {
        const fullUrl = resolveFullUrl(url);
        if (DEBUG) console.log(`[TextureManager] Loading KTX2: ${fullUrl}`);

        // KTX2Loader.loadAsync() returns a CompressedTexture already GPU-ready.
        const ktxTex = await _ktx2Loader.loadAsync(fullUrl);
        // Copy KTX2 decoded data into our proxy texture so callers that already
        // hold the reference automatically get the image.
        texture.image = (ktxTex as any).image;
        texture.mipmaps = (ktxTex as any).mipmaps ?? [];
        texture.format = (ktxTex as any).format;
        texture.type = (ktxTex as any).type;
        (texture as any).isCompressed = (ktxTex as any).isCompressed ?? false;
        texture.needsUpdate = true;
        ktxTex.dispose(); // let three.js GC the intermediate object
        if (DEBUG) console.log(`[TextureManager] KTX2 Texture Ready: ${url}`);
    } catch (e) {
        console.error(`[TextureManager] KTX2 load failed for ${url}:`, e);
        _applyErrorPixel(texture);
    }
}

// ── Standard (JPEG/PNG/WebP) async load path ─────────────────────────────────

async function initiateAsyncLoad(texture: THREE.Texture, url: string) {
    const idbKey = `blob_${url}`;
    try {
        // A. Try IndexedDB first
        const storedBlob = await get(idbKey);
        if (storedBlob instanceof Blob) {
            if (DEBUG) console.log(`[TextureManager] IndexedDB Hit: ${url}`);
            await applyBlobToTexture(texture, storedBlob);
            return;
        }

        // B. Fetch from Network
        const fullUrl = resolveFullUrl(url);
        if (DEBUG) console.log(`[TextureManager] Downloading: ${fullUrl}`);
        const response = await fetch(fullUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();

        // Persist for next session
        await set(idbKey, blob);

        await applyBlobToTexture(texture, blob);

    } catch (e) {
        console.error(`[TextureManager] Failed to load ${url}:`, e);
        _applyErrorPixel(texture);
    }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function applyBlobToTexture(texture: THREE.Texture, blob: Blob) {
    const bitmap = await createImageBitmap(blob);
    texture.image = bitmap;
    texture.needsUpdate = true;
    if (DEBUG) console.log(`[TextureManager] Texture Ready: ${texture.name}`);
}

function _applyErrorPixel(texture: THREE.Texture): void {
    try {
        const canvas = 'OffscreenCanvas' in globalThis
            ? new OffscreenCanvas(1, 1)
            : document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
        if (ctx) {
            ctx.fillStyle = '#ff00ff';
            ctx.fillRect(0, 0, 1, 1);
            texture.image = canvas;
            texture.needsUpdate = true;
        }
    } catch (_) { }
}

function maintainCacheLimit() {
    if (textureCache.size >= MAX_TEXTURES) {
        const firstKey = textureCache.keys().next().value;
        if (firstKey) {
            const tex = textureCache.get(firstKey);
            tex?.dispose();
            textureCache.delete(firstKey);
        }
    }
}

export function disposeAllTextures() {
    textureCache.forEach(t => t.dispose());
    textureCache.clear();
}
