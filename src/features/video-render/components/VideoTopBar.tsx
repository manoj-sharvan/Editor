import React from 'react';
import { Box, Typography, Button, Divider, Tooltip } from '@mui/material';
import { Video, Sun, Moon, X, MousePointer, ArrowLeftRight, Spline, ArrowUpDown } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { useUserFeatureStore } from '../../../store/userFeatureStore';
import { VIDEO_RENDERING_4K } from '../../../core/constants/featureConstants';
import { UpgradeButton } from '../../../ui/components/UpgradeButton';
import type { AuthoringMode } from '../types/cameraTypes';

interface VideoTopBarProps {
  onExport: () => void;
  onExit: () => void;
  totalDuration: number;
}

const TEAL = '#1E8F82';
const TEAL_DARK = '#166F65';

interface ToolDef {
  mode: AuthoringMode;
  icon: React.ReactNode;
  label: string;
  tooltip: string;
}

const tools: ToolDef[] = [
  { mode: null, icon: <MousePointer size={16} />, label: 'Select', tooltip: 'Select & move lenses' },
  { mode: 'STRAIGHT', icon: <ArrowLeftRight size={16} />, label: 'Straight', tooltip: 'Draw a straight camera path' },
  { mode: 'CURVED', icon: <Spline size={16} />, label: 'Curve', tooltip: 'Draw a curved camera path' },
  { mode: 'VERTICAL', icon: <ArrowUpDown size={16} />, label: 'Vertical', tooltip: 'Draw a vertical camera movement' },
];

