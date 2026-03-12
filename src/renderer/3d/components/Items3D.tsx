import React, { useEffect, useRef, useMemo } from 'react';
import * as THREE from 'three';
import { useThree, useFrame } from '@react-three/fiber';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { Renderer3D } from '../../../core/3d/Renderer3D';
import { GizmoController } from '../../../core/3d/GizmoController';

export const Items3D: React.FC = () => {
    const { scene, camera, gl, controls } = useThree();

    // Now pulling items from activeFloor (layer-aware)
    const activeFloor = useSceneStore((state) => state.activeFloor);
    const updateItem = useSceneStore((state) => state.updateItem);

    const items = useMemo(() => Object.values(activeFloor.items), [activeFloor.items]);

    // Selection from UI store
    const selectedId = useUIStore((state) => state.selectedId);
    const selectedType = useUIStore((state) => state.selectedType);
    const select = useUIStore((state) => state.select);
    const interactionMode3D = useUIStore((state) => state.interactionMode3D);
    const setAssetLightMetas = useUIStore((state) => state.setAssetLightMetas);

    const rendererRef = useRef<Renderer3D | null>(null);
    const gizmoRef = useRef<GizmoController | null>(null);

    // 1. Sync Renderer
    useEffect(() => {
        if (!rendererRef.current) {
            rendererRef.current = new Renderer3D(
                scene,
                (id) => select('item', id),
                () => {
                    const metas = rendererRef.current?.getAllLightMetas() || [];
                    setAssetLightMetas(metas);
                }
            );
        }
        rendererRef.current.sync(items);
    }, [items, scene, select, setAssetLightMetas]);

    // 2. Click handler for selection
    useEffect(() => {
        const handleClick = (e: MouseEvent) => {
            if (interactionMode3D !== 'EDIT' || gizmoRef.current?.getControls().dragging) return;

            const pointer = new THREE.Vector2(
                (e.clientX / window.innerWidth) * 2 - 1,
                -(e.clientY / window.innerHeight) * 2 + 1
            );

            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(pointer, camera);

            const intersects = raycaster.intersectObjects(scene.children, true);
            for (const intersect of intersects) {
                if (rendererRef.current?.handleIntersection(intersect)) {
                    break;
                }
            }
        };

        window.addEventListener('click', handleClick);
        return () => window.removeEventListener('click', handleClick);
    }, [scene, interactionMode3D, camera]);

    // 3. Setup Gizmo
    useEffect(() => {
        if (!gizmoRef.current) {
            gizmoRef.current = new GizmoController(camera, gl.domElement, scene);

            gizmoRef.current.getControls().addEventListener('objectChange', () => {
                const attached = gizmoRef.current?.getControls().object;
                if (attached && selectedId && selectedType === 'item') {
                    updateItem(selectedId, {
                        x: attached.position.x * 1000,
                        y: attached.position.z * 1000,
                        rotation: -attached.rotation.y,
                        properties: {
                            width: { length: attached.scale.x * 1000 }, // Assuming gizmo is transform.scale
                            height: { length: attached.scale.y * 1000 },
                            depth: { length: attached.scale.z * 1000 },
                            altitude: { length: attached.position.y * 1000 }
                        }
                    });
                }
            });
        }
    }, [camera, gl.domElement, scene, selectedId, selectedType, updateItem]);

    // 4. STOP ORBIT CONTROLS WHEN DRAGGING GIZMO
    // This effect ensures the listener always uses the LATEST 'controls' reference
    useEffect(() => {
        if (!gizmoRef.current || !controls) return;

        const onDraggingChanged = (event: any) => {
            // @ts-ignore
            controls.enabled = !event.value;
        };

        const transformControls = gizmoRef.current.getControls();
        transformControls.addEventListener('dragging-changed', onDraggingChanged);

        return () => {
            transformControls.removeEventListener('dragging-changed', onDraggingChanged);
        };
    }, [controls]);

    // 5. Attach/Detach Gizmo logic + disable when not in EDIT
    useEffect(() => {
        if (interactionMode3D !== 'EDIT') {
            // ⚡ Fully disable gizmo (stops pointer event listeners → prevents InvalidStateError)
            gizmoRef.current?.detach();
            gizmoRef.current?.setEnabled(false);
            return;
        }

        // Re-enable when back in EDIT
        gizmoRef.current?.setEnabled(true);

        if (selectedId && selectedType === 'item') {
            const asset = rendererRef.current?.getAsset(selectedId);
            if (asset) {
                gizmoRef.current?.attach(asset.container);
            }
        } else {
            gizmoRef.current?.detach();
        }
    }, [selectedId, selectedType, interactionMode3D]);

    // 6. Fast Distance Culling (LOD pseudo-optimization)
    // Run this extremely fast check every frame to dynamically hide distant high-poly items.
    useFrame(() => {
        if (!rendererRef.current) return;

        // In WALK mode, we tightly cull items past front distance to keep FPS high.
        const cullingDistance = interactionMode3D === 'WALK' ? 60 : 120;
        const cullingDistanceBehind = interactionMode3D === 'WALK' ? 15 : 1;

        // Use squared limits to avoid expensive Math.sqrt calls internally
        rendererRef.current.updateCulling(
            camera,
            cullingDistance * cullingDistance,
            cullingDistanceBehind * cullingDistanceBehind,
            selectedType === 'item' ? selectedId : null
        );
    });

    // 7. Cleanup
    useEffect(() => {
        return () => {
            rendererRef.current?.destroy();
            rendererRef.current = null;
            gizmoRef.current?.dispose();
            gizmoRef.current = null;
        };
    }, []);

    return null;
};
