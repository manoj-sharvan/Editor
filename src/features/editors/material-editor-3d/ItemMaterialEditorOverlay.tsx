import React, { useState, useEffect, useMemo, useRef, useCallback, useDeferredValue } from 'react';
import { flushSync } from 'react-dom';
import {
    Box,
    Typography,
    Button,
    Slider,
    Divider,
    IconButton,
    Tabs,
    Tab,
    CircularProgress,
    InputAdornment
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { ArrowBack, ChevronLeft, ChevronRight } from '@mui/icons-material';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import GridViewIcon from '@mui/icons-material/GridView';

import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { useTextureStore } from '../../../store/textureStore';
import CommonTextField from '../../../components/CommonTextField';
import type { TextureLibraryItem } from '../shared/editorTypes';
import type { MaterialConfig } from '../../../core/models/Item';
import type { Item } from '../../../core/models/Item';
import type { Hole, HoleMaterialConfig } from '../../../core/models/Hole';

import { getFullImageUrl, getBaseTexture, getNormalTexture, getRoughnessTexture, getMetallicTexture } from '../../../core/utils/imageUtils';
import { MATERIAL_CODE_TEXTURE, MATERIAL_CODE_DEFAULT, ACCENT_TEAL } from '../../../core/constants/materialConstants';
import { formatDimension } from '../../../core/utils/units';
import { lt, dk } from '../../ui/right-panel/theme';
import type { ThemeTokens } from '../../ui/right-panel/theme';
import { useMaterialEditorBridge } from '../../../hooks/useMaterialEditorBridge';
import { EditorLoadingFallback } from '../../ui/EditorDialogPlaceholder';
import { RenderWorkerManager } from '../../../renderer/3d/core/RenderWorkerManager';

/* ── Material option thumbnail (materials list) ─────────────────────────── */

const MaterialOptionImage: React.FC<{
    imageUrl: string | null;
    color: string | null;
    label: string;
    isSelected: boolean;
    onClick: () => void;
}> = React.memo(({ imageUrl, color, label, isSelected, onClick }) => {
    const bgColor = color ? `#${color.replace('#', '')}` : '#e5e7eb';
    const fullImageUrl = imageUrl ? getFullImageUrl(imageUrl) : null;

    return (
        <Box
            onClick={onClick}
            title={label}
            sx={{
                cursor: 'pointer',
                width: 44, height: 44, borderRadius: 2,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                border: '2px solid',
                borderColor: isSelected ? ACCENT_TEAL : 'rgba(0,0,0,0.04)',
                bgcolor: isSelected ? 'white' : '#F8FAFC',
                boxShadow: isSelected ? '0 4px 12px rgba(41, 176, 161, 0.15)' : 'none',
                transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                position: 'relative',
                '&:hover': {
                    transform: 'translateY(-2px)',
                    borderColor: isSelected ? ACCENT_TEAL : 'rgba(41, 176, 161, 0.4)',
                    bgcolor: 'white',
                },
            }}
        >
            <Box sx={{
                width: 36, height: 36, borderRadius: 1.5, bgcolor: bgColor,
                boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.06), 0 2px 4px rgba(0,0,0,0.05)',
                overflow: 'hidden',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 0.25s ease',
            }}>
                {fullImageUrl && !fullImageUrl.includes('placeholder') && (
                    <img
                        src={fullImageUrl}
                        alt={label}
                        loading="lazy"
                        decoding="async"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                )}
            </Box>
            {isSelected && (
                <Box sx={{
                    position: 'absolute', bottom: -3, right: -3, width: 16, height: 16,
                    bgcolor: ACCENT_TEAL, borderRadius: '50%', border: '2px solid #fff',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1,
                }}>
                    <Typography sx={{ color: 'white', fontSize: '10px', fontWeight: 900, lineHeight: 1 }}>✓</Typography>
                </Box>
            )}
        </Box>
    );
});
MaterialOptionImage.displayName = 'MaterialOptionImage';

/* ── Lazy texture image for texture grid (left panel) ───────────────────── */

const LazyTextureImage: React.FC<{
    texture: any;
    isSelected: boolean;
    onSelect: (texture: any) => void;
}> = React.memo(({ texture, isSelected, onSelect }) => {
    const src = getFullImageUrl(texture.thumbnailIcon || '');
    const handleClick = useCallback(() => {
        onSelect(texture);
    }, [onSelect, texture]);

    return (
        <Box
            onClick={handleClick}
            sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.75,
                cursor: 'pointer',
                width: '100%',
                height: 'auto',
                '&:hover .img-box': {
                    borderColor: isSelected ? ACCENT_TEAL : 'rgba(41, 176, 161, 0.4)',
                    transform: 'translateY(-2px)'
                }
            }}
            title={texture.textureLibraryName}
        >
            <Box
                className="img-box"
                sx={{
                    position: 'relative',
                    aspectRatio: '1',
                    width: '100%',
                    flexShrink: 0,
                    borderRadius: 2,
                    overflow: 'hidden',
                    border: '2px solid',
                    borderColor: isSelected ? ACCENT_TEAL : '#e5e7eb',
                    boxSizing: 'border-box',
                    bgcolor: '#f3f4f6',
                    transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                    boxShadow: isSelected ? '0 4px 12px rgba(41, 176, 161, 0.15)' : 'none',
                }}
            >
                {src ? (
                    <img
                        src={src}
                        alt={texture.textureLibraryName}
                        loading="lazy"
                        decoding="async"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', imageRendering: 'auto' }}
                    />
                ) : (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: '#9ca3af' }}>
                        Loading...
                    </div>
                )}
                {isSelected && (
                    <div style={{
                        position: 'absolute', top: 4, right: 4, width: 18, height: 18,
                        borderRadius: '50%', background: ACCENT_TEAL,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                    }}>
                        <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                            <path d="M1 3.5L3.5 6L9 1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </div>
                )}
            </Box>
            <Typography
                sx={{
                    height: 20,
                    lineHeight: '20px',
                    display: 'block',
                    flexShrink: 0,
                    fontSize: '0.75rem',
                    fontWeight: isSelected ? 800 : 600,
                    color: isSelected ? ACCENT_TEAL : '#64748B',
                    textAlign: 'center',
                    width: '100%',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    px: 0.5,
                    fontFamily: "'Nunito', sans-serif"
                }}
            >
                {texture.textureLibraryName}
            </Typography>
        </Box>
    );
});
LazyTextureImage.displayName = 'LazyTextureImage';

/* ── Slider Row sub-component ───────────────────────────────────────────── */

const SliderRow: React.FC<{
    label: string;
    value: number;
    displayValue: string;
    min: number;
    max: number;
    step: number;
    onChange: (v: number) => void;
    t: ThemeTokens;
}> = React.memo(({ label, value, displayValue, min, max, step, onChange, t }) => (
    <Box sx={{ mb: 3 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5, alignItems: 'center' }}>
            <Typography variant="body2" sx={{ fontWeight: 700, color: t.labelColor, fontSize: '0.85rem', fontFamily: "'Nunito', sans-serif" }}>
                {label}
            </Typography>
            <Typography variant="caption" sx={{
                fontWeight: 800, color: t.accent, fontFamily: "'Nunito', sans-serif",
                bgcolor: `${t.accent}15`, px: 1, py: 0.2, borderRadius: 1,
            }}>
                {displayValue}
            </Typography>
        </Box>
        <Slider
            value={value}
            onChange={(_, v) => onChange(v as number)}
            min={min} max={max} step={step}
            sx={{
                py: 1,
                '& .MuiSlider-track': { height: 4, borderRadius: 2, bgcolor: t.accent },
                '& .MuiSlider-rail': { height: 4, borderRadius: 2, bgcolor: t.sliderTrack },
                '& .MuiSlider-thumb': {
                    width: 16, height: 16, bgcolor: t.sliderThumb,
                    border: `2px solid ${t.accent}`,
                    '&:hover': { boxShadow: `0 0 0 6px ${t.accent}15` },
                },
            }}
        />
    </Box>
));
SliderRow.displayName = 'SliderRow';

