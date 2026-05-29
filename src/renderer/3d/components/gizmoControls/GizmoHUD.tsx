/**
 * GizmoHUD.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Renders the professional transform gizmo panel outside the <Canvas>.
 *
 * Offscreen worker edition:
 *  - Worker sends ITEM_TRANSFORM / STRUCTURE_TRANSFORM with live 3D position.
 *  - We project world → screen ourselves each RAF using the last CAMERA_SYNC.
 *  - Mode bar:   [ ✦ Move ]  [ ↻ Rotate ]
 *  - Move axes:  [ X ]  [ Z ]  [ XZ ]  [ Y↑ ]  [ ⊕ ]
 *  - Rot axes:   [ X ]  [ Y ]  [ Z ]  [ ⊙ ]
 *  - Live card shows axis-filtered deltas / rotation degrees.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import './GizmoOverlay.css';
import {
    type GizmoMode,
    type GizmoMoveAxis,
    type GizmoRotAxis,
    GizmoPanel,
} from './GizmoOverlay';
import { useGizmoHUDState, setGizmoHUDState } from './gizmoState';
import { RenderWorkerManager } from '../../core/RenderWorkerManager';
import { useUIStore } from '../../../../store/uiStore';
import { formatDimension } from '../../../../core/utils/units';

// Pre-alloc — avoid GC in RAF
const _v    = new THREE.Vector3();
const _nd   = new THREE.Vector3();
const _cam  = new THREE.PerspectiveCamera();
const _proj = new THREE.Matrix4();
const _view = new THREE.Matrix4();

export const GizmoHUD: React.FC = () => {
    const { dragInfo, mode, visible, moveAxis, rotAxis } = useGizmoHUDState();
    const [screenPos, setScreenPos] = useState<{ x: number; y: number } | null>(null);
    const rafRef    = useRef<number>(0);
    const lastPosRef = useRef<[number, number, number] | null>(null);
    const [snapFlash, setSnapFlash] = useState(false);

    // Subscribe to ITEM_TRANSFORM / STRUCTURE_TRANSFORM for world position
    useEffect(() => {
        const unsubItem = RenderWorkerManager.onMessage('ITEM_TRANSFORM', (payload) => {
            lastPosRef.current = [payload.position[0], payload.position[1], payload.position[2]];
        });
        const unsubStruct = RenderWorkerManager.onMessage('STRUCTURE_TRANSFORM', (payload) => {
            // structure position is in mm — convert to metres for projection
            lastPosRef.current = [payload.x / 1000, payload.altitude / 1000, payload.y / 1000];
        });
        const unsubGroup = RenderWorkerManager.onMessage('GROUP_TRANSFORM', (payload) => {
            lastPosRef.current = [payload.x / 1000, payload.altitude / 1000, payload.y / 1000];
        });
        return () => { unsubItem(); unsubStruct(); unsubGroup(); };
    }, []);

    // Subscribe to CAMERA_SYNC to rebuild projection matrix
    useEffect(() => {
        const unsub = RenderWorkerManager.onMessage('CAMERA_SYNC', (camPayload) => {
            const pos    = new THREE.Vector3(...camPayload.position);
            const target = new THREE.Vector3(...camPayload.target);
            _cam.fov    = camPayload.fov ?? 50;
            const cvs   = document.querySelector<HTMLCanvasElement>('canvas[data-scene3d]') || document.querySelector<HTMLCanvasElement>('canvas');
            const w     = cvs ? cvs.offsetWidth  : window.innerWidth;
            const h     = cvs ? cvs.offsetHeight : window.innerHeight;
            _cam.aspect = w / (h || 1);
            _cam.near   = 0.1;
            _cam.far    = 1000;
            _cam.updateProjectionMatrix();
            _cam.position.copy(pos);
            _cam.lookAt(target);
            _proj.copy(_cam.projectionMatrix);
            _view.copy(_cam.matrixWorldInverse);
        });
        return () => unsub();
    }, []);

    // Project world pos → screen in RAF
    useEffect(() => {
        const loop = () => {
            const pos = lastPosRef.current;
            const cvs = document.querySelector<HTMLCanvasElement>('canvas[data-scene3d]') || document.querySelector<HTMLCanvasElement>('canvas');
            if (pos) {
                const w = cvs ? cvs.offsetWidth  : window.innerWidth;
                const h = cvs ? cvs.offsetHeight : window.innerHeight;
                const l = cvs ? cvs.getBoundingClientRect().left : 0;
                const t = cvs ? cvs.getBoundingClientRect().top  : 0;
                if (w > 0 && h > 0) {
                    _v.set(pos[0], pos[1] + 0.5, pos[2]);
                    _nd.copy(_v).applyMatrix4(_view).applyMatrix4(_proj);
                    if (_nd.z <= 1) {
                        setScreenPos({
                            x: ((_nd.x + 1) / 2) * w + l,
                            y: ((-_nd.y + 1) / 2) * h + t,
                        });
                    } else {
                        setScreenPos(null);
                    }
                }
            }
            rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(rafRef.current);
    }, []);

    // Snap flash
    useEffect(() => {
        if (!dragInfo?.snapped && !dragInfo?.floorSnap) return;
        setSnapFlash(true);
        const id = setTimeout(() => setSnapFlash(false), 700);
        return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dragInfo?.snapped, dragInfo?.floorSnap]);

    const handleModeChange = useCallback((m: GizmoMode) => {
        setGizmoHUDState({ mode: m });
        const cb = (window as any).__gizmoModeCallback;
        if (typeof cb === 'function') cb(m);
    }, []);

    const handleMoveAxisChange = useCallback((ax: GizmoMoveAxis) => {
        setGizmoHUDState({ moveAxis: ax });
        const cb = (window as any).__gizmoAxisCallback;
        if (typeof cb === 'function') cb(ax, undefined);
    }, []);

    const handleRotAxisChange = useCallback((ax: GizmoRotAxis) => {
        setGizmoHUDState({ rotAxis: ax });
        const cb = (window as any).__gizmoAxisCallback;
        if (typeof cb === 'function') cb(undefined, ax);
    }, []);

    if (!visible) return null;

    // Fallback: centre-top when projection isn't ready
    const pos = screenPos ?? { x: window.innerWidth / 2, y: 120 };

    const unit  = useUIStore.getState().unit;
    const fmtAbs = (v: number) => formatDimension(Math.round(v * 1000), unit);

    return (
        <GizmoPanel
            pos={pos}
            dragging={!!dragInfo?.mode}
            dragInfo={dragInfo ?? null}
            mode={mode}
            moveAxis={moveAxis}
            rotAxis={rotAxis}
            onModeChange={handleModeChange}
            onMoveAxisChange={handleMoveAxisChange}
            onRotAxisChange={handleRotAxisChange}
            snapFlash={snapFlash}
            fmtAbs={fmtAbs}
        />
    );
};
