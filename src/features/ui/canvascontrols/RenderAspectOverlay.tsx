import React, { useEffect, useRef, useState } from 'react';
import { useUIStore } from '../../../store/uiStore';

/**
 * Parses the ratio string (e.g., '16:9', '4:3', '1:1') and returns the numeric ratio.
 */
function getRatioValue(ratioString: string): number {
    const parts = ratioString.split(':');
    if (parts.length === 2) {
        const w = parseFloat(parts[0]);
        const h = parseFloat(parts[1]);
        if (!isNaN(w) && !isNaN(h) && h !== 0) {
            return w / h;
        }
    }
    return 16 / 9; // Fallback
}

export const RenderAspectOverlay: React.FC = () => {
    const mode = useUIStore(s => s.interactionMode3D);
    const cameraType = useUIStore(s => s.renderCameraType);
    const renderAspectRatio = useUIStore(s => s.renderAspectRatio);

    // Only show overlay in RENDER mode EXCEPT when walkthrough camera is used
    // "except walk" -> mode !== 'WALK' and cameraType !== 'WALK'
    const isWalkthrough = mode === 'WALK' || (mode === 'RENDER' && cameraType === 'WALK');
    const shouldShow = mode === 'RENDER' && !isWalkthrough;

    const containerRef = useRef<HTMLDivElement>(null);
    // Store both container dims and mask dims
    const [dim, setDim] = useState({ cw: 0, ch: 0, mw: 0, mh: 0 });

    useEffect(() => {
        if (!shouldShow || !containerRef.current) return;

        const observer = new ResizeObserver((entries) => {
            for (let entry of entries) {
                const { width, height } = entry.contentRect;
                const ratioVal = getRatioValue(renderAspectRatio);

                let cutWidth = 0;
                let cutHeight = 0;

                // Fit the ratio inside the bounding box
                const containerRatio = width / height;

                if (containerRatio > ratioVal) {
                    // Container is wider than the ratio -> height is the limiting factor
                    cutHeight = height;
                    cutWidth = height * ratioVal;
                } else {
                    // Container is taller than the ratio -> width is the limiting factor
                    cutWidth = width;
                    cutHeight = width / ratioVal;
                }

                setDim({ cw: width, ch: height, mw: cutWidth, mh: cutHeight });
            }
        });

        observer.observe(containerRef.current);
        return () => observer.disconnect();
    }, [shouldShow, renderAspectRatio]);

    if (!shouldShow) return null;

    // Calculate absolute bounds for the 4 perimeter rectangles
    const topH = (dim.ch - dim.mh) / 2;
    const bottomH = (dim.ch - dim.mh) / 2;
    const sideW = (dim.cw - dim.mw) / 2;

    const outerPanelStyle: React.CSSProperties = {
        position: 'absolute',
        backgroundColor: 'rgba(177, 177, 177, 0.5)', // Light gray as requested
        backdropFilter: 'blur(2px)',
        WebkitBackdropFilter: 'blur(2px)',
    };

    return (
        <div
            ref={containerRef}
            style={{
                position: 'absolute',
                inset: 0,
                zIndex: 10,
                pointerEvents: 'none', // Critical so user can still click/pan the 3D scene
                overflow: 'hidden'
            }}
        >
            {dim.mw > 0 && (
                <>
                    {/* Top */}
                    <div style={{ ...outerPanelStyle, top: 0, left: 0, right: 0, height: topH }} />
                    {/* Bottom */}
                    <div style={{ ...outerPanelStyle, bottom: 0, left: 0, right: 0, height: bottomH }} />
                    {/* Left */}
                    <div style={{ ...outerPanelStyle, top: topH, bottom: bottomH, left: 0, width: sideW }} />
                    {/* Right */}
                    <div style={{ ...outerPanelStyle, top: topH, bottom: bottomH, right: 0, width: sideW }} />

                    {/* Inner Cutout Border Helper */}
                    <div
                        style={{
                            position: 'absolute',
                            top: topH,
                            left: sideW,
                            width: dim.mw,
                            height: dim.mh,
                            border: '4px solid rgba(200, 200, 200, 0.88)',
                            boxShadow: '0 0 16px rgba(126, 124, 124, 0.2) inset'
                        }}
                    />
                </>
            )}
        </div>
    );
};
