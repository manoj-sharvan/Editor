/**
 * Fetch a blob URL with IndexedDB caching.
 *
 * Strategy:
 * 1. Check IndexedDB cache first (persistent, not in JS memory)
 * 2. Fetch from network
 * 3. Store in IndexedDB for instant future loads
 *
 * Returns a blob: URL (URL.createObjectURL) — caller should revoke when done.
 */
import { idbStorage } from './indexedDBStorage';
import { AZURE_BLOB_HOST, DEFAULT_BLOB_BASE_URL } from '../constants/blobConstants';

/** Strip SAS token query string for consistent cache keys */
function getCacheKey(url: string): string {
    try {
        const uri = new URL(url);
        uri.search = '';
        return uri.toString();
    } catch {
        return url;
    }
}

/** Read the VITE_BLOB_KEY SAS token */
function getSasToken(): string {
    const raw = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BLOB_KEY) || '';
    return raw.startsWith('?') ? raw.slice(1) : raw;
}

/** In-flight fetch dedup — prevents multiple fetches for the same asset */
const inFlightFetches = new Map<string, Promise<string>>();

export async function fetchBlobUrl(url: string): Promise<string> {
    if (!url) throw new Error('fetchBlobUrl: empty URL');

    // Already a blob or data URL — return as-is
    if (url.startsWith('blob:') || url.startsWith('data:')) return url;

    // Build the full URL if relative
    let finalUrl = url;
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
        const basePath =
            (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BLOB_BASE_URL) ||
            DEFAULT_BLOB_BASE_URL;
        const base = basePath.endsWith('/') ? basePath.slice(0, -1) : basePath;
        const rawPath = url.startsWith('/') ? url.substring(1) : url;
        // Encode each path segment to handle spaces/special chars in filenames
        const assetPath = '/' + rawPath
            .split('/')
            .map(seg => encodeURIComponent(decodeURIComponent(seg)))
            .join('/');
        finalUrl = `${base}${assetPath}`;
    }

    const cacheKey = getCacheKey(finalUrl);

    // Append SAS token for Azure Blob Storage URLs
    try {
        const uri = new URL(finalUrl);
        if (uri.host.includes(AZURE_BLOB_HOST)) {
            const sas = getSasToken();
            if (sas) {
                uri.search = '';
                finalUrl = `${uri.toString()}?${sas}`;
            }
        }
    } catch { /* use finalUrl as-is */ }

    // Dedup: if this exact cacheKey is already being fetched, wait for it
    const existing = inFlightFetches.get(cacheKey);
    if (existing) return existing;

    const fetchPromise = (async () => {
        // Step 1: Check IndexedDB cache
        try {
            const cachedBlob = await idbStorage.get(cacheKey);
            if (cachedBlob) {
                return URL.createObjectURL(cachedBlob);
            }
        } catch (error) {
            console.warn('IndexedDB cache check failed, continuing to network:', error);
        }

        // Step 2: Fetch from network
        const response = await fetch(finalUrl);

        if (response.status === 404) {
            throw new Error(`Blob not found: ${finalUrl}`);
        }
        if (!response.ok) {
            throw new Error(`Failed to fetch blob: ${response.status} ${response.statusText}`);
        }

        const blob = await response.blob();

        // Step 3: Store in IndexedDB for future use (fire-and-forget)
        idbStorage.set(cacheKey, blob).catch((err) =>
            console.warn('Failed to store blob in IndexedDB:', err),
        );

        return URL.createObjectURL(blob);
    })();

    inFlightFetches.set(cacheKey, fetchPromise);

    try {
        return await fetchPromise;
    } finally {
        inFlightFetches.delete(cacheKey);
    }
}
