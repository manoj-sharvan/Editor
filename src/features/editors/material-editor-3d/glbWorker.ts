/**
 * Web Worker for GLB blob fetching + IndexedDB caching.
 *
 * Runs network I/O and IndexedDB reads/writes off the main thread so the
 * editor UI stays responsive while large GLB assets are downloaded.
 *
 * Messages IN:  { type: 'fetch', id, rawUrl, blobBaseUrl, sasToken }
 * Messages OUT: { type: 'result', id, blobBuffer, mimeType }
 *             | { type: 'error', id, message }
 *             | { type: 'cached', id, blobBuffer, mimeType }
 */

const DB_NAME = 'ZRealtyAssetCache';
const DB_VERSION = 2;
const STORE_NAME = 'blobs';

/* ── IndexedDB helpers (inline — workers can't import from main bundle) ── */

function openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result);
        req.onupgradeneeded = (e) => {
            const db = (e.target as IDBOpenDBRequest).result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                const store = db.createObjectStore(STORE_NAME, { keyPath: 'url' });
                store.createIndex('timestamp', 'timestamp', { unique: false });
            }
            if (!db.objectStoreNames.contains('materials')) {
                const matStore = db.createObjectStore('materials', { keyPath: 'url' });
                matStore.createIndex('timestamp', 'timestamp', { unique: false });
            }
        };
    });
}

async function idbGet(db: IDBDatabase, key: string): Promise<Blob | null> {
    return new Promise((resolve) => {
        const tx = db.transaction([STORE_NAME], 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => {
            const entry = req.result;
            resolve(entry?.blob ?? null);
        };
        req.onerror = () => resolve(null);
    });
}

async function idbSet(db: IDBDatabase, key: string, blob: Blob): Promise<void> {
    return new Promise((resolve) => {
        const tx = db.transaction([STORE_NAME], 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put({ url: key, blob, timestamp: Date.now(), size: blob.size });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve(); // don't fail on cache write errors
    });
}

/* ── URL helpers ── */

function buildFullUrl(rawUrl: string, blobBaseUrl: string): string {
    if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) return rawUrl;
    if (rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) return rawUrl;
    const base = blobBaseUrl.endsWith('/') ? blobBaseUrl.slice(0, -1) : blobBaseUrl;
    const path = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
    return `${base}${path}`;
}

function getCacheKey(url: string): string {
    try {
        const u = new URL(url);
        u.search = '';
        return u.toString();
    } catch {
        return url;
    }
}

/* ── Main fetch logic ── */

async function fetchGlbBlob(
    rawUrl: string,
    blobBaseUrl: string,
    sasToken: string,
): Promise<{ buffer: ArrayBuffer; mimeType: string; fromCache: boolean }> {
    const fullUrl = buildFullUrl(rawUrl, blobBaseUrl);
    const cacheKey = getCacheKey(fullUrl);

    // Append SAS token for Azure Blob Storage
    let fetchUrl = fullUrl;
    try {
        const u = new URL(fullUrl);
        if (u.host.includes('blob.core.windows.net') && sasToken) {
            u.search = '';
            fetchUrl = `${u.toString()}?${sasToken}`;
        }
    } catch { /* use fullUrl */ }

    // Step 1: Check IndexedDB
    let db: IDBDatabase;
    try {
        db = await openDB();
    } catch {
        // IndexedDB unavailable — go straight to network
        const resp = await fetch(fetchUrl);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        return { buffer: await blob.arrayBuffer(), mimeType: blob.type, fromCache: false };
    }

    const cached = await idbGet(db, cacheKey);
    if (cached) {
        return { buffer: await cached.arrayBuffer(), mimeType: cached.type || 'model/gltf-binary', fromCache: true };
    }

    // Step 2: Fetch from network
    const resp = await fetch(fetchUrl);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
    const blob = await resp.blob();

    // Step 3: Cache in IndexedDB (fire-and-forget)
    idbSet(db, cacheKey, blob).catch(() => {});

    return { buffer: await blob.arrayBuffer(), mimeType: blob.type || 'model/gltf-binary', fromCache: false };
}

/* ── Message handler ── */

self.onmessage = async (e: MessageEvent) => {
    const { type, id, rawUrl, blobBaseUrl, sasToken } = e.data;
    if (type !== 'fetch') return;

    try {
        const { buffer, mimeType, fromCache } = await fetchGlbBlob(rawUrl, blobBaseUrl, sasToken);
        (self as unknown as Worker).postMessage(
            { type: fromCache ? 'cached' : 'result', id, blobBuffer: buffer, mimeType },
            [buffer], // transfer ownership for zero-copy
        );
    } catch (err: any) {
        (self as unknown as Worker).postMessage({ type: 'error', id, message: err.message ?? String(err) });
    }
};
