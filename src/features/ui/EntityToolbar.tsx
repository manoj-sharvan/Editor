import React, { useState, useRef, useEffect } from 'react';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import {
    DeleteOutline as DeleteIcon,
    Visibility as ViewIcon,
    VisibilityOff as ViewOffIcon,
    LockOpen as LockOpenIcon,
    Lock as LockLockedIcon,
    ContentCopy as DuplicateIcon,
    DragIndicator as DragIcon,
    CallSplitRounded as SplitIcon,
    AutoAwesomeMotionOutlined as MirrorIcon,
    Flip as FlipHIcon,
    FlipCameraAndroid as FlipVIcon,
    CenterFocusStrong as CenterIcon,
    SwapHorizOutlined as ReplaceIcon,
    ChevronRight as ChevronIcon,
    AutoAwesome as SparkleIcon,
    CollectionsOutlined as CollectionsIcon,
     FormatColorFill as PastMaterial,
    Layers as GroupIcon,
    LayersClear as UngroupIcon
} from '@mui/icons-material';

import { useUIStore } from '../../store/uiStore';
import { useInspirationStore } from '../../store/inspirationStore';
import { useSaveInspirationStore } from '../saveasinspiration/saveInspirationStore';
import { useEntityActions, type EntityType, type EntityAction } from '../../hooks/useEntityActions';

// ── Shared subcomponents ─────────────────────────────────────────────────────

const MenuButton: React.FC<{
    icon: React.ReactNode;
    label: string;
    onClick: () => void;
    danger?: boolean;
    disabled?: boolean;
}> = ({ icon, label, onClick, danger, disabled }) => (
    <Tooltip
        title={label}
        placement="top"
        arrow
        disableInteractive
        slotProps={{ popper: { style: { zIndex: 10001 } } }}
    >
        <span>
            <IconButton
                onClick={disabled ? undefined : onClick}
                disabled={disabled}
                sx={{
                    color: danger ? '#ff5252' : 'rgba(255, 255, 255, 0.85)',
                    p: 1.25,
                    transition: 'all 0.2s ease',
                    opacity: disabled ? 0.4 : 1,
                    '&:hover': {
                        color: danger ? '#ff8a80' : 'white',
                        backgroundColor: danger ? 'rgba(255, 82, 82, 0.15)' : 'rgba(255, 255, 255, 0.15)',
                        transform: disabled ? 'none' : 'translateY(-1px)',
                    },
                    '& svg': { fontSize: '1.2rem' },
                }}
            >
                {icon}
            </IconButton>
        </span>
    </Tooltip>
);

const EditorPillButton: React.FC<{
    label: string;
    onClick: () => void;
    disabled?: boolean;
    hideArrow?: boolean;
}> = ({ label, onClick, disabled, hideArrow }) => (
    <Box
        onClick={disabled ? undefined : onClick}
        sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.4 : 1,
            '&:hover': disabled ? {} : { opacity: 0.8 },
        }}
    >
        <Typography sx={{ color: 'white', fontSize: '0.85rem', fontWeight: 500, letterSpacing: '0.3px', minWidth: 90, textAlign: 'center' }}>
            {label}
        </Typography>
        {!hideArrow && <ChevronIcon sx={{ color: 'rgba(255,255,255,0.4)', fontSize: '1rem' }} />}
    </Box>
);

// ── Menu content builders ────────────────────────────────────────────────────

interface MenuConfig {
    title: string;
    editorLabel: string;
    editorAction?: EntityAction;
    buttons: React.ReactNode[];
}

function buildWallMenu(actions: ReturnType<typeof useEntityActions>, wallSelectMode?: string): MenuConfig {
    const isFaceMode = wallSelectMode === 'face';
    return {
        title: isFaceMode ? 'Wall Face' : 'Full Wall',
        editorLabel: 'Wall Editor',
        editorAction: actions.wallEditor,
        buttons: isFaceMode ? [
            <MenuButton key="copyMat" icon={<DuplicateIcon />} label="Copy Material" onClick={actions.copyMaterial?.handler ?? (() => { })} />,
            <MenuButton key="pasteMat" icon={<PastMaterial />} label="Paste Material" onClick={actions.pasteMaterial?.handler ?? (() => { })} disabled={actions.pasteMaterial?.disabled} />,
        ] : [
            <MenuButton key="split" icon={<SplitIcon />} label="Split Wall" onClick={actions.split?.handler ?? (() => { })} />,
            <MenuButton
                key="view"
                icon={actions.toggleVisibility?.label === 'Unhide' ? <ViewIcon /> : <ViewOffIcon />}
                label={actions.toggleVisibility?.label ?? 'Hide'}
                onClick={actions.toggleVisibility?.handler ?? (() => { })}
            />,
            <MenuButton key="del" icon={<DeleteIcon />} label="Delete Wall" danger onClick={actions.delete?.handler ?? (() => { })} />,
        ],
    };
}

