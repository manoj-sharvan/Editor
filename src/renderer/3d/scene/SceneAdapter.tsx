/**
 * SceneAdapter.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * The ONLY React-Three-Fiber component that talks to SceneManager.
 *
 * Responsibilities:
 *  • Call SceneManager.init(scene) once on mount
 *  • Push wall/vertex/hole data into SceneManager on every state change
 *  • Run SceneManager.updateFrame(camera) every frame (frustum cull + LOD)
 *  • Handle all 3D interaction for walls:
 *      - Click  → face-only outline (clicked side highlights)
 *      - Ctrl+Click → full wall box outline
 *      - Hover  → face outline with throttled raycasting
 *
 * What it DOES NOT do:
 *  ❌ Create any Three.js meshes directly
 *  ❌ Build geometry on the main thread
 *  ❌ Mount one component per wall
 */

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useThree, useFrame } from '@react-three/fiber';
import { useShallow } from 'zustand/react/shallow';
import { v4 as uuid } from 'uuid';

import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { SceneManager } from '../core/SceneManager';
import { WorkerManager } from '../core/WorkerManager';
import { outlineManager } from '../core/OutlineManager';
import { setWallSelectState, clearWallSelectState, getWallSelectState } from './wallSelectState';

// Typed window extension (shared with WallFaceTooltip)
declare global {
    interface Window {
        __wallFullSelectCallback?: (wallId: string) => void;
        __wallFaceCenterScreen?: { x: number; y: number };
    }
}

// ── Pre-allocated helpers — no GC in render loop ──────────────────────────────
const _raycaster = new THREE.Raycaster();
const _pointerNDC = new THREE.Vector2();
const _hoverNorm = new THREE.Vector3();
const _projVec = new THREE.Vector3();

// Hover throttle — 50ms between raycast passes
let _lastHoverMs = 0;

// ── SceneAdapter ──────────────────────────────────────────────────────────────

