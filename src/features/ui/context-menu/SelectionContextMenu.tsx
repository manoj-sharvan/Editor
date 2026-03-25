import React, { useState, useRef, useEffect } from 'react';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import {
    Edit as EditIcon,
    DeleteOutline as DeleteIcon,
    Visibility as ViewIcon,
    LockOpen as LockIcon,
    ContentCopy as DuplicateIcon,
    Palette as PaletteIcon,
    DragIndicator as DragIcon
} from '@mui/icons-material';

import { useUIStore } from '../../../store/uiStore';
import { useSceneStore } from '../../../store/sceneStore';
import { useWallSelectState } from '../../../renderer/3d/scene/wallSelectState';

// ─── Subcomponents ──────────────────────────────────────────────────────────

const MenuButton: React.FC<{ icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }> = ({ icon, label, onClick, danger }) => {
    return (
        <Tooltip title={label} placement="top" arrow disableInteractive>
            <IconButton
                onClick={onClick}
                sx={{
                    color: danger ? '#ff5252' : 'rgba(255, 255, 255, 0.85)',
                    p: 1.25,
                    transition: 'all 0.2s ease',
                    '&:hover': {
                        color: danger ? '#ff8a80' : 'white',
                        backgroundColor: danger ? 'rgba(255, 82, 82, 0.15)' : 'rgba(255, 255, 255, 0.15)',
                        transform: 'translateY(-1px)'
                    },
                    '& svg': {
                        fontSize: '1.2rem'
                    }
                }}
            >
                {icon}
            </IconButton>
        </Tooltip>
    );
};

