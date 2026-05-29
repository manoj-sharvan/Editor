/**
 * WorkerTextureCache.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Worker-safe texture loader for floor / ceiling materials.
 *
 * Rules (same as WorkerAssetCache's design rationale):
 *   ✅  fetch() + createImageBitmap() — both available in Web Workers
 *   ✅  OffscreenCanvas — available in Web Workers
 *   ❌  idb-keyval — banned (uses window.IDBKeyRange at module-load time)
 *   ❌  document.createElement — banned in workers
 *
 * Keeps a memory-only cache. Textures are small (~100–500 KB) and session-lived.
 * URL resolution mirrors WorkerAssetCache.resolveUrl() exactly.
 */

import * as THREE from 'three';
import { workerAssetCache } from './WorkerAssetCache';
import { getFullImageUrl } from '../../../../../core/utils/imageUtils';

const DEBUG = import.meta.env.DEV;

// ── URL resolver (mirrors WorkerAssetCache) ───────────────────────────────────



// ── Public types ──────────────────────────────────────────────────────────────

export interface TextureLoadOpts {
    repeatX: number;
    repeatY: number;
    rotation: number;  // radians
    flipY: boolean;
}

// ── WorkerTextureCache ────────────────────────────────────────────────────────

class WorkerTextureCache {
    private cache = new Map<string, THREE.Texture>();
    private inflight = new Map<string, Promise<THREE.Texture>>();

    /**
     * Load a texture from a URL. Returns a Promise<Texture>.
     * Concurrent requests for the same key are coalesced.
     */
    async load(url: string, opts: TextureLoadOpts): Promise<THREE.Texture> {
        const key = `${url}|${opts.repeatX}|${opts.repeatY}|${opts.rotation}|${opts.flipY ? 1 : 0}`;
        const cached = this.cache.get(key);
        if (cached) return cached;

        const existing = this.inflight.get(key);
        if (existing) return existing;

        const promise = this._fetchTex(url, opts, key);
        this.inflight.set(key, promise);
        try {
            return await promise;
        } finally {
            this.inflight.delete(key);
        }
    }

    private async _fetchTex(url: string, opts: TextureLoadOpts, key: string): Promise<THREE.Texture> {
        const resolved = getFullImageUrl(url);
        if (DEBUG) console.log('[WorkerTextureCache] Fetching texture:', resolved);

        let tex: THREE.Texture;

        if (resolved.toLowerCase().includes('.ktx2')) {
            // Use the shared KTX2Loader from workerAssetCache for BASIS textures
            const loader = workerAssetCache.getKTX2Loader();
            tex = await loader.loadAsync(resolved);
        } else {
            // Standard fetch + createImageBitmap for JPG/PNG/WEBP
            const res = await fetch(resolved);
            if (!res.ok) throw new Error(`[WorkerTextureCache] HTTP ${res.status} for ${resolved}`);
            const blob = await res.blob();
            const bitmap = await createImageBitmap(blob);
            if (!bitmap.width || !bitmap.height) {
                throw new Error(`[WorkerTextureCache] Empty bitmap (${bitmap.width}x${bitmap.height}) for ${resolved}`);
            }
            tex = new THREE.Texture(bitmap as unknown as HTMLImageElement);
        }

        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(opts.repeatX, opts.repeatY);
        tex.rotation = opts.rotation;
        tex.flipY = opts.flipY;
        tex.needsUpdate = true;

        this.cache.set(key, tex);
        return tex;
    }

