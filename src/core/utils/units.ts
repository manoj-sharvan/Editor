export type Unit = 'mm' | 'cm' | 'm' | 'ft' | 'inch';

export const MM_IN: Record<Unit, number> = {
    mm: 1,
    cm: 10,
    m: 1000,
    inch: 25.4,
    ft: 304.8,
};

/**
 * Convert internal mm to display unit
 */
export function toDisplay(valueMm: number, unit: Unit): number {
    return valueMm / MM_IN[unit];
}

/**
 * Convert display unit back to internal mm
 */
export function toInternal(value: number, unit: Unit): number {
    return value * MM_IN[unit];
}

/**
 * Format a value for display with unit suffix
 */
/**
 * Parse a user-entered dimension string back to internal mm.
 * Supports plain numbers (interpreted in the given unit) and
 * ft-in notation like 10' 2" or 10'2".
 */
export function parseDimension(value: string, unit: Unit): number {
    const trimmed = value.trim();
    if (!trimmed) return NaN;

    // ft-in notation: e.g. 10' 2", 10'2", 5', 6"
    if (unit === 'ft') {
        const ftInMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*[''′]\s*(\d+(?:\.\d+)?)\s*[""″]?\s*$/);
        if (ftInMatch) {
            const feet = parseFloat(ftInMatch[1]);
            const inches = parseFloat(ftInMatch[2]);
            return (feet * 12 + inches) * 25.4;
        }
        const ftOnly = trimmed.match(/^(\d+(?:\.\d+)?)\s*[''′]\s*$/);
        if (ftOnly) {
            return parseFloat(ftOnly[1]) * 304.8;
        }
        const inOnly = trimmed.match(/^(\d+(?:\.\d+)?)\s*[""″]\s*$/);
        if (inOnly) {
            return parseFloat(inOnly[1]) * 25.4;
        }
    }

    // Plain number — interpret in the given unit
    const num = parseFloat(trimmed);
    if (isNaN(num)) return NaN;
    return toInternal(num, unit);
}

export function formatDimension(mm: number, unit: Unit): string {
    const val = toDisplay(mm, unit);

    switch (unit) {
        case 'ft':
            const totalInches = mm / 25.4;
            const feet = Math.floor(totalInches / 12);
            const inches = totalInches % 12;
            if (feet === 0) return `${inches.toFixed(1)}"`;
            return `${feet}' ${inches.toFixed(0)}"`;
        case 'inch':
            return `${val.toFixed(1)} in`;
        case 'm':
            return `${val.toFixed(2)} m`;
        case 'cm':
            return `${val.toFixed(1)} cm`;
        default:
            return `${Math.round(val)} mm`;
    }
}
