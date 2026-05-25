import React, { useCallback } from 'react';
import { Close } from '@mui/icons-material';
import type { PavingConfig, PavingPattern, PavingGapMode, PavingGapColorMode } from '../../../core/models/Area';

interface PavingPanelProps {
    config: PavingConfig;
    onChange: (next: PavingConfig) => void;
    onClose: () => void;
}

const PAVING_OPTIONS: { value: PavingPattern; label: string }[] = [
    { value: 'none', label: 'None' },
    { value: 'grid', label: 'Grid' },
    { value: 'brickwork', label: 'Brickwork' },
    { value: 'stagger', label: 'Stagger...' },
    { value: 'herringbone', label: 'Herring...' },
    { value: 'chevron', label: 'Chevron' },
];

export const PavingPanel: React.FC<PavingPanelProps> = React.memo(({ config, onChange, onClose }) => {
    const pattern = config.pattern ?? 'none';
    const gapMode: PavingGapMode = config.gapMode ?? 'false';
    const gapMm = config.gapMm ?? 0;
    const gapColorMode: PavingGapColorMode = config.gapColorMode ?? 'custom';
    const gapColor = config.gapColor ?? '#C71616';

    const setPattern = useCallback((p: PavingPattern) => onChange({ ...config, pattern: p }), [config, onChange]);
    const setGapMode = useCallback((m: PavingGapMode) => onChange({ ...config, gapMode: m }), [config, onChange]);
    const setGapMm = useCallback((v: number) => onChange({ ...config, gapMm: Math.max(0, v) }), [config, onChange]);
    const setGapColorMode = useCallback((m: PavingGapColorMode) => onChange({ ...config, gapColorMode: m }), [config, onChange]);
    const setGapColor = useCallback((c: string) => onChange({ ...config, gapColor: c }), [config, onChange]);

    return (
        <div style={panelStyle}>
            <div style={headerStyle}>
                <div style={titleStyle}>Area settings</div>
                <button onClick={onClose} style={closeBtnStyle} aria-label="Close">
                    <Close style={{ fontSize: 18 }} />
                </button>
            </div>

            <div style={contentStyle}>
                {/* Pattern thumbnails */}
                <div style={patternGridStyle}>
                    {PAVING_OPTIONS.map(opt => (
                        <button
                            key={opt.value}
                            onClick={() => setPattern(opt.value)}
                            style={{
                                ...patternItemStyle,
                                borderColor: pattern === opt.value ? '#29B0A1' : '#E5E7EB',
                                boxShadow: pattern === opt.value ? '0 0 0 2px rgba(41,176,161,0.25)' : 'none',
                            }}
                            title={opt.label}
                            aria-pressed={pattern === opt.value}
                        >
                            <div style={patternThumbStyle}>
                                <PatternThumb pattern={opt.value} />
                            </div>
                            <div style={patternLabelStyle}>{opt.label}</div>
                        </button>
                    ))}
                </div>

                {/* Gap section */}
                <div style={sectionStyle}>
                    <div style={sectionTitleStyle}><span style={sectionBarStyle} />Gap</div>

                    <select
                        value={gapMode}
                        onChange={e => setGapMode(e.target.value as PavingGapMode)}
                        style={selectStyle}
                    >
                        <option value="real">True gap</option>
                        <option value="false">False gap</option>
                    </select>

                    <div style={{ ...rowStyle, marginTop: 12 }}>
                        <div style={fieldLabelStyle}>Gap</div>
                    </div>
                    <div style={sliderRowStyle}>
                        <input
                            type="range"
                            min={0}
                            max={50}
                            step={0.5}
                            value={gapMm}
                            onChange={e => setGapMm(Number(e.target.value))}
                            style={sliderStyle}
                        />
                        <div style={numberWrapStyle}>
                            <input
                                type="number"
                                value={gapMm}
                                min={0}
                                step={0.5}
                                onChange={e => setGapMm(Number(e.target.value))}
                                style={numberInputStyle}
                            />
                            <span style={unitStyle}>mm</span>
                        </div>
                    </div>

                    <div style={{ ...rowStyle, marginTop: 14, gap: 18 }}>
                        <label style={radioLabelStyle}>
                            <input
                                type="radio"
                                checked={gapColorMode === 'custom'}
                                onChange={() => setGapColorMode('custom')}
                                style={radioStyle}
                            />
                            <span>CustomColor</span>
                        </label>
                    </div>

                    {gapColorMode === 'custom' && (
                        <div style={{ ...rowStyle, marginTop: 10, gap: 12, alignItems: 'center' }}>
                            <label style={{ position: 'relative', cursor: 'pointer' }}>
                                <input
                                    type="color"
                                    value={gapColor}
                                    onChange={e => setGapColor(e.target.value)}
                                    style={swatchInputStyle}
                                />
                                <div style={{ ...swatchStyle, background: gapColor }} />
                            </label>
                            <div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: '#1E293B' }}>Custom</div>
                                <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>{gapColor.toUpperCase()}</div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
});
PavingPanel.displayName = 'PavingPanel';

const PatternThumb: React.FC<{ pattern: PavingPattern }> = ({ pattern }) => {
    const stroke = '#1E293B';
    const sw = 1;
    switch (pattern) {
        case 'none':
            return (
                <svg viewBox="0 0 48 32" width="100%" height="100%">
                    <rect x="0" y="0" width="48" height="32" fill="#F8FAFC" />
                    <line x1="4" y1="28" x2="44" y2="4" stroke="#94A3B8" strokeWidth={1.5} />
                </svg>
            );
        case 'grid':
            return (
                <svg viewBox="0 0 48 32" width="100%" height="100%">
                    <rect x="0" y="0" width="48" height="32" fill="#F8FAFC" />
                    {[8, 16, 24, 32, 40].map(x => <line key={`v${x}`} x1={x} y1="0" x2={x} y2="32" stroke={stroke} strokeWidth={sw} />)}
                    {[8, 16, 24].map(y => <line key={`h${y}`} x1="0" y1={y} x2="48" y2={y} stroke={stroke} strokeWidth={sw} />)}
                </svg>
            );
        case 'brickwork':
            return (
                <svg viewBox="0 0 48 32" width="100%" height="100%">
                    <rect x="0" y="0" width="48" height="32" fill="#F8FAFC" />
                    {[8, 16, 24].map(y => <line key={`h${y}`} x1="0" y1={y} x2="48" y2={y} stroke={stroke} strokeWidth={sw} />)}
                    {[12, 28, 44].map(x => <line key={`r1-${x}`} x1={x} y1="0" x2={x} y2="8" stroke={stroke} strokeWidth={sw} />)}
                    {[4, 20, 36].map(x => <line key={`r2-${x}`} x1={x} y1="8" x2={x} y2="16" stroke={stroke} strokeWidth={sw} />)}
                    {[12, 28, 44].map(x => <line key={`r3-${x}`} x1={x} y1="16" x2={x} y2="24" stroke={stroke} strokeWidth={sw} />)}
                    {[4, 20, 36].map(x => <line key={`r4-${x}`} x1={x} y1="24" x2={x} y2="32" stroke={stroke} strokeWidth={sw} />)}
                </svg>
            );
        case 'stagger':
            return (
                <svg viewBox="0 0 48 32" width="100%" height="100%">
                    <rect x="0" y="0" width="48" height="32" fill="#F8FAFC" />
                    {[8, 16, 24].map(y => <line key={`h${y}`} x1="0" y1={y} x2="48" y2={y} stroke={stroke} strokeWidth={sw} />)}
                    {[16, 32].map(x => <line key={`r1-${x}`} x1={x} y1="0" x2={x} y2="8" stroke={stroke} strokeWidth={sw} />)}
                    {[8, 24, 40].map(x => <line key={`r2-${x}`} x1={x} y1="8" x2={x} y2="16" stroke={stroke} strokeWidth={sw} />)}
                    {[16, 32].map(x => <line key={`r3-${x}`} x1={x} y1="16" x2={x} y2="24" stroke={stroke} strokeWidth={sw} />)}
                    {[8, 24, 40].map(x => <line key={`r4-${x}`} x1={x} y1="24" x2={x} y2="32" stroke={stroke} strokeWidth={sw} />)}
                </svg>
            );
        case 'herringbone':
            return (
                <svg viewBox="0 0 48 32" width="100%" height="100%">
                    <rect x="0" y="0" width="48" height="32" fill="#F8FAFC" />
                    <g stroke={stroke} strokeWidth={sw} fill="none">
                        <polyline points="0,4 8,12 16,4 24,12 32,4 40,12 48,4" />
                        <polyline points="0,12 8,20 16,12 24,20 32,12 40,20 48,12" />
                        <polyline points="0,20 8,28 16,20 24,28 32,20 40,28 48,20" />
                        <line x1="0" y1="4" x2="0" y2="20" />
                        <line x1="8" y1="12" x2="8" y2="28" />
                        <line x1="16" y1="4" x2="16" y2="20" />
                        <line x1="24" y1="12" x2="24" y2="28" />
                        <line x1="32" y1="4" x2="32" y2="20" />
                        <line x1="40" y1="12" x2="40" y2="28" />
                    </g>
                </svg>
            );
        case 'chevron':
            return (
                <svg viewBox="0 0 48 32" width="100%" height="100%">
                    <rect x="0" y="0" width="48" height="32" fill="#F8FAFC" />
                    <g stroke={stroke} strokeWidth={sw} fill="none">
                        <polyline points="0,12 12,4 24,12 36,4 48,12" />
                        <polyline points="0,20 12,12 24,20 36,12 48,20" />
                        <polyline points="0,28 12,20 24,28 36,20 48,28" />
                        <line x1="12" y1="4" x2="12" y2="20" />
                        <line x1="24" y1="12" x2="24" y2="28" />
                        <line x1="36" y1="4" x2="36" y2="20" />
                    </g>
                </svg>
            );
        default:
            return null;
    }
};

const panelStyle: React.CSSProperties = {
    position: 'absolute',
    top: 16,
    left: 16,
    width: 280,
    maxHeight: 'calc(100% - 32px)',
    background: '#FFFFFF',
    borderRadius: 10,
    boxShadow: '0 10px 30px rgba(0,0,0,0.18)',
    zIndex: 200,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    fontFamily: "'Nunito', sans-serif",
};

const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 14px',
    borderBottom: '1px solid #E5E7EB',
};

