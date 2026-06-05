import React, { useEffect, useMemo, useState, useRef, useCallback } from 'react';
import {
    Box,
    IconButton,
    Typography,
    Skeleton,
    CardMedia,
    useTheme,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { modelService, type ModelItem } from '../../../services/modelService';
import { getFullImageUrl } from '../../../core/utils/imageUtils';

const IMG_RATIO = 0.7;

// Module-level cache so asset list survives panel close/reopen without refetch
let assetCache: ModelItem[] = [];

/**
 * Standalone floating panel for replacing a door/window asset.
 * Uses its own uiStore state (replaceModelPanel), not the editor dialog system.
 */
export const ReplaceModelPanel: React.FC = React.memo(() => {
    const theme = useTheme();

    // Granular selectors to avoid re-renders
    const open = useUIStore(s => s.replaceModelPanel.open);
    const holeId = useUIStore(s => s.replaceModelPanel.holeId);
    const closePanel = useUIStore(s => s.closeReplaceModelPanel);

    // Only subscribe to scene when panel is open
    const hole = useSceneStore(s => (open && holeId) ? s.activeLayer.holes[holeId] ?? null : null);
    const updateHole = useSceneStore(s => s.updateHole);

    const [allAssets, setAllAssets] = useState<ModelItem[]>(assetCache);
    const [loading, setLoading] = useState(false);
    const [fetchError, setFetchError] = useState(false);

    const [isExpanded, setIsExpanded] = useState(false);
    const [position, setPosition] = useState({ x: 90, y: 72 });
    const isDraggingRef = useRef(false);
    const [, forceRenderDrag] = useState(0);
    const dragStartPos = useRef({ x: 0, y: 0 });
    const dialogRef = useRef<HTMLDivElement>(null);
    const positionRef = useRef(position);
    positionRef.current = position;

    // Reset state when panel opens
    useEffect(() => {
        if (open) {
            setIsExpanded(false);
            setPosition({ x: 90, y: 72 });
        }
    }, [open]);

    // Fetch all assets when panel opens (module-level cache persists)
    useEffect(() => {
        if (!open) return;
        if (assetCache.length > 0) {
            if (allAssets.length === 0) setAllAssets(assetCache);
            return;
        }

        let cancelled = false;
        setLoading(true);
        setFetchError(false);

        modelService.fetchModels()
            .then((models) => {
                if (!cancelled) {
                    assetCache = models;
                    setAllAssets(models);
                    setLoading(false);
                }
            })
            .catch((err) => {
                console.error('Failed to fetch assets for Replace panel:', err);
                if (!cancelled) {
                    setFetchError(true);
                    setLoading(false);
                }
            });

        return () => { cancelled = true; };
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Click outside to close ──
    // NOTE: Must use 'pointerdown' (not 'mousedown') because the 2D canvas
    // calls preventDefault() on pointerdown which suppresses the mousedown event.
    const openedAtRef = useRef(0);
    useEffect(() => {
        if (!open) return;
        openedAtRef.current = Date.now();

        const handlePointerDown = (e: PointerEvent) => {
            // Ignore clicks within 200ms of open to avoid the trigger-click closing it
            if (Date.now() - openedAtRef.current < 200) return;
            if (dialogRef.current && !dialogRef.current.contains(e.target as Node)) {
                closePanel();
            }
        };

        document.addEventListener('pointerdown', handlePointerDown, true);
        return () => document.removeEventListener('pointerdown', handlePointerDown, true);
    }, [open, closePanel]);

    // Determine hole type (door / window)
    // Priority: name/type (explicit) → URL paths (heuristic) → dimensions (fallback)
    // "opening" is always treated as door (matches existing editor behaviour)
    const holeType = useMemo((): 'door' | 'window' => {
        if (!hole) return 'door';

        const name = (hole.name || '').toLowerCase();
        const type = ((hole as any).type || '').toLowerCase();

        // 1) Explicit name/type — most reliable, checked first
        if (name.includes('opening') || type === 'opening') return 'door';
        if (name.includes('door') || type === 'door') return 'door';
        if (name.includes('window') || type === 'window') return 'window';

        // 2) URL paths — may contain mixed keywords; check door before window
        const urls = [
            hole.asset_urls?.SVG_URL, hole.asset_urls?.GLB_File_URL,
        ].join(' ').toLowerCase();

        if (urls.includes('door') || urls.includes('opening')) return 'door';
        if (urls.includes('window')) return 'window';

        // 3) Dimension-based fallback (windows are elevated; doors are floor-level)
        const height = hole.properties?.height?.length ?? 0;
        const altitude = hole.properties?.altitude?.length ?? 0;
        if (height > 0 && altitude > 300) return 'window';
        return 'door';
    }, [hole]);

    const currentAssetId = hole?.asset_urls?.assetId_3D;

    // Filter assets: slug === 'hole' + matching door/window type
    const filteredAssets = useMemo(() => {
        if (allAssets.length === 0) return [];

        const typed = allAssets.filter(m => {
            if (!m.isActive || !m.asset3D) return false;
            const slug = (m.asset3D.slug || m.slug || '').toLowerCase();
            if (slug !== 'hole') return false;

            const allFields = [
                m.asset3D.asset_Type, m.asset3D.asset3D_Name, m.asset3D.label,
                m.asset3D.lowPoly_Glb, m.asset3D.highPoly_Glb, m.asset3D.glb_Url,
            ].join(' ').toLowerCase();

            if (holeType === 'door') return allFields.includes('door') || allFields.includes('opening');
            return allFields.includes('window');
        });

        // Sort: current asset first
        if (currentAssetId) {
            typed.sort((a, b) => {
                if (a.asset3D.asset3D_Id === currentAssetId) return -1;
                if (b.asset3D.asset3D_Id === currentAssetId) return 1;
                return 0;
            });
        }

        return typed;
    }, [allAssets, holeType, currentAssetId]);

    // Replace handler
    const handleReplace = useCallback((model: ModelItem) => {
        if (!hole || !holeId) return;
        const asset = model.asset3D;
        if (currentAssetId === asset.asset3D_Id) {
            closePanel();
            return;
        }

        // Asset API dimensions are in CM; hole properties are stored in MM → multiply by 10.
        // Fall back to existing hole dimensions (already in MM) when the asset has no value.
        // if user want to change the properties. enable this block
        // const widthMm = asset.width ? asset.width * 10 : hole.properties.width.length;
        // const heightMm = asset.height ? asset.height * 10 : hole.properties.height.length;
        // const thicknessMm = asset.thickness ? asset.thickness * 10 : hole.properties.thickness.length;

        // Derive hole type from the NEW asset name (matches uiStore setPreviewItemAndTool
        // and Editor2D COMMIT_HOLE logic). Without this, replacing e.g. a sliding door with
        // a normal door would keep the old "sliding" type and render the wrong shape.
        const newName = (asset.label || asset.asset3D_Name || '').toLowerCase();
        let newType: string = (hole as any).type || 'door';
        if (newName.includes('opening')) newType = 'opening';
        else if (newName.includes('sliding')) newType = 'sliding';
        else if (newName.includes('window')) newType = 'window';
        else if (newName.includes('door')) newType = 'door';

        updateHole(holeId, {
            type: newType,
            assetId: asset.asset3D_Id.toString(),
            asset_urls: {
                assetId_3D: asset.asset3D_Id,
                GLB_File_URL: asset.lowPoly_Glb || asset.glb_Url || null,
                SVG_URL: asset.svg_Url || null,
            },
            properties: {
                ...hole.properties,
                // if user want to change the properties. enable this block
                // width: { length: widthMm },
                // height: { length: heightMm },
                // thickness: { length: thicknessMm },
            },
            name: asset.label || asset.asset3D_Name || hole.name,
            materials: {},
        } as any);

        closePanel();
    }, [hole, holeId, currentAssetId, updateHole, closePanel]);

    // ── Drag handlers (direct DOM mutation to avoid per-frame re-renders) ──
    const handleDragStart = useCallback((e: React.MouseEvent) => {
        if (!dialogRef.current) return;
        isDraggingRef.current = true;
        const rect = dialogRef.current.getBoundingClientRect();
        dragStartPos.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        forceRenderDrag(n => n + 1);
    }, []);

    useEffect(() => {
        if (!isDraggingRef.current) return;

        const onMove = (e: MouseEvent) => {
            if (!dialogRef.current) return;
            const x = e.clientX - dragStartPos.current.x;
            const y = e.clientY - dragStartPos.current.y;
            dialogRef.current.style.left = `${x}px`;
            dialogRef.current.style.top = `${y}px`;
            positionRef.current = { x, y };
        };
        const onUp = () => {
            isDraggingRef.current = false;
            setPosition(positionRef.current);
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    });

    if (!open || !holeId || !hole) return null;

    const panelWidth = isExpanded ? 560 : 280;
    const gridCols = isExpanded ? 4 : 2;
    const dragging = isDraggingRef.current;

    return (
        <Box
            ref={dialogRef}
            sx={{
                width: panelWidth,
                height: isExpanded ? '85vh' : 520,
                maxHeight: isExpanded ? '85vh' : 520,
                borderRadius: '16px',
                overflow: 'hidden',
                position: 'fixed',
                top: position.y,
                left: position.x,
                zIndex: 1300,
                backgroundColor: theme.palette.mode === 'dark' ? '#1e1e1e' : '#ffffff',
                boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
                display: 'flex',
                flexDirection: 'column',
                transition: dragging ? 'none' : 'width 0.3s ease, height 0.3s ease',
                cursor: dragging ? 'grabbing' : 'default',
                pointerEvents: 'auto',
            }}
        >
            {/* Header */}
            <Box
                sx={{
                    background: 'linear-gradient(135deg, #1E8C7F 0%, #145C54 100%)',
                    color: 'white',
                    flexShrink: 0,
                }}
            >
                <Box
                    sx={{
                        px: 2, py: 1.5,
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        cursor: dragging ? 'grabbing' : 'grab',
                        userSelect: 'none',
                    }}
                    onMouseDown={(e) => {
                        const target = e.target as HTMLElement;
                        if (!target.closest('button')) handleDragStart(e);
                    }}
                >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 1, minWidth: 0 }}>
                        <DragIndicatorIcon sx={{ fontSize: 18, opacity: 0.8, pointerEvents: 'none' }} />
                        <Typography
                            variant="subtitle1"
                            sx={{ fontWeight: 600, fontSize: '0.95rem', color: 'white', pointerEvents: 'none' }}
                        >
                            Replace {holeType === 'window' ? 'Window' : 'Door'}
                        </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <IconButton size="small" onClick={() => setIsExpanded(!isExpanded)} sx={{ color: 'white', p: 0.5 }}>
                            {isExpanded ? <FullscreenExitIcon sx={{ fontSize: 18 }} /> : <FullscreenIcon sx={{ fontSize: 18 }} />}
                        </IconButton>
                        <IconButton size="small" onClick={closePanel} sx={{ color: 'white', p: 0.5 }}>
                            <CloseIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                    </Box>
                </Box>
            </Box>

            {/* Scrollable Grid */}
            <Box
                sx={{
                    flex: 1,
                    overflowY: 'auto',
                    overflowX: 'hidden',
                    px: 1.5, pt: 1, pb: 1.5,
                    minHeight: 0,
                    '&::-webkit-scrollbar': { width: 6 },
                    '&::-webkit-scrollbar-thumb': {
                        background: 'rgba(0,0,0,0.15)',
                        borderRadius: 3,
                        '&:hover': { background: 'rgba(0,0,0,0.25)' },
                    },
                }}
            >
                {loading ? (
                    <SkeletonGrid cols={gridCols} />
                ) : fetchError ? (
                    <CenteredMessage color="error.main">
                        Failed to load assets. Please try again.
                    </CenteredMessage>
                ) : filteredAssets.length === 0 ? (
                    <CenteredMessage color="text.secondary">
                        No {holeType === 'window' ? 'window' : 'door'} assets found
                    </CenteredMessage>
                ) : (
                    <Box
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: `repeat(${gridCols}, 1fr)`,
                            gap: 1.5,
                            mt: 0.5,
                        }}
                    >
                        {filteredAssets.map((model) => (
                            <AssetCard
                                key={model.asset3D.asset3D_Id}
                                model={model}
                                isSelected={currentAssetId === model.asset3D.asset3D_Id}
                                onClick={handleReplace}
                            />
                        ))}
                    </Box>
                )}
            </Box>
        </Box>
    );
});

