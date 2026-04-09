import React from 'react';
import { Box } from '@mui/material';
import { useUIStore } from '../../../../store/uiStore';
import { lt, dk } from '../../right-panel/theme';

interface TemperatureSwatchProps {
    color: string;
    active: boolean;
    onClick: () => void;
}

const TemperatureSwatch: React.FC<TemperatureSwatchProps> = ({ color, active, onClick }) => {
    const appTheme = useUIStore((s: any) => s.theme);
    const t = appTheme === 'dark' ? dk : lt;

    return (
        <Box
            onClick={onClick}
            sx={{
                width: 32,
                height: 32,
                borderRadius: '8px',
                bgcolor: color,
                cursor: 'pointer',
                border: active ? `2px solid ${t.accent}` : '2px solid transparent',
                boxShadow: active ? `0 0 8px ${color}` : 'none',
                transition: 'all 0.2s',
                '&:hover': {
                    transform: 'scale(1.1)',
                }
            }}
        />
    );
};

export default TemperatureSwatch;
