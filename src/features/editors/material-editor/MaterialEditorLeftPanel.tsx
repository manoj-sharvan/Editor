import React, { useCallback, useEffect, useState, useMemo, useDeferredValue, useRef } from 'react';
import { TextureCategorySelector, TextureGrid } from '../shared';
import { useTextureStore } from '../../../store/textureStore';
import type { TextureCategory, TextureLibraryItem, WallSide, TextureTab, EditorMode } from '../shared/editorTypes';
import type { LineMaterial } from '../../../core/models/Line';
import { ArrowBack, Search, Close } from '@mui/icons-material';
import { PaintColorSelector } from './PaintColorSelector';

interface MaterialEditorLeftPanelProps {
    currentMaterial: LineMaterial;
    onTextureSelect: (texture: TextureLibraryItem) => void;
    onColorChange: (color: string) => void;
    onColorClear: () => void;
    onClose: () => void;
    /** Present only in 2D wall mode — when provided, the side toggle is shown */
    side?: WallSide;
    onSideChange?: (side: WallSide) => void;
    editorMode?: EditorMode;
    activeTab?: TextureTab;
    onTabChange?: (tab: TextureTab) => void;
    /** When a custom shape is selected, pass its mapUrl so we can highlight the matching texture. */
    selectedShapeMapUrl?: string | null;
}

