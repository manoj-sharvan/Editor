/**
 * RenderWorkerManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Main-thread singleton that owns the render.worker.ts instance.
 *
 * ## React StrictMode safety
 * StrictMode intentionally runs: mount → cleanup → mount in dev mode.
 * This means dispose() is called and then init() is called again with the
 * SAME canvas element — but transferControlToOffscreen() is one-shot and
 * cannot be called twice on the same element.
 *
 * Solution: deferred dispose with a 200ms grace period.
 *   • dispose() schedules termination after 200ms.
 *   • If init() is called within those 200ms (StrictMode remount), the
 *     termination is cancelled and the existing worker is reused.
 *   • If genuinely a new canvas is provided, a fresh worker is spawned.
 *
 * Usage:
 *   RenderWorkerManager.init(canvasElement)
 *   RenderWorkerManager.send('SCENE_UPDATE', { adds: [...] })
 *   const unsub = RenderWorkerManager.onMessage('CAMERA_SYNC', handler)
 *   RenderWorkerManager.dispose()
 */

import type { WorkerInMessage, WorkerOutMessage, ScreenshotPayload, RenderDataPayload, MaterialEditorReadyPayload, CameraStudioUpdatePayload } from '../worker/protocol';

type MessageHandler = (payload: any) => void;

class _RenderWorkerManager {
    private worker: Worker | null = null;
    private handlers = new Map<string, MessageHandler[]>();

    /**
     * Canvases that have been transferred — transferControlToOffscreen() is
     * irreversible so we must never call it twice on the same element.
     */
    private _transferred = new WeakSet<HTMLCanvasElement>();

    /**
     * Deferred dispose timer. If init() is called before this fires (StrictMode
     * remount detection), we cancel the termination and reuse the worker.
     */
    private _disposeTimer: ReturnType<typeof setTimeout> | null = null;

    // ── Init ──────────────────────────────────────────────────────────────────

    init(
        canvas: HTMLCanvasElement,
        dpr: number,
        antialias: boolean,
        initialSize?: { width: number; height: number },
    ): void {
        // ── Cancel any pending deferred dispose ──────────────────────────────
        if (this._disposeTimer !== null) {
            clearTimeout(this._disposeTimer);
            this._disposeTimer = null;
            console.log('[RenderWorkerManager] Deferred dispose cancelled (StrictMode remount).');
        }

        // ── Canvas already transferred ───────────────────────────────────────
        if (this._transferred.has(canvas)) {
            if (this.worker) {
                // StrictMode remount: worker is still alive (dispose was cancelled).
                // Reconnect the message handler in case it was cleared, then return.
                this.worker.onmessage = (e: MessageEvent<WorkerOutMessage>) => {
                    this._dispatch(e.data.type, (e.data as any).payload);
                };
                console.log('[RenderWorkerManager] StrictMode remount — reusing existing worker.');
                return;
            }
            // Worker was genuinely terminated between mounts (e.g. route change).
            // We can't re-transfer the canvas; must create a fresh canvas element.
            console.error(
                '[RenderWorkerManager] Cannot re-init: canvas already transferred and worker terminated. ' +
                'Ensure the <canvas> element is unmounted and a fresh one is created.',
            );
            return;
        }

        // ── Dispose any previously running worker cleanly ────────────────────
        if (this.worker) {
            console.warn('[RenderWorkerManager] Disposing previous worker before re-init.');
            this._terminateWorker();
        }

        // ── Spawn fresh worker ───────────────────────────────────────────────
        this.worker = new Worker(
            new URL('../worker/render.worker.ts', import.meta.url),
            { type: 'module' },
        );

        this.worker.onmessage = (e: MessageEvent<WorkerOutMessage>) => {
            this._dispatch(e.data.type, (e.data as any).payload);
        };

        this.worker.onerror = (e) => {
            console.error('[RenderWorkerManager] Worker error event:', e);
            if (e.error) console.error('[RenderWorkerManager] Inner error:', e.error);
        };

        // Mark BEFORE calling so any synchronous re-entry is blocked.
        this._transferred.add(canvas);
        const offscreen = canvas.transferControlToOffscreen();

        const w = initialSize?.width ?? (canvas.offsetWidth || canvas.clientWidth || 800);
        const h = initialSize?.height ?? (canvas.offsetHeight || canvas.clientHeight || 600);

        const msg: WorkerInMessage = {
            type: 'INIT',
            payload: { canvas: offscreen, dpr, antialias, size: { width: w, height: h } },
        };

        this.worker.postMessage(msg, [offscreen]);
        console.log(`[RenderWorkerManager] Worker spawned. Canvas: ${w}×${h} @ ${dpr}dpr`);
    }

