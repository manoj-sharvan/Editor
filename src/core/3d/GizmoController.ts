/**
 * GizmoController.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Wrapper around Three.js TransformControls with:
 *  • Mode management (translate / rotate)
 *  • Live displacement measurement (delta from drag start)
 *  • Grid snap (100mm / 0.1m)
 *  • Rotation snap (5° increments)
 *  • Floor magnetic snap (altitude → 0 within 150mm)
 *  • Callbacks for GizmoOverlay live data
 */

import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { GizmoDragInfo, GizmoMode } from '../../renderer/3d/components/gizmoControls/GizmoOverlay';

// ── Snap thresholds ──────────────────────────────────────────────────────────
const GRID_SNAP_M = 0.10; // 100mm grid
const ROT_SNAP_DEG = 5;    // 5° rotation increments
const FLOOR_SNAP_M = 0.15; // magnetic snap to floor within 150mm
const SNAP_TOLERANCE = 0.005; // 5mm tolerance → "snapped" badge

export class GizmoController {
    private controls: TransformControls;
    private scene: THREE.Scene;
    private _mode: GizmoMode = 'translate';

    // Drag tracking
    private _dragStart: THREE.Vector3 | null = null;
    private _dragStartRot: number = 0; // radians Y at drag start
    private _isDragging = false;

    // Callbacks for GizmoOverlay
    public onDragInfo?: (info: GizmoDragInfo) => void;
    public onDragEnd?: () => void;

    constructor(camera: THREE.Camera, domElement: HTMLElement, scene: THREE.Scene) {
        this.scene = scene;
        this.controls = new TransformControls(camera, domElement);
        this.controls.setMode('translate');

        // ── Guard setPointerCapture from InvalidStateError ──────────────────
        const orig = domElement.setPointerCapture.bind(domElement);
        domElement.setPointerCapture = (id: number) => {
            try { orig(id); } catch (e: any) {
                if (e?.name !== 'InvalidStateError') throw e;
            }
        };

        // ── Wire drag events ─────────────────────────────────────────────────
        this.controls.addEventListener('mouseDown', () => this._onDragStart());
        this.controls.addEventListener('mouseUp', () => this._onDragEnd());
        this.controls.addEventListener('objectChange', () => this._onObjectChange());
    }

    // ── Public API ──────────────────────────────────────────────────────────

    public attach(mesh: THREE.Object3D): void {
        this.controls.attach(mesh);
        this.scene.add(this.controls.getHelper());
        // Reset drag start when re-attaching
        this._dragStart = null;
        this._isDragging = false;
        // Emit idle position
        this._emitInfo(false);
    }

    public detach(): void {
        this._isDragging = false;
        this._dragStart = null;
        this.controls.detach();
        const helper = this.controls.getHelper();
        if (helper.parent) helper.parent.remove(helper);
    }

    public setEnabled(enabled: boolean): void {
        this.controls.enabled = enabled;
        const helper = this.controls.getHelper();
        helper.visible = enabled;
    }

    public setMode(mode: GizmoMode): void {
        this._mode = mode;
        this.controls.setMode(mode);
    }

    public getMode(): GizmoMode { return this._mode; }

    public getControls(): TransformControls { return this.controls; }

    public isDragging(): boolean { return this._isDragging; }

    public dispose(): void {
        this.detach();
        this.controls.dispose();
    }

    // ── Private: drag lifecycle ─────────────────────────────────────────────

    private _onDragStart(): void {
        const obj = this.controls.object;
        if (!obj) return;
        this._dragStart = obj.position.clone();
        this._dragStartRot = obj.rotation.y;
        this._isDragging = true;
    }

    private _onDragEnd(): void {
        this._isDragging = false;
        this._dragStart = null;
        this._emitInfo(false);
        this.onDragEnd?.();
    }

    private _onObjectChange(): void {
        const obj = this.controls.object;
        if (!obj) return;

        if (this._mode === 'translate') {
            this._applyTranslateSnap(obj);
        } else {
            this._applyRotationSnap(obj);
        }

        this._emitInfo(this._isDragging);
    }

    // ── Snap logic ──────────────────────────────────────────────────────────

    private _applyTranslateSnap(obj: THREE.Object3D): void {
        const p = obj.position;

        // Floor magnetic snap — altitude
        let floorSnap = false;
        if (Math.abs(p.y) < FLOOR_SNAP_M) {
            p.y = 0;
            floorSnap = true;
        }

        // Grid snap X / Z
        const snapX = Math.round(p.x / GRID_SNAP_M) * GRID_SNAP_M;
        const snapZ = Math.round(p.z / GRID_SNAP_M) * GRID_SNAP_M;

        const snappedX = Math.abs(p.x - snapX) < SNAP_TOLERANCE;
        const snappedZ = Math.abs(p.z - snapZ) < SNAP_TOLERANCE;

        p.x = parseFloat(snapX.toFixed(4));
        p.z = parseFloat(snapZ.toFixed(4));

        (obj as any).__floorSnap = floorSnap;
        (obj as any).__gridSnap = (snappedX || snappedZ) && !floorSnap;
    }

    private _applyRotationSnap(obj: THREE.Object3D): void {
        const snapRad = (ROT_SNAP_DEG * Math.PI) / 180;
        obj.rotation.y = Math.round(obj.rotation.y / snapRad) * snapRad;
    }

    // ── Emit overlay data ───────────────────────────────────────────────────

    private _emitInfo(_dragging: boolean): void {
        if (!this.onDragInfo) return;
        const obj = this.controls.object;
        if (!obj) return;

        const p = obj.position;
        const rot = obj.rotation;

        // Delta from drag start (or zeroes when idle)
        const start = this._dragStart ?? p;
        const dx = p.x - start.x;
        const dy = p.y - start.y;
        const dz = p.z - start.z;

        const startRot = this._isDragging ? this._dragStartRot : rot.y;
        const dRot = ((rot.y - startRot) * 180) / Math.PI;

        const info: GizmoDragInfo = {
            delta: { x: dx, y: dy, z: dz },
            position: { x: p.x, y: p.y, z: p.z },
            rotationDeg: dRot,
            snapped: (obj as any).__gridSnap ?? false,
            floorSnap: (obj as any).__floorSnap ?? false,
            mode: this._mode,
        };

        this.onDragInfo(info);
    }
}
