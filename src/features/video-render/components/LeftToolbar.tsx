import React from 'react';
import { Box, Typography, Tooltip, useTheme } from '@mui/material';
import { MousePointer, ArrowLeftRight, Spline, ArrowUpDown } from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import type { AuthoringMode } from '../types/cameraTypes';

const TEAL = '#1E8F82';

interface ToolDef {
  mode: AuthoringMode;
  icon: React.ReactNode;
  label: string;
  tooltip: string;
}

const tools: ToolDef[] = [
  {
    mode: null,
    icon: <MousePointer size={19} />,
    label: 'Select',
    tooltip: 'Select & move lenses',
  },
  {
    mode: 'STRAIGHT',
    icon: <ArrowLeftRight size={20} />,
    label: 'Straight',
    tooltip: 'Draw a straight camera path',
  },
  {
    mode: 'CURVED',
    icon: <Spline size={18} />,
    label: 'Curve',
    tooltip: 'Draw a curved camera path',
  },
  {
    mode: 'VERTICAL',
    icon: <ArrowUpDown size={20} />,
    label: 'Vertical',
    tooltip: 'Draw a vertical camera movement',
  },
];

interface LeftToolbarProps {
  orientation?: 'vertical' | 'horizontal';
}

export const LeftToolbar: React.FC<LeftToolbarProps> = ({ orientation = 'vertical' }) => {
  const theme = useTheme();
  const authoringMode = useUIStore((s) => s.cameraStudio.authoringMode);
  const setAuthoringMode = useUIStore((s) => s.setCameraStudioAuthoringMode);
  const isHorizontal = orientation === 'horizontal';

  return (
    <Box
      sx={{
        width: isHorizontal ? '100%' : 80,
        minHeight: isHorizontal ? 68 : 'auto',
        display: 'flex',
        flexDirection: isHorizontal ? 'row' : 'column',
        alignItems: 'center',
        px: isHorizontal ? 2 : 0,
        py: 1.5,
        gap: isHorizontal ? 1 : 0.5,
        background: theme.palette.background.paper,
        borderBottom: isHorizontal ? `1px solid ${theme.palette.divider}` : 'none',
        borderRight: isHorizontal ? 'none' : `1px solid ${theme.palette.divider}`,
        boxShadow: isHorizontal ? '0 2px 8px rgba(0,0,0,0.04)' : '2px 0 8px rgba(0,0,0,0.06)',
        flexShrink: 0,
        overflowX: isHorizontal ? 'auto' : 'hidden',
        overflowY: 'auto',
        pointerEvents: 'auto',
      }}
    >
      {tools.map((tool) => {
        const isActive = authoringMode === tool.mode;
        return (
          <Tooltip
            key={tool.label}
            title={tool.tooltip}
            placement={isHorizontal ? 'bottom' : 'right'}
            arrow
          >
            <Box
              onClick={() => setAuthoringMode(tool.mode)}
              sx={{
                display: 'flex',
                flexDirection: isHorizontal ? 'row' : 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: isHorizontal ? 0.75 : 0.3,
                width: isHorizontal ? 'auto' : 58,
                minWidth: isHorizontal ? 120 : 58,
                px: isHorizontal ? 1.4 : 0,
                py: 1,
                borderRadius: '10px',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                background: isActive
                  ? `${TEAL}14`
                  : 'transparent',
                border: isActive
                  ? `1.5px solid ${TEAL}`
                  : '1.5px solid transparent',
                color: isActive
                  ? TEAL
                  : theme.palette.text.secondary,
                userSelect: 'none',
                '&:hover': {
                  background: isActive
                    ? `${TEAL}1F`
                    : theme.palette.action.hover,
                  color: isActive ? TEAL : theme.palette.text.primary,
                },
              }}
            >
              {tool.icon}
              <Typography
                sx={{
                  fontSize: isHorizontal ? '11px' : '9.5px',
                  fontWeight: isActive ? 700 : 600,
                  fontFamily: 'Nunito, sans-serif',
                  lineHeight: 1.2,
                  textAlign: 'center',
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
  );
};

export default LeftToolbar;
