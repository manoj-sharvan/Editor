import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Line } from '../../../core/models/Line';
import type { Area, CustomShape } from '../../../core/models/Area';
import type { EditorMode } from '../shared/editorTypes';
import { formatDimension, parseDimension } from '../../../core/utils/units';
import type { Unit } from '../../../core/utils/units';
import type { Vertex } from '../../../core/models/Vertex';
import { computeJoins } from '../../../core/geometry/wallGeometry';
import { ItemPropertiesSection } from '../../ui/right-panel/components/ItemPropertiesSection';
import { HolePropertiesSection } from '../../ui/right-panel/components/HolePropertiesSection';
import { lt as ltTheme } from '../../ui/right-panel/theme';
import { getSharedStyles } from '../../ui/right-panel/SharedStyles';
import { useSceneStore } from '../../../store/sceneStore';
import { Trash2 } from 'lucide-react';

interface MaterialEditorRightPanelProps {
    element?: Line;
    area?: Area;
    vertices: Record<string, Vertex>;
    unit: Unit;
    side: 'inner' | 'outer';
    repeatX: number;
    repeatY: number;
    onRepeatXChange: (val: number) => void;
    onRepeatYChange: (val: number) => void;
    onReset: () => void;
    onFinish: () => void;
    allLines: Record<string, Line>;
    editorMode?: EditorMode;
    /** Currently-selected custom shape (used to show per-shape texture repeat). */
    selectedShape?: CustomShape | null;
    /** Callback to update the selected shape's per-shape texture repeat. */
    onShapeRepeatChange?: (repeatX: number, repeatY: number) => void;
    wallTopOffsets?: { left: number; center: number; right: number };
    wallHeight?: number;
    onWallTopOffsetChange?: (key: 'left' | 'center' | 'right', value: number) => void;
    /** When set, render the item properties section for this item (wall-decor item selected on canvas). */
    selectedItemId?: string;
    /** When set, render the hole properties section for this hole (door/window/opening selected on canvas). */
    selectedHoleId?: string;
    /** Called after the user deletes the selected wall-decor item. */
    onItemDeleted?: () => void;
    /** Called after the user deletes the selected hole. */
    onHoleDeleted?: () => void;
}

