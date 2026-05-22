/**
 * WorkerAssetCache.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Worker-side equivalent of ResourceCache.
 *
 * ResourceCache cannot run in a Web Worker because it uses:
 *   • idb-keyval (relies on main-thread event loop quirks)
 *   • import.meta.env (VITE_BLOB_BASE_URL etc.)
 *   • document.createElement (for canvas fallback)
 *
 * This class replaces it inside the render worker with:
 *   • Memory cache (Map<url, THREE.Group>)                — instant clone
 *   • Raw IndexedDB via self.indexedDB                    — survives refresh
 *   • Inflight deduplication (Map<url, Promise>)          — no duplicate fetches
 *   • DRACOLoader (Google CDN decoder — same as ResourceCache)
 *   • Texture downscaling via OffscreenCanvas             — same logic
 *   • optimizeModel() triangle/mesh stats                 — DEV only
 *   • Concurrency limiter (max N parallel loads)          — prevents thread starvation
 *   • 404 failure cache (Set<url>)                        — prevents wasted retries
 *
 * Usage inside RenderSceneManager:
 *   const group = await workerAssetCache.load(url);
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

/** Basis Universal WASM transcoder path — points to files copied to /public */
const KTX2_TRANSCODER_PATH = '/basis/';


const DEBUG = import.meta.env.DEV;

/** Textures larger than this (in any dimension) are downscaled. */
// const MAX_TEX = 512;

/** IDB store identifiers */
const IDB_NAME = 'ZlendoWorkerGLB';
const IDB_STORE = 'glb';
const IDB_VERSION = 1;

/**
 * Maximum number of GLB loads (IDB read + network fetch + parse) that can
 * run concurrently.  Keeps the worker thread responsive so the render loop
 * doesn't freeze while 50+ assets load simultaneously.
 *
 * 4 is optimal: matches Chrome's per-origin connection limit for HTTP/1.1
 * while leaving enough CPU headroom for the render loop at 30+ fps.
 */
const MAX_CONCURRENT_LOADS = 4;

// ── IndexedDB helpers — CACHED connection (singleton per worker) ────────────

let _dbInstance: IDBDatabase | null = null;
let _dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Opens the IndexedDB database ONCE and caches the handle.
 * All subsequent calls return the same IDBDatabase instance.
 *
 * Previous implementation opened a new connection on every idbGet/idbSet call,
 * creating 100+ IPC round-trips for 50 assets.  This singleton pattern
 * eliminates all redundant connection openings.
 */
function openDB(): Promise<IDBDatabase> {
    if (_dbInstance) return Promise.resolve(_dbInstance);
    if (_dbPromise) return _dbPromise;

    _dbPromise = new Promise((resolve, reject) => {
        const req = self.indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
        req.onsuccess = () => {
            _dbInstance = req.result;
            // If the connection closes unexpectedly, clear the cache so the
            // next call re-opens it instead of returning a dead handle.
            _dbInstance.onclose = () => { _dbInstance = null; _dbPromise = null; };
            resolve(_dbInstance);
        };
        req.onerror = () => {
            _dbPromise = null; // allow retry on next call
            reject(req.error);
        };
    });
    return _dbPromise;
}

async function idbGet(url: string): Promise<ArrayBuffer | undefined> {
    try {
        const db = await openDB();
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(IDB_STORE, 'readonly');
            const req = tx.objectStore(IDB_STORE).get(url);
            req.onsuccess = () => resolve(req.result as ArrayBuffer | undefined);
            req.onerror = () => reject(req.error);
        });
    } catch { return undefined; }
}

async function idbSet(url: string, buf: ArrayBuffer): Promise<void> {
    try {
        const db = await openDB();
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            const req = tx.objectStore(IDB_STORE).put(buf, url);
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
        });
    } catch { /* quota — ignore */ }
}

// ── WorkerAssetCache ─────────────────────────────────────────────────────────

export class WorkerAssetCache {
    private memCache = new Map<string, THREE.Group>(); // url → template (never in scene)
    private inflight = new Map<string, Promise<THREE.Group>>();

