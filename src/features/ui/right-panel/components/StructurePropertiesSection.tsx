import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSceneStore } from '../../../../store/sceneStore';
import type { ThemeTokens } from '../theme';
import { type Unit, toDisplay, toInternal } from '../../../../core/utils/units';

// ─── Unit label mapping ─────────────────────────────────────────────────────
const UNIT_LABELS: Record<Unit, string> = {
    mm: 'MM', cm: 'CM', m: 'M', ft: 'FT', inch: 'IN',
};

// ─── Field definitions per structure type ────────────────────────────────────
const STRUCTURE_TYPE_FIELDS: Record<string, string[]> = {
    squarecolumn: ['Width', 'Depth', 'Height', 'Angle', 'Levitation'],
    circlecolumn: ['Width', 'Depth', 'Height', 'Angle', 'Levitation'],
    beam: ['Width', 'Depth', 'Height', 'Angle', 'Levitation'],
    sunshade: ['Width', 'Depth', 'Height', 'Angle', 'Levitation'],
    flooropening: ['Width', 'Depth'],
    niche: ['Width', 'Depth', 'Height', 'Levitation'],
    flue: ['Width', 'Depth', 'Height', 'Levitation'],
    partitionwall: ['Width', 'Depth', 'Height', 'Angle', 'Levitation'],
    baywindowsill: ['Width', 'Depth', 'Height', 'Levitation'],
    staircase: ['Width', 'Angle', 'Levitation', 'StepCount', 'Flight1Steps', 'Flight2Steps', 'RiserHeight', 'TreadDepth', 'LandingWidth', 'SpiralRadius'],
    step: ['Width', 'Height', 'Depth', 'Angle', 'StepCount'],
    ramp: ['Width', 'Height', 'Angle', 'slope', 'RunLength'],
    falseceiling: ['Width', 'Depth', 'DropHeight'],
};

// Fields that shouldn't have unit conversion
const NON_CONVERTIBLE = new Set(['StepCount', 'Flight1Steps', 'Flight2Steps', 'Angle', 'slope']);

const FIELD_LABELS: Record<string, string> = {
    Width: 'Width', Depth: 'Depth', Height: 'Height',
    Angle: 'Angle', Levitation: 'Levitation',
    StepCount: 'Step Count', Flight1Steps: 'Flight 1 Steps', Flight2Steps: 'Flight 2 Steps',
    RiserHeight: 'Riser Height', TreadDepth: 'Tread Depth',
    slope: 'Slope', DropHeight: 'Drop Height',
    LandingWidth: 'Landing Width', SpiralRadius: 'Spiral Radius',
    RunLength: 'Run Length',
};

const getFieldUnit = (key: string, unit: Unit): string => {
    if (['StepCount', 'Flight1Steps', 'Flight2Steps'].includes(key)) return '';
    if (key === 'Angle' || key === 'slope') return '\u00B0';
    return UNIT_LABELS[unit];
};

// ─── Read value from Structure model (values stored in MM) ──────────────────
function readFieldMM(s: any, key: string): number {
    const props = s.properties;
    const stair = props?.stair;
    const f0 = stair?.flights?.[0];
    const f1 = stair?.flights?.[1];
    switch (key) {
        case 'Width': return props?.width?.length ?? 0;
        case 'Depth': return props?.depth?.length ?? 0;
        case 'Height': return props?.height?.length ?? 0;
        case 'Angle': {
            const deg = (s.rotation ?? 0) * 180 / Math.PI;
            return ((deg % 360) + 360) % 360;
        }
        case 'Levitation': return props?.altitude?.length ?? 0;
        case 'StepCount': return f0?.step_count ?? 0;
        case 'Flight1Steps': return f0?.step_count ?? 0;
        case 'Flight2Steps': return f1?.step_count ?? 0;
        case 'RiserHeight': return f0?.riser_height ?? 0;
        case 'TreadDepth': return f0?.tread_depth ?? 0;
        case 'LandingWidth': return f0?.landing_length ?? 0;
        case 'SpiralRadius': return stair?.spiral_radius ?? 0;
        case 'slope': return props?.slope ?? 0;
        case 'RunLength': return props?.run_length?.length ?? 0;
        case 'DropHeight': return props?.drop_height?.length ?? 0;
        default: return 0;
    }
}

// ─── Styles ─────────────────────────────────────────────────────────────────
const ACCENT = '#29B0A1';

interface StructurePropertiesSectionProps {
    selectedId: string;
    t: ThemeTokens;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    inputWrapperStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    valStyle: React.CSSProperties;
    unit: Unit;
}

