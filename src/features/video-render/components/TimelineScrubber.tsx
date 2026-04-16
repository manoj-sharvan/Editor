import React from 'react';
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
import { formatTime } from '../utils/cameraPathUtils';
import { getEditor2DWorker } from '../../../renderer/2d/canvas/editor2dWorkerRef';

const TEAL = '#1E8F82';
const TIMELINE_HEIGHT = 54;

interface TimelineScrubberProps {
  onPlay: () => void;
  onPause: () => void;
  onReset: () => void;
  onScrubTo: (t: number) => void;
  isPlaying: boolean;
}

export const TimelineScrubber: React.FC<TimelineScrubberProps> = ({
  onPlay,
  onPause,
  onReset,
  onScrubTo,
  isPlaying,
}) => {
  const theme = useTheme();
  const totalDuration = useUIStore((s) => s.cameraStudio.lenses.reduce((sum, lens) => sum + lens.duration, 0));
  const currentTime = useUIStore((s) => s.cameraStudio.currentTime);
  const isLooping = useUIStore((s) => s.cameraStudio.isLooping);
  const toggleLooping = useUIStore((s) => s.setCameraStudioLooping);

  const canvasZoom = useUIStore((s) => s.zoom);
  const currentAbsoluteTime = currentTime * totalDuration;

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
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          px: 1.5,
          py: 0.75,
          gap: 0.5,
          height: '100%',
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
    </Box>
  );
};

export default TimelineScrubber;
