import React, { useCallback, useState } from 'react';
import { TextureCategorySelector, TextureGrid } from '../shared';
import { useTextureStore } from '../../../store/textureStore';
import type { TextureCategory, TextureLibraryItem, WallSide, TextureTab } from '../shared/editorTypes';
import type { LineMaterial } from '../../../core/models/Line';
import { ArrowBack } from '@mui/icons-material';

interface MaterialEditorLeftPanelProps {
    currentMaterial: LineMaterial;
    onTextureSelect: (texture: TextureLibraryItem) => void;
    onColorChange: (color: string) => void;
    onColorClear: () => void;
    onClose: () => void;
    /** Present only in 2D mode — when provided, the side toggle is shown */
    side?: WallSide;
    onSideChange?: (side: WallSide) => void;
}

export const MaterialEditorLeftPanel: React.FC<MaterialEditorLeftPanelProps> = React.memo(({
    currentMaterial,
    onTextureSelect,
    onColorChange,
    onColorClear,
    onClose,
    side,
    onSideChange,
}) => {
    const [activeTab, setActiveTab] = useState<TextureTab>('textures');
    const [selectedTextureId, setSelectedTextureId] = useState<number | null>(null);
    const fetchLibrary = useTextureStore(s => s.fetchLibraryByCategory);
    const storeCategoryId = useTextureStore(s => s.selectedCategoryId);
    const [localCategoryId, setLocalCategoryId] = useState<number | null>(null);
    const selectedCategoryId = localCategoryId ?? storeCategoryId;

    const handleCategorySelect = useCallback((cat: TextureCategory) => {
        setLocalCategoryId(cat.textureCategory_Id);
        fetchLibrary(cat.textureCategory_Id);
    }, [fetchLibrary]);

    const handleTextureSelect = useCallback((tex: TextureLibraryItem) => {
        setSelectedTextureId(tex.textureLibrary_Id);
        onTextureSelect(tex);
    }, [onTextureSelect]);

    return (
        <div style={panelStyle}>
            {/* Header */}
            <div style={headerStyle}>
                <button onClick={onClose} style={backBtnStyle} aria-label="Back">
                    <ArrowBack style={{ fontSize: 18 }} />
                </button>
                <div style={{ paddingLeft: 8 }}>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#1E293B', fontFamily: "'Nunito', sans-serif", marginBottom: 4 }}>Textures</div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748B' }}>Select texture and color</div>
                </div>
            </div>

            {/* Side Toggle — shown only in 2D mode */}
            {onSideChange && side && (
                <div style={sectionStyle}>
                    <div style={sectionLabelStyle}>Surface Side</div>
                    <div style={toggleGroupStyle}>
                        <ToggleBtn active={side === 'inner'} label="Side 1 (Inner)" onClick={() => onSideChange('inner')} />
                        <ToggleBtn active={side === 'outer'} label="Side 2 (Outer)" onClick={() => onSideChange('outer')} />
                    </div>
                </div>
            )}

            {/* Textures / Color Tabs */}
            <div style={{ borderBottom: '1px solid #E5E7EB' }}>
                <div style={tabRowStyle}>
                    <TabBtn active={activeTab === 'textures'} label="Textures" onClick={() => setActiveTab('textures')} />
                    <TabBtn active={activeTab === 'color'} label="Color" onClick={() => setActiveTab('color')} />
                </div>
            </div>

            {/* Scrollable content area */}
            <div style={scrollAreaStyle}>
                {activeTab === 'textures' ? (
                    <div style={{ padding: 24 }}>
                        <TextureCategorySelector
                            selectedCategoryId={selectedCategoryId}
                            onSelect={handleCategorySelect}
                        />

                        {/* Divider */}
                        <div style={{ borderTop: '1px solid rgba(0,0,0,0.12)', margin: '20px 0' }} />

                        <TextureGrid
                            selectedTextureId={selectedTextureId}
                            onSelect={handleTextureSelect}
                        />

                        {/* Color section at bottom */}
                        <div style={{ marginTop: 24 }}>
                            <div style={sectionLabelStyle}>Color</div>
                            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                                <input
                                    type="color"
                                    value={currentMaterial.color ? `#${currentMaterial.color.replace('#', '')}` : '#333333'}
                                    onChange={e => onColorChange(e.target.value)}
                                    style={colorInputStyle}
                                />
                                <button onClick={onColorClear} style={noColorBtnStyle}>No Color</button>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div style={{ padding: 24 }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748B', marginBottom: 16 }}>
                            Select a color for the surface
                        </div>
                        <input
                            type="color"
                            value={currentMaterial.color ? `#${currentMaterial.color.replace('#', '')}` : '#333333'}
                            onChange={e => onColorChange(e.target.value)}
                            style={{ ...colorInputStyle, width: '100%', height: 60 }}
                        />
                    </div>
                )}
            </div>
        </div>
    );
});

MaterialEditorLeftPanel.displayName = 'MaterialEditorLeftPanel';

/* ── Sub-components ── */

const ToggleBtn: React.FC<{ active: boolean; label: string; onClick: () => void }> = React.memo(({ active, label, onClick }) => (
    <button
        onClick={onClick}
        style={{
            flex: 1,
            padding: '8px 0',
            fontSize: '0.875rem',
            fontWeight: 600,
            color: active ? '#fff' : '#64748B',
            background: active ? '#29B0A1' : 'transparent',
            border: active ? '1px solid #29B0A1' : '1px solid #d1d5db',
            borderRadius: 0,
            cursor: 'pointer',
            transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
            textTransform: 'none' as const,
            fontFamily: "'Nunito', sans-serif",
        }}
    >
        {label}
    </button>
));

const TabBtn: React.FC<{ active: boolean; label: string; onClick: () => void }> = React.memo(({ active, label, onClick }) => (
    <button
        onClick={onClick}
        style={{
            flex: 1,
            background: 'none',
            border: 'none',
            borderBottom: active ? '3px solid #29B0A1' : '3px solid transparent',
            color: active ? '#29B0A1' : '#64748B',
            fontWeight: active ? 700 : 600,
            fontSize: '0.875rem',
            padding: '12px 0',
            minHeight: 48,
            cursor: 'pointer',
            transition: 'color 0.2s, border-color 0.2s',
            textTransform: 'none' as const,
            fontFamily: "'Nunito', sans-serif",
        }}
    >
        {label}
    </button>
));

/* ── Styles ── */

const panelStyle: React.CSSProperties = {
    width: 300,
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    background: '#FFFFFF',
    boxShadow: '10px 0 50px -15px rgba(0,0,0,0.15)',
    zIndex: 100,
    flexShrink: 0,
    overflow: 'hidden',
    fontFamily: "'Nunito', sans-serif",
};

const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    padding: '24px 24px 24px 16px',
    borderBottom: '1px solid #E5E7EB',
};