export const MaterialEditorRightPanel: React.FC<MaterialEditorRightPanelProps> = React.memo(({
    element,
    area,
    vertices,
    unit,
    side,
    repeatX,
    repeatY,
    onRepeatXChange,
    onRepeatYChange,
    onReset,
    onFinish,
    allLines,
    editorMode = 'wall',
    selectedShape = null,
    onShapeRepeatChange,
    wallTopOffsets,
    wallHeight,
    onWallTopOffsetChange,
    selectedItemId,
    selectedHoleId,
    onItemDeleted,
    onHoleDeleted,
}) => {
    const isFloor = editorMode === 'floor' || editorMode === 'ceiling' || editorMode === 'external_area';
    // When a custom shape is selected (any kind), show its per-shape texture repeat.
    const hasShapeSelected = Boolean(selectedShape);

    // ── Wall info ──
    const widthLabel = useMemo(() => {
        if (isFloor || !element) return '—';
        const va = vertices[element.vertices[0]];
        const vb = vertices[element.vertices[1]];
        if (!va || !vb) return '—';
        const dx = vb.x - va.x;
        const dy = vb.y - va.y;
        const centerWidth = Math.sqrt(dx * dx + dy * dy);

        const joins = computeJoins(allLines, vertices);
        const elementJoin = joins.get(element.id);
        if (!elementJoin) return formatDimension(centerWidth, unit);

        if (side === 'inner') {
            const rdx = elementJoin.end.right.x - elementJoin.start.right.x;
            const rdy = elementJoin.end.right.y - elementJoin.start.right.y;
            return formatDimension(Math.sqrt(rdx * rdx + rdy * rdy), unit);
        } else {
            const ldx = elementJoin.end.left.x - elementJoin.start.left.x;
            const ldy = elementJoin.end.left.y - elementJoin.start.left.y;
            return formatDimension(Math.sqrt(ldx * ldx + ldy * ldy), unit);
        }
    }, [isFloor, element, vertices, unit, side, allLines]);

    const heightLabel = useMemo(
        () => (!isFloor && element ? formatDimension(element.properties.height.length, unit) : '—'),
        [isFloor, element, unit],
    );

    const thicknessLabel = useMemo(
        () => (!isFloor && element ? formatDimension(element.properties.thickness.length, unit) : '—'),
        [isFloor, element, unit],
    );

    // ── Floor info ──
    const floorAreaLabel = useMemo(() => {
        if (!isFloor || !area) return '—';
        // Shoelace formula for polygon area
        const pts: { x: number; y: number }[] = [];
        for (const vid of area.vertices) {
            const v = vertices[vid];
            if (v) pts.push({ x: v.x, y: v.y });
        }
        if (pts.length < 3) return '—';
        let sum = 0;
        for (let i = 0; i < pts.length; i++) {
            const j = (i + 1) % pts.length;
            sum += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
        }
        const areaMm2 = Math.abs(sum) / 2;
        // Convert mm² to appropriate unit
        if (unit === 'ft') {
            const sqFt = areaMm2 / (304.8 * 304.8);
            return `${sqFt.toFixed(1)} sq ft`;
        } else if (unit === 'm') {
            const sqM = areaMm2 / (1000 * 1000);
            return `${sqM.toFixed(2)} sq m`;
        } else if (unit === 'cm') {
            const sqCm = areaMm2 / (10 * 10);
            return `${sqCm.toFixed(1)} sq cm`;
        } else if (unit === 'inch') {
            const sqIn = areaMm2 / (25.4 * 25.4);
            return `${sqIn.toFixed(1)} sq in`;
        }
        return `${areaMm2.toFixed(0)} sq mm`;
    }, [isFloor, area, vertices, unit]);

    const floorPerimeterLabel = useMemo(() => {
        if (!isFloor || !area) return '—';
        const pts: { x: number; y: number }[] = [];
        for (const vid of area.vertices) {
            const v = vertices[vid];
            if (v) pts.push({ x: v.x, y: v.y });
        }
        if (pts.length < 3) return '—';
        let perimeterMm = 0;
        for (let i = 0; i < pts.length; i++) {
            const j = (i + 1) % pts.length;
            const dx = pts[j].x - pts[i].x;
            const dy = pts[j].y - pts[i].y;
            perimeterMm += Math.sqrt(dx * dx + dy * dy);
        }
        return formatDimension(perimeterMm, unit);
    }, [isFloor, area, vertices, unit]);

    // Per-shape texture repeat: if a custom shape is selected, show its material repeat values.
    const shapeRepeatX = selectedShape?.material?.repeatX ?? repeatX;
    const shapeRepeatY = selectedShape?.material?.repeatY ?? repeatY;
    const activeRepeatXLabel = useMemo(
        () => formatDimension(hasShapeSelected ? shapeRepeatX : repeatX, unit),
        [hasShapeSelected, shapeRepeatX, repeatX, unit],
    );
    const activeRepeatYLabel = useMemo(
        () => formatDimension(hasShapeSelected ? shapeRepeatY : repeatY, unit),
        [hasShapeSelected, shapeRepeatY, repeatY, unit],
    );

    // Local editing state
    const [editingWidth, setEditingWidth] = useState(false);
    const [editingDepth, setEditingDepth] = useState(false);
    const [widthDraft, setWidthDraft] = useState('');
    const [depthDraft, setDepthDraft] = useState('');
    const [wallTopDraft, setWallTopDraft] = useState<{ left: string; center: string; right: string }>({
        left: '0', center: '0', right: '0',
    });
    const [editingWallTop, setEditingWallTop] = useState<{ left: boolean; center: boolean; right: boolean }>({
        left: false,
        center: false,
        right: false,
    });

    useEffect(() => {
        if (!wallTopOffsets) return;
        // Stored values are the height at each point; allow values above wall height
        setWallTopDraft(prev => ({
            left: editingWallTop.left ? prev.left : formatDimension(Math.max(0, wallTopOffsets.left), unit),
            center: editingWallTop.center ? prev.center : formatDimension(Math.max(0, wallTopOffsets.center), unit),
            right: editingWallTop.right ? prev.right : formatDimension(Math.max(0, wallTopOffsets.right), unit),
        }));
    }, [wallTopOffsets, wallHeight, editingWallTop, unit]);

    const commitWidth = useCallback(() => {
        setEditingWidth(false);
        const mm = parseDimension(widthDraft, unit);
        if (!Number.isFinite(mm) || mm <= 0) return;
        if (hasShapeSelected && onShapeRepeatChange) {
            onShapeRepeatChange(mm, shapeRepeatY);
        } else {
            onRepeatXChange(mm);
        }
    }, [widthDraft, unit, hasShapeSelected, shapeRepeatY, onShapeRepeatChange, onRepeatXChange]);

    const commitDepth = useCallback(() => {
        setEditingDepth(false);
        const mm = parseDimension(depthDraft, unit);
        if (!Number.isFinite(mm) || mm <= 0) return;
        if (hasShapeSelected && onShapeRepeatChange) {
            onShapeRepeatChange(shapeRepeatX, mm);
        } else {
            onRepeatYChange(mm);
        }
    }, [depthDraft, unit, hasShapeSelected, shapeRepeatX, onShapeRepeatChange, onRepeatYChange]);

    const handleWidthFocus = useCallback(() => {
        setEditingWidth(true);
        setWidthDraft(activeRepeatXLabel);
    }, [activeRepeatXLabel]);

    const handleDepthFocus = useCallback(() => {
        setEditingDepth(true);
        setDepthDraft(activeRepeatYLabel);
    }, [activeRepeatYLabel]);

    const handleWidthKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') commitWidth();
    }, [commitWidth]);

    const handleDepthKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') commitDepth();
    }, [commitDepth]);

    const commitWallTop = useCallback((key: 'left' | 'center' | 'right') => {
        if (!onWallTopOffsetChange || !wallTopOffsets) return;
        const raw = wallTopDraft[key].trim();
        const parsed = parseDimension(raw, unit);
        //const h = wallHeight ?? 0;
        if (!Number.isFinite(parsed)) {
            setWallTopDraft(prev => ({ ...prev, [key]: formatDimension(Math.max(0, wallTopOffsets[key]), unit) }));
            setEditingWallTop(prev => ({ ...prev, [key]: false }));
            return;
        }
        // Stored value IS the height at the point; allow values above wall height
        const next = Math.max(0, parsed);
        onWallTopOffsetChange(key, next);
        setWallTopDraft(prev => ({ ...prev, [key]: formatDimension(next, unit) }));
        setEditingWallTop(prev => ({ ...prev, [key]: false }));
    }, [onWallTopOffsetChange, wallTopOffsets, wallTopDraft, wallHeight, unit]);

    const handleWallTopFocus = useCallback((key: 'left' | 'center' | 'right') => {
        const current = wallTopOffsets?.[key] ?? 0;
        //const h = wallHeight ?? 0;
        setEditingWallTop(prev => ({ ...prev, [key]: true }));
        setWallTopDraft(prev => ({ ...prev, [key]: formatDimension(Math.max(0, current), unit) }));
    }, [wallTopOffsets, wallHeight, unit]);

    const handleWallTopChange = useCallback((key: 'left' | 'center' | 'right', value: string) => {
        setWallTopDraft(prev => ({ ...prev, [key]: value }));
    }, []);

    return (
        <div style={panelStyle}>
            {/* Header */}
            <div style={headerStyle}>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#1f2937' }}>
                    {selectedHoleId ? 'Hole Properties' : selectedItemId ? 'Item Properties' : 'Properties'}
                </div>
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>
                    {selectedHoleId
                        ? 'Adjust door / window properties'
                        : selectedItemId
                            ? 'Adjust wall-decor properties'
                            : isFloor ? 'Adjust floor properties' : 'Adjust surface properties'}
                </div>
            </div>

            {/* Scrollable content */}
            <div style={scrollAreaStyle}>
            {selectedHoleId ? (
                <HolePropsBlock selectedId={selectedHoleId} unit={unit} onHoleDeleted={onHoleDeleted} />
            ) : selectedItemId ? (
                <ItemPropsBlock selectedId={selectedItemId} unit={unit} onItemDeleted={onItemDeleted} />
            ) : (
                <>
                {/* Element info */}
                <div style={sectionStyle}>
                    {isFloor ? (
                        <>
                            <InfoRow label="Area" value={floorAreaLabel} />
                            <InfoRow label="Perimeter" value={floorPerimeterLabel} />
                            <InfoRow label="Room" value={area?.properties.label || '—'} />
                        </>
                    ) : (
                        <>
                            <InfoRow label="Width" value={widthLabel} />
                            <InfoRow label="Height" value={heightLabel} />
                            <InfoRow label="Thickness" value={thicknessLabel} />
                            <InfoRow label="Surface" value={side === 'inner' ? 'Inner' : 'Outer'} />
                        </>
                    )}
                </div>

                {/* Texture Repeat — Width & Depth (per-shape when a custom shape is selected) */}
                <div style={sectionStyle}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#1f2937', marginBottom: 12 }}>
                        {hasShapeSelected ? 'Texture Repeat (Shape)' : 'Texture Repeat'}
                    </div>
                    <div style={{ marginBottom: 12 }}>
                        <span style={{ ...labelStyle, display: 'block', marginBottom: 4 }}>Width</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input
                                type="text"
                                value={editingWidth ? widthDraft : activeRepeatXLabel}
                                onChange={e => setWidthDraft(e.target.value)}
                                onFocus={handleWidthFocus}
                                onBlur={commitWidth}
                                onKeyDown={handleWidthKeyDown}
                                style={inputStyle}
                            />
                            <span style={unitLabelStyle}>{unit}</span>
                        </div>
                    </div>
                    <div>
                        <span style={{ ...labelStyle, display: 'block', marginBottom: 4 }}>Depth</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input
                                type="text"
                                value={editingDepth ? depthDraft : activeRepeatYLabel}
                                onChange={e => setDepthDraft(e.target.value)}
                                onFocus={handleDepthFocus}
                                onBlur={commitDepth}
                                onKeyDown={handleDepthKeyDown}
                                style={inputStyle}
                            />
                            <span style={unitLabelStyle}>{unit}</span>
                        </div>
                    </div>
                </div>

                {!isFloor && wallTopOffsets && onWallTopOffsetChange && (
                    <div style={sectionStyle}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#1f2937', marginBottom: 12 }}>
                            Wall Top Custom Height
                        </div>
                        {(['left', 'center', 'right'] as const).map((key) => (
                            <div key={key} style={{ marginBottom: key === 'right' ? 0 : 10 }}>
                                <span style={{ ...labelStyle, display: 'block', marginBottom: 4, textTransform: 'capitalize' }}>
                                    {key}
                                </span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <input
                                    type="text"
                                    value={wallTopDraft[key]}
                                    onFocus={() => handleWallTopFocus(key)}
                                    onChange={(e) => handleWallTopChange(key, e.target.value)}
                                    onBlur={() => commitWallTop(key)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') commitWallTop(key);
                                    }}
                                    style={inputStyle}
                                />
                                <span style={unitLabelStyle}>{unit}</span>
                            </div>
                        </div>
                    ))}
                </div>
            )}
                </>
            )}

            </div>

            {/* Action buttons (floating footer) */}
            <div style={footerStyle}>
                <button onClick={onReset} style={resetBtnStyle}>Reset</button>
                <button onClick={onFinish} style={finishBtnStyle}>Finish</button>
            </div>
        </div>
    );
});

