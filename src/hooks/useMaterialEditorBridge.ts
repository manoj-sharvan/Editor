/**
 * useMaterialEditorBridge.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * React hook that bridges the material editor overlay UI to the render worker.
 *
 * On mount: sends ENTER_MATERIAL_EDITOR to the worker, receives master materials.
 * On override: sends MATERIAL_OVERRIDE for live preview.
 * On commit: writes to sceneStore, sends COMMIT_MATERIAL_EDIT.
 * On cancel/unmount: sends EXIT_MATERIAL_EDITOR.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { RenderWorkerManager } from '../renderer/3d/core/RenderWorkerManager';
import { useSceneStore } from '../store/sceneStore';
import type { WireMasterMaterialsMap, WireItemMaterialOverride } from '../renderer/3d/worker/protocol';

export interface MaterialEditorBridge {
    masterMaterials: WireMasterMaterialsMap | null;
    loading: boolean;
    error: string | null;
    applyOverride: (meshName: string, override: WireItemMaterialOverride) => void;
    commit: (overrides: Record<string, WireItemMaterialOverride>) => void;
    cancel: () => void;
}

/**
 * Module-level deferred exit timer.
 *
 * Must be module-level (not a ref) so that when component A unmounts and
 * schedules a deferred exit, component B's mount can cancel it.
 * Without this, opening item B right after closing item A would cause
 * item A's stale EXIT to kill item B's session 150ms later.
 */
let _pendingExitTimer: ReturnType<typeof setTimeout> | null = null;

function cancelPendingExit(): void {
    if (_pendingExitTimer !== null) {
        clearTimeout(_pendingExitTimer);
        _pendingExitTimer = null;
    }
}

export function useMaterialEditorBridge(entityId: string, entityType: 'item' | 'hole' | 'structure' = 'item'): MaterialEditorBridge {
    const [masterMaterials, setMasterMaterials] = useState<WireMasterMaterialsMap | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const exitedRef = useRef(false);

    useEffect(() => {
        // Cancel any pending deferred exit from a previous instance or StrictMode remount
        cancelPendingExit();

        exitedRef.current = false;
        setLoading(true);
        setError(null);
        setMasterMaterials(null);

        RenderWorkerManager.enterMaterialEditor(entityId, entityType)
            .then(payload => {
                if (exitedRef.current) return;
                setMasterMaterials(payload.masterMaterials);
                setLoading(false);
            })
            .catch(err => {
                if (exitedRef.current) return;
                setError(err.message ?? 'Failed to enter material editor');
                setLoading(false);
            });

        return () => {
            if (!exitedRef.current) {
                exitedRef.current = true;
                // Deferred exit — survives StrictMode double-mount.
                // Module-level timer so the next instance's mount can cancel it.
                _pendingExitTimer = setTimeout(() => {
                    _pendingExitTimer = null;
                    RenderWorkerManager.send('EXIT_MATERIAL_EDITOR', {});
                }, 150);
            }
        };
    }, [entityId, entityType]);

    const applyOverride = useCallback((meshName: string, override: WireItemMaterialOverride) => {
        RenderWorkerManager.send('MATERIAL_OVERRIDE', { meshName, override });
    }, []);

    const commit = useCallback((overrides: Record<string, WireItemMaterialOverride>) => {
        cancelPendingExit();

        // Write to sceneStore so materials persist across sessions
        if (entityType === 'hole') {
            useSceneStore.getState().updateHole(entityId, { materials: overrides as any });
        } else if (entityType === 'structure') {
            useSceneStore.getState().updateStructure(entityId, { materials: overrides as any });
        } else {
            useSceneStore.getState().updateItem(entityId, { materials: overrides as any });
        }

        // Tell worker to apply to real entity + restore scene
        RenderWorkerManager.send('COMMIT_MATERIAL_EDIT', { entityId, entityType, overrides });
        exitedRef.current = true;
    }, [entityId, entityType]);

    const cancel = useCallback(() => {
        if (!exitedRef.current) {
            cancelPendingExit();
            exitedRef.current = true;
            RenderWorkerManager.send('EXIT_MATERIAL_EDITOR', {});
        }
    }, []);

    return { masterMaterials, loading, error, applyOverride, commit, cancel };
}
