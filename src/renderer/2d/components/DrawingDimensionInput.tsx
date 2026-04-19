import React, { useState, useEffect, useRef } from 'react';
import { formatDimension, parseDimension, toDisplay, type Unit } from '../../../core/utils/units';

interface DrawingDimensionInputProps {
    lengthMm: number;
    screenX: number;
    screenY: number;
    wallAngle?: number;
    unit: Unit;
    initialDigit?: string;    // first digit typed by user
    onConfirm: (lengthMm: number) => void;
    onCancel: () => void;
}

const UNIT_LABELS: Record<Unit, string> = {
    mm: 'mm', cm: 'cm', m: 'm', ft: 'ft', inch: 'in'
};

// WASD / Arrow key set for fast lookup
const PAN_KEYS = new Set([
    'w', 'W', 'a', 'A', 's', 'S', 'd', 'D',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

export const DrawingDimensionInput: React.FC<DrawingDimensionInputProps> = ({
    lengthMm, screenX, screenY, wallAngle = 0, unit, initialDigit, onConfirm, onCancel
}) => {
    const displayVal = unit === 'ft'
        ? formatDimension(lengthMm, unit)
        : String(Math.round(toDisplay(lengthMm, unit) * 100) / 100);

    const [value, setValue] = useState(initialDigit ?? displayVal);
    const [hasUserTyped, setHasUserTyped] = useState(!!initialDigit);
    const inputRef = useRef<HTMLInputElement>(null);

    // Focus on mount
    useEffect(() => {
        setTimeout(() => {
            inputRef.current?.focus();
            if (initialDigit) {
                const len = inputRef.current?.value.length ?? 0;
                inputRef.current?.setSelectionRange(len, len);
            } else {
                inputRef.current?.select();
            }
        }, 30);
    }, []);

    // Re-focus when initialDigit changes (user pressed digit while input was blurred)
    useEffect(() => {
        if (initialDigit && document.activeElement !== inputRef.current) {
            setValue(initialDigit);
            setHasUserTyped(true);
            inputRef.current?.focus();
            setTimeout(() => {
                const len = inputRef.current?.value.length ?? 0;
                inputRef.current?.setSelectionRange(len, len);
            }, 0);
        }
    }, [initialDigit]);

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
        // Let WASD / Arrow keys propagate to the window panning handler
        if (PAN_KEYS.has(e.key)) {
            e.preventDefault(); // prevent typing the letter into the input
            if (hasUserTyped) setHasUserTyped(false); // reset so next digit clears stale value
            return;            // don't stopPropagation — let it reach panning handler
        }

        e.stopPropagation();
        if (e.key === 'Enter') handleConfirm();
        else if (e.key === 'Escape') onCancel();
        else if (/^\d$/.test(e.key) && !hasUserTyped) {
            // First digit typed — clear the live dimension and start fresh
            e.preventDefault();
            setHasUserTyped(true);
            setValue(e.key);
            setTimeout(() => {
                const len = inputRef.current?.value.length ?? 0;
                inputRef.current?.setSelectionRange(len, len);
            }, 0);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setHasUserTyped(true);
        setValue(e.target.value.replace(/[^0-9.'"\- ′″]/g, ''));
    };

    // When the input regains focus after the user did other activity,
    // reset so the next digit typed clears the stale value.
    const handleFocus = () => {
        if (hasUserTyped) {
            setHasUserTyped(false);
            const fresh = unit === 'ft'
                ? formatDimension(lengthMm, unit)
                : String(Math.round(toDisplay(lengthMm, unit) * 100) / 100);
            setValue(fresh);
            setTimeout(() => inputRef.current?.select(), 0);
        }
    };

    const isHorizontal = Math.abs(Math.cos(wallAngle * Math.PI / 180)) > Math.abs(Math.sin(wallAngle * Math.PI / 180));

    const transform = 'translate(-50%, -50%)';
    let labelLeft = screenX;
    let labelTop = screenY;

    if (isHorizontal) {
        labelTop -= 25;
    } else {
        labelLeft -= 45;
    }

    return (
        <div
            style={{
                position: 'absolute',
                left: labelLeft, top: labelTop,
                transform,
                zIndex: 5000, pointerEvents: 'auto',
            }}
            onMouseDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
        >
            <div style={{
                background: '#1a2a3a',
                border: '1px solid #2DD4BF',
                borderRadius: 4,
                padding: '0 4px',
                display: 'flex', alignItems: 'center', gap: 4,
                boxShadow: '0 4px 6px rgba(0,0,0,0.2)',
                height: 22,
            }}>
                <input
                    ref={inputRef}
                    data-drawing-input
                    value={value}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    onFocus={handleFocus}
                    style={{
                        width: 50, height: 18, border: 'none', borderRadius: 2,
                        padding: '0', fontSize: 11, fontWeight: 700,
                        outline: 'none', background: 'transparent', color: '#f1f5f9',
                        fontFamily: 'Inter, system-ui, sans-serif',
                        textAlign: 'center'
                    }}
                />
                <span style={{
                    fontSize: 9, fontWeight: 700, color: '#64748b', textTransform: 'uppercase',
                    pointerEvents: 'none', marginRight: 2
                }}>{UNIT_LABELS[unit]}</span>
            </div>
        </div>
    );
};
