import React, { useState, useEffect } from 'react';
import { useSceneStore } from '../../store/sceneStore';
import { useUIStore } from '../../store/uiStore';
import { toDisplay, toInternal } from '../../core/utils/units';
import { getFullImageUrl } from '../../core/utils/imageUtils';

export type MirrorDirection = 'Right' | 'Left' | 'Top' | 'Bottom';

interface MirrorPopupProps {
    entityId: string;
    onClose: () => void;
}

export const MirrorPopup: React.FC<MirrorPopupProps> = ({ entityId, onClose }) => {
    const unit = useUIStore(s => s.unit);
    const [direction, setDirection] = useState<MirrorDirection>('Right');
    const [distance, setDistance] = useState<string | number>(() => parseFloat(toDisplay(10, useUIStore.getState().unit).toFixed(2)));
    const [count, setCount] = useState<string | number>(1);

    const advancedMirrorEntity = useSceneStore(s => s.advancedMirrorEntity);
    const items = useSceneStore(s => s.activeLayer.items);
    const structures = useSceneStore(s => s.activeLayer.structures);
    
    const [entityRotation, setEntityRotation] = useState(0);
    const [svgUrl, setSvgUrl] = useState<string | null>(null);
    const [imgError, setImgError] = useState(false);

    useEffect(() => {
        const entity = items[entityId] || (structures && structures[entityId]);
        if (entity) {
            setEntityRotation(entity.rotation || 0);
            
            const assetUrls = (entity as any).asset_urls;
            const asset3D = (entity as any).asset3D;
            
            // Try to find any viable SVG or thumbnail URL across various properties
            const rawUrl = 
                assetUrls?.SVG_URL || 
                assetUrls?.svg_Url || 
                assetUrls?.thumbnail_url || 
                assetUrls?.thumbnail_Url || 
                asset3D?.svg_Url || 
                asset3D?.thumbnail_Url || 
                asset3D?.thumbnail_url || 
                (entity as any).svgUrl || 
                (entity as any).thumbnailUrl || 
                null;

            setSvgUrl(rawUrl ? getFullImageUrl(rawUrl) : null);
            setImgError(false); // Reset error state on entity change
        }
    }, [entityId, items, structures]);

    const handleSubmit = () => {
        let entityType: 'item' | 'structure' | null = null;
        if (items[entityId]) entityType = 'item';
        else if (structures && structures[entityId]) entityType = 'structure';

        if (!entityType) {
            onClose();
            return;
        }

        const parsedDistance = Number(distance) || 0;
        const parsedCount = Number(count) || 1;
        const distanceMm = toInternal(parsedDistance, unit);

        advancedMirrorEntity(entityId, entityType, direction, distanceMm, parsedCount);
        onClose();
    };

    const handleDistanceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setDistance(val === '' ? '' : Number(val));
    };

    const handleCountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setCount(val === '' ? '' : Number(val));
    };

    const activeColor = '#29B0A1';
    const rotationDeg = (entityRotation * 180) / Math.PI;

    return (
        <div
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 20000,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'transparent',
            }}
            onClick={onClose}
        >
            <div
                style={{
                    backgroundColor: '#2a2c33',
                    borderRadius: '8px',
                    padding: '12px',
                    color: '#ffffff',
                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
                    width: '180px',
                    fontFamily: '"Inter", "Roboto", sans-serif',
                }}
                onClick={(e) => e.stopPropagation()}
            >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    {/* Direction Selector (Circle with crosshairs and rotating center SVG) */}
                    <div style={{
                        position: 'relative',
                        width: '64px',
                        height: '64px',
                        borderRadius: '50%',
                        border: '2px solid #555',
                    }}>
                        <div style={{
                            position: 'absolute',
                            inset: 0,
                            transform: `rotate(${rotationDeg}deg)`,
                            transition: 'transform 0.3s ease',
                        }}>
                            {/* The Center Object Indicator */}
                            {svgUrl && !imgError ? (
                                <img 
                                    src={svgUrl} 
                                    alt="Entity" 
                                    onError={() => setImgError(true)}
                                    style={{
                                        position: 'absolute',
                                        left: '50%',
                                        top: '50%',
                                        width: '24px',
                                        height: '24px',
                                        transform: 'translate(-50%, -50%)',
                                        objectFit: 'contain',
                                        pointerEvents: 'none',
                                    }} 
                                />
                            ) : (
                                <div style={{
                                    position: 'absolute',
                                    left: '50%',
                                    top: '50%',
                                    width: '18px',
                                    height: '9px',
                                    backgroundColor: 'transparent',
                                    border: '2px solid #aaa',
                                    transform: 'translate(-50%, -50%)',
                                }} />
                            )}

                            <DirectionTick dir="Top" active={direction === 'Top'} onClick={() => setDirection('Top')} />
                            <DirectionTick dir="Right" active={direction === 'Right'} onClick={() => setDirection('Right')} />
                            <DirectionTick dir="Bottom" active={direction === 'Bottom'} onClick={() => setDirection('Bottom')} />
                            <DirectionTick dir="Left" active={direction === 'Left'} onClick={() => setDirection('Left')} />
                        </div>
                    </div>

                    {/* Inputs */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '75px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <label style={{ fontSize: '9px', color: '#aaa', fontWeight: 500 }}>Distance({unit === 'inch' ? 'in' : unit})</label>
                            <input 
                                type="number" 
                                value={distance}
                                onChange={handleDistanceChange}
                                style={{
                                    width: '100%',
                                    fontSize: '11px',
                                    padding: '2px 4px',
                                    border: '1px solid rgb(212, 228, 226)',
                                    borderRadius: '4px',
                                    boxSizing: 'border-box',
                                    background: 'rgb(243, 247, 247)',
                                    color: 'rgb(55, 65, 81)',
                                    outline: 'none',
                                }}
                            />
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <label style={{ fontSize: '9px', color: '#aaa', fontWeight: 500 }}>Count</label>
                            <input 
                                type="number" 
                                value={count}
                                min={1}
                                onChange={handleCountChange}
                                style={{
                                    width: '100%',
                                    fontSize: '11px',
                                    padding: '2px 4px',
                                    border: '1px solid rgb(212, 228, 226)',
                                    borderRadius: '4px',
                                    boxSizing: 'border-box',
                                    background: 'rgb(243, 247, 247)',
                                    color: 'rgb(55, 65, 81)',
                                    outline: 'none',
                                }}
                            />
                        </div>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginTop: '12px' }}>
                    <button
                        onClick={onClose}
                        style={{
                            flex: 1,
                            background: 'transparent',
                            border: '1px solid #555',
                            borderRadius: '4px',
                            color: '#fff',
                            padding: '4px 0',
                            cursor: 'pointer',
                            fontSize: '10px',
                            transition: 'background 0.2s',
                        }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = '#444'; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
                    >
                        Close
                    </button>
                    <button
                        onClick={handleSubmit}
                        style={{
                            flex: 1,
                            background: activeColor,
                            border: 'none',
                            borderRadius: '4px',
                            color: '#fff',
                            padding: '4px 0',
                            cursor: 'pointer',
                            fontSize: '10px',
                            fontWeight: 600,
                            transition: 'opacity 0.2s',
                        }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.opacity = '0.8'; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.opacity = '1'; }}
                    >
                        Submit
                    </button>
                </div>
            </div>
        </div>
    );
};

