import React, { useState } from 'react';
import {
  Dialog,
  Box,
  Typography,
  Radio,
  Button,
  Divider,
  Switch,
  Tabs,
  Tab,
  IconButton,
  styled,
  alpha,
  Paper,
} from '@mui/material';
import {
  Close as CloseIcon,
  Settings as SettingsIcon,
  Architecture as ArchitectureIcon,
  Speed as SpeedIcon,
  Palette as PaletteIcon,
  Visibility as VisibilityIcon,
  Layers as LayersIcon,
  BatterySaver as BatterySaverIcon,
  Balance as BalanceIcon,
  Speed as PerformanceIcon,
} from '@mui/icons-material';
import { useTheme } from '@mui/material/styles';
import { useUIStore } from '../../store/uiStore';
import type { Unit } from '../../core/utils/units';

interface Props {
  open: boolean;
  onClose: () => void;
}

// --- Styled Components ---

const StyledDialog = styled(Dialog)(({ theme }) => ({
  '& .MuiDialog-paper': {
    borderRadius: 20,
    overflow: 'hidden',
    height: '600px',
    maxWidth: '850px',
    backgroundColor: theme.palette.background.paper,
  },
}));

const Sidebar = styled(Box)(({ theme }) => ({
  width: '240px',
  borderRight: `1px solid ${theme.palette.divider}`,
  backgroundColor: alpha(theme.palette.primary.main, 0.03),
  display: 'flex',
  flexDirection: 'column',
  paddingTop: theme.spacing(2),
}));

const SettingsSection = styled(Box)(({ theme }) => ({
  padding: theme.spacing(4),
  flex: 1,
  overflowY: 'auto',
}));

const StyledTab = styled(Tab)(({ theme }) => ({
  textTransform: 'none',
  justifyContent: 'flex-start',
  padding: theme.spacing(1.5, 3),
  minHeight: 48,
  borderRadius: '0 24px 24px 0',
  marginRight: theme.spacing(2),
  '&.Mui-selected': {
    backgroundColor: alpha(theme.palette.primary.main, 0.1),
    color: theme.palette.primary.main,
    fontWeight: 700,
  },
}));

const SettingCard = styled(Paper, {
  shouldForwardProp: (prop) => prop !== 'active'
})<{ active?: boolean }>(({ theme, active }) => ({
  padding: theme.spacing(2),
  borderRadius: 12,
  border: `1.5px solid ${active ? theme.palette.primary.main : theme.palette.divider}`,
  backgroundColor: active ? alpha(theme.palette.primary.main, 0.02) : theme.palette.background.paper,
  transition: 'all 0.2s ease-in-out',
  cursor: 'pointer',
  marginBottom: theme.spacing(2),
  '&:hover': {
    borderColor: active ? theme.palette.primary.main : alpha(theme.palette.primary.main, 0.4),
    boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
  },
}));

const IconWrapper = styled(Box)(({ theme }) => ({
  width: 40,
  height: 40,
  borderRadius: 10,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: alpha(theme.palette.primary.main, 0.1),
  color: theme.palette.primary.main,
  marginRight: theme.spacing(2),
}));

// --- Main Component ---

