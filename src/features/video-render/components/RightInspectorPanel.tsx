import React from 'react';
import { Box, Typography, Slider, IconButton, Tooltip, TextField, useTheme } from '@mui/material';
import { MoreHorizontal, Image, ChevronDown, Trash2 } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { RenderWorkerManager } from '../../../renderer/3d/core/RenderWorkerManager';
import {
  MIN_FOV,
  MAX_FOV,
  MIN_HEIGHT,
  CEILING_HEIGHT,
  MAX_VIDEO_DURATION,
  STRAIGHT_LENS_COLOR,
  CURVED_LENS_COLOR,
  VERTICAL_LENS_COLOR,
} from '../utils/cameraConstants';
import { calculateBezierLength } from '../utils/cameraPathUtils';
import type { Lens } from '../types/cameraTypes';

const TEAL = '#1E8F82';
const PANEL_WIDTH = 340;

function getLensColor(type: Lens['type']): string {
  switch (type) {
    case 'STRAIGHT':
      return STRAIGHT_LENS_COLOR;
    case 'CURVED':
      return CURVED_LENS_COLOR;
    case 'VERTICAL':
      return VERTICAL_LENS_COLOR;
    default:
      return '#9E9E9E';
  }
}

/** Collapsible section inside the inspector panel. */
const InspectorSection: React.FC<{
  title: string;
  defaultOpen?: boolean;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, defaultOpen = true, headerRight, children }) => {
  const theme = useTheme();
  const [open, setOpen] = React.useState(defaultOpen);

  return (
    <Box sx={{ borderBottom: `1px solid ${theme.palette.divider}` }}>
      <Box
        onClick={() => setOpen((v) => !v)}
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 2,
          py: 1.25,
          cursor: 'pointer',
          userSelect: 'none',
          '&:hover': { background: theme.palette.action.hover },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 1 }}>
          <Typography
            sx={{
              fontSize: '11px',
              fontWeight: 700,
              fontFamily: 'Nunito, sans-serif',
              textTransform: 'uppercase',
              letterSpacing: '0.6px',
              color: theme.palette.text.secondary,
            }}
          >
            {title}
          </Typography>
          {headerRight && (
            <Box
              onClick={(e) => e.stopPropagation()}
              sx={{ ml: 'auto', mr: 1, display: 'flex' }}
            >
              {headerRight}
            </Box>
          )}
        </Box>
        <ChevronDown
          size={14}
          style={{
            color: theme.palette.text.disabled,
            transform: open ? 'rotate(0deg)' : 'rotate(-90deg)',
            transition: 'transform 0.25s ease',
          }}
        />
      </Box>
      {open && (
        <Box sx={{ px: 2, pb: 2 }}>
          {children}
        </Box>
      )}
    </Box>
  );
};

/** A single labeled slider row. */
const SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step = 1, unit = '', onChange }) => {
  const theme = useTheme();

  return (
    <Box sx={{ mb: 1.5 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.25 }}>
        <Typography
          sx={{
            fontSize: '11px',
            fontWeight: 600,
            fontFamily: 'Nunito, sans-serif',
            color: theme.palette.text.secondary,
          }}
        >
          {label}
        </Typography>
        <Typography
          sx={{
            fontSize: '11px',
            fontWeight: 700,
            fontFamily: '"JetBrains Mono", monospace',
            color: TEAL,
          }}
        >
          {typeof value === 'number' ? value.toFixed(step < 1 ? 1 : 0) : value}
          {unit}
        </Typography>
      </Box>
      <Slider
        size="small"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(_, v) => onChange(v as number)}
        sx={{
          color: TEAL,
          height: 4,
          '& .MuiSlider-thumb': {
            width: 14,
            height: 14,
            '&:hover, &.Mui-focusVisible': {
              boxShadow: `0 0 0 6px ${TEAL}22`,
            },
          },
          '& .MuiSlider-track': {
            borderRadius: 2,
          },
          '& .MuiSlider-rail': {
            opacity: 0.25,
          },
        }}
      />
    </Box>
  );
};

// ── Path distance calculation (mm) ──────────────────────────────────────────

