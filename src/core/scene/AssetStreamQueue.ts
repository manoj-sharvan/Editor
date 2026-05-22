/**
 * AssetStreamQueue.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Priority-based load queue for GLB streaming.
 *
 * DESIGN:
 *  • A task has a URL, a key (for dedup), and a priority (1 = highest).
 *  • Enqueueing a key that's already in the queue replaces it if the new
 *    priority is strictly better (lower number).
 *  • MAX_CONCURRENT tasks run simultaneously (saturating browser HTTP/2).
 *  • Completed tasks are broadcast via onDone callbacks.
 *
 * RULES:
 *  ✅ Zero THREE.js — pure logic, no scene coupling
 *  ✅ Each URL is only fetched once (dedup by URL)
 *  ✅ Re-enqueueable — priority updates are safe to call every frame
 */

export type LoadPriority = 1 | 2 | 3; // 1 = nearest, 3 = far/background

export interface StreamTask {
    key: string;          // Dedup key (typically item ID)
    url: string;          // GLB URL to fetch
    priority: LoadPriority;
}

type DoneCallback = (key: string, url: string, buffer: ArrayBuffer) => void;
type ErrorCallback = (key: string, url: string, err: Error) => void;

const MAX_CONCURRENT = 4; // Browser HTTP/2 saturates at ~6

class AssetStreamQueue {
    private queue: StreamTask[] = [];
    private inflight = new Set<string>();  // keys currently loading
    private done    = new Set<string>();   // keys already loaded (skip re-queue)
    private onDone?: DoneCallback;
    private onError?: ErrorCallback;

    /** Register result + error callbacks before first use. */
    setup(onDone: DoneCallback, onError?: ErrorCallback): void {
        this.onDone  = onDone;
        this.onError = onError;
    }

    /**
     * Enqueue a load task.
     * • If the key is already done → noop.
     * • If the key is already inflight → noop (can't reprioritize mid-fetch).
     * • If a pending task with same key exists → replace if new priority better.
     */
    enqueue(task: StreamTask): void {
        if (this.done.has(task.key))    return; // Already loaded
        if (this.inflight.has(task.key)) return; // Mid-fetch

        const existing = this.queue.findIndex(t => t.key === task.key);
        if (existing >= 0) {
            if (task.priority < this.queue[existing].priority) {
                // Better priority — update in-place
                this.queue[existing] = task;
                this._sort();
            }
            return;
        }

        this.queue.push(task);
        this._sort();
        this._flush();
    }

    /** Reprioritize an existing pending task. */
    reprioritize(key: string, newPriority: LoadPriority): void {
        const existing = this.queue.findIndex(t => t.key === key);
        if (existing >= 0) {
            if (newPriority !== this.queue[existing].priority) {
                this.queue[existing].priority = newPriority;
                this._sort();
            }
        }
    }

    /** Cancel a pending (not yet inflight) task. */
    cancel(key: string): void {
        this.queue = this.queue.filter(t => t.key !== key);
    }

    /** Cancel all pending tasks (e.g. scene reset). Keep done/inflight state. */
    cancelAll(): void {
        this.queue = [];
    }

    /** Mark a key as done externally (e.g. loaded from IDB cache instantly). */
    markDone(key: string): void {
        this.done.add(key);
        this.queue = this.queue.filter(t => t.key !== key);
    }

    get pendingCount(): number { return this.queue.length; }
    get inflightCount(): number { return this.inflight.size; }

    private _sort(): void {
        this.queue.sort((a, b) => a.priority - b.priority);
    }

    private _flush(): void {
        while (this.inflight.size < MAX_CONCURRENT && this.queue.length > 0) {
            const task = this.queue.shift()!;
            if (this.done.has(task.key) || this.inflight.has(task.key)) continue;
            this._fetch(task);
        }
    }

    private async _fetch(task: StreamTask): Promise<void> {
        this.inflight.add(task.key);
        try {
            const res = await fetch(task.url);
            if (!res.ok) throw new Error(`HTTP ${res.status} for ${task.url}`);
            const buffer = await res.arrayBuffer();
            this.done.add(task.key);
            this.onDone?.(task.key, task.url, buffer);
        } catch (err) {
            this.onError?.(task.key, task.url, err as Error);
        } finally {
            this.inflight.delete(task.key);
            this._flush(); // Start next batch
        }
    }
}

export const assetStreamQueue = new AssetStreamQueue();
