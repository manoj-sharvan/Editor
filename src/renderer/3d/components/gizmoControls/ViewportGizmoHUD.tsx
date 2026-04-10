import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ViewportGizmo } from 'three-viewport-gizmo';
import { useCameraStore } from '../../../../store/cameraStore';
import { RenderWorkerManager } from '../../core/RenderWorkerManager';

export const ViewportGizmoHUD: React.FC = () => {
    const containerRef = useRef<HTMLDivElement>(null);
    const gizmoRef = useRef<ViewportGizmo | null>(null);

    useEffect(() => {
        if (!containerRef.current) return;

        const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
        const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setSize(100, 100);

        // The ViewportGizmo renders onto this renderer, but does not attach its canvas for us.
        renderer.domElement.style.position = 'absolute';
        renderer.domElement.style.pointerEvents = 'none';
        containerRef.current.appendChild(renderer.domElement);

        const gizmo = new ViewportGizmo(camera, renderer, {
            container: containerRef.current,
            placement: 'center-center',
            size: 100,
            animated: true,
            type: 'cube',
            speed: 1.8,
            lineWidth: 3,
            background: {
                enabled: true,
                color: '#1a1d2e',
                opacity: 0.1,
                hover: { opacity: 0.25, color: '#3a3d5e' }
            },
            font: {
                family: 'JetBrains Mono, monospace',
                weight: '800'
            },
            x: { label: 'R', color: '#ff3e5e', labelColor: '#ffffff', opacity: 0.9 },
            y: { label: 'T', color: '#6be675', labelColor: '#ffffff', opacity: 0.9 },
            z: { label: 'F', color: '#4aa9ff', labelColor: '#ffffff', opacity: 0.9 },
            nx: { label: 'L', color: '#8b2233', opacity: 0.6 },
            ny: { label: 'B', color: '#3a7a3f', opacity: 0.6 },
            nz: { label: 'K', color: '#2a6191', opacity: 0.6 }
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
            if (containerRef.current) containerRef.current.innerHTML = '';
        };
    }, []);

    return (
        <div
            ref={containerRef}
            className="viewport-gizmo-container"
            style={{
                position: 'absolute',
                bottom: '24px',
                right: '24px',
                width: '110px',
                height: '110px',
                zIndex: 1000,
                pointerEvents: 'auto',
                background: 'rgba(8, 10, 18, 0.45)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                borderRadius: '50%',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                boxShadow: '0 8px 32px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'transform 0.2s cubic-bezier(0.2, 0, 0.2, 1), background 0.2s ease',
                cursor: 'pointer',
            }}
            onMouseEnter={e => {
                e.currentTarget.style.background = 'rgba(12, 16, 32, 0.7)';
                e.currentTarget.style.transform = 'scale(1.05)';
                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.2)';
            }}
            onMouseLeave={e => {
                e.currentTarget.style.background = 'rgba(8, 10, 18, 0.45)';
                e.currentTarget.style.transform = 'scale(1)';
                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)';
            }}
        />
    );
};
