import React from 'react';
import { useUIStore } from '../../store/uiStore';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { internalToDisplay, MIN_INTERNAL_ZOOM, MAX_INTERNAL_ZOOM } from '../../core/utils/zoomScale';

export const CanvasControls: React.FC = () => {
    const { zoom, setZoom, selectedId } = useUIStore();
    const isPanelVisible = !!selectedId;
    const controlRightOffset = isPanelVisible ? 280 + 32 : 76;

    const handleZoomIn = () => {
        setZoom(zoom * 1.2);
    };

    const handleZoomOut = () => {
        setZoom(zoom / 1.2);
    };

    const isZoomInDisabled = zoom >= MAX_INTERNAL_ZOOM;
    const isZoomOutDisabled = zoom <= MIN_INTERNAL_ZOOM;

    // --- Styles for the Zoom Control (Bottom Right Pill) ---
    const zoomContainerStyle: React.CSSProperties = {
        position: 'absolute',
        bottom: '24px',
        right: `${controlRightOffset}px`,
        transition: 'right 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        display: 'flex',
        alignItems: 'center',
        background: '#ffffff',
        borderRadius: '24px',
        boxShadow: '0px 2px 8px rgba(0, 0, 0, 0.1)',
        padding: '2px 8px',
        zIndex: 1000,
        pointerEvents: 'auto',
        border: '1px solid #E5E7EB'
    };

    const zoomBtnStyle = (disabled: boolean): React.CSSProperties => ({
        background: 'transparent',
        border: 'none',
        color: disabled ? '#9CA3AF' : '#29B0A1',
        padding: '6px',
        cursor: disabled ? 'not-allowed' : 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'color 0.2s',
    });

    // --- Styles for Layer Selector (Bottom Left Pill) ---
    const getFloorContainerStyle = (marginRight?: string): React.CSSProperties => ({
        display: 'flex',
        alignItems: 'center',
        background: '#ffffff',
        borderRadius: '24px',
        boxShadow: '0 2px 10px rgba(0, 0, 0, 0.08)',
        padding: '6px 16px',
        pointerEvents: 'auto',
        border: '1px solid #f3f4f6',
        cursor: 'pointer',
        gap: '8px',
        marginRight: marginRight || '0px'
    });

    const eyeButtonStyle: React.CSSProperties = {
        color: '#29B0A1',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#e6f7f5',
        borderRadius: '50%',
        width: '24px',
        height: '24px'
    };

    // --- Styles for Compass (Bottom Right Circle, above Zoom) ---
    const compassContainerStyle: React.CSSProperties = {
        position: 'absolute',
        bottom: '76px', // 24 (zoom bottom) + 36 (zoom height) + 16px gap
        right: `${controlRightOffset}px`,
        transition: 'right 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#ffffff',
        borderRadius: '50%',
        boxShadow: '0 2px 10px rgba(0, 0, 0, 0.08)',
        width: '40px',
        height: '40px',
        zIndex: 1000,
        pointerEvents: 'auto',
        border: '1px solid #f3f4f6',
        cursor: 'pointer'
    };

    return (
        <>
            {/* --- Layer Selection & Area Info (Bottom Left) --- */}
            <div style={{ position: 'absolute', bottom: '24px', left: '84px', display: 'flex', zIndex: 1000, pointerEvents: 'none' }}>
                <div style={getFloorContainerStyle('8px')}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#29B0A1' }}>GF</span>
                    <div style={eyeButtonStyle}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                            <circle cx="12" cy="12" r="3"></circle>
                        </svg>
                    </div>
                </div>

                <div style={getFloorContainerStyle('8px')}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#29B0A1' }}>1055.8 <span style={{ color: '#6B7280', fontWeight: 500 }}>sq ft</span></span>
                </div>

                <div style={getFloorContainerStyle('')}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#29B0A1" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                        <line x1="3" y1="9" x2="21" y2="9"></line>
                        <line x1="9" y1="21" x2="9" y2="9"></line>
                    </svg>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#29B0A1' }}>Layer</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: '4px' }}>
                        <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                </div>
            </div>

            {/* --- Compass (Bottom Right, Above Zoom) --- */}
            <div style={compassContainerStyle}>
                <svg
                    width="20"
                    height="20"
                    viewBox="0 0 100 120"
                    style={{ transform: `rotate(0deg)`, transition: 'transform 0.3s ease' }}
                >
                    <text x="50" y="25" textAnchor="middle" fontSize="26" fontWeight="bold" fill="#29B0A1" style={{ fontFamily: 'Arial, sans-serif' }}>
                        N
                    </text>
                    <path d="M 50 35 L 20 105 L 50 85 Z" fill="#FFFFFF" stroke="#29B0A1" strokeWidth="2" strokeLinejoin="round" />
                    <path d="M 50 35 L 80 105 L 50 85 Z" fill="#29B0A1" stroke="#29B0A1" strokeWidth="2" strokeLinejoin="round" />
                </svg>
            </div>

            {/* --- Share/Export (Bottom Right edge, below panel) --- */}
            <div style={{
                position: 'absolute', bottom: '76px', right: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: '#ffffff', borderRadius: '50%', boxShadow: '0 2px 10px rgba(0, 0, 0, 0.08)', width: '40px', height: '40px',
                zIndex: 1000, pointerEvents: 'auto', border: '1px solid #f3f4f6', cursor: 'pointer', color: '#29B0A1'
            }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path>
                    <polyline points="16 6 12 2 8 6"></polyline>
                    <line x1="12" y1="2" x2="12" y2="15"></line>
                </svg>
            </div>

            <div style={{
                position: 'absolute', bottom: '24px', right: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: '#ffffff', borderRadius: '50%', boxShadow: '0 2px 10px rgba(0,0,0,0.08)', width: '40px', height: '40px',
                zIndex: 1000, pointerEvents: 'auto', border: '1px solid #f3f4f6', cursor: 'pointer', color: '#29B0A1'
            }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <circle cx="12" cy="12" r="3"></circle>
                </svg>
            </div>

            {/* --- Zoom Controls (Bottom Right Pill) --- */}
            <div style={zoomContainerStyle}>
                <button
                    onClick={handleZoomOut}
                    disabled={isZoomOutDisabled}
                    style={zoomBtnStyle(isZoomOutDisabled)}
                >
                    <ZoomOut size={16} />
                </button>
                <div style={{
                    fontWeight: 600,
                    fontSize: '11px',
                    color: '#29B0A1',
                    minWidth: '40px',
                    textAlign: 'center',
                    fontFamily: 'Inter, sans-serif'
                }}>
                    {internalToDisplay(zoom)}%
                </div>
                <button
                    onClick={handleZoomIn}
                    disabled={isZoomInDisabled}
                    style={zoomBtnStyle(isZoomInDisabled)}
                >
                    <ZoomIn size={16} />
                </button>
            </div>
        </>
    );
};
