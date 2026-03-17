import React, { memo } from 'react';
import { Map } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { CollapsibleSection } from './CollapsibleSection';
import { FurnitureCatalog } from '../FurnitureCatalog';
import type { ThemeTokens } from './theme';
import type { Unit } from '../../../core/utils/units';

interface ViewSettingsSectionProps {
    t: ThemeTokens;
    rowStyle: React.CSSProperties;
    labelStyle: React.CSSProperties;
}

export const ViewSettingsSection: React.FC<ViewSettingsSectionProps> = memo(({
    t, rowStyle, labelStyle
}) => {
    const unit = useUIStore(s => s.unit);
    const setUnit = useUIStore(s => s.setUnit);
    const gridVisible = useUIStore(s => s.gridVisible);
    const snapToGrid = useUIStore(s => s.snapToGrid);
    const toggleGrid = useUIStore(s => s.toggleGrid);
    const toggleSnapGrid = useUIStore(s => s.toggleSnapGrid);
    const hideCeilingFromAbove = useUIStore(s => s.hideCeilingFromAbove);
    const toggleCeilingHideFromAbove = useUIStore(s => s.toggleCeilingHideFromAbove);
    const showFloorList = useUIStore(s => s.showFloorList);
    const toggleFloorList = useUIStore(s => s.toggleFloorList);
    const showFurnitureCatalog = useUIStore(s => s.showFurnitureCatalog);
    const toggleFurnitureCatalog = useUIStore(s => s.toggleFurnitureCatalog);
    const wallTransparency = useUIStore(s => s.wallTransparency);
    const toggleWallTransparency = useUIStore(s => s.toggleWallTransparency);

    return (
        <CollapsibleSection title="VIEW SETTINGS" icon={<Map size={14} />} defaultOpen={true} t={t}>
            <div style={rowStyle}>
                <label style={labelStyle}>Units</label>
                <select
                    className="zlendo-select"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as Unit)}
                >
                    <option value="mm">Millimeters</option>
                    <option value="cm">Centimeters</option>
                    <option value="m">Meters</option>
                    <option value="inch">Inches</option>
                    <option value="ft">Feet</option>
                </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '10px' }}>
                <button
                    className={`zlendo-btn ${gridVisible ? 'active' : ''}`}
                    onClick={toggleGrid}
                    style={{
                        borderRadius: '8px', padding: '8px 12px', fontWeight: 600,
                        fontSize: '12px',
                    }}
                >
                    Grid
                </button>
                <button
                    className={`zlendo-btn ${snapToGrid ? 'active' : ''}`}
                    onClick={toggleSnapGrid}
                    style={{
                        borderRadius: '8px', padding: '8px 12px', fontWeight: 600,
                        fontSize: '12px',
                    }}
                >
                    Snap
                </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '8px', marginTop: '8px' }}>
                <button className={`zlendo-btn ${wallTransparency ? 'active' : ''}`} onClick={toggleWallTransparency}>Wall Transparency</button>
                <button className={`zlendo-btn ${hideCeilingFromAbove ? 'active' : ''}`} onClick={toggleCeilingHideFromAbove}>Hide Ceilings Above</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '8px' }}>
                <button className={`zlendo-btn ${showFloorList ? 'active' : ''}`} onClick={toggleFloorList}>Floors</button>
                <button className={`zlendo-btn ${showFurnitureCatalog ? 'active' : ''}`} onClick={toggleFurnitureCatalog}>Models</button>
            </div>

            {/* ─────── FURNITURE CATALOG ─────── */}
            {showFurnitureCatalog && (
                <div style={{ marginTop: '4px' }}>
                    <FurnitureCatalog />
                </div>
            )}
        </CollapsibleSection>
    );
});