MaterialEditorRightPanel.displayName = 'MaterialEditorRightPanel';

const ItemPropsBlock: React.FC<{ selectedId: string; unit: Unit; onItemDeleted?: () => void }> = React.memo(({ selectedId, unit, onItemDeleted }) => {
    const styles = useMemo(() => getSharedStyles(ltTheme), []);
    const deleteItem = useSceneStore(s => s.deleteItem);
    const handleDelete = useCallback(() => {
        deleteItem(selectedId);
        onItemDeleted?.();
    }, [deleteItem, selectedId, onItemDeleted]);
    return (
        <div style={sectionStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <span style={{
                    fontSize: 10, color: '#6b7280', fontFamily: 'monospace',
                    background: '#f3f4f6', padding: '2px 6px', borderRadius: 4,
                    border: '1px solid #e5e7eb',
                }}>
                    ID: {selectedId.slice(0, 8)}
                </span>
                <button
                    onClick={handleDelete}
                    style={{
                        background: '#FEF2F2', color: '#EF4444', border: '1px solid #FECACA',
                        padding: '4px 8px', borderRadius: 6, fontSize: 10, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600,
                    }}
                >
                    <Trash2 size={10} /> Delete
                </button>
            </div>
            <ItemPropertiesSection
                selectedId={selectedId}
                t={ltTheme}
                rowStyle={styles.rowStyle}
                labelStyle={styles.labelStyle}
                inputWrapperStyle={styles.inputWrapperStyle}
                rangeInputStyle={styles.rangeInputStyle}
                valInputStyle={styles.valInputStyle}
                unitLabelStyle={styles.unitLabelStyle}
                unit={unit}
            />
        </div>
    );
});
ItemPropsBlock.displayName = 'ItemPropsBlock';

const HolePropsBlock: React.FC<{ selectedId: string; unit: Unit; onHoleDeleted?: () => void }> = React.memo(({ selectedId, unit, onHoleDeleted }) => {
    const styles = useMemo(() => getSharedStyles(ltTheme), []);
    const hole = useSceneStore(s => s.activeLayer.holes[selectedId]);
    const deleteHole = useSceneStore(s => s.deleteHole);
    const handleDelete = useCallback(() => {
        if (!hole) return;
        deleteHole(hole.line, selectedId);
        onHoleDeleted?.();
    }, [deleteHole, selectedId, hole, onHoleDeleted]);
    if (!hole) return null;
    return (
        <div style={sectionStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <span style={{
                    fontSize: 10, color: '#6b7280', fontFamily: 'monospace',
                    background: '#f3f4f6', padding: '2px 6px', borderRadius: 4,
                    border: '1px solid #e5e7eb',
                }}>
                    ID: {selectedId.slice(0, 8)}
                </span>
                <button
                    onClick={handleDelete}
                    style={{
                        background: '#FEF2F2', color: '#EF4444', border: '1px solid #FECACA',
                        padding: '4px 8px', borderRadius: 6, fontSize: 10, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600,
                    }}
                >
                    <Trash2 size={10} /> Delete
                </button>
            </div>
            <HolePropertiesSection
                selectedId={selectedId}
                t={ltTheme}
                rowStyle={styles.rowStyle}
                labelStyle={styles.labelStyle}
                inputWrapperStyle={styles.inputWrapperStyle}
                rangeInputStyle={styles.rangeInputStyle}
                valInputStyle={styles.valInputStyle}
                unitLabelStyle={styles.unitLabelStyle}
                unit={unit}
            />
        </div>
    );
});
HolePropsBlock.displayName = 'HolePropsBlock';

const InfoRow: React.FC<{ label: string; value: string }> = React.memo(({ label, value }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span style={labelStyle}>{label}</span>
        <span style={{ fontSize: 12, color: '#1f2937', fontWeight: 500 }}>{value}</span>
    </div>
));

InfoRow.displayName = 'InfoRow';

/* ── Styles ── */

const panelStyle: React.CSSProperties = {
    width: 300,
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    background: '#FFFFFF',
    boxShadow: '-10px 0 50px -15px rgba(0,0,0,0.15)',
    zIndex: 100,
    flexShrink: 0,
    overflow: 'hidden',
    fontFamily: "'Nunito', sans-serif",
};

const headerStyle: React.CSSProperties = {
    padding: '16px 16px 12px',
    flexShrink: 0,
};

const scrollAreaStyle: React.CSSProperties = {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
};

const sectionStyle: React.CSSProperties = {
    padding: '12px 16px',
    borderTop: '1px solid #f3f4f6',
};

const labelStyle: React.CSSProperties = {
    fontSize: 12,
    color: '#6b7280',
    fontWeight: 500,
};

const inputStyle: React.CSSProperties = {
    flex: 1,
    padding: '8px 10px',
    fontSize: 13,
    border: '1px solid #d1d5db',
    borderRadius: 6,
    outline: 'none',
    color: '#1f2937',
    fontFamily: "'Nunito', sans-serif",
    background: '#f9fafb',
};

const unitLabelStyle: React.CSSProperties = {
    fontSize: 12,
    color: '#6b7280',
    fontWeight: 600,
    minWidth: 24,
};

const footerStyle: React.CSSProperties = {
    display: 'flex',
    gap: 12,
    padding: '16px',
    borderTop: '1px solid #e5e7eb',
    background: '#FFFFFF',
    boxShadow: '0 -6px 16px -8px rgba(0,0,0,0.12)',
    flexShrink: 0,
};

const resetBtnStyle: React.CSSProperties = {
    flex: 1,
    padding: '10px 16px',
    fontSize: 13,
    fontWeight: 500,
    background: '#fff',
    border: '1px solid #d1d5db',
    borderRadius: 8,
    color: '#374151',
    cursor: 'pointer',
};

const finishBtnStyle: React.CSSProperties = {
    flex: 1,
    padding: '10px 16px',
    fontSize: 13,
    fontWeight: 600,
    background: '#29B0A1',
    border: 'none',
    borderRadius: 8,
    color: '#fff',
    cursor: 'pointer',
};