    /**
     * URLs that returned 404 or non-GLB content.  Prevents wasted network
     * requests for LOD URLs (_LOD0.glb, _LOD1.glb) that don't exist.
     * Persists for the lifetime of the worker (cleared on full page reload).
     */
    private _failedUrls = new Set<string>();

    private loader: GLTFLoader;
    private draco: DRACOLoader;
    private ktx2: KTX2Loader;

    // ── Concurrency limiter ──────────────────────────────────────────────
    private _activeLoads = 0;
    private _queue: Array<{ resolve: (v: THREE.Group) => void; reject: (e: any) => void; url: string; priority: number }> = [];

    constructor() {
        this.draco = new DRACOLoader();
        this.draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
        this.draco.setDecoderConfig({ type: 'js' });
        this.draco.preload();

        // KTX2Loader — decodes Basis Universal compressed textures inside GLBs.
        // detectSupport() is called lazily when the renderer is available.
        this.ktx2 = new KTX2Loader();
        this.ktx2.setTranscoderPath(KTX2_TRANSCODER_PATH);

        this.loader = new GLTFLoader();
        this.loader.setDRACOLoader(this.draco);
        this.loader.setKTX2Loader(this.ktx2);
    }

    /**
     * Must be called once the THREE.WebGLRenderer is ready (after INIT in render.worker).
     * KTX2Loader queries the GPU to pick the optimal compressed texture format
     * (ASTC on mobile, DXT/BCn on desktop, ETC1S as universal fallback).
     */
    setRenderer(renderer: THREE.WebGLRenderer): void {
        this.ktx2.detectSupport(renderer);
    }

    /** Expose the singleton KTX2Loader so TextureManager can reuse it. */
    getKTX2Loader(): KTX2Loader {
        return this.ktx2;
    }

    // ── Public API ────────────────────────────────────────────────────────

    /** Returns a deep clone ready to add to scene. */
    async load(url: string, priority: number = 1000): Promise<THREE.Group> {
        // 0. Fast-reject: URL previously returned 404 or invalid content
        if (this._failedUrls.has(url)) {
            throw new Error(`[WorkerAssetCache] Skipping previously failed URL: ${url}`);
        }

        // 1. Memory hit
        const mem = this.memCache.get(url);
        if (mem) return mem.clone(true) as THREE.Group;

        // 2. Coalesce concurrent requests for the same URL
        const existing = this.inflight.get(url);
        if (existing) {
            this.setPriority(url, priority);
            return (await existing).clone(true) as THREE.Group;
        }

        // 3. Throttled load — wait for a concurrency slot
        const promise = this._enqueue(url, priority);
        this.inflight.set(url, promise);

        try {
            const template = await promise;
            return template.clone(true) as THREE.Group;
        } finally {
            this.inflight.delete(url);
        }
    }

    /** Dynamically update priority for an item still in the pending queue. Lower number = higher priority. */
    setPriority(url: string, priority: number): void {
        const item = this._queue.find(q => q.url === url);
        if (item) {
            item.priority = priority;
        }
    }

    /** Synchronous clone — only works if already in memory cache. */
    cloneSync(url: string): THREE.Group | null {
        const cached = this.memCache.get(url);
        return cached ? cached.clone(true) as THREE.Group : null;
    }

    isCached(url: string): boolean {
        return this.memCache.has(url);
    }

    getInflightCount(): number {
        return this.inflight.size;
    }

    dispose(): void {
        this.memCache.forEach(g => this._disposeGroup(g));
        this.memCache.clear();
        this.draco.dispose();
        this.ktx2.dispose();
    }

    // ── Concurrency limiter ───────────────────────────────────────────────

    /**
     * Enqueue a load request.  If we're under the concurrency limit, start
     * immediately.  Otherwise, park the request and process it when a slot
     * frees up.
     *
     * This prevents 50+ simultaneous GLB parses from starving the render loop.
     * The queue is sorted by priority so closest visible items load first.
     */
    private _enqueue(url: string, priority: number): Promise<THREE.Group> {
        return new Promise<THREE.Group>((resolve, reject) => {
            if (this._activeLoads < MAX_CONCURRENT_LOADS) {
                this._activeLoads++;
                this._runLoad(url).then(resolve, reject).finally(() => this._onLoadComplete());
            } else {
                this._queue.push({ resolve, reject, url, priority });
            }
        });
    }

