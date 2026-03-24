import React from 'react';
import { Box } from '@mui/material';

export const InnerSectionLoader: React.FC = () => {
    return (
        <Box 
            sx={{ 
                display: 'flex', 
                flexGrow: 1, 
                alignItems: 'center', 
                justifyContent: 'center',
                width: '100%',
                height: '100%',
                minHeight: '100px'
            }}
        >
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 32,
                    height: 32,
                    borderRadius: '8px',
                    background: 'linear-gradient(135deg, #1E8F82 0%, #178072 100%)',
                    color: '#fff',
                    animation: 'pulseLoader 1.5s infinite ease-in-out',
                    '@keyframes pulseLoader': {
                        '0%': {
                            transform: 'scale(0.8)',
                            opacity: 0.5,
                            boxShadow: '0 0 0 rgba(30, 143, 130, 0.4)'
                        },
                        '50%': {
                            transform: 'scale(1.2)',
                            opacity: 1,
                            boxShadow: '0 0 15px rgba(30, 143, 130, 0.6)'
                        },
                        '100%': {
                            transform: 'scale(0.8)',
                            opacity: 0.5,
                            boxShadow: '0 0 0 rgba(30, 143, 130, 0.4)'
                        }
                    }
                }}
            >
                <span style={{ fontWeight: 800, fontSize: '18px', userSelect: 'none' }}>Z</span>
            </Box>
        </Box>
    );
};
