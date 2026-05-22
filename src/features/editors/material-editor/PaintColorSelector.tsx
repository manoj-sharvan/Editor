import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Search } from 'lucide-react';

export interface PaintColor {
    shadeHexCode: string;
    entityCode: string;
    entityName: string;
    shadeFamily: string;
}

interface PaintColorSelectorProps {
    onSelect: (hexCode: string) => void;
    selectedColor?: string | null;
}

const ITEMS_PER_PAGE = 100;

export const PaintColorSelector: React.FC<PaintColorSelectorProps> = ({ onSelect, selectedColor }) => {
    const [allColors, setAllColors] = useState<PaintColor[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<string>('All');
    const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);
    const observerRef = useRef<IntersectionObserver | null>(null);
    const loaderRef = useRef<HTMLDivElement>(null);

    // Fetch colors on mount
    useEffect(() => {
        const fetchColors = async () => {
            try {
                // Adjust path based on where the file is served from
                const response = await fetch('/src/paintcolor.json');
                if (response.ok) {
                    const data = await response.json();
                    setAllColors(data);
                } else {
                    console.error('Failed to load paint colors:', response.status);
                }
            } catch (err) {
                console.error('Error loading paint colors:', err);
            }
        };
        fetchColors();
    }, []);

    // Extract unique categories
    const categories = useMemo(() => {
        const families = new Set<string>();
        allColors.forEach(c => {
            if (c.shadeFamily) families.add(c.shadeFamily);
        });
        return ['All', ...Array.from(families).sort()];
    }, [allColors]);

    // Filter colors based on search and category
    const filteredColors = useMemo(() => {
        let filtered = allColors;

        if (selectedCategory !== 'All') {
            filtered = filtered.filter(c => c.shadeFamily === selectedCategory);
        }

        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase();
            filtered = filtered.filter(c => 
                c.entityName?.toLowerCase().includes(query) ||
                c.shadeFamily?.toLowerCase().includes(query) ||
                c.entityCode?.toLowerCase().includes(query)
            );
        }

        return filtered;
    }, [allColors, selectedCategory, searchQuery]);

    // Reset visible count when filters change
    useEffect(() => {
        setVisibleCount(ITEMS_PER_PAGE);
    }, [selectedCategory, searchQuery]);

    // Intersection Observer for infinite scrolling
    const handleObserver = useCallback(
        (entries: IntersectionObserverEntry[]) => {
            const target = entries[0];
            if (target.isIntersecting) {
                setVisibleCount(prev => Math.min(prev + ITEMS_PER_PAGE, filteredColors.length));
            }
        },
        [filteredColors.length]
    );

    useEffect(() => {
        const option = {
            root: null,
            rootMargin: '20px',
            threshold: 0
        };
        observerRef.current = new IntersectionObserver(handleObserver, option);
        if (loaderRef.current) {
            observerRef.current.observe(loaderRef.current);
        }
        return () => {
            if (observerRef.current) {
                observerRef.current.disconnect();
            }
        };
    }, [handleObserver]);

    const displayedColors = filteredColors.slice(0, visibleCount);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '16px' }}>
            {/* Search Input */}
            <div style={{ position: 'relative' }}>
                <Search size={16} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#64748B' }} />
                <input
                    type="text"
                    placeholder="Search colors..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                        width: '100%',
                        padding: '8px 12px 8px 32px',
                        borderRadius: '6px',
                        border: '1px solid #E5E7EB',
                        fontSize: '0.8rem',
                        fontFamily: "'Nunito', sans-serif",
                        outline: 'none',
                        boxSizing: 'border-box'
                    }}
                />
            </div>

            {/* Categories */}
            <div style={{
                display: 'flex',
                overflowX: 'auto',
                gap: '8px',
                paddingBottom: '8px',
            }}>
                {categories.map(cat => (
                    <button
                        key={cat}
                        onClick={() => setSelectedCategory(cat)}
                        style={{
                            padding: '4px 12px',
                            borderRadius: '16px',
                            border: '1px solid',
                            borderColor: selectedCategory === cat ? '#29B0A1' : '#E5E7EB',
                            background: selectedCategory === cat ? '#29B0A1' : '#F8FAFC',
                            color: selectedCategory === cat ? '#FFFFFF' : '#64748B',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                            transition: 'all 0.2s',
                            fontFamily: "'Nunito', sans-serif",
                        }}
                    >
                        {cat}
                    </button>
                ))}
            </div>

            {/* Color Grid */}
            <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(60px, 1fr))',
                gap: '8px',
                maxHeight: '300px',
                overflowY: 'auto',
                paddingRight: '4px',
            }}>
                {displayedColors.map((color, index) => {
                    const isSelected = selectedColor?.replace('#', '').toLowerCase() === color.shadeHexCode.replace('#', '').toLowerCase();
                    return (
                        <div
                            key={`${color.entityCode}-${index}`}
                            onClick={() => onSelect(color.shadeHexCode)}
                            title={`${color.entityName} (${color.shadeHexCode})`}
                            style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: '4px',
                                cursor: 'pointer',
                            }}
                        >
                            <div style={{
                                width: '100%',
                                aspectRatio: '1',
                                backgroundColor: color.shadeHexCode,
                                borderRadius: '8px',
                                border: isSelected ? '3px solid #29B0A1' : '1px solid rgba(0,0,0,0.1)',
                                boxShadow: isSelected ? '0 0 0 2px rgba(41, 176, 161, 0.3)' : 'none',
                                transition: 'transform 0.1s, border-color 0.1s',
                                transform: isSelected ? 'scale(1.05)' : 'scale(1)',
                            }} />
                            <div style={{
                                fontSize: '0.65rem',
                                color: '#64748B',
                                textAlign: 'center',
                                width: '100%',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                            }}>
                                {color.entityName}
                            </div>
                        </div>
                    );
                })}
                {/* Loader Element for Intersection Observer */}
                <div ref={loaderRef} style={{ height: '20px', width: '100%' }} />
            </div>
        </div>
    );
};