function getPathDistanceMm(lens: Lens): number {
  // Updated project stores coordinates in mm already
  if (lens.type === 'STRAIGHT') {
    const dx = lens.path.end.x - lens.path.start.x;
    const dy = lens.path.end.y - lens.path.start.y;
    return Math.sqrt(dx * dx + dy * dy);
  }
  if (lens.type === 'CURVED') {
    const { start, control, end } = lens.path;
    const realControl = {
      x: 2 * control.x - 0.5 * start.x - 0.5 * end.x,
      y: 2 * control.y - 0.5 * start.y - 0.5 * end.y,
    };
    return calculateBezierLength(start, realControl, end);
  }
  if (lens.type === 'VERTICAL') {
    return Math.abs(lens.path.endHeight - lens.path.startHeight) * 1000;
  }
  return 0;
}

// ── Numeric input with local state (commits on blur/Enter) ─────────────────

const LocalNumericInput: React.FC<{
  value: number;
  onCommit: (val: number) => void;
  unit: string;
}> = ({ value, onCommit, unit }) => {
  const theme = useTheme();
  const [local, setLocal] = React.useState(String(value));
  const prevValue = React.useRef(value);

  // Sync from prop when the external value changes (e.g. slider drag)
  React.useEffect(() => {
    if (value !== prevValue.current) {
      setLocal(String(value));
      prevValue.current = value;
    }
  }, [value]);

  const commit = () => {
    const num = Number(local);
    if (!isNaN(num) && num > 0) {
      onCommit(num);
      prevValue.current = num;
    } else {
      setLocal(String(value));
    }
  };

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
      <TextField
        size="small"
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
        sx={{
          flex: 1,
          '& .MuiInputBase-input': {
            py: 0.75,
            px: 1,
            fontSize: '13px',
            fontWeight: 700,
            fontFamily: '"JetBrains Mono", monospace',
            color: TEAL,
          },
          '& .MuiOutlinedInput-notchedOutline': { borderColor: theme.palette.divider },
        }}
      />
      <Typography
        sx={{
          fontSize: '11px',
          fontWeight: 800,
          color: TEAL,
          whiteSpace: 'nowrap',
        }}
      >
        {unit}
      </Typography>
    </Box>
  );
};

// ── Lens Settings (ported from existing project) ────────────────────────────

