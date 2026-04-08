import React from 'react';
import { useUIStore } from '../../../../store/uiStore';
import { lt, dk } from '../../right-panel/theme';

const SIZE = 100;
const CENTER = 90;
const RADIUS = 80;

interface ElevationControlProps {
    value: number;
    onChange?: (v: number) => void;
    onCommit: (v: number) => void;
}

const ElevationControl: React.FC<ElevationControlProps> = ({ value, onChange, onCommit }) => {
    const appTheme = useUIStore((s: any) => s.theme);
    const t = appTheme === 'dark' ? dk : lt;

    const svgRef = React.useRef<SVGSVGElement | null>(null);
    const outerRef = React.useRef<SVGCircleElement | null>(null);
    const innerRef = React.useRef<SVGCircleElement | null>(null);
    const textRef = React.useRef<SVGTextElement | null>(null);

    const valueRef = React.useRef(value);
    const [isDragging, setIsDragging] = React.useState(false);
    const draggingRef = React.useRef(false);
    const rafRef = React.useRef<number | null>(null);
    const onChangeRef = React.useRef(onChange);

    React.useEffect(() => {
        onChangeRef.current = onChange;
    }, [onChange]);

    React.useEffect(() => {
        valueRef.current = value;
        updateVisual();
    }, [value]);

    const updateVisual = () => {
        const angleRad = (valueRef.current * Math.PI) / 180;
        const x = CENTER - RADIUS * Math.cos(angleRad);
        const y = CENTER - RADIUS * Math.sin(angleRad);

        outerRef.current?.setAttribute('cx', `${x}`);
        outerRef.current?.setAttribute('cy', `${y}`);
        innerRef.current?.setAttribute('cx', `${x}`);
        innerRef.current?.setAttribute('cy', `${y}`);

        if (textRef.current) {
            textRef.current.textContent = `${Math.round(valueRef.current)}°`;
        }

        if (draggingRef.current && onChangeRef.current) {
            onChangeRef.current(valueRef.current);
        }
    };

    const updateValueFromPointer = (clientX: number, clientY: number) => {
        if (!svgRef.current) return;
        const rect = svgRef.current.getBoundingClientRect();
        const px = clientX - rect.left;
        const py = clientY - rect.top;
        const dx = CENTER - px;
        const dy = CENTER - py;

        let angle = Math.atan2(dy, dx) * (180 / Math.PI);
        angle = Math.max(0, Math.min(90, angle));
        valueRef.current = angle;
    };

    const onPointerMove = React.useCallback((e: PointerEvent) => {
        if (!draggingRef.current) return;
        updateValueFromPointer(e.clientX, e.clientY);
    }, []);

    const onPointerUp = React.useCallback(() => {
        draggingRef.current = false;
        setIsDragging(false);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        onCommit(valueRef.current);
    }, [onCommit, onPointerMove]);

    const onPointerDown = (e: React.PointerEvent) => {
        draggingRef.current = true;
        setIsDragging(true);
        updateValueFromPointer(e.clientX, e.clientY);

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);

        const loop = () => {
            if (!draggingRef.current) return;
            updateVisual();
            rafRef.current = requestAnimationFrame(loop);
        };
        loop();
    };

    const angleRad = (value * Math.PI) / 180;
    const currentX = CENTER - RADIUS * Math.cos(angleRad);
    const currentY = CENTER - RADIUS * Math.sin(angleRad);

    return (
        <svg
            ref={svgRef}
            width="86"
            height="86"
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            onPointerDown={onPointerDown}
            style={{
                cursor: draggingRef.current ? 'grabbing' : 'grab',
                touchAction: 'none',
                userSelect: 'none',
                overflow: 'visible'
            }}
        >
            <defs>
                <filter id="sunBlurElev" x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur in="SourceGraphic" stdDeviation="2" />
                </filter>
            </defs>

            <line x1={CENTER - RADIUS} y1={CENTER} x2={CENTER} y2={CENTER} stroke={t.border} strokeWidth="2" opacity="0.3" />
            <text x={CENTER - RADIUS} y={CENTER + 10} fontSize="8" fontWeight="700" textAnchor="middle" fill={t.textMuted}>0°</text>

            <line x1={CENTER} y1={CENTER - RADIUS} x2={CENTER} y2={CENTER} stroke={t.border} strokeWidth="2" opacity="0.3" />
            <text x={CENTER + 8} y={CENTER - RADIUS + 4} fontSize="8" fontWeight="700" textAnchor="middle" fill={t.textMuted}>90°</text>

            <path
                d={`M ${CENTER - RADIUS} ${CENTER} A ${RADIUS} ${RADIUS} 0 0 1 ${CENTER} ${CENTER - RADIUS}`}
                fill="none"
                stroke={t.border}
                strokeWidth="4"
                opacity="0.3"
            />
            <path
                d={`M ${CENTER - RADIUS} ${CENTER} A ${RADIUS} ${RADIUS} 0 0 1 ${CENTER} ${CENTER - RADIUS}`}
                fill="none"
                stroke={t.textMuted}
                strokeWidth="1"
                opacity="0.2"
            />

            {isDragging && (
                <g opacity="0.4">
                    <circle cx={currentX} cy={currentY} r="7" fill={t.accent} filter="url(#sunBlurElev)" />
                    <circle cx={currentX} cy={currentY} r="7" fill="none" stroke={t.accent} strokeWidth="1" strokeDasharray="2 2" />
                </g>
            )}

            <text
                ref={textRef}
                x={CENTER - 25}
                y={CENTER - 25}
                fontSize="12"
                fontWeight="700"
                textAnchor="middle"
                fill={t.accent}
                style={{ pointerEvents: 'none', filter: appTheme === 'dark' ? 'none' : 'drop-shadow(0 1px 2px rgba(0,0,0,0.1))' }}
            >
                {Math.round(value)}°
            </text>

            <g style={{ transition: isDragging ? 'none' : 'all 0.3s ease' }}>
                <circle ref={outerRef} cx={currentX} cy={currentY} r="9" fill={`${t.accent}33`} />
                <circle ref={outerRef} cx={currentX} cy={currentY} r="7" fill={t.accent} style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.2))' }} />
                <circle ref={innerRef} cx={currentX} cy={currentY} r="2.5" fill="#ffffff" />
            </g>
        </svg>
    );
};

export default ElevationControl;
