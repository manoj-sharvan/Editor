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
    FloorHeight: 'Floor Height',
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
        case 'Width': 
            if (stair?.stair_type === 'custom') return stair.custom_stair?.stairWidth ?? 0;
            return props?.width?.length ?? 0;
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
        case 'RiserHeight': 
            if (stair?.stair_type === 'custom') return stair.custom_stair?.riserHeight ?? 0;
            return f0?.riser_height ?? 0;
        case 'TreadDepth': 
            if (stair?.stair_type === 'custom') return stair.custom_stair?.treadDepth ?? 0;
            return f0?.tread_depth ?? 0;
        case 'LandingWidth': return f0?.landing_length ?? 0;
        case 'SpiralRadius': return stair?.spiral_radius ?? 0;
        case 'slope': return props?.slope ?? 0;
        case 'RunLength': return props?.run_length?.length ?? 0;
        case 'DropHeight': return props?.drop_height?.length ?? 0;
        case 'FloorHeight': return stair?.custom_stair?.floorHeight ?? 0;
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
            case 'Width': 
                if (stair && stair.stair_type === 'custom' && stair.custom_stair) {
                    stair.custom_stair.stairWidth = valueCm;
                    stair.custom_stair.version = (stair.custom_stair.version || 0) + 1;
                    props.stair = stair;
                    break;
                }
                props.width = { length: valueCm }; break;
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
            case 'SpiralRadius':
            case 'FloorHeight': {
                if (!stair) break;
                if (stair.stair_type === 'custom' && stair.custom_stair) {
                    if (key === 'RiserHeight') stair.custom_stair.riserHeight = valueCm;
                    if (key === 'TreadDepth') stair.custom_stair.treadDepth = valueCm;
                    if (key === 'FloorHeight') stair.custom_stair.floorHeight = valueCm;
                    stair.custom_stair.version = (stair.custom_stair.version || 0) + 1;
                    props.stair = stair;
                    break;
                }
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
    const isCustomStair = stairType === 'custom';

    // Filter fields for this structure type
    let allowedFields = STRUCTURE_TYPE_FIELDS[sType] || ['Width', 'Depth', 'Height', 'Angle', 'Levitation'];
    if (sType === 'staircase' && isCustomStair) {
        allowedFields = ['Width', 'FloorHeight', 'RiserHeight', 'TreadDepth', 'Levitation'];
    }
    
    const visibleFields = allowedFields.filter(key => {
        if (sType === 'staircase' && !isCustomStair) {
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
        const stair = { ...selection.properties.stair };
        if (stair.stair_type === 'custom' && stair.custom_stair) {
            stair.custom_stair.bottomType = val;
            stair.custom_stair.version = (stair.custom_stair.version || 0) + 1;
        } else {
            stair.bottom_type = val;
        }
        updateStructure(selectedId, { properties: { ...selection.properties, stair } });
    };

    const handleTurnDirectionChange = (val: 'left' | 'right') => {
        if (!selection.properties?.stair) return;
        const stair = { ...selection.properties.stair, turn_direction: val };
        updateStructure(selectedId, { properties: { ...selection.properties, stair } });
    };
    
    const handleDefaultTurnModeChange = (val: 'landing' | 'winder') => {
        if (!selection.properties?.stair) return;
        const stair = { ...selection.properties.stair };
        if (stair.stair_type === 'custom' && stair.custom_stair) {
            stair.custom_stair.defaultTurnMode = val;
            stair.custom_stair.version = (stair.custom_stair.version || 0) + 1;
        }
        updateStructure(selectedId, { properties: { ...selection.properties, stair } });
    };

    const convertToCustom = () => {
        if (!selection.properties?.stair) return;
        const stair = { ...selection.properties.stair };
        if (stair.stair_type === 'custom') return;
        
        const w = (selection.properties?.width?.length || 1000);
        const l = (selection.properties?.depth?.length || 2000);
        const fh = (selection.properties?.height?.length || 3000);
        
        stair.stair_type = 'custom';
        stair.custom_stair = {
            version: 1,
            nodes: [
                { id: 'start', x: 0, y: 0, nodeType: 'start' },
                { id: 'end', x: 0, y: l, nodeType: 'end' }
            ],
            stairWidth: w,
            floorHeight: fh,
            riserHeight: stair.flights?.[0]?.riser_height || 152.4,
            treadDepth: stair.flights?.[0]?.tread_depth || 254,
            bottomType: stair.bottom_type || 'stepped',
            defaultTurnMode: 'landing'
        };
        updateStructure(selectedId, { properties: { ...selection.properties, stair } });
    };

    const handleCustomNodeChange = (idx: number, field: 'landingWidth' | 'landingDepth', rawVal: string) => {
        if (!selection.properties?.stair) return;
        const stair = { ...selection.properties.stair };
        if (stair.stair_type === 'custom' && stair.custom_stair) {
            const parsed = parseFloat(rawVal);
            if (isNaN(parsed)) return;
            const mm = toInternal(parsed, unit);
            if (!stair.custom_stair.nodes[idx]) return;
            stair.custom_stair.nodes[idx] = { ...stair.custom_stair.nodes[idx], [field]: mm };
            stair.custom_stair.version = (stair.custom_stair.version || 0) + 1;
            updateStructure(selectedId, { properties: { ...selection.properties, stair } });
        }
    };

    const handleDeleteCustomNode = (idx: number) => {
        if (!selection.properties?.stair) return;
        const stair = { ...selection.properties.stair };
        if (stair.stair_type === 'custom' && stair.custom_stair) {
            if (stair.custom_stair.nodes.length <= 2) return; // Cannot delete start or end node if they are the only ones
            stair.custom_stair.nodes.splice(idx, 1);
            // Ensure last node is 'end' and first is 'start'
            if (stair.custom_stair.nodes.length > 0) {
                stair.custom_stair.nodes[0].nodeType = 'start';
                stair.custom_stair.nodes[stair.custom_stair.nodes.length - 1].nodeType = 'end';
            }
            stair.custom_stair.version = (stair.custom_stair.version || 0) + 1;
            updateStructure(selectedId, { properties: { ...selection.properties, stair } });
        }
    };

    const handleAddCustomFlight = () => {
        if (!selection.properties?.stair) return;
        const stair = { ...selection.properties.stair };
        if (stair.stair_type === 'custom' && stair.custom_stair) {
            const nodes = stair.custom_stair.nodes;
            if (nodes.length >= 2) {
                const prev = nodes[nodes.length - 2];
                const last = nodes[nodes.length - 1];
                const angle = Math.atan2(last.y - prev.y, last.x - prev.x);
                const w = stair.custom_stair.stairWidth;
                const dist = w + (6 * (stair.custom_stair.treadDepth || 250));
                
                last.nodeType = 'turn';
                const newNode = {
                    id: `node_${Date.now()}`,
                    x: last.x + Math.cos(angle) * dist,
                    y: last.y + Math.sin(angle) * dist,
                    nodeType: 'end' as const
                };
                nodes.push(newNode);
                stair.custom_stair.version = (stair.custom_stair.version || 0) + 1;
                updateStructure(selectedId, { properties: { ...selection.properties, stair } });
            }
        }
    };

    const handleHasTopLandingChange = (val: boolean) => {
        if (!selection.properties?.stair) return;
        const stair = { ...selection.properties.stair };
        if (stair.stair_type === 'custom' && stair.custom_stair) {
            stair.custom_stair.hasTopLanding = val;
            stair.custom_stair.version = (stair.custom_stair.version || 0) + 1;
        }
        updateStructure(selectedId, { properties: { ...selection.properties, stair } });
    };

    let bottomType = selection.properties?.stair?.bottom_type || 'stepped';
    if (isCustomStair) bottomType = selection.properties?.stair?.custom_stair?.bottomType || 'stepped';
    const turnDirection = selection.properties?.stair?.turn_direction || 'left';
    const defaultTurnMode = selection.properties?.stair?.custom_stair?.defaultTurnMode || 'landing';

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

            {/* ── Staircase: Convert to Custom ── */}
            {sType === 'staircase' && !isCustomStair && (
                <div style={{ marginTop: '6px' }}>
                    <button
                        onClick={convertToCustom}
                        style={{
                            width: '100%', border: `1px solid ${t.inputBorder}`, borderRadius: '4px',
                            padding: '6px 0', fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                            textAlign: 'center', background: '#fff', color: '#474646'
                        }}
                    >
                        Convert To Custom
                    </button>
                </div>
            )}

            {/* ── Staircase: Default Turn Mode ── */}
            {sType === 'staircase' && isCustomStair && (
                <div style={{ marginTop: '6px' }}>
                    <label style={fieldLabelSx}>Default Turn Mode</label>
                    <div style={{ display: 'flex', gap: '0' }}>
                        <button
                            onClick={() => handleDefaultTurnModeChange('landing')}
                            style={{
                                ...toggleBtnBase,
                                borderTopRightRadius: 0, borderBottomRightRadius: 0,
                                background: defaultTurnMode === 'landing' ? ACCENT : '#fff',
                                color: defaultTurnMode === 'landing' ? '#fff' : '#474646',
                                borderColor: defaultTurnMode === 'landing' ? ACCENT : t.inputBorder,
                            }}
                        >
                            Landing
                        </button>
                        <button
                            onClick={() => handleDefaultTurnModeChange('winder')}
                            style={{
                                ...toggleBtnBase,
                                borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 'none',
                                background: defaultTurnMode === 'winder' ? ACCENT : '#fff',
                                color: defaultTurnMode === 'winder' ? '#fff' : '#474646',
                                borderColor: defaultTurnMode === 'winder' ? ACCENT : t.inputBorder,
                            }}
                        >
                            Winder
                        </button>
                    </div>
                </div>
            )}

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

            {/* ── Staircase: Custom Landing Dimensions ── */}
            {sType === 'staircase' && isCustomStair && selection.properties.stair?.custom_stair?.nodes && (
                <div style={{ marginTop: '6px' }}>
                    {selection.properties.stair.custom_stair.nodes.map((node, i) => {
                        const nodes = selection.properties.stair!.custom_stair!.nodes;
                        // Only show for turn nodes (skip first)
                        if (i === 0) return null;
                        
                        // Skip last node UNLESS hasTopLanding is true
                        if (i === nodes.length - 1 && !selection.properties.stair!.custom_stair!.hasTopLanding) return null;
                        
                        // We also skip winders if we only want this for landings
                        if (node.turnMode === 'winder' || (!node.turnMode && defaultTurnMode === 'winder')) return null;

                        // Display name: 'Top Landing' for the last node, 'Landing {i}' otherwise
                        const landingName = i === nodes.length - 1 ? 'Top Landing' : `Landing ${i}`;

                        const w = node.landingWidth ?? selection.properties.stair!.custom_stair!.stairWidth;
                        const d = node.landingDepth ?? selection.properties.stair!.custom_stair!.stairWidth;

                        return (
                            <div key={node.id} style={{ marginTop: '8px', borderTop: `1px solid ${t.inputBorder}`, paddingTop: '8px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                                    <div style={{ fontSize: '11px', fontWeight: 600, color: '#474646' }}>{landingName}</div>
                                    <button 
                                        onClick={() => handleDeleteCustomNode(i)}
                                        style={{ background: 'none', border: 'none', color: '#ff4d4f', cursor: 'pointer', fontSize: '10px', padding: 0 }}
                                    >
                                        Delete
                                    </button>
                                </div>
                                <div style={{ display: 'flex', gap: '6px' }}>
                                    <div style={{ flex: 1 }}>
                                        <label style={fieldLabelSx}>Width</label>
                                        <div style={{ position: 'relative' }}>
                                            <input
                                                type="number"
                                                value={Math.round(toDisplay(w, unit) * 100) / 100}
                                                onChange={e => handleCustomNodeChange(i, 'landingWidth', e.target.value)}
                                                step="0.01" min="0" style={inputSx}
                                            />
                                        </div>
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <label style={fieldLabelSx}>Length</label>
                                        <div style={{ position: 'relative' }}>
                                            <input
                                                type="number"
                                                value={Math.round(toDisplay(d, unit) * 100) / 100}
                                                onChange={e => handleCustomNodeChange(i, 'landingDepth', e.target.value)}
                                                step="0.01" min="0" style={inputSx}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* ── Staircase: End with Landing & Add Flight ── */}
            {sType === 'staircase' && isCustomStair && (
                <>
                    <div style={{ marginTop: '6px' }}>
                        <label style={fieldLabelSx}>End with Landing</label>
                        <div style={{ display: 'flex', gap: '0' }}>
                            <button
                                onClick={() => handleHasTopLandingChange(true)}
                                style={{
                                    ...toggleBtnBase,
                                    borderTopRightRadius: 0, borderBottomRightRadius: 0,
                                    background: selection.properties.stair?.custom_stair?.hasTopLanding ? ACCENT : '#fff',
                                    color: selection.properties.stair?.custom_stair?.hasTopLanding ? '#fff' : '#474646',
                                    borderColor: selection.properties.stair?.custom_stair?.hasTopLanding ? ACCENT : t.inputBorder,
                                }}
                            >
                                Yes
                            </button>
                            <button
                                onClick={() => handleHasTopLandingChange(false)}
                                style={{
                                    ...toggleBtnBase,
                                    borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 'none',
                                    background: !selection.properties.stair?.custom_stair?.hasTopLanding ? ACCENT : '#fff',
                                    color: !selection.properties.stair?.custom_stair?.hasTopLanding ? '#fff' : '#474646',
                                    borderColor: !selection.properties.stair?.custom_stair?.hasTopLanding ? ACCENT : t.inputBorder,
                                }}
                            >
                                No
                            </button>
                        </div>
                    </div>

                    <div style={{ marginTop: '12px' }}>
                        <button
                            onClick={handleAddCustomFlight}
                            style={{
                                width: '100%', border: `1px solid ${t.inputBorder}`, borderRadius: '4px',
                                padding: '8px 0', fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                                textAlign: 'center', background: '#f5f5f5', color: '#474646'
                            }}
                        >
                            + Add Flight (6 steps)
                        </button>
                    </div>
                </>
            )}
        </div>
    );
};