function buildFloorMenu(actions: ReturnType<typeof useEntityActions>, placementMode: string, entityId: string): MenuConfig {
    const isFloor = placementMode === 'FLOOR';
    return {
        title: isFloor ? 'Floor' : 'Ceiling',
        editorLabel: isFloor ? 'Floor Editor' : 'Ceiling Editor',
        editorAction: isFloor ? actions.floorEditor : actions.ceilingEditor,
        buttons: [
            <MenuButton key="copyMat" icon={<DuplicateIcon />} label="Copy Material" onClick={actions.copyMaterial?.handler ?? (() => { })} />,
            <MenuButton key="pasteMat" icon={<PastMaterial />} label="Paste Material" onClick={actions.pasteMaterial?.handler ?? (() => { })} disabled={actions.pasteMaterial?.disabled} />,
            <MenuButton
                key="ai"
                icon={<SparkleIcon />}
                label="AI Inspiration"
                onClick={() => {
                    useUIStore.getState().setActivePopoverId('ai-inspiration');
                    useInspirationStore.getState().setTargetAreaId(entityId);
                }}
            />,
            <MenuButton
                key="save-insp"
                icon={<CollectionsIcon />}
                label="Save as Inspiration"
                onClick={() => {
                    useSaveInspirationStore.getState().openSaveInspiration(entityId);
                }}
            />,
            <MenuButton key="del" icon={<DeleteIcon />} label="Delete" danger onClick={actions.delete?.handler ?? (() => { })} />,
        ],
    };
}

function buildItemMenu(actions: ReturnType<typeof useEntityActions>): MenuConfig {
    const locked = actions.lock?.label === 'Unlock';
    return {
        title: 'Item',
        editorLabel: 'Material Editor',
        editorAction: actions.materialEditor,
        buttons: [
            <MenuButton key="copy" icon={<DuplicateIcon />} label="Copy" onClick={actions.copy?.handler ?? (() => { })} />,
            <MenuButton key="mirror" icon={<MirrorIcon />} label="Mirror" onClick={actions.mirror?.handler ?? (() => { })} disabled={actions.mirror?.disabled} />,
            <MenuButton key="flipH" icon={<FlipHIcon />} label="Flip Horizontal" onClick={actions.flipH?.handler ?? (() => { })} disabled={actions.flipH?.disabled} />,
            <MenuButton key="flipV" icon={<FlipVIcon />} label="Flip Vertical" onClick={actions.flipV?.handler ?? (() => { })} disabled={actions.flipV?.disabled} />,
            <MenuButton
                key="lock"
                icon={locked ? <LockLockedIcon /> : <LockOpenIcon />}
                label={actions.lock?.label ?? 'Lock'}
                onClick={actions.lock?.handler ?? (() => { })}
            />,
            <MenuButton key="del" icon={<DeleteIcon />} label="Delete" danger onClick={actions.delete?.handler ?? (() => { })} disabled={actions.delete?.disabled} />,
        ],
    };
}

function buildHoleMenu(actions: ReturnType<typeof useEntityActions>): MenuConfig {
    return {
        title: 'Door / Window',
        editorLabel: 'Material Editor',
        editorAction: actions.materialEditor,
        buttons: [
            <MenuButton key="replace" icon={<ReplaceIcon />} label="Replace" onClick={actions.replaceModel?.handler ?? (() => { })} />,
            <MenuButton key="center" icon={<CenterIcon />} label="Center" onClick={actions.center?.handler ?? (() => { })} />,
            <MenuButton key="copy" icon={<DuplicateIcon />} label="Copy" onClick={actions.copy?.handler ?? (() => { })} />,
            <MenuButton key="flipH" icon={<FlipHIcon />} label="Flip Horizontal" onClick={actions.flipH?.handler ?? (() => { })} />,
            <MenuButton key="flipV" icon={<FlipVIcon />} label="Flip Vertical" onClick={actions.flipV?.handler ?? (() => { })} />,
            <MenuButton key="del" icon={<DeleteIcon />} label="Delete" danger onClick={actions.delete?.handler ?? (() => { })} />,
        ],
    };
}