    private _onLoadComplete(): void {
        this._activeLoads--;
        // Drain the queue — start the next pending load
        if (this._queue.length > 0 && this._activeLoads < MAX_CONCURRENT_LOADS) {
            // Sort by priority (lowest number first)
            this._queue.sort((a, b) => a.priority - b.priority);
            const next = this._queue.shift()!;
            this._activeLoads++;
            this._runLoad(next.url).then(next.resolve, next.reject).finally(() => this._onLoadComplete());
        }
    }

    /**
     * Actually perform the load (IDB check → network fetch → parse → optimize).
     * This is the work function that the concurrency limiter gates.
     */
    private async _runLoad(url: string): Promise<THREE.Group> {
        try {
            return await this._fetch(url);
        } catch (e) {
            // Only permanently cache 404s for LOD-variant files (_LOD0.glb, _LOD1.glb).
            // These are expected to be missing for older assets and will never appear.
            // Base GLB URLs may fail transiently (auth expiry, network) and should
            // be retried on the next load() call rather than blocked forever.
            const isLodVariant = /_LOD\d+\.glb/i.test(url);
            if (isLodVariant) {
                this._failedUrls.add(url);
            }
            throw e;
        }
    }

    // ── Private ───────────────────────────────────────────────────────────

    /**
     * Resolve a raw GLB path to a full Azure Blob CDN URL.
     * Mirrors getFullImageUrl() from imageUtils.ts exactly so the worker
     * uses the same URL construction as the rest of the app.
     *
     * Logic:
     *   1. Already absolute (https://, blob://, data://) → return as-is
     *   2. Relative path → prepend VITE_BLOB_BASE_URL (fallback: Azure dev container)
     *   3. Append VITE_BLOB_KEY SAS token unless URL already has sig/sv params
     */
    private resolveUrl(source: string): string {
        if (source.startsWith('blob:') || source.startsWith('data:')) return source;

        const apiKeyRaw = (import.meta.env.VITE_BLOB_KEY as string | undefined) ?? '';
        const apiKey = apiKeyRaw.startsWith('?') ? apiKeyRaw.substring(1) : apiKeyRaw;

        let urlStr = source;
        if (!source.startsWith('http')) {
            // Local test room assets
            if (source.startsWith('/src/TestRoom/')) {
                return source;
            }

            const basePath = (import.meta.env.VITE_BLOB_BASE_URL as string | undefined)
                ?? 'https://zrealtystoragedev.blob.core.windows.net/';
            const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
            const relUrl = source.startsWith('/') ? source.substring(1) : source;
            urlStr = `${base}${relUrl}`;
        }

        try {
            const urlObj = new URL(urlStr);
            // Don't double-append SAS token if already present
            if (urlObj.searchParams.has('sig') || urlObj.searchParams.has('sv')) return urlStr;
            if (apiKey) {
                const sep = urlStr.includes('?') ? '&' : '?';
                return `${urlStr}${sep}${apiKey}`;
            }
            return urlStr;
        } catch {
            return urlStr;
        }
    }

    private async _fetch(url: string): Promise<THREE.Group> {
        // 3. IDB cache (survives page refresh)
        const idbBuf = await idbGet(url);
        if (idbBuf) {
            try {
                const scene = await this._parse(idbBuf);
                // this._optimize(scene, url);
                this.memCache.set(url, scene);
                return scene;
            } catch (e) {
                if (DEBUG) console.warn('[WorkerAssetCache] IDB parse failed, re-fetching:', url, e);
            }
        }

        // 4. Network fetch
        const resolved = this.resolveUrl(url);
        if (DEBUG) console.log('[WorkerAssetCache] Fetching:', url, '→', resolved);
        const res = await fetch(resolved);
        if (!res.ok) throw new Error(`[WorkerAssetCache] HTTP ${res.status} for ${resolved}`);

        // Guard: Vite dev-server SPA fallback returns index.html with 200 OK
        // for unknown paths. Detect this before handing binary to GLTFLoader.
        const ct = res.headers.get('content-type') ?? '';
        if (ct.includes('text/html')) {
            throw new Error(`[WorkerAssetCache] Server returned HTML for ${resolved} — file not found on server.`);
        }
        const buf = await res.arrayBuffer();

        // Extra safeguard: GLB files start with magic bytes 0x676C5446 ("glTF").
        // If the first 4 bytes are something else the parse would crash anyway.
        const magic = new Uint32Array(buf, 0, 1)[0];
        if (magic !== 0x46546C67) { // 'glTF' little-endian
            // Could be a GLTF JSON — allow it. Could be HTML/other — reject.
            const text = new TextDecoder().decode(buf.slice(0, 15));
            if (text.trimStart().startsWith('<')) {
                throw new Error(`[WorkerAssetCache] Non-GLB response for ${resolved} (got: "${text.slice(0, 40)}")`);
            }
        }

        // Persist to IDB (non-blocking)
        idbSet(url, buf).catch(() => {/* quota */ });

        const scene = await this._parse(buf);
        // this._optimize(scene, url);
        this.memCache.set(url, scene);
        return scene;
    }

