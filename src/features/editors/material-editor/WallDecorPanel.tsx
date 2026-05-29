import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowBack, Search, Close } from '@mui/icons-material';
import { modelService, type ModelItem } from '../../../services/modelService';
import { getFullImageUrl } from '../../../core/utils/imageUtils';

export const WALL_DECOR_DRAG_KIND = 'wall_decor_asset';

export interface WallDecorDragPayload {
    kind: typeof WALL_DECOR_DRAG_KIND;
    model: ModelItem;
}

interface WallDecorPanelProps {
    onClose: () => void;
}

export const WallDecorPanel: React.FC<WallDecorPanelProps> = React.memo(({ onClose }) => {
    const [models, setModels] = useState<ModelItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState('');

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        modelService.fetchModels()
            .then(list => {
                if (cancelled) return;
                const wallMount = list.filter(m => {
                    const t = m.asset3D?.mounting_Type;
                    return t === 'wall_mount' || t === 'wall_mounted';
                });
                setModels(wallMount);
                setError(null);
            })
            .catch(err => {
                if (cancelled) return;
                console.error('Failed to fetch wall decor assets', err);
                setError('Failed to load assets');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => { cancelled = true; };
    }, []);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return models;
        return models.filter(m => {
            const label = (m.asset3D?.label || m.asset3D?.asset3D_Name || m.vendorProductName || '').toLowerCase();
            return label.includes(q);
        });
    }, [models, search]);

    return (
        <div style={panelStyle}>
            <div style={headerStyle}>
                <button onClick={onClose} style={backBtnStyle} aria-label="Back">
                    <ArrowBack style={{ fontSize: 18 }} />
                </button>
                <div style={{ paddingLeft: 8 }}>
                    <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#1E293B', fontFamily: "'Nunito', sans-serif", marginBottom: 2 }}>
                        Wall Decor
                    </div>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748B' }}>
                        Drag onto the wall to place
                    </div>
                </div>
            </div>

            <div style={{ padding: '12px 16px 8px', flexShrink: 0, position: 'relative' }}>
                <span style={{
                    position: 'absolute', left: 26, top: '50%', transform: 'translateY(-50%)',
                    color: '#94a3b8', pointerEvents: 'none', display: 'flex',
                }}>
                    <Search style={{ fontSize: 18 }} />
                </span>
                <input
                    type="text"
                    placeholder="Search wall decor..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    style={searchInputStyle}
                />
                {search && (
                    <button onClick={() => setSearch('')} style={clearBtnStyle}>
                        <Close style={{ fontSize: 16 }} />
                    </button>
                )}
            </div>

            <div style={gridScrollStyle}>
                {loading && <div style={infoStyle}>Loading...</div>}
                {error && <div style={{ ...infoStyle, color: '#dc2626' }}>{error}</div>}
                {!loading && !error && filtered.length === 0 && (
                    <div style={infoStyle}>No wall decor assets found.</div>
                )}
                {!loading && !error && filtered.length > 0 && (
                    <div style={gridStyle}>
                        {filtered.map(m => (
                            <WallDecorTile key={m.assetMappingId} model={m} />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
});
WallDecorPanel.displayName = 'WallDecorPanel';

const WallDecorTile: React.FC<{ model: ModelItem }> = React.memo(({ model }) => {
    const label = model.asset3D?.label || model.asset3D?.asset3D_Name || model.vendorProductName || 'Unnamed';
    const thumb = getFullImageUrl(model.asset3D?.thumbnail_Url || model.asset3D?.svg_Url);

    const handleDragStart = useCallback((e: React.DragEvent) => {
        const payload: WallDecorDragPayload = { kind: WALL_DECOR_DRAG_KIND, model };
        e.dataTransfer.setData('application/json', JSON.stringify(payload));
        e.dataTransfer.effectAllowed = 'copy';
    }, [model]);

    return (
        <div draggable onDragStart={handleDragStart} style={tileStyle} title={label}>
            <div style={tileImageWrap}>
                {thumb ? (
                    <img src={thumb} alt={label} style={tileImage} draggable={false} />
                ) : (
                    <div style={{ color: '#9ca3af', fontSize: 11 }}>No image</div>
                )}
            </div>
            <div style={tileLabel}>{label}</div>
        </div>
    );
});
WallDecorTile.displayName = 'WallDecorTile';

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
    boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)',
    flexShrink: 0,
};
const searchInputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 10px 8px 34px',
    fontSize: '0.8rem',
    border: '1px solid #E5E7EB',
    borderRadius: 8,
    outline: 'none',
    fontFamily: "'Nunito', sans-serif",
    boxSizing: 'border-box',
};
const clearBtnStyle: React.CSSProperties = {
    position: 'absolute',
    right: 26,
    top: '50%',
    transform: 'translateY(-50%)',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: '#94a3b8',
    padding: 0,
    display: 'flex',
    alignItems: 'center',
};
const gridScrollStyle: React.CSSProperties = {
    flex: 1,
    overflowY: 'auto',
    overflowX: 'hidden',
    padding: '4px 16px 12px',
};
const gridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 8,
};
const tileStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    border: '1px solid #E5E7EB',
    borderRadius: 8,
    overflow: 'hidden',
    cursor: 'grab',
    background: '#fff',
    transition: 'all 0.15s',
};
const tileImageWrap: React.CSSProperties = {
    width: '100%',
    aspectRatio: '1 / 1',
    background: 'rgba(0,0,0,0.03)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
};
const tileImage: React.CSSProperties = {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    pointerEvents: 'none',
};
const tileLabel: React.CSSProperties = {
    fontSize: 11,
    fontWeight: 600,
    color: '#1f2937',
    padding: '6px 8px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
};
const infoStyle: React.CSSProperties = {
    padding: 16,
    textAlign: 'center',
    color: '#6b7280',
    fontSize: 13,
};
