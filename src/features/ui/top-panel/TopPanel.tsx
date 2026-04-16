import React from 'react';
import { useUIStore } from '../../../store/uiStore';
import { cameraStudioBridge } from '../../video-render/cameraStudioBridge';
import { getTotalDuration } from '../../video-render/utils/cameraPathUtils';
import { VideoTopBar } from '../../video-render/components/VideoTopBar';
import { EditorTopBar } from './EditorTopBar';
import { WalkTopBar } from './WalkTopBar';
import { RenderTopBar } from './RenderTopBar';

/**
 * TopPanel.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Central dispatcher for the application header.
 *
 * Switches between specialized top bars based on the current mode:
 * 1. Camera Studio → Video Render header + horizontal tool strip
 * 2. EDIT Mode     → EditorTopBar (Standard 2D/3D editor tools)
 * 3. WALK Mode     → WalkTopBar   (360 Realistic Walkthrough experience)
 * 4. RENDER Mode   → RenderTopBar (Render Studio configuration)
 */

const CameraStudioTopContent: React.FC = () => {
    const lenses = useUIStore(s => s.cameraStudio.lenses);
    const totalDuration = getTotalDuration(lenses);

    return (
        <VideoTopBar
            onExport={() => cameraStudioBridge.handleExport?.()}
            onExit={() => cameraStudioBridge.handleExit?.()}
            totalDuration={totalDuration}
        />
    );
};

export const TopPanel: React.FC = () => {
    const viewMode = useUIStore(s => s.viewMode);
    const interactionMode3D = useUIStore(s => s.interactionMode3D);
    const isCameraStudioOpen = useUIStore(s => s.isCameraStudioOpen);

    if (isCameraStudioOpen) return <CameraStudioTopContent />;

    if (viewMode === '3d') {
        if (interactionMode3D === 'RENDER') return <RenderTopBar />;
        if (interactionMode3D === 'WALK') return <WalkTopBar />;
    }

    return <EditorTopBar />;
};