function buildExternalAreaMenu(actions: ReturnType<typeof useEntityActions>): MenuConfig {
    const locked = actions.lock?.label === 'Unlock';
    return {
        title: 'Site Area',
        editorLabel: 'Site Editor',
        editorAction: actions.externalAreaEditor,
        buttons: [
            <MenuButton key="copyMat" icon={<DuplicateIcon />} label="Copy Material" onClick={actions.copyMaterial?.handler ?? (() => { })} disabled={actions.copyMaterial?.disabled} />,
            <MenuButton key="pasteMat" icon={<PastMaterial />} label="Paste Material" onClick={actions.pasteMaterial?.handler ?? (() => { })} disabled={actions.pasteMaterial?.disabled} />,
            <MenuButton key="copy" icon={<DuplicateIcon />} label="Duplicate" onClick={actions.copy?.handler ?? (() => { })} disabled={actions.copy?.disabled} />,
            <MenuButton
                key="lock"
                icon={locked ? <LockLockedIcon /> : <LockOpenIcon />}
                label={actions.lock?.label ?? 'Lock'}
                onClick={actions.lock?.handler ?? (() => { })}
            />,
            <MenuButton key="del" icon={<DeleteIcon />} label="Delete" danger onClick={actions.delete?.handler ?? (() => { })} disabled={actions.delete?.disabled} />,
        ],
    };
}

function buildStructureMenu(actions: ReturnType<typeof useEntityActions>): MenuConfig {
    const locked = actions.lock?.label === 'Unlock';
    return {
        title: 'Structure',
        editorLabel: 'Structure Editor',
        editorAction: actions.structureEditor,
        buttons: [
            <MenuButton key="copy" icon={<DuplicateIcon />} label="Copy" onClick={actions.copy?.handler ?? (() => { })} />,
            <MenuButton key="flipH" icon={<FlipHIcon />} label="Flip Horizontal" onClick={actions.flipH?.handler ?? (() => { })} disabled={actions.flipH?.disabled} />,
            <MenuButton key="flipV" icon={<FlipVIcon />} label="Flip Vertical" onClick={actions.flipV?.handler ?? (() => { })} disabled={actions.flipV?.disabled} />,
            <MenuButton
                key="lock"
                icon={locked ? <LockLockedIcon /> : <LockOpenIcon />}
                label={actions.lock?.label ?? 'Lock'}
                onClick={actions.lock?.handler ?? (() => { })}
            />,
            <MenuButton key="del" icon={<DeleteIcon />} label="Delete" danger onClick={actions.delete?.handler ?? (() => { })} disabled={actions.delete?.disabled} />,
        ],
    };
}

function buildGroupMenu(actions: ReturnType<typeof useEntityActions>): MenuConfig {
    const locked = actions.lock?.label === 'Unlock';
    return {
        title: 'Group',
        editorLabel: 'Edit Group',
        editorAction: actions.editGroup,
        buttons: [
            <MenuButton key="ungroup" icon={<UngroupIcon />} label="Ungroup" onClick={actions.ungroup?.handler ?? (() => { })} disabled={actions.ungroup?.disabled} />,
            <MenuButton key="copy" icon={<DuplicateIcon />} label="Copy" onClick={actions.copy?.handler ?? (() => { })} disabled={actions.copy?.disabled} />,
            <MenuButton
                key="lock"
                icon={locked ? <LockLockedIcon /> : <LockOpenIcon />}
                label={actions.lock?.label ?? 'Lock'}
                onClick={actions.lock?.handler ?? (() => { })}
            />,
            <MenuButton key="del" icon={<DeleteIcon />} label="Delete" danger onClick={actions.delete?.handler ?? (() => { })} disabled={actions.delete?.disabled} />,
        ],
    };
}

