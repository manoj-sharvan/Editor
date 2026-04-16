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

export const LeftToolbar: React.FC = () => {
  const theme = useTheme();
  const authoringMode = useUIStore((s) => s.cameraStudio.authoringMode);
  const setAuthoringMode = useUIStore((s) => s.setCameraStudioAuthoringMode);

  return (
    <Box
      sx={{
        width: 80,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        py: 1.5,
        gap: 0.5,
        background: theme.palette.background.paper,
        borderRight: `1px solid ${theme.palette.divider}`,
        boxShadow: '2px 0 8px rgba(0,0,0,0.06)',
        flexShrink: 0,
        overflowY: 'auto',
        pointerEvents: 'auto',
      }}
    >
      {tools.map((tool) => {
        const isActive = authoringMode === tool.mode;
        return (
          <Tooltip key={tool.label} title={tool.tooltip} placement="right" arrow>
            <Box
              onClick={() => setAuthoringMode(tool.mode)}
              sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.3,
                width: 58,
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
                  fontSize: '9.5px',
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
