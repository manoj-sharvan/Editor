/**
 * mockDOM.ts
 * Patches the Web Worker global scope to satisfy PixiJS v8's assumptions
 * about the DOM environment. PixiJS calls several HTMLElement methods on the
 * canvas (e.g. .remove(), .addEventListener()) that OffscreenCanvas does not
 * have. All patches are safe no-ops — rendering still goes through the
 * OffscreenCanvas WebGL/2D context path.
 */

// ── 1. OffscreenCanvas dimension guards ──────────────────────────────────────
// PixiJS may attempt to set width/height to 0 or NaN during teardown.
// Clamp to minimum 1 to prevent WebGL context errors.
if (typeof OffscreenCanvas !== 'undefined') {
    const ow = Object.getOwnPropertyDescriptor(OffscreenCanvas.prototype, 'width');
    if (ow?.set) {
        Object.defineProperty(OffscreenCanvas.prototype, 'width', {
            get: ow.get!,
            set(val: any) {
                const n = parseInt(val as any, 10);
                ow.set!.call(this, isNaN(n) || n < 1 ? 1 : n);
            }
        });
    }
    const oh = Object.getOwnPropertyDescriptor(OffscreenCanvas.prototype, 'height');
    if (oh?.set) {
        Object.defineProperty(OffscreenCanvas.prototype, 'height', {
            get: oh.get!,
            set(val: any) {
                const n = parseInt(val as any, 10);
                oh.set!.call(this, isNaN(n) || n < 1 ? 1 : n);
            }
        });
    }

    // ── 2. DOM method stubs on OffscreenCanvas ───────────────────────────────
    // PixiJS v8 calls these on its internal _domElement reference.
    const proto = OffscreenCanvas.prototype as any;

    // HTMLElement.remove() — PixiJS calls this during renderer destruction
    if (!proto.remove) {
        proto.remove = function () { /* no-op in worker */ };
    }
    // HTMLElement.getRootNode() — called by some PixiJS interaction systems
    if (!proto.getRootNode) {
        proto.getRootNode = function () { return globalThis; };
    }
    // addEventListener / removeEventListener stubs (some PixiJS plugins attach listeners to the canvas)
    if (!proto.addEventListener) {
        proto.addEventListener = function (_type: string, _fn: any, _opts?: any) { /* no-op */ };
    }
    if (!proto.removeEventListener) {
        proto.removeEventListener = function (_type: string, _fn: any, _opts?: any) { /* no-op */ };
    }
    // dispatchEvent stub
    if (!proto.dispatchEvent) {
        proto.dispatchEvent = function (_event: any) { return true; };
    }
    // getBoundingClientRect — may be called by PixiJS event systems
    if (!proto.getBoundingClientRect) {
        proto.getBoundingClientRect = function () {
            return {
                left: 0, top: 0, right: this.width, bottom: this.height,
                width: this.width, height: this.height, x: 0, y: 0,
                toJSON() { return this; }
            };
        };
    }
    // offsetParent, clientWidth, clientHeight — queried during canvas sizing
    if (!proto.hasOwnProperty?.('offsetParent')) {
        Object.defineProperty(proto, 'offsetParent', { get() { return null; } });
    }
    if (!proto.hasOwnProperty?.('clientWidth')) {
        Object.defineProperty(proto, 'clientWidth', { get() { return this.width; } });
    }
    if (!proto.hasOwnProperty?.('clientHeight')) {
        Object.defineProperty(proto, 'clientHeight', { get() { return this.height; } });
    }
    // style stub — PixiJS may try to set canvas.style.width etc.
    if (!proto.style) {
        Object.defineProperty(proto, 'style', {
            get() {
                if (!this.__style) this.__style = {};
                return this.__style;
            }
        });
    }
}

// ── 3. Minimal document stub ─────────────────────────────────────────────────
// PixiJS calls document.createElement('canvas') during internal texture setup.
if (typeof document === 'undefined') {
    (globalThis as any).document = {
        createElement: (tag: string) => {
            const canvas: any = new OffscreenCanvas(1, 1);
            // Ensure stubs are present on dynamically created canvases too
            if (!canvas.remove) canvas.remove = () => { };
            if (!canvas.getRootNode) canvas.getRootNode = () => globalThis;
            if (!canvas.addEventListener) canvas.addEventListener = () => { };
            if (!canvas.removeEventListener) canvas.removeEventListener = () => { };
            if (!canvas.getBoundingClientRect) {
                canvas.getBoundingClientRect = () => ({
                    left: 0, top: 0, width: canvas.width, height: canvas.height,
                    right: canvas.width, bottom: canvas.height, x: 0, y: 0,
                    toJSON() { return this; }
                });
            }
            if (!canvas.style) canvas.style = {};
            if (tag === 'canvas') return canvas;
            return { style: {}, appendChild: () => { }, removeChild: () => { }, remove: () => { } };
        },
        createElementNS: (_ns: string, _tag: string) => {
            return { style: {}, setAttribute: () => { }, appendChild: () => { } };
        },
        body: { appendChild: () => { }, removeChild: () => { } },
        head: { appendChild: () => { }, removeChild: () => { } },
        documentElement: { style: {} },
        addEventListener: () => { },
        removeEventListener: () => { },
    };
}

// ── 4. window alias ──────────────────────────────────────────────────────────
if (typeof window === 'undefined') {
    (globalThis as any).window = globalThis;
}

// ── 5. CanvasRenderingContext2D alias ────────────────────────────────────────
if (typeof CanvasRenderingContext2D === 'undefined' &&
    typeof OffscreenCanvasRenderingContext2D !== 'undefined') {
    (globalThis as any).CanvasRenderingContext2D = OffscreenCanvasRenderingContext2D;
}
