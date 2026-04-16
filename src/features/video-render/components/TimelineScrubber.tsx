import React, { useRef, useCallback } from 'react';
import { Box, Typography, IconButton, useTheme } from '@mui/material';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Square,
  Repeat,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { getTotalDuration, formatTime } from '../utils/cameraPathUtils';
import { getEditor2DWorker } from '../../../renderer/2d/canvas/editor2dWorkerRef';
import {
  STRAIGHT_LENS_COLOR,
  CURVED_LENS_COLOR,
  VERTICAL_LENS_COLOR,
} from '../utils/cameraConstants';
import type { Lens } from '../types/cameraTypes';

const TEAL = '#1E8F82';
const TIMELINE_HEIGHT = 140;

interface TimelineScrubberProps {
  onPlay: () => void;
  onPause: () => void;
  onReset: () => void;
  onScrubTo: (t: number) => void;
  isPlaying: boolean;
}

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

export const TimelineScrubber: React.FC<TimelineScrubberProps> = ({
  onPlay,
  onPause,
  onReset,
  onScrubTo,
  isPlaying,
}) => {
  const theme = useTheme();
  const lenses = useUIStore((s) => s.cameraStudio.lenses);
  const currentTime = useUIStore((s) => s.cameraStudio.currentTime);
  const isLooping = useUIStore((s) => s.cameraStudio.isLooping);
  const toggleLooping = useUIStore((s) => s.setCameraStudioLooping);

  const timelineRef = useRef<HTMLDivElement>(null);

  const canvasZoom = useUIStore((s) => s.zoom);

  const totalDuration = getTotalDuration(lenses);
  const currentAbsoluteTime = currentTime * totalDuration;

  const handleTimelineClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!timelineRef.current) return;
      const rect = timelineRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const t = Math.max(0, Math.min(1, x / rect.width));
      onScrubTo(t);
    },
    [onScrubTo],
  );

  const handleTimelineMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      handleTimelineClick(e);

      const handleMouseMove = (me: MouseEvent) => {
        if (!timelineRef.current) return;
        const rect = timelineRef.current.getBoundingClientRect();
        const x = me.clientX - rect.left;
        const t = Math.max(0, Math.min(1, x / rect.width));
        onScrubTo(t);
      };

      const handleMouseUp = () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };

      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    },
    [handleTimelineClick, onScrubTo],
  );

  const handleZoomIn = () => {
    // Send a synthetic wheel event to the 2D worker at canvas center
    // This lets the worker compute proper zoom + pan adjustment
    const worker = getEditor2DWorker();
    const canvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
    if (worker && canvas) {
      const rect = canvas.getBoundingClientRect();
      worker.postMessage({
        type: 'DOM_EVENT',
        payload: {
          type: 'wheel',
          deltaY: -300, // negative = zoom in
          clientX: rect.width / 2,
          clientY: rect.height / 2,
        },
      });
    }
  };
  const handleZoomOut = () => {
    const worker = getEditor2DWorker();
    const canvas = document.querySelector('canvas[data-editor2d]') as HTMLCanvasElement | null;
    if (worker && canvas) {
      const rect = canvas.getBoundingClientRect();
      worker.postMessage({
        type: 'DOM_EVENT',
        payload: {
          type: 'wheel',
          deltaY: 300, // positive = zoom out
          clientX: rect.width / 2,
          clientY: rect.height / 2,
        },
      });
    }
  };

  const handleSkipBack = () => onScrubTo(0);
  const handleSkipForward = () => onScrubTo(1);

  return (
    <Box
      sx={{
        height: TIMELINE_HEIGHT,
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: theme.palette.background.paper,
        borderTop: `1px solid ${theme.palette.divider}`,
        boxShadow: '0 -2px 8px rgba(0,0,0,0.06)',
        flexShrink: 0,
        userSelect: 'none',
        pointerEvents: 'auto',
      }}
    >
      {/* ── Top Row: Transport + Time + Controls ── */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          px: 1.5,
          py: 0.75,
          gap: 0.5,
          borderBottom: `1px solid ${theme.palette.divider}`,
        }}
      >
        {/* Transport controls */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
          <IconButton size="small" onClick={handleSkipBack} sx={{ color: theme.palette.text.secondary }}>
            <SkipBack size={16} />
          </IconButton>
          <IconButton
            size="small"
            onClick={isPlaying ? onPause : onPlay}
            sx={{
              color: '#fff',
              background: TEAL,
              width: 32,
              height: 32,
              '&:hover': { background: '#166F65' },
            }}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
          </IconButton>
          <IconButton size="small" onClick={handleSkipForward} sx={{ color: theme.palette.text.secondary }}>
            <SkipForward size={16} />
          </IconButton>
          <IconButton size="small" onClick={onReset} sx={{ color: theme.palette.text.secondary }}>
            <Square size={14} />
          </IconButton>
        </Box>

        {/* Time display */}
        <Box
          sx={{
            ml: 1.5,
            display: 'flex',
            alignItems: 'baseline',
            gap: 0.5,
          }}
        >
          <Typography
            sx={{
              fontFamily: '"JetBrains Mono", "Fira Code", monospace',
              fontSize: '13px',
              fontWeight: 700,
              color: TEAL,
              minWidth: 64,
            }}
          >
            {formatTime(currentAbsoluteTime)}
          </Typography>
          <Typography
            sx={{
              fontFamily: '"JetBrains Mono", "Fira Code", monospace',
              fontSize: '11px',
              fontWeight: 500,
              color: theme.palette.text.disabled,
            }}
          >
            / {formatTime(totalDuration)}
          </Typography>
        </Box>

        {/* Spacer */}
        <Box sx={{ flex: 1 }} />

        {/* Loop toggle */}
        <IconButton
          size="small"
          onClick={() => toggleLooping(!isLooping)}
          sx={{
            color: isLooping ? TEAL : theme.palette.text.secondary,
            background: isLooping ? `${TEAL}14` : 'transparent',
            border: isLooping ? `1px solid ${TEAL}44` : '1px solid transparent',
            '&:hover': {
              background: isLooping ? `${TEAL}1F` : theme.palette.action.hover,
            },
          }}
        >
          <Repeat size={15} />
        </IconButton>

        {/* Zoom controls */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, ml: 0.5 }}>
          <IconButton size="small" onClick={handleZoomOut} sx={{ color: theme.palette.text.secondary }}>
            <ZoomOut size={15} />
          </IconButton>
          <Typography
            sx={{
              fontSize: '11px',
              fontWeight: 600,
              fontFamily: 'Nunito, sans-serif',
              color: theme.palette.text.secondary,
              minWidth: 36,
              textAlign: 'center',
            }}
          >
            {Math.round(canvasZoom * 100)}%
          </Typography>
          <IconButton size="small" onClick={handleZoomIn} sx={{ color: theme.palette.text.secondary }}>
            <ZoomIn size={15} />
          </IconButton>
        </Box>

        {/* Fullscreen */}
        <IconButton size="small" sx={{ color: theme.palette.text.secondary, ml: 0.5 }}>
          <Maximize2 size={15} />
        </IconButton>
      </Box>

      {/* ── Timeline Ruler + Clips Area ── */}
      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
        {/* Ruler */}
        <Box
          sx={{
            height: 24,
            borderBottom: `1px solid ${theme.palette.divider}`,
            display: 'flex',
            alignItems: 'flex-end',
            px: 0,
            position: 'relative',
          }}
        >
          {totalDuration > 0 &&
            Array.from({ length: Math.ceil(totalDuration) + 1 }, (_, i) => {
              const pct = totalDuration > 0 ? (i / totalDuration) * 100 : 0;
              return (
                <Box
                  key={i}
                  sx={{
                    position: 'absolute',
                    left: `${pct}%`,
                    bottom: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                  }}
                >
                  <Typography
                    sx={{
                      fontSize: '9px',
                      fontFamily: '"JetBrains Mono", monospace',
                      color: theme.palette.text.disabled,
                      fontWeight: 500,
                      transform: 'translateX(-50%)',
                      mb: '2px',
                    }}
                  >
                    {i}s
                  </Typography>
                  <Box
                    sx={{
                      width: 1,
                      height: 6,
                      background: theme.palette.divider,
                    }}
                  />
                </Box>
              );
            })}
        </Box>

        {/* Clips / Lens blocks area */}
        <Box
          ref={timelineRef}
          onMouseDown={handleTimelineMouseDown}
          sx={{
            flex: 1,
            position: 'relative',
            cursor: 'pointer',
            mx: 0,
          }}
        >
          {lenses.length === 0 ? (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                height: '100%',
              }}
            >
              <Typography
                sx={{
                  fontSize: '12px',
                  fontWeight: 600,
                  fontFamily: 'Nunito, sans-serif',
                  color: theme.palette.text.disabled,
                  textTransform: 'uppercase',
                  letterSpacing: '1px',
                }}
              >
                ADD KEYFRAMES TO START SEQUENCE
              </Typography>
            </Box>
          ) : (
            <Box
              sx={{
                display: 'flex',
                height: '100%',
                alignItems: 'center',
                px: 0,
                gap: '2px',
              }}
            >
              {lenses.map((lens, idx) => {
                const widthPct =
                  totalDuration > 0
                    ? (lens.duration / totalDuration) * 100
                    : 100 / lenses.length;
                const color = getLensColor(lens.type);
                return (
                  <Box
                    key={lens.id}
                    sx={{
                      width: `${widthPct}%`,
                      height: 40,
                      background: `${color}22`,
                      border: `1.5px solid ${color}`,
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'all 0.15s ease',
                      '&:hover': {
                        background: `${color}33`,
                        boxShadow: `0 0 8px ${color}44`,
                      },
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: '10px',
                        fontWeight: 700,
                        fontFamily: 'Nunito, sans-serif',
                        color: color,
                        textTransform: 'uppercase',
                        letterSpacing: '0.5px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        px: 0.5,
                      }}
                    >
                      {idx + 1}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
          )}

          {/* ── Playhead ── */}
          {totalDuration > 0 && (
            <Box
              sx={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${currentTime * 100}%`,
                width: 2,
                background: TEAL,
                zIndex: 10,
                pointerEvents: 'none',
                transition: isPlaying ? 'none' : 'left 0.1s ease',
              }}
            >
              {/* Playhead handle */}
              <Box
                sx={{
                  position: 'absolute',
                  top: -2,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  width: 12,
                  height: 12,
                  borderRadius: '3px 3px 50% 50%',
                  background: TEAL,
                  boxShadow: `0 1px 4px ${TEAL}66`,
                }}
              />
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
};

export default TimelineScrubber;
