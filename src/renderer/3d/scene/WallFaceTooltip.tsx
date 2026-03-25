/**
 * WallFaceTooltip.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * DOM overlay tooltip shown when a single wall face is selected.
 * Renders outside the R3F <Canvas> — zero reconciler conflicts.
 *
 * Shows:
 *  • "Wall Face Selected" label
 *  • "Select Full Wall  [Ctrl+Click]" button → upgrades to full selection
 *  • Auto-hides when selection clears or mode=full
 */

import React, { useEffect, useRef, useCallback } from 'react';
import { useWallSelectState, setWallSelectState } from './wallSelectState';
import './WallFaceTooltip.css';

// Typed window extension for the callbacks set by SceneAdapter
declare global {
    interface Window {
        __wallFullSelectCallback?: (wallId: string) => void;
        __wallFaceCenterScreen?: { x: number; y: number };
    }
}

export const WallFaceTooltip: React.FC = () => {
    const { wallId, mode, faceCenter, hoveredWallId } = useWallSelectState();
    const tooltipRef = useRef<HTMLDivElement>(null);

    // Position the tooltip near the screen-projected face center on every update
    useEffect(() => {
        const el = tooltipRef.current;
        if (!el) return;
        if (!faceCenter || mode !== 'face' || hoveredWallId !== wallId) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            return;
        }

        const proj = window.__wallFaceCenterScreen;
        if (!proj) return;

        el.style.left = `${proj.x}px`;
        el.style.top = `${proj.y - 52}px`;
        el.style.opacity = '1';
        el.style.pointerEvents = 'auto';
    }, [faceCenter, mode, hoveredWallId, wallId]);

    const onSelectFull = useCallback(() => {
        if (window.__wallFullSelectCallback && wallId) {
            window.__wallFullSelectCallback(wallId);
            setWallSelectState({ mode: 'full' });
        }
    }, [wallId]);

    if (mode !== 'face' || !wallId || hoveredWallId !== wallId) return null;

    return (
        <div ref={tooltipRef} className="wft-root" style={{ opacity: 0, pointerEvents: 'none' }}>

            <button className="wft-btn" onClick={onSelectFull}>
                <span className="wft-icon">⬛</span>
                Hold
                <kbd className="wft-kbd">Ctrl</kbd>
                and click to select wall
            </button>
        </div>
    );
};
