import React, { useCallback, useMemo } from 'react';
import type { Line } from '../../../core/models/Line';
import { formatDimension, toDisplay } from '../../../core/utils/units';
import type { Unit } from '../../../core/utils/units';
import type { Vertex } from '../../../core/models/Vertex';
import { computeJoins } from '../../../core/geometry/wallGeometry';

interface MaterialEditorRightPanelProps {
    wall: Line;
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
    wall,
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
        const va = vertices[wall.vertices[0]];
        const vb = vertices[wall.vertices[1]];
        if (!va || !vb) return '—';
        const dx = vb.x - va.x;
        const dy = vb.y - va.y;
        const centerWidth = Math.sqrt(dx * dx + dy * dy);

        const joins = computeJoins(allLines, vertices);
        const wallJoin = joins.get(wall.id);
        if (!wallJoin) return formatDimension(centerWidth, unit);

        if (side === 'inner') {
            // inner_properties = right side
            const rdx = wallJoin.end.right.x - wallJoin.start.right.x;
            const rdy = wallJoin.end.right.y - wallJoin.start.right.y;
            return formatDimension(Math.sqrt(rdx * rdx + rdy * rdy), unit);
        } else {
            // outer_properties = left side
            const ldx = wallJoin.end.left.x - wallJoin.start.left.x;
            const ldy = wallJoin.end.left.y - wallJoin.start.left.y;
            return formatDimension(Math.sqrt(ldx * ldx + ldy * ldy), unit);
        }
    }, [wall.id, wall.vertices, vertices, unit, side, allLines]);

    const heightLabel = useMemo(
        () => formatDimension(wall.properties.height.length, unit),
        [wall.properties.height.length, unit],
    );

    const thicknessLabel = useMemo(
        () => formatDimension(wall.properties.thickness.length, unit),
        [wall.properties.thickness.length, unit],
    );

    const handleWidthChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const val = Number(e.target.value);
        if (Number.isFinite(val) && val > 0) onRepeatXChange(val);
    }, [onRepeatXChange]);

    const handleDepthChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const val = Number(e.target.value);
        if (Number.isFinite(val) && val > 0) onRepeatYChange(val);
    }, [onRepeatYChange]);

    // Convert internal mm values to display unit for the inputs
    const displayRepeatX = toDisplay(repeatX, unit);
    const displayRepeatY = toDisplay(repeatY, unit);

    const unitLabel = unit === 'inch' ? 'in' : unit === 'ft' ? 'ft' : unit;

    return (
        <div style={panelStyle}>
            {/* Header */}
            <div style={headerStyle}>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#1f2937' }}>Properties</div>
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>Adjust wall properties</div>
            </div>

            {/* Wall info */}
            <div style={sectionStyle}>
                <InfoRow label="Width" value={widthLabel} />
                <InfoRow label="Height" value={heightLabel} />
                <InfoRow label="Thickness" value={thicknessLabel} />
                <InfoRow label="Surface" value={side === 'inner' ? 'Side 1 (Inner)' : 'Side 2 (Outer)'} />
            </div>

            {/* Texture Repeat — Width & Depth */}
            <div style={sectionStyle}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#1f2937', marginBottom: 12 }}>Texture Repeat</div>
                <div style={{ marginBottom: 12 }}>
                    <span style={{ ...labelStyle, display: 'block', marginBottom: 4 }}>Width</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                            type="number"
                            value={parseFloat(displayRepeatX.toFixed(2))}
                            onChange={handleWidthChange}
                            min={0.01}
                            step={unit === 'm' ? 0.01 : unit === 'cm' ? 0.1 : 1}
                            style={inputStyle}
                        />
                        <span style={unitLabelStyle}>{unitLabel}</span>
                    </div>
                </div>
                <div>
                    <span style={{ ...labelStyle, display: 'block', marginBottom: 4 }}>Depth</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                            type="number"
                            value={parseFloat(displayRepeatY.toFixed(2))}
                            onChange={handleDepthChange}
                            min={0.01}
                            step={unit === 'm' ? 0.01 : unit === 'cm' ? 0.1 : 1}
                            style={inputStyle}
                        />
                        <span style={unitLabelStyle}>{unitLabel}</span>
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
