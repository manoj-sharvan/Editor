import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
    Edit as PenIcon,
    CropSquare as RectangleIcon,
    RadioButtonUnchecked as CircleIcon,
    KeyboardArrowDown as ChevronDownIcon,
    Undo as UndoIcon,
    Redo as RedoIcon,
} from '@mui/icons-material';
import type { DrawMode } from './useFloorDrawingMode';

/* ── Types ─────────────────────────────────────────────────────────────────── */

interface DrawToolbarProps {
    isDrawing: boolean;
    drawMode: DrawMode;
    onStartDrawing: (mode: DrawMode) => void;
    onStopDrawing: () => void;
    onUndo?: () => void;
    onRedo?: () => void;
    canUndo?: boolean;
    canRedo?: boolean;
    /** Hide custom-shape drawing tools (pen/rect/circle). Undo/Redo remain visible. */
    hideShapeTools?: boolean;
}

interface ToolGroup {
    id: string;
    icon: React.ReactNode;
    label: string;
    items: { mode: DrawMode; label: string }[];
}

/* ── Tool Groups Config ────────────────────────────────────────────────────── */

const TOOL_GROUPS: ToolGroup[] = [
    {
        id: 'pen',
        icon: <PenIcon style={{ fontSize: 18 }} />,
        label: 'Line Tools',
        items: [
            { mode: 'polyline', label: 'Straight line' },
        ],
    },
    {
        id: 'rect',
        icon: <RectangleIcon style={{ fontSize: 18 }} />,
        label: 'Shape Tools',
        items: [
            { mode: 'rectangle', label: 'Rectangle' },
            { mode: 'hexagon', label: 'Hexagon' },
        ],
    },
    {
        id: 'circle',
        icon: <CircleIcon style={{ fontSize: 18 }} />,
        label: 'Circle Tools',
        items: [
            { mode: 'circle', label: 'Circle' },
        ],
    },
];

/** Returns the group ID for the given draw mode */
function getGroupForMode(mode: DrawMode): string {
    for (const group of TOOL_GROUPS) {
        if (group.items.some(item => item.mode === mode)) {
            return group.id;
        }
    }
    return 'pen';
}

/* ── Component ─────────────────────────────────────────────────────────────── */