    createDefaultPaving(): THREE.Texture {
        const W = 512;
        const H = 512;
        const canvas = new OffscreenCanvas(W, H);
        const ctx = canvas.getContext('2d', { alpha: false })!;

        // Base fill (This is the GAP / Crevice color)
        ctx.fillStyle = '#9b8f7e'; // darker, very visible grout
        ctx.fillRect(0, 0, W, H);

        const colW = 128;  // Thicker planks (W/4)
        const rowH = 256;  // Plank length (H/2)
        const gap = 8;     // Wide gap

        for (let x = 0; x < W; x += colW) {
            let colIndex = x / colW;
            const offsets = [0, 85, 170, 42]; // Staggering for 4 columns
            const offset = offsets[colIndex % 4];

            for (let y = -rowH; y < H; y += rowH) {
                const drawY = y + offset;

                const vary = Math.random() * 20 - 10;
                const r = Math.min(255, Math.max(0, 212 + vary));
                const g = Math.min(255, Math.max(0, 199 + vary));
                const b = Math.min(255, Math.max(0, 181 + vary));
                const plankColor = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;

                const px = x + gap / 2;
                const py = drawY + gap / 2;
                const pw = colW - gap;
                const ph = rowH - gap;

                ctx.fillStyle = plankColor;
                ctx.fillRect(px, py, pw, ph);

                ctx.fillStyle = `rgba(0,0,0,0.035)`;
                for (let i = 0; i < 12; i++) {
                    const lineX = px + Math.random() * pw;
                    ctx.fillRect(lineX, py, 1, ph);
                }

                ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
                ctx.fillRect(px, py, pw, 3);
                ctx.fillRect(px, py, 3, ph);

                ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
                ctx.fillRect(px, py + ph - 3, pw, 3);
                ctx.fillRect(px + pw - 3, py, 3, ph);

                if (drawY + rowH > H) {
                    const wrapY = drawY - H;
                    const wpy = wrapY + gap / 2;
                    ctx.fillStyle = plankColor;
                    ctx.fillRect(px, wpy, pw, ph);

                    ctx.fillStyle = `rgba(0,0,0,0.035)`;
                    for (let i = 0; i < 12; i++) {
                        const lineX = px + Math.random() * pw;
                        ctx.fillRect(lineX, wpy, 1, ph);
                    }

                    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
                    ctx.fillRect(px, wpy, pw, 3);
                    ctx.fillRect(px, wpy, 3, ph);

                    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
                    ctx.fillRect(px, wpy + ph - 3, pw, 3);
                    ctx.fillRect(px + pw - 3, wpy, 3, ph);
                }
            }
        }

        // THREE.CanvasTexture handles OffscreenCanvas correctly in Web Workers
        const tex = new THREE.CanvasTexture(canvas as any);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        // 512x512 with repeat=1 covers 1 physical meter.
        // Therefore, plank width = 1/8 m = 12.5 cm. Plank length = 1/2 m = 50 cm.
        // This is perfectly scaled!
        tex.repeat.set(1, 1);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4; // Make it look sharp at glancing angles
        tex.needsUpdate = true;
        return tex;
    }

    // ── Pattern-aware paving texture generation ─────────────────────────────

    private pavingCache = new Map<string, THREE.Texture>();
    private inflightPaving = new Map<string, Promise<THREE.Texture>>();

    private async _fetchImageBitmap(url: string): Promise<ImageBitmap | null> {
        try {
            const resolved = getFullImageUrl(url);
            // KTX2 compressed textures cannot be drawn to a 2D Canvas directly
            if (resolved.toLowerCase().includes('.ktx2')) return null;

            const res = await fetch(resolved);
            if (!res.ok) return null;
            const blob = await res.blob();
            return await createImageBitmap(blob);
        } catch (e) {
            console.warn('[WorkerTextureCache] Failed to load bitmap for paving:', e);
            return null;
        }
    }

    /**
     * Generate a tileable paving texture driven by PavingConfig.
     * tileWmm / tileHmm come from the material's repeatX / repeatY and define
     * the physical tile size in mm.  The canvas covers 1 m × 1 m, so the tile
     * pixels are derived from those mm values.
     * Cached by pattern+gap+color+tile-size+url key.
     */
    async createPavingTexture(
        pattern: string,
        gapMm: number,
        gapColor: string,
        tileWmm: number,
        tileHmm: number,
        url?: string | null,
    ): Promise<THREE.Texture> {
        const key = `paving|${pattern}|${gapMm}|${gapColor}|${tileWmm}|${tileHmm}|${url ?? 'none'}`;
        const cached = this.pavingCache.get(key);
        if (cached) return cached;

        const existing = this.inflightPaving.get(key);
        if (existing) return existing;

        const promise = this._createPavingTexAsync(key, pattern, gapMm, gapColor, tileWmm, tileHmm, url);
        this.inflightPaving.set(key, promise);
        try {
            return await promise;
        } finally {
            this.inflightPaving.delete(key);
        }
    }

    private async _createPavingTexAsync(
        key: string,
        pattern: string,
        gapMm: number,
        gapColor: string,
        tileWmm: number,
        tileHmm: number,
        url?: string | null
    ): Promise<THREE.Texture> {
        let bitmap: ImageBitmap | null = null;
        if (url) {
            bitmap = await this._fetchImageBitmap(url);
        }

        let tex: THREE.Texture;
        switch (pattern) {
            case 'grid':        tex = this._pavingGrid(gapMm, gapColor, tileWmm, tileHmm, bitmap); break;
            case 'brickwork':   tex = this._pavingBrick(gapMm, gapColor, 0.5, tileWmm, tileHmm, bitmap); break;
            case 'stagger':     tex = this._pavingBrick(gapMm, gapColor, 1 / 3, tileWmm, tileHmm, bitmap); break;
            case 'herringbone': tex = this._pavingHerringbone(gapMm, gapColor, tileWmm, tileHmm, bitmap); break;
            case 'chevron':     tex = this._pavingChevron(gapMm, gapColor, tileWmm, tileHmm, bitmap); break;
            default:            tex = this.createDefaultPaving(); break;
        }

        this.pavingCache.set(key, tex);
        return tex;
    }

