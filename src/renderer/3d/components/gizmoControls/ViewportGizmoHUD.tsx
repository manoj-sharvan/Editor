import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ViewportGizmo } from 'three-viewport-gizmo';
import { useCameraStore } from '../../../../store/cameraStore';
import { useUIStore } from '../../../../store/uiStore';
import { RenderWorkerManager } from '../../core/RenderWorkerManager';

export const ViewportGizmoHUD: React.FC = () => {
   
    const { rightPanelOpen, viewMode, interactionMode3D: interactionMode } = useUIStore();
    const isMaterialEditorOpen = useUIStore(s => s.editorDialog.type === 'material_editor' || s.editorDialog.type === 'structure_editor');
    const isCameraStudioOpen = useUIStore(s => s.isCameraStudioOpen);

    const isVisible = viewMode === '3d' && interactionMode === 'EDIT' && !isMaterialEditorOpen && !isCameraStudioOpen;

    const containerRef = useRef<HTMLDivElement>(null);
    const gizmoRef = useRef<ViewportGizmo | null>(null);

    const BOTTOM_OFFSET = 70;
    const RIGHT_OFFSET = rightPanelOpen ? 290 + 44 : 44;

    useEffect(() => {
        if (!containerRef.current) return;

        const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
        let renderer: THREE.WebGLRenderer;
        
        try {
            renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        } catch (e) {
            console.error('[ViewportGizmoHUD] Failed to create WebGL context:', e);
            return;
        }

        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setSize(100, 100);
        renderer.setClearColor(0x000000, 0);

        renderer.domElement.style.display = 'block';
        renderer.domElement.style.pointerEvents = 'none';
        renderer.domElement.style.margin = '0 auto';
        renderer.domElement.style.background = 'transparent';
        containerRef.current.appendChild(renderer.domElement);

        let gizmo: ViewportGizmo;

        const initGizmo = () => {
            gizmo = new ViewportGizmo(camera, renderer, {
                container: containerRef.current!,
                placement: 'center-center',
                size: 80,
                animated: true,
                type: 'sphere',
                lineWidth: 1.5,
                background: { enabled: false, color: '#000000', opacity: 0, hover: { opacity: 0, color: '#000000' } },
                font: { family: 'Inter, sans-serif', weight: '600' },
                x: { label: 'X', color: '#ff3355', labelColor: '#ffffff', opacity: 1 },
                y: { label: 'Y', color: '#88dd55', labelColor: '#ffffff', opacity: 1 },
                z: { label: 'Z', color: '#22aaff', labelColor: '#ffffff', opacity: 1 },
                nx: { label: '', color: '#ff3355', opacity: 0.35 },
                ny: { label: '', color: '#88dd55', opacity: 0.35 },
                nz: { label: '', color: '#22aaff', opacity: 0.35 }
            });
            gizmoRef.current = gizmo;

            gizmo.addEventListener('end', () => {
                gizmo.render();
                RenderWorkerManager.send('CAMERA_UPDATE', {
                    position: camera.position.toArray() as [number, number, number],
                    target: gizmo.target.toArray() as [number, number, number],
                });
            });
        };

        initGizmo();

        const onContextLost = (e: Event) => {
            e.preventDefault();
            console.warn('[ViewportGizmoHUD] WebGL Context Lost.');
        };
        const onContextRestored = () => {
            console.log('[ViewportGizmoHUD] WebGL Context Restored. Re-initializing...');
            initGizmo();
        };

        renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
        renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

        const unsub = useCameraStore.subscribe((state: any) => {
            if (!gizmo || gizmo.animating) return;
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
            if (gizmo && gizmo.animating) {
                gizmo.render();
                RenderWorkerManager.send('CAMERA_UPDATE', {
                    position: camera.position.toArray() as [number, number, number],
                    target: gizmo.target.toArray() as [number, number, number],
                });
            }
        };
        loop();

        return () => {
            cancelAnimationFrame(rAFId);
            unsub();
            renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
            renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
            if (gizmo) gizmo.dispose();
            renderer.dispose();
            renderer.domElement.remove();
        };
    }, []); // Persistent mount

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
                pointerEvents: isVisible ? 'auto' : 'none',
                display: isVisible ? 'flex' : 'none',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'right 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
                cursor: 'pointer',
            }}
        />
    );
};