const titleStyle: React.CSSProperties = {
    fontWeight: 800,
    fontSize: 15,
    color: '#1E293B',
};

const closeBtnStyle: React.CSSProperties = {
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    color: '#64748B',
    display: 'flex',
    alignItems: 'center',
    padding: 4,
};

const contentStyle: React.CSSProperties = {
    padding: '12px 14px 14px',
    overflowY: 'auto',
};

const patternGridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: 6,
};

const patternItemStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    padding: 3,
    background: '#FFFFFF',
    border: '1px solid #E5E7EB',
    borderRadius: 6,
    cursor: 'pointer',
    transition: 'border-color 0.15s, box-shadow 0.15s',
    fontFamily: "'Nunito', sans-serif",
};

const patternThumbStyle: React.CSSProperties = {
    width: '100%',
    aspectRatio: '3 / 2',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#F8FAFC',
    borderRadius: 4,
    overflow: 'hidden',
};

const patternLabelStyle: React.CSSProperties = {
    fontSize: 10,
    fontWeight: 600,
    color: '#475569',
    textAlign: 'center',
    marginTop: 3,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
};

const sectionStyle: React.CSSProperties = {
    marginTop: 18,
};

const sectionTitleStyle: React.CSSProperties = {
    fontWeight: 700,
    fontSize: 13,
    color: '#1E293B',
    marginBottom: 8,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
};