    /** Draw a single plank/tile on the canvas with subtle color variation, grain, and edge highlights */
    private _drawPlank(
        ctx: OffscreenCanvasRenderingContext2D,
        x: number, y: number, w: number, h: number,
        bitmap: ImageBitmap | null,
    ): void {
        if (bitmap) {
            ctx.drawImage(bitmap, x, y, w, h);

            // Subtle highlights/shadows over the texture
            ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
            ctx.fillRect(x, y, w, 2);
            ctx.fillRect(x, y, 2, h);

            ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
            ctx.fillRect(x, y + h - 2, w, 2);
            ctx.fillRect(x + w - 2, y, 2, h);
            return;
        }
        const vary = Math.random() * 20 - 10;
        const r = Math.min(255, Math.max(0, 212 + vary));
        const g = Math.min(255, Math.max(0, 199 + vary));
        const b = Math.min(255, Math.max(0, 181 + vary));

        ctx.fillStyle = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
        ctx.fillRect(x, y, w, h);

        // Subtle grain lines
        ctx.fillStyle = 'rgba(0,0,0,0.03)';
        const grainCount = Math.max(4, Math.round(w / 10));
        for (let i = 0; i < grainCount; i++) {
            const lx = x + Math.random() * w;
            ctx.fillRect(lx, y, 1, h);
        }

        // Top-left highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.fillRect(x, y, w, 2);
        ctx.fillRect(x, y, 2, h);

        // Bottom-right shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.07)';
        ctx.fillRect(x, y + h - 2, w, 2);
        ctx.fillRect(x + w - 2, y, 2, h);
    }