    // ── Send ──────────────────────────────────────────────────────────────────

    send<T = unknown>(type: WorkerInMessage['type'], payload: T): void {
        if (!this.worker) return;
        this.worker.postMessage({ type, payload });
    }

    /** Send with transferable buffers (e.g. geometry typed arrays) */
    sendTransferable<T = unknown>(type: WorkerInMessage['type'], payload: T, transfer: Transferable[]): void {
        if (!this.worker) return;
        this.worker.postMessage({ type, payload }, transfer);
    }

    // ── Subscribe ─────────────────────────────────────────────────────────────

    onMessage(type: WorkerOutMessage['type'], handler: MessageHandler): () => void {
        if (!this.handlers.has(type)) this.handlers.set(type, []);
        this.handlers.get(type)!.push(handler);
        return () => {
            const arr = this.handlers.get(type);
            if (arr) {
                const idx = arr.indexOf(handler);
                if (idx >= 0) arr.splice(idx, 1);
            }
        };
    }

    // ── Resize ────────────────────────────────────────────────────────────────

    resize(width: number, height: number, dpr: number): void {
        this.send('RENDER_CONTROL', { action: 'resize', size: { width, height }, dpr });
    }

    // ── Async Data Requests ───────────────────────────────────────────────────

    requestScreenshot(renderParams: { width: number; height: number; aspectRatio: number; clearAreaPercentage?: number }): Promise<ScreenshotPayload> {
        return new Promise((resolve, reject) => {
            if (!this.worker) return reject(new Error('Worker not running'));
            
            const cleanup = this.onMessage('SCREENSHOT_READY', (payload: ScreenshotPayload) => {
                cleanup();
                resolve(payload);
            });
            
            this.send('RENDER_CONTROL', { action: 'screenshot', renderParams });
            
            // Timeout to prevent hanging
            setTimeout(() => {
                cleanup();
                reject(new Error('Screenshot request timed out'));
            }, 5000);
        });
    }

    requestRenderData(): Promise<RenderDataPayload> {
        return new Promise((resolve, reject) => {
            if (!this.worker) return reject(new Error('Worker not running'));

            const cleanup = this.onMessage('RENDER_DATA_READY', (payload: RenderDataPayload) => {
                cleanup();
                resolve(payload);
            });

            this.send('RENDER_CONTROL', { action: 'render_data' });

            // Timeout to prevent hanging
            setTimeout(() => {
                cleanup();
                reject(new Error('Render Data request timed out'));
            }, 2000);
        });
    }

    /**
     * Enter material editor mode in the render worker.
     * Isolates the selected entity and returns its master materials.
     */
    private _matEditorEntryCleanup: (() => void) | null = null;

