import React, { useCallback, useRef, useState, useEffect } from 'react';
import { useTextureStore } from '../../../store/textureStore';
import { getFullImageUrl } from '../../../core/utils/imageUtils';
import type { TextureLibraryItem } from './editorTypes';

interface TextureGridProps {
    selectedTextureId: number | null;
    onSelect: (texture: TextureLibraryItem) => void;
}

/**
 * 2-column grid of texture thumbnails with IntersectionObserver-based lazy loading.
 * Images only load when they scroll into view within the left panel.
 * Shared across Wall/Floor/Ceiling/Material editors.
 */
export const TextureGrid: React.FC<TextureGridProps> = React.memo(({ selectedTextureId, onSelect }) => {
    const items = useTextureStore(s => s.libraryItems);
    const loading = useTextureStore(s => s.libraryLoading);

    if (loading) {
        return (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, padding: '4px 0' }}>
                {[0, 1, 2, 3].map(i => (
                    <div key={i} style={{ aspectRatio: '1', borderRadius: 8, background: '#e5e7eb', animation: 'pulse 1.5s infinite' }} />
                ))}
            </div>
        );
    }

    if (!items.length) {
        return <div style={{ padding: '16px 0', textAlign: 'center', fontSize: 12, color: '#9ca3af' }}>No textures available</div>;
    }

    return (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, padding: '4px 0' }}>
            {items.map(tex => (
                <TextureGridItem
                    key={tex.textureLibrary_Id}
                    texture={tex}
                    isSelected={tex.textureLibrary_Id === selectedTextureId}
                    onSelect={onSelect}
                />
            ))}
        </div>
    );
});

TextureGrid.displayName = 'TextureGrid';

/* ── Single grid item with IntersectionObserver lazy loading ── */

const TextureGridItem: React.FC<{
    texture: TextureLibraryItem;
    isSelected: boolean;
    onSelect: (t: TextureLibraryItem) => void;
}> = React.memo(({ texture, isSelected, onSelect }) => {
    const handleClick = useCallback(() => onSelect(texture), [texture, onSelect]);
    const handleDragStart = useCallback((e: React.DragEvent) => {
        e.dataTransfer.setData('application/json', JSON.stringify(texture));
    }, [texture]);
    const itemRef = useRef<HTMLButtonElement>(null);
    const [isVisible, setIsVisible] = useState(false);

    // IntersectionObserver: only set isVisible=true once element enters viewport
    useEffect(() => {
        const el = itemRef.current;
        if (!el) return;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setIsVisible(true);
                    observer.unobserve(el);
                }
            },
            { rootMargin: '100px' },
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    const thumbUrl = isVisible ? getFullImageUrl(texture.thumbnailIcon || '') : '';

    return (
        <button
            ref={itemRef}
            onClick={handleClick}
            draggable
            onDragStart={handleDragStart}
            style={{
                position: 'relative',
                aspectRatio: '1',
                borderRadius: 8,
                overflow: 'hidden',
                border: isSelected ? '2.5px solid #29B0A1' : '1.5px solid #e5e7eb',
                cursor: 'pointer',
                padding: 0,
                background: '#f3f4f6',
                transition: 'border-color 0.15s, transform 0.1s',
            }}
            title={texture.textureLibraryName}
        >
            {isVisible && thumbUrl ? (
                <img
                    src={thumbUrl}
                    alt={texture.textureLibraryName}
                    loading="lazy"
                    decoding="async"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
            ) : (
                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: '#9ca3af' }}>
                    {texture.textureLibraryName}
                </div>
            )}
            {isSelected && (
                <div style={{
                    position: 'absolute',
                    top: 4,
                    right: 4,
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    background: '#29B0A1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                }}>
                    <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                        <path d="M1 3.5L3.5 6L9 1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                </div>
            )}
        </button>
    );
});

TextureGridItem.displayName = 'TextureGridItem';