export const SceneAdapter: React.FC = () => {
    const { scene, camera, gl } = useThree();

    // ── Scene data (walls, vertices, holes) ──────────────────────────────────
    const walls = useSceneStore(useShallow((s) => s.activeLayer.lines));
    const vertices = useSceneStore(useShallow((s) => s.activeLayer.vertices));
    const holes = useSceneStore(useShallow((s) => s.activeLayer.holes));
    const addHole = useSceneStore((s) => s.addHole);
    const addItem = useSceneStore((s) => s.addItem);

    // ── UI state ──────────────────────────────────────────────────────────────
    const selectedId = useUIStore((s) => s.selectedId);
    const selectedType = useUIStore((s) => s.selectedType);
    const interactionMode = useUIStore((s) => s.interactionMode3D);
    const tool = useUIStore((s) => s.tool);
    const previewHole = useUIStore((s) => s.previewHole);
    const previewItem = useUIStore((s) => s.previewItem);
    const select = useUIStore((s) => s.select);
    const setPreviewHole = useUIStore((s) => s.setPreviewHole);
    const setPreviewItem = useUIStore((s) => s.setPreviewItem);
    const wallTransparency = useUIStore((s) => s.wallTransparency);

    // Track main-thread sun light for shadow gating
    const sunLightRef = useRef<THREE.DirectionalLight | null>(null);

    // ── Init ──────────────────────────────────────────────────────────────────

    useEffect(() => {
        SceneManager.init(scene);
        outlineManager.init(scene);

        // Find the directional sun light in the scene (added by LightingManager)
        const findSun = () => {
            scene.traverse((obj) => {
                if (
                    obj instanceof THREE.DirectionalLight &&
                    obj.name !== 'moon' &&
                    !sunLightRef.current
                ) {
                    sunLightRef.current = obj;
                    SceneManager.setSunLight(obj);
                }
            });
        };

        // LightingManager mounts slightly after — poll once
        const t = setTimeout(findSun, 100);

        return () => {
            clearTimeout(t);
            SceneManager.destroy();
            WorkerManager.cancelAll();
            outlineManager.clearHover();
            outlineManager.clearSelected();
        };
    }, [scene]);

    // ── Sync walls whenever state changes ─────────────────────────────────────

    useEffect(() => {
        SceneManager.syncWalls(walls, vertices, holes);
    }, [walls, vertices, holes]);

    // ── Transparency toggle ───────────────────────────────────────────────────

    useEffect(() => {
        import('../core/MaterialRegistry').then(({ MaterialRegistry }) => {
            MaterialRegistry.setWallTransparency(wallTransparency);
        });
    }, [wallTransparency]);

    // ── Selection highlight (wall outline) ────────────────────────────────────

    useEffect(() => {
        if (selectedType !== 'wall' || !selectedId) {
            SceneManager.setSelectedWall(null);
            outlineManager.clearSelected();
            clearWallSelectState();
            return;
        }
        SceneManager.setSelectedWall(selectedId);

        // Re-apply outline from stored mode (face vs full)
        const wallObj = _findWallObject(scene, walls, vertices, selectedId);
        const st = getWallSelectState();
        if (st.mode === 'full' || !st.faceNormal) {
            outlineManager.setSelectedWallObject(wallObj, selectedId);
        } else {
            const n = new THREE.Vector3(st.faceNormal.x, st.faceNormal.y, st.faceNormal.z);
            outlineManager.setSelectedWallFace(wallObj, selectedId, n);
        }
    }, [selectedId, selectedType, scene, walls, vertices]);

    // Register tooltip "Select Full Wall" callback (bridged outside Canvas)
    useEffect(() => {
        window.__wallFullSelectCallback = (wallId: string) => {
            const wallObj = _findWallObject(scene, walls, vertices, wallId);
            outlineManager.setSelectedWallObject(wallObj, wallId);
            setWallSelectState({ mode: 'full' });
        };
        return () => { delete window.__wallFullSelectCallback; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scene, walls, vertices]);

    // ── Per-frame: frustum cull + LOD ─────────────────────────────────────────

    // When NOT in EDIT mode, make ALL chunk walls unconditionally visible.
    // The frustum cull (updateFrame) only runs in EDIT mode, but if a wall was
    // marked .visible=false by the culling while in EDIT, it stays hidden even
    // after switching to Walk/Panorama/Render. This effect resets that.
    useEffect(() => {
        if (interactionMode !== 'EDIT') {
            // Show ALL chunks so walk/panorama/render can see every wall
            // (frustum cull only runs in EDIT mode — walls hidden by it must be revealed)
            SceneManager.showAllChunks();
        }
    }, [interactionMode]);

    useFrame(() => {
        if (interactionMode === 'EDIT') {
            SceneManager.updateFrame(camera);
        }
    });

    // ── Click handler — chunk raycasting ──────────────────────────────────────

    useEffect(() => {
        if (interactionMode !== 'EDIT') return;

        const onClick = (e: MouseEvent) => {
            // Use gl.domElement for accurate rect (avoids wrong canvas at all angles)
            const rect = gl.domElement.getBoundingClientRect();
            _pointerNDC.set(
                ((e.clientX - rect.left) / rect.width) * 2 - 1,
                -((e.clientY - rect.top) / rect.height) * 2 + 1,
            );
            _raycaster.setFromCamera(_pointerNDC, camera);

            // Collect all chunk wall meshes
            const chunkMeshes: THREE.Mesh[] = [];
            scene.traverse((obj) => {
                if (obj instanceof THREE.Mesh && obj.name.startsWith('chunk-wall-')) {
                    chunkMeshes.push(obj);
                }
            });

            const hits = _raycaster.intersectObjects(chunkMeshes, false);
            if (hits.length === 0) return;

            const hit = hits[0];
            const clickHp = hit.point;

            // 3D wall identification
            let bestWallId: string | null = null;
            let bestDist = Infinity;

            for (const [wallId, wall] of Object.entries(walls)) {
                const v0 = vertices[wall.vertices[0]];
                const v1 = vertices[wall.vertices[1]];
                if (!v0 || !v1) continue;

                const wallH = (wall.properties?.height?.length ?? 2700) as number / 1000;
                const ax = v0.x / 1000, az = v0.y / 1000;
                const bx = v1.x / 1000, bz = v1.y / 1000;
                const ddx = bx - ax, ddz = bz - az;
                const lenSq = ddx * ddx + ddz * ddz;
                if (lenSq < 1e-8) continue;

                const t = Math.max(0, Math.min(1,
                    ((clickHp.x - ax) * ddx + (clickHp.z - az) * ddz) / lenSq,
                ));
                const cy = Math.max(0, Math.min(wallH, clickHp.y));
                const d3 = Math.sqrt(
                    (clickHp.x - (ax + t * ddx)) ** 2 +
                    (clickHp.y - cy) ** 2 +
                    (clickHp.z - (az + t * ddz)) ** 2,
                );

                // Normalize by thickness: this treats the wall as a volume and fixes overlaps
                const wallT = (wall.properties?.thickness?.length ?? 200) as number / 1000;
                const normDist = d3 / wallT;

                if (normDist < bestDist) { bestDist = normDist; bestWallId = wallId; }
            }

            if (!bestWallId) return;
            const wall = walls[bestWallId];

            if (tool === 'item' && previewItem?.valid) {
                const id = uuid();
                addItem({
                    id, type: 'item',
                    x: previewItem.x, y: previewItem.y,
                    rotation: previewItem.rotation,
                    mounting_type: previewItem.mounting_type,
                    assetId: previewItem.assetId ?? 'chair_01',
                    flipX: false, flipZ: false,
                    properties: {
                        width: { length: previewItem.width },
                        depth: { length: previewItem.depth },
                        height: { length: previewItem.height },
                        altitude: { length: previewItem.altitude },
                    },
                    visible: true, prototype: 'item', selected: false,
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                } as any);
                setPreviewItem(null);
                select('item', id);

            } else if (
                (tool === 'door' || tool === 'window') &&
                previewHole?.valid &&
                previewHole.wallId === bestWallId
            ) {
                addHole(bestWallId, {
                    type: previewHole.type, offset: previewHole.offset,
                    flipX: false, flipZ: false, line: bestWallId,
                    visible: true, selected: false, prototype: 'hole',
                    asset_urls: { GLB_File_URL: '/glb-assets/Door/Doors/green_Door_LP.glb' },
                    properties: {
                        width: { length: previewHole.width },
                        height: { length: previewHole.height },
                        altitude: { length: previewHole.type === 'door' ? 0 : 900 },
                        thickness: { length: wall.properties.thickness.length },
                    },
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                } as any);

            } else {
                // ── Wall selection: face-only (click) vs full (Ctrl+Click) ────────
                const isFull = e.ctrlKey || e.metaKey;

                // Get face normal from hit face
                let clickNorm: THREE.Vector3;
                if (hit.face) {
                    clickNorm = hit.face.normal.clone()
                        .transformDirection(hit.object.matrixWorld)
                        .normalize();
                } else {
                    clickNorm = new THREE.Vector3(0, 0, 1);
                }

                if (isFull) {
                    setWallSelectState({ wallId: bestWallId, mode: 'full', faceNormal: null, faceCenter: null });
                } else {
                    setWallSelectState({
                        wallId: bestWallId,
                        mode: 'face',
                        faceNormal: { x: clickNorm.x, y: clickNorm.y, z: clickNorm.z },
                        faceCenter: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
                    });
                }

                select('wall', bestWallId);

                // Imperatively apply outline immediately (don't wait for selectedId effect)
                const wallObj = _findWallObject(scene, walls, vertices, bestWallId);
                if (isFull) {
                    outlineManager.setSelectedWallObject(wallObj, bestWallId);
                } else {
                    outlineManager.setSelectedWallFace(wallObj, bestWallId, clickNorm);
                    // Project face hit point to screen coords for tooltip positioning
                    _projectFaceCenter(hit.point, camera, gl.domElement);
                }
            }
        };

        window.addEventListener('click', onClick);
        return () => window.removeEventListener('click', onClick);
    }, [
        interactionMode, tool, previewHole, previewItem,
        walls, vertices, holes, camera, scene, gl.domElement,
        addHole, addItem, select, setPreviewHole, setPreviewItem,
    ]);

    // ── Wall HOVER outline — throttled pointermove ─────────────────────────────

    useEffect(() => {
        if (interactionMode !== 'EDIT') {
            outlineManager.clearHover();
            setWallSelectState({ hoveredWallId: null });
            return;
        }

        const onPointerMove = (e: PointerEvent) => {
            // Throttle: skip if < 50ms since last raycast
            const now = performance.now();
            if (now - _lastHoverMs < 50) return;
            _lastHoverMs = now;

            // Use gl.domElement for accurate NDC at any canvas size/position/angle
            const rect = gl.domElement.getBoundingClientRect();
            _pointerNDC.set(
                ((e.clientX - rect.left) / rect.width) * 2 - 1,
                -((e.clientY - rect.top) / rect.height) * 2 + 1,
            );
            _raycaster.setFromCamera(_pointerNDC, camera);

            // Collect chunk meshes — traverse is fast since names are cached
            const chunkMeshes: THREE.Mesh[] = [];
            scene.traverse((obj) => {
                if (obj instanceof THREE.Mesh && obj.name.startsWith('chunk-wall-')) {
                    chunkMeshes.push(obj);
                }
            });

            const hits = _raycaster.intersectObjects(chunkMeshes, false);
            if (hits.length === 0) {
                outlineManager.clearHover();
                setWallSelectState({ hoveredWallId: null });
                return;
            }

            const hit = hits[0];
            const hp = hit.point; // world-space in metres

            // ── 3D wall identification ─────────────────────────────────────────
            // Uses 3D distance (not 2D) so hovering wall tops/sides at any angle
            // correctly identifies the wall whose face was hit.
            let hoverId: string | null = null;
            let bestD = Infinity;

            for (const [wallId, wall] of Object.entries(walls)) {
                const v0 = vertices[wall.vertices[0]];
                const v1 = vertices[wall.vertices[1]];
                if (!v0 || !v1) continue;

                const wallH = (wall.properties?.height?.length ?? 2700) as number / 1000;
                const ax = v0.x / 1000, az = v0.y / 1000;
                const bx = v1.x / 1000, bz = v1.y / 1000;
                const dx = bx - ax, dz = bz - az;
                const lenSq = dx * dx + dz * dz;
                if (lenSq < 1e-8) continue;

                const t = Math.max(0, Math.min(1,
                    ((hp.x - ax) * dx + (hp.z - az) * dz) / lenSq,
                ));
                const cx = ax + t * dx;
                const cz = az + t * dz;
                const cy = Math.max(0, Math.min(wallH, hp.y));

                const d3 = Math.sqrt(
                    (hp.x - cx) * (hp.x - cx) +
                    (hp.y - cy) * (hp.y - cy) +
                    (hp.z - cz) * (hp.z - cz),
                );

                // Normalize by thickness to correctly identify overlapping walls
                const wallT = (wall.properties?.thickness?.length ?? 200) as number / 1000;
                const normDist = d3 / wallT;

                if (normDist < bestD) { bestD = normDist; hoverId = wallId; }
            }

            if (!hoverId) {
                outlineManager.clearHover();
                setWallSelectState({ hoveredWallId: null });
                return;
            }

            // World-space face normal from intersection
            if (hit.face) {
                _hoverNorm.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
            } else {
                _hoverNorm.set(0, 0, 1);
            }

            outlineManager.setHoverWallFace(hit.object, hoverId, _hoverNorm, hit.point);
            setWallSelectState({ hoveredWallId: hoverId });
        };

        const onPointerLeave = () => {
            outlineManager.clearHover();
            setWallSelectState({ hoveredWallId: null });
        };

        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerleave', onPointerLeave);
        return () => {
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerleave', onPointerLeave);
            outlineManager.clearHover();
            setWallSelectState({ hoveredWallId: null });
        };
    }, [interactionMode, walls, vertices, camera, scene, gl.domElement]);

    // Nothing to render — SceneManager adds meshes imperatively
    return null;
};

// ── Helper: project a world-space point to screen space for tooltip ───────────
// Writes result to window.__wallFaceCenterScreen so WallFaceTooltip can read it.
function _projectFaceCenter(
    worldPt: THREE.Vector3,
    camera: THREE.Camera,
    canvas: HTMLCanvasElement,
): void {
    _projVec.copy(worldPt).project(camera);
    const rect = canvas.getBoundingClientRect();
    window.__wallFaceCenterScreen = {
        x: (((_projVec.x + 1) / 2) * rect.width) + rect.left,
        y: (((-_projVec.y + 1) / 2) * rect.height) + rect.top,
    };
}

// ── Helper: resolve a THREE.Object3D for a wall from chunk scene ──────────────
function _findWallObject(
    scene: THREE.Scene,
    walls: Record<string, { vertices: string[] }>,
    vertices: Record<string, { x: number; y: number }>,
    wallId: string,
): THREE.Object3D | null {
    const wall = walls[wallId];
    if (!wall) return null;
    const v0 = vertices[wall.vertices[0]];
    const v1 = vertices[wall.vertices[1]];
    if (!v0 || !v1) return null;

    const cx = ((v0.x + v1.x) / 2) / 1000;
    const cz = ((v0.y + v1.y) / 2) / 1000;

    const tmpBox = new THREE.Box3();
    const tmpCtr = new THREE.Vector3();
    let best: THREE.Object3D | null = null;
    let bestD = Infinity;
    scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.name.startsWith('chunk-wall-')) return;
        tmpBox.setFromObject(obj);
        tmpBox.getCenter(tmpCtr);
        const d = Math.abs(tmpCtr.x - cx) + Math.abs(tmpCtr.z - cz);
        if (d < bestD) { bestD = d; best = obj; }
    });
    return best;
}