function buildMultiSelectionMenu(actions: ReturnType<typeof useEntityActions>): MenuConfig {
    return {
        title: 'Multi-Selection',
        editorLabel: '',
        buttons: [
            <MenuButton key="group" icon={<GroupIcon />} label="Group" onClick={actions.group?.handler ?? (() => { })} disabled={actions.group?.disabled} />,
        ],
    };
}

// ── Positioning modes ────────────────────────────────────────────────────────

interface PositionConfig {
    /** CSS position value */
    position: 'fixed' | 'absolute';
    /** Style props applied to the root container */
    style: React.CSSProperties;
    /** Build the transform string including drag offset */
    transform: (dragX: number, dragY: number) => string;
}

function fixedPosition(x: number, y: number): PositionConfig {
    return {
        position: 'fixed',
        style: { left: x, top: y },
        transform: (dx, dy) => `translate(${dx}px, ${dy}px)`,
    };
}

function centeredPosition(): PositionConfig {
    return {
        position: 'absolute',
        style: { top: 85, left: '50%' },
        transform: (dx, dy) => `translate(calc(-50% + ${dx}px), ${dy}px)`,
    };
}

// ── Core toolbar renderer ────────────────────────────────────────────────────

interface EntityToolbarCoreProps {
    type: EntityType;
    entityId: string | null;
    positionConfig: PositionConfig;
    wallSelectMode?: string;
}

const EntityToolbarCore: React.FC<EntityToolbarCoreProps> = ({ type, entityId, positionConfig, wallSelectMode }) => {
    const actions = useEntityActions(type, entityId);
    const placementMode = useUIStore(s => s.placementMode);

    // ── Dragging ─────────────────────────────────────────────────────────────
    const [pos, setPos] = useState({ x: 0, y: 0 });
    const isDragging = useRef(false);
    const dragStart = useRef({ x: 0, y: 0 });

    useEffect(() => {
        setPos({ x: 0, y: 0 });
    }, [entityId, type]);

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        isDragging.current = true;
        dragStart.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
        e.currentTarget.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!isDragging.current) return;
        setPos({
            x: e.clientX - dragStart.current.x,
            y: e.clientY - dragStart.current.y,
        });
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
        if (isDragging.current) {
            isDragging.current = false;
            e.currentTarget.releasePointerCapture(e.pointerId);
        }
    };

    const dragHandleProps = {
        onPointerDown: handlePointerDown,
        onPointerMove: handlePointerMove,
        onPointerUp: handlePointerUp,
        onPointerCancel: handlePointerUp,
    };

    // ── Build menu config ────────────────────────────────────────────────────
    let config: MenuConfig;
    switch (type) {
        case 'wall': config = buildWallMenu(actions, wallSelectMode); break;
        case 'floor':
        case 'area': config = buildFloorMenu(actions, placementMode, entityId!); break;
        case 'item': config = buildItemMenu(actions); break;
        case 'hole': config = buildHoleMenu(actions); break;
        case 'external_area': config = buildExternalAreaMenu(actions); break;
        case 'structure': config = buildStructureMenu(actions); break;
        case 'group': config = buildGroupMenu(actions); break;
        case 'multi_selection': config = buildMultiSelectionMenu(actions); break;
        default: return null;
    }

    const { title, editorLabel, editorAction, buttons } = config;

    if (buttons.length === 0 && !editorAction) return null;

    return (
        <Box
            sx={{
                position: positionConfig.position,
                ...positionConfig.style,
                transform: positionConfig.transform(pos.x, pos.y),
                zIndex: 10000,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.75,
                pointerEvents: 'auto',
                userSelect: 'none',
                animation: 'slideDown 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                '@keyframes slideDown': {
                    from: { opacity: 0, marginTop: -10 },
                    to: { opacity: 1, marginTop: 0 },
                },
            }}
            onClick={(e) => e.stopPropagation()}
        >
            {/* Title / Editor Pill */}
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    backgroundColor: '#2e3238',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: '8px',
                    px: 1.5,
                    py: 0.6,
                    boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
                }}
            >
                <Box
                    {...dragHandleProps}
                    sx={{ display: 'flex', alignItems: 'center', cursor: isDragging.current ? 'grabbing' : 'grab', ml: -0.5 }}
                >
                    <DragIcon sx={{ color: 'rgba(255,255,255,0.4)', fontSize: '1.2rem' }} />
                </Box>
                {editorAction ? (
                    <EditorPillButton
                        label={editorLabel || `${title} Editor`}
                        onClick={editorAction.handler}
                        disabled={editorAction.disabled}
                        hideArrow={type === 'group'}
                    />
                ) : (
                    <Typography sx={{ color: 'white', fontSize: '0.85rem', fontWeight: 500, letterSpacing: '0.3px', minWidth: 90, textAlign: 'center' }}>
                        {title}
                    </Typography>
                )}
            </Box>

            {/* Action Tools Pill */}
            {buttons.length > 0 && (
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        backgroundColor: '#2e3238',
                        border: '1px solid rgba(255,255,255,0.08)',
                        borderRadius: '8px',
                        boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                        backdropFilter: 'blur(10px)',
                        overflow: 'hidden',
                    }}
                >
                    <Box
                        {...dragHandleProps}
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            px: 1,
                            py: 0.5,
                            borderRight: '1px solid rgba(255,255,255,0.06)',
                            cursor: isDragging.current ? 'grabbing' : 'grab',
                            '&:hover': {
                                backgroundColor: 'rgba(255,255,255,0.05)',
                            },
                        }}
                    >
                        <DragIcon sx={{ color: 'rgba(255,255,255,0.4)', fontSize: '1.2rem' }} />
                    </Box>
                    <Box sx={{ display: 'flex', px: 0.5 }}>
                        {buttons}
                    </Box>
                </Box>
            )}
        </Box>
    );
};