    /** Finalize a paving canvas into a Three.js texture */
    private _finalizePavingTex(canvas: OffscreenCanvas): THREE.Texture {
        const tex = new THREE.CanvasTexture(canvas as any);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1, 1);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        return tex;
    }

    /** Convert mm to pixel size for a canvas of given pixel-size covering coverageMm */
    private _mmToPx(mm: number, canvasPx: number, coverageMm = 1000): number {
        return (mm / coverageMm) * canvasPx;
    }

    /** Convert gapMm to pixel gap for a canvas of given size covering coverageMm */
    private _gapPx(gapMm: number, canvasSize: number, coverageMm = 1000): number {
        return Math.max(1, Math.round((gapMm / coverageMm) * canvasSize));
    }

    // ── Grid pattern ──────────────────────────────────────────────────────

    private _pavingGrid(gapMm: number, gapColor: string, tileWmm: number, tileHmm: number, bitmap: ImageBitmap | null): THREE.Texture {
        // Canvas covers exactly 1 tile width × 1 tile height — seamless when tiled
        const PX = 256; // pixels per tile (enough resolution)
        const W = PX, H = PX;
        const canvas = new OffscreenCanvas(W, H);
        const ctx = canvas.getContext('2d', { alpha: false })!;
        const gapX = this._gapPx(gapMm, W, tileWmm);
        const gapY = this._gapPx(gapMm, H, tileHmm);

        ctx.fillStyle = gapColor;
        ctx.fillRect(0, 0, W, H);

        // Draw one tile filling the canvas (gap on all edges = half gap on each side)
        this._drawPlank(ctx, gapX / 2, gapY / 2, W - gapX, H - gapY, bitmap);

        // Texture repeat = how many tiles fit in 1 metre along each axis
        const tex = this._finalizePavingTex(canvas);
        tex.repeat.set(1000 / tileWmm, 1000 / tileHmm);
        return tex;
    }

    // ── Brickwork / Stagger pattern ───────────────────────────────────────

    private _pavingBrick(gapMm: number, gapColor: string, offsetFrac: number, tileWmm: number, tileHmm: number, bitmap: ImageBitmap | null): THREE.Texture {
        // For the offset pattern to tile seamlessly, the canvas must cover
        // exactly one full offset cycle:
        //   brickwork (0.5): 2 rows  → shifts 0, 0.5 → back to 0
        //   stagger   (1/3): 3 rows  → shifts 0, 1/3, 2/3 → back to 0
        const cycleRows = offsetFrac === 0.5 ? 2 : 3;

        // Canvas covers 1 tileW wide × cycleRows tileH tall
        const PX_PER_TILE = 256;
        const W = PX_PER_TILE;
        const H = PX_PER_TILE * cycleRows;
        const canvas = new OffscreenCanvas(W, H);
        const ctx = canvas.getContext('2d', { alpha: false })!;

        const coverageWmm = tileWmm;   // canvas width covers 1 tile width
        const coverageHmm = tileHmm * cycleRows;

        const gapX = this._gapPx(gapMm, W, coverageWmm);
        const gapY = this._gapPx(gapMm, H, coverageHmm);
        const tileWpx = W; // exactly one tile width
        const tileHpx = Math.round(H / cycleRows);

        ctx.fillStyle = gapColor;
        ctx.fillRect(0, 0, W, H);

        for (let row = 0; row < cycleRows; row++) {
            const shiftFrac = ((row * offsetFrac) % 1);
            const shiftPx = Math.round(shiftFrac * tileWpx);
            const y = row * tileHpx;

            // Draw tiles across the row. Because the canvas wraps horizontally,
            // we draw from -tileW to ensure partial left-edge tiles appear.
            for (let x = -tileWpx + shiftPx; x < W; x += tileWpx) {
                const drawX = x + gapX / 2;
                const drawY = y + gapY / 2;
                const drawW = tileWpx - gapX;
                const drawH = tileHpx - gapY;

                this._drawPlank(ctx, drawX, drawY, drawW, drawH, bitmap);

                // Wrap: tile extends past right edge → redraw at left
                if (x + tileWpx > W) {
                    this._drawPlank(ctx, drawX - W, drawY, drawW, drawH, bitmap);
                }
                // Wrap: tile starts before left edge → redraw at right
                if (x < 0) {
                    this._drawPlank(ctx, drawX + W, drawY, drawW, drawH, bitmap);
                }
            }
        }

        // Repeat: tiles per metre along each axis
        const tex = this._finalizePavingTex(canvas);
        tex.repeat.set(1000 / coverageWmm, 1000 / coverageHmm);
        return tex;
    }

    // ── Herringbone pattern ───────────────────────────────────────────────

    private _pavingHerringbone(gapMm: number, gapColor: string, tileWmm: number, tileHmm: number, bitmap: ImageBitmap | null): THREE.Texture {
        const W = 1024, H = 1024;
        const canvas = new OffscreenCanvas(W, H);
        const ctx = canvas.getContext('2d', { alpha: false })!;
        const gap = this._gapPx(gapMm, W);

        ctx.fillStyle = gapColor;
        ctx.fillRect(0, 0, W, H);

        // Convert tile size from mm to pixels (canvas covers 1m)
        const plankW = Math.max(8, Math.round(this._mmToPx(tileWmm, W)));
        const plankH = Math.max(4, Math.round(this._mmToPx(tileHmm, H)));
        const stepX = plankW + plankH;

        // Work in rotated space (45°), draw transformed rects
        const cos45 = Math.SQRT1_2;
        const sin45 = Math.SQRT1_2;
        const cx = W / 2, cy = H / 2;
        const diag = Math.hypot(W, H) + plankW + plankH;

        const drawRotatedRect = (u0: number, v0: number, u1: number, v1: number) => {
            const transform = (u: number, v: number) => ({
                x: cx + u * cos45 - v * sin45,
                y: cy + u * sin45 + v * cos45,
            });
            const p0 = transform(u0, v0);
            const p1 = transform(u1, v0);
            const p2 = transform(u1, v1);
            const p3 = transform(u0, v1);

            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.lineTo(p3.x, p3.y);
            ctx.closePath();

            if (bitmap) {
                ctx.save();
                ctx.clip();
                // Apply the exact 45-degree rotation the points were transformed by
                ctx.translate(cx, cy);
                ctx.rotate(45 * Math.PI / 180);
                // Now draw the image perfectly aligned to the plank's local space
                ctx.drawImage(bitmap, u0, v0, u1 - u0, v1 - v0);
                ctx.restore();
            } else {
                const vary = Math.random() * 20 - 10;
                const r = Math.min(255, Math.max(0, 212 + vary));
                const g = Math.min(255, Math.max(0, 199 + vary));
                const b = Math.min(255, Math.max(0, 181 + vary));
                ctx.fillStyle = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
                ctx.fill();
            }

            // Edge highlights
            ctx.strokeStyle = 'rgba(255,255,255,0.15)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(0,0,0,0.15)';
            ctx.beginPath();
            ctx.moveTo(p2.x, p2.y);
            ctx.lineTo(p3.x, p3.y);
            ctx.lineTo(p0.x, p0.y);
            ctx.stroke();
        };

        let row = 0;
        for (let v = -diag; v < diag; v += plankH) {
            const rowShift = ((row % 2) === 0 ? 0 : stepX / 2);
            for (let u = -diag + rowShift; u < diag; u += stepX) {
                // Horizontal plank
                drawRotatedRect(u + gap / 2, v + gap / 2, u + plankW - gap / 2, v + plankH - gap / 2);
                // Vertical plank (perpendicular)
                drawRotatedRect(u + plankW + gap / 2, v - (plankW - plankH) + gap / 2,
                    u + plankW + plankH - gap / 2, v + plankH - gap / 2);
            }
            row++;
        }

        return this._finalizePavingTex(canvas);
    }

    // ── Chevron pattern ───────────────────────────────────────────────────

    private _pavingChevron(gapMm: number, gapColor: string, tileWmm: number, tileHmm: number, bitmap: ImageBitmap | null): THREE.Texture {
        // For Chevron to tile seamlessly, the canvas must cover exactly one full horizontal tile,
        // and exactly TWO vertical rows (Right-slant, Left-slant cycle).
        const coverageWmm = tileWmm;
        const coverageHmm = tileHmm * 2;

        const W = 256; 
        const H = 512; // 2 rows of 256
        const canvas = new OffscreenCanvas(W, H);
        const ctx = canvas.getContext('2d', { alpha: false })!;
        const gap = this._gapPx(gapMm, W, coverageWmm);

        ctx.fillStyle = gapColor;
        ctx.fillRect(0, 0, W, H);

        const plankW = W; // exactly 1 canvas width
        const plankH = H / 2; // exactly half the canvas height
        const slant = plankH; // 45-degree angle shift means dx = dy

        for (let row = 0; row < 2; row++) {
            // In 3D, V=0 maps to the bottom of the canvas texture, but corresponds to small Z (Top in 2D).
            // To make the 3D texture match the 2D view perfectly, we invert the row alternating logic.
            const rightSlant = (row % 2 !== 0);
            const y = row * plankH;

            // Draw planks sweeping horizontally.
            // Start far enough left (-plankW * 2) so that right-slanting parallelograms
            // bleed fully into the left edge of the canvas (x=0).
            for (let x = -plankW * 2; x <= W; x += plankW) {
                ctx.beginPath();
                if (rightSlant) {
                    ctx.moveTo(x + gap / 2, y + gap / 2);
                    ctx.lineTo(x + plankW - gap / 2, y + gap / 2);
                    ctx.lineTo(x + plankW + slant - gap / 2, y + plankH - gap / 2);
                    ctx.lineTo(x + slant + gap / 2, y + plankH - gap / 2);
                } else {
                    ctx.moveTo(x + slant + gap / 2, y + gap / 2);
                    ctx.lineTo(x + plankW + slant - gap / 2, y + gap / 2);
                    ctx.lineTo(x + plankW - gap / 2, y + plankH - gap / 2);
                    ctx.lineTo(x + gap / 2, y + plankH - gap / 2);
                }
                ctx.closePath();

                if (bitmap) {
                    ctx.save();
                    ctx.clip();
                    ctx.drawImage(bitmap, x, y, plankW + slant, plankH);
                    ctx.restore();
                } else {
                    const vary = Math.random() * 20 - 10;
                    const r = Math.min(255, Math.max(0, 212 + vary));
                    const g = Math.min(255, Math.max(0, 199 + vary));
                    const b = Math.min(255, Math.max(0, 181 + vary));
                    ctx.fillStyle = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
                    ctx.fill();
                }

                // Subtle edge highlight
                ctx.strokeStyle = 'rgba(255,255,255,0.12)';
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        }

        const tex = this._finalizePavingTex(canvas);
        // Correct texture repetition based on the actual physical coverage of the canvas pattern
        tex.repeat.set(1000 / coverageWmm, 1000 / coverageHmm);
        return tex;
    }

    dispose(): void {
        this.cache.forEach(t => t.dispose());
        this.cache.clear();
        this.pavingCache.forEach(t => t.dispose());
        this.pavingCache.clear();
    }
}

/** Singleton — one instance per worker thread. */
export const workerTextureCache = new WorkerTextureCache();

