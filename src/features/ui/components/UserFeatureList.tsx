import React, { useState } from 'react';
import {
  Box,
  Typography,
  Popover,
  useTheme,
  Divider,
  List,
  ListItem,
  ListItemIcon,
  ListItemText
} from '@mui/material';
import { ChevronDown, Crown, Zap } from 'lucide-react';
import { useUserFeatureStore } from '../../../store/userFeatureStore.ts';
import { useAuthStore } from '../../../store/authStore.ts';

/**
 * UserFeatureList.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Shows the user's current plan name. When clicked, opens a popover displaying 
 * all available feature usage statistics directly from the feature store.
 */
export const UserFeatureList: React.FC = () => {
  const theme = useTheme();
  const { user } = useAuthStore();
  const { featureStatus, loading, activePlan } = useUserFeatureStore();

  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  const handleClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const open = Boolean(anchorEl);
  const id = open ? 'feature-popover' : undefined;

  if (loading || !user) return null;

  const rawPlanName = activePlan?.planName || user.accountType || 'Basic Plan';
  const planName = rawPlanName.length > 4 ? `${rawPlanName.substring(0, 4)}..` : rawPlanName;



  return (
    <>
      <Box
        onClick={handleClick}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          ml: 1.5,
          px: 1.5,
          py: 0.6,
          borderRadius: '30px',
          cursor: 'pointer',
          background: theme.palette.mode === 'dark'
            ? 'linear-gradient(135deg, rgba(0, 229, 255, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%)'
            : 'linear-gradient(135deg, rgba(30, 143, 130, 0.08) 0%, rgba(30, 143, 130, 0.15) 100%)',
          border: '1px solid',
          borderColor: theme.palette.mode === 'dark' ? 'rgba(0, 229, 255, 0.2)' : 'rgba(30, 143, 130, 0.25)',
          transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
          '&:hover': {
            transform: 'translateY(-1px)',
            boxShadow: theme.palette.mode === 'dark'
              ? '0 4px 12px rgba(0, 229, 255, 0.15)'
              : '0 4px 12px rgba(30, 143, 130, 0.12)',
            borderColor: theme.palette.mode === 'dark' ? '#00e5ff' : theme.palette.primary.main,
          }
        }}
      >
        <Crown size={14} color={theme.palette.mode === 'dark' ? '#00e5ff' : theme.palette.primary.main} />
        <Typography sx={{
          display: { xs: 'none', md: 'block' },
          fontSize: '12px',
          fontWeight: 800,
          color: theme.palette.mode === 'dark' ? '#00e5ff' : theme.palette.primary.main,
          fontFamily: 'Nunito, sans-serif',
          textTransform: 'uppercase',
          letterSpacing: '0.5px'
        }}>
          {planName}
        </Typography>
        <Box sx={{ display: { xs: 'none', md: 'block' }, lineHeight: 0 }}>
          <ChevronDown
          size={14}
          style={{
            marginLeft: 2,
            opacity: 0.6,
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.3s'
          }}
        />
        </Box>
      </Box>

      <Popover
        id={id}
        open={open}
        anchorEl={anchorEl}
        onClose={handleClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        sx={{
          '& .MuiPopover-paper': {
            mt: 1.5,
            width: 320,
            borderRadius: '16px',
            boxShadow: '0 10px 40px rgba(0,0,0,0.15)',
            background: theme.palette.background.paper,
            border: `1px solid ${theme.palette.divider}`,
            overflow: 'hidden'
          }
        }}
      >
        <Box sx={{ p: 2, bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.01)' }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, color: theme.palette.text.primary, mb: 0.5 }}>
            Plan Features
          </Typography>
          <Typography variant="caption" sx={{ color: theme.palette.text.secondary }}>
            Detailed usage for your {planName}
          </Typography>
        </Box>

        <Divider />

        <List sx={{ 
          p: 1, 
          maxHeight: '400px', 
          overflowY: 'auto',
          '&::-webkit-scrollbar': {
            width: '4px',
          },
          '&::-webkit-scrollbar-track': {
            background: 'transparent',
          },
          '&::-webkit-scrollbar-thumb': {
            background: theme.palette.divider,
            borderRadius: '10px',
          },
          '&::-webkit-scrollbar-thumb:hover': {
            background: theme.palette.text.secondary,
          },
        }}>
          {Object.entries(featureStatus).map(([key, status]) => {
            const count = status?.count ?? 0;
            const isUnlimited = status?.restrictionType === 'Unlimited';
            const isEnabled = status?.isEnabled ?? false;

            return (
              <ListItem
                key={key}
                sx={{
                  borderRadius: '10px',
                  mb: 0.5,
                  '&:hover': { bgcolor: theme.palette.action.hover }
                }}
              >
                <ListItemIcon sx={{ minWidth: 36, color: isEnabled ? theme.palette.primary.main : theme.palette.text.disabled }}>
                  <Zap size={16} />
                </ListItemIcon>
                <ListItemText
                  primary={
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: theme.palette.text.primary }}>
                        {status.name || key}
                      </Typography>
                      <Typography sx={{
                        fontSize: '13px',
                        fontWeight: 800,
                        color: isEnabled ? theme.palette.primary.main : theme.palette.error.main
                      }}>
                        {isUnlimited ? 'Unlimited' : count}
                      </Typography>
                    </Box>
                  }
                />
              </ListItem>
            );
          })}
        </List>

        <Divider />

        <Box sx={{ p: 1.5, textAlign: 'center' }}>
          <Typography
            variant="caption"
            sx={{
              fontWeight: 700,
              color: theme.palette.primary.main,
              cursor: 'pointer',
              '&:hover': { textDecoration: 'underline' }
            }}
          >
            Learn more about plans
          </Typography>
        </Box>
      </Popover>
    </>
  );
};
