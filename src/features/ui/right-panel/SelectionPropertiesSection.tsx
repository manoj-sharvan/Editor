import React, { memo } from 'react';
import { Settings, Trash2, Info } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { useSceneStore } from '../../../store/sceneStore';
import { CollapsibleSection } from './CollapsibleSection';
import type { ThemeTokens } from './theme';

import { LinePropertiesSection } from './components/LinePropertiesSection';
import { AreaPropertiesSection } from './components/AreaPropertiesSection';
import { ItemPropertiesSection } from './components/ItemPropertiesSection';
import { HolePropertiesSection } from './components/HolePropertiesSection';
import { ExternalAreaPropertiesSection } from './components/ExternalAreaPropertiesSection';
import { StructurePropertiesSection } from './components/StructurePropertiesSection';
import { CustomLightPropertiesSection } from './components/CustomLightPropertiesSection';
import { GroupPropertiesSection } from './components/GroupPropertiesSection';
import { SliderValueInput } from './components/SliderValueInput';

interface SelectionPropertiesSectionProps {
    t: ThemeTokens;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
    inputWrapperStyle: React.CSSProperties;
    rangeInputStyle: React.CSSProperties;
    valStyle: React.CSSProperties;
    valInputStyle: React.CSSProperties;
    unitLabelStyle: React.CSSProperties;
}

