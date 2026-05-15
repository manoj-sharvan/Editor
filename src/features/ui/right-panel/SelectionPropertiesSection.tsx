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

    const deleteWall = useSceneStore(s => s.deleteWall);
    const deleteArea = useSceneStore(s => s.deleteArea);
    const deleteExternalArea = useSceneStore(s => s.deleteExternalArea);
    const deleteItem = useSceneStore(s => s.deleteItem);
    const deleteHole = useSceneStore(s => s.deleteHole);
    const deleteStructure = useSceneStore(s => s.deleteStructure);
    const deleteCustomLight = useSceneStore(s => s.deleteCustomLight);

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
        useUIStore.getState().clearSelection();
    };

    const hasSelection = selectedId !== null && selectedType !== null;

    const getTitle = () => {
        if (!hasSelection) return 'SELECT PROPERTIES';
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
            {hasSelection ? (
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
                </div>
            ) : (
                /* ── Default: no selection ── */
                <div style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center',
                    padding: '20px 12px', color: t.textMuted, textAlign: 'center', gap: '10px'
                }}>
                    <div style={{
                        width: 40, height: 40, borderRadius: '50%',
                        border: `2px solid rgba(${t.accentRgb}, 0.2)`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                        <Info size={20} strokeWidth={1.5} color={t.textMuted} />
                    </div>
                    <p style={{ fontSize: '12px', margin: 0, lineHeight: 1.5 }}>
                        Select a wall, area or furniture to edit properties
                    </p>
                </div>
            )}
        </CollapsibleSection>
    );
});
