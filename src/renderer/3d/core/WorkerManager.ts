/**
 * WorkerManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Owns the geometry worker pool and routes tasks with key-based dedup.
 *
 * KEY BEHAVIOURS:
 *  ✅ Dedup by key: enqueueing a task with the same key cancels the old one
 *  ✅ Priority: HIGH tasks jump to front of queue
 *  ✅ Single geometry worker (same geometry.worker.ts) — extendable to pool
 *  ✅ Zero React imports, zero hooks
 *
 * Usage:
 *   WorkerManager.request({ type: 'BUILD_CHUNK', key: 'chunk_0_0', payload: ... })
 *   WorkerManager.onResult('CHUNK_DONE', handler)
 */

// ── Types ─────────────────────────────────────────────────────────────────

export type TaskPriority = 'HIGH' | 'NORMAL';

export interface WorkerTask {
    type: string;
    key: string;           // Dedup key — e.g. "chunk_0_0" or "wall_abc"
    payload: unknown;
    priority: TaskPriority;
}

type ResultHandler = (data: any) => void;

// ── WorkerManager ─────────────────────────────────────────────────────────

class _WorkerManager {
    private worker: Worker | null = null;
    private queue: WorkerTask[] = [];
    private busy = false;
    private handlers = new Map<string, ResultHandler[]>();

    // ── Worker lifecycle ─────────────────────────────────────────────────

    private getWorker(): Worker {
        if (this.worker) return this.worker;

        this.worker = new Worker(
            new URL('../worker/geometry.worker.ts', import.meta.url),
            { type: 'module' },
        );

        this.worker.onmessage = (e: MessageEvent) => {
            this.busy = false;
            this._dispatch(e.data);
            this._flush();
        };

        this.worker.onerror = (e) => {
            console.error('[WorkerManager] worker error:', e.message);
            this.busy = false;
            this._flush();
        };

        return this.worker;
    }

    // ── Public API ────────────────────────────────────────────────────────

    /**
     * Enqueue a task. If a task with the same `key` is already queued (but
     * not yet dispatched), it is replaced — only the latest params run.
     */
    request(task: WorkerTask): void {
        // Remove stale tasks with the same key
        this.queue = this.queue.filter(t => t.key !== task.key);

        if (task.priority === 'HIGH') {
            this.queue.unshift(task);
        } else {
            this.queue.push(task);
        }

        this._flush();
    }

    /** Register a result handler for a given message type from the worker. */
    onResult(type: string, handler: ResultHandler): () => void {
        if (!this.handlers.has(type)) this.handlers.set(type, []);
        this.handlers.get(type)!.push(handler);
        // Return unsubscribe fn
        return () => {
            const arr = this.handlers.get(type);
            if (arr) {
                const idx = arr.indexOf(handler);
                if (idx >= 0) arr.splice(idx, 1);
            }
        };
    }

    /** Cancel all tasks for a given key. */
    cancel(key: string): void {
        this.queue = this.queue.filter(t => t.key !== key);
    }

    /** Cancel all queued tasks (e.g. on scene reset). */
    cancelAll(): void {
        this.queue = [];
    }

    /** Terminate and recreate the worker. */
    dispose(): void {
        this.queue = [];
        this.busy  = false;
        this.worker?.terminate();
        this.worker = null;
    }

    // ── Private ───────────────────────────────────────────────────────────

    private _flush(): void {
        if (this.busy || this.queue.length === 0) return;
        const task = this.queue.shift()!;
        this.busy = true;
        this.getWorker().postMessage({ type: task.type, ...task.payload as any });
    }

    private _dispatch(data: any): void {
        const handlers = this.handlers.get(data.type);
        if (handlers) {
            for (const h of handlers) h(data);
        }
    }
}

export const WorkerManager = new _WorkerManager();
