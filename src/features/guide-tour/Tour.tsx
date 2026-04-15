import React, { useState, useEffect, useCallback, useRef } from 'react';
import ReactDOM from 'react-dom';
import { Box, Typography, IconButton, Paper, Button, Fade } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { styled } from '@mui/material/styles';

const ARROW_SIZE = 12;
const TOUR_PADDING = 8; // Gap between target and tooltip

interface TourBoxProps {
    side?: 'left' | 'right' | 'top' | 'bottom';
    arrowOffset?: number;
}

const TourBox = styled(Paper, {
    shouldForwardProp: (prop) => prop !== 'side' && prop !== 'arrowOffset'
})<TourBoxProps>(({ theme, side, arrowOffset = 0 }) => ({
    backgroundColor: '#fff',
    color: theme.palette.text.primary,
    padding: '0',
    borderRadius: '16px',
    maxWidth: '260px',
    minWidth: '240px',
    position: 'fixed',
    zIndex: 3000,
    boxShadow: '0 12px 40px rgba(0,0,0,0.15)',
    border: 'none',
    overflow: 'hidden',
    pointerEvents: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '0',

    // CSS Arrow
    '&::after': {
        content: '""',
        position: 'absolute',
        width: 0,
        height: 0,
        borderStyle: 'solid',
        ...(side === 'right' && {
            borderWidth: `${ARROW_SIZE}px ${ARROW_SIZE}px ${ARROW_SIZE}px 0`,
            borderColor: `transparent #fff transparent transparent`,
            left: -ARROW_SIZE,
            top: `calc(50% + ${arrowOffset}px)`,
            transform: 'translateY(-50%)',
        }),
        ...(side === 'left' && {
            borderWidth: `${ARROW_SIZE}px 0 ${ARROW_SIZE}px ${ARROW_SIZE}px`,
            borderColor: `transparent transparent transparent #fff`,
            right: -ARROW_SIZE,
            top: `calc(50% + ${arrowOffset}px)`,
            transform: 'translateY(-50%)',
        }),
        ...(side === 'top' && {
            borderWidth: `${ARROW_SIZE}px ${ARROW_SIZE}px 0 ${ARROW_SIZE}px`,
            borderColor: `#fff transparent transparent transparent`,
            bottom: -ARROW_SIZE,
            left: '50%',
            transform: 'translateX(-50%)',
        }),
        ...(side === 'bottom' && {
            borderWidth: `0 ${ARROW_SIZE}px ${ARROW_SIZE}px ${ARROW_SIZE}px`,
            borderColor: `transparent transparent #fff transparent`,
            top: -ARROW_SIZE,
            left: '50%',
            transform: 'translateX(-50%)',
        }),
    }
}));

interface TourStep {
    id: string;
    title: string;
    description: string;
    targetId?: string;
    position?: 'right' | 'left' | 'top' | 'bottom';
    media?: {
        type: 'image' | 'gif' | 'video';
        src: string;
    };
    onStart?: () => void;
    hideNext?: boolean;
}

interface ProductTourProps {
    open: boolean;
    onClose: () => void;
    onComplete?: () => void;
    steps: TourStep[];
    currentStep: number;
    onStepChange: (step: number) => void;
}

interface CoordsState {
    top: number;
    left: number;
    isVisible: boolean;
    placement: 'right' | 'left' | 'top' | 'bottom';
    rect: DOMRect | null;
    arrowOffset: number; // px to shift arrow from tooltip midpoint → element centre
}

