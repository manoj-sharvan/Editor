import React, { memo } from 'react';
import { Layers, Plus } from 'lucide-react';
import { useSceneStore } from '../../../store/sceneStore';
import { CollapsibleSection } from './CollapsibleSection';
import type { ThemeTokens } from './theme';

interface FloorsSectionProps {
    t: ThemeTokens;
}

export const FloorsSection: React.FC<FloorsSectionProps> = memo(({ t }) => {
    // Select specific values needed directly so we don't rerender when project nodes change
    const floorsMap = useSceneStore(s => s.project.floors); 
    const activeFloorId = useSceneStore(s => s.project.activeFloorId);
    
    // Actions
    const setActiveFloor = useSceneStore(s => s.setActiveFloor);
    const addFloor = useSceneStore(s => s.addFloor);

    return (
        <CollapsibleSection title="FLOORS" icon={<Layers size={14} />} defaultOpen={true} t={t}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <button
                    onClick={() => addFloor()}
                    style={{
                        width: '100%', padding: '8px',
                        background: `rgba(${t.accentRgb}, 0.08)`,
                        color: t.accent,
                        border: `1.5px solid rgba(${t.accentRgb}, 0.2)`,
                        borderRadius: '8px', fontSize: '12px', fontWeight: 600,
                        display: 'flex', justifyContent: 'center', alignItems: 'center',
                        gap: '6px', cursor: 'pointer',
                        transition: 'all 0.2s',
                    }}
                >
                    <Plus size={14} /> Add Floor
                </button>
                {Object.values(floorsMap).map(f => (
                    <div
                        key={f.id}
                        onClick={() => setActiveFloor(f.id)}
                        style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            padding: '10px 12px', borderRadius: '8px', cursor: 'pointer',
                            background: f.id === activeFloorId ? t.floorItemBgActive : t.floorItemBg,
                            border: f.id === activeFloorId ? t.floorItemBorderActive : t.floorItemBorder,
                            transition: 'all 0.2s',
                        }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div style={{
                                width: '12px', height: '12px', borderRadius: '50%',
                                background: f.id === activeFloorId ? t.accent : f.color,
                                boxShadow: f.id === activeFloorId ? `0 0 8px rgba(${t.accentRgb}, 0.4)` : 'none',
                            }} />
                            <span style={{ fontSize: '13px', fontWeight: 600, color: t.floorItemText }}>{f.name}</span>
                        </div>
                        <span style={{ fontSize: '11px', color: t.floorItemSub }}>Elev {f.elevation}cm</span>
                    </div>
                ))}
            </div>
        </CollapsibleSection>
    );
});
