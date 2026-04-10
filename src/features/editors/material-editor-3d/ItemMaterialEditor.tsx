import React, { Suspense, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Environment } from '@react-three/drei';
import {
    Box,
    Typography,
    Button,
    Slider,
    Divider,
    IconButton,
    Tabs,
    Tab,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { ArrowBack, ChevronLeft, ChevronRight } from '@mui/icons-material';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';

import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { useTextureStore } from '../../../store/textureStore';
import { TextureCategorySelector } from '../shared';
import type { TextureCategory, TextureLibraryItem } from '../shared/editorTypes';
import type { MaterialConfig } from '../../../core/models/Item';
import type { Item } from '../../../core/models/Item';
import type { Hole, HoleMaterialConfig } from '../../../core/models/Hole';
import { getFullImageUrl, getBaseTexture, getNormalTexture, getRoughnessTexture, getMetallicTexture } from '../../../core/utils/imageUtils';
import { MATERIAL_CODE_TEXTURE, MATERIAL_CODE_DEFAULT, ACCENT_TEAL } from '../../../core/constants/materialConstants';
import type { MasterMaterialsMap } from './useMasterMaterials';
import { SceneModel } from './SceneModel';
import { GroundGrid } from './GroundGrid';
import type { MaterialOverridesMap } from './useApplyOverrides';
import { formatDimension } from '../../../core/utils/units';
import { lt, dk } from '../../ui/right-panel/theme';
import type { ThemeTokens } from '../../ui/right-panel/theme';
import { fetchBlobUrl } from '../../../core/utils/fetchBlobUrl';

/* ── Helpers ────────────────────────────────────────────────────────────── */


// Safe OrbitControls wrapper
const SafeOrbitControls: React.FC = () => {
    const { gl, camera } = useThree();
    const [domReady, setDomReady] = useState(false);

    useEffect(() => {
        if (gl?.domElement) { setDomReady(true); return; }
        const id = requestAnimationFrame(() => { if (gl?.domElement) setDomReady(true); });
        return () => cancelAnimationFrame(id);
    }, [gl, gl?.domElement]);

    if (!domReady || !gl?.domElement || !camera) return null;

    return (
        <OrbitControls
            enableDamping
            dampingFactor={0.05}
            minDistance={3}
            maxDistance={20}
            makeDefault
        />
    );
};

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
            {/* Inner box — 36px inside 44px = 4px white gap per side */}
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
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                )}
            </Box>
            {/* Check badge — bottom-right, Unicode ✓ */}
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
    onClick: () => void;
}> = React.memo(({ texture, isSelected, onClick }) => {
    const ref = useRef<HTMLButtonElement>(null);
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const obs = new IntersectionObserver(
            ([entry]) => { if (entry.isIntersecting) { setVisible(true); obs.unobserve(el); } },
            { rootMargin: '100px' },
        );
        obs.observe(el);
        return () => obs.disconnect();
    }, []);

    const src = visible ? getFullImageUrl(texture.thumbnailIcon || '') : '';

    return (
        <button
            ref={ref}
            onClick={onClick}
            style={{
                position: 'relative',
                aspectRatio: '1',
                borderRadius: 8,
                overflow: 'hidden',
                border: isSelected ? `2.5px solid ${ACCENT_TEAL}` : '1.5px solid #e5e7eb',
                cursor: 'pointer',
                padding: 0,
                background: '#f3f4f6',
                transition: 'border-color 0.15s, transform 0.1s',
            }}
            title={texture.textureLibraryName}
        >
            {visible && src ? (
                <img
                    src={src}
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
                    background: ACCENT_TEAL,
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
LazyTextureImage.displayName = 'LazyTextureImage';

/* ── Main Component ─────────────────────────────────────────────────────── */

interface ItemMaterialEditorProps {
    entityId: string;
    onClose: () => void;
}

export const ItemMaterialEditor: React.FC<ItemMaterialEditorProps> = React.memo(({ entityId, onClose }) => {
    // ── Store selectors ──
    const itemData = useSceneStore(useCallback((s) => s.activeLayer.items[entityId], [entityId]));
    const holeData = useSceneStore(useCallback((s) => s.activeLayer.holes[entityId], [entityId]));
    const updateItem = useSceneStore((s) => s.updateItem);
    const updateHole = useSceneStore((s) => s.updateHole);
    const unit = useUIStore((s) => s.unit);
    const isDark = useUIStore((s) => s.theme) === 'dark';
    const t = isDark ? dk : lt;

    // Determine entity type
    const entity: (Item | Hole) | null = itemData || holeData || null;
    const isHole = !itemData && !!holeData;

    // ── State ──
    const [overrides, setOverrides] = useState<Record<string, any>>({});
    const [selectedMaterial, setSelectedMaterial] = useState<string | null>(null);
    const [selectedTexture, setSelectedTexture] = useState<string | null>(null);
    const [textureScale, setTextureScale] = useState(50);
    const [accordionExpanded, setAccordionExpanded] = useState(true);
    const [textureTabValue, setTextureTabValue] = useState(0); // 0=Textures, 1=Colors
    const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
    const [rightSidebarOpen, setRightSidebarOpen] = useState(true);
    const latestCategoryIdRef = useRef<number>(0);

    // Texture store
    const fetchCategories = useTextureStore((s) => s.fetchCategories);
    const fetchLibrary = useTextureStore((s) => s.fetchLibraryByCategory);
    const libraryItems = useTextureStore((s) => s.libraryItems);
    const libraryLoading = useTextureStore((s) => s.libraryLoading);
    const storeCategoryId = useTextureStore((s) => s.selectedCategoryId);
    const [localCategoryId, setLocalCategoryId] = useState<number | null>(null);
    const selectedCategoryId = localCategoryId ?? storeCategoryId;

    // Draggable materials list
    const [materialsListPosition, setMaterialsListPosition] = useState({ x: 0, y: 20 });
    const [isMaterialsListDragging, setIsMaterialsListDragging] = useState(false);
    const [materialsListDragOffset, setMaterialsListDragOffset] = useState({ x: 0, y: 0 });
    const materialsListRef = useRef<HTMLDivElement>(null);
    const initialPositionSetRef = useRef(false);

    // ── GLB URL ──
    // Fetch GLB as blob URL (like existing project's EditorMaterial3D).
    // fetchBlobUrl handles SAS token, IndexedDB caching, returns blob: URL.
    // SceneModel uses GLTFLoader.load(blobUrl) — local fetch, no CORS.
    const rawGlbUrl = entity?.asset_urls?.GLB_File_URL ?? null;
    const [resolvedGlbUrl, setResolvedGlbUrl] = useState<string | null>(null);

    console.log('[ItemMaterialEditor] entity:', entity?.name, 'asset_urls:', entity?.asset_urls, 'rawGlbUrl:', rawGlbUrl);

    useEffect(() => {
        if (!rawGlbUrl) {
            console.warn('[ItemMaterialEditor] rawGlbUrl is null/empty — no GLB to load. entity.asset_urls:', entity?.asset_urls);
            setResolvedGlbUrl(null);
            return;
        }
        console.log('[ItemMaterialEditor] Fetching GLB blob for:', rawGlbUrl);
        let cancelled = false;
        fetchBlobUrl(rawGlbUrl)
            .then((blobUrl) => {
                if (!cancelled) {
                    console.log('[ItemMaterialEditor] GLB blob resolved:', blobUrl);
                    // flushSync forces React to process this state update immediately.
                    // Without it, React 18's concurrent batching can defer the re-render
                    // indefinitely — the Canvas never receives SceneModel as a child
                    // until an external event (e.g. dev-tools resize) flushes the queue.
                    flushSync(() => {
                        setResolvedGlbUrl(blobUrl);
                    });
                }
            })
            .catch((err) => {
                console.error('[ItemMaterialEditor] Failed to fetch GLB blob:', err);
            });
        return () => { cancelled = true; };
    }, [rawGlbUrl]);

    // ── Dimension fields for right panel ──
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
        return [
            { label: 'WIDTH', icon: '──', value: props?.width?.length },
            { label: 'DEPTH', icon: '●', value: props?.depth?.length },
            { label: 'HEIGHT', icon: '↕', value: props?.height?.length },
            { label: 'ALTITUDE', icon: '↥', value: props?.altitude?.length },
        ];
    }, [entity, isHole]);

    // Load texture categories on mount
    useEffect(() => { fetchCategories(); }, [fetchCategories]);

    // ── Master materials from GLB (set by SceneModel callback) ──
    const [masterForPanel, setMasterForPanel] = useState<MasterMaterialsMap | null>(null);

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

    // ── Material options (for materials panel) ──
    const materialOptions = useMemo(() => {
        const source = masterForPanel ? (() => {
            const converted: Record<string, any> = {};
            Object.keys(masterForPanel).forEach((name) => {
                const m = masterForPanel[name];
                converted[name] = {
                    mapUrl: m.map?.url || null,
                    color: m.color || null,
                    opacity: m.opacity ?? null,
                    metalness: m.metalness ?? null,
                    roughness: m.roughness ?? null,
                };
            });
            return converted;
        })() : null;

        if (!source) return [];

        return Object.keys(source).map((name) => {
            const override = overrides[name];
            const srcMat = source[name];
            return {
                label: name,
                image: override?.mapUrl || srcMat?.mapUrl,
                color: override?.color || srcMat?.color || 'ffffff',
            };
        });
    }, [masterForPanel, overrides]);

    // ── Auto-select first material ──
    useEffect(() => {
        if (materialOptions.length > 0 && !selectedMaterial) {
            setSelectedMaterial(materialOptions[0].label);
        }
    }, [materialOptions, selectedMaterial]);

    // ── Current overrides for selected material ──
    const currentMaterialOverride = selectedMaterial ? overrides[selectedMaterial] : null;
    const masterMaterial = selectedMaterial && masterForPanel ? masterForPanel[selectedMaterial] : null;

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
        e.stopPropagation(); // Prevent bubbling to parent (would interfere with toggle)
        e.preventDefault();  // Prevent MUI focus/click handling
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
        // Also reset on pointer cancel / blur to prevent stuck drag state
        window.addEventListener('blur', up);
        return () => {
            document.removeEventListener('mousemove', move);
            document.removeEventListener('mouseup', up);
            window.removeEventListener('blur', up);
        };
    }, [isMaterialsListDragging, materialsListDragOffset]);

    // ── Texture category selection ──
    const handleCategorySelect = useCallback((cat: TextureCategory) => {
        latestCategoryIdRef.current = cat.textureCategory_Id;
        setLocalCategoryId(cat.textureCategory_Id);
        setSelectedTexture(null);
        fetchLibrary(cat.textureCategory_Id);
    }, [fetchLibrary]);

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

                return { ...prev, [selectedMaterial]: textureOverride };
            });
        });
    }, [selectedMaterial]);

    // ── Color change in Texture tab (tint — preserves texture) ──
    const handleColorChangeInTextureTab = useCallback((color: string) => {
        if (!selectedMaterial) return;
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

                return { ...prev, [selectedMaterial]: colorOverride };
            });
        });
    }, [selectedMaterial]);

    // ── Color change in Color tab (solid color — removes texture) ──
    const handleColorChangeInColorTab = useCallback((color: string) => {
        if (!selectedMaterial) return;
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
                return { ...prev, [selectedMaterial]: colorOverride };
            });
        });
    }, [selectedMaterial]);

    // ── Clear color (keep texture) ──
    const handleNoColor = useCallback(() => {
        if (!selectedMaterial) return;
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

                return { ...prev, [selectedMaterial]: noColorOverride };
            });
        });
    }, [selectedMaterial]);

    // ── Property slider changes ──
    const handlePropertyChange = useCallback((property: string, value: number) => {
        if (!selectedMaterial) return;
        flushSync(() => {
            setOverrides((prev) => ({
                ...prev,
                [selectedMaterial]: { ...(prev[selectedMaterial] || {}), [property]: value },
            }));
        });
    }, [selectedMaterial]);

    // ── Texture scale → repeat (debounced) ──
    useEffect(() => {
        if (!selectedMaterial) return;
        const timeoutId = setTimeout(() => {
            const scaleMultiplier = textureScale / 50;
            setOverrides((prev) => {
                const prevOverride = prev[selectedMaterial] || {};
                const currentRx = prevOverride.repeat?.[0];
                if (currentRx != null && Math.abs(currentRx - scaleMultiplier) < 0.001) return prev;
                return {
                    ...prev,
                    [selectedMaterial]: {
                        ...prevOverride,
                        repeat: [scaleMultiplier, scaleMultiplier] as [number, number],
                        isColorEdited: prevOverride.isColorEdited,
                    },
                };
            });
        }, 100);
        return () => clearTimeout(timeoutId);
    }, [textureScale, selectedMaterial]);

    // ── Save ──
    const handleFinish = useCallback(() => {
        if (!entity) return;

        const mergedMaterials: Record<string, any> = { ...(entity.materials || {}) };
        Object.keys(overrides).forEach((name) => {
            mergedMaterials[name] = { ...(mergedMaterials[name] || {}), ...overrides[name] };
        });

        if (isHole) {
            updateHole(entityId, { materials: mergedMaterials });
        } else {
            updateItem(entityId, { materials: mergedMaterials });
        }
        onClose();
    }, [entity, overrides, isHole, entityId, updateItem, updateHole, onClose]);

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

    // ── Material selection ──
    const handleMaterialSelect = useCallback((name: string) => {
        setSelectedMaterial(name);
        setSelectedTexture(null);
    }, []);

    // ── Format dimension ──
    const formatDim = useCallback((valueMm: number | undefined): string => {
        if (valueMm == null) return '—';
        return formatDimension(valueMm, unit);
    }, [unit]);

    /* ── NOT FOUND ── */
    if (!entity) {
        return (
            <Box sx={overlayStyle}>
                <Box sx={{ bgcolor: 'white', borderRadius: 3, p: 4, textAlign: 'center' }}>
                    <Typography variant="h6">Item not found</Typography>
                    <Button onClick={onClose} sx={{ mt: 2 }}>Close</Button>
                </Box>
            </Box>
        );
    }

    /* ──────────────────────────── RENDER ──────────────────────────── */
    return (
        <Box sx={{ ...overlayStyle, bgcolor: isDark ? '#080e18' : '#F8FAFC' }}>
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
                        {/* Header: drag handle + title + collapse toggle */}
                        <Box
                            sx={{
                                display: 'flex', alignItems: 'center',
                                minHeight: 48, pl: 1, pr: 1, py: 0,
                                cursor: 'default', userSelect: 'none',
                            }}
                        >
                            {/* Drag handle */}
                            <Box
                                component="span"
                                onMouseDown={handleMaterialsListMouseDown}
                                sx={{
                                    cursor: 'grab', '&:active': { cursor: 'grabbing' },
                                    display: 'flex', alignItems: 'center', px: 0.5,
                                }}
                            >
                                <DragIndicatorIcon sx={{ fontSize: 20, color: isDark ? '#4a607a' : '#64748B', '&:hover': { color: '#29B0A1' } }} />
                            </Box>

                            {/* Title — click toggles expand/collapse */}
                            <Box
                                onClick={() => setAccordionExpanded(prev => !prev)}
                                sx={{ flex: 1, cursor: 'pointer', pl: 1 }}
                            >
                                <Typography sx={{ fontSize: '1rem', fontWeight: 800, color: isDark ? '#dde6f0' : '#1E293B', fontFamily: "'Nunito', sans-serif" }}>
                                    Materials
                                </Typography>
                                <Typography sx={{ fontSize: '0.7rem', color: isDark ? '#4a607a' : '#64748B', fontWeight: 500, fontFamily: "'Nunito', sans-serif" }}>
                                    {materialOptions.length} layers found
                                </Typography>
                            </Box>

                            {/* Chevron toggle */}
                            <IconButton
                                size="small"
                                onClick={() => setAccordionExpanded(prev => !prev)}
                                sx={{ mr: 0.5 }}
                            >
                                <ExpandMoreIcon sx={{
                                    color: isDark ? '#8da0b2' : '#64748B',
                                    transform: accordionExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                                    transition: 'transform 0.25s ease',
                                }} />
                            </IconButton>
                        </Box>

                        {/* Collapsible content */}
                        {accordionExpanded && (
                            <Box sx={{
                                px: 2, pb: 2, pt: 0,
                                maxHeight: 300, overflowY: 'auto',
                                '&::-webkit-scrollbar': { width: 4 },
                                '&::-webkit-scrollbar-thumb': { bgcolor: 'rgba(0,0,0,0.1)', borderRadius: 10 },
                            }}>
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
                <Box sx={{ position: 'relative', width: leftSidebarOpen ? 320 : 0, transition: 'width 0.3s ease', zIndex: 100 }}>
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
                            <IconButton onClick={onClose} size="small" sx={{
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
                                '& .MuiTabs-flexContainer': {
                                    background: isDark ? 'rgba(0, 229, 255, 0.08)' : 'rgba(0,0,0,0.04)',
                                    borderRadius: '10px',
                                    p: '4px',
                                },
                                '& .MuiTabs-indicator': {
                                    display: 'none',
                                },
                                '& .MuiTab-root': {
                                    flex: 1, minHeight: 32, fontSize: '0.8rem', fontWeight: 700,
                                    textTransform: 'none', fontFamily: "'Nunito', sans-serif",
                                    color: isDark ? '#8da0b2' : '#64748B',
                                    zIndex: 1, transition: 'all 0.3s ease',
                                    borderRadius: '8px',
                                },
                                '& .Mui-selected': {
                                    color: isDark ? `${t.accent} !important` : '#1E293B !important',
                                    backgroundColor: isDark ? 'rgba(0, 229, 255, 0.15)' : 'white',
                                    boxShadow: isDark ? 'none' : '0 2px 8px rgba(0,0,0,0.08)',
                                },
                            }}
                        >
                            <Tab label="Textures" />
                            <Tab label="Colors" />
                        </Tabs>

                        {/* Scrollable content */}
                        <Box sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
                            {textureTabValue === 0 ? (
                                <Box sx={{ p: '12px 16px' }}>
                                    {/* Category selector */}
                                    <TextureCategorySelector
                                        selectedCategoryId={selectedCategoryId}
                                        onSelect={handleCategorySelect}
                                    />
                                    <Divider sx={{ my: 1.5, opacity: 0.5, borderColor: isDark ? 'rgba(0, 229, 255, 0.1)' : undefined }} />

                                    {/* Texture grid */}
                                    {libraryLoading ? (
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, padding: '4px 0' }}>
                                            {[0, 1, 2, 3].map((i) => (
                                                <div key={i} style={{ aspectRatio: '1', borderRadius: 8, background: '#e5e7eb', animation: 'pulse 1.5s infinite' }} />
                                            ))}
                                        </div>
                                    ) : libraryItems.length > 0 ? (
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, padding: '4px 0' }}>
                                            {libraryItems
                                                .filter((ti: any) => !ti.is_Asset_Texture)
                                                .map((tex: any) => (
                                                    <LazyTextureImage
                                                        key={tex.textureLibrary_Id}
                                                        texture={tex}
                                                        isSelected={selectedTexture === tex.textureLibraryName}
                                                        onClick={() => handleTextureSelect(tex)}
                                                    />
                                                ))}
                                        </div>
                                    ) : (
                                        <Box sx={{ py: 4, textAlign: 'center' }}>
                                            <Typography sx={{ fontSize: '0.85rem', fontWeight: 700, color: isDark ? '#4a607a' : '#94A3B8' }}>
                                                Texture is not available for this category.
                                            </Typography>
                                            <Typography sx={{ fontSize: '0.75rem', color: isDark ? '#4a607a' : '#CBD5E1', mt: 0.5 }}>
                                                Please select a different category
                                            </Typography>
                                        </Box>
                                    )}

                                    {/* Texture Tint */}
                                    <Box sx={{ mt: 2 }}>
                                        <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: isDark ? '#8da0b2' : '#475569', mb: 1 }}>
                                            Texture Tint
                                        </Typography>
                                        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                                            <Box sx={{
                                                flex: 1, height: 44, borderRadius: '12px',
                                                border: `1px solid ${isDark ? 'rgba(0, 229, 255, 0.18)' : 'rgba(0,0,0,0.1)'}`,
                                                overflow: 'hidden', position: 'relative',
                                                transition: 'all 0.2s ease',
                                                bgcolor: isDark ? '#0a1120' : undefined,
                                                '&:hover': { borderColor: ACCENT_TEAL },
                                            }}>
                                                <input
                                                    type="color"
                                                    value={currentMaterialOverride?.color ? `#${currentMaterialOverride.color.replace('#', '')}` : '#ffffff'}
                                                    onChange={(e) => handleColorChangeInTextureTab(e.target.value)}
                                                    style={{
                                                        position: 'absolute', top: -10, left: -10,
                                                        width: 'calc(100% + 20px)', height: 'calc(100% + 20px)',
                                                        cursor: 'pointer', border: 'none', padding: 0,
                                                    }}
                                                />
                                            </Box>
                                            <Button
                                                variant="outlined"
                                                size="small"
                                                onClick={handleNoColor}
                                                sx={{
                                                    minWidth: 'auto', px: 2, height: 44, borderRadius: '12px',
                                                    borderColor: isDark ? 'rgba(0, 229, 255, 0.18)' : 'rgba(0,0,0,0.1)',
                                                    color: isDark ? '#8da0b2' : '#64748B', fontWeight: 700, fontSize: '0.75rem',
                                                    textTransform: 'none', whiteSpace: 'nowrap',
                                                    '&:hover': { borderColor: t.accent, color: t.accent, bgcolor: 'transparent' },
                                                }}
                                            >
                                                Clear
                                            </Button>
                                        </Box>
                                    </Box>
                                </Box>
                            ) : (
                                /* Colors Tab */
                                <Box sx={{ p: '12px 16px' }}>
                                    <Typography variant="body2" sx={{ fontWeight: 700, color: isDark ? '#8da0b2' : '#475569', mb: 2 }}>
                                        Solid Color Picker
                                    </Typography>
                                    <Box sx={{
                                        width: '100%', height: 80, borderRadius: '16px',
                                        border: isDark ? '1px solid rgba(0, 229, 255, 0.18)' : '1px solid rgba(0,0,0,0.1)',
                                        overflow: 'hidden', position: 'relative',
                                        boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
                                        transition: 'all 0.3s ease',
                                        '&:hover': { borderColor: t.accent, boxShadow: '0 8px 16px rgba(0,0,0,0.1)' },
                                    }}>
                                        <input
                                            type="color"
                                            value={currentMaterialOverride?.color
                                                ? `#${currentMaterialOverride.color.replace('#', '')}`
                                                : masterMaterial?.color ? `#${masterMaterial.color}` : '#ffffff'}
                                            onChange={(e) => handleColorChangeInColorTab(e.target.value)}
                                            style={{
                                                position: 'absolute', top: -10, left: -10,
                                                width: 'calc(100% + 20px)', height: 'calc(100% + 20px)',
                                                cursor: 'pointer', border: 'none', padding: 0,
                                            }}
                                        />
                                    </Box>
                                    <Typography variant="caption" sx={{ display: 'block', mt: 2, color: isDark ? '#4a607a' : '#94A3B8', textAlign: 'center' }}>
                                        Picking a solid color will remove the active texture
                                    </Typography>
                                </Box>
                            )}
                        </Box>
                    </Box>

                    {/* Left toggle */}
                    <IconButton
                        onClick={() => setLeftSidebarOpen(!leftSidebarOpen)}
                        sx={{
                            position: 'absolute',
                            left: leftSidebarOpen ? 320 : 0,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            bgcolor: isDark ? 'rgba(14, 22, 33, 0.9)' : 'rgba(255, 255, 255, 0.34)',
                            width: 20, height: 38,
                            borderRadius: '0 20px 20px 0',
                            boxShadow: '2px 0 8px rgba(0,0,0,0.08)', zIndex: 101,
                            border: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                            borderLeft: 'none',
                            minWidth: 0, p: 0,
                            transition: 'left 0.3s ease, background 0.2s, color 0.2s',
                            '&:hover': isDark
                                ? { bgcolor: 'rgba(0, 229, 255, 0.15)', color: '#00e5ff', '& svg': { color: '#00e5ff' } }
                                : { bgcolor: '#f8fafc', color: '#29B0A1', '& svg': { color: '#29B0A1' } },
                            '& svg': { color: isDark ? '#8da0b2' : '#6B7280', transition: 'color 0.2s ease' },
                        }}
                    >
                        {leftSidebarOpen ? <ChevronLeft sx={{ fontSize: 16 }} /> : <ChevronRight sx={{ fontSize: 16 }} />}
                    </IconButton>
                </Box>

                {/* ── Center: 3D Canvas ── */}
                <Box
                    sx={{
                        flex: 1, position: 'relative', cursor: 'grab',
                        '&:active': { cursor: 'grabbing' },
                        background: isDark ? 'linear-gradient(180deg, #0a1120 0%, #080e18 100%)' : 'linear-gradient(180deg, #F8FAFC 0%, #E2E8F0 100%)',
                    }}
                >
                    <Canvas camera={{ position: [3, 3, 5], fov: 45 }} shadows dpr={[1, 2]} frameloop="always">
                        <ambientLight intensity={0.8} />
                        <spotLight position={[10, 10, 10]} angle={0.15} penumbra={1} intensity={100} castShadow />
                        <Suspense fallback={null}>
                            <Environment preset="warehouse" background={false} />
                        </Suspense>
                        <SafeOrbitControls />
                        <GroundGrid />
                        {resolvedGlbUrl && (
                            <group position={[0, 0, 0]}>
                                <SceneModel
                                    url={resolvedGlbUrl}
                                    overrides={overrides as MaterialOverridesMap}
                                    onMasterMaterials={setMasterForPanel}
                                />
                            </group>
                        )}
                    </Canvas>
                </Box>

                {/* ── Right Sidebar: Layer Properties ── */}
                {selectedMaterial && (
                    <Box sx={{ position: 'relative', width: rightSidebarOpen ? 300 : 0, transition: 'width 0.3s ease', zIndex: 100 }}>
                        <Box
                            sx={{
                                width: 300, height: '100vh',
                                background: isDark ? dk.panelBg : 'rgba(255, 255, 255, 0.8)',
                                backdropFilter: 'blur(20px)',
                                WebkitBackdropFilter: 'blur(20px)',
                                display: 'flex', flexDirection: 'column',
                                boxShadow: isDark
                                    ? '-10px 0 40px rgba(0,0,0,0.3), inset 1px 0 0 rgba(0, 229, 255, 0.06)'
                                    : '-10px 0 40px rgba(0,0,0,0.03)',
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
                                {/* Type badge */}
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                                    <Box sx={{
                                        display: 'inline-flex', alignItems: 'center', gap: 0.5,
                                        bgcolor: isHole ? (isDark ? 'rgba(99,102,241,0.15)' : 'rgba(99,102,241,0.1)') : `${t.accent}15`,
                                        color: isHole ? '#6366F1' : t.accent,
                                        borderRadius: '8px', px: 1.2, py: 0.4,
                                        fontSize: '0.65rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase',
                                        border: isHole ? (isDark ? '1px solid rgba(99,102,241,0.3)' : '1px solid rgba(99,102,241,0.2)') : `1px solid ${t.accent}30`,
                                    }}>
                                        <Box sx={{
                                            width: 6, height: 6, borderRadius: '50%',
                                            bgcolor: isHole ? '#6366F1' : t.accent, flexShrink: 0,
                                        }} />
                                        {isHole ? 'Door / Window' : 'Item'}
                                    </Box>
                                </Box>

                                <Typography variant="overline" sx={{
                                    color: t.accent, fontWeight: 800, letterSpacing: '0.08em',
                                    display: 'block', mb: 0.5, fontSize: '0.65rem', fontFamily: "'Nunito', sans-serif",
                                }}>
                                    Layer Properties
                                </Typography>
                                <Typography variant="h5" sx={{
                                    color: isDark ? '#dde6f0' : '#1E293B', fontWeight: 900, mb: 0.5,
                                    fontFamily: 'Nunito', fontSize: '1.1rem', lineHeight: 1.2,
                                }}>
                                    {selectedMaterial}
                                </Typography>
                                <Divider sx={{ mb: 1, opacity: 0.5, borderColor: t.border }} />
                            </Box>

                            {/* Content */}
                            <Box sx={{
                                flex: 1, overflowY: 'auto', p: 3,
                                '&::-webkit-scrollbar': { width: '6px' },
                                '&::-webkit-scrollbar-thumb': { backgroundColor: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.2)', borderRadius: '10px' },
                            }}>
                                {/* Size info */}
                                {entity && (
                                    <Box sx={{
                                        mb: 3, borderRadius: 2, overflow: 'hidden',
                                        border: isDark ? dk.sectionBorder : '1px solid rgba(0,0,0,0.07)',
                                        bgcolor: isDark ? dk.sectionBg : 'rgba(248,250,252,0.8)',
                                    }}>
                                        <Box sx={{
                                            px: 2, py: 1, display: 'flex', alignItems: 'center', gap: 0.8,
                                            borderBottom: isDark ? `1px solid ${dk.border}` : '1px solid rgba(0,0,0,0.06)',
                                            bgcolor: isDark ? dk.sectionContentBg : 'rgba(0,0,0,0.02)',
                                        }}>
                                            <Box sx={{ width: 3, height: 14, borderRadius: 1, bgcolor: isHole ? '#6366F1' : t.accent, flexShrink: 0 }} />
                                            <Typography sx={{ fontSize: '0.7rem', fontWeight: 800, color: t.labelColor, letterSpacing: '0.06em', textTransform: 'uppercase', fontFamily: "'Nunito', sans-serif" }}>
                                                Default Size
                                            </Typography>
                                        </Box>
                                        <Box sx={{ p: 1.5, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                                            {dimFields.map(({ label, icon, value }) => (
                                                <Box key={label} sx={{
                                                    display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
                                                    bgcolor: isDark ? '#0e1621' : 'white', borderRadius: 1.5, px: 1.5, py: 1,
                                                    border: `1px solid ${t.border}`, boxShadow: isDark ? 'none' : '0 1px 3px rgba(0,0,0,0.03)',
                                                    gap: 0.3, transition: 'all 0.2s ease',
                                                    '&:hover': {
                                                        borderColor: isHole ? 'rgba(99,102,241,0.25)' : `${t.accent}40`,
                                                        boxShadow: isDark ? '0 2px 8px rgba(0,0,0,0.2)' : '0 2px 8px rgba(0,0,0,0.06)',
                                                    },
                                                }}>
                                                    <Typography sx={{ fontSize: '0.6rem', fontWeight: 700, color: t.labelColor, letterSpacing: '0.05em', textTransform: 'uppercase', lineHeight: 1 }}>
                                                        {icon}&nbsp;{label}
                                                    </Typography>
                                                    <Typography sx={{
                                                        fontSize: '0.88rem', fontWeight: 800, lineHeight: 1.2, letterSpacing: '-0.01em',
                                                        color: value != null ? (isHole ? '#6366F1' : t.accent) : (isDark ? '#4a607a' : '#CBD5E1'),
                                                    }}>
                                                        {formatDim(value)}
                                                    </Typography>
                                                </Box>
                                            ))}
                                        </Box>
                                    </Box>
                                )}

                                {/* Texture Intensity */}
                                <SliderRow
                                    label="Texture Intensity"
                                    value={textureScale}
                                    displayValue={`${textureScale}%`}
                                    min={0} max={100} step={5}
                                    onChange={(v) => setTextureScale(v)}
                                    t={t}
                                />

                                {/* Transparency */}
                                <SliderRow
                                    label="Transparency"
                                    value={currentMaterialOverride?.opacity ?? masterMaterial?.opacity ?? 1}
                                    displayValue={`${Math.round((currentMaterialOverride?.opacity ?? masterMaterial?.opacity ?? 1) * 100)}%`}
                                    min={0} max={1} step={0.01}
                                    onChange={(v) => handlePropertyChange('opacity', v)}
                                    t={t}
                                />

                                {/* Reflectivity */}
                                <SliderRow
                                    label="Reflectivity"
                                    value={currentMaterialOverride?.metalness ?? masterMaterial?.metalness ?? 0}
                                    displayValue={`${Math.round((currentMaterialOverride?.metalness ?? masterMaterial?.metalness ?? 0) * 100)}%`}
                                    min={0} max={1} step={0.01}
                                    onChange={(v) => handlePropertyChange('metalness', v)}
                                    t={t}
                                />

                                {/* Surface Finish */}
                                <SliderRow
                                    label="Surface Finish"
                                    value={currentMaterialOverride?.roughness ?? masterMaterial?.roughness ?? 1}
                                    displayValue={`${Math.round((currentMaterialOverride?.roughness ?? masterMaterial?.roughness ?? 1) * 100)}%`}
                                    min={0} max={1} step={0.01}
                                    onChange={(v) => handlePropertyChange('roughness', v)}
                                    t={t}
                                />
                            </Box>

                            {/* Footer */}
                            <Box sx={{ p: 3, borderTop: `1px solid ${t.footerBorder}`, background: t.footerBg }}>
                                <Box sx={{ display: 'flex', gap: 2 }}>
                                    <Button
                                        variant="outlined"
                                        fullWidth
                                        onClick={handleReset}
                                        sx={{
                                            borderColor: isDark ? 'rgba(0, 229, 255, 0.18)' : 'rgba(0,0,0,0.1)',
                                            color: isDark ? '#8da0b2' : '#64748B', fontWeight: 800,
                                            py: 1.2, borderRadius: 1.5, textTransform: 'none', fontSize: '0.9rem',
                                            '&:hover': { borderColor: t.accent, color: t.accent, bgcolor: 'transparent' },
                                        }}
                                    >
                                        Reset
                                    </Button>
                                    <Button
                                        variant="contained"
                                        fullWidth
                                        onClick={handleFinish}
                                        sx={{
                                            bgcolor: t.accent, color: 'white', fontWeight: 700,
                                            py: 1.5, borderRadius: '14px',
                                            boxShadow: `0 10px 20px ${t.accent}40`,
                                            '&:hover': {
                                                bgcolor: isDark ? '#00b8d4' : '#1E8C7F',
                                                boxShadow: `0 12px 24px ${t.accent}50`,
                                                transform: 'translateY(-2px)',
                                            },
                                            transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                                        }}
                                    >
                                        Save Changes
                                    </Button>
                                </Box>
                            </Box>
                        </Box>

                    </Box>
                )}

                {/* Right toggle — mirrors left toggle style */}
                {selectedMaterial && (
                    <IconButton
                        onClick={() => setRightSidebarOpen(!rightSidebarOpen)}
                        sx={{
                            position: 'absolute',
                            right: rightSidebarOpen ? 300 : 0,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            bgcolor: isDark ? 'rgba(14, 22, 33, 0.9)' : 'rgba(255, 255, 255, 0.34)',
                            width: 20, height: 38,
                            borderRadius: '20px 0 0 20px',
                            boxShadow: '-2px 0 8px rgba(0,0,0,0.08)', zIndex: 101,
                            border: isDark ? '1px solid rgba(0, 229, 255, 0.1)' : '1px solid rgba(0, 0, 0, 0.06)',
                            borderRight: 'none',
                            minWidth: 0, p: 0,
                            transition: 'right 0.3s ease, background 0.2s, color 0.2s',
                            '&:hover': isDark
                                ? { bgcolor: 'rgba(0, 229, 255, 0.15)', color: '#00e5ff', '& svg': { color: '#00e5ff' } }
                                : { bgcolor: '#f8fafc', color: '#29B0A1', '& svg': { color: '#29B0A1' } },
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

ItemMaterialEditor.displayName = 'ItemMaterialEditor';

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

/* ── Styles ─────────────────────────────────────────────────────────────── */

const overlayStyle = {
    position: 'fixed' as const,
    inset: 0,
    zIndex: 20000,
    display: 'flex',
    bgcolor: '#F8FAFC',
    fontFamily: "'Nunito', sans-serif",
};

