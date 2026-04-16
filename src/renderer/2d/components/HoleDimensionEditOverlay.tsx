import React, { useState, useEffect, useRef } from 'react';
import { Box, TextField, IconButton, Paper, InputAdornment, Typography } from '@mui/material';
import { ArrowUpward, ArrowDownward, SwapVert, Check, Close } from '@mui/icons-material';
import { formatDimension, parseDimension, toDisplay, type Unit } from '../../../core/utils/units';

interface HoleDimensionEditOverlayProps {
    holeId: string;
    segmentType: 'start' | 'width' | 'end';
    currentLengthMm: number;
    wallAngle: number;
    screenX: number;
    screenY: number;
    unit: Unit;
    onConfirm: (newLengthMm: number, segmentType: 'start' | 'width' | 'end', mode: 'start' | 'end' | 'both') => void;
    onCancel: () => void;
}

const UNIT_LABELS: Record<Unit, string> = {
    mm: 'mm', cm: 'cm', m: 'm', ft: 'ft', inch: 'in'
};

const SEG_LABELS: Record<string, string> = {
    start: 'Start Distance',
    width: 'Hole Width',
    end: 'End Distance',
};

export const HoleDimensionEditOverlay: React.FC<HoleDimensionEditOverlayProps> = ({
    segmentType, currentLengthMm, wallAngle, screenX, screenY, unit, onConfirm, onCancel
}) => {
    const displayVal = unit === 'ft'
        ? formatDimension(currentLengthMm, unit)
        : String(Math.round(toDisplay(currentLengthMm, unit) * 100) / 100);

    const [value, setValue] = useState(displayVal);
    const [mode, setMode] = useState<'start' | 'end' | 'both'>(
        segmentType === 'start' ? 'start' : segmentType === 'end' ? 'end' : 'both'
    );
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
        onConfirm(mm, segmentType, mode);
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        e.stopPropagation();
        if (e.key === 'Enter') handleConfirm();
        else if (e.key === 'Escape') onCancel();
    };

    const arrowRotation = ((wallAngle % 360) + 360) % 360 + 90;
    const ACCENT = '#29B0A1';

    return (
        <>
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
                        flexDirection: 'column',
                        gap: '4px',
                        border: `1px solid ${ACCENT}`,
                        boxShadow: '0 10px 25px -5px rgba(0,0,0,0.2), 0 8px 10px -6px rgba(0,0,0,0.2)',
                    }}
                >
                    {/* Segment label */}
                    <Typography sx={{
                        fontSize: '10px', fontWeight: 700, color: ACCENT,
                        textTransform: 'uppercase', letterSpacing: 0.5,
                        padding: '0 2px',
                    }}>{SEG_LABELS[segmentType]}</Typography>

                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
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
                                        '&:hover fieldset': { borderColor: ACCENT },
                                        '&.Mui-focused fieldset': { borderColor: ACCENT, borderWidth: '2px' },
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
                                title="Move end"
                                sx={{
                                    borderRadius: '8px',
                                    backgroundColor: mode === 'end' ? ACCENT : '#f1f5f9',
                                    color: mode === 'end' ? 'white' : '#64748b',
                                    '&:hover': { backgroundColor: mode === 'end' ? '#1a9a8c' : '#e2e8f0' },
                                    width: '36px', height: '36px',
                                }}
                            >
                                <ArrowUpward fontSize="small" sx={{ transform: `rotate(${arrowRotation}deg)`, fontSize: '18px' }} />
                            </IconButton>
                            <IconButton
                                size="small"
                                onClick={() => setMode('both')}
                                title="Move both"
                                sx={{
                                    borderRadius: '8px',
                                    backgroundColor: mode === 'both' ? ACCENT : '#f1f5f9',
                                    color: mode === 'both' ? 'white' : '#64748b',
                                    '&:hover': { backgroundColor: mode === 'both' ? '#1a9a8c' : '#e2e8f0' },
                                    width: '36px', height: '36px',
                                }}
                            >
                                <SwapVert fontSize="small" sx={{ fontSize: '18px' }} />
                            </IconButton>
                            <IconButton
                                size="small"
                                onClick={() => setMode('start')}
                                title="Move start"
                                sx={{
                                    borderRadius: '8px',
                                    backgroundColor: mode === 'start' ? ACCENT : '#f1f5f9',
                                    color: mode === 'start' ? 'white' : '#64748b',
                                    '&:hover': { backgroundColor: mode === 'start' ? '#1a9a8c' : '#e2e8f0' },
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
                                    backgroundColor: ACCENT, color: 'white',
                                    width: '36px', height: '36px', borderRadius: '8px',
                                    '&:hover': { backgroundColor: '#1a9a8c' },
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
                    </Box>
                </Paper>
            </div>
        </>
    );
};