    enterMaterialEditor(entityId: string, entityType: 'item' | 'hole' | 'structure' = 'item'): Promise<MaterialEditorReadyPayload> {
        // Cancel any previous pending entry (rapid open/close race)
        if (this._matEditorEntryCleanup) {
            this._matEditorEntryCleanup();
            this._matEditorEntryCleanup = null;
        }

        return new Promise((resolve, reject) => {
            if (!this.worker) return reject(new Error('Worker not running'));

            let settled = false;

            const unsub = this.onMessage('MATERIAL_EDITOR_READY', (payload: MaterialEditorReadyPayload) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                unsub();
                unsubErr();
                this._matEditorEntryCleanup = null;
                resolve(payload);
            });

            // Listen for worker-side errors (e.g. hole not found, no glbUrl)
            const unsubErr = this.onMessage('ERROR', (payload: { message: string; context?: string }) => {
                if (settled) return;
                if (payload.context !== 'handleEnterMaterialEditor') return;
                settled = true;
                clearTimeout(timer);
                unsub();
                unsubErr();
                this._matEditorEntryCleanup = null;
                reject(new Error(payload.message));
            });

            // Stop the render loop before entering — this prevents the full scene
            // from being painted at full viewport during the async setup.  The worker
            // will resume the loop after the isolated view is ready.
            this.send('RENDER_CONTROL', { action: 'stop' });
            this.send('ENTER_MATERIAL_EDITOR', { entityId, entityType });

            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                unsub();
                unsubErr();
                this._matEditorEntryCleanup = null;
                reject(new Error('Material editor entry timed out'));
            }, 5000);

            // Store cleanup so a subsequent call can cancel this one
            this._matEditorEntryCleanup = () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                unsub();
                unsubErr();
            };
        });
    }

    // ── Dispose (deferred) ────────────────────────────────────────────────────

    // ── Camera Studio (Video Render) ─────────────────────────────────────────

    enterCameraStudio(): void {
        this.send('ENTER_CAMERA_STUDIO', {});
    }

    exitCameraStudio(): void {
        this.send('EXIT_CAMERA_STUDIO', {});
    }

    updateCameraStudioState(payload: CameraStudioUpdatePayload): void {
        if (!this.worker) return;
        this.worker.postMessage({ type: 'CAMERA_STUDIO_UPDATE', payload });
    }

    requestCameraStudioScreenshot(): Promise<ScreenshotPayload> {
        return new Promise((resolve, reject) => {
            if (!this.worker) return reject(new Error('Worker not running'));
            const cleanup = this.onMessage('CAMERA_STUDIO_SCREENSHOT', (payload: ScreenshotPayload) => {
                cleanup();
                resolve(payload);
            });
            // The worker captures a screenshot after processing CAMERA_STUDIO_UPDATE
            setTimeout(() => {
                cleanup();
                reject(new Error('Camera studio screenshot timed out'));
            }, 3000);
        });
    }

    /**
     * Schedule worker termination after a 200ms grace period.
     * If init() is called within that window (React StrictMode double-invoke),
     * the termination is cancelled and the existing worker is reused.
     * Genuine unmounts (route changes, page close) will terminate after 200ms.
     */
    dispose(): void {
        if (this._disposeTimer !== null) return; // already scheduled
        this._disposeTimer = setTimeout(() => {
            this._disposeTimer = null;
            this._terminateWorker();
            console.log('[RenderWorkerManager] Worker disposed (deferred).');
        }, 200);
    }

    isReady(): boolean {
        return this.worker !== null;
    }

    // ── Private ───────────────────────────────────────────────────────────────

    private _terminateWorker(): void {
        this.send('RENDER_CONTROL', { action: 'stop' });
        this.worker?.terminate();
        this.worker = null;
        this.handlers.clear();
    }

    private _dispatch(type: string, payload: unknown): void {
        const handlers = this.handlers.get(type);
        if (handlers) {
            // Iterate a copy — handlers may unsubscribe themselves during dispatch.
            for (const h of [...handlers]) h(payload);
        }
    }
}

// Persist the singleton across Vite HMR reloads
const globalKey = '__ZlendoRenderWorkerManager';
export const RenderWorkerManager: _RenderWorkerManager = 
    (window as any)[globalKey] || ((window as any)[globalKey] = new _RenderWorkerManager());
