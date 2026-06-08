import { useCallback, useMemo } from 'react';
import { useSceneStore } from '../store/sceneStore';
import { useUIStore } from '../store/uiStore';
import {
    copyWallFaceMaterial,
    pasteWallFaceMaterial,
    copySurfaceMaterial,
    pasteSurfaceMaterial,
    useMaterialClipboard,
} from '../store/wallMaterialClipboard';
import { useNotificationStore } from '../store/notificationStore';

export type EntityType = 'wall' | 'floor' | 'area' | 'item' | 'hole' | 'external_area' | 'structure' | 'group' | 'multi_selection';

export interface EntityAction {
    handler: () => void;
    label: string;
    disabled?: boolean;
}

export type EntityActionMap = Record<string, EntityAction>;

/**
 * Shared hook for entity actions consumed by both 2D FloatingToolbar and 3D SelectionContextMenu.
 * Uses granular Zustand selectors to avoid re-renders.
 */
export function useEntityActions(entityType: EntityType | null, entityId: string | null): EntityActionMap {
    // Scene store actions (stable function references from Zustand)
    const deleteWall = useSceneStore(s => s.deleteWall);
    const splitWall = useSceneStore(s => s.splitWall);
    const toggleWallVisibility = useSceneStore(s => s.toggleWallVisibility);
    const deleteArea = useSceneStore(s => s.deleteArea);
    const copyArea = useSceneStore(s => s.copyArea);
    const deleteItem = useSceneStore(s => s.deleteItem);
    const copyItem = useSceneStore(s => s.copyItem);
    const mirrorItem = useSceneStore(s => s.mirrorItem);
    const flipItemHorizontal = useSceneStore(s => s.flipItemHorizontal);
    const flipItemVertical = useSceneStore(s => s.flipItemVertical);
    const lockItem = useSceneStore(s => s.lockItem);
    const deleteHole = useSceneStore(s => s.deleteHole);
    const copyHole = useSceneStore(s => s.copyHole);
    const lockHole = useSceneStore(s => s.lockHole);
    const flipHoleHorizontal = useSceneStore(s => s.flipHoleHorizontal);
    const flipHoleVertical = useSceneStore(s => s.flipHoleVertical);
    const centerHole = useSceneStore(s => s.centerHole);
    const copyExternalArea = useSceneStore(s => s.copyExternalArea);
    const lockExternalArea = useSceneStore(s => s.lockExternalArea);
    const deleteExternalArea = useSceneStore(s => s.deleteExternalArea);
    const copyStructure = useSceneStore(s => s.copyStructure);
    const flipStructureHorizontal = useSceneStore(s => s.flipStructureHorizontal);
    const flipStructureVertical = useSceneStore(s => s.flipStructureVertical);
    const lockStructure = useSceneStore(s => s.lockStructure);
    const deleteStructure = useSceneStore(s => s.deleteStructure);
    const createGroup = useSceneStore(s => s.createGroup);
    const ungroupGroup = useSceneStore(s => s.ungroupGroup);
    const deleteGroup = useSceneStore(s => s.deleteGroup);
    const lockGroup = useSceneStore(s => s.lockGroup);
    const copyGroup = useSceneStore(s => s.copyGroup);

    const clearSelection = useUIStore(s => s.clearSelection);
    const hideFloatingToolbar = useUIStore(s => s.hideFloatingToolbar);
    const openEditorDialog = useUIStore(s => s.openEditorDialog);
    const openReplaceModelPanel = useUIStore(s => s.openReplaceModelPanel);
    const selectedFace = useUIStore(s => s.selectedFace);
    const selectEntity = useUIStore(s => s.select);
    const clipboard = useMaterialClipboard();
    const showNotification = useNotificationStore(s => s.showNotification);
    const placementMode = useUIStore(s => s.placementMode);
    const multiSelection = useUIStore(s => s.multiSelection);
    const enterGroupEditMode = useUIStore(s => s.enterGroupEditMode);

    // Reactive entity data for conditional logic (lock/visibility state)
    const layer = useSceneStore(s => s.activeLayer);

    const entityData = useMemo(() => {
        if (!entityId || !entityType) return null;
        if (entityType === 'wall') return layer.lines[entityId] ?? null;
        if (entityType === 'floor' || entityType === 'area') return layer.areas[entityId] ?? null;
        if (entityType === 'item') return layer.items[entityId] ?? null;
        if (entityType === 'hole') return layer.holes[entityId] ?? null;
        if (entityType === 'external_area') return layer.externalAreas?.[entityId] ?? null;
        if (entityType === 'structure') return layer.structures?.[entityId] ?? null;
        if (entityType === 'group') return layer.groups?.[entityId] ?? null;
        return null;
    }, [entityId, entityType, layer]);

    const dismiss = useCallback(() => {
        clearSelection();
        hideFloatingToolbar();
    }, [clearSelection, hideFloatingToolbar]);

    return useMemo(() => {
        if (entityType === 'multi_selection') {
            const actions: EntityActionMap = {};
            actions.group = {
                handler: () => {
                    const filtered = multiSelection
                        .filter(e => e.type === 'item' || e.type === 'structure' || e.type === 'group') as Array<{ id: string; type: 'item' | 'structure' | 'group' }>;
                    const newId = createGroup(filtered);
                    dismiss();
                    if (newId) {
                        setTimeout(() => {
                            selectEntity('group', newId);
                        }, 0);
                    }
                },
                label: 'Group',
                disabled: multiSelection.length < 2,
            };
            return actions;
        }

        if (!entityId || !entityType) return {};

        const actions: EntityActionMap = {};

        // ── Wall actions ────────────────────────────────────────────────
        if (entityType === 'wall') {
            const wall = entityData as any;
            actions.split = {
                handler: () => { splitWall(entityId); dismiss(); },
                label: 'Split Wall',
            };
            actions.toggleVisibility = {
                handler: () => toggleWallVisibility(entityId),
                label: wall?.visible === false ? 'Unhide' : 'Hide',
            };
            actions.delete = {
                handler: () => { deleteWall(entityId); dismiss(); },
                label: 'Delete',
            };
            actions.wallEditor = {
                handler: () => {
                    // 3D face selection mapping. The wall mesh face groups are emitted
                    // as 'left'/'right' in SceneBridge, but empirically face === 'right'
                    // corresponds to the room-facing (inner) plane and 'left' to the outer.
                    // 2D: no face selected → pass undefined so editor shows side toggle.
                    const side = selectedFace
                        ? (selectedFace === 'right' ? 'inner' as const : 'outer' as const)
                        : undefined;
                    openEditorDialog('wall_editor', entityId, side);
                },
                label: 'Wall Editor',
            };

            // ── Wall face material copy / paste (3D face-select only) ────
            if (selectedFace) {
                actions.copyMaterial = {
                    handler: () => {
                        const ok = copyWallFaceMaterial(entityId, selectedFace);
                        if (ok) showNotification('Wall material copied', 'success', 2000);
                    },
                    label: 'Copy Material',
                };
                actions.pasteMaterial = {
                    handler: () => {
                        const ok = pasteWallFaceMaterial(entityId, selectedFace);
                        if (ok) showNotification('Wall material applied', 'success', 2000);
                    },
                    label: 'Paste Material',
                    disabled: !clipboard.material,
                };
            }
        }

        // ── Area/Floor actions ──────────────────────────────────────────
        if (entityType === 'floor' || entityType === 'area') {
            // actions.copy = {
            //     handler: () => copyArea(entityId),
            //     label: 'Copy',
            // };
            actions.delete = {
                handler: () => { deleteArea(entityId); dismiss(); },
                label: 'Delete',
            };
            actions.floorEditor = {
                handler: () => openEditorDialog('floor_editor', entityId),
                label: 'Floor Editor',
            };
            actions.ceilingEditor = {
                handler: () => openEditorDialog('ceiling_editor', entityId),
                label: 'Ceiling Editor',
            };

            // ── Floor / Ceiling material copy / paste ────────────────────
            const surfaceKind = placementMode === 'CEILING' ? 'ceiling' as const : 'floor' as const;
            const surfaceLabel = placementMode === 'CEILING' ? 'Ceiling' : 'Floor';
            actions.copyMaterial = {
                handler: () => {
                    const ok = copySurfaceMaterial(surfaceKind, entityId);
                    if (ok) showNotification(`${surfaceLabel} material copied`, 'success', 2000);
                },
                label: 'Copy Material',
            };
            actions.pasteMaterial = {
                handler: () => {
                    const ok = pasteSurfaceMaterial(surfaceKind, entityId);
                    if (ok) showNotification(`${surfaceLabel} material applied`, 'success', 2000);
                },
                label: 'Paste Material',
                disabled: !clipboard.material,
            };
        }

        // ── Item actions ────────────────────────────────────────────────
        if (entityType === 'item') {
            const item = entityData as any;
            const locked = item?.isLock ?? false;
            actions.copy = { handler: () => copyItem(entityId), label: 'Copy' };
            actions.mirror = { handler: () => openEditorDialog('mirror_popup', entityId), label: 'Mirror', disabled: locked };
            actions.flipH = { handler: () => flipItemHorizontal(entityId), label: 'Flip Horizontal', disabled: locked };
            actions.flipV = { handler: () => flipItemVertical(entityId), label: 'Flip Vertical', disabled: locked };
            actions.lock = { handler: () => lockItem(entityId), label: locked ? 'Unlock' : 'Lock' };
            actions.delete = { handler: () => { deleteItem(entityId); dismiss(); }, label: 'Delete', disabled: locked };
            actions.materialEditor = {
                handler: () => openEditorDialog('material_editor', entityId),
                label: 'Material Editor',
                disabled: locked,
            };
        }

        // ── Hole actions ────────────────────────────────────────────────
        if (entityType === 'hole') {
            const hole = entityData as any;
            const locked = hole?.isLock ?? false;
            actions.replaceModel = {
                handler: () => openReplaceModelPanel(entityId),
                label: 'Replace',
            };
            actions.center = { handler: () => centerHole(entityId), label: 'Center' };
            actions.copy = { handler: () => copyHole(entityId), label: 'Copy' };
            actions.flipH = { handler: () => flipHoleHorizontal(entityId), label: 'Flip Horizontal', disabled: locked };
            actions.flipV = { handler: () => flipHoleVertical(entityId), label: 'Flip Vertical', disabled: locked };
            actions.lock = { handler: () => lockHole(entityId), label: locked ? 'Unlock' : 'Lock' };
            actions.delete = {
                handler: () => {
                    if (hole) deleteHole(hole.line, entityId);
                    dismiss();
                },
                label: 'Delete',
            };
            actions.materialEditor = {
                handler: () => openEditorDialog('material_editor', entityId),
                label: 'Material Editor',
            };
        }

        // ── External Area actions ───────────────────────────────────────
        if (entityType === 'external_area') {
            const ea = entityData as any;
            const locked = ea?.isLock ?? false;
            actions.copy = { handler: () => copyExternalArea(entityId), label: 'Duplicate', disabled: locked };
            actions.lock = { handler: () => lockExternalArea(entityId), label: locked ? 'Unlock' : 'Lock' };
            actions.delete = { handler: () => { deleteExternalArea(entityId); dismiss(); }, label: 'Delete', disabled: locked };
            actions.externalAreaEditor = {
                handler: () => openEditorDialog('external_area_editor', entityId),
                label: 'Material Editor',
                disabled: locked,
            };

            // ── External area material copy / paste ──────────────────────
            actions.copyMaterial = {
                handler: () => {
                    const ok = copySurfaceMaterial('external_area', entityId);
                    if (ok) showNotification('Site material copied', 'success', 2000);
                },
                label: 'Copy Material',
                disabled: locked,
            };
            actions.pasteMaterial = {
                handler: () => {
                    const ok = pasteSurfaceMaterial('external_area', entityId);
                    if (ok) showNotification('Site material applied', 'success', 2000);
                },
                label: 'Paste Material',
                disabled: locked || !clipboard.material,
            };
        }

        // ── Structure actions ─────────────────────────────────────────────
        if (entityType === 'structure') {
            const structure = entityData as any;
            const locked = structure?.isLock ?? false;
            actions.copy = { handler: () => copyStructure(entityId), label: 'Copy' };
            actions.mirror = { handler: () => openEditorDialog('mirror_popup', entityId), label: 'Mirror', disabled: locked };
            actions.flipH = { handler: () => flipStructureHorizontal(entityId), label: 'Flip Horizontal', disabled: locked };
            actions.flipV = { handler: () => flipStructureVertical(entityId), label: 'Flip Vertical', disabled: locked };
            actions.lock = { handler: () => lockStructure(entityId), label: locked ? 'Unlock' : 'Lock' };
            actions.delete = { handler: () => { deleteStructure(entityId); dismiss(); }, label: 'Delete', disabled: locked };
            actions.structureEditor = {
                handler: () => openEditorDialog('structure_editor', entityId),
                label: 'Structure Editor',
                disabled: locked,
            };
        }

        // ── Group actions ─────────────────────────────────────────────────
        if (entityType === 'group') {
            const group = entityData as any;
            const locked = group?.isLock ?? false;
            const predefined = group?.isPredefined ?? false;
            actions.ungroup = {
                handler: () => { ungroupGroup(entityId); dismiss(); },
                label: 'Ungroup',
                disabled: locked || predefined,
            };
            actions.copy = {
                handler: () => { copyGroup(entityId); dismiss(); },
                label: 'Copy',
            };
            actions.lock = {
                handler: () => { lockGroup(entityId); },
                label: locked ? 'Unlock' : 'Lock',
            };
            actions.delete = {
                handler: () => { deleteGroup(entityId); dismiss(); },
                label: 'Delete',
                disabled: locked,
            };
            actions.editGroup = {
                handler: () => { enterGroupEditMode(entityId); dismiss(); },
                label: 'Edit Group',
                disabled: locked,
            };
        }

        return actions;
    }, [entityId, entityType, entityData, dismiss,
        splitWall, toggleWallVisibility, deleteWall,
        deleteArea, copyArea, deleteItem, copyItem, mirrorItem,
        flipItemHorizontal, flipItemVertical, lockItem,
        deleteHole, copyHole, lockHole, flipHoleHorizontal, flipHoleVertical, centerHole,
        copyExternalArea, lockExternalArea, deleteExternalArea,
        copyStructure, flipStructureHorizontal, flipStructureVertical, lockStructure, deleteStructure,
        createGroup, ungroupGroup, deleteGroup, lockGroup, copyGroup,
        multiSelection, enterGroupEditMode, selectEntity,
        openEditorDialog, openReplaceModelPanel, selectedFace,
        clipboard, showNotification, placementMode]);
}