    private _parse(buffer: ArrayBuffer): Promise<THREE.Group> {
        return new Promise<THREE.Group>((resolve, reject) => {
            this.loader.parse(
                buffer, '',
                (gltf: GLTF) => resolve(gltf.scene as THREE.Group),
                reject,
            );
        });
    }

    /** Mirror of ResourceCache.optimizeModel — shadows + texture downscale. */
    // private _optimize(model: THREE.Group, label: string): void {
    //     let tris = 0; let meshes = 0; let texDown = 0;
    //     model.updateMatrixWorld(true);
    //     model.traverse(child => {
    //         const mesh = child as THREE.Mesh;
    //         if (!mesh.isMesh) return;
    //         meshes++;
    //         mesh.castShadow = true;
    //         mesh.receiveShadow = true;
    //         const geo = mesh.geometry;
    //         const pc = geo.attributes.position?.count ?? 0;
    //         tris += geo.index ? geo.index.count / 3 : pc / 3;

    //         const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    //         for (const mat of mats) {
    //             const m = mat as THREE.MeshStandardMaterial;
    //             texDown += this._downscaleTex(m.map);
    //             texDown += this._downscaleTex(m.normalMap);
    //             texDown += this._downscaleTex(m.roughnessMap);
    //             texDown += this._downscaleTex(m.metalnessMap);
    //             texDown += this._downscaleTex(m.aoMap);
    //             texDown += this._downscaleTex(m.emissiveMap);
    //         }
    //     });

    //     if (DEBUG) {
    //         const tag = tris > 10000 ? '⚠️ HIGH' : tris > 3000 ? '🟡 MID' : '✅ LOW';
    //         console.log(`[WorkerAssetCache] ${tag} "${label}" → ${tris.toLocaleString()} tris, ${meshes} meshes, ${texDown} tex↓`);
    //     }
    // }

    /** Downscale any texture larger than MAX_TEX using OffscreenCanvas. */
    // private _downscaleTex(texture: THREE.Texture | null): number {
    //     if (!texture?.image) return 0;
    //     const img = texture.image as { width?: number; height?: number };
    //     const w = img.width ?? 0;
    //     const h = img.height ?? 0;
    //     if (w <= MAX_TEX && h <= MAX_TEX) return 0;

    //     const scale = MAX_TEX / Math.max(w, h);
    //     const nw = Math.floor(w * scale);
    //     const nh = Math.floor(h * scale);

    //     try {
    //         // OffscreenCanvas is always available inside a Web Worker
    //         const canvas = new OffscreenCanvas(nw, nh);
    //         const ctx = canvas.getContext('2d');
    //         if (!ctx) return 0;
    //         ctx.drawImage(img as CanvasImageSource, 0, 0, nw, nh);
    //         texture.image = canvas;
    //         texture.needsUpdate = true;
    //         return 1;
    //     } catch { return 0; }
    // }

    private _disposeGroup(g: THREE.Group): void {
        g.traverse(child => {
            const m = child as THREE.Mesh;
            if (!m.isMesh) return;
            m.geometry?.dispose();
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            mats.forEach(mat => mat?.dispose());
        });
    }
}

/** Singleton — one instance per worker. */
export const workerAssetCache = new WorkerAssetCache();