const LensSettings: React.FC<{
  lens: Lens;
  lenses: Lens[];
  updateSelectedLens: (patch: Partial<Lens>) => void;
}> = ({ lens, lenses, updateSelectedLens }) => {
  const theme = useTheme();

  const pathDistanceMm = React.useMemo(() => getPathDistanceMm(lens), [lens]);

  const currentSpeed = lens.duration > 0 ? pathDistanceMm / lens.duration : 0;

  const availableDuration = React.useMemo(() => {
    const otherLensesTotal = lenses
      .filter((l) => l.id !== lens.id)
      .reduce((sum, l) => sum + l.duration, 0);
    return Math.max(0.1, MAX_VIDEO_DURATION - otherLensesTotal);
  }, [lenses, lens.id]);

  // Yaw: internal rotation is -180..180, display as compass 0..360
  const currentYaw = Math.round(((lens.rotation || 0) + 90 + 360) % 360);

  const startHeight = lens.type === 'VERTICAL' ? lens.path.startHeight : lens.startHeight;
  const endHeight = lens.type === 'VERTICAL' ? lens.path.endHeight : lens.endHeight;

  const handleStartHeightChange = (v: number) => {
    if (lens.type === 'VERTICAL') {
      updateSelectedLens({ path: { ...lens.path, startHeight: v } } as Partial<Lens>);
    } else {
      updateSelectedLens({ startHeight: v } as Partial<Lens>);
    }
  };

  const handleEndHeightChange = (v: number) => {
    if (lens.type === 'VERTICAL') {
      updateSelectedLens({ path: { ...lens.path, endHeight: v } } as Partial<Lens>);
    } else {
      updateSelectedLens({ endHeight: v } as Partial<Lens>);
    }
  };

  const handleYawChange = (displayVal: number) => {
    let internalRot = displayVal - 90;
    if (internalRot > 180) internalRot -= 360;
    if (internalRot < -180) internalRot += 360;
    updateSelectedLens({ rotation: internalRot });
  };

  return (
    <>
      {/* FOV */}
      <InspectorSection title="Angle of View (FOV)" defaultOpen>
        <SliderRow
          label="FOV"
          value={lens.fov}
          min={MIN_FOV}
          max={MAX_FOV}
          unit="°"
          onChange={(v) => updateSelectedLens({ fov: v })}
        />
      </InspectorSection>

      {/* Height Range */}
      <InspectorSection title="Height Range" defaultOpen>
        <SliderRow
          label="Start Elevation"
          value={Math.round(startHeight * 100)}
          min={0}
          max={CEILING_HEIGHT * 100}
          step={1}
          unit=" cm"
          onChange={(v) => handleStartHeightChange(v / 100)}
        />
        <SliderRow
          label="End Elevation"
          value={Math.round(endHeight * 100)}
          min={0}
          max={CEILING_HEIGHT * 100}
          step={1}
          unit=" cm"
          onChange={(v) => handleEndHeightChange(v / 100)}
        />
      </InspectorSection>

      {/* Pitch (Tilt) */}
      <InspectorSection title="Pitch (Tilt)" defaultOpen>
        <SliderRow
          label="Pitch"
          value={lens.pitch ?? 0}
          min={-90}
          max={90}
          unit="°"
          onChange={(v) => updateSelectedLens({ pitch: v } as Partial<Lens>)}
        />
      </InspectorSection>

      {/* Speed & Time Control */}
      <InspectorSection title="Speed & Time Control" defaultOpen>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 2,
            bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
            p: 1.5,
            borderRadius: '8px',
            mb: 1.5,
            border: `1px solid ${theme.palette.divider}`,
          }}
        >
          {/* Movement Speed */}
          <Box>
            <Typography
              sx={{
                fontSize: '10px',
                fontWeight: 600,
                fontFamily: 'Nunito, sans-serif',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                color: theme.palette.text.disabled,
                mb: 0.5,
              }}
            >
              Movement Speed
            </Typography>
            <LocalNumericInput
              value={Math.round(currentSpeed)}
              onCommit={(val) => {
                const newDuration = pathDistanceMm / val;
                if (newDuration > 0 && newDuration < 60) {
                  updateSelectedLens({ duration: Math.round(newDuration * 10) / 10 });
                }
              }}
              unit="mm/s"
            />
          </Box>

          {/* Duration */}
          <Box>
            <Typography
              sx={{
                fontSize: '10px',
                fontWeight: 600,
                fontFamily: 'Nunito, sans-serif',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                color: theme.palette.text.disabled,
                mb: 0.5,
              }}
            >
              Duration
            </Typography>
            <LocalNumericInput
              value={Number(lens.duration.toFixed(1))}
              onCommit={(val) => {
                if (val > 0 && val <= availableDuration) {
                  updateSelectedLens({ duration: val });
                }
              }}
              unit="s"
            />
          </Box>
        </Box>

        <Slider
          size="small"
          value={lens.duration}
          min={0.1}
          max={availableDuration}
          step={0.1}
          onChange={(_, v) => updateSelectedLens({ duration: v as number })}
          sx={{
            color: lens.duration >= availableDuration && availableDuration < MAX_VIDEO_DURATION
              ? '#d32f2f'
              : TEAL,
            height: 4,
            '& .MuiSlider-thumb': { width: 14, height: 14 },
            '& .MuiSlider-rail': { opacity: 0.25 },
          }}
        />
      </InspectorSection>

      {/* Horizontal (Yaw) */}
      <InspectorSection title="Horizontal (Yaw)" defaultOpen>
        <SliderRow
          label="Rotation"
          value={currentYaw}
          min={0}
          max={360}
          unit="°"
          onChange={handleYawChange}
        />
      </InspectorSection>
    </>
  );
};

