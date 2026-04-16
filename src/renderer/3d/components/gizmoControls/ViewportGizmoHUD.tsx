import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ViewportGizmo } from 'three-viewport-gizmo';
import { useCameraStore } from '../../../../store/cameraStore';
import { useUIStore } from '../../../../store/uiStore';
import { RenderWorkerManager } from '../../core/RenderWorkerManager';
import { useTheme } from '@mui/material';

export const ViewportGizmoHUD: React.FC = () => {
    const theme = useTheme();
    const isDark = theme.palette.mode === 'dark';
    const { rightPanelOpen } = useUIStore();

    const containerRef = useRef<HTMLDivElement>(null);
    const gizmoRef = useRef<ViewportGizmo | null>(null);

    const BOTTOM_OFFSET = 70;
    const RIGHT_OFFSET = rightPanelOpen ? 290 + 44 : 44;

    useEffect(() => {
        if (!containerRef.current) return;

        const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
        const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setSize(100, 100);
        renderer.setClearColor(0x000000, 0);

        // Center the canvas inside the flex container
        renderer.domElement.style.display = 'block';
        renderer.domElement.style.pointerEvents = 'none';
        renderer.domElement.style.margin = '0 auto';
        renderer.domElement.style.background = 'transparent';
        containerRef.current.appendChild(renderer.domElement);

        const gizmo = new ViewportGizmo(camera, renderer, {
            container: containerRef.current,
            placement: 'center-center',
            size: 80,
            animated: true,
            type: 'sphere',
            lineWidth: 1.5,
            background: {
                enabled: false,
                color: '#000000',
                opacity: 0,
                hover: { opacity: 0, color: '#000000' }
            },
            font: {
                family: 'Inter, sans-serif',
                weight: '600'
            },
            x: { label: 'X', color: '#ff3355', labelColor: '#ffffff', opacity: 1 },
            y: { label: 'Y', color: '#88dd55', labelColor: '#ffffff', opacity: 1 },
            z: { label: 'Z', color: '#22aaff', labelColor: '#ffffff', opacity: 1 },
            nx: { label: '', color: '#ff3355', opacity: 0.35 },
            ny: { label: '', color: '#88dd55', opacity: 0.35 },
            nz: { label: '', color: '#22aaff', opacity: 0.35 }
        });

        gizmoRef.current = gizmo;

        const unsub = useCameraStore.subscribe((state: any) => {
            if (gizmo.animating) return;
            camera.position.fromArray(state.position);
            gizmo.target.fromArray(state.target);
            camera.lookAt(gizmo.target);
            camera.updateProjectionMatrix();
            gizmo.update();
            gizmo.render();
        });

        let rAFId = 0;
        const loop = () => {
            rAFId = requestAnimationFrame(loop);
            if (gizmo.animating) {
                gizmo.render();
                RenderWorkerManager.send('CAMERA_UPDATE', {
                    position: camera.position.toArray() as [number, number, number],
                    target: gizmo.target.toArray() as [number, number, number],
                });
            }
        };
        loop();

        // Listen for end to dispatch final snap
        gizmo.addEventListener('end', () => {
            gizmo.render();
            RenderWorkerManager.send('CAMERA_UPDATE', {
                position: camera.position.toArray() as [number, number, number],
                target: gizmo.target.toArray() as [number, number, number],
            });
        });

        // Initialize state right away
        const { position, target } = useCameraStore.getState();
        camera.position.fromArray(position);
        gizmo.target.fromArray(target);
        camera.lookAt(gizmo.target);
        gizmo.update();
        gizmo.render();

        return () => {
            cancelAnimationFrame(rAFId);
            unsub();
            gizmo.dispose();
            renderer.dispose();
            renderer.domElement.remove();

            // Just in case the library injected any other helper nodes into the body/container
            if (containerRef.current) {
                while (containerRef.current.firstChild) {
                    containerRef.current.removeChild(containerRef.current.firstChild);
                }
            }
        };
    }, [isDark]);

    return (
        <div
            ref={containerRef}
            className="viewport-gizmo-container"
            style={{
                position: 'absolute',
                bottom: `${BOTTOM_OFFSET}px`,
                right: `${RIGHT_OFFSET}px`,
                width: '80px',
                height: '80px',
                zIndex: 1000,
                pointerEvents: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'right 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
                cursor: 'pointer',
            }}
        />
    );
};
