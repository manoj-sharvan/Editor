import React, { memo, useState, useRef, useEffect } from 'react';
import { toDisplay, parseDimension } from '../../../../core/utils/units';
import type { Unit } from '../../../../core/utils/units';

const UNIT_LABELS: Record<Unit, string> = {
    mm: 'mm',
    cm: 'cm',
    m: 'm',
    ft: 'ft',
    inch: 'in',
};

interface SliderValueInputProps {
    /** Internal value in mm (or radians for rotation) */
    value: number;
    unit: Unit;
    onChange: (internalValue: number) => void;
    style: React.CSSProperties;
    /** Style for the unit label shown after the input */
    unitLabelStyle: React.CSSProperties;
    /** When true, displays/accepts degrees and converts to/from radians */
    isRotation?: boolean;
    /** When true, treats value as a 0-100 percentage and ignores spatial unit conversion */
    isPercentage?: boolean;
    disabled?: boolean;
}

function toDisplayValue(value: number, unit: Unit, isRotation: boolean, isPercentage: boolean): string {
    if (isPercentage) {
        return String(Math.round(value));
    }
    if (isRotation) {
        return String(Math.round(((value * 180 / Math.PI) % 360 + 360) % 360));
    }
    const display = toDisplay(value, unit);
    // For ft we show a simple decimal for editing (not the 5' 2" format)
    if (unit === 'ft') return display.toFixed(2);
    if (unit === 'm') return display.toFixed(2);
    if (unit === 'cm' || unit === 'inch') return display.toFixed(1);
    return String(Math.round(display));
}

export const SliderValueInput: React.FC<SliderValueInputProps> = memo(({
    value, unit, onChange, style, unitLabelStyle, isRotation = false, isPercentage = false, disabled = false,
}) => {
    const [localValue, setLocalValue] = useState(() => toDisplayValue(value, unit, isRotation, isPercentage));
    const isFocusedRef = useRef(false);

    // Sync from external value (slider drag) only when input is NOT focused
    useEffect(() => {
        if (!isFocusedRef.current) {
            setLocalValue(toDisplayValue(value, unit, isRotation, isPercentage));
        }
    }, [value, unit, isRotation, isPercentage]);

    const commitValue = () => {
        if (isRotation) {
            const deg = parseFloat(localValue);
            if (isNaN(deg)) {
                setLocalValue(toDisplayValue(value, unit, isRotation, isPercentage));
                return;
            }
            const clamped = Math.max(0, Math.min(360, deg));
            const radians = (clamped * Math.PI) / 180;
            onChange(radians);
            setLocalValue(String(Math.round(clamped)));
            return;
        }

        if (isPercentage) {
            const pct = parseFloat(localValue);
            if (isNaN(pct)) {
                setLocalValue(toDisplayValue(value, unit, isRotation, isPercentage));
                return;
            }
            const clamped = Math.max(0, Math.min(100, pct));
            onChange(clamped);
            setLocalValue(String(Math.round(clamped)));
            return;
        }

        // Use parseDimension for ft-in notation support, fallback to plain number
        let internalMm = parseDimension(localValue, unit);
        if (isNaN(internalMm)) {
            // Revert to current value
            setLocalValue(toDisplayValue(value, unit, isRotation, isPercentage));
            return;
        }
        // No clamping — the input allows precise values beyond the slider range.
        // The slider visual will cap at its min/max, but the stored value is exact.
        onChange(internalMm);
        setLocalValue(toDisplayValue(internalMm, unit, isRotation, isPercentage));
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            (e.target as HTMLInputElement).blur();
        }
    };

    return (
        <>
            <input
                type="text"
                value={localValue}
                disabled={disabled}
                onChange={(e) => setLocalValue(e.target.value)}
                onFocus={() => { isFocusedRef.current = true; }}
                onBlur={() => {
                    isFocusedRef.current = false;
                    commitValue();
                }}
                onKeyDown={handleKeyDown}
                style={style}
            />
            <span style={unitLabelStyle}>
                {isRotation ? '°' : isPercentage ? '%' : UNIT_LABELS[unit]}
            </span>
        </>
    );
});