export const SelectionPropertiesSection: React.FC<SelectionPropertiesSectionProps> = memo(({
    t, rowStyle, labelStyle, inputWrapperStyle, rangeInputStyle, valStyle, valInputStyle, unitLabelStyle
}) => {
    // Only subscribe to scalar IDs and Types!
    // This PREVENTS the entire panel from re-rendering when you drag an item around or change a slider.
    const selectedId = useUIStore(s => s.selectedId);
    const selectedType = useUIStore(s => s.selectedType);
    const selectedFace = useUIStore(s => s.selectedFace);
    const unit = useUIStore(s => s.unit);
    const multiSelection = useUIStore(s => s.multiSelection);

    const activeLayer = useSceneStore(s => s.activeLayer);
    const updateLayer = useSceneStore(s => s.updateLayer);
    const createGroup = useSceneStore(s => s.createGroup);
    const openEditorDialog = useUIStore(s => s.openEditorDialog);

    const deleteWall = useSceneStore(s => s.deleteWall);
    const deleteArea = useSceneStore(s => s.deleteArea);
    const deleteExternalArea = useSceneStore(s => s.deleteExternalArea);
    const deleteItem = useSceneStore(s => s.deleteItem);
    const deleteHole = useSceneStore(s => s.deleteHole);
    const deleteStructure = useSceneStore(s => s.deleteStructure);
    const deleteCustomLight = useSceneStore(s => s.deleteCustomLight);
    const deleteGroup = useSceneStore(s => s.deleteGroup);

    const handleDelete = () => {
        if (!selectedId || !selectedType) return;
        if (['wall', 'face'].includes(selectedType)) deleteWall(selectedId);
        if (selectedType === 'area') deleteArea(selectedId);
        if (selectedType === 'external_area') deleteExternalArea(selectedId);
        if (selectedType === 'item') deleteItem(selectedId);
        if (selectedType === 'hole') {
            const hole = useSceneStore.getState().activeLayer.holes[selectedId];
            if (hole && hole.line) deleteHole(hole.line, selectedId);
        }
        if (selectedType === 'structure') deleteStructure(selectedId);
        if (selectedType === 'customLight') deleteCustomLight(selectedId);
        if (selectedType === 'group') deleteGroup(selectedId);
        useUIStore.getState().clearSelection();
    };

    const isMultiSelect = multiSelection && multiSelection.length > 1;
    const hasSelection = selectedId !== null && selectedType !== null;

    const getTitle = () => {
        if (isMultiSelect) return 'MULTI-SELECTION PROPERTIES';
        if (!hasSelection) return 'FLOOR PROPERTIES';
        if (selectedType === 'face') return `FACE: ${selectedFace?.toUpperCase()}`;
        if (selectedType === 'external_area') return 'SITE AREA PROPERTIES';
        if (selectedType === 'customLight') return 'LIGHT PROPERTIES';
        return `${selectedType?.toUpperCase()} PROPERTIES`;
    };

    return (
        <CollapsibleSection
            title={getTitle()}
            icon={<Settings size={14} />}
            defaultOpen={true}
            t={t}
        >
            {isMultiSelect ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ fontSize: '12px', color: t.textMuted, marginBottom: '8px' }}>
                        Selected: <strong>{multiSelection.length}</strong> items
                    </div>
                    {(() => {
                        const filtered = multiSelection.filter(e => e.type === 'item' || e.type === 'structure') as Array<{ id: string; type: 'item' | 'structure' }>;
                        const canGroup = filtered.length >= 2;
                        return (
                            <button
                                disabled={!canGroup}
                                onClick={() => {
                                    const newId = createGroup(filtered);
                                    useUIStore.getState().clearSelection();
                                    if (newId) {
                                        useUIStore.getState().select('group', newId);
                                    }
                                }}
                                style={{
                                    width: '100%',
                                    marginTop: '12px',
                                    background: canGroup ? '#3B82F6' : t.inputBg,
                                    color: canGroup ? '#FFFFFF' : t.textMuted,
                                    border: `1px solid ${canGroup ? '#3B82F6' : t.inputBorder}`,
                                    padding: '8px 12px',
                                    borderRadius: '6px',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    cursor: canGroup ? 'pointer' : 'not-allowed',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '6px'
                                }}
                            >
                                Group Selection
                            </button>
                        );
                    })()}
                    <button
                        onClick={() => {
                            useSceneStore.getState().mutate(state => {
                                for (const ent of multiSelection) {
                                    if (ent.type === 'item') delete state.items[ent.id];
                                    else if (ent.type === 'structure') delete state.structures[ent.id];
                                }
                            }, true);
                            useUIStore.getState().clearSelection();
                        }}
                        style={{
                            width: '100%',
                            marginTop: '8px',
                            background: '#FEF2F2',
                            color: '#EF4444',
                            border: '1px solid #FECACA',
                            padding: '8px 12px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px'
                        }}
                    >
                        <Trash2 size={12} /> Delete Selection
                    </button>
                </div>
            ) : hasSelection ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                        <span style={{
                            fontSize: '10px', color: t.textMuted, fontFamily: 'monospace',
                            background: t.inputBg, padding: '2px 6px', borderRadius: '4px',
                            border: `1px solid ${t.inputBorder}`
                        }}>
                            ID: {selectedId?.slice(0, 8)}
                        </span>
                        {selectedType !== 'vertex' && (
                            <button
                                onClick={handleDelete}
                                style={{
                                    background: '#FEF2F2', color: '#EF4444', border: '1px solid #FECACA',
                                    padding: '4px 8px', borderRadius: '6px', fontSize: '10px', cursor: 'pointer',
                                    display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600
                                }}
                            >
                                <Trash2 size={10} /> Delete
                            </button>
                        )}
                    </div>

                    {(selectedType === 'wall' || selectedType === 'face') && (
                        <LinePropertiesSection
                            selectedId={selectedId!}
                            rowStyle={rowStyle}
                            labelStyle={labelStyle}
                            inputWrapperStyle={inputWrapperStyle}
                            rangeInputStyle={rangeInputStyle}
                            valInputStyle={valInputStyle}
                            unitLabelStyle={unitLabelStyle}
                            unit={unit}
                        />
                    )}

                    {selectedType === 'area' && (
                        <AreaPropertiesSection
                            selectedId={selectedId!}
                            t={t}
                            rowStyle={rowStyle}
                            labelStyle={labelStyle}
                            inputWrapperStyle={inputWrapperStyle}
                            rangeInputStyle={rangeInputStyle}
                            valInputStyle={valInputStyle}
                            unitLabelStyle={unitLabelStyle}
                            unit={unit}
                        />
                    )}

                    {selectedType === 'external_area' && (
                        <ExternalAreaPropertiesSection
                            selectedId={selectedId!}
                            t={t}
                            rowStyle={rowStyle}
                            labelStyle={labelStyle}
                            inputWrapperStyle={inputWrapperStyle}
                            rangeInputStyle={rangeInputStyle}
                            valInputStyle={valInputStyle}
                            unitLabelStyle={unitLabelStyle}
                            unit={unit}
                        />
                    )}

                    {selectedType === 'item' && (
                        <ItemPropertiesSection
                            selectedId={selectedId!}
                            t={t}
                            rowStyle={rowStyle}
                            labelStyle={labelStyle}
                            inputWrapperStyle={inputWrapperStyle}
                            rangeInputStyle={rangeInputStyle}
                            valInputStyle={valInputStyle}
                            unitLabelStyle={unitLabelStyle}
                            unit={unit}
                        />
                    )}

                    {selectedType === 'hole' && (
                        <HolePropertiesSection
                            selectedId={selectedId!}
                            t={t}
                            rowStyle={rowStyle}
                            labelStyle={labelStyle}
                            inputWrapperStyle={inputWrapperStyle}
                            rangeInputStyle={rangeInputStyle}
                            valInputStyle={valInputStyle}
                            unitLabelStyle={unitLabelStyle}
                            unit={unit}
                        />
                    )}

                    {selectedType === 'structure' && (
                        <StructurePropertiesSection
                            selectedId={selectedId!}
                            t={t}
                            rowStyle={rowStyle}
                            labelStyle={labelStyle}
                            inputWrapperStyle={inputWrapperStyle}
                            rangeInputStyle={rangeInputStyle}
                            valStyle={valStyle}
                            unit={unit}
                        />
                    )}

                    {selectedType === 'customLight' && (
                        <CustomLightPropertiesSection
                            selectedId={selectedId!}
                            t={t}
                            rowStyle={rowStyle}
                            labelStyle={labelStyle}
                            inputWrapperStyle={inputWrapperStyle}
                            rangeInputStyle={rangeInputStyle}
                            valInputStyle={valInputStyle}
                            unitLabelStyle={unitLabelStyle}
                            unit={unit}
                        />
                    )}

                    {selectedType === 'group' && (
                        <GroupPropertiesSection
                            selectedId={selectedId!}
                            t={t}
                            rowStyle={rowStyle}
                            labelStyle={labelStyle}
                            inputWrapperStyle={inputWrapperStyle}
                            rangeInputStyle={rangeInputStyle}
                            valInputStyle={valInputStyle}
                            unitLabelStyle={unitLabelStyle}
                            unit={unit}
                        />
                    )}
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={rowStyle}>
                        <span style={labelStyle}>Floor Name</span>
                        <div style={inputWrapperStyle}>
                            <input
                                type="text"
                                value={activeLayer.name}
                                onChange={(e) => updateLayer(activeLayer.id, { name: e.target.value })}
                                style={valInputStyle}
                            />
                        </div>
                    </div>
                    <div style={rowStyle}>
                        <span style={labelStyle}>Altitude</span>
                        <div style={inputWrapperStyle}>
                            <SliderValueInput
                                value={activeLayer.altitude}
                                unit={unit}
                                onChange={(val) => updateLayer(activeLayer.id, { altitude: val })}
                                style={valInputStyle}
                                unitLabelStyle={unitLabelStyle}
                            />
                        </div>
                    </div>
                    <button
                        onClick={() => openEditorDialog('floor_editor', activeLayer.id)}
                        style={{
                            width: '100%',
                            marginTop: '12px',
                            background: '#3B82F6',
                            color: '#FFFFFF',
                            border: 'none',
                            padding: '8px 12px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px',
                            boxShadow: '0 1px 2px rgba(0, 0, 0, 0.05)'
                        }}
                    >
                        Open Floor Editor
                    </button>
                </div>
            )}
        </CollapsibleSection>
    );
});
