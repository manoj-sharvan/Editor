import React, { useState, useEffect, useRef } from 'react';
import { formatDimension, parseDimension, toDisplay, type Unit } from '../../../core/utils/units';

interface HoleDimensionEditOverlayProps {
    holeId: string;
    segmentType: 'start' | 'width' | 'end';
    currentLengthMm: number;
    wallAngle: number;
    screenX: number;
    screenY: number;
    unit: Unit;
    onConfirm: (newLengthMm: number, segmentType: 'start' | 'width' | 'end', mode: 'start' | 'end' | 'both') => void;
    onCancel: () => void;
}

const UNIT_LABELS: Record<Unit, string> = {
    mm: 'mm', cm: 'cm', m: 'm', ft: 'ft', inch: 'in'
};

const SEG_LABELS: Record<string, string> = {
    start: 'Start Distance',
    width: 'Hole Width',
    end: 'End Distance',
};

export const HoleDimensionEditOverlay: React.FC<HoleDimensionEditOverlayProps> = ({
    segmentType, currentLengthMm, wallAngle, screenX, screenY, unit, onConfirm, onCancel
}) => {
    const displayVal = unit === 'ft'
        ? formatDimension(currentLengthMm, unit)
        : String(Math.round(toDisplay(currentLengthMm, unit) * 100) / 100);

    const [value, setValue] = useState(displayVal);
    const [mode, setMode] = useState<'start' | 'end' | 'both'>(
        segmentType === 'start' ? 'start' : segmentType === 'end' ? 'end' : 'both'
    );
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setTimeout(() => {
            inputRef.current?.focus();
            inputRef.current?.select();
        }, 50);
    }, []);

    const handleConfirm = () => {
        const trimmed = value.trim();
        if (!trimmed) { onCancel(); return; }
        const mm = parseDimension(trimmed, unit);
        if (isNaN(mm) || mm <= 0) { onCancel(); return; }
        onConfirm(mm, segmentType, mode);
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        e.stopPropagation();
        if (e.key === 'Enter') handleConfirm();
        else if (e.key === 'Escape') onCancel();
    };

    const arrowRotation = ((wallAngle % 360) + 360) % 360 + 90;

    const modeBtn = (m: 'start' | 'end' | 'both', icon: string, title: string) => (
        <button
            onClick={() => setMode(m)}
            title={title}
            style={{
                width: 30, height: 30, border: 'none', borderRadius: 4, cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 14,
                background: mode === m ? '#29B0A1' : '#f1f5f9',
                color: mode === m ? '#fff' : '#64748b',
                transform: m !== 'both' ? `rotate(${arrowRotation}deg)` : undefined,
                transition: 'background 0.15s',
            }}
        >{icon}</button>
    );

    return (
        <>
            <div
                style={{ position: 'fixed', inset: 0, zIndex: 4999 }}
                onMouseDown={(e) => { e.stopPropagation(); onCancel(); }}
            />
            <div
                style={{
                    position: 'absolute',
                    left: screenX, top: screenY,
                    transform: 'translate(-50%, -120%)',
                    zIndex: 5000, pointerEvents: 'auto',
                }}
                onMouseDown={e => e.stopPropagation()}
                onClick={e => e.stopPropagation()}
            >
                <div style={{
                    background: 'rgba(255,255,255,0.98)',
                    border: '1px solid #29B0A1',
                    borderRadius: 10,
                    padding: '6px 8px',
                    display: 'flex', flexDirection: 'column', gap: 4,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
                    backdropFilter: 'blur(8px)',
                }}>
                    {/* Segment label */}
                    <div style={{
                        fontSize: 10, fontWeight: 700, color: '#29B0A1',
                        textTransform: 'uppercase', letterSpacing: 0.5,
                        padding: '0 2px',
                    }}>{SEG_LABELS[segmentType]}</div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {/* Input */}
                        <div style={{ position: 'relative' }}>
                            <input
                                ref={inputRef}
                                value={value}
                                onChange={e => setValue(e.target.value.replace(/[^0-9.'"\- ′″]/g, ''))}
                                onKeyDown={handleKeyDown}
                                style={{
                                    width: 90, height: 30, border: '1.5px solid #e2e8f0', borderRadius: 6,
                                    padding: '0 28px 0 8px', fontSize: 14, fontWeight: 600,
                                    outline: 'none', fontFamily: 'Inter, system-ui, sans-serif',
                                }}
                                onFocus={e => e.target.style.borderColor = '#29B0A1'}
                                onBlur={e => e.target.style.borderColor = '#e2e8f0'}
                            />
                            <span style={{
                                position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                                fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase',
                                pointerEvents: 'none',
                            }}>{UNIT_LABELS[unit]}</span>
                        </div>

                        {/* Mode buttons */}
                        <div style={{ display: 'flex', gap: 2 }}>
                            {modeBtn('end', '↑', 'Move end')}
                            {modeBtn('both', '⇕', 'Move both')}
                            {modeBtn('start', '↓', 'Move start')}
                        </div>

                        {/* Confirm / Cancel */}
                        <div style={{ display: 'flex', gap: 4 }}>
                            <button
                                onClick={handleConfirm}
                                style={{
                                    width: 30, height: 30, border: 'none', borderRadius: 6,
                                    background: '#29B0A1', color: '#fff', fontSize: 16,
                                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                }}
                                title="Confirm (Enter)"
                            >✓</button>
                            <button
                                onClick={onCancel}
                                style={{
                                    width: 30, height: 30, border: '1px solid #e2e8f0', borderRadius: 6,
                                    background: '#f1f5f9', color: '#64748b', fontSize: 14,
                                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                }}
                                title="Cancel (Esc)"
                            >✕</button>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
};