/* ── Main Component ─────────────────────────────────────────────────────── */

interface ItemMaterialEditorOverlayProps {
    entityId: string;
    onClose: () => void;
    entityType?: 'item' | 'hole' | 'structure';
}

export const ItemMaterialEditorOverlay: React.FC<ItemMaterialEditorOverlayProps> = React.memo(({ entityId, onClose, entityType: entityTypeProp }) => {
    // ── Store selectors ──
    const itemData = useSceneStore(useCallback((s) => s.activeLayer.items[entityId], [entityId]));
    const holeData = useSceneStore(useCallback((s) => s.activeLayer.holes[entityId], [entityId]));
    const structureData = useSceneStore(useCallback((s) => s.activeLayer.structures?.[entityId], [entityId]));
    const entityType: 'item' | 'hole' | 'structure' = entityTypeProp ?? (holeData ? 'hole' : 'item');

    // ── Worker bridge ──
    const bridge = useMaterialEditorBridge(entityId, entityType);

    // ── More store selectors ──
    const unit = useUIStore((s) => s.unit);
    const isDark = useUIStore((s) => s.theme) === 'dark';
    const t = isDark ? dk : lt;

    const entity: (Item | Hole) | null = itemData || holeData || structureData as any || null;
    const isHole = entityType === 'hole';
    const isStructure = entityType === 'structure';

    // ── State ──
    const [overrides, setOverrides] = useState<Record<string, any>>({});
    const [selectedMaterial, setSelectedMaterial] = useState<string | null>(null);
    const [selectedTexture, setSelectedTexture] = useState<string | null>(null);
    const [textureScale, setTextureScale] = useState(50);
    const [accordionExpanded, setAccordionExpanded] = useState(true);
    const [textureTabValue, setTextureTabValue] = useState(0);
    const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
    const [rightSidebarOpen, setRightSidebarOpen] = useState(true);
    const latestCategoryIdRef = useRef<number>(0);
    const categoriesScrollRef = useRef<HTMLDivElement>(null);

    // Texture store
    const fetchCategories = useTextureStore((s) => s.fetchCategories);
    const categories = useTextureStore((s) => s.categories);
    const allData = useTextureStore((s) => s.allData);
    const allDataLoading = useTextureStore((s) => s.allDataLoading);
    const categoriesLoading = useTextureStore((s) => s.categoriesLoading);
    const categoriesLoaded = useTextureStore((s) => s.categoriesLoaded);
    const isFetchingAll = allDataLoading || categoriesLoading || !categoriesLoaded;
    const fetchAllData = useTextureStore((s) => s.fetchAllData);
    const [localCategoryId, setLocalCategoryId] = useState<number | 'all'>('all');

    // ── Filtering & Lazy Loading State ──
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearchQuery = useDeferredValue(searchQuery);
    const [visibleCount, setVisibleCount] = useState(30);

    // Fetch all textures for frontend filtering
    useEffect(() => {
        if (categories.length > 0) {
            fetchAllData(categories);
        }
    }, [categories, fetchAllData]);

    // Apply Filters
    const filteredItems = useMemo(() => {
        let items = allData;
        const query = deferredSearchQuery.trim().toLowerCase();

        if (localCategoryId !== 'all') {
            items = items.filter(t => String(t.textureCategoryId) === String(localCategoryId));
        }

        if (textureTabValue === 0 && query) {
            items = items.filter(t => {
                const name = t.textureLibraryName ? String(t.textureLibraryName).toLowerCase() : '';
                const tags = t.tags ? String(t.tags).toLowerCase() : '';
                return name.includes(query) || tags.includes(query);
            });
        }

        return items;
    }, [allData, localCategoryId, deferredSearchQuery, textureTabValue]);

    const visibleItems = useMemo(() => {
        return filteredItems.slice(0, visibleCount);
    }, [filteredItems, visibleCount]);

    // Reset lazy load on filter change, and auto-scroll to selected items when returning to texture tab
    useEffect(() => {
        setVisibleCount(30);

        if (textureTabValue === 0) {
            // Give React a frame to mount and layout the texture tab elements
            const timer = setTimeout(() => {
                // 1. Auto-scroll category chip into view
                const chipId = localCategoryId === 'all' ? 'category-chip-all' : `category-chip-${localCategoryId}`;
                const chipElement = document.getElementById(chipId);
                if (chipElement) {
                    chipElement.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                }

                // 2. Auto-scroll texture card into view
                if (selectedTexture) {
                    const cardId = `texture-card-${selectedTexture.replace(/\s+/g, '_')}`;
                    const cardElement = document.getElementById(cardId);
                    if (cardElement) {
                        cardElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }
                }
            }, 100);
            return () => clearTimeout(timer);
        } else {
            const container = document.getElementById('texture-grid-scroll-container');
            if (container) container.scrollTop = 0;
        }
    }, [localCategoryId, searchQuery, textureTabValue, selectedTexture]);

    // Draggable materials list
    const [materialsListPosition, setMaterialsListPosition] = useState({ x: 0, y: 20 });
    const [isMaterialsListDragging, setIsMaterialsListDragging] = useState(false);
    const [materialsListDragOffset, setMaterialsListDragOffset] = useState({ x: 0, y: 0 });
    const materialsListRef = useRef<HTMLDivElement>(null);
    const initialPositionSetRef = useRef(false);

    // ── Dimension fields ──
    const dimFields = useMemo(() => {
        if (!entity) return [];
        const props = entity.properties as any;
        if (isHole) {
            return [
                { label: 'WIDTH', icon: '──', value: props?.width?.length },
                { label: 'HEIGHT', icon: '↕', value: props?.height?.length },
                { label: 'ALTITUDE', icon: '↥', value: props?.altitude?.length },
                { label: 'THICKNESS', icon: '■', value: props?.thickness?.length },
            ];
        }
        if (isStructure) {
            return [
                { label: 'WIDTH', icon: '──', value: props?.width?.length },
                { label: 'DEPTH', icon: '●', value: props?.depth?.length },
                { label: 'HEIGHT', icon: '↕', value: props?.height?.length },
                { label: 'ALTITUDE', icon: '↥', value: props?.altitude?.length },
            ];
        }
        return [
            { label: 'WIDTH', icon: '──', value: props?.width?.length },
            { label: 'DEPTH', icon: '●', value: props?.depth?.length },
            { label: 'HEIGHT', icon: '↕', value: props?.height?.length },
            { label: 'ALTITUDE', icon: '↥', value: props?.altitude?.length },
        ];
    }, [entity, isHole, isStructure]);

    useEffect(() => { fetchCategories(); }, [fetchCategories]);

    // ── Initialize overrides from entity materials ──
    useEffect(() => {
        if (entity?.materials) {
            setOverrides({ ...entity.materials });
        }
    }, [entity?.id]);

    // ── Initialize texture scale from material repeat ──
    useEffect(() => {
        if (selectedMaterial && entity?.materials?.[selectedMaterial]) {
            const mat = entity.materials[selectedMaterial] as MaterialConfig | HoleMaterialConfig;
            const repeatVal = mat.repeat?.[0] ?? 1;
            setTextureScale(repeatVal * 50);
        } else {
            setTextureScale(50);
        }
    }, [selectedMaterial, entity?.id]);

    // ── Material options from worker master materials ──
    const materialOptions = useMemo(() => {
        const source = bridge.masterMaterials;
        if (!source) return [];

        return Object.keys(source).map((name) => {
            const override = overrides[name];
            const srcMat = source[name];
            return {
                label: name,
                image: override?.mapUrl || srcMat?.map?.dataUrl || null,
                color: override?.color || srcMat?.color || 'ffffff',
            };
        });
    }, [bridge.masterMaterials, overrides]);

    // ── Auto-select first material ──
    useEffect(() => {
        if (materialOptions.length > 0 && !selectedMaterial) {
            const firstName = materialOptions[0].label;
            setSelectedMaterial(firstName);
            // Highlight the first material mesh in 3D preview
            RenderWorkerManager.send('HIGHLIGHT_MESH', { meshName: firstName });
        }
    }, [materialOptions, selectedMaterial]);

    const currentMaterialOverride = selectedMaterial ? overrides[selectedMaterial] : null;
    const masterMaterial = selectedMaterial && bridge.masterMaterials ? bridge.masterMaterials[selectedMaterial] : null;

    // ── Restore selectedTexture + localCategoryId from saved overrides ──
    // Runs whenever selectedMaterial changes (e.g. user clicks a material swatch)
    // or when allData finishes loading (async). This ensures the correct texture
    // card stays highlighted and the right category chip is active when the
    // overlay is reopened for an entity that already has saved textures.
    useEffect(() => {
        if (!selectedMaterial || allData.length === 0) return;
        const savedMapUrl = (overrides[selectedMaterial] as any)?.mapUrl as string | undefined;
        if (!savedMapUrl) {
            setSelectedTexture(null);
            return;
        }
        const match = allData.find(tex => {
            const urls = tex.low_Resolution_Url || [];
            return urls.some(u => u.includes(savedMapUrl) || savedMapUrl.includes(u));
        });
        if (match) {
            setSelectedTexture(match.textureLibraryName);
            setLocalCategoryId(match.textureCategoryId);
        } else {
            setSelectedTexture(null);
        }
    }, [selectedMaterial, overrides, allData]);

    // ── Initial position for draggable materials list ──
    useEffect(() => {
        if (!initialPositionSetRef.current) {
            const initialX = Math.max(100, (window.innerWidth / 2) - 300);
            setMaterialsListPosition({ x: initialX, y: 20 });
            initialPositionSetRef.current = true;
        }
    }, []);

    // Drag logic for materials list
    const handleMaterialsListMouseDown = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        e.preventDefault();
        if (materialsListRef.current) {
            const rect = materialsListRef.current.getBoundingClientRect();
            setMaterialsListDragOffset({ x: e.clientX - rect.left, y: e.clientY - rect.top });
            setIsMaterialsListDragging(true);
        }
    }, []);

    useEffect(() => {
        if (!isMaterialsListDragging) return;
        const move = (e: MouseEvent) => {
            setMaterialsListPosition({ x: e.clientX - materialsListDragOffset.x, y: e.clientY - materialsListDragOffset.y });
        };
        const up = () => setIsMaterialsListDragging(false);
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
        window.addEventListener('blur', up);
        return () => {
            document.removeEventListener('mousemove', move);
            document.removeEventListener('mouseup', up);
            window.removeEventListener('blur', up);
        };
    }, [isMaterialsListDragging, materialsListDragOffset]);

    // ── Texture category selection ──
    const handleCategorySelect = useCallback((catId: number | 'all') => {
        setLocalCategoryId(catId);
        setSelectedTexture(null);
        if (catId !== 'all') {
            latestCategoryIdRef.current = catId;
        }
    }, []);

    const handleCategoriesScroll = useCallback((dir: 'left' | 'right') => {
        categoriesScrollRef.current?.scrollBy({ left: dir === 'left' ? -160 : 160, behavior: 'smooth' });
    }, []);

    // ── Texture selection ──
    const handleTextureSelect = useCallback((texture: TextureLibraryItem) => {
        if (!selectedMaterial) return;

        const lowRes = texture.low_Resolution_Url;
        if (!lowRes) return;

        const baseUrl = getBaseTexture(lowRes);
        const normalUrl = getNormalTexture(lowRes);
        const roughnessUrl = getRoughnessTexture(lowRes);
        const metallicUrl = getMetallicTexture(lowRes);

        const scaleMultiplier = 32 / 50;

        // Clear highlight once user applies a change
        RenderWorkerManager.send('HIGHLIGHT_MESH', { meshName: null });

        flushSync(() => {
            setSelectedTexture(texture.textureLibraryName);
            setTextureScale(32);

            setOverrides((prev) => {
                const prevOverride = prev[selectedMaterial] || {};
                const textureOverride: any = {
                    ...prevOverride,
                    repeat: [scaleMultiplier, scaleMultiplier] as [number, number],
                    isColorEdited: false,
                    code: MATERIAL_CODE_TEXTURE,
                };

                if (baseUrl) textureOverride.mapUrl = baseUrl;
                if (normalUrl) textureOverride.normalUrl = normalUrl;
                if (roughnessUrl) textureOverride.roughnessUrl = roughnessUrl;
                if (metallicUrl) textureOverride.metalnessUrl = metallicUrl;

                if (prevOverride.color) {
                    textureOverride.color = prevOverride.color;
                } else {
                    delete textureOverride.color;
                }

                const next = { ...prev, [selectedMaterial]: textureOverride };
                bridge.applyOverride(selectedMaterial, textureOverride);
                return next;
            });
        });
    }, [selectedMaterial, bridge]);

    // ── Color change in Texture tab ──
    const handleColorChangeInTextureTab = useCallback((color: string) => {
        if (!selectedMaterial) return;
        RenderWorkerManager.send('HIGHLIGHT_MESH', { meshName: null });
        flushSync(() => {
            setOverrides((prev) => {
                const prevOverride = prev[selectedMaterial] || {};
                const colorOverride: any = { ...prevOverride, color: color.startsWith('#') ? color : `#${color}` };

                if (prevOverride.mapUrl) {
                    colorOverride.isColorEdited = false;
                } else {
                    colorOverride.isColorEdited = true;
                    colorOverride.mapUrl = '';
                    colorOverride.normalUrl = '';
                    colorOverride.roughnessUrl = '';
                    colorOverride.metalnessUrl = '';
                    colorOverride.code = MATERIAL_CODE_DEFAULT;
                }

                const next = { ...prev, [selectedMaterial]: colorOverride };
                bridge.applyOverride(selectedMaterial, colorOverride);
                return next;
            });
        });
    }, [selectedMaterial, bridge]);

    // ── Color change in Color tab ──
    const handleColorChangeInColorTab = useCallback((color: string) => {
        if (!selectedMaterial) return;
        RenderWorkerManager.send('HIGHLIGHT_MESH', { meshName: null });
        flushSync(() => {
            setOverrides((prev) => {
                const prevOverride = prev[selectedMaterial] || {};
                const colorOverride: any = {
                    ...prevOverride,
                    color: color.startsWith('#') ? color : `#${color}`,
                    isColorEdited: true,
                    mapUrl: '',
                    normalUrl: '',
                    roughnessUrl: '',
                    metalnessUrl: '',
                    code: MATERIAL_CODE_DEFAULT,
                };
                delete colorOverride.repeat;

                const next = { ...prev, [selectedMaterial]: colorOverride };
                bridge.applyOverride(selectedMaterial, colorOverride);
                return next;
            });
        });
    }, [selectedMaterial, bridge]);

    // ── Clear color ──
    const handleNoColor = useCallback(() => {
        if (!selectedMaterial) return;
        RenderWorkerManager.send('HIGHLIGHT_MESH', { meshName: null });
        flushSync(() => {
            setOverrides((prev) => {
                const prevOverride = prev[selectedMaterial] || {};
                const noColorOverride: any = { ...prevOverride };

                if (prevOverride.mapUrl) {
                    delete noColorOverride.color;
                    noColorOverride.isColorEdited = false;
                } else {
                    delete noColorOverride.color;
                    noColorOverride.isColorEdited = true;
                }

                const next = { ...prev, [selectedMaterial]: noColorOverride };
                bridge.applyOverride(selectedMaterial, noColorOverride);
                return next;
            });
        });
    }, [selectedMaterial, bridge]);

    // ── Property slider changes ──
    const handlePropertyChange = useCallback((property: string, value: number) => {
        if (!selectedMaterial) return;
        flushSync(() => {
            setOverrides((prev) => {
                const updated = { ...prev, [selectedMaterial]: { ...(prev[selectedMaterial] || {}), [property]: value } };
                bridge.applyOverride(selectedMaterial, updated[selectedMaterial]);
                return updated;
            });
        });
    }, [selectedMaterial, bridge]);

    // ── Texture scale → repeat (debounced) ──
    useEffect(() => {
        if (!selectedMaterial) return;
        const timeoutId = setTimeout(() => {
            const scaleMultiplier = textureScale / 50;
            setOverrides((prev) => {
                const prevOverride = prev[selectedMaterial] || {};
                const currentRx = prevOverride.repeat?.[0];
                if (currentRx != null && Math.abs(currentRx - scaleMultiplier) < 0.001) return prev;
                const updated = {
                    ...prev,
                    [selectedMaterial]: {
                        ...prevOverride,
                        repeat: [scaleMultiplier, scaleMultiplier] as [number, number],
                        isColorEdited: prevOverride.isColorEdited,
                    },
                };
                bridge.applyOverride(selectedMaterial, updated[selectedMaterial]);
                return updated;
            });
        }, 100);
        return () => clearTimeout(timeoutId);
    }, [textureScale, selectedMaterial, bridge]);

    // ── Closing state — renders a fullscreen loader INSIDE the overlay ──
    // This keeps the overlay (zIndex 20000) mounted and opaque the entire time,
    // so the 3D canvas underneath is never visible during the transition.
    const [closing, setClosing] = useState<'back' | 'save' | false>(false);

    // ── Save ──
    const handleFinish = useCallback(() => {
        // Show loader INSIDE this overlay — instant, same component, no timing gaps
        setClosing('save');

        // Stop render loop FIRST — must arrive at worker BEFORE COMMIT
        RenderWorkerManager.send('RENDER_CONTROL', { action: 'stop' });

        try {
            if (entity) {
                const mergedMaterials: Record<string, any> = { ...(entity.materials || {}) };
                Object.keys(overrides).forEach((name) => {
                    mergedMaterials[name] = { ...(mergedMaterials[name] || {}), ...overrides[name] };
                });
                console.log('[MaterialEditor] Save — overrides keys:', Object.keys(overrides));
                console.log('[MaterialEditor] Save — merged materials:', JSON.stringify(mergedMaterials, null, 2));
                bridge.commit(mergedMaterials);
            } else {
                console.warn('[MaterialEditor] Save — entity is null, nothing committed!');
            }
        } catch (err) {
            console.error('[MaterialEditor] commit failed:', err);
        }

        // Wait for worker to confirm scene restoration, then give the main
        // editor (2D/3D) and panels enough time to fully render behind us
        // before dismissing this overlay.
        let done = false;
        const dismiss = () => {
            if (done) return;
            done = true;
            unsub();
            clearTimeout(safetyTimer);
            // Wait for panels and main editor to fully mount and render
            setTimeout(() => { onClose(); }, 600);
        };
        const unsub = RenderWorkerManager.onMessage('MATERIAL_EDITOR_CLOSED', dismiss);
        const safetyTimer = setTimeout(dismiss, 3000);
    }, [entity, overrides, bridge, onClose]);

    // ── Reset ──
    const handleReset = useCallback(() => {
        if (entity?.materials) {
            setOverrides({ ...entity.materials });
        } else {
            setOverrides({});
        }
        setSelectedMaterial(null);
        setSelectedTexture(null);
        setTextureScale(50);
    }, [entity]);

    const handleMaterialSelect = useCallback((name: string) => {
        setSelectedMaterial(name);
        setSelectedTexture(null);
        // Highlight the selected mesh in the 3D preview so user can see which part will be affected
        RenderWorkerManager.send('HIGHLIGHT_MESH', { meshName: name });
    }, []);

    const formatDim = useCallback((valueMm: number | undefined): string => {
        if (valueMm == null) return '—';
        return formatDimension(valueMm, unit);
    }, [unit]);

    const handleBack = useCallback(() => {
        setClosing('back');

        RenderWorkerManager.send('RENDER_CONTROL', { action: 'stop' });
        try { bridge.cancel(); } catch (err) { console.error('[MaterialEditor] cancel failed:', err); }

        let done = false;
        const dismiss = () => {
            if (done) return;
            done = true;
            unsub();
            clearTimeout(safetyTimer);
            setTimeout(() => { onClose(); }, 600);
        };
        const unsub = RenderWorkerManager.onMessage('MATERIAL_EDITOR_CLOSED', dismiss);
        const safetyTimer = setTimeout(dismiss, 3000);
    }, [bridge, onClose]);

    // Close on Escape key — immediate React-side close instead of waiting for worker round-trip
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                handleBack();
            }
        };
        window.addEventListener('keydown', onKey, true); // capture phase to beat worker proxy
        return () => window.removeEventListener('keydown', onKey, true);
    }, [handleBack]);

    /* ── Closing transition — fullscreen opaque loader inside the overlay ── */
    if (closing) {
        return (
            <Box sx={{
                ...overlayStyle,
                pointerEvents: 'auto',
                backgroundColor: isDark ? 'rgba(10,16,25,0.55)' : 'rgba(255,255,255,0.55)',
                backdropFilter: 'blur(6px)',
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'column',
                gap: 2,
            }}>
                <CircularProgress
                    size={48}
                    thickness={4}
                    sx={{
                        color: isDark ? '#00e5ff' : '#1E8C7F',
                        '& .MuiCircularProgress-circle': { strokeLinecap: 'round' },
                    }}
                />
                <Typography sx={{
                    fontSize: '0.95rem',
                    fontWeight: 600,
                    letterSpacing: '0.02em',
                    color: isDark ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.45)',
                    fontFamily: "'Nunito', sans-serif",
                }}>
                    {closing === 'save' ? 'Saving Data. Editor is loading' : 'Editor is Loading'}
                </Typography>
            </Box>
        );
    }

    /* ── Loading/Error states ── */
    if (bridge.loading) {
        return <EditorLoadingFallback />;
    }

    if (bridge.error || !entity) {
        return (
            <Box sx={{ ...overlayStyle, alignItems: 'center', justifyContent: 'center', pointerEvents: 'auto' }}>
                <Box sx={{ bgcolor: 'white', borderRadius: 3, p: 4, textAlign: 'center' }}>
                    <Typography variant="h6">{bridge.error || 'Item not found'}</Typography>
                    <Button onClick={handleBack} sx={{ mt: 2 }}>Close</Button>
                </Box>
            </Box>
        );
    }

    /* ──────────────────────────── RENDER ──────────────────────────── */
    return (
        <Box sx={{ ...overlayStyle, animation: 'matEditorFadeIn 0.3s ease-out' }}>
            <style>{`@keyframes matEditorFadeIn { from { opacity: 0 } to { opacity: 1 } }`}</style>
            <Box sx={{ width: '100%', height: '100%', display: 'flex', position: 'relative' }}>

                {/* ── Draggable Materials List (floating, top center) ── */}
                <Box
                    ref={materialsListRef}
                    sx={{
                        position: 'absolute',
                        left: materialsListPosition.x,
                        top: materialsListPosition.y,
                        zIndex: 200,
                        minWidth: 320,
                        maxWidth: 450,
                        pointerEvents: 'auto',
                    }}
                >
                    <Box
                        sx={{
                            borderRadius: '16px',
                            boxShadow: isDark ? '0 8px 32px rgba(0,0,0,0.5)' : '0 8px 24px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04)',
                            bgcolor: isDark ? '#0e1621' : 'rgba(255, 255, 255, 0.7)',
                            backdropFilter: 'blur(16px)',
                            WebkitBackdropFilter: 'blur(16px)',
                            border: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0,0,0,0.08)',
                            position: 'relative',
                            overflow: 'hidden',
                        }}
                    >
                        {/* Header */}
                        <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 48, pl: 1, pr: 1, py: 0, cursor: 'default', userSelect: 'none' }}>
                            <Box component="span" onMouseDown={handleMaterialsListMouseDown} sx={{ cursor: 'grab', '&:active': { cursor: 'grabbing' }, display: 'flex', alignItems: 'center', px: 0.5 }}>
                                <DragIndicatorIcon sx={{ fontSize: 20, color: isDark ? '#4a607a' : '#64748B', '&:hover': { color: '#29B0A1' } }} />
                            </Box>
                            <Box onClick={() => setAccordionExpanded(prev => !prev)} sx={{ flex: 1, cursor: 'pointer', pl: 1 }}>
                                <Typography sx={{ fontSize: '1rem', fontWeight: 800, color: isDark ? '#dde6f0' : '#1E293B', fontFamily: "'Nunito', sans-serif" }}>
                                    Materials
                                </Typography>
                                <Typography sx={{ fontSize: '0.7rem', color: isDark ? '#4a607a' : '#64748B', fontWeight: 500, fontFamily: "'Nunito', sans-serif" }}>
                                    {materialOptions.length} layers found
                                </Typography>
                            </Box>
                            <IconButton size="small" onClick={() => setAccordionExpanded(prev => !prev)} sx={{ mr: 0.5 }}>
                                <ExpandMoreIcon sx={{ color: isDark ? '#8da0b2' : '#64748B', transform: accordionExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.25s ease' }} />
                            </IconButton>
                        </Box>
                        {accordionExpanded && (
                            <Box sx={{ px: 2, pb: 2, pt: 0, maxHeight: 300, overflowY: 'auto', '&::-webkit-scrollbar': { width: 4 }, '&::-webkit-scrollbar-thumb': { bgcolor: 'rgba(0,0,0,0.1)', borderRadius: 10 } }}>
                                <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                                    {materialOptions.map((opt) => (
                                        <MaterialOptionImage
                                            key={opt.label}
                                            imageUrl={opt.image}
                                            color={opt.color}
                                            label={opt.label}
                                            isSelected={selectedMaterial === opt.label}
                                            onClick={() => handleMaterialSelect(opt.label)}
                                        />
                                    ))}
                                </Box>
                            </Box>
                        )}
                    </Box>
                </Box>

                {/* ── Left Sidebar: Appearance ── */}
                <Box sx={{ position: 'relative', width: leftSidebarOpen ? 320 : 0, transition: 'width 0.3s ease', zIndex: 100, pointerEvents: 'auto' }}>
                    <Box
                        sx={{
                            width: 320, height: '100vh',
                            bgcolor: isDark ? '#0e1621' : 'rgba(255, 255, 255, 0.8)',
                            backdropFilter: 'blur(20px)',
                            WebkitBackdropFilter: 'blur(20px)',
                            display: 'flex', flexDirection: 'column',
                            boxShadow: isDark ? '10px 0 50px -15px rgba(0,0,0,0.4)' : '20px 0 60px -20px rgba(0,0,0,0.1)',
                            borderRight: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0,0,0,0.05)',
                            position: 'absolute', left: 0, top: 0,
                            transition: 'transform 0.3s ease, opacity 0.3s ease',
                            transform: leftSidebarOpen ? 'translateX(0)' : 'translateX(-100%)',
                            opacity: leftSidebarOpen ? 1 : 0,
                            pointerEvents: leftSidebarOpen ? 'auto' : 'none',
                            fontFamily: "'Nunito', sans-serif",
                        }}
                    >
                        {/* Header */}
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', p: 2.5, pb: 2, gap: 2 }}>
                            <IconButton onClick={handleBack} size="small" sx={{
                                bgcolor: isDark ? '#0e1621' : '#fff',
                                border: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0,0,0,0.05)',
                                width: 36, height: 36, mt: 3, borderRadius: '12px', flexShrink: 0,
                                boxShadow: isDark ? '0 10px 25px -5px rgba(0,0,0,0.3)' : '0 8px 16px rgba(0,0,0,0.06)',
                                color: isDark ? '#8da0b2' : undefined,
                                transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                                '&:hover': isDark
                                    ? { bgcolor: '#111d2e' }
                                    : { bgcolor: '#29B0A1', color: 'white', transform: 'translateX(-3px)' },
                            }}>
                                <ArrowBack sx={{ fontSize: 18 }} />
                            </IconButton>
                            <Box>
                                <Typography sx={{ fontSize: '1.25rem', fontWeight: 900, color: isDark ? '#dde6f0' : '#1E293B', fontFamily: "'Nunito', sans-serif", letterSpacing: '-0.02em' }}>
                                    Appearance
                                </Typography>
                                <Typography sx={{ fontSize: '0.8rem', fontWeight: 500, color: isDark ? '#8da0b2' : '#64748B' }}>
                                    Choose your style
                                </Typography>
                            </Box>
                        </Box>

                        {/* Tabs */}
                        <Tabs
                            value={textureTabValue}
                            onChange={(_, v) => setTextureTabValue(v)}
                            sx={{
                                px: 2.5, mb: 1, minHeight: 40,
                                '& .MuiTabs-scroller': { overflow: 'visible !important' },
                                '& .MuiTabs-flexContainer': { background: isDark ? 'rgba(0, 229, 255, 0.08)' : 'rgba(0,0,0,0.04)', borderRadius: '10px', p: '4px' },
                                '& .MuiTabs-indicator': { display: 'none' },
                                '& .MuiTab-root': { flex: 1, minHeight: 32, fontSize: '0.8rem', fontWeight: 700, textTransform: 'none', fontFamily: "'Nunito', sans-serif", color: isDark ? '#8da0b2' : '#64748B', zIndex: 1, transition: 'all 0.3s ease', borderRadius: '8px' },
                                '& .Mui-selected': { color: isDark ? `${t.accent} !important` : '#1E293B !important', backgroundColor: isDark ? 'rgba(0, 229, 255, 0.15)' : 'white', boxShadow: isDark ? 'none' : '0 2px 8px rgba(0,0,0,0.08)' },
                            }}
                        >
                            <Tab label="Textures" />
                            <Tab label="Colors" />
                        </Tabs>

                        {/* Scrollable content container with sticky header */}
                        <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                            {/* Sticky Header: Search + Categories */}
                            <Box sx={{
                                p: textureTabValue === 0 ? '12px 16px 0' : 0,
                                flexShrink: 0,
                                bgcolor: isDark ? '#0e1621' : 'transparent',
                                borderBottom: (textureTabValue === 0 && isDark) ? '1px solid rgba(0, 229, 255, 0.1)' : (textureTabValue === 0 ? '1px solid rgba(0,0,0,0.05)' : 'none'),
                                zIndex: 10
                            }}>
                                {/* Search Input (Only Textures Tab) */}
                                {textureTabValue === 0 && (
                                    <Box sx={{ mb: 2 }}>
                                        <CommonTextField
                                            placeholder={localCategoryId === 'all' ? 'Search textures...' : `Search ${categories.find(c => c.textureCategory_Id === localCategoryId)?.textureCategoryName.toLowerCase() || ''} textures...`}
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            size="small"
                                            margin="none"
                                            InputProps={{
                                                startAdornment: (
                                                    <InputAdornment position="start">
                                                        <SearchIcon fontSize="small" sx={{ color: isDark ? '#8da0b2' : '#94a3b8' }} />
                                                    </InputAdornment>
                                                ),
                                                endAdornment: searchQuery ? (
                                                    <InputAdornment position="end">
                                                        <IconButton size="small" onClick={() => setSearchQuery('')} edge="end">
                                                            <CloseIcon fontSize="small" />
                                                        </IconButton>
                                                    </InputAdornment>
                                                ) : null,
                                                sx: {
                                                    borderRadius: '12px',
                                                    bgcolor: isDark ? 'rgba(0,0,0,0.2)' : '#f8fafc',
                                                    '& fieldset': { borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' },
                                                    '&:hover fieldset': { borderColor: isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)' },
                                                    '&.Mui-focused fieldset': { borderColor: ACCENT_TEAL },
                                                    color: isDark ? '#dde6f0' : '#1e293b',
                                                    fontSize: '0.85rem'
                                                }
                                            }}
                                        />
                                    </Box>
                                )}

                                {/* Custom Category Tabs */}
                                {textureTabValue === 0 && (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 1.5 }}>
                                        <button
                                            onClick={() => handleCategoriesScroll('left')}
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                cursor: 'pointer',
                                                fontSize: 20,
                                                color: isDark ? '#8da0b2' : '#9ca3af',
                                                padding: '0 2px',
                                                lineHeight: 1,
                                                flexShrink: 0,
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                transition: 'color 0.2s',
                                            }}
                                            onMouseEnter={(e) => { e.currentTarget.style.color = ACCENT_TEAL; }}
                                            onMouseLeave={(e) => { e.currentTarget.style.color = isDark ? '#8da0b2' : '#9ca3af'; }}
                                            aria-label="Scroll left"
                                        >
                                            ‹
                                        </button>

                                        <Box
                                            ref={categoriesScrollRef}
                                            sx={{
                                                display: 'flex',
                                                gap: 1.5,
                                                overflowX: 'auto',
                                                scrollbarWidth: 'none',
                                                flex: 1,
                                                pb: 0.5,
                                                '&::-webkit-scrollbar': { display: 'none' }
                                            }}
                                        >
                                            <Box
                                                id="category-chip-all"
                                                onClick={() => handleCategorySelect('all')}
                                                sx={{
                                                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5, cursor: 'pointer',
                                                    minWidth: 52, opacity: localCategoryId === 'all' ? 1 : 0.7, transition: 'opacity 0.2s', '&:hover': { opacity: 1 }
                                                }}
                                            >
                                                <Box sx={{
                                                    width: 48, height: 48, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    border: localCategoryId === 'all' ? `2px solid ${ACCENT_TEAL}` : '2px solid transparent',
                                                    bgcolor: isDark ? '#1e293b' : '#f8fafc', overflow: 'hidden', transition: 'border-color 0.2s',
                                                    boxShadow: isDark ? 'none' : 'inset 0 0 0 1px rgba(0,0,0,0.05)'
                                                }}>
                                                    <GridViewIcon sx={{ fontSize: 24, color: localCategoryId === 'all' ? ACCENT_TEAL : (isDark ? '#94a3b8' : '#64748b') }} />
                                                </Box>
                                                <Typography sx={{ fontSize: '0.65rem', fontWeight: localCategoryId === 'all' ? 800 : 600, color: localCategoryId === 'all' ? ACCENT_TEAL : (isDark ? '#94a3b8' : '#64748b'), maxWidth: 64, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                    All
                                                </Typography>
                                            </Box>
                                            {categories.map(cat => (
                                                <Box
                                                    key={cat.textureCategory_Id}
                                                    id={`category-chip-${cat.textureCategory_Id}`}
                                                    onClick={() => handleCategorySelect(cat.textureCategory_Id)}
                                                    sx={{
                                                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5, cursor: 'pointer',
                                                        minWidth: 52, opacity: localCategoryId === cat.textureCategory_Id ? 1 : 0.7, transition: 'opacity 0.2s', '&:hover': { opacity: 1 }
                                                    }}
                                                >
                                                    <Box sx={{
                                                        width: 48, height: 48, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                        border: localCategoryId === cat.textureCategory_Id ? `2px solid ${ACCENT_TEAL}` : '2px solid transparent',
                                                        bgcolor: isDark ? '#1e293b' : '#f8fafc', overflow: 'hidden', transition: 'border-color 0.2s',
                                                        boxShadow: isDark ? 'none' : 'inset 0 0 0 1px rgba(0,0,0,0.05)'
                                                    }}>
                                                        {cat.thumbnailIcon ? (
                                                            <img src={getFullImageUrl(cat.thumbnailIcon)} alt={cat.textureCategoryName} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                        ) : (
                                                            <Typography sx={{ fontSize: 16, fontWeight: 700, color: localCategoryId === cat.textureCategory_Id ? ACCENT_TEAL : (isDark ? '#94a3b8' : '#64748b') }}>
                                                                {cat.textureCategoryName.charAt(0)}
                                                            </Typography>
                                                        )}
                                                    </Box>
                                                    <Typography sx={{ fontSize: '0.65rem', fontWeight: localCategoryId === cat.textureCategory_Id ? 800 : 600, color: localCategoryId === cat.textureCategory_Id ? ACCENT_TEAL : (isDark ? '#94a3b8' : '#64748b'), maxWidth: 64, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                        {cat.textureCategoryName}
                                                    </Typography>
                                                </Box>
                                            ))}
                                        </Box>

                                        <button
                                            onClick={() => handleCategoriesScroll('right')}
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                cursor: 'pointer',
                                                fontSize: 20,
                                                color: isDark ? '#8da0b2' : '#9ca3af',
                                                padding: '0 2px',
                                                lineHeight: 1,
                                                flexShrink: 0,
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                transition: 'color 0.2s',
                                            }}
                                            onMouseEnter={(e) => { e.currentTarget.style.color = ACCENT_TEAL; }}
                                            onMouseLeave={(e) => { e.currentTarget.style.color = isDark ? '#8da0b2' : '#9ca3af'; }}
                                            aria-label="Scroll right"
                                        >
                                            ›
                                        </button>
                                    </Box>
                                )}
                            </Box>

                            {/* Scrollable Grid Area */}
                            <Box
                                id="texture-grid-scroll-container"
                                sx={{ flex: 1, overflowY: 'auto', px: 2, py: 1.5 }}
                                onScroll={(e) => {
                                    const target = e.target as HTMLDivElement;
                                    if (target.scrollHeight - target.scrollTop <= target.clientHeight + 100) {
                                        if (visibleCount < filteredItems.length) {
                                            setVisibleCount(prev => prev + 20);
                                        }
                                    }
                                }}
                            >
                                {textureTabValue === 0 ? (
                                    <>
                                        {isFetchingAll ? (
                                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridAutoRows: '1fr', gap: 2, rowGap: 2.5, alignItems: 'stretch' }}>
                                                {[0, 1, 2, 3].map((i) => (
                                                    <Box key={i} sx={{ width: '100%', minWidth: 0 }}>
                                                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, width: '100%', height: 'auto' }}>
                                                            <Box sx={{ width: '100%', aspectRatio: '1', flexShrink: 0, borderRadius: 2, border: '2px solid transparent', boxSizing: 'border-box', bgcolor: '#e5e7eb', animation: 'pulse 1.5s infinite' }} />
                                                            <Box sx={{ height: 20, width: '100%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                                <Box sx={{ height: 14, width: '70%', borderRadius: 1, bgcolor: '#e5e7eb', animation: 'pulse 1.5s infinite' }} />
                                                            </Box>
                                                        </Box>
                                                    </Box>
                                                ))}
                                            </Box>
                                        ) : visibleItems.length > 0 ? (
                                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridAutoRows: '1fr', gap: 2, rowGap: 2.5, alignItems: 'stretch' }}>
                                                {visibleItems.map(tex => (
                                                    <Box
                                                        key={tex.textureLibrary_Id}
                                                        id={`texture-card-${tex.textureLibraryName.replace(/\s+/g, '_')}`}
                                                        sx={{ width: '100%', minWidth: 0 }}
                                                    >
                                                        <LazyTextureImage
                                                            texture={tex}
                                                            isSelected={selectedTexture === tex.textureLibraryName}
                                                            onSelect={handleTextureSelect}
                                                        />
                                                    </Box>
                                                ))}
                                            </Box>
                                        ) : (
                                            <Box sx={{ py: 4, textAlign: 'center' }}>
                                                <Typography sx={{ fontSize: '0.85rem', fontWeight: 700, color: isDark ? '#4a607a' : '#94A3B8' }}>
                                                    {searchQuery ? "No textures found" : "No items found"}
                                                </Typography>
                                            </Box>
                                        )}

                                        {/* Texture Tint */}
                                        <Box sx={{ mt: 3, pt: 2, borderTop: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0,0,0,0.05)' }}>
                                            <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: isDark ? '#8da0b2' : '#475569', mb: 1 }}>Texture Tint</Typography>
                                            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                                                <Box sx={{ flex: 1, height: 44, borderRadius: '12px', border: `1px solid ${isDark ? 'rgba(0, 229, 255, 0.18)' : 'rgba(0,0,0,0.1)'}`, overflow: 'hidden', position: 'relative', transition: 'all 0.2s ease', bgcolor: isDark ? '#0a1120' : undefined, '&:hover': { borderColor: ACCENT_TEAL } }}>
                                                    <input
                                                        type="color"
                                                        value={currentMaterialOverride?.color ? `#${currentMaterialOverride.color.replace('#', '')}` : '#ffffff'}
                                                        onChange={(e) => handleColorChangeInTextureTab(e.target.value)}
                                                        style={{ position: 'absolute', top: -10, left: -10, width: 'calc(100% + 20px)', height: 'calc(100% + 20px)', cursor: 'pointer', border: 'none', padding: 0 }}
                                                    />
                                                </Box>
                                                <Button variant="outlined" size="small" onClick={handleNoColor} sx={{ minWidth: 'auto', px: 2, height: 44, borderRadius: '12px', borderColor: isDark ? 'rgba(0, 229, 255, 0.18)' : 'rgba(0,0,0,0.1)', color: isDark ? '#8da0b2' : '#64748B', fontWeight: 700, fontSize: '0.75rem', textTransform: 'none', whiteSpace: 'nowrap', '&:hover': { borderColor: t.accent, color: t.accent, bgcolor: 'transparent' } }}>
                                                    Clear
                                                </Button>
                                            </Box>
                                        </Box>
                                    </>
                                ) : (
                                    <Box>
                                        <Typography variant="body2" sx={{ fontWeight: 700, color: isDark ? '#8da0b2' : '#475569', mb: 2 }}>Solid Color Picker</Typography>
                                        <Box sx={{ width: '100%', height: 80, borderRadius: '16px', border: isDark ? '1px solid rgba(0, 229, 255, 0.18)' : '1px solid rgba(0,0,0,0.1)', overflow: 'hidden', position: 'relative', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', transition: 'all 0.3s ease', '&:hover': { borderColor: t.accent, boxShadow: '0 8px 16px rgba(0,0,0,0.1)' } }}>
                                            <input
                                                type="color"
                                                value={currentMaterialOverride?.color ? `#${currentMaterialOverride.color.replace('#', '')}` : masterMaterial?.color ? `#${masterMaterial.color}` : '#ffffff'}
                                                onChange={(e) => handleColorChangeInColorTab(e.target.value)}
                                                style={{ position: 'absolute', top: -10, left: -10, width: 'calc(100% + 20px)', height: 'calc(100% + 20px)', cursor: 'pointer', border: 'none', padding: 0 }}
                                            />
                                        </Box>
                                        <Typography variant="caption" sx={{ display: 'block', mt: 2, color: isDark ? '#4a607a' : '#94A3B8', textAlign: 'center' }}>
                                            Picking a solid color will remove the active texture
                                        </Typography>
                                    </Box>
                                )}
                            </Box>
                        </Box>
                    </Box>

                    {/* Left toggle */}
                    <IconButton
                        onClick={() => setLeftSidebarOpen(!leftSidebarOpen)}
                        sx={{
                            position: 'absolute', left: leftSidebarOpen ? 320 : 0, top: '50%', transform: 'translateY(-50%)',
                            bgcolor: isDark ? 'rgba(14, 22, 33, 0.9)' : 'rgba(255, 255, 255, 0.34)',
                            width: 20, height: 38, borderRadius: '0 20px 20px 0',
                            boxShadow: '2px 0 8px rgba(0,0,0,0.08)', zIndex: 101,
                            border: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                            borderLeft: 'none', minWidth: 0, p: 0,
                            transition: 'left 0.3s ease, background 0.2s, color 0.2s',
                            pointerEvents: 'auto',
                            '&:hover': isDark ? { bgcolor: 'rgba(0, 229, 255, 0.15)', color: '#00e5ff', '& svg': { color: '#00e5ff' } } : { bgcolor: '#f8fafc', color: '#29B0A1', '& svg': { color: '#29B0A1' } },
                            '& svg': { color: isDark ? '#8da0b2' : '#6B7280', transition: 'color 0.2s ease' },
                        }}
                    >
                        {leftSidebarOpen ? <ChevronLeft sx={{ fontSize: 16 }} /> : <ChevronRight sx={{ fontSize: 16 }} />}
                    </IconButton>
                </Box>

                {/* ── Center: Transparent — existing 3D canvas shows through ── */}
                <Box sx={{ flex: 1, pointerEvents: 'none' }} />

                {/* ── Right Sidebar: Layer Properties ── */}
                {selectedMaterial && (
                    <Box sx={{ position: 'relative', width: rightSidebarOpen ? 300 : 0, transition: 'width 0.3s ease', zIndex: 100, pointerEvents: 'auto' }}>
                        <Box
                            sx={{
                                width: 300, height: '100vh',
                                background: isDark ? dk.panelBg : 'rgba(255, 255, 255, 0.8)',
                                backdropFilter: 'blur(20px)',
                                WebkitBackdropFilter: 'blur(20px)',
                                display: 'flex', flexDirection: 'column',
                                boxShadow: isDark ? '-10px 0 40px rgba(0,0,0,0.3), inset 1px 0 0 rgba(0, 229, 255, 0.06)' : '-10px 0 40px rgba(0,0,0,0.03)',
                                position: 'absolute', right: 0, top: 0,
                                transition: 'transform 0.3s ease, opacity 0.3s ease',
                                transform: rightSidebarOpen ? 'translateX(0)' : 'translateX(100%)',
                                opacity: rightSidebarOpen ? 1 : 0,
                                pointerEvents: rightSidebarOpen ? 'auto' : 'none',
                                borderLeft: isDark ? `1px solid ${dk.border}` : '1px solid rgba(0,0,0,0.08)',
                                fontFamily: "'Nunito', sans-serif",
                            }}
                        >
                            {/* Header */}
                            <Box sx={{ p: 3, pb: 1.5, mt: 3 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                                    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, bgcolor: isHole ? (isDark ? 'rgba(99,102,241,0.15)' : 'rgba(99,102,241,0.1)') : `${t.accent}15`, color: isHole ? '#6366F1' : t.accent, borderRadius: '8px', px: 1.2, py: 0.4, fontSize: '0.65rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', border: isHole ? (isDark ? '1px solid rgba(99,102,241,0.3)' : '1px solid rgba(99,102,241,0.2)') : `1px solid ${t.accent}30` }}>
                                        <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: isHole ? '#6366F1' : t.accent, flexShrink: 0 }} />
                                        {isHole ? 'Door / Window' : isStructure ? 'Structure' : 'Item'}
                                    </Box>
                                </Box>
                                <Typography variant="overline" sx={{ color: t.accent, fontWeight: 800, letterSpacing: '0.08em', display: 'block', mb: 0.5, fontSize: '0.65rem', fontFamily: "'Nunito', sans-serif" }}>
                                    Layer Properties
                                </Typography>
                                <Typography variant="h5" sx={{ color: isDark ? '#dde6f0' : '#1E293B', fontWeight: 900, mb: 0.5, fontFamily: 'Nunito', fontSize: '1.1rem', lineHeight: 1.2 }}>
                                    {selectedMaterial}
                                </Typography>
                                <Divider sx={{ mb: 1, opacity: 0.5, borderColor: t.border }} />
                            </Box>

                            {/* Content */}
                            <Box sx={{ flex: 1, overflowY: 'auto', p: 3, '&::-webkit-scrollbar': { width: '6px' }, '&::-webkit-scrollbar-thumb': { backgroundColor: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.2)', borderRadius: '10px' } }}>
                                {entity && (
                                    <Box sx={{ mb: 3, borderRadius: 2, overflow: 'hidden', border: isDark ? dk.sectionBorder : '1px solid rgba(0,0,0,0.07)', bgcolor: isDark ? dk.sectionBg : 'rgba(248,250,252,0.8)' }}>
                                        <Box sx={{ px: 2, py: 1, display: 'flex', alignItems: 'center', gap: 0.8, borderBottom: isDark ? `1px solid ${dk.border}` : '1px solid rgba(0,0,0,0.06)', bgcolor: isDark ? dk.sectionContentBg : 'rgba(0,0,0,0.02)' }}>
                                            <Box sx={{ width: 3, height: 14, borderRadius: 1, bgcolor: isHole ? '#6366F1' : t.accent, flexShrink: 0 }} />
                                            <Typography sx={{ fontSize: '0.7rem', fontWeight: 800, color: t.labelColor, letterSpacing: '0.06em', textTransform: 'uppercase', fontFamily: "'Nunito', sans-serif" }}>Default Size</Typography>
                                        </Box>
                                        <Box sx={{ p: 1.5, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                                            {dimFields.map(({ label, icon, value }) => (
                                                <Box key={label} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', bgcolor: isDark ? '#0e1621' : 'white', borderRadius: 1.5, px: 1.5, py: 1, border: `1px solid ${t.border}`, boxShadow: isDark ? 'none' : '0 1px 3px rgba(0,0,0,0.03)', gap: 0.3, transition: 'all 0.2s ease', '&:hover': { borderColor: isHole ? 'rgba(99,102,241,0.25)' : `${t.accent}40`, boxShadow: isDark ? '0 2px 8px rgba(0,0,0,0.2)' : '0 2px 8px rgba(0,0,0,0.06)' } }}>
                                                    <Typography sx={{ fontSize: '0.6rem', fontWeight: 700, color: t.labelColor, letterSpacing: '0.05em', textTransform: 'uppercase', lineHeight: 1 }}>{icon}&nbsp;{label}</Typography>
                                                    <Typography sx={{ fontSize: '0.88rem', fontWeight: 800, lineHeight: 1.2, letterSpacing: '-0.01em', color: value != null ? (isHole ? '#6366F1' : t.accent) : (isDark ? '#4a607a' : '#CBD5E1') }}>{formatDim(value)}</Typography>
                                                </Box>
                                            ))}
                                        </Box>
                                    </Box>
                                )}

                                <SliderRow label="Texture Intensity" value={textureScale} displayValue={`${textureScale}%`} min={0} max={100} step={5} onChange={(v) => setTextureScale(v)} t={t} />
                                <SliderRow label="Transparency" value={currentMaterialOverride?.opacity ?? masterMaterial?.opacity ?? 1} displayValue={`${Math.round((currentMaterialOverride?.opacity ?? masterMaterial?.opacity ?? 1) * 100)}%`} min={0} max={1} step={0.01} onChange={(v) => handlePropertyChange('opacity', v)} t={t} />
                                <SliderRow label="Reflectivity" value={currentMaterialOverride?.metalness ?? masterMaterial?.metalness ?? 0} displayValue={`${Math.round((currentMaterialOverride?.metalness ?? masterMaterial?.metalness ?? 0) * 100)}%`} min={0} max={1} step={0.01} onChange={(v) => handlePropertyChange('metalness', v)} t={t} />
                                <SliderRow label="Surface Finish" value={currentMaterialOverride?.roughness ?? masterMaterial?.roughness ?? 1} displayValue={`${Math.round((currentMaterialOverride?.roughness ?? masterMaterial?.roughness ?? 1) * 100)}%`} min={0} max={1} step={0.01} onChange={(v) => handlePropertyChange('roughness', v)} t={t} />
                            </Box>

                            {/* Footer */}
                            <Box sx={{ p: 3, borderTop: `1px solid ${t.footerBorder}`, background: t.footerBg }}>
                                <Box sx={{ display: 'flex', gap: 2 }}>
                                    <Button variant="outlined" fullWidth onClick={handleReset} sx={{ borderColor: isDark ? 'rgba(0, 229, 255, 0.18)' : 'rgba(0,0,0,0.1)', color: isDark ? '#8da0b2' : '#64748B', fontWeight: 800, py: 1.2, borderRadius: 1.5, textTransform: 'none', fontSize: '0.9rem', '&:hover': { borderColor: t.accent, color: t.accent, bgcolor: 'transparent' } }}>
                                        Reset
                                    </Button>
                                    <Button variant="contained" fullWidth onClick={handleFinish} sx={{ bgcolor: t.accent, color: 'white', fontWeight: 700, py: 1.5, borderRadius: '14px', boxShadow: `0 10px 20px ${t.accent}40`, '&:hover': { bgcolor: isDark ? '#00b8d4' : '#1E8C7F', boxShadow: `0 12px 24px ${t.accent}50`, transform: 'translateY(-2px)' }, transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)' }}>
                                        Save Changes
                                    </Button>
                                </Box>
                            </Box>
                        </Box>
                    </Box>
                )}

                {/* Right toggle */}
                {selectedMaterial && (
                    <IconButton
                        onClick={() => setRightSidebarOpen(!rightSidebarOpen)}
                        sx={{
                            position: 'absolute', right: rightSidebarOpen ? 300 : 0, top: '50%', transform: 'translateY(-50%)',
                            bgcolor: isDark ? 'rgba(14, 22, 33, 0.9)' : 'rgba(255, 255, 255, 0.34)',
                            width: 20, height: 38, borderRadius: '20px 0 0 20px',
                            boxShadow: '-2px 0 8px rgba(0,0,0,0.08)', zIndex: 101,
                            border: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                            borderRight: 'none', minWidth: 0, p: 0,
                            transition: 'right 0.3s ease, background 0.2s, color 0.2s',
                            pointerEvents: 'auto',
                            '&:hover': isDark ? { bgcolor: 'rgba(0, 229, 255, 0.15)', color: '#00e5ff', '& svg': { color: '#00e5ff' } } : { bgcolor: '#f8fafc', color: '#29B0A1', '& svg': { color: '#29B0A1' } },
                            '& svg': { color: isDark ? '#8da0b2' : '#6B7280', transition: 'color 0.2s ease' },
                        }}
                    >
                        {rightSidebarOpen ? <ChevronRight sx={{ fontSize: 16 }} /> : <ChevronLeft sx={{ fontSize: 16 }} />}
                    </IconButton>
                )}
            </Box>
        </Box>
    );
});

ItemMaterialEditorOverlay.displayName = 'ItemMaterialEditorOverlay';

/* ── Styles ─────────────────────────────────────────────────────────────── */

const overlayStyle = {
    position: 'fixed' as const,
    inset: 0,
    zIndex: 20000,
    display: 'flex',
    pointerEvents: 'none' as const,
    fontFamily: "'Nunito', sans-serif",
};
