import React, { useState, useEffect, useRef } from 'react';
import { Box, TextField, IconButton, Paper, InputAdornment } from '@mui/material';
import { ArrowUpward, ArrowDownward, SwapVert, Check, Close } from '@mui/icons-material';
import { formatDimension, parseDimension, toDisplay, type Unit } from '../../../core/utils/units';

interface DimensionEditOverlayProps {
    wallId: string;
    currentLengthMm: number;
    wallAngle: number;         // degrees
    screenX: number;
    screenY: number;
    unit: Unit;
    onConfirm: (newLengthMm: number, mode: 'start' | 'end' | 'both') => void;
    onCancel: () => void;
}

const UNIT_LABELS: Record<Unit, string> = {
    mm: 'mm', cm: 'cm', m: 'm', ft: 'ft', inch: 'in'
};

export const DimensionEditOverlay: React.FC<DimensionEditOverlayProps> = ({
    currentLengthMm, wallAngle, screenX, screenY, unit, onConfirm, onCancel
}) => {
    const displayVal = unit === 'ft'
        ? formatDimension(currentLengthMm, unit)
        : String(Math.round(toDisplay(currentLengthMm, unit) * 100) / 100);

    const [value, setValue] = useState(displayVal);
    const [mode, setMode] = useState<'start' | 'end' | 'both'>('end');
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setTimeout(() => {
            const input = inputRef.current?.querySelector?.('input') as HTMLInputElement | null ?? inputRef.current;
            if (input) { input.focus(); input.select(); }
        }, 50);
    }, []);

    const handleConfirm = () => {
        const trimmed = value.trim();
        if (!trimmed) { onCancel(); return; }
        const mm = parseDimension(trimmed, unit);
        if (isNaN(mm) || mm <= 0) { onCancel(); return; }
        onConfirm(mm, mode);
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        e.stopPropagation();
        if (e.key === 'Enter') handleConfirm();
        else if (e.key === 'Escape') onCancel();
    };

    // Arrow rotation for mode buttons — align with wall direction
    const arrowRotation = ((wallAngle % 360) + 360) % 360 + 90;

    return (
        <>
            {/* Full-screen backdrop — click anywhere outside popup to close */}
            <div
                style={{ position: 'fixed', inset: 0, zIndex: 4999 }}
                onMouseDown={(e) => { e.stopPropagation(); onCancel(); }}
            />
            <div
                style={{
                    position: 'absolute',
                    left: screenX, top: screenY,
                    transform: 'translate(-50%, -120%)',
                    zIndex: 5000, pointerEvents: 'auto',
                }}
                onMouseDown={e => e.stopPropagation()}
                onClick={e => e.stopPropagation()}
            >
                <Paper
                    elevation={12}
                    sx={{
                        backgroundColor: 'rgba(255,255,255,0.98)',
                        backdropFilter: 'blur(8px)',
                        borderRadius: '12px',
                        padding: '8px 10px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        border: '1px solid #14B8A6',
                        boxShadow: '0 10px 25px -5px rgba(0,0,0,0.2), 0 8px 10px -6px rgba(0,0,0,0.2)',
                    }}
                >
                    {/* Input */}
                    <TextField
                        inputRef={inputRef}
                        value={value}
                        onChange={e => setValue(e.target.value.replace(/[^0-9.'"\- ′″]/g, ''))}
                        onKeyDown={handleKeyDown}
                        size="small"
                        variant="outlined"
                        slotProps={{
                            input: {
                                endAdornment: (
                                    <InputAdornment position="end">
                                        <Box component="span" sx={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', ml: 0.5 }}>
                                            {UNIT_LABELS[unit]}
                                        </Box>
                                    </InputAdornment>
                                ),
                                sx: {
                                    height: '36px',
                                    fontSize: '15px',
                                    fontWeight: 600,
                                    width: '110px',
                                    backgroundColor: '#f8fafc',
                                    '& fieldset': { borderColor: '#e2e8f0', borderRadius: '8px' },
                                    '&:hover fieldset': { borderColor: '#14B8A6' },
                                    '&.Mui-focused fieldset': { borderColor: '#14B8A6', borderWidth: '2px' },
                                    '& .MuiInputBase-input': { padding: '6px 10px' },
                                }
                            }
                        }}
                    />

                    {/* Mode buttons */}
                    <Box sx={{ display: 'flex', gap: '4px' }}>
                        <IconButton
                            size="small"
                            onClick={() => setMode('end')}
                            title="Move end vertex"
                            sx={{
                                borderRadius: '8px',
                                backgroundColor: mode === 'end' ? '#14B8A6' : '#f1f5f9',
                                color: mode === 'end' ? 'white' : '#64748b',
                                '&:hover': { backgroundColor: mode === 'end' ? '#0D9488' : '#e2e8f0' },
                                width: '36px', height: '36px',
                            }}
                        >
                            <ArrowUpward fontSize="small" sx={{ transform: `rotate(${arrowRotation}deg)`, fontSize: '18px' }} />
                        </IconButton>
                        <IconButton
                            size="small"
                            onClick={() => setMode('both')}
                            title="Move both vertices"
                            sx={{
                                borderRadius: '8px',
                                backgroundColor: mode === 'both' ? '#14B8A6' : '#f1f5f9',
                                color: mode === 'both' ? 'white' : '#64748b',
                                '&:hover': { backgroundColor: mode === 'both' ? '#0D9488' : '#e2e8f0' },
                                width: '36px', height: '36px',
                            }}
                        >
                            <SwapVert fontSize="small" sx={{ fontSize: '18px' }} />
                        </IconButton>
                        <IconButton
                            size="small"
                            onClick={() => setMode('start')}
                            title="Move start vertex"
                            sx={{
                                borderRadius: '8px',
                                backgroundColor: mode === 'start' ? '#14B8A6' : '#f1f5f9',
                                color: mode === 'start' ? 'white' : '#64748b',
                                '&:hover': { backgroundColor: mode === 'start' ? '#0D9488' : '#e2e8f0' },
                                width: '36px', height: '36px',
                            }}
                        >
                            <ArrowDownward fontSize="small" sx={{ transform: `rotate(${arrowRotation}deg)`, fontSize: '18px' }} />
                        </IconButton>
                    </Box>

                    {/* Confirm / Cancel */}
                    <Box sx={{ display: 'flex', gap: '6px' }}>
                        <IconButton
                            size="small"
                            onClick={handleConfirm}
                            title="Confirm (Enter)"
                            sx={{
                                backgroundColor: '#14B8A6', color: 'white',
                                width: '36px', height: '36px', borderRadius: '8px',
                                '&:hover': { backgroundColor: '#0D9488' },
                            }}
                        >
                            <Check fontSize="small" />
                        </IconButton>
                        <IconButton
                            size="small"
                            onClick={onCancel}
                            title="Cancel (Esc)"
                            sx={{
                                backgroundColor: '#f1f5f9', color: '#64748b',
                                width: '36px', height: '36px', borderRadius: '8px',
                                border: '1px solid #e2e8f0',
                                '&:hover': { backgroundColor: '#e2e8f0', color: '#0f172a' },
                            }}
                        >
                            <Close fontSize="small" />
                        </IconButton>
                    </Box>
                </Paper>
            </div>
        </>
    );
};
