/**
 * cameraStudioBridge.ts
 * ---------------------------------------------------------------------------
 * Module-level singleton bridge for sharing Camera Studio hook instances
 * and callbacks between the headless CameraStudioManager and leaf UI
 * components (TopPanel, BottomPanel, ViewportLayer, Dialogs).
 *
 * Pattern matches existing bridges in the codebase:
 *   - useMaterialEditorBridge.ts
 *   - SceneBridge.ts
 *
 * Populated by CameraStudioManager on mount, cleared on unmount.
 */

import type { CameraPlaybackControls } from './hooks/useCameraPlayback';
import type { LensManagementActions } from './hooks/useLensManagement';
import type { InteractionHandlerActions } from './hooks/useInteractionHandlers';

export interface CameraStudioBridge {
    // Singleton hook instances
    playback: CameraPlaybackControls | null;
    interaction: InteractionHandlerActions | null;
    lensManagement: LensManagementActions | null;

    // Callbacks
    handleExport: (() => void) | null;
    handleExit: (() => void) | null;
    handleConfirmExport: (() => Promise<void>) | null;

    // Viewport authoring handlers
    handleAuthoringPointerDown: ((e: React.PointerEvent) => void) | null;
    handleAuthoringWheel: ((e: React.WheelEvent) => void) | null;
    handleAuthoringMouseMove: ((e: React.MouseEvent) => void) | null;

    // Trigger render confirm dialog (registered by CameraStudioDialogs)
    triggerRenderConfirm: (() => void) | null;

    // Refs (stable — survive remounts)
    centerRef: React.MutableRefObject<HTMLDivElement | null>;
    captureRef: React.MutableRefObject<HTMLDivElement | null>;
}

export const cameraStudioBridge: CameraStudioBridge = {
    playback: null,
    interaction: null,
    lensManagement: null,
    handleExport: null,
    handleExit: null,
    handleConfirmExport: null,
    handleAuthoringPointerDown: null,
    handleAuthoringWheel: null,
    handleAuthoringMouseMove: null,
    triggerRenderConfirm: null,
    centerRef: { current: null },
    captureRef: { current: null },
};

/** Reset all bridge fields except stable refs. */
export function clearBridge(): void {
    cameraStudioBridge.playback = null;
    cameraStudioBridge.interaction = null;
    cameraStudioBridge.lensManagement = null;
    cameraStudioBridge.handleExport = null;
    cameraStudioBridge.handleExit = null;
    cameraStudioBridge.handleConfirmExport = null;
    cameraStudioBridge.handleAuthoringPointerDown = null;
    cameraStudioBridge.handleAuthoringWheel = null;
    cameraStudioBridge.handleAuthoringMouseMove = null;
    cameraStudioBridge.triggerRenderConfirm = null;
    cameraStudioBridge.centerRef.current = null;
    cameraStudioBridge.captureRef.current = null;
}
