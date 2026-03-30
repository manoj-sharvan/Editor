/**
 * Scene3D.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Entry point for the 3D view.
 *
 * Always uses the OffscreenCanvas + Web Worker renderer (no R3F).
 * Falls back to an informational message if the browser's GPU sandbox
 * does not support WebGL inside a Web Worker (Safari < 16.4, Firefox ESR 102,
 * or Edge with GPU hardware acceleration disabled).
 *
 * The actual WebGL, Three.js scene, lighting, and render loop all live in
 * render.worker.ts. React only owns the canvas element and DOM overlays.
 *
 * Browser support:
 *   Chrome 69+, Edge 79+, Firefox 105+, Safari 16.4+, Chrome Android  ✅
 *   Safari < 16.4, Firefox ESR 102, sandboxed WebViews                 ❌ → message
 */

import React from 'react';
import { OffscreenScene3D } from './OffscreenScene3D';

// ── OffscreenCanvas + WebGL probe (runs once synchronously at module load) ────
// We probe on the main thread because it has the same GPU sandbox restrictions
// as the worker, so this reliably predicts worker WebGL availability.
// Takes < 1 ms; releases the GPU handle immediately.

function detectOffscreenWebGL(): boolean {
    try {
        if (typeof OffscreenCanvas === 'undefined') return false;
        if (typeof HTMLCanvasElement !== 'undefined') {
            const probe = document.createElement('canvas');
            if (typeof probe.transferControlToOffscreen !== 'function') return false;
        }
        const oc  = new OffscreenCanvas(1, 1);
        const ctx = oc.getContext('webgl2') ?? oc.getContext('webgl');
        if (!ctx) return false;
        // Release immediately — no resource leak
        (ctx as WebGLRenderingContext).getExtension('WEBGL_lose_context')?.loseContext();
        return true;
    } catch {
        return false;
    }
}

const OFFSCREEN_SUPPORTED = detectOffscreenWebGL();

// ── Scene3D ───────────────────────────────────────────────────────────────────

export const Scene3D: React.FC = () => {
    if (!OFFSCREEN_SUPPORTED) {
        return (
            <div style={{
                display:        'flex',
                flexDirection:  'column',
                alignItems:     'center',
                justifyContent: 'center',
                height:         '100%',
                gap:            '12px',
                color:          '#888',
                fontSize:       '14px',
                fontFamily:     'system-ui, sans-serif',
            }}>
                <span style={{ fontSize: '32px' }}>🖥️</span>
                <strong style={{ color: '#555' }}>3D view unavailable</strong>
                <p style={{ margin: 0, textAlign: 'center', maxWidth: 320 }}>
                    Your browser does not support WebGL inside a Web Worker.
                    Please enable hardware acceleration in your browser settings,
                    or upgrade to Chrome 69+, Edge 79+, Firefox 105+, or Safari 16.4+.
                </p>
            </div>
        );
    }

    return <OffscreenScene3D />;
};
