import React, { useRef } from 'react';
import { useCameraStore } from '../../../store/cameraStore';
import { useUIStore } from '../../../store/uiStore';
import { Box } from '@mui/material';

export const CameraOverlay2D: React.FC = () => {
    const pos = useCameraStore(s => s.position);
    const target = useCameraStore(s => s.target);
    const fov = useCameraStore(s => s.fov);
    const yaw = useCameraStore(s => s.rotationY);
    const setCameraState = useCameraStore(s => s.setCameraState);
    const setIsTracking = useCameraStore(s => s.setIsTracking);
    
    const zoom = useUIStore(s => s.zoom);
    const panX = useUIStore(s => s.panX);
    const panY = useUIStore(s => s.panY);
    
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
        
        if (dragStart.current.isTargetDrag) {
            setCameraState(
                pos, 
                [dragStart.current.targetStartX + dxMeters, target[1], dragStart.current.targetStartZ + dyMeters],
                fov,
                yaw
            );
        } else {
            // Dragging the camera ICON should pan BOTH precisely together (strafing)
            setCameraState(
                [dragStart.current.camStartX + dxMeters, pos[1], dragStart.current.camStartZ + dyMeters],
                [dragStart.current.targetStartX + dxMeters, target[1], dragStart.current.targetStartZ + dyMeters],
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
    const radius = 60 * zoom; 
    const fovRad = (fov * Math.PI) / 180;
    
    // View cone polygon points projecting outward toward the target anchor
    const ax1 = Math.cos(angleCanvas - fovRad / 2) * radius;
    const ay1 = Math.sin(angleCanvas - fovRad / 2) * radius;
    const ax2 = Math.cos(angleCanvas + fovRad / 2) * radius;
    const ay2 = Math.sin(angleCanvas + fovRad / 2) * radius;

    return (
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 50, overflow: 'hidden' }}>
            {/* View Cone */}
            <svg style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'visible' }}>
                <path
                    d={`M ${screenX} ${screenY} L ${screenX + ax1} ${screenY + ay1} A ${radius} ${radius} 0 0 1 ${screenX + ax2} ${screenY + ay2} Z`}
                    fill="rgba(20, 184, 166, 0.2)"
                    stroke="rgba(20, 184, 166, 0.4)"
                    strokeWidth="1"
                />

                {/* Line connecting camera safely to target map */}
                <line
                    x1={screenX} y1={screenY}
                    x2={targetScreenX} y2={targetScreenY}
                    stroke="rgba(20, 184, 166, 0.4)"
                    strokeWidth="1.5"
                    strokeDasharray="4 2"
                />
            </svg>

            {/* Target Anchor (Blue Square dragging intercept) */}
            <Box
                onPointerDown={(e) => handlePointerDown(e, true)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                sx={{
                    position: 'absolute',
                    left: targetScreenX,
                    top: targetScreenY,
                    width: 12,
                    height: 12,
                    transform: 'translate(-50%, -50%)',
                    backgroundColor: 'rgba(255, 255, 255, 0.9)',
                    border: '2px solid #3b82f6',
                    cursor: 'crosshair',
                    pointerEvents: 'auto',
                    borderRadius: '2px',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                    '&:hover': {
                        backgroundColor: '#3b82f6'
                    }
                }}
            />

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
                {/* SVG Camera Icon strictly pointing Up mapped to -90 Canvas Deg */}
                <svg width="24" height="20" viewBox="0 0 24 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect y="4" width="24" height="16" rx="3" fill="#4B5563" />
                    <path d="M6 4V2C6 0.89543 6.89543 0 8 0H16C17.1046 0 18 0.89543 18 2V4H6Z" fill="#4B5563" />
                    <rect x="8" y="4" width="8" height="6" fill="#374151" />
                    <circle cx="12" cy="12" r="4" fill="#1F2937" />
                    <circle cx="12" cy="12" r="2" fill="#9CA3AF" />
                </svg>
            </Box>
        </div>
    );
};