export const DrawToolbar: React.FC<DrawToolbarProps> = React.memo(({
    isDrawing,
    drawMode,
    onStartDrawing,
    onStopDrawing,
    onUndo,
    onRedo,
    canUndo,
    canRedo,
    hideShapeTools,
}) => {
    const [openDropdown, setOpenDropdown] = useState<string | null>(null);
    const toolbarRef = useRef<HTMLDivElement>(null);

    // Close dropdown on outside click
    useEffect(() => {
        if (!openDropdown) return;
        const handler = (e: PointerEvent) => {
            if (toolbarRef.current?.contains(e.target as Node)) return;
            setOpenDropdown(null);
        };
        document.addEventListener('pointerdown', handler);
        return () => document.removeEventListener('pointerdown', handler);
    }, [openDropdown]);

    const handleGroupClick = useCallback((e: React.MouseEvent<HTMLDivElement>, group: ToolGroup) => {
        // Remove focus so it doesn't stay highlighted
        e.currentTarget.blur();

        // If currently drawing and clicking the active group, stop drawing
        if (isDrawing && getGroupForMode(drawMode) === group.id) {
            onStopDrawing();
            setOpenDropdown(null);
            return;
        }

        // If group has multiple items, toggle dropdown
        if (group.items.length > 1) {
            setOpenDropdown(prev => prev === group.id ? null : group.id);
        } else {
            // Single-item group: directly activate the tool
            onStartDrawing(group.items[0].mode);
            setOpenDropdown(null);
        }
    }, [isDrawing, drawMode, onStartDrawing, onStopDrawing]);

    const handleItemClick = useCallback((mode: DrawMode) => {
        onStartDrawing(mode);
        setOpenDropdown(null);
    }, [onStartDrawing]);

    const activeGroupId = isDrawing ? getGroupForMode(drawMode) : null;

    return (
        <div ref={toolbarRef} style={containerStyle}>
            {/* Main toolbar pill */}
            <div style={toolbarPillStyle}>
                {!hideShapeTools && TOOL_GROUPS.map((group, index) => (
                    <React.Fragment key={group.id}>
                        {/* Separator between groups */}
                        {index > 0 && <div style={separatorStyle} />}

                        {/* Group button */}
                        <div style={{ position: 'relative' }}>
                            <div
                                role="button"
                                tabIndex={0}
                                onClick={(e) => handleGroupClick(e, group)}
                                style={{
                                    ...groupButtonStyle,
                                    ...(activeGroupId === group.id ? activeGroupButtonStyle : {}),
                                }}
                                title={group.label}
                            >
                                <span style={iconWrapperStyle}>{group.icon}</span>
                                {group.items.length > 1 && (
                                    <ChevronDownIcon style={{
                                        fontSize: 14,
                                        color: 'rgba(255,255,255,0.5)',
                                        marginLeft: 1,
                                        transition: 'transform 0.2s ease',
                                        transform: openDropdown === group.id ? 'rotate(180deg)' : 'rotate(0deg)',
                                    }} />
                                )}
                            </div>

                            {/* Dropdown */}
                            {openDropdown === group.id && (
                                <div style={dropdownStyle}>
                                    {group.items.map(item => (
                                        <div
                                            key={item.mode}
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => handleItemClick(item.mode)}
                                            style={{
                                                ...dropdownItemStyle,
                                                ...(isDrawing && drawMode === item.mode ? activeDropdownItemStyle : {}),
                                            }}
                                        >
                                            <span>{item.label}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </React.Fragment>
                ))}

                {/* Undo / Redo controls */}
                {(onUndo || onRedo) && (
                    <>
                        {!hideShapeTools && <div style={separatorStyle} />}
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={(e) => { e.currentTarget.blur(); if (canUndo) onUndo?.(); }}
                            style={{
                                ...groupButtonStyle,
                                opacity: canUndo ? 1 : 0.35,
                                cursor: canUndo ? 'pointer' : 'default',
                            }}
                            title="Undo (Ctrl+Z)"
                            aria-disabled={!canUndo}
                        >
                            <span style={iconWrapperStyle}><UndoIcon style={{ fontSize: 18 }} /></span>
                        </div>
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={(e) => { e.currentTarget.blur(); if (canRedo) onRedo?.(); }}
                            style={{
                                ...groupButtonStyle,
                                opacity: canRedo ? 1 : 0.35,
                                cursor: canRedo ? 'pointer' : 'default',
                            }}
                            title="Redo (Ctrl+Y)"
                            aria-disabled={!canRedo}
                        >
                            <span style={iconWrapperStyle}><RedoIcon style={{ fontSize: 18 }} /></span>
                        </div>
                    </>
                )}
            </div>

            {/* Active mode tooltip */}
            {isDrawing && (
                <div style={activeTooltipStyle}>
                    {drawMode === 'polyline'
                        ? 'Straight line'
                        : drawMode === 'rectangle'
                            ? 'Rectangle — click & drag'
                            : drawMode === 'circle'
                                ? 'Circle — drag from center'
                                : 'Hexagon — drag from center'}
                </div>
            )}
        </div>
    );
});

DrawToolbar.displayName = 'DrawToolbar';

/* ── Styles ────────────────────────────────────────────────────────────────── */

const containerStyle: React.CSSProperties = {
    position: 'absolute',
    top: 16,
    left: 16,
    zIndex: 200,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 6,
};

const toolbarPillStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    backgroundColor: '#2e3238',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 8,
    boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
    backdropFilter: 'blur(10px)',
    overflow: 'visible',
    padding: '2px 4px',
    gap: 2,
};

const separatorStyle: React.CSSProperties = {
    width: 1,
    height: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    flexShrink: 0,
};

const groupButtonStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'transparent',
    border: 'none',
    borderRadius: 6,
    padding: '6px 8px',
    cursor: 'pointer',
    color: 'rgba(255,255,255,0.85)',
    transition: 'all 0.2s ease',
    gap: 2,
    outline: 'none',
    WebkitAppearance: 'none',
};

const activeGroupButtonStyle: React.CSSProperties = {
    backgroundColor: '#29B0A1',
    color: '#fff',
};

const iconWrapperStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
};

const dropdownStyle: React.CSSProperties = {
    position: 'absolute',
    top: 'calc(100% + 6px)',
    left: '50%',
    transform: 'translateX(-50%)',
    backgroundColor: '#2e3238',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 8,
    boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
    minWidth: 150,
    padding: '4px 0',
    zIndex: 300,
    animation: 'dropdownFadeIn 0.15s ease-out',
};

const dropdownItemStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    background: 'transparent',
    border: 'none',
    color: 'rgba(255,255,255,0.85)',
    fontSize: '0.82rem',
    fontWeight: 500,
    padding: '8px 14px',
    cursor: 'pointer',
    textAlign: 'left',
    fontFamily: "'Nunito', sans-serif",
    transition: 'background 0.15s ease',
    borderRadius: 0,
};

const activeDropdownItemStyle: React.CSSProperties = {
    backgroundColor: 'rgba(41, 176, 161, 0.25)',
    color: '#29B0A1',
    fontWeight: 600,
};

const activeTooltipStyle: React.CSSProperties = {
    background: '#2e3238',
    color: 'rgba(255,255,255,0.9)',
    fontSize: '0.72rem',
    fontWeight: 600,
    padding: '4px 10px',
    borderRadius: 6,
    whiteSpace: 'nowrap',
    fontFamily: "'Nunito', sans-serif",
    border: '1px solid rgba(255,255,255,0.08)',
    boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
};
