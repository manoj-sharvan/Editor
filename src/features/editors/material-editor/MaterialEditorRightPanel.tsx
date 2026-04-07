import React, { useCallback, useMemo, useState } from 'react';
import type { Line } from '../../../core/models/Line';
import { formatDimension, parseDimension } from '../../../core/utils/units';
import type { Unit } from '../../../core/utils/units';
import type { Vertex } from '../../../core/models/Vertex';
import { computeJoins } from '../../../core/geometry/wallGeometry';

interface MaterialEditorRightPanelProps {
    element: Line;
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
}

export const MaterialEditorRightPanel: React.FC<MaterialEditorRightPanelProps> = React.memo(({
    element,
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
}) => {
    // Compute face width using miter joins (matching canvas)
    const widthLabel = useMemo(() => {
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
    }, [element.id, element.vertices, vertices, unit, side, allLines]);

    const heightLabel = useMemo(
        () => formatDimension(element.properties.height.length, unit),
        [element.properties.height.length, unit],
    );

    const thicknessLabel = useMemo(
        () => formatDimension(element.properties.thickness.length, unit),
        [element.properties.thickness.length, unit],
    );

    // Display repeatX/Y using same format as wall dimensions (e.g. 48' 0" for ft)
    const repeatXLabel = useMemo(() => formatDimension(repeatX, unit), [repeatX, unit]);
    const repeatYLabel = useMemo(() => formatDimension(repeatY, unit), [repeatY, unit]);

    // Local editing state — text inputs with formatted display
    const [editingWidth, setEditingWidth] = useState(false);
    const [editingDepth, setEditingDepth] = useState(false);
    const [widthDraft, setWidthDraft] = useState('');
    const [depthDraft, setDepthDraft] = useState('');

    const commitWidth = useCallback(() => {
        setEditingWidth(false);
        const mm = parseDimension(widthDraft, unit);
        if (Number.isFinite(mm) && mm > 0) onRepeatXChange(mm);
    }, [widthDraft, unit, onRepeatXChange]);

    const commitDepth = useCallback(() => {
        setEditingDepth(false);
        const mm = parseDimension(depthDraft, unit);
        if (Number.isFinite(mm) && mm > 0) onRepeatYChange(mm);
    }, [depthDraft, unit, onRepeatYChange]);

    const handleWidthFocus = useCallback(() => {
        setEditingWidth(true);
        setWidthDraft(repeatXLabel);
    }, [repeatXLabel]);

    const handleDepthFocus = useCallback(() => {
        setEditingDepth(true);
        setDepthDraft(repeatYLabel);
    }, [repeatYLabel]);

    const handleWidthKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') commitWidth();
    }, [commitWidth]);

    const handleDepthKeyDown = useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') commitDepth();
    }, [commitDepth]);

    return (
        <div style={panelStyle}>
            {/* Header */}
            <div style={headerStyle}>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#1f2937' }}>Properties</div>
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>Adjust surface properties</div>
            </div>

            {/* Element info */}
            <div style={sectionStyle}>
                <InfoRow label="Width" value={widthLabel} />
                <InfoRow label="Height" value={heightLabel} />
                <InfoRow label="Thickness" value={thicknessLabel} />
                <InfoRow label="Surface" value={side === 'inner' ? 'Inner' : 'Outer'} />
            </div>

            {/* Texture Repeat — Width & Depth */}
            <div style={sectionStyle}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#1f2937', marginBottom: 12 }}>Texture Repeat</div>
                <div style={{ marginBottom: 12 }}>
                    <span style={{ ...labelStyle, display: 'block', marginBottom: 4 }}>Width</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                            type="text"
                            value={editingWidth ? widthDraft : repeatXLabel}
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
                            value={editingDepth ? depthDraft : repeatYLabel}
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

            {/* Spacer */}
            <div style={{ flex: 1 }} />

            {/* Action buttons */}
            <div style={footerStyle}>
                <button onClick={onReset} style={resetBtnStyle}>Reset</button>
                <button onClick={onFinish} style={finishBtnStyle}>Finish</button>
            </div>
        </div>
    );
});

MaterialEditorRightPanel.displayName = 'MaterialEditorRightPanel';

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
