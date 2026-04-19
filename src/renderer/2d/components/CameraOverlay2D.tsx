import React, { useRef } from 'react';
import { useCameraStore } from '../../../store/cameraStore';
import { useUIStore } from '../../../store/uiStore';
import { Box, useTheme } from '@mui/material';

export const CameraOverlay2D: React.FC = () => {
    const pos = useCameraStore(s => s.position);
    const target = useCameraStore(s => s.target);
    const fov = useCameraStore(s => s.fov);
    const yaw = useCameraStore(s => s.rotationY);
    const setCameraState = useCameraStore(s => s.setCameraState);
    const setIsTracking = useCameraStore(s => s.setIsTracking);
    const interactionMode3D = useUIStore(s => s.interactionMode3D);
    const theme = useTheme();
    const zoom = useUIStore(s => s.zoom);
    const panX = useUIStore(s => s.panX);
    const panY = useUIStore(s => s.panY);

    const PLAYER_HEIGHT = 1.6; // meters — matches Player3D
    const isWalkMode = interactionMode3D === 'WALK' || interactionMode3D === 'PANORAMA';

    const isDragging = useRef(false);
    const dragStart = useRef({
        x: 0,
        y: 0,
        isTargetDrag: false,
        camStartX: 0,
        camStartZ: 0,
        targetStartX: 0,
        targetStartZ: 0
    });

    // ── Coordinate Synchronization Pipeline ─────────────────────────────────
    // Three.js (cameraStore) is strictly defined in METERS mathematically.
    // The Pixi JS grid overlay operates intrinsically in MILLIMETERS!
    // We map Meters -> Millimeters visually.
    const pxMm = pos[0] * 1000;
    const pzMm = pos[2] * 1000;
    const txMm = target[0] * 1000;
    const tzMm = target[2] * 1000;

    const screenX = pxMm * zoom + panX;
    const screenY = pzMm * zoom + panY;
    const targetScreenX = txMm * zoom + panX;
    const targetScreenY = tzMm * zoom + panY;

    const handlePointerDown = (e: React.PointerEvent, isTargetDrag: boolean) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        isDragging.current = true;
        dragStart.current = {
            x: e.clientX,
            y: e.clientY,
            isTargetDrag,
            // Capture raw 3D store initial positions (METERS)
            camStartX: pos[0],
            camStartZ: pos[2],
            targetStartX: target[0],
            targetStartZ: target[2]
        };
        setIsTracking(true); // Inform 3D engine we are actively commanding
    };

    const handlePointerMove = (e: React.PointerEvent) => {
        if (!isDragging.current) return;

        // Calculate world delta from screen delta originally in Millimetres
        // Then divide by 1000 to cast the final drag momentum back into METERS.
        const dxMeters = ((e.clientX - dragStart.current.x) / zoom) / 1000;
        const dyMeters = ((e.clientY - dragStart.current.y) / zoom) / 1000;

        // In Walk/Panorama mode, always lock Y to player height when dragging 
        const newY = isWalkMode ? PLAYER_HEIGHT : pos[1];
        const targetY = isWalkMode ? PLAYER_HEIGHT : target[1];

        if (dragStart.current.isTargetDrag) {
            setCameraState(
                pos,
                [dragStart.current.targetStartX + dxMeters, targetY, dragStart.current.targetStartZ + dyMeters],
                fov,
                yaw
            );
        } else {
            // Dragging the camera ICON should pan BOTH precisely together (strafing)
            setCameraState(
                [dragStart.current.camStartX + dxMeters, newY, dragStart.current.camStartZ + dyMeters],
                [dragStart.current.targetStartX + dxMeters, targetY, dragStart.current.targetStartZ + dyMeters],
                fov,
                yaw
            );
        }
    };

    const handlePointerUp = (e: React.PointerEvent) => {
        if (isDragging.current) {
            isDragging.current = false;
            e.currentTarget.releasePointerCapture(e.pointerId);
            setIsTracking(false);
        }
    };

    // Calculate the Canvas XY plane view cone and lens orientation.
    // Pixi Y axis goes down, X goes right.
    const angleCanvas = Math.atan2(targetScreenY - screenY, targetScreenX - screenX);
    const distanceToTarget = Math.hypot(targetScreenX - screenX, targetScreenY - screenY);
    // Use target distance as the cone radius so it ends exactly where the handle is (clamp minimum to keep it visible if too close)
    const radius = Math.max(distanceToTarget, 20 * zoom);
    const fovRad = (fov * Math.PI) / 180;
    const activeBg = `${theme.palette.primary.main}`;
    // View cone polygon points projecting outward toward the target anchor
    const ax1 = Math.cos(angleCanvas - fovRad / 2) * radius;
    const ay1 = Math.sin(angleCanvas - fovRad / 2) * radius;
    const ax2 = Math.cos(angleCanvas + fovRad / 2) * radius;
    const ay2 = Math.sin(angleCanvas + fovRad / 2) * radius;

    return (
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 50, overflow: 'hidden' }}>
            {/* View Cone — Walk mode only */}
            <svg style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'visible' }}>
                {isWalkMode && (
                    <path
                        d={`M ${screenX} ${screenY} L ${screenX + ax1} ${screenY + ay1} A ${radius} ${radius} 0 0 1 ${screenX + ax2} ${screenY + ay2} Z`}
                        fill={theme.palette.mode === 'dark' ? 'rgba(0, 229, 255, 0.15)' : 'rgba(30, 143, 130, 0.15)'}
                        stroke={theme.palette.mode === 'dark' ? 'rgba(0, 229, 255, 0.4)' : 'rgba(30, 143, 130, 0.4)'}
                        strokeWidth="1"
                    />
                )}

                {!isWalkMode && (
                    <line
                        x1={screenX} y1={screenY}
                        x2={targetScreenX} y2={targetScreenY}
                        stroke={theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.5)' : 'rgba(0, 0, 0, 0.6)'}
                        strokeWidth="1.5"
                        strokeDasharray="4 2"
                    />
                )}
            </svg>

            {/* Target Anchor (Circle with rotation arrows) */}
            <Box
                onPointerDown={(e) => handlePointerDown(e, true)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                sx={{
                    position: 'absolute',
                    left: targetScreenX,
                    top: targetScreenY,
                    // Center exactly
                    transform: 'translate(-50%, -50%)',
                    width: isWalkMode ? 24 : 16,
                    height: isWalkMode ? 24 : 16,
                    cursor: isWalkMode ? 'ew-resize' : 'crosshair',
                    pointerEvents: 'auto',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                }}
            >
                {/* Visual SVG for the target handle so it rotates to face the camera */}
                <svg
                    width="100%" height="100%"
                    viewBox="-12 -12 24 24"
                    style={{
                        transform: `rotate(${angleCanvas * 180 / Math.PI + 90}deg)`,
                        overflow: 'visible',
                        filter: 'drop-shadow(0px 2px 4px rgba(0,0,0,0.3))'
                    }}
                >
                    {isWalkMode ? (
                        <>
                            {/* Main circular knob */}
                            <circle cx="0" cy="0" r="7" fill={`${activeBg}`} stroke="#FFFFFF" strokeWidth="1.5" />
                            {/* Left rotation indicator triangle */}
                            <polygon points="-12,0 -9,-3 -9,3" fill={`${activeBg}`} stroke="#FFFFFF" strokeWidth="1" />
                            {/* Right rotation indicator triangle */}
                            <polygon points="12,0 9,-3 9,3" fill={`${activeBg}`} stroke="#FFFFFF" strokeWidth="1" />
                        </>
                    ) : (
                        <>
                            <circle cx="0" cy="0" r="5" fill={`${activeBg}`} />
                            <circle cx="0" cy="0" r="10" fill="transparent" stroke={`${activeBg}`} strokeWidth="1.5" strokeDasharray="2 2" />
                            {/* Small arrows like screenshot 2 */}
                            <polygon points="0,-13 -2,-10 2,-10" fill={`${activeBg}`} stroke="#FFFFFF" strokeWidth="1" />
                            <polygon points="0,13 -2,10 2,10" fill={`${activeBg}`} stroke="#FFFFFF" strokeWidth="1" />
                            <polygon points="-13,0 -10,-2 -10,2" fill={`${activeBg}`} stroke="#FFFFFF" strokeWidth="1" />
                            <polygon points="13,0 10,-2 10,2" fill={`${activeBg}`} stroke="#FFFFFF" strokeWidth="1" />
                        </>
                    )}
                </svg>
            </Box>

            {/* Camera Body Handle */}
            <Box
                onPointerDown={(e) => handlePointerDown(e, false)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                sx={{
                    position: 'absolute',
                    left: screenX,
                    top: screenY,
                    // Convert Canvas radian vector back to purely vertical-offset SVG block degree
                    transform: `translate(-50%, -50%) rotate(${angleCanvas * 180 / Math.PI + 90}deg)`,
                    width: 32,
                    height: 24,
                    cursor: 'grab',
                    pointerEvents: 'auto',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    '&:active': { cursor: 'grabbing' },
                    filter: 'drop-shadow(0px 4px 6px rgba(0, 0, 0, 0.4))'
                }}
            >
                <svg width="24" height="20" viewBox="0 0 24 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect y="4" width="24" height="16" rx="3" fill={theme.palette.text.primary} />
                    <path d="M6 4V2C6 0.89543 6.89543 0 8 0H16C17.1046 0 18 0.89543 18 2V4H6Z" fill={theme.palette.text.primary} />
                    <rect x="8" y="4" width="8" height="6" fill={theme.palette.background.paper} />
                    <circle cx="12" cy="12" r="4" fill={theme.palette.primary.main} />
                    <circle cx="12" cy="12" r="2" fill="#FFFFFF" />
                </svg>
            </Box>
        </div>
    );
};