export const RightInspectorPanel: React.FC = () => {
  const theme = useTheme();
  const lenses = useUIStore((s) => s.cameraStudio.lenses);
  const selectedLensId = useUIStore((s) => s.cameraStudio.selectedLensId);
  const setLenses = useUIStore((s) => s.setCameraStudioLenses);
  const setSelectedLens = useUIStore((s) => s.setCameraStudioSelectedLens);

  // Live preview from 3D worker — draws ImageBitmap frames directly to canvas
  const previewCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const [hasPreview, setHasPreview] = React.useState(false);
  // Frame-dropping: hold the latest bitmap and draw it in a rAF callback
  // to avoid blocking the message handler with synchronous canvas draws.
  const pendingBitmapRef = React.useRef<ImageBitmap | null>(null);
  const rafDrawRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    // rAF-based draw loop: only draws the latest bitmap, drops stale ones
    const drawPending = () => {
      rafDrawRef.current = null;
      const bitmap = pendingBitmapRef.current;
      if (!bitmap) return;
      pendingBitmapRef.current = null;

      const canvas = previewCanvasRef.current;
      if (!canvas) { bitmap.close?.(); return; }

      const ctx = canvas.getContext('2d');
      if (!ctx) { bitmap.close?.(); return; }

      if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
      }

      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();

      if (!hasPreview) setHasPreview(true);
    };

    // Listen for the new ImageBitmap-based frame messages
    const unsubFrame = RenderWorkerManager.onMessage('CAMERA_STUDIO_FRAME', (payload: any) => {
      try {
        const { bitmap } = payload;
        if (!bitmap) return;

        // Drop the previous pending bitmap if it hasn't been drawn yet
        const prev = pendingBitmapRef.current;
        if (prev) prev.close?.();
        pendingBitmapRef.current = bitmap;

        // Schedule a draw on the next animation frame (coalesce multiple messages)
        if (rafDrawRef.current === null) {
          rafDrawRef.current = requestAnimationFrame(drawPending);
        }
      } catch (err) {
        console.error('[Preview] Frame draw error:', err);
      }
    });

    // Also keep listening for old-style pixel data messages as fallback
    const unsubScreenshot = RenderWorkerManager.onMessage('CAMERA_STUDIO_SCREENSHOT', (payload: any) => {
      try {
        const { imageData, width, height } = payload;
        if (!imageData || !width || !height) return;

        const canvas = previewCanvasRef.current;
        if (!canvas) return;

        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let pixels: Uint8ClampedArray;
        if (imageData instanceof Uint8ClampedArray) pixels = imageData;
        else if (imageData instanceof ArrayBuffer) pixels = new Uint8ClampedArray(imageData);
        else if (imageData.buffer) pixels = new Uint8ClampedArray(imageData.buffer);
        else return;

        ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
        if (!hasPreview) setHasPreview(true);
      } catch (err) {
        console.error('[Preview] Screenshot processing error:', err);
      }
    });

    return () => {
      unsubFrame();
      unsubScreenshot();
      if (rafDrawRef.current !== null) {
        cancelAnimationFrame(rafDrawRef.current);
        rafDrawRef.current = null;
      }
      const leftover = pendingBitmapRef.current;
      if (leftover) { leftover.close?.(); pendingBitmapRef.current = null; }
    };
  }, [hasPreview]);

  const selectedLens = lenses.find((l) => l.id === selectedLensId) ?? null;

  /** Delete a lens by id. */
  const handleDeleteLens = React.useCallback(
    (id: string) => {
      const remaining = lenses.filter((l) => l.id !== id);
      setLenses(remaining);
      if (selectedLensId === id) {
        setSelectedLens(null);
      }
      // If no lenses remain, clear stale camera state so the indicator disappears
      if (remaining.length === 0) {
        useUIStore.getState().setCameraStudioCameraState(null);
        useUIStore.getState().setCameraStudioTime(0);
      }
    },
    [lenses, selectedLensId, setLenses, setSelectedLens],
  );

  /** Compute accumulated time at the start of a lens. */
  const getAccumulatedTime = (idx: number): string => {
    const secs = lenses.slice(0, idx).reduce((acc, l) => acc + l.duration, 0);
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  /** Update a single field on the selected lens. */
  const updateSelectedLens = React.useCallback(
    (patch: Partial<Lens>) => {
      if (!selectedLensId) return;
      setLenses(
        lenses.map((l) =>
          l.id === selectedLensId ? ({ ...l, ...patch } as Lens) : l,
        ),
      );
    },
    [lenses, selectedLensId, setLenses],
  );

  return (
    <Box
      sx={{
        width: PANEL_WIDTH,
        display: 'flex',
        flexDirection: 'column',
        background: theme.palette.background.paper,
        borderLeft: `1px solid ${theme.palette.divider}`,
        boxShadow: '-2px 0 8px rgba(0,0,0,0.06)',
        flexShrink: 0,
        overflowY: 'auto',
        height: '100%',
        pointerEvents: 'auto',
      }}
    >
      {/* ── Section 1: Live Preview ── */}
      <InspectorSection title="Live Preview" defaultOpen>
        <Box
          sx={{
            width: '100%',
            aspectRatio: '16/9',
            borderRadius: '8px',
            border: `1.5px ${hasPreview ? 'solid' : 'dashed'} ${theme.palette.divider}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background:
              theme.palette.mode === 'dark'
                ? 'rgba(255,255,255,0.03)'
                : 'rgba(0,0,0,0.02)',
            overflow: 'hidden',
          }}
        >
          <canvas
            ref={previewCanvasRef}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: hasPreview ? 'block' : 'none',
            }}
          />
          {!hasPreview && (
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
              <Image size={28} color={theme.palette.text.disabled} />
              <Typography
                sx={{
                  fontSize: '11px',
                  fontWeight: 600,
                  fontFamily: 'Nunito, sans-serif',
                  color: theme.palette.text.disabled,
                }}
              >
                Live Preview
              </Typography>
            </Box>
          )}
        </Box>
      </InspectorSection>

      {/* ── Section 2: Selected Lens Settings ── */}
      {selectedLens && (
        <LensSettings
          lens={selectedLens}
          lenses={lenses}
          updateSelectedLens={updateSelectedLens}
        />
      )}

      {/* ── Section 3: Storyboard ── */}
      <InspectorSection
        title="Storyboard"
        defaultOpen
        headerRight={
          <IconButton size="small" sx={{ color: theme.palette.text.secondary }}>
            <MoreHorizontal size={14} />
          </IconButton>
        }
      >
        {lenses.length === 0 ? (
          <Box
            sx={{
              py: 3,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Typography
              sx={{
                fontSize: '11.5px',
                fontWeight: 600,
                fontFamily: 'Nunito, sans-serif',
                color: theme.palette.text.disabled,
              }}
            >
              Empty Storyboard
            </Typography>
          </Box>
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
            {lenses.map((lens, idx) => {
              const isSelected = lens.id === selectedLensId;
              const color = getLensColor(lens.type);
              return (
                <Box
                  key={lens.id}
                  onClick={() =>
                    useUIStore.getState().setCameraStudioSelectedLens(
                      isSelected ? null : lens.id,
                    )
                  }
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    p: 1,
                    borderRadius: '8px',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    position: 'relative',
                    background: isSelected ? `${TEAL}10` : 'transparent',
                    border: isSelected
                      ? `1.5px solid ${TEAL}66`
                      : `1.5px solid transparent`,
                    '&:hover': {
                      background: isSelected ? `${TEAL}18` : theme.palette.action.hover,
                    },
                    '&:hover .delete-btn': {
                      opacity: 1,
                    },
                  }}
                >
                  {/* Number badge */}
                  <Box
                    sx={{
                      width: 24,
                      height: 24,
                      borderRadius: '6px',
                      background: `${color}22`,
                      border: `1px solid ${color}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: '10px',
                        fontWeight: 800,
                        fontFamily: 'Nunito, sans-serif',
                        color: color,
                      }}
                    >
                      {idx + 1}
                    </Typography>
                  </Box>

                  {/* Thumbnail placeholder */}
                  <Box
                    sx={{
                      width: 44,
                      height: 28,
                      borderRadius: '4px',
                      background:
                        theme.palette.mode === 'dark'
                          ? 'rgba(255,255,255,0.05)'
                          : 'rgba(0,0,0,0.04)',
                      border: `1px solid ${theme.palette.divider}`,
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Image size={12} color={theme.palette.text.disabled} />
                  </Box>

                  {/* Lens label */}
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography
                      sx={{
                        fontSize: '11.5px',
                        fontWeight: 700,
                        fontFamily: 'Nunito, sans-serif',
                        color: theme.palette.text.primary,
                        lineHeight: 1.2,
                      }}
                    >
                      Keyframe {idx + 1}
                    </Typography>
                    <Typography
                      sx={{
                        fontSize: '10px',
                        fontWeight: 500,
                        fontFamily: 'Nunito, sans-serif',
                        color: theme.palette.text.disabled,
                        lineHeight: 1.2,
                      }}
                    >
                      {getAccumulatedTime(idx)} &middot; {lens.duration.toFixed(1)}s
                    </Typography>
                  </Box>

                  {/* Delete button (shown on hover) */}
                  <Tooltip title="Delete Keyframe" arrow placement="top">
                    <IconButton
                      className="delete-btn"
                      size="small"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteLens(lens.id);
                      }}
                      sx={{
                        position: 'absolute',
                        right: 4,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        opacity: 0,
                        transition: 'opacity 0.2s',
                        bgcolor: 'white',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                        width: 24,
                        height: 24,
                        minWidth: 0,
                        color: '#d32f2f',
                        '&:hover': { bgcolor: '#ffebee' },
                      }}
                    >
                      <Trash2 size={12} />
                    </IconButton>
                  </Tooltip>
                </Box>
              );
            })}
          </Box>
        )}
      </InspectorSection>
    </Box>
  );
};

export default RightInspectorPanel;
