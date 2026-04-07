import React, { useRef, useState, useCallback } from 'react';
import type { LineMaterial } from '../../../core/models/Line';
import { DragIndicator, ExpandLess } from '@mui/icons-material';

interface CurrentTextureIndicatorProps {
    material: LineMaterial;
    sideLabel: string;
}

/**
 * Draggable floating pill showing the current wall texture.
 * Matches the existing editor's "Current Wall Texture (outer)" indicator.
 */
export const CurrentTextureIndicator: React.FC<CurrentTextureIndicatorProps> = React.memo(({
    material,
    sideLabel,
}) => {
    const [collapsed, setCollapsed] = useState(false);
    const [position, setPosition] = useState({ x: 0, y: 0 });
    const dragging = useRef(false);
    const dragStart = useRef({ x: 0, y: 0, px: 0, py: 0 });

    const handlePointerDown = useCallback((e: React.PointerEvent) => {
        dragging.current = true;
        dragStart.current = { x: e.clientX, y: e.clientY, px: position.x, py: position.y };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }, [position]);

    const handlePointerMove = useCallback((e: React.PointerEvent) => {
        if (!dragging.current) return;
        setPosition({
            x: dragStart.current.px + (e.clientX - dragStart.current.x),
            y: dragStart.current.py + (e.clientY - dragStart.current.y),
        });
    }, []);

    const handlePointerUp = useCallback(() => { dragging.current = false; }, []);

    const color = material.color ? `#${material.color.replace('#', '')}` : '#b0b0b0';
    const hasTexture = !!material.map;

    return (
        <div
            style={{
                position: 'absolute',
                top: 16,
                left: '50%',
                transform: `translate(calc(-50% + ${position.x}px), ${position.y}px)`,
                zIndex: 10,
                background: '#fff',
                borderRadius: 12,
                boxShadow: '0 2px 12px rgba(0,0,0,0.1)',
                border: '1px solid #e5e7eb',
                userSelect: 'none',
                minWidth: 220,
            }}
        >
            {/* Header - draggable */}
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    cursor: 'grab',
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
            >
                <DragIndicator style={{ fontSize: 16, color: '#9ca3af' }} />
                <span style={{ fontSize: 13, fontWeight: 500, color: '#374151', flex: 1 }}>
                    Current Wall Texture ({sideLabel})
                </span>
                <button
                    onClick={() => setCollapsed(c => !c)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, display: 'flex', color: '#9ca3af' }}
                >
                    <ExpandLess style={{
                        fontSize: 18,
                        transform: collapsed ? 'rotate(180deg)' : 'none',
                        transition: 'transform 0.2s',
                    }} />
                </button>
            </div>

            {/* Preview */}
            {!collapsed && (
                <div style={{ padding: '0 12px 12px', display: 'flex', gap: 8, alignItems: 'center' }}>
                    <div style={{
                        width: 40, height: 40,
                        borderRadius: 8,
                        background: hasTexture ? `url(${resolveUrl(material.map!)}) center/cover` : color,
                        border: '1px solid #e5e7eb',
                        flexShrink: 0,
                    }} />
                    <span style={{ fontSize: 11, color: '#9ca3af' }}>
                        {hasTexture ? 'Textured' : 'Solid color'}
                    </span>
                </div>
            )}
        </div>
    );
});

CurrentTextureIndicator.displayName = 'CurrentTextureIndicator';

function resolveUrl(url: string): string {
    if (!url || url.startsWith('http') || url.startsWith('blob:') || url.startsWith('data:')) return url;
    const base = import.meta.env.VITE_BLOB_BASE_URL || '';
    const key = import.meta.env.VITE_BLOB_KEY || '';
    const b = base.endsWith('/') ? base : `${base}/`;
    const r = url.startsWith('/') ? url.substring(1) : url;
    return `${b}${r}${key}`;
}
