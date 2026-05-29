import React from 'react';
import { Button, type ButtonProps } from '@mui/material';
import { ChevronUp } from 'lucide-react';

interface UpgradeButtonProps extends ButtonProps {
  /**
   * Optional callback to execute after opening the pricing URL (e.g. to close a dialog)
   */
  onUpgradeClick?: () => void;
}

/**
 * A common button for plan upgrades that redirects to the pricing page.
 */
export const UpgradeButton: React.FC<UpgradeButtonProps> = ({ onUpgradeClick, sx, ...props }) => {
  const handleUpgrade = (e: React.MouseEvent<HTMLButtonElement>) => {
    const baseUrl = import.meta.env.VITE_APPLICATION_URL || 'https://app.zlendorealty.com';
    window.open(`${baseUrl}/addcredits`, '_blank');
    if (onUpgradeClick) onUpgradeClick();
    if (props.onClick) props.onClick(e);
  };

  return (
    <Button
      variant="contained"
      startIcon={<ChevronUp size={16} />}
      onClick={handleUpgrade}
      sx={{
        textTransform: 'none',
        fontWeight: 800,
        fontSize: '13px',
        fontFamily: 'Nunito, sans-serif',
        background: '#FFD700',
        color: '#000',
        borderRadius: '10px',
        px: 2.5,
        py: 0.75,
        boxShadow: '0 4px 14px rgba(255, 215, 0, 0.4)',
        '&:hover': {
          background: '#FFC800',
          boxShadow: '0 6px 20px rgba(255, 215, 0, 0.6)',
          transform: 'translateY(-1px)',
        },
        transition: 'all 0.2s ease',
        ...sx,
      }}
      {...props}
    >
      {props.children || 'Purchase Credit'}
    </Button>
  );
};

export default UpgradeButton;
