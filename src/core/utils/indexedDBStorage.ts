/**
 * IndexedDB Storage Utility for Asset Blobs
 *
 * Stores blobs in IndexedDB instead of JavaScript memory to reduce RAM usage.
 * Provides persistence across page reloads and better memory management.
 */

const DB_NAME = 'ZRealtyAssetCache';
const DB_VERSION = 2;
const STORE_NAME = 'blobs';
const MATERIALS_STORE_NAME = 'materials';

interface BlobCacheEntry {
    url: string;
    blob: Blob;
    timestamp: number;
    size: number;
}

export interface MaterialCacheEntry {
    url: string;
    materials: Record<string, any>;
    timestamp: number;
}

class IndexedDBStorage {
    private db: IDBDatabase | null = null;
    private initPromise: Promise<IDBDatabase> | null = null;

    private async init(): Promise<IDBDatabase> {
        if (this.db) return this.db;
        if (this.initPromise) return this.initPromise;

        this.initPromise = new Promise((resolve, reject) => {
            if (!('indexedDB' in window)) {
                reject(new Error('IndexedDB is not supported in this browser'));
                return;
            }

            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onerror = () => {
                console.error('Failed to open IndexedDB:', request.error);
                reject(request.error);
            };

            request.onsuccess = () => {
                this.db = request.result;
                resolve(this.db);
            };

            request.onupgradeneeded = (event) => {
                const db = (event.target as IDBOpenDBRequest).result;

                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    const objectStore = db.createObjectStore(STORE_NAME, { keyPath: 'url' });
                    objectStore.createIndex('timestamp', 'timestamp', { unique: false });
                }

                if (!db.objectStoreNames.contains(MATERIALS_STORE_NAME)) {
                    const materialsStore = db.createObjectStore(MATERIALS_STORE_NAME, { keyPath: 'url' });
                    materialsStore.createIndex('timestamp', 'timestamp', { unique: false });
                }
            };
        });

        return this.initPromise;
    }

    async get(url: string): Promise<Blob | null> {
        try {
            const db = await this.init();

            return new Promise((resolve) => {
                const transaction = db.transaction([STORE_NAME], 'readonly');
                const store = transaction.objectStore(STORE_NAME);
                const request = store.get(url);

                request.onsuccess = () => {
                    const entry = request.result as BlobCacheEntry | undefined;
                    resolve(entry?.blob ?? null);
                };

                request.onerror = () => {
                    console.warn('Failed to get blob from IndexedDB:', request.error);
                    resolve(null);
                };
            });
        } catch (error) {
            console.warn('IndexedDB get error:', error);
            return null;
        }
    }

    async set(url: string, blob: Blob): Promise<void> {
        try {
            const db = await this.init();

            return new Promise((resolve, reject) => {
                const transaction = db.transaction([STORE_NAME], 'readwrite');
                const store = transaction.objectStore(STORE_NAME);

                const entry: BlobCacheEntry = {
                    url,
                    blob,
                    timestamp: Date.now(),
                    size: blob.size,
                };

                const request = store.put(entry);

                request.onsuccess = () => resolve();
                request.onerror = () => {
                    console.warn('Failed to store blob in IndexedDB:', request.error);
                    reject(request.error);
                };
            });
        } catch (error) {
            console.warn('IndexedDB set error:', error);
        }
    }

    async getMaterials(url: string): Promise<Record<string, any> | null> {
        try {
            const db = await this.init();

            return new Promise((resolve) => {
                const transaction = db.transaction([MATERIALS_STORE_NAME], 'readonly');
                const store = transaction.objectStore(MATERIALS_STORE_NAME);
                const request = store.get(url);

                request.onsuccess = () => {
                    const entry = request.result as MaterialCacheEntry | undefined;
                    resolve(entry?.materials ?? null);
                };

                request.onerror = () => {
                    console.warn('Failed to get materials from IndexedDB:', request.error);
                    resolve(null);
                };
            });
        } catch (error) {
            console.warn('IndexedDB getMaterials error:', error);
            return null;
        }
    }

    async setMaterials(url: string, materials: Record<string, any>): Promise<void> {
        try {
            const db = await this.init();

            return new Promise((resolve, reject) => {
                const transaction = db.transaction([MATERIALS_STORE_NAME], 'readwrite');
                const store = transaction.objectStore(MATERIALS_STORE_NAME);

                const entry: MaterialCacheEntry = {
                    url,
                    materials,
                    timestamp: Date.now(),
                };

                const request = store.put(entry);

                request.onsuccess = () => resolve();
                request.onerror = () => {
                    console.warn('Failed to store materials in IndexedDB:', request.error);
                    reject(request.error);
                };
            });
        } catch (error) {
            console.warn('IndexedDB setMaterials error:', error);
        }
    }

    async cleanup(maxAge: number = 7 * 24 * 60 * 60 * 1000): Promise<number> {
        try {
            const db = await this.init();
            const cutoff = Date.now() - maxAge;

            return new Promise((resolve, reject) => {
                const transaction = db.transaction([STORE_NAME], 'readwrite');
                const store = transaction.objectStore(STORE_NAME);
                const index = store.index('timestamp');
                const range = IDBKeyRange.upperBound(cutoff);
                const request = index.openCursor(range);

                let deletedCount = 0;

                request.onsuccess = (event) => {
                    const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
                    if (cursor) {
                        cursor.delete();
                        deletedCount++;
                        cursor.continue();
                    } else {
                        resolve(deletedCount);
                    }
                };

                request.onerror = () => reject(request.error);
            });
        } catch (error) {
            console.warn('IndexedDB cleanup error:', error);
            return 0;
        }
    }
}

export const idbStorage = new IndexedDBStorage();