export const SelectionContextMenu: React.FC = () => {
    const selectedId = useUIStore((s) => s.selectedId);
    const selectedType = useUIStore((s) => s.selectedType);
    const select = useUIStore((s) => s.select);

    // Actions from scene store
    const deleteWallFunc = useSceneStore((s) => s.deleteWall);
    const deleteHoleFunc = useSceneStore((s) => s.deleteHole);
    const deleteItemFunc = useSceneStore((s) => s.deleteItem);
    const addHoleFunc = useSceneStore((s) => s.addHole);
    const addItemFunc = useSceneStore((s) => s.addItem);
    const layer = useSceneStore((s) => s.activeLayer);

    const { mode: wallSelectMode } = useWallSelectState();

    // ── Dragging State ────────────────────────────────────────────────────────
    const [pos, setPos] = useState({ x: 0, y: 0 });
    const isDragging = useRef(false);
    const dragStart = useRef({ x: 0, y: 0 });

    // Reset position if newly selected item changes (optional, but good UX)
    useEffect(() => {
        setPos({ x: 0, y: 0 });
    }, [selectedId, selectedType, wallSelectMode]);

    if (!selectedId) return null;

    // ── Action Handlers ───────────────────────────────────────────────────────

    const handleEdit = () => {
        console.log('Edit clicked for', selectedId);
    };

    const handleDelete = () => {
        if (selectedType === 'wall') deleteWallFunc(selectedId);
        else if (selectedType === 'hole') {
            const h = layer.holes[selectedId];
            if (h) deleteHoleFunc(h.line, selectedId);
        }
        else if (selectedType === 'item') deleteItemFunc(selectedId);
        select(null, null);
    };

    const handleDuplicate = () => {
        if (selectedType === 'hole') {
            const h = layer.holes[selectedId];
            if (h) {
                const newId = crypto.randomUUID();
                const { id, ...holeWithoutId } = h;
                addHoleFunc(h.line, { ...holeWithoutId, offset: h.offset + 200 });
                select('hole' as any, newId);
            }
        } else if (selectedType === 'item') {
            const it = layer.items[selectedId];
            if (it) {
                const newId = crypto.randomUUID();
                const { id, ...itemWithoutId } = it;
                addItemFunc({ ...itemWithoutId, x: it.x + 500, y: it.y + 500 });
                select('item', newId);
            }
        }
    };

    const handleView = () => console.log('Toggle View', selectedId);
    const handleLock = () => console.log('Toggle Lock', selectedId);
    const handleMaterial = () => console.log('Change Material', selectedId);


    // ── Drag Event Handlers ───────────────────────────────────────────────────
    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        isDragging.current = true;
        dragStart.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
        e.currentTarget.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!isDragging.current) return;
        setPos({
            x: e.clientX - dragStart.current.x,
            y: e.clientY - dragStart.current.y
        });
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
        if (isDragging.current) {
            isDragging.current = false;
            e.currentTarget.releasePointerCapture(e.pointerId);
        }
    };


    // ── Content Configuration ─────────────────────────────────────────────────
    let title = '';
    let actions: React.ReactNode[] = [];

    if (selectedType === 'wall') {
        if (wallSelectMode === 'face') {
            title = 'Wall Face';
            actions = [
                <MenuButton key="edit" icon={<EditIcon />} label="Edit Face" onClick={handleEdit} />
            ];
        } else {
            title = 'Full Wall';
            actions = [
                <MenuButton key="del" icon={<DeleteIcon />} label="Delete Wall" danger onClick={handleDelete} />,
                <MenuButton key="view" icon={<ViewIcon />} label="Toggle Visibility" onClick={handleView} />,
                <MenuButton key="lock" icon={<LockIcon />} label="Lock Wall" onClick={handleLock} />
            ];
        }
    } else if (selectedType === 'hole') {
        const holeData = layer.holes[selectedId];
        title = holeData && holeData.type === 'window' ? 'Window' : 'Door';
        actions = [
            <MenuButton key="edit" icon={<EditIcon />} label="Edit" onClick={handleEdit} />,
            <MenuButton key="dup" icon={<DuplicateIcon />} label="Duplicate" onClick={handleDuplicate} />,
            <MenuButton key="del" icon={<DeleteIcon />} label="Delete" danger onClick={handleDelete} />
        ];
    } else if (selectedType === 'item') {
        title = 'Asset / Item';
        actions = [
            <MenuButton key="edit" icon={<EditIcon />} label="Edit Asset" onClick={handleEdit} />,
            <MenuButton key="dup" icon={<DuplicateIcon />} label="Duplicate Asset" onClick={handleDuplicate} />,
            <MenuButton key="del" icon={<DeleteIcon />} label="Delete" danger onClick={handleDelete} />
        ];
    } else if (selectedType === 'area') {
        title = 'Area / Room';
        actions = [
            <MenuButton key="mat" icon={<PaletteIcon />} label="Change Material" onClick={handleMaterial} />,
            <MenuButton key="edit" icon={<EditIcon />} label="Edit Area" onClick={handleEdit} />,
            <MenuButton key="view" icon={<ViewIcon />} label="Toggle Visibility" onClick={handleView} />
        ];
    }

    if (actions.length === 0) return null;

    return (
        <Box
            sx={{
                position: 'absolute',
                top: 85, // Start safely below the top navigation bar (~64px height)
                left: '50%',
                transform: `translate(calc(-50% + ${pos.x}px), ${pos.y}px)`,
                zIndex: 1000,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.75,
                pointerEvents: 'auto',
                userSelect: 'none', // Prevent text selection while dragging
                animation: 'slideDown 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                '@keyframes slideDown': {
                    from: { opacity: 0, marginTop: -15 },
                    to: { opacity: 1, marginTop: 0 }
                }
            }}
        >
            {/* Title / Info Pill (Optional draggable target) */}
            <Box
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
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
                    cursor: isDragging.current ? 'grabbing' : 'grab',
                }}
            >
                <DragIcon sx={{ color: 'rgba(255,255,255,0.4)', fontSize: '1.2rem', ml: -0.5 }} />
                <Typography sx={{ color: 'white', fontSize: '0.85rem', fontWeight: 500, letterSpacing: '0.3px', minWidth: 90, textAlign: 'center' }}>
                    {title} Editor
                </Typography>
                <Box component="span" sx={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.9rem', ml: 0.5 }}>›</Box>
            </Box>

            {/* Action Tools Pill */}
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    backgroundColor: '#2e3238', // Dark gray matches screenshot
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: '8px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                    backdropFilter: 'blur(10px)',
                    overflow: 'hidden'
                }}
            >
                <Box
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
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
                        }
                    }}
                >
                    <DragIcon sx={{ color: 'rgba(255,255,255,0.4)', fontSize: '1.2rem' }} />
                </Box>
                <Box sx={{ display: 'flex', px: 0.5 }}>
                    {actions}
                </Box>
            </Box>
        </Box>
    );
};

