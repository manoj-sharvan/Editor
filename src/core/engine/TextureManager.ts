import * as THREE from 'three';
import { get, set } from 'idb-keyval';

/**
 * High-Performance Texture Management
 * ⚡ Off-main-thread decoding via createImageBitmap
 * 🧠 Memoized Shared Textures (Proper Three.js Pattern)
 * 💾 Persistence via IndexedDB
 */

const DEBUG = import.meta.env.DEV;
const textureCache = new Map<string, THREE.Texture>();
const MAX_TEXTURES = 50;

/**
 * Main function to get a texture. 
 * Returns a texture object IMMEDIATELY. 
 * The image data is loaded asynchronously and injected into the object.
 * This pattern ensures that material clones automatically receive the texture.
 */
export function getSmartTexture(
    url: string,
    repeatX = 1,
    repeatY = 1,
    renderer?: THREE.WebGLRenderer
): THREE.Texture {
    const cacheKey = `tex_${url}_${repeatX}_${repeatY}`;
    const idbKey = `blob_${url}`;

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

    // 3. Initiate Async Load Flow
    initiateAsyncLoad(texture, url, idbKey);

    // 4. Save to cache and manage limits
    maintainCacheLimit();
    textureCache.set(cacheKey, texture);

    return texture;
}

/**
 * The async heart: Cache -> IndexedDB -> Fetch
 */
async function initiateAsyncLoad(texture: THREE.Texture, url: string, idbKey: string) {
    try {
        // A. Try IndexedDB first
        const storedBlob = await get(idbKey);
        if (storedBlob instanceof Blob) {
            if (DEBUG) console.log(`[TextureManager] IndexedDB Hit: ${url}`);
            await applyBlobToTexture(texture, storedBlob);
            return;
        }

        // B. Fetch from Network
        const basePath = import.meta.env.VITE_BLOB_BASE_URL || '';
        const apiKey = import.meta.env.VITE_BLOB_KEY || '';
        const base = basePath.endsWith('/') ? basePath : `${basePath}/`;

        let fullUrl = url;
        // If it's a relative path, construct full URL with base and API key
        if (!url.startsWith('http') && !url.startsWith('blob:') && !url.startsWith('data:')) {
            const relUrl = url.startsWith('/') ? url.substring(1) : url;
            fullUrl = `${base}${relUrl}${apiKey}`;
        } else if (url.startsWith('http')) {
            fullUrl = `${url}${apiKey}`;
        }

        if (DEBUG) console.log(`[TextureManager] Downloading: ${fullUrl}`);

        const response = await fetch(fullUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const blob = await response.blob();

        // Persist for next session
        await set(idbKey, blob);

        // Apply to GPU
        await applyBlobToTexture(texture, blob);

    } catch (e) {
        console.error(`[TextureManager] Failed to load ${url}:`, e);
        // Fallback: Set a 1x1 magenta "error" pixel so it's visible something is wrong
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
        } catch(fallbackErr) {}
    }
}

/**
 * Decodes blob via createImageBitmap and uploads to texture
 */
async function applyBlobToTexture(texture: THREE.Texture, blob: Blob) {
    const bitmap = await createImageBitmap(blob);
    texture.image = bitmap;
    texture.needsUpdate = true;
    if (DEBUG) console.log(`[TextureManager] Texture Ready: ${texture.name}`);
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