const sectionBarStyle: React.CSSProperties = {
    display: 'inline-block',
    width: 3,
    height: 14,
    background: '#29B0A1',
    borderRadius: 2,
};

const selectStyle: React.CSSProperties = {
    width: '100%',
    padding: '7px 10px',
    fontSize: 12,
    border: '1px solid #E5E7EB',
    borderRadius: 6,
    background: '#fff',
    color: '#1E293B',
    fontFamily: "'Nunito', sans-serif",
};

const rowStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
};

const fieldLabelStyle: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 600,
    color: '#475569',
};

const sliderRowStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
};

const sliderStyle: React.CSSProperties = {
    flex: 1,
    accentColor: '#29B0A1',
};

const numberWrapStyle: React.CSSProperties = {
    position: 'relative',
    width: 86,
};

const numberInputStyle: React.CSSProperties = {
    width: '100%',
    padding: '6px 26px 6px 8px',
    fontSize: 12,
    border: '1px solid #E5E7EB',
    borderRadius: 6,
    outline: 'none',
    fontFamily: "'Nunito', sans-serif",
    boxSizing: 'border-box',
};

const unitStyle: React.CSSProperties = {
    position: 'absolute',
    right: 8,
    top: '50%',
    transform: 'translateY(-50%)',
    fontSize: 11,
    color: '#64748B',
    pointerEvents: 'none',
};

const radioLabelStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12,
    fontWeight: 600,
    color: '#1E293B',
    cursor: 'pointer',
};

const radioStyle: React.CSSProperties = {
    accentColor: '#29B0A1',
};

const swatchInputStyle: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    opacity: 0,
    cursor: 'pointer',
};

const swatchStyle: React.CSSProperties = {
    width: 44,
    height: 44,
    borderRadius: 6,
    border: '1px solid #E5E7EB',
    cursor: 'pointer',
};
