import React, { useCallback } from 'react';
import { useUIStore } from '../../../store/uiStore';
import { Maximize2, Minus, Plus } from 'lucide-react';

// Zoom levels for the step buttons (same factor as the worker's wheel handler)
const ZOOM_FACTOR = 1.25;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;

// Preset zoom percentages shown in the dropdown
const ZOOM_PRESETS = [25, 50, 75, 100, 150, 200, 300, 400];

interface ZoomControls2DProps {
    /** Callback so the component can instruct the worker to re-center the view */
    onResetView?: () => void;
}

export const ZoomControls2D: React.FC<ZoomControls2DProps> = ({ onResetView }) => {
    const zoom = useUIStore(s => s.zoom);
    const setZoom = useUIStore(s => s.setZoom);
    const setPan = useUIStore(s => s.setPan);

    const pct = Math.round(zoom * 100);

    // ── Zoom in / out centred on the viewport ─────────────────────────────
    const zoomBy = useCallback((factor: number) => {
        const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
        // Keep the scene visually centred: adjust pan so centre stays centre.
        // We read the viewport size from the canvas container.
        const el = document.querySelector('.canvas-container') as HTMLDivElement | null;
        const cx = el ? el.clientWidth / 2 : window.innerWidth / 2;
        const cy = el ? el.clientHeight / 2 : window.innerHeight / 2;

        const panX = useUIStore.getState().panX;
        const panY = useUIStore.getState().panY;
        const realFactor = next / zoom;
        const newPanX = cx - (cx - panX) * realFactor;
        const newPanY = cy - (cy - panY) * realFactor;

        setZoom(next);
        setPan(newPanX, newPanY);
    }, [zoom, setZoom, setPan]);

    const zoomIn = useCallback(() => zoomBy(ZOOM_FACTOR), [zoomBy]);
    const zoomOut = useCallback(() => zoomBy(1 / ZOOM_FACTOR), [zoomBy]);

    const zoomToPreset = useCallback((pct: number) => {
        const next = pct / 100;
        const el = document.querySelector('.canvas-container') as HTMLDivElement | null;
        const cx = el ? el.clientWidth / 2 : window.innerWidth / 2;
        const cy = el ? el.clientHeight / 2 : window.innerHeight / 2;
        const panX = useUIStore.getState().panX;
        const panY = useUIStore.getState().panY;
        const realFactor = next / zoom;
        setZoom(next);
        setPan(cx - (cx - panX) * realFactor, cy - (cy - panY) * realFactor);
    }, [zoom, setZoom, setPan]);

    const resetView = useCallback(() => {
        // Reset zoom to 1, centre on the viewport
        const el = document.querySelector('.canvas-container') as HTMLDivElement | null;
        const cx = el ? el.clientWidth / 2 : 600;
        const cy = el ? el.clientHeight / 2 : 400;
        setZoom(1);
        setPan(cx, cy);
        onResetView?.();
    }, [setZoom, setPan, onResetView]);

    return (
        <div className="zoom-controls-2d" role="toolbar" aria-label="Zoom controls">
            {/* Zoom out */}
            <button
                id="zoom-out-btn"
                className="zoom-ctrl-btn"
                onClick={zoomOut}
                disabled={zoom <= MIN_ZOOM}
                title="Zoom Out  (Ctrl +  −)"
                aria-label="Zoom out"
            >
                <Minus size={13} />
            </button>

            {/* Percentage pill — click to cycle presets */}
            <div className="zoom-percent-wrap">
                <select
                    id="zoom-preset-select"
                    className="zoom-percent-select"
                    value={ZOOM_PRESETS.includes(pct) ? pct : ''}
                    onChange={e => zoomToPreset(Number(e.target.value))}
                    aria-label="Zoom preset"
                    title="Select zoom level"
                >
                    {!ZOOM_PRESETS.includes(pct) && (
                        <option value="" disabled>{pct}%</option>
                    )}
                    {ZOOM_PRESETS.map(p => (
                        <option key={p} value={p}>{p}%</option>
                    ))}
                </select>
                <span className="zoom-percent-display" aria-live="polite">{pct}%</span>
            </div>

            {/* Zoom in */}
            <button
                id="zoom-in-btn"
                className="zoom-ctrl-btn"
                onClick={zoomIn}
                disabled={zoom >= MAX_ZOOM}
                title="Zoom In  (Ctrl +  +)"
                aria-label="Zoom in"
            >
                <Plus size={13} />
            </button>

            <div className="zoom-ctrl-sep" />

            {/* Reset view */}
            <button
                id="reset-view-btn"
                className="zoom-ctrl-btn"
                onClick={resetView}
                title="Reset View  (Ctrl + 0)"
                aria-label="Reset view to 100%"
            >
                <Maximize2 size={13} />
            </button>
        </div>
    );
};
