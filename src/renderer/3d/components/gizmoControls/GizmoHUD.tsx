/**
 * GizmoHUD.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Renders the GizmoOverlay in the REGULAR React/DOM tree (outside <Canvas>).
 * This avoids the R3F reconciler boundary issue with react-dom portals.
 *
 * Place this as a sibling of <Canvas> inside Scene3D.
 */

import React, { useCallback } from 'react';
import { GizmoOverlay, type GizmoMode } from './GizmoOverlay';
import { useGizmoHUDState, setGizmoHUDState } from './gizmoState';

export const GizmoHUD: React.FC = () => {
    const { target, camera, canvas, dragging, dragInfo, mode, visible } = useGizmoHUDState();

    const handleModeChange = useCallback((m: GizmoMode) => {
        setGizmoHUDState({ mode: m });
        // Also tell GizmoController about the mode change via the callback stored in state
        const state = (window as any).__gizmoModeCallback;
        if (typeof state === 'function') state(m);
    }, []);

    if (!visible || !target || !camera || !canvas) return null;

    return (
        <GizmoOverlay
            target={target}
            camera={camera}
            canvas={canvas}
            dragging={dragging}
            dragInfo={dragInfo}
            mode={mode}
            onModeChange={handleModeChange}
        />
    );
};
