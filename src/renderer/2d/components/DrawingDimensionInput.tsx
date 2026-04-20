import React, { useEffect, useRef, useCallback } from 'react';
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

/** Format the live dimension exactly as it will appear in the input */
function liveFormat(mm: number, u: Unit): string {
    return u === 'ft'
        ? formatDimension(mm, u)
        : String(Math.round(toDisplay(mm, u) * 100) / 100);
}

export const DrawingDimensionInput: React.FC<DrawingDimensionInputProps> = ({
    lengthMm, screenX, screenY, wallAngle = 0, unit, initialDigit, onConfirm, onCancel
}) => {
    const inputRef = useRef<HTMLInputElement>(null);
    // true = user has typed their own value, don't overwrite with live dimension
    const userTypedRef = useRef(!!initialDigit);
    // Track the last initialDigit we processed so we don't re-process the same one
    const lastInitialDigitRef = useRef(initialDigit);

    // ── UNCONTROLLED: update the DOM input value directly ──
    // This eliminates React render/effect timing issues that cause stale values.

    // Set initial value on mount
    useEffect(() => {
        const el = inputRef.current;
        if (!el) return;
        el.value = initialDigit ?? liveFormat(lengthMm, unit);
        setTimeout(() => {
            el.focus();
            if (initialDigit) {
                el.setSelectionRange(el.value.length, el.value.length);
            } else {
                el.select();
            }
        }, 30);
    }, []);

    // Update live value directly in DOM when lengthMm/unit changes
    useEffect(() => {
        if (!userTypedRef.current && inputRef.current) {
            inputRef.current.value = liveFormat(lengthMm, unit);
            // Select all so next keystroke replaces via native browser behavior
            if (document.activeElement === inputRef.current) {
                inputRef.current.select();
            }
        }
    }, [lengthMm, unit]);

    // Handle initialDigit from parent (digit typed while input was blurred)
    useEffect(() => {
        if (!initialDigit) return;
        // Only process if this is a NEW initialDigit (not the same one we already handled)
        if (initialDigit === lastInitialDigitRef.current && userTypedRef.current) return;
        lastInitialDigitRef.current = initialDigit;

        const el = inputRef.current;
        if (!el) return;

        if (document.activeElement !== el) {
            // Input was blurred — defer focus so the browser finishes processing
            // the current keydown/keypress first, preventing the character from
            // being inserted twice (once by us, once by the browser into the
            // newly-focused input).
            userTypedRef.current = true;
            setTimeout(() => {
                el.value = initialDigit;
                el.focus();
                el.setSelectionRange(el.value.length, el.value.length);
            }, 0);
        }
    }, [initialDigit]);

    const handleConfirm = useCallback(() => {
        const trimmed = inputRef.current?.value.trim() ?? '';
        if (!trimmed) { onCancel(); return; }
        const mm = parseDimension(trimmed, unit);
        if (isNaN(mm) || mm <= 0) { onCancel(); return; }
        onConfirm(mm);
    }, [unit, onConfirm, onCancel]);

    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
        // Let WASD / Arrow keys propagate to the window panning handler
        if (PAN_KEYS.has(e.key)) {
            e.preventDefault(); // prevent typing the letter into the input
            userTypedRef.current = false; // resume live tracking
            return;            // don't stopPropagation — let it reach panning handler
        }

        e.stopPropagation();
        if (e.key === 'Enter') {
            handleConfirm();
        } else if (e.key === 'Escape') {
            onCancel();
        } else if (/^\d$/.test(e.key) && !userTypedRef.current) {
            // First digit on a live value — replace entirely
            e.preventDefault();
            userTypedRef.current = true;
            const el = inputRef.current;
            if (el) {
                el.value = e.key;
                el.setSelectionRange(el.value.length, el.value.length);
            }
        }
    }, [handleConfirm, onCancel]);

    const handleChange = useCallback(() => {
        userTypedRef.current = true;
        // Sanitize: only allow dimension-related characters
        const el = inputRef.current;
        if (el) {
            el.value = el.value.replace(/[^0-9.'"\- ′″]/g, '');
        }
    }, []);

    const handleFocus = useCallback(() => {
        if (!userTypedRef.current && inputRef.current) {
            inputRef.current.select();
        }
    }, []);

    const handleBlur = useCallback(() => {
        // After blur, resume live tracking and refresh value
        userTypedRef.current = false;
        if (inputRef.current) {
            inputRef.current.value = liveFormat(lengthMm, unit);
        }
    }, [lengthMm, unit]);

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
                    defaultValue=""
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    onFocus={handleFocus}
                    onBlur={handleBlur}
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
