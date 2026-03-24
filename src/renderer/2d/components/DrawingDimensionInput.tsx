import React, { useState, useEffect, useRef } from 'react';
import { formatDimension, parseDimension, toDisplay, type Unit } from '../../../core/utils/units';

interface DrawingDimensionInputProps {
    lengthMm: number;
    screenX: number;
    screenY: number;
    unit: Unit;
    initialDigit?: string;    // first digit typed by user
    onConfirm: (lengthMm: number) => void;
    onCancel: () => void;
}

const UNIT_LABELS: Record<Unit, string> = {
    mm: 'mm', cm: 'cm', m: 'm', ft: 'ft', inch: 'in'
};

export const DrawingDimensionInput: React.FC<DrawingDimensionInputProps> = ({
    lengthMm, screenX, screenY, unit, initialDigit, onConfirm, onCancel
}) => {
    const displayVal = unit === 'ft'
        ? formatDimension(lengthMm, unit)
        : String(Math.round(toDisplay(lengthMm, unit) * 100) / 100);

    const [value, setValue] = useState(initialDigit ?? displayVal);
    const [hasUserTyped, setHasUserTyped] = useState(!!initialDigit);
    const inputRef = useRef<HTMLInputElement>(null);

    // Focus immediately
    useEffect(() => {
        setTimeout(() => {
            inputRef.current?.focus();
            if (initialDigit) {
                // Cursor at end of digit
                const len = inputRef.current?.value.length ?? 0;
                inputRef.current?.setSelectionRange(len, len);
            } else {
                inputRef.current?.select();
            }
        }, 30);
    }, []);

    // Update display value when length changes IF user hasn't typed yet
    useEffect(() => {
        if (!hasUserTyped) {
            const newDisplay = unit === 'ft'
                ? formatDimension(lengthMm, unit)
                : String(Math.round(toDisplay(lengthMm, unit) * 100) / 100);
            setValue(newDisplay);
        }
    }, [lengthMm, unit, hasUserTyped]);

    const handleConfirm = () => {
        const trimmed = value.trim();
        if (!trimmed) { onCancel(); return; }
        const mm = parseDimension(trimmed, unit);
        if (isNaN(mm) || mm <= 0) { onCancel(); return; }
        onConfirm(mm);
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        e.stopPropagation();
        if (e.key === 'Enter') handleConfirm();
        else if (e.key === 'Escape') onCancel();
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setHasUserTyped(true);
        setValue(e.target.value.replace(/[^0-9.'"\- ′″]/g, ''));
    };

    return (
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
                background: 'rgba(15,23,42,0.92)',
                border: '1px solid #2DD4BF',
                borderRadius: 8,
                padding: '4px 6px',
                display: 'flex', alignItems: 'center', gap: 4,
                boxShadow: '0 6px 20px rgba(0,0,0,0.25)',
            }}>
                <input
                    ref={inputRef}
                    value={value}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    style={{
                        width: 80, height: 26, border: '1px solid #334155', borderRadius: 4,
                        padding: '0 24px 0 6px', fontSize: 13, fontWeight: 600,
                        outline: 'none', background: '#1e293b', color: '#f1f5f9',
                        fontFamily: 'Inter, system-ui, sans-serif',
                    }}
                    onFocus={e => e.target.style.borderColor = '#2DD4BF'}
                    onBlur={e => e.target.style.borderColor = '#334155'}
                />
                <span style={{
                    position: 'absolute', left: 72, top: '50%', transform: 'translateY(-50%)',
                    fontSize: 9, fontWeight: 700, color: '#64748b', textTransform: 'uppercase',
                    pointerEvents: 'none',
                }}>{UNIT_LABELS[unit]}</span>
                <button
                    onClick={handleConfirm}
                    title="Confirm (Enter)"
                    style={{
                        width: 24, height: 24, border: 'none', borderRadius: 4,
                        background: '#2DD4BF', color: '#0f172a', fontSize: 13,
                        cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontWeight: 700,
                    }}
                >↵</button>
            </div>
        </div>
    );
};