// ── 2D Floating Toolbar (fixed position from uiStore) ────────────────────────

export const FloatingToolbar: React.FC = React.memo(() => {
    const type = useUIStore(s => s.floatingToolbar.type);
    const entityId = useUIStore(s => s.floatingToolbar.entityId);
    const position = useUIStore(s => s.floatingToolbar.position);
    const viewMode = useUIStore(s => s.viewMode);

    if (viewMode !== '2d' || !type || (!entityId && type !== 'multi_selection') || !position) return null;

    return (
        <EntityToolbarCore
            type={type}
            entityId={entityId}
            positionConfig={fixedPosition(position.x, position.y)}
        />
    );
});

FloatingToolbar.displayName = 'FloatingToolbar';

// ── 3D Selection Context Menu (centered at top from uiStore) ─────────────────

const SelectionContextMenuInner: React.FC = () => {
    const selectedId = useUIStore(s => s.selectedId);
    const selectedType = useUIStore(s => s.selectedType);
    const multiSelection = useUIStore(s => s.multiSelection);
    const viewMode = useUIStore(s => s.viewMode);

    if (viewMode !== '3d') return null;

    if (multiSelection.length > 1) {
        return (
            <EntityToolbarCore
                type="multi_selection"
                entityId={null}
                positionConfig={centeredPosition()}
            />
        );
    }

    if (!selectedId || !selectedType) return null;

    // Derive wall select mode from uiStore.selectedType — 'face' when a single
    // wall face is clicked, 'full' when Ctrl+clicked (selectedType === 'wall').
    // wallSelectState.mode is only used by WallFaceTooltip for hover and is
    // never set to 'face' on click, so we must not rely on it here.
    const wallSelectMode = selectedType === 'face' ? 'face'
        : selectedType === 'wall' ? 'full'
        : undefined;

    const entityType: EntityType | null =
        (selectedType === 'wall' || selectedType === 'face') ? 'wall' :
            selectedType === 'area' ? 'floor' :
                selectedType === 'item' ? 'item' :
                    selectedType === 'hole' ? 'hole' :
                        selectedType === 'external_area' ? 'external_area' :
                            selectedType === 'structure' ? 'structure' :
                                selectedType === 'group' ? 'group' :
                                    null;

    if (!entityType) return null;

    return (
        <EntityToolbarCore
            type={entityType}
            entityId={selectedId}
            positionConfig={centeredPosition()}
            wallSelectMode={wallSelectMode}
        />
    );
};

export const SelectionContextMenu: React.FC = React.memo(SelectionContextMenuInner);

SelectionContextMenu.displayName = 'SelectionContextMenu';