export const SettingsModal: React.FC<Props> = ({ open, onClose }) => {
  const theme = useTheme();
  const [activeTab, setActiveTab] = useState(1);

  // Zustand bindings
  const {
      unit, setUnit,
      theme: appTheme, setTheme,
      performanceMode, setPerformanceMode,
      lineVisibility, setLineVisibility,
      areaVisibility, setAreaVisibility,
      wallTransparency, toggleWallTransparency
  } = useUIStore();

  return (
    <StyledDialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="md"
      sx={{
        '& .MuiDialog-container': {
          position: 'relative'
        }
      }}
    >
      {/* Floating Close Button */}
      <IconButton
        onClick={onClose}
        sx={{
          position: 'absolute',
          right: 16,
          top: 16,
          color: 'text.secondary',
          zIndex: 1400,
          '&:hover': {
            backgroundColor: theme.palette.background.paper,
            color: theme.palette.error.main,
            transform: 'rotate(90deg)',
          },
          transition: 'all 0.3s ease',
        }}
      >
        <CloseIcon />
      </IconButton>

      <Box sx={{ display: 'flex', height: '100%' }}>
        {/* Sidebar */}
        <Sidebar>
          <Box sx={{ px: 3, mb: 4 }}>
            <Typography variant="h5" fontWeight={800} color="primary" sx={{ letterSpacing: '-0.5px' }}>
              Settings
            </Typography>
          </Box>
          <Tabs
            orientation="vertical"
            value={activeTab}
            onChange={(_, val) => setActiveTab(val)}
            TabIndicatorProps={{ sx: { display: 'none' } }}
            sx={{ borderRight: 0 }}
          >
            <StyledTab icon={<SettingsIcon sx={{ fontSize: 20 }} />} iconPosition="start" label="General" />
            <StyledTab icon={<ArchitectureIcon sx={{ fontSize: 20 }} />} iconPosition="start" label="Editor View" />
            <StyledTab icon={<SpeedIcon sx={{ fontSize: 20 }} />} iconPosition="start" label="Performance" />
          </Tabs>

          <Box sx={{ mt: 'auto', p: 3 }}>
            <Button
              fullWidth
              variant="contained"
              onClick={onClose}
              sx={{ borderRadius: 3, py: 1.2 }}
            >
              Done
            </Button>
          </Box>
        </Sidebar>

        {/* Content */}
        <SettingsSection>
          {/* Tab 0: General */}
          {activeTab === 0 && (
            <Box>
              <Typography variant="h6" fontWeight={700} sx={{ mb: 1 }}>General Preferences</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>Configure your workspace units and editor appearance.</Typography>

              <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 2, textTransform: 'uppercase', color: 'text.secondary', fontSize: '0.75rem' }}>
                Unit System
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 2 }}>
                {[
                  { id: 'm', label: 'Meters (m)', sub: 'Standard scientific unit' },
                  { id: 'cm', label: 'Centimeters (cm)', sub: 'Common for interior design' },
                  { id: 'ft', label: 'Feet (ft)', sub: 'Imperial system' },
                  { id: 'ft-in', label: 'Feet + Inches', sub: ' International standard' },
                  { id: 'in', label: 'Inches (in)', sub: 'Precision wood working' },
                ].map((item) => (
                  <SettingCard
                    key={item.id}
                    elevation={0}
                    active={unit === item.id}
                    onClick={() => setUnit(item.id as Unit)}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      <Radio checked={unit === item.id} size="small" color="primary" />
                      <Box sx={{ ml: 1 }}>
                        <Typography variant="body2" fontWeight={700}>{item.label}</Typography>
                        <Typography variant="caption" color="text.secondary">{item.sub}</Typography>
                      </Box>
                    </Box>
                  </SettingCard>
                ))}
              </Box>

              <Divider sx={{ my: 2 }} />

              <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 2, textTransform: 'uppercase', color: 'text.secondary', fontSize: '0.75rem' }}>
                2D Workbench Theme
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 2 }}>
                {[
                  { id: 'light', label: 'Light Mode', sub: 'High contrast clarity', icon: <PaletteIcon /> },
                  { id: 'dark', label: 'Dark Mode', sub: 'Reduced eye strain', icon: <PaletteIcon /> },
                ].map((item) => (
                  <SettingCard
                    key={item.id}
                    elevation={0}
                    active={appTheme === item.id}
                    onClick={() => setTheme(item.id as 'light' | 'dark')}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      <Radio checked={appTheme === item.id} size="small" color="primary" />
                      <Box sx={{ ml: 1 }}>
                        <Typography variant="body2" fontWeight={700}>{item.label}</Typography>
                        <Typography variant="caption" color="text.secondary">{item.sub}</Typography>
                      </Box>
                    </Box>
                  </SettingCard>
                ))}
              </Box>
            </Box>
          )}

          {/* Tab 1: Editor View */}
          {activeTab === 1 && (
            <Box>
              <Typography variant="h6" fontWeight={700} sx={{ mb: 1 }}>Editor Visualization</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Control how measurements and walls are rendered on the canvas.</Typography>

              <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 2, textTransform: 'uppercase', color: 'text.secondary', fontSize: '0.75rem' }}>
                Dimension Visibility
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr', gap: 1.5 }}>
                {[
                  { id: 'both', label: 'Inner & Outer Dimensions', icon: <VisibilityIcon /> },
                  { id: 'inline-only', label: 'Inline Only (Inside walls)', icon: <LayersIcon /> },
                  { id: 'outline-only', label: 'Outline Only (Outside walls)', icon: <LayersIcon /> },
                  { id: 'mid', label: 'Centerline (Wall-to-wall)', icon: <ArchitectureIcon /> },
                  { id: 'none', label: 'Minimal Mode (Hide all)', icon: <VisibilityIcon opacity={0.5} /> },
                ].map((item) => (
                  <SettingCard
                    key={item.id}
                    elevation={0}
                    active={lineVisibility === item.id}
                    onClick={() => setLineVisibility(item.id as 'inline-only' | 'outline-only' | 'mid' | 'both' | 'none')}
                    sx={{ p: 1.5, mb: 0 }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <IconWrapper sx={{ width: 32, height: 32, mr: 1.5 }}>
                          {item.icon}
                        </IconWrapper>
                        <Typography variant="body2" fontWeight={600}>{item.label}</Typography>
                      </Box>
                      <Radio checked={lineVisibility === item.id} size="small" color="primary" />
                    </Box>
                  </SettingCard>
                ))}
              </Box>

              <Divider sx={{ my: 2 }} />

              <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 2, textTransform: 'uppercase', color: 'text.secondary', fontSize: '0.75rem' }}>
                Area Dimension Visibility
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr', gap: 1.5 }}>
                {[
                  { id: 'area', label: 'Area Dimension', icon: <LayersIcon /> },
                  { id: 'length-width', label: 'Length x width dimension', icon: <ArchitectureIcon /> },
                ].map((item) => (
                  <SettingCard
                    key={item.id}
                    elevation={0}
                    active={areaVisibility === item.id}
                    onClick={() => setAreaVisibility(item.id as 'area' | 'length-width')}
                    sx={{ p: 1.5, mb: 0 }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <IconWrapper sx={{ width: 32, height: 32, mr: 1.5 }}>
                          {item.icon}
                        </IconWrapper>
                        <Typography variant="body2" fontWeight={600}>{item.label}</Typography>
                      </Box>
                      <Radio checked={areaVisibility === item.id} size="small" color="primary" />
                    </Box>
                  </SettingCard>
                ))}
              </Box>

              <Divider sx={{ my: 2 }} />

              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="subtitle1" fontWeight={700}>Wall Transparency Mode</Typography>
                  <Typography variant="body2" color="text.secondary">Automatically fade walls when camera is in close proximity.</Typography>
                </Box>
                <Switch
                  checked={wallTransparency}
                  onChange={toggleWallTransparency}
                  color="primary"
                  sx={{
                    '& .MuiSwitch-switchBase.Mui-checked': {
                      color: '#fff',
                    },
                    '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
                      backgroundColor: theme.palette.primary.main,
                      opacity: 1,
                    }
                  }}
                />
              </Box>
            </Box>
          )}

          {/* Tab 2: Performance */}
          {activeTab === 2 && (
            <Box>
              <Typography variant="h6" fontWeight={700} sx={{ mb: 1 }}>Device Performance</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 4 }}>Balance visual fidelity with system responsiveness.</Typography>

              {[
                {
                  id: 'LOW',
                  label: 'Battery Saver',
                  sub: 'Prioritizes battery life. Disables shadows, reflections and anti-aliasing.',
                  icon: <BatterySaverIcon />,
                  color: '#4CAF50'
                },
                {
                  id: 'BALANCED',
                  label: 'Balanced',
                  sub: 'The recommended experience. Optimal shadows and smooth framerates.',
                  icon: <BalanceIcon />,
                  color: '#FF9800'
                },
                {
                  id: 'HIGH',
                  label: 'High Performance',
                  sub: 'Maximum fidelity. Enable all realistic lighting and high-res textures.',
                  icon: <PerformanceIcon />,
                  color: '#2196F3'
                },
              ].map((item) => (
                <SettingCard
                  key={item.id}
                  elevation={0}
                  active={performanceMode === item.id}
                  onClick={() => setPerformanceMode(item.id as 'LOW' | 'BALANCED' | 'HIGH')}
                  sx={{ p: 2.5 }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'flex-start' }}>
                    <Box
                      sx={{
                        width: 48,
                        height: 48,
                        borderRadius: 2,
                        backgroundColor: alpha(item.color, 0.1),
                        color: item.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        mr: 2,
                        flexShrink: 0,
                      }}
                    >
                      {React.cloneElement(item.icon, { sx: { fontSize: 28 } })}
                    </Box>
                    <Box sx={{ flex: 1 }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                        <Typography variant="subtitle1" fontWeight={700}>{item.label}</Typography>
                        <Radio checked={performanceMode === item.id} size="small" color="primary" />
                      </Box>
                      <Typography variant="body2" color="text.secondary">{item.sub}</Typography>
                    </Box>
                  </Box>
                </SettingCard>
              ))}
            </Box>
          )}
        </SettingsSection>
      </Box>
    </StyledDialog>
  );
};