const backBtnStyle: React.CSSProperties = {
    background: '#fff',
    border: '1px solid rgba(0,0,0,0.05)',
    cursor: 'pointer',
    color: '#1E293B',
    padding: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '50%',
    width: 36,
    height: 36,
    boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)',
    transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
    flexShrink: 0,
};

const sectionStyle: React.CSSProperties = {
    padding: 16,
    borderBottom: '1px solid #E5E7EB',
};

const sectionLabelStyle: React.CSSProperties = {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#64748B',
    marginBottom: 8,
    display: 'block',
};

const toggleGroupStyle: React.CSSProperties = {
    display: 'flex',
    borderRadius: 6,
    overflow: 'hidden',
    border: '1px solid #d1d5db',
};

const tabRowStyle: React.CSSProperties = {
    display: 'flex',
};

const scrollAreaStyle: React.CSSProperties = {
    flex: 1,
    overflowY: 'auto',
    overflowX: 'hidden',
};

const colorInputStyle: React.CSSProperties = {
    width: 64,
    height: 40,
    border: '1px solid #E5E7EB',
    borderRadius: 8,
    cursor: 'pointer',
    padding: 2,
};

const noColorBtnStyle: React.CSSProperties = {
    background: '#fff',
    border: '1px solid #E5E7EB',
    borderRadius: 8,
    padding: '8px 16px',
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#64748B',
    cursor: 'pointer',
    transition: 'all 0.15s',
    fontFamily: "'Nunito', sans-serif",
};
