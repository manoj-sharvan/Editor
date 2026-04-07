import React, { useCallback, useMemo } from 'react';
import type { Line, LineMaterial } from '../../../core/models/Line';
import { formatDimension } from '../../../core/utils/units';
import type { Unit } from '../../../core/utils/units';
import type { Vertex } from '../../../core/models/Vertex';
import { computeJoins } from '../../../core/geometry/wallGeometry';

interface WallEditorRightPanelProps {
    wall: Line;
    vertices: Record<string, Vertex>;
    unit: Unit;
    side: 'inner' | 'outer';
    textureScale: number;
    onTextureScaleChange: (val: number) => void;
    onReset: () => void;
    onFinish: () => void;
    allLines: Record<string, Line>;
}

export const WallEditorRightPanel: React.FC<WallEditorRightPanelProps> = React.memo(({
    wall,
    vertices,
    unit,
    side,
    textureScale,
    onTextureScaleChange,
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

    const handleScaleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        onTextureScaleChange(Number(e.target.value));
    }, [onTextureScaleChange]);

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

            {/* Texture Scale slider */}
            <div style={sectionStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={labelStyle}>Texture Scale</span>
                    <span style={valStyle}>{textureScale}%</span>
                </div>
                <input
                    type="range"
                    min={10}
                    max={200}
                    step={5}
                    value={textureScale}
                    onChange={handleScaleChange}
                    style={{ width: '100%', accentColor: '#29B0A1', height: 4 }}
                />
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

WallEditorRightPanel.displayName = 'WallEditorRightPanel';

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

const valStyle: React.CSSProperties = {
    fontSize: 12,
    color: '#29B0A1',
    fontWeight: 600,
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
