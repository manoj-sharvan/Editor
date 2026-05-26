import { useCallback, useRef, useState } from 'react';
import type { CustomShape, AreaMaterialConfig, PavingConfig } from '../../../core/models/Area';
import type { LineMaterial } from '../../../core/models/Line';

export interface MaterialEditorSnapshot {
    wallMaterials: { inner: LineMaterial; outer: LineMaterial } | null;
    wallShapes: { inner: CustomShape[]; outer: CustomShape[] };
    wallTopOffsets: { left: number; center: number; right: number; centerX?: number };
    surfaceMaterial: AreaMaterialConfig | null;
    surfaceShapes: CustomShape[];
    surfacePaving: PavingConfig;
}

const MAX_HISTORY = 100;
const COALESCE_WINDOW_MS = 500;

function cloneShape(s: CustomShape): CustomShape {
    return {
        ...s,
        points: s.points.map(p => ({ ...p })),
        material: s.material ? { ...s.material } : undefined,
    };
}

function cloneSnapshot(s: MaterialEditorSnapshot): MaterialEditorSnapshot {
    return {
        wallMaterials: s.wallMaterials
            ? { inner: { ...s.wallMaterials.inner }, outer: { ...s.wallMaterials.outer } }
            : null,
        wallShapes: {
            inner: s.wallShapes.inner.map(cloneShape),
            outer: s.wallShapes.outer.map(cloneShape),
        },
        wallTopOffsets: { ...s.wallTopOffsets },
        surfaceMaterial: s.surfaceMaterial ? { ...s.surfaceMaterial } : null,
        surfaceShapes: s.surfaceShapes.map(cloneShape),
        surfacePaving: { ...s.surfacePaving },
    };
}

/**
 * Local undo/redo history for the Material Editor.
 * Records snapshots of all draft state (materials, shapes, wall top offsets).
 * Coalesces rapid bursts of the same kind (e.g. slider drags) using an optional key.
 */
export function useMaterialEditorHistory() {
    const pastRef = useRef<MaterialEditorSnapshot[]>([]);
    const futureRef = useRef<MaterialEditorSnapshot[]>([]);
    const lastKeyRef = useRef<string | null>(null);
    const lastTsRef = useRef<number>(0);
    const [version, setVersion] = useState(0);

    const bump = () => setVersion(v => v + 1);

    /** Push a snapshot representing the pre-change state. Optional coalesceKey suppresses
     *  rapid bursts of the same kind within COALESCE_WINDOW_MS. */
    const record = useCallback((snapshot: MaterialEditorSnapshot, coalesceKey?: string) => {
        const now = Date.now();
        if (coalesceKey && lastKeyRef.current === coalesceKey && now - lastTsRef.current < COALESCE_WINDOW_MS) {
            lastTsRef.current = now;
            return;
        }
        pastRef.current.push(cloneSnapshot(snapshot));
        if (pastRef.current.length > MAX_HISTORY) pastRef.current.shift();
        futureRef.current.length = 0;
        lastKeyRef.current = coalesceKey ?? null;
        lastTsRef.current = now;
        bump();
    }, []);

    const undo = useCallback((current: MaterialEditorSnapshot): MaterialEditorSnapshot | null => {
        if (pastRef.current.length === 0) return null;
        const prev = pastRef.current.pop()!;
        futureRef.current.push(cloneSnapshot(current));
        lastKeyRef.current = null;
        bump();
        return prev;
    }, []);

    const redo = useCallback((current: MaterialEditorSnapshot): MaterialEditorSnapshot | null => {
        if (futureRef.current.length === 0) return null;
        const next = futureRef.current.pop()!;
        pastRef.current.push(cloneSnapshot(current));
        lastKeyRef.current = null;
        bump();
        return next;
    }, []);

    const reset = useCallback(() => {
        pastRef.current = [];
        futureRef.current = [];
        lastKeyRef.current = null;
        lastTsRef.current = 0;
        bump();
    }, []);

    return {
        record,
        undo,
        redo,
        reset,
        canUndo: pastRef.current.length > 0,
        canRedo: futureRef.current.length > 0,
        version,
    };
}
