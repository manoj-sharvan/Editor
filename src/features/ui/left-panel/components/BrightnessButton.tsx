import React from 'react';
import { Box } from '@mui/material';
import { Sun } from 'lucide-react';
import { useUIStore } from '../../../../store/uiStore';
import { lt, dk } from '../../right-panel/theme';

interface BrightnessButtonProps {
    level: number;
    active: boolean;
    onClick: () => void;
}

const BrightnessButton: React.FC<BrightnessButtonProps> = ({ level, active, onClick }) => {
    const appTheme = useUIStore((s: any) => s.theme);
    const t = appTheme === 'dark' ? dk : lt;
    
    // Use size of icon to indicate level
    const size = 10 + level * 2;
    
    return (
        <Box
            onClick={onClick}
            sx={{
                width: 32,
                height: 32,
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                bgcolor: active ? t.accent : t.toggleBg,
                border: `1px solid ${active ? t.accent : t.border}`,
                transition: 'all 0.2s',
                boxShadow: active ? `0 4px 10px ${t.accent}33` : 'none',
                '&:hover': {
                    bgcolor: active ? t.accent : (appTheme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.03)'),
                    transform: 'scale(1.05)'
                }
            }}
        >
            <Sun size={size} color={active ? '#fff' : t.textMuted} />
        </Box>
    );
};

export default BrightnessButton;