ReplaceModelPanel.displayName = 'ReplaceModelPanel';

// ── Extracted sub-components (React.memo to prevent re-renders) ──

interface AssetCardProps {
    model: ModelItem;
    isSelected: boolean;
    onClick: (model: ModelItem) => void;
}

const AssetCard: React.FC<AssetCardProps> = React.memo(({ model, isSelected, onClick }) => {
    const asset = model.asset3D;
    const [imageLoaded, setImageLoaded] = useState(false);
    const [imageError, setImageError] = useState(false);
    const imageUrl = getFullImageUrl(asset.thumbnail_Url);

    return (
        <Box
            onClick={() => onClick(model)}
            sx={{
                borderRadius: '6px',
                overflow: 'hidden',
                cursor: 'pointer',
                border: isSelected ? '2px solid #14B8A6' : '1px solid rgba(0,0,0,0.08)',
                boxShadow: isSelected ? '0 4px 12px rgba(20,184,166,0.25)' : '0 1px 3px rgba(0,0,0,0.08)',
                transform: isSelected ? 'scale(1.02)' : 'scale(1)',
                transition: 'all 0.2s ease',
                bgcolor: 'background.paper',
                '&:hover': {
                    transform: 'translateY(-3px) scale(1.01)',
                    boxShadow: '0 6px 16px rgba(0,0,0,0.12)',
                    borderColor: isSelected ? '#14B8A6' : 'rgba(20,184,166,0.3)',
                },
            }}
        >
            {/* Thumbnail */}
            <Box sx={{ position: 'relative', width: '100%', pt: `${IMG_RATIO * 100}%`, bgcolor: 'action.hover' }}>
                {isSelected && (
                    <Box
                        sx={{
                            position: 'absolute', top: 4, left: 4, zIndex: 2,
                            bgcolor: '#14B8A6', color: 'white',
                            px: 0.8, py: 0.25, borderRadius: '4px',
                            fontSize: '0.65rem', fontWeight: 700,
                        }}
                    >
                        Selected
                    </Box>
                )}
                {!imageLoaded && !imageError && (
                    <Skeleton
                        variant="rectangular"
                        animation="wave"
                        sx={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}
                    />
                )}
                <CardMedia
                    component="img"
                    image={imageError ? 'https://via.placeholder.com/200?text=No+Image' : imageUrl}
                    alt={asset.label || asset.asset3D_Name}
                    onLoad={() => setImageLoaded(true)}
                    onError={() => { setImageError(true); setImageLoaded(true); }}
                    sx={{
                        position: 'absolute',
                        top: 0, left: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        opacity: imageLoaded ? 1 : 0,
                        transition: 'opacity 0.3s ease',
                    }}
                />
            </Box>
            {/* Label */}
            <Box sx={{ px: 1, py: 0.75 }}>
                <Typography
                    variant="body2"
                    noWrap
                    title={asset.label || asset.asset3D_Name}
                    sx={{ fontSize: '0.8rem', fontWeight: 500, color: 'text.primary' }}
                >
                    {asset.label || asset.asset3D_Name}
                </Typography>
            </Box>
        </Box>
    );
});

AssetCard.displayName = 'AssetCard';

const SkeletonGrid: React.FC<{ cols: number }> = React.memo(({ cols }) => (
    <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 1.5, mt: 0.5 }}>
        {Array.from({ length: 6 }).map((_, i) => (
            <Box key={i} sx={{ borderRadius: '6px', overflow: 'hidden' }}>
                <Skeleton variant="rectangular" sx={{ width: '100%', pt: `${IMG_RATIO * 100}%` }} />
                <Skeleton variant="text" sx={{ mx: 1, mt: 0.5 }} />
            </Box>
        ))}
    </Box>
));

SkeletonGrid.displayName = 'SkeletonGrid';

const CenteredMessage: React.FC<{ color: string; children: React.ReactNode }> = React.memo(({ color, children }) => (
    <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 200 }}>
        <Typography variant="body2" sx={{ color }}>{children}</Typography>
    </Box>
));

CenteredMessage.displayName = 'CenteredMessage';