export const VideoTopBar: React.FC<VideoTopBarProps> = ({ onExport, onExit, totalDuration }) => {
  const lightingMode = useUIStore((s) => s.lightingMode);
  const toggleLightingMode = useUIStore((s) => s.toggleLightingMode);
  const authoringMode = useUIStore((s) => s.cameraStudio.authoringMode);
  const setAuthoringMode = useUIStore((s) => s.setCameraStudioAuthoringMode);
  const featureStatus = useUserFeatureStore((s) => s.selectIsFeatureEnabled(VIDEO_RENDERING_4K));
  const isFeatureEnabled = featureStatus?.isEnabled;

  return (
    <Box
      component="header"
      sx={{
        height: 56,
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        px: 2,
        gap: 1.5,
        background: `linear-gradient(135deg, ${TEAL} 0%, ${TEAL_DARK} 100%)`,
        boxShadow: '0 2px 12px rgba(0,0,0,0.25)',
        zIndex: 1200,
        position: 'relative',
        flexShrink: 0,
        pointerEvents: 'auto',
      }}
    >
      {/* ── Left: Icon + Title ── */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Box
          sx={{
            width: 36,
            height: 36,
            borderRadius: '10px',
            background: 'rgba(255,255,255,0.15)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Video size={20} color="#fff" />
        </Box>
        <Box>
          <Typography
            sx={{
              fontWeight: 800,
              fontSize: '14px',
              color: '#fff',
              lineHeight: 1.2,
              fontFamily: 'Nunito, sans-serif',
            }}
          >
            Video Render
          </Typography>
          <Typography
            sx={{
              fontSize: '9.5px',
              color: 'rgba(255,255,255,0.7)',
              textTransform: 'uppercase',
              letterSpacing: '1.5px',
              fontWeight: 700,
              lineHeight: 1.2,
              fontFamily: 'Nunito, sans-serif',
            }}
          >
            Camera Studio
          </Typography>
        </Box>
      </Box>

      {/* ── Divider + Authoring Tools (inlined from LeftToolbar) ── */}
      <Divider orientation="vertical" flexItem sx={{ borderColor: 'rgba(255,255,255,0.25)', mx: 0.5 }} />
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        {tools.map((tool) => {
          const isActive = authoringMode === tool.mode;
          return (
            <Tooltip key={tool.label} title={tool.tooltip} arrow placement="bottom">
              <Box
                onClick={() => setAuthoringMode(tool.mode)}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  px: 1.25,
                  py: 0.6,
                  borderRadius: '8px',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  background: isActive ? 'rgba(255,255,255,0.2)' : 'transparent',
                  border: isActive ? '1px solid rgba(255,255,255,0.4)' : '1px solid transparent',
                  color: '#fff',
                  opacity: isActive ? 1 : 0.75,
                  userSelect: 'none',
                  '&:hover': {
                    background: isActive ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.1)',
                    opacity: 1,
                  },
                }}
              >
                {tool.icon}
                <Typography
                  sx={{
                    fontSize: '11px',
                    fontWeight: isActive ? 700 : 600,
                    fontFamily: 'Nunito, sans-serif',
                    lineHeight: 1.2,
                    letterSpacing: '0.2px',
                  }}
                >
                  {tool.label}
                </Typography>
              </Box>
            </Tooltip>
          );
        })}
      </Box>

      {/* ── Center: Day/Night Toggle ── */}
      <Box
        sx={{
          position: 'absolute',
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          background: 'rgba(0,0,0,0.25)',
          borderRadius: '20px',
          p: '3px',
          gap: '2px',
        }}
      >
        <Box
          onClick={() => {
            if (lightingMode !== 'day') toggleLightingMode();
          }}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            px: 2,
            py: 0.6,
            borderRadius: '16px',
            cursor: 'pointer',
            fontSize: '12.5px',
            fontWeight: lightingMode === 'day' ? 700 : 500,
            fontFamily: 'Nunito, sans-serif',
            transition: 'all 0.25s ease',
            background: lightingMode === 'day' ? '#fff' : 'transparent',
            color: lightingMode === 'day' ? TEAL : 'rgba(255,255,255,0.7)',
            boxShadow: lightingMode === 'day' ? '0 2px 8px rgba(0,0,0,0.15)' : 'none',
            userSelect: 'none',
            '&:hover': {
              background: lightingMode === 'day' ? '#fff' : 'rgba(255,255,255,0.1)',
            },
          }}
        >
          <Sun size={14} />
          Day
        </Box>
        <Box
          onClick={() => {
            if (lightingMode !== 'night') toggleLightingMode();
          }}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            px: 2,
            py: 0.6,
            borderRadius: '16px',
            cursor: 'pointer',
            fontSize: '12.5px',
            fontWeight: lightingMode === 'night' ? 700 : 500,
            fontFamily: 'Nunito, sans-serif',
            transition: 'all 0.25s ease',
            background: lightingMode === 'night' ? '#fff' : 'transparent',
            color: lightingMode === 'night' ? TEAL : 'rgba(255,255,255,0.7)',
            boxShadow: lightingMode === 'night' ? '0 2px 8px rgba(0,0,0,0.15)' : 'none',
            userSelect: 'none',
            '&:hover': {
              background: lightingMode === 'night' ? '#fff' : 'rgba(255,255,255,0.1)',
            },
          }}
        >
          <Moon size={14} />
          Night
        </Box>
      </Box>

      {/* ── Right: Actions ── */}
      <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 1.5 }}>
        {isFeatureEnabled ? (
          <Button
            variant="contained"
            onClick={onExport}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '13px',
              fontFamily: 'Nunito, sans-serif',
              background: '#fff',
              color: TEAL,
              borderRadius: '10px',
              px: 2.5,
              py: 0.75,
              boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
              '&:hover': {
                background: '#f0f0f0',
                boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
              },
            }}
          >
            Render 4K Video ({Math.round(totalDuration)}s)
          </Button>
        ) : (
          <UpgradeButton />
        )}
        <Button
          variant="outlined"
          onClick={onExit}
          startIcon={<X size={16} />}
          sx={{
            textTransform: 'none',
            fontWeight: 700,
            fontSize: '13px',
            fontFamily: 'Nunito, sans-serif',
            color: '#fff',
            borderColor: 'rgba(255,255,255,0.4)',
            borderRadius: '10px',
            px: 2,
            py: 0.75,
            '&:hover': {
              borderColor: '#fff',
              background: 'rgba(255,255,255,0.1)',
            },
          }}
        >
          Exit
        </Button>
      </Box>
    </Box>
  );
};

export default VideoTopBar;
