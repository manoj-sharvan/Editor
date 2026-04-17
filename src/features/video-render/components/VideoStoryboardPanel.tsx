import React from 'react';
import { Box, Typography, IconButton, Tooltip, useTheme } from '@mui/material';
import { MoreHorizontal, Image, Trash2 } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import {
  STRAIGHT_LENS_COLOR,
  CURVED_LENS_COLOR,
  VERTICAL_LENS_COLOR,
} from '../utils/cameraConstants';
import type { Lens } from '../types/cameraTypes';

const TEAL = '#1E8F82';
const PANEL_WIDTH = 280;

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

export const VideoStoryboardPanel: React.FC = () => {
  const theme = useTheme();
  const lenses = useUIStore((s) => s.cameraStudio.lenses);
  const selectedLensId = useUIStore((s) => s.cameraStudio.selectedLensId);
  const setLenses = useUIStore((s) => s.setCameraStudioLenses);
  const setSelectedLens = useUIStore((s) => s.setCameraStudioSelectedLens);

  const handleDeleteLens = React.useCallback(
    (id: string) => {
      const remaining = lenses.filter((lens) => lens.id !== id);
      setLenses(remaining);

      if (selectedLensId === id) {
        setSelectedLens(null);
      }

      if (remaining.length === 0) {
        useUIStore.getState().setCameraStudioCameraState(null);
        useUIStore.getState().setCameraStudioTime(0);
      }
    },
    [lenses, selectedLensId, setLenses, setSelectedLens],
  );

  const getAccumulatedTime = React.useCallback(
    (idx: number): string => {
      const secs = lenses.slice(0, idx).reduce((acc, lens) => acc + lens.duration, 0);
      const m = Math.floor(secs / 60);
      const s = Math.floor(secs % 60);
      return `${m}:${s.toString().padStart(2, '0')}`;
    },
    [lenses],
  );

  return (
    <Box
      sx={{
        width: PANEL_WIDTH,
        display: 'flex',
        flexDirection: 'column',
        background: theme.palette.background.paper,
        borderRight: `1px solid ${theme.palette.divider}`,
        boxShadow: '2px 0 8px rgba(0,0,0,0.06)',
        flexShrink: 0,
        overflow: 'hidden',
        pointerEvents: 'auto',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 2,
          py: 1.5,
          borderBottom: `1px solid ${theme.palette.divider}`,
        }}
      >
        <Box>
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
            Storyboard
          </Typography>
          <Typography
            sx={{
              fontSize: '12px',
              fontWeight: 700,
              fontFamily: 'Nunito, sans-serif',
              color: theme.palette.text.primary,
              mt: 0.25,
            }}
          >
            {lenses.length} keyframe{lenses.length === 1 ? '' : 's'}
          </Typography>
        </Box>
        <IconButton size="small" sx={{ color: theme.palette.text.secondary }}>
          <MoreHorizontal size={14} />
        </IconButton>
      </Box>

      <Box sx={{ flex: 1, overflowY: 'auto', p: 1.5 }}>
        {lenses.length === 0 ? (
          <Box
            sx={{
              py: 4,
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
                        color,
                      }}
                    >
                      {idx + 1}
                    </Typography>
                  </Box>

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
                      {getAccumulatedTime(idx)} • {lens.duration.toFixed(1)}s
                    </Typography>
                  </Box>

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
      </Box>
    </Box>
  );
};

export default VideoStoryboardPanel;