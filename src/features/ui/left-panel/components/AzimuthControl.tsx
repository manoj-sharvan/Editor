import React from 'react';
import { useUIStore } from '../../../../store/uiStore';
import { lt, dk } from '../../right-panel/theme';

interface AzimuthControlProps {
    value: number;
    onChange?: (v: number) => void;
    onCommit: (v: number) => void;
}

const AzimuthControl: React.FC<AzimuthControlProps> = ({ value, onChange, onCommit }) => {
    const appTheme = useUIStore((s: any) => s.theme);
    const t = appTheme === 'dark' ? dk : lt;
    
    const svgRef = React.useRef<SVGSVGElement | null>(null);
    const sunOuterRef = React.useRef<SVGCircleElement | null>(null);
    const sunInnerRef = React.useRef<SVGCircleElement | null>(null);
    const textRef = React.useRef<SVGTextElement | null>(null);
    const angleRef = React.useRef(value);
    const [isDragging, setIsDragging] = React.useState(false);
    const draggingRef = React.useRef(false);
    const rafRef = React.useRef<number | null>(null);
    const onChangeRef = React.useRef(onChange);

    React.useEffect(() => {
        onChangeRef.current = onChange;
    }, [onChange]);

    React.useEffect(() => {
        angleRef.current = value;
        updateVisual();
    }, [value]);

    const updateVisual = () => {
        const radius = 40;
        const angleRad = (angleRef.current - 90) * Math.PI / 180;
        const sunX = 50 + radius * Math.cos(angleRad);
        const sunY = 50 + radius * Math.sin(angleRad);

        if (sunOuterRef.current) {
            sunOuterRef.current.setAttribute('cx', sunX.toString());
            sunOuterRef.current.setAttribute('cy', sunY.toString());
        }
        if (sunInnerRef.current) {
            sunInnerRef.current.setAttribute('cx', sunX.toString());
            sunInnerRef.current.setAttribute('cy', sunY.toString());
        }
        if (textRef.current) {
            textRef.current.textContent = `${Math.round(angleRef.current)}°`;
        }

        if (draggingRef.current && onChangeRef.current) {
            onChangeRef.current(angleRef.current);
        }
    };

    const updateAngle = (clientX: number, clientY: number) => {
        if (!svgRef.current) return;
        const rect = svgRef.current.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = clientX - cx;
        const dy = clientY - cy;
        let deg = Math.atan2(dy, dx) * 180 / Math.PI + 90;
        if (deg < 0) deg += 360;
        angleRef.current = deg;
    };

    const onPointerMove = React.useCallback((e: PointerEvent) => {
        if (!draggingRef.current) return;
        updateAngle(e.clientX, e.clientY);
    }, []);

    const onPointerUp = React.useCallback(() => {
        draggingRef.current = false;
        setIsDragging(false);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        onCommit(angleRef.current);
    }, [onCommit, onPointerMove]);

    const onPointerDown = (e: React.PointerEvent) => {
        draggingRef.current = true;
        setIsDragging(true);
        updateAngle(e.clientX, e.clientY);
        updateVisual();

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);

        const loop = () => {
            if (!draggingRef.current) return;
            updateVisual();
            rafRef.current = requestAnimationFrame(loop);
        };
        loop();
    };

    const radius = 40;
    const currentRad = (value - 90) * Math.PI / 180;
    const currentX = 50 + radius * Math.cos(currentRad);
    const currentY = 50 + radius * Math.sin(currentRad);

    return (
        <svg
            ref={svgRef}
            width="86"
            height="86"
            viewBox="0 0 100 100"
            onPointerDown={onPointerDown}
            style={{
                cursor: draggingRef.current ? 'grabbing' : 'grab',
                touchAction: 'none',
                userSelect: 'none',
                overflow: 'visible'
            }}
        >
            <defs>
                <filter id="sunBlur" x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur in="SourceGraphic" stdDeviation="2" />
                </filter>
            </defs>

            <text x="50" y="8" fontSize="8" fontWeight="700" textAnchor="middle" fill={t.textMuted}>N</text>
            <text x="92" y="53" fontSize="8" fontWeight="700" textAnchor="middle" fill={t.textMuted}>E</text>
            <text x="50" y="98" fontSize="8" fontWeight="700" textAnchor="middle" fill={t.textMuted}>S</text>
            <text x="8" y="53" fontSize="8" fontWeight="700" textAnchor="middle" fill={t.textMuted}>W</text>

            <circle cx="50" cy="50" r="40" stroke={t.border} strokeWidth="4" fill="none" opacity="0.3" />
            <circle cx="50" cy="50" r="40" stroke={t.textMuted} strokeWidth="1" fill="none" opacity="0.2" />

            {isDragging && (
                <g opacity="0.4">
                    <circle cx={currentX} cy={currentY} r="7" fill={t.accent} filter="url(#sunBlur)" />
                    <circle cx={currentX} cy={currentY} r="7" fill="none" stroke={t.accent} strokeWidth="1" strokeDasharray="2 2" />
                </g>
            )}

            <text
                ref={textRef}
                x="50"
                y="54"
                fontSize="12"
                fontWeight="700"
                textAnchor="middle"
                fill={t.accent}
                style={{ pointerEvents: 'none', filter: appTheme === 'dark' ? 'none' : 'drop-shadow(0 1px 2px rgba(0,0,0,0.1))' }}
            >
                {Math.round(value)}°
            </text>

            <g style={{ transition: isDragging ? 'none' : 'all 0.3s ease' }}>
                <circle ref={sunOuterRef} cx={currentX} cy={currentY} r="9" fill={`${t.accent}33`} />
                <circle ref={sunOuterRef} cx={currentX} cy={currentY} r="7" fill={t.accent} style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.2))' }} />
                <circle ref={sunInnerRef} cx={currentX} cy={currentY} r="2.5" fill="#ffffff" />
            </g>
        </svg>
    );
};

export default AzimuthControl;
