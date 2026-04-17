import React from 'react';
import { Box } from '@mui/material';
import { useUIStore } from '../../../store/uiStore';
import { cameraStudioBridge } from '../../video-render/cameraStudioBridge';
import { VideoTimelineScrubber } from '../../video-render/components/VideoTimelineScrubber';
import { CanvasControls } from './CanvasControls';

/**
 * BottomPanel.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Central dispatcher for the bottom bar.
 *
 * Switches between:
 * 1. Camera Studio → TimelineScrubber (Playback controls)
 * 2. Default       → CanvasControls (Zoom, visibility, layers)
 */

const LEFT_PANEL_WIDTH = 280;
const RIGHT_PANEL_WIDTH = 340;

const CameraStudioBottomContent: React.FC = () => {
    const isPlaying = useUIStore(s => s.cameraStudio.isPlaying);
    const leftPanelOpen = useUIStore(s => s.cameraStudio.leftPanelOpen);
    const rightPanelOpen = useUIStore(s => s.cameraStudio.rightPanelOpen);

    return (
        <Box sx={{
            marginLeft: leftPanelOpen ? `${LEFT_PANEL_WIDTH}px` : 0,
            marginRight: rightPanelOpen ? `${RIGHT_PANEL_WIDTH}px` : 0,
            transition: 'margin-left 0.3s cubic-bezier(0.4, 0, 0.2, 1), margin-right 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        }}>
            <VideoTimelineScrubber
                onPlay={() => cameraStudioBridge.playback?.play()}
                onPause={() => cameraStudioBridge.playback?.pause()}
                onReset={() => cameraStudioBridge.playback?.reset()}
                onScrubTo={(t) => cameraStudioBridge.playback?.scrubTo(t)}
                isPlaying={isPlaying}
            />
        </Box>
    );
};

export const BottomPanel: React.FC = () => {
    const isCameraStudioOpen = useUIStore(s => s.isCameraStudioOpen);

    if (isCameraStudioOpen) return <CameraStudioBottomContent />;

    return <CanvasControls />;
};