export const StructurePropertiesSection: React.FC<StructurePropertiesSectionProps> = ({
    selectedId, t, unit,
}) => {
    const selection = useSceneStore(s => s.activeLayer.structures?.[selectedId]);
    const updateStructure = useSceneStore(s => s.updateStructure);

    const [localVals, setLocalVals] = useState<Record<string, string | null>>({});
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Clean up on unmount
    useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current); }, []);

    // ─── Apply changes to structure model ────────────────────────────────
    // NOTE: useCallback MUST be called before any conditional return
    // to satisfy React's rules of hooks (same number of hooks every render).
    const applyChange = useCallback((key: string, valueCm: number) => {
        // Re-read from store inside the callback so we always have the latest
        // selection, and safely no-op when the structure no longer exists
        // (e.g. after a floor switch).
        const currentSelection = useSceneStore.getState().activeLayer.structures?.[selectedId];
        if (!currentSelection) return;

        const props = { ...currentSelection.properties };
        const stair = props.stair ? { ...props.stair } : undefined;

        switch (key) {
            case 'Width': props.width = { length: valueCm }; break;
            case 'Depth': props.depth = { length: valueCm }; break;
            case 'Height': props.height = { length: valueCm }; break;
            case 'Angle':
                updateStructure(selectedId, { rotation: valueCm * Math.PI / 180 });
                return;
            case 'Levitation': props.altitude = { length: valueCm }; break;
            case 'slope': props.slope = valueCm; break;
            case 'RunLength': props.run_length = { length: valueCm }; break;
            case 'DropHeight': props.drop_height = { length: valueCm }; break;
            case 'StepCount':
            case 'Flight1Steps':
            case 'Flight2Steps':
            case 'RiserHeight':
            case 'TreadDepth':
            case 'LandingWidth':
            case 'SpiralRadius': {
                if (!stair) break;
                const flights = stair.flights?.map((f: any) => ({ ...f })) || [];
                if (key === 'StepCount' && flights[0]) flights[0].step_count = Math.round(valueCm);
                if (key === 'Flight1Steps' && flights[0]) flights[0].step_count = Math.round(valueCm);
                if (key === 'Flight2Steps' && flights[1]) flights[1].step_count = Math.round(valueCm);
                if (key === 'RiserHeight') flights.forEach((f: any) => f.riser_height = valueCm);
                if (key === 'TreadDepth') flights.forEach((f: any) => f.tread_depth = valueCm);
                if (key === 'LandingWidth') flights.forEach((f: any) => f.landing_length = valueCm);
                if (key === 'SpiralRadius') stair.spiral_radius = valueCm;
                stair.flights = flights;
                // Derive height/depth
                const totalSteps = flights.reduce((sum: number, f: any) => sum + (f.step_count || 0), 0);
                const derivedH = totalSteps * (flights[0]?.riser_height || 0);
                const derivedD = totalSteps * (flights[0]?.tread_depth || 0);
                if (derivedH > 0) props.height = { length: derivedH };
                if (derivedD > 0) props.depth = { length: derivedD };
                props.stair = stair;
                break;
            }
        }
        updateStructure(selectedId, { properties: props });
    }, [selectedId, updateStructure]);

    // ─── Early return AFTER all hooks ────────────────────────────────────
    if (!selection) return null;

    const sType = selection.structure_type || 'squarecolumn';
    const stairType = selection.properties?.stair?.stair_type || 'straight';
    const isMultiFlight = ['l_shaped', 'u_shaped', 'winder'].includes(stairType);

    // Filter fields for this structure type
    const allowedFields = STRUCTURE_TYPE_FIELDS[sType] || ['Width', 'Depth', 'Height', 'Angle', 'Levitation'];
    const visibleFields = allowedFields.filter(key => {
        if (sType === 'staircase') {
            if (isMultiFlight && key === 'StepCount') return false;
            if (!isMultiFlight && (key === 'Flight1Steps' || key === 'Flight2Steps')) return false;
        }
        return true;
    });

    // ─── Get display value ────────────────────────────────────────────────
    const getDisplayValue = (key: string): string => {
        if (localVals[key] !== undefined && localVals[key] !== null) return localVals[key]!;
        const mm = readFieldMM(selection, key);
        if (NON_CONVERTIBLE.has(key)) return String(Math.round(mm * 100) / 100);
        const converted = toDisplay(mm, unit);
        return String(Math.round(converted * 100) / 100);
    };

    // ─── Input handler ───────────────────────────────────────────────────
    const handleFieldChange = (key: string, raw: string) => {
        setLocalVals(prev => ({ ...prev, [key]: raw }));
        if (raw === '' || isNaN(parseFloat(raw))) return;
        const cleanVal = raw.endsWith('.') ? raw + '0' : raw;
        const parsed = parseFloat(cleanVal);
        const mm = NON_CONVERTIBLE.has(key) ? parsed : toInternal(parsed, unit);
        const rounded = Math.round(mm * 100) / 100;

        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => applyChange(key, rounded), 150);
    };

    const handleFieldBlur = (key: string) => {
        setLocalVals(prev => ({ ...prev, [key]: null }));
    };

    // ─── Toggle handlers ─────────────────────────────────────────────────
    const handleBottomTypeChange = (val: 'flat' | 'stepped') => {
        if (!selection.properties?.stair) return;
        const stair = { ...selection.properties.stair, bottom_type: val };
        updateStructure(selectedId, { properties: { ...selection.properties, stair } });
    };

    const handleTurnDirectionChange = (val: 'left' | 'right') => {
        if (!selection.properties?.stair) return;
        const stair = { ...selection.properties.stair, turn_direction: val };
        updateStructure(selectedId, { properties: { ...selection.properties, stair } });
    };

    const bottomType = selection.properties?.stair?.bottom_type || 'stepped';
    const turnDirection = selection.properties?.stair?.turn_direction || 'left';

    // ─── Shared styles ───────────────────────────────────────────────────
    const fieldLabelSx: React.CSSProperties = {
        fontSize: '11px', color: '#474646', display: 'block',
        marginBottom: '4px', fontWeight: 600,
    };

    const inputSx: React.CSSProperties = {
        width: '100%', fontSize: '12px', padding: '6px 8px',
        border: `1px solid ${t.inputBorder}`, borderRadius: '4px',
        boxSizing: 'border-box', background: t.inputBg, color: t.floorItemText,
        outline: 'none',
    };

    const toggleBtnBase: React.CSSProperties = {
        flex: 1, border: `1px solid ${t.inputBorder}`, borderRadius: '4px',
        padding: '5px 0', fontSize: '11px', fontWeight: 600, cursor: 'pointer',
        textAlign: 'center', transition: 'all 0.15s',
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {/* ── Dimension fields ── */}
            {visibleFields.map(key => (
                <div key={key} style={{ marginTop: '2px' }}>
                    <label style={fieldLabelSx}>{FIELD_LABELS[key] || key}</label>
                    <div style={{ position: 'relative' }}>
                        <input
                            type="number"
                            value={getDisplayValue(key)}
                            onChange={e => handleFieldChange(key, e.target.value)}
                            onBlur={() => handleFieldBlur(key)}
                            step={NON_CONVERTIBLE.has(key) ? '1' : '0.01'}
                            min="0"
                            style={inputSx}
                        />
                        {getFieldUnit(key, unit) && (
                            <span style={{
                                position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)',
                                fontSize: '11px', color: '#888', fontWeight: 500, pointerEvents: 'none',
                            }}>
                                {getFieldUnit(key, unit)}
                            </span>
                        )}
                    </div>
                </div>
            ))}

            {/* ── Staircase: Bottom Type toggle ── */}
            {sType === 'staircase' && (
                <div style={{ marginTop: '6px' }}>
                    <label style={fieldLabelSx}>Bottom Type</label>
                    <div style={{ display: 'flex', gap: '0' }}>
                        <button
                            onClick={() => handleBottomTypeChange('flat')}
                            style={{
                                ...toggleBtnBase,
                                borderTopRightRadius: 0, borderBottomRightRadius: 0,
                                background: bottomType === 'flat' ? ACCENT : '#fff',
                                color: bottomType === 'flat' ? '#fff' : '#474646',
                                borderColor: bottomType === 'flat' ? ACCENT : t.inputBorder,
                            }}
                        >
                            Flat
                        </button>
                        <button
                            onClick={() => handleBottomTypeChange('stepped')}
                            style={{
                                ...toggleBtnBase,
                                borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 'none',
                                background: bottomType === 'stepped' ? ACCENT : '#fff',
                                color: bottomType === 'stepped' ? '#fff' : '#474646',
                                borderColor: bottomType === 'stepped' ? ACCENT : t.inputBorder,
                            }}
                        >
                            Stepped
                        </button>
                    </div>
                </div>
            )}

            {/* ── Staircase: Turn Direction toggle (multi-flight only) ── */}
            {sType === 'staircase' && isMultiFlight && (
                <div style={{ marginTop: '6px' }}>
                    <label style={fieldLabelSx}>Turn Direction</label>
                    <div style={{ display: 'flex', gap: '0' }}>
                        <button
                            onClick={() => handleTurnDirectionChange('left')}
                            style={{
                                ...toggleBtnBase,
                                borderTopRightRadius: 0, borderBottomRightRadius: 0,
                                background: turnDirection === 'left' ? ACCENT : '#fff',
                                color: turnDirection === 'left' ? '#fff' : '#474646',
                                borderColor: turnDirection === 'left' ? ACCENT : t.inputBorder,
                            }}
                        >
                            Left
                        </button>
                        <button
                            onClick={() => handleTurnDirectionChange('right')}
                            style={{
                                ...toggleBtnBase,
                                borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 'none',
                                background: turnDirection === 'right' ? ACCENT : '#fff',
                                color: turnDirection === 'right' ? '#fff' : '#474646',
                                borderColor: turnDirection === 'right' ? ACCENT : t.inputBorder,
                            }}
                        >
                            Right
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};
