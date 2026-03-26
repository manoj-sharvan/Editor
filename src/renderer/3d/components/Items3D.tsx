import React, { useEffect, useRef, useMemo, useCallback } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { Renderer3D } from '../../../core/3d/Renderer3D';
import { GizmoController } from '../../../core/3d/GizmoController';
import { setGizmoHUDState } from './gizmoControls/gizmoState';
import { outlineManager } from '../core/OutlineManager';
import type { GizmoMode } from './gizmoControls/GizmoOverlay';

// Hover throttle for assets (module-level — shared across renders)
let _assetHoverMs = 0;
const _assetPointer = new THREE.Vector2();
const _assetRaycaster = new THREE.Raycaster();

export const Items3D: React.FC = () => {
    const { scene, camera, gl, controls } = useThree();

    const activeLayer = useSceneStore((state) => state.activeLayer);
    const updateItem = useSceneStore((state) => state.updateItem);
    const items = useMemo(() => Object.values(activeLayer.items), [activeLayer.items]);

    const selectedId = useUIStore((state) => state.selectedId);
    const selectedType = useUIStore((state) => state.selectedType);
    const select = useUIStore((state) => state.select);
    const interactionMode3D = useUIStore((state) => state.interactionMode3D);
    const setAssetLightMetas = useUIStore((state) => state.setAssetLightMetas);

    const rendererRef = useRef<Renderer3D | null>(null);
    const gizmoRef = useRef<GizmoController | null>(null);

    // ── Helper: update HUD with asset's current position ─────────────────────
    const pushIdleInfo = useCallback((container: THREE.Group, mode: GizmoMode = 'translate') => {
        const p = container.position;
        const r = container.rotation;
        setGizmoHUDState({
            target: container,
            camera,
            canvas: gl.domElement,
            dragging: false,
            dragInfo: {
                delta: { x: 0, y: 0, z: 0 },
                position: { x: p.x, y: p.y, z: p.z },
                rotationDeg: (-r.y * 180) / Math.PI,
                snapped: false,
                floorSnap: false,
                mode,
            },
            mode,
            visible: true,
        });
    }, [camera, gl.domElement]);

    // ── 1. Sync Renderer ─────────────────────────────────────────────────────
    useEffect(() => {
        if (!rendererRef.current) {
            rendererRef.current = new Renderer3D(
                scene,
                (id) => select('item', id),
                () => {
                    const metas = rendererRef.current?.getAllLightMetas() || [];
                    setAssetLightMetas(metas);

                    // Re-attach gizmo if selected item just got its model loaded async
                    const selId = useUIStore.getState().selectedId;
                    const selType = useUIStore.getState().selectedType;
                    if (selId && selType === 'item' && gizmoRef.current) {
                        const asset = rendererRef.current?.getAsset(selId);
                        if (asset) {
                            gizmoRef.current.attach(asset.container);
                            pushIdleInfo(asset.container, gizmoRef.current.getMode());
                        }
                    }
                },
            );
        }
        rendererRef.current.sync(items);
    }, [items, scene, select, setAssetLightMetas, pushIdleInfo]);

    // ── 2. Click for selection ────────────────────────────────────────────────
    useEffect(() => {
        const handleClick = (e: MouseEvent) => {
            // Only handle in EDIT mode and not while gizmo is dragging
            if (interactionMode3D !== 'EDIT') return;
            if (gizmoRef.current?.getControls().dragging) return;

            const pointer = new THREE.Vector2(
                (e.clientX / window.innerWidth) * 2 - 1,
                -(e.clientY / window.innerHeight) * 2 + 1,
            );
            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(pointer, camera);

            const intersects = raycaster.intersectObjects(scene.children, true);
            for (const hit of intersects) {
                if (rendererRef.current?.handleIntersection(hit)) break;
            }
        };

        window.addEventListener('click', handleClick);
        return () => window.removeEventListener('click', handleClick);
    }, [scene, interactionMode3D, camera]);

    // ── 3. Setup Gizmo (once) ─────────────────────────────────────────────────
    useEffect(() => {
        if (gizmoRef.current) return;

        const gc = new GizmoController(camera, gl.domElement, scene);
        gizmoRef.current = gc;

        // Expose mode-change callback for GizmoHUD → GizmoController bridge
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (window as any).__gizmoModeCallback = (m: GizmoMode) => {
            gc.setMode(m);
            const selId = useUIStore.getState().selectedId;
            const selType = useUIStore.getState().selectedType;
            if (selId && selType === 'item') {
                const asset = rendererRef.current?.getAsset(selId);
                if (asset) pushIdleInfo(asset.container, m);
            }
        };

        // Stream live drag info into HUD store
        gc.onDragInfo = (info) => {
            setGizmoHUDState({ dragging: true, dragInfo: info, mode: info.mode });
        };
        gc.onDragEnd = () => {
            setGizmoHUDState({ dragging: false });
        };

        // Persist position to Zustand store whenever TC fires objectChange
        gc.getControls().addEventListener('objectChange', () => {
            const selId = useUIStore.getState().selectedId;
            const selType = useUIStore.getState().selectedType;
            if (!selId || selType !== 'item') return;

            const asset = rendererRef.current?.getAsset(selId);
            if (!asset) return;

            const pos = asset.container.position;
            const rot = asset.container.rotation;
            updateItem(selId, {
                x: pos.x * 1000,
                y: pos.z * 1000,
                rotation: -rot.y,
                properties: {
                    width: { length: asset.item.properties?.width?.length ?? 1000 },
                    height: { length: asset.item.properties?.height?.length ?? 1000 },
                    depth: { length: asset.item.properties?.depth?.length ?? 1000 },
                    altitude: { length: pos.y * 1000 },
                },
            });
        });

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [camera, gl.domElement, scene]);

    // ── 4. Stop orbit controls while gizmo is dragging ───────────────────────
    useEffect(() => {
        if (!gizmoRef.current || !controls) return;
        const onDrag = (e: { value: unknown }) => { (controls as unknown as { enabled: boolean }).enabled = !e.value; };
        const tc = gizmoRef.current.getControls();
        tc.addEventListener('dragging-changed', onDrag);
        return () => tc.removeEventListener('dragging-changed', onDrag);
    }, [controls]);

    // ── 5. Attach / detach on selection change ────────────────────────────────
    useEffect(() => {
        if (interactionMode3D !== 'EDIT') {
            gizmoRef.current?.detach();
            gizmoRef.current?.setEnabled(false);
            setGizmoHUDState({ visible: false, target: null, dragInfo: null });
            return;
        }
        gizmoRef.current?.setEnabled(true);

        if (selectedId && selectedType === 'item') {
            const asset = rendererRef.current?.getAsset(selectedId);
            if (asset) {
                gizmoRef.current?.attach(asset.container);
                pushIdleInfo(asset.container, gizmoRef.current?.getMode());
            }
        } else {
            gizmoRef.current?.detach();
            setGizmoHUDState({ visible: false, target: null, dragInfo: null });
        }
    }, [selectedId, selectedType, interactionMode3D, pushIdleInfo]);

    // ── Asset hover outline (throttled 50ms pointermove) ──────────────────────
    useEffect(() => {
        if (interactionMode3D !== 'EDIT') {
            outlineManager.clearHover();
            return;
        }

        const onMove = (e: PointerEvent) => {
            const now = performance.now();
            if (now - _assetHoverMs < 50) return;
            _assetHoverMs = now;

            const dom = gl.domElement;
            const rect = dom.getBoundingClientRect();
            _assetPointer.set(
                ((e.clientX - rect.left) / rect.width)  * 2 - 1,
                -((e.clientY - rect.top)  / rect.height) * 2 + 1,
            );
            _assetRaycaster.setFromCamera(_assetPointer, camera);

            // Only test asset containers (non-recursive — containers are top-level groups)
            const containers: THREE.Object3D[] = [];
            scene.traverse((o) => {
                if (o.userData.type === 'asset') containers.push(o);
            });
            if (containers.length === 0) { outlineManager.clearHover(); return; }

            // intersectObjects with recursive=true to hit child meshes
            const hits = _assetRaycaster.intersectObjects(containers, true);
            if (hits.length === 0) { outlineManager.clearHover(); return; }

            // Resolve hit back to the container
            let hitObj: THREE.Object3D | null = hits[0].object;
            while (hitObj && hitObj.userData.type !== 'asset') hitObj = hitObj.parent;

            if (hitObj && hitObj.userData.id) {
                outlineManager.setHoverObject(hitObj, hitObj.userData.id as string);
            } else {
                outlineManager.clearHover();
            }
        };

        const onLeave = () => outlineManager.clearHover();

        window.addEventListener('pointermove', onMove, { passive: true });
        window.addEventListener('pointerleave', onLeave);
        return () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerleave', onLeave);
            outlineManager.clearHover();
        };
    }, [interactionMode3D, scene, camera, gl.domElement]);

    // ── Asset selection outline ───────────────────────────────────────────────
    useEffect(() => {
        if (interactionMode3D !== 'EDIT' || selectedType !== 'item' || !selectedId) {
            outlineManager.clearSelected();
            return;
        }
        const asset = rendererRef.current?.getAsset(selectedId);
        outlineManager.setSelectedObject(asset?.container ?? null, selectedId);
    }, [selectedId, selectedType, interactionMode3D]);

    // ── 7. Cleanup ────────────────────────────────────────────────────────────
    useEffect(() => {
        return () => {
            rendererRef.current?.destroy();
            rendererRef.current = null;
            gizmoRef.current?.dispose();
            gizmoRef.current = null;
            setGizmoHUDState({ visible: false, target: null });
            outlineManager.clearHover();
            outlineManager.clearSelected();
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            delete (window as any).__gizmoModeCallback;
        };
    }, []);

    // R3F component — no DOM output (overlay lives in GizmoHUD outside Canvas)
    return null;
};