export const MaterialEditorLeftPanel: React.FC<MaterialEditorLeftPanelProps> = React.memo(({
    currentMaterial,
    onTextureSelect,
    onColorChange,
    onColorClear,
    onClose,
    side,
    onSideChange,
    activeTab,
    onTabChange,
    selectedShapeMapUrl = null,
}) => {
    const [localActiveTab, setLocalActiveTab] = useState<TextureTab>('textures');
    const [selectedTextureId, setSelectedTextureId] = useState<number | null>(null);
    const fetchLibrary = useTextureStore(s => s.fetchLibraryByCategory);
    const storeCategoryId = useTextureStore(s => s.selectedCategoryId);
    const libraryItems = useTextureStore(s => s.libraryItems);
    const libraryLoading = useTextureStore(s => s.libraryLoading);
    const categories = useTextureStore(s => s.categories);
    const allData = useTextureStore(s => s.allData);
    const allDataLoading = useTextureStore(s => s.allDataLoading);
    const categoriesLoading = useTextureStore(s => s.categoriesLoading);
    const categoriesLoaded = useTextureStore(s => s.categoriesLoaded);
    const fetchAllData = useTextureStore(s => s.fetchAllData);

    const [localCategoryId, setLocalCategoryId] = useState<number | 'all' | null>('all');
    const selectedCategoryId = localCategoryId ?? storeCategoryId ?? 'all';

    const lastTargetUrlRef = useRef<string | null>(null);
    const hasMatchedRef = useRef<boolean>(false);

    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearchQuery = useDeferredValue(searchQuery);

    // Fetch all textures on mount/categories load to support cross-category search and "All" category view
    useEffect(() => {
        if (categories.length > 0) {
            fetchAllData(categories);
        }
    }, [categories, fetchAllData]);

    const currentItems = useMemo(() => {
        if (selectedCategoryId === 'all') {
            return allData;
        }
        return libraryItems;
    }, [selectedCategoryId, allData, libraryItems]);

    const filteredItems = useMemo(() => {
        const query = deferredSearchQuery.trim().toLowerCase();
        if (!query) return currentItems;
        return currentItems.filter(t => {
            const name = t.textureLibraryName ? String(t.textureLibraryName).toLowerCase() : '';
            const tags = t.tags ? String(t.tags).toLowerCase() : '';
            return name.includes(query) || tags.includes(query);
        });
    }, [currentItems, deferredSearchQuery]);

    const isLoading = selectedCategoryId === 'all'
        ? (allDataLoading || categoriesLoading || !categoriesLoaded)
        : libraryLoading;

    // Sync texture highlight when a shape is selected/deselected
    useEffect(() => {
        // Determine which mapUrl to match: selected shape's texture, or the floor's global texture
        const targetUrl = selectedShapeMapUrl || currentMaterial.mapUrl || '';

        // If targetUrl changed, reset matching flags
        if (lastTargetUrlRef.current !== targetUrl) {
            lastTargetUrlRef.current = targetUrl;
            hasMatchedRef.current = false;
        }

        if (!targetUrl) {
            setSelectedTextureId(null);
            if (!hasMatchedRef.current) {
                setLocalCategoryId('all');
                hasMatchedRef.current = true;
            }
            return;
        }

        const lookupSource = allData.length > 0 ? allData : libraryItems;
        if (lookupSource.length === 0) {
            return;
        }

        const match = lookupSource.find(tex => {
            const urls = tex.low_Resolution_Url || [];
            const thumbUrl = tex.thumbnailIcon || '';
            return urls.some(u => u.includes(targetUrl) || targetUrl.includes(u)) ||
                thumbUrl.includes(targetUrl) ||
                targetUrl.includes(thumbUrl);
        });

        if (match) {
            setSelectedTextureId(match.textureLibrary_Id);
            if (!hasMatchedRef.current) {
                setLocalCategoryId(match.textureCategoryId);
                fetchLibrary(match.textureCategoryId);
                hasMatchedRef.current = true;
            }
        } else {
            const isLoaded = allData.length > 0 ? !allDataLoading : !libraryLoading;
            if (isLoaded) {
                setSelectedTextureId(null);
                if (!hasMatchedRef.current) {
                    setLocalCategoryId('all');
                    hasMatchedRef.current = true;
                }
            }
        }
    }, [selectedShapeMapUrl, currentMaterial.mapUrl, libraryItems, allData, allDataLoading, libraryLoading]);

    const handleCategorySelect = useCallback((cat: TextureCategory | 'all') => {
        if (cat === 'all') {
            setLocalCategoryId('all');
        } else {
            setLocalCategoryId(cat.textureCategory_Id);
            fetchLibrary(cat.textureCategory_Id);
        }
    }, [fetchLibrary]);

    const handleTextureSelect = useCallback((tex: TextureLibraryItem) => {
        setSelectedTextureId(tex.textureLibrary_Id);
        onTextureSelect(tex);
    }, [onTextureSelect]);

    const resolvedTab = activeTab ?? localActiveTab;
    const handleTabChange = useCallback((tab: TextureTab) => {
        if (onTabChange) {
            onTabChange(tab);
            return;
        }
        setLocalActiveTab(tab);
    }, [onTabChange]);

    return (
        <div style={panelStyle}>
            {/* Header */}
            <div style={headerStyle}>
                <button onClick={onClose} style={backBtnStyle} aria-label="Back">
                    <ArrowBack style={{ fontSize: 18 }} />
                </button>
                <div style={{ paddingLeft: 8 }}>
                    <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#1E293B', fontFamily: "'Nunito', sans-serif", marginBottom: 2 }}>Material Editor</div>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748B' }}>Select texture and color</div>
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
                    <TabBtn active={resolvedTab === 'textures'} label="Textures" onClick={() => handleTabChange('textures')} />
                    <TabBtn active={resolvedTab === 'color'} label="Color" onClick={() => handleTabChange('color')} />
                </div>
            </div>            {/* Scrollable content area */}
            <div style={scrollAreaStyle}>
                {resolvedTab === 'textures' ? (
                    <React.Fragment>
                        {/* Search Input and Category Selector (Fixed) */}
                        <div style={{ padding: '12px 16px 0', flexShrink: 0 }}>
                            {/* Search Input */}
                            <div style={{ position: 'relative', marginBottom: 12 }}>
                                <span style={{
                                    position: 'absolute',
                                    left: 10,
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    color: '#94a3b8',
                                    pointerEvents: 'none',
                                }}>
                                    <Search style={{ fontSize: 18 }} />
                                </span>
                                <input
                                    type="text"
                                    placeholder={selectedCategoryId === 'all' ? 'Search textures...' : `Search ${categories.find(c => c.textureCategory_Id === selectedCategoryId)?.textureCategoryName.toLowerCase() || ''} textures...`}
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    style={{
                                        width: '100%',
                                        padding: '8px 10px 8px 34px',
                                        fontSize: '0.8rem',
                                        border: '1px solid #E5E7EB',
                                        borderRadius: 8,
                                        outline: 'none',
                                        fontFamily: "'Nunito', sans-serif",
                                        boxSizing: 'border-box',
                                        transition: 'border-color 0.15s, box-shadow 0.15s',
                                    }}
                                    onFocus={e => {
                                        e.target.style.borderColor = '#29B0A1';
                                        e.target.style.boxShadow = '0 0 0 2px rgba(41, 176, 161, 0.15)';
                                    }}
                                    onBlur={e => {
                                        e.target.style.borderColor = '#E5E7EB';
                                        e.target.style.boxShadow = 'none';
                                    }}
                                />
                                {searchQuery && (
                                    <button
                                        onClick={() => setSearchQuery('')}
                                        style={{
                                            position: 'absolute',
                                            right: 10,
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            background: 'none',
                                            border: 'none',
                                            cursor: 'pointer',
                                            color: '#94a3b8',
                                            padding: 0,
                                            display: 'flex',
                                            alignItems: 'center',
                                        }}
                                    >
                                        <Close style={{ fontSize: 16 }} />
                                    </button>
                                )}
                            </div>

                            <TextureCategorySelector
                                selectedCategoryId={selectedCategoryId}
                                onSelect={handleCategorySelect}
                            />

                            {/* Divider */}
                            <div style={{ borderTop: '1px solid rgba(0,0,0,0.12)', margin: '10px 0' }} />
                        </div>

                        {/* Texture Grid and Color Tint (Scrollable) */}
                        <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '0 16px 12px' }}>
                            <TextureGrid
                                selectedTextureId={selectedTextureId}
                                onSelect={handleTextureSelect}
                                items={filteredItems}
                                loading={isLoading}
                            />

                            {/* Color section at bottom */}
                            <div style={{ marginTop: 16 }}>
                                <div style={sectionLabelStyle}>Color</div>
                                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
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
                    </React.Fragment>
                ) : (
                    <div style={{ padding: '12px 16px', flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748B', marginBottom: 12 }}>
                            Select a color for the surface
                        </div>
                        <input
                            type="color"
                            value={currentMaterial.color ? `#${currentMaterial.color.replace('#', '')}` : '#333333'}
                            onChange={e => onColorChange(e.target.value)}
                            style={{ ...colorInputStyle, width: '100%', height: 40, flexShrink: 0 }}
                        />
                        
                        <PaintColorSelector 
                            onSelect={onColorChange} 
                            selectedColor={currentMaterial.color} 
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
            padding: '6px 0',
            fontSize: '0.8rem',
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
            fontSize: '0.8rem',
            padding: '8px 0',
            minHeight: 36,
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
    padding: '14px 16px',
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
    padding: '10px 16px',
    borderBottom: '1px solid #E5E7EB',
};

const sectionLabelStyle: React.CSSProperties = {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#64748B',
    marginBottom: 6,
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
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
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
