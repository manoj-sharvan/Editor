import React, { useEffect, useRef, useCallback } from 'react';
import { useTextureStore } from '../../../store/textureStore';
import type { TextureCategory } from './editorTypes';

interface TextureCategorySelectorProps {
    selectedCategoryId: number | null;
    onSelect: (category: TextureCategory) => void;
}

/**
 * Horizontal scrollable category selector with thumbnail icons.
 * Shared across Wall/Floor/Ceiling/Material editors.
 */
export const TextureCategorySelector: React.FC<TextureCategorySelectorProps> = React.memo(({
    selectedCategoryId,
    onSelect,
}) => {
    const categories = useTextureStore(s => s.categories);
    const loading = useTextureStore(s => s.categoriesLoading);
    const fetchCategories = useTextureStore(s => s.fetchCategories);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => { fetchCategories(); }, [fetchCategories]);

    const handleScroll = useCallback((dir: 'left' | 'right') => {
        scrollRef.current?.scrollBy({ left: dir === 'left' ? -160 : 160, behavior: 'smooth' });
    }, []);

    if (loading) {
        return (
            <div style={{ display: 'flex', gap: 8, padding: '4px 0' }}>
                {[0, 1, 2].map(i => (
                    <div key={i} style={{ width: 56, height: 56, borderRadius: '50%', background: '#e5e7eb', animation: 'pulse 1.5s infinite' }} />
                ))}
            </div>
        );
    }

    if (!categories.length) return null;

    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, position: 'relative' }}>
            <button
                onClick={() => handleScroll('left')}
                style={navBtnStyle}
                aria-label="Scroll left"
            >
                ‹
            </button>
            <div
                ref={scrollRef}
                style={{
                    display: 'flex',
                    gap: 10,
                    overflowX: 'auto',
                    scrollbarWidth: 'none',
                    flex: 1,
                    padding: '4px 0',
                }}
            >
                {categories.map(cat => {
                    const isActive = cat.textureCategory_Id === selectedCategoryId;
                    return (
                        <button
                            key={cat.textureCategory_Id}
                            onClick={() => onSelect(cat)}
                            title={cat.textureCategoryName}
                            style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: 4,
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                padding: 2,
                                flexShrink: 0,
                                opacity: isActive ? 1 : 0.7,
                            }}
                        >
                            <div style={{
                                width: 48,
                                height: 48,
                                borderRadius: '50%',
                                overflow: 'hidden',
                                border: isActive ? '2.5px solid #29B0A1' : '2px solid transparent',
                                transition: 'border-color 0.15s',
                            }}>
                                {cat.thumbnailIcon ? (
                                    <img
                                        src={resolveThumbUrl(cat.thumbnailIcon)}
                                        alt={cat.textureCategoryName}
                                        loading="lazy"
                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                    />
                                ) : (
                                    <div style={{ width: '100%', height: '100%', background: '#d1d5db', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: '#6b7280' }}>
                                        {cat.textureCategoryName.charAt(0)}
                                    </div>
                                )}
                            </div>
                            <span style={{
                                fontSize: 10,
                                color: isActive ? '#29B0A1' : '#6b7280',
                                maxWidth: 56,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                fontWeight: isActive ? 600 : 400,
                            }}>
                                {cat.textureCategoryName}
                            </span>
                        </button>
                    );
                })}
            </div>
            <button
                onClick={() => handleScroll('right')}
                style={navBtnStyle}
                aria-label="Scroll right"
            >
                ›
            </button>
        </div>
    );
});

TextureCategorySelector.displayName = 'TextureCategorySelector';

function resolveThumbUrl(url: string): string {
    if (url.startsWith('http') || url.startsWith('blob:') || url.startsWith('data:')) {
        const key = import.meta.env.VITE_BLOB_KEY || '';
        if (key && url.startsWith('http') && !url.includes('sig=')) return `${url}${key}`;
        return url;
    }
    const base = import.meta.env.VITE_BLOB_BASE_URL || '';
    const key = import.meta.env.VITE_BLOB_KEY || '';
    const b = base.endsWith('/') ? base : `${base}/`;
    const r = url.startsWith('/') ? url.substring(1) : url;
    return `${b}${r}${key}`;
}

const navBtnStyle: React.CSSProperties = {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    fontSize: 20,
    color: '#9ca3af',
    padding: '0 2px',
    lineHeight: 1,
    flexShrink: 0,
};