// Tick Component for Direction
function DirectionTick({ dir, active, onClick }: { dir: string, active: boolean, onClick: () => void }) {
    const color = active ? '#29B0A1' : '#666';
    const tickLength = 10;
    const tickThickness = 2;
    
    const posStyle: React.CSSProperties = {
        position: 'absolute',
        width: '20px',
        height: '20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
    };

    let tickTransform = '';

    if (dir === 'Top') {
        posStyle.top = '-10px';
        posStyle.left = '22px';
        tickTransform = 'rotate(90deg)';
    } else if (dir === 'Right') {
        posStyle.right = '-10px';
        posStyle.top = '22px';
        tickTransform = 'rotate(0deg)';
    } else if (dir === 'Bottom') {
        posStyle.bottom = '-10px';
        posStyle.left = '22px';
        tickTransform = 'rotate(90deg)';
    } else if (dir === 'Left') {
        posStyle.left = '-10px';
        posStyle.top = '22px';
        tickTransform = 'rotate(0deg)';
    }

    return (
        <div onClick={onClick} style={posStyle}>
            {/* The Tick Mark */}
            <div style={{
                width: `${tickLength}px`,
                height: `${tickThickness}px`,
                backgroundColor: color,
                transform: tickTransform,
                boxShadow: active ? `0 0 6px ${color}` : 'none',
                transition: 'all 0.2s ease',
            }} />
        </div>
    );
}


