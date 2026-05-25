import React, { useEffect, useRef, useCallback } from 'react';
import { useTextureStore } from '../../../store/textureStore';
import { getFullImageUrl } from '../../../core/utils/imageUtils';
import type { TextureCategory } from './editorTypes';

interface TextureCategorySelectorProps {
    selectedCategoryId: number | 'all' | null;
    onSelect: (category: TextureCategory | 'all') => void;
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
    const activeBtnRef = useRef<HTMLButtonElement>(null);

    useEffect(() => { fetchCategories(); }, [fetchCategories]);

    useEffect(() => {
        if (activeBtnRef.current && scrollRef.current) {
            const container = scrollRef.current;
            const btn = activeBtnRef.current;
            const containerRect = container.getBoundingClientRect();
            const btnRect = btn.getBoundingClientRect();

            // If button is out of view (left or right), scroll it into center
            if (btnRect.left < containerRect.left || btnRect.right > containerRect.right) {
                btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
            }
        }
    }, [selectedCategoryId, categories]);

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
                <button
                    onClick={() => onSelect('all')}
                    ref={selectedCategoryId === 'all' ? activeBtnRef : null}
                    title="All"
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
                        opacity: selectedCategoryId === 'all' ? 1 : 0.7,
                    }}
                >
                    <div style={{
                        width: 48,
                        height: 48,
                        borderRadius: '50%',
                        overflow: 'hidden',
                        border: selectedCategoryId === 'all' ? '2.5px solid #29B0A1' : '2px solid transparent',
                        transition: 'border-color 0.15s',
                        background: selectedCategoryId === 'all' ? '#E6F4F2' : '#f3f4f6',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={selectedCategoryId === 'all' ? '#29B0A1' : '#6b7280'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="3" width="7" height="7" />
                            <rect x="14" y="3" width="7" height="7" />
                            <rect x="14" y="14" width="7" height="7" />
                            <rect x="3" y="14" width="7" height="7" />
                        </svg>
                    </div>
                    <span style={{
                        fontSize: 10,
                        color: selectedCategoryId === 'all' ? '#29B0A1' : '#6b7280',
                        maxWidth: 56,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        fontWeight: selectedCategoryId === 'all' ? 600 : 400,
                    }}>
                        All
                    </span>
                </button>
                {categories.map(cat => {
                    const isActive = cat.textureCategory_Id === selectedCategoryId;
                    return (
                        <button
                            key={cat.textureCategory_Id}
                            ref={isActive ? activeBtnRef : null}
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
    return getFullImageUrl(url);
}

/**
 * @deprecated Use `getFullImageUrl` from `core/utils/imageUtils` directly.
 * Kept temporarily for backward compatibility with existing imports.
 */
export function resolveBlobUrl(url: string): string {
    return getFullImageUrl(url);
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