const ProductTour: React.FC<ProductTourProps> = ({ open, onClose, onComplete, steps, currentStep, onStepChange }) => {
    const [coords, setCoords] = useState<CoordsState>({
        top: 0,
        left: 0,
        isVisible: false,
        placement: 'right',
        rect: null,
        arrowOffset: 0,
    });
    const tourRef = useRef<HTMLDivElement>(null);

    const updatePosition = useCallback(() => {
        const step = steps[currentStep];
        if (!step?.targetId) return;

        const target = document.getElementById(step.targetId);
        if (!target) {
            setCoords(prev => ({ ...prev, isVisible: false }));
            return;
        }

        const rect = target.getBoundingClientRect();

        if (rect.width === 0 || rect.height === 0 || (rect.top === 0 && rect.left === 0)) {
            setCoords(prev => ({ ...prev, isVisible: false }));
            return;
        }

        const tourEl = tourRef.current;
        const tourWidth = tourEl?.offsetWidth || 300;
        const tourHeight = tourEl?.offsetHeight || 200;

        let top = 0;
        let left = 0;
        let placement = step.position || 'right';

        // Initial Layout Calculation
        switch (placement) {
            case 'right':
                left = rect.right + TOUR_PADDING + ARROW_SIZE;
                top = rect.top + (rect.height / 2) - (tourHeight / 2);
                break;
            case 'left':
                left = rect.left - tourWidth - TOUR_PADDING - ARROW_SIZE;
                top = rect.top + (rect.height / 2) - (tourHeight / 2);
                break;
            case 'top':
                top = rect.top - tourHeight - TOUR_PADDING - ARROW_SIZE;
                left = rect.left + (rect.width / 2) - (tourWidth / 2);
                break;
            case 'bottom':
                top = rect.bottom + TOUR_PADDING + ARROW_SIZE;
                left = rect.left + (rect.width / 2) - (tourWidth / 2);
                break;
        }

        const windowWidth = window.innerWidth;
        const windowHeight = window.innerHeight;
        const padding = 20;

        if (left < padding) left = padding;
        if (left + tourWidth > windowWidth - padding) left = windowWidth - tourWidth - padding;
        if (top < padding) top = padding;
        if (top + tourHeight > windowHeight - padding) top = windowHeight - tourHeight - padding;

        const elementCenterY = rect.top + rect.height / 2;
        const tooltipCenterY = top + tourHeight / 2;
        const arrowOffset = elementCenterY - tooltipCenterY;

        setCoords({ top, left, isVisible: true, placement, rect, arrowOffset });
    }, [currentStep, steps]);

    useEffect(() => {
        if (!open) {
            document.querySelectorAll('.tour-pulse').forEach(el => el.classList.remove('tour-pulse'));
            return;
        }

        const step = steps[currentStep];
        if (step?.onStart) step.onStart();

        // Apply pulse effect to current target
        const currentTarget = step?.targetId ? document.getElementById(step.targetId) : null;
        document.querySelectorAll('.tour-pulse').forEach(el => el.classList.remove('tour-pulse'));
        if (currentTarget) currentTarget.classList.add('tour-pulse');

        // Measure immediately (may be mid-animation, used as initial estimate)
        updatePosition();

        // MUI Menu close animation takes ~250ms. Re-measure at 350ms and 650ms
        // so the spotlight always lands on the correct, fully-settled element.
        const timer1 = setTimeout(updatePosition, 350);
        const timer2 = setTimeout(updatePosition, 650);

        // Watch the target element itself for size/position changes
        const targetEl = step?.targetId ? document.getElementById(step.targetId) : null;
        const targetObserver = new ResizeObserver(() => updatePosition());
        if (targetEl) targetObserver.observe(targetEl);

        // Watch the tour tooltip for size changes (content load, etc.)
        const resizeObserver = new ResizeObserver(() => updatePosition());
        if (tourRef.current) resizeObserver.observe(tourRef.current);

        window.addEventListener('resize', updatePosition);
        window.addEventListener('scroll', updatePosition, true);

        return () => {
            clearTimeout(timer1);
            clearTimeout(timer2);
            if (currentTarget) currentTarget.classList.remove('tour-pulse');
            targetObserver.disconnect();
            resizeObserver.disconnect();
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, true);
        };
    }, [open, currentStep, steps, updatePosition]);

    if (!open || !steps[currentStep]) return null;

    const step = steps[currentStep];

    return ReactDOM.createPortal(
        <>
            {/* Backdrop Spotlight Overlay */}
            {coords.isVisible && coords.rect && (
                <svg
                    style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        width: '100vw',
                        height: '100vh',
                        zIndex: 2997,
                        pointerEvents: 'none',
                    }}
                >
                    <defs>
                        <mask id="tour-spotlight-mask">
                            <rect x="0" y="0" width="100%" height="100%" fill="white" />
                            <rect
                                x={coords.rect.left - 6}
                                y={coords.rect.top - 6}
                                width={coords.rect.width + 12}
                                height={coords.rect.height + 12}
                                rx="10"
                                fill="black"
                            />
                        </mask>
                    </defs>

                    <rect
                        x="0"
                        y="0"
                        width="100%"
                        height="100%"
                        fill="rgba(0, 0, 0, 0.52)"
                        mask="url(#tour-spotlight-mask)"
                        style={{ pointerEvents: 'auto' }}
                    />

                    <rect
                        x={coords.rect.left - 6}
                        y={coords.rect.top - 6}
                        width={coords.rect.width + 12}
                        height={coords.rect.height + 12}
                        rx="10"
                        fill="transparent"
                        stroke="#29B0A1"
                        strokeWidth="2"
                        style={{ pointerEvents: 'auto' }}
                    />
                </svg>
            )}

            <Box sx={{ position: 'fixed', inset: 0, zIndex: 2999, pointerEvents: 'none' }}>
                <Fade in={open}>
                    <TourBox
                        ref={tourRef}
                        side={coords.placement}
                        arrowOffset={coords.arrowOffset}
                        sx={{
                            top: coords.top,
                            left: coords.left,
                            transform: 'none !important',
                        }}
                    >
                        {/* Header */}
                        <Box sx={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            backgroundColor: (theme) => theme.palette.primary.main,
                            color: '#fff',
                            px: 2,
                            py: 1.5,
                        }}>
                            <Typography sx={{ fontWeight: 800, fontSize: '0.9rem', lineHeight: 1.2 }}>
                                {step.title}
                            </Typography>
                            <IconButton
                                onClick={onClose}
                                size="small"
                                sx={{
                                    color: 'rgba(255,255,255,0.8)',
                                    padding: 0,
                                    '&:hover': { color: '#fff', bgcolor: 'transparent' }
                                }}
                            >
                                <CloseIcon fontSize="small" />
                            </IconButton>
                        </Box>

                        <Box sx={{ p: 2, pt: 1, display: 'flex', flexDirection: 'column', gap: '12px' }}>

                            {/* Media (GIF / Image / Video) */}
                            {step.media && (
                                <Box
                                    key={step.media.src}
                                    sx={{
                                        mt: 1,
                                        mb: 1,
                                        borderRadius: '12px',
                                        overflow: 'hidden',
                                        backgroundColor: 'rgba(0,0,0,0.04)',
                                        minHeight: '100px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        border: '1px solid rgba(0,0,0,0.06)'
                                    }}
                                >
                                    {step.media.type === 'video' ? (
                                        <video
                                            src={step.media.src}
                                            autoPlay
                                            loop
                                            muted
                                            playsInline
                                            style={{ width: '100%', display: 'block' }}
                                        />
                                    ) : (
                                        <img
                                            src={step.media.src}
                                            alt=""
                                            style={{ width: '100%', display: 'block' }}
                                        />
                                    )}
                                </Box>
                            )}

                            {/* Description */}
                            <Typography
                                variant="body2"
                                sx={{
                                    color: (theme) => theme.palette.text.secondary,
                                    lineHeight: 1.5,
                                    fontSize: '0.85rem',
                                }}
                            >
                                {step.description}
                            </Typography>

                            {/* Footer: Actions */}
                            <Box sx={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                mt: 1
                            }}>
                                <Button
                                    onClick={() => {
                                        if (onComplete) onComplete();
                                        onClose();
                                    }}
                                    sx={{
                                        color: (theme) => theme.palette.text.secondary,
                                        fontWeight: 600,
                                        textTransform: 'none',
                                        fontSize: '0.85rem',
                                        minWidth: 'auto',
                                        padding: '6px 16px',
                                        '&:hover': { bgcolor: 'rgba(0,0,0,0.05)' }
                                    }}
                                >
                                    Skip
                                </Button>
                                {!step.hideNext && (
                                    <Button
                                        variant="contained"
                                        onClick={() => {
                                            if (currentStep < steps.length - 1) {
                                                onStepChange(currentStep + 1);
                                            } else {
                                                if (onComplete) onComplete();
                                                onClose();
                                            }
                                        }}
                                        sx={{
                                            bgcolor: (theme) => theme.palette.primary.main,
                                            color: '#fff',
                                            fontWeight: 700,
                                            borderRadius: '8px',
                                            px: 3,
                                            py: 0.8,
                                            fontSize: '0.85rem',
                                            textTransform: 'none',
                                            boxShadow: 'none',
                                            '&:hover': {
                                                bgcolor: (theme) => theme.palette.primary.dark,
                                                boxShadow: '0 4px 12px rgba(41, 176, 161, 0.2)'
                                            }
                                        }}
                                    >
                                        {currentStep === steps.length - 1 ? 'Finish' : 'Next'}
                                    </Button>
                                )}
                            </Box>
                        </Box>
                    </TourBox>
                </Fade>
            </Box>
        </>,
        document.body
    );
};

export default ProductTour;
