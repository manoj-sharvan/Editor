import React from 'react';
import { Box, Typography } from '@mui/material';

export interface FullScreenLoaderProps {
    subLabel?: string;
}

export const FullScreenLoader: React.FC<FullScreenLoaderProps> = ({ subLabel = 'Loading...' }) => {
    return (
        <Box 
            sx={{ 
                position: 'fixed',
                top: 0,
                left: 0,
                width: '100vw',
                height: '100vh',
                display: 'flex', 
                flexDirection: 'column',
                alignItems: 'center', 
                justifyContent: 'center',
                background: '#0f172a', // Deep slate background for a modern/futuristic feel
                zIndex: 9999,
                fontFamily: 'Inter, sans-serif'
            }}
        >
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 72,
                    height: 72,
                    borderRadius: '16px',
                    background: 'linear-gradient(135deg, #1E8F82 0%, #178072 100%)',
                    color: '#fff',
                    animation: 'pulseLoaderFullScreen 1.5s infinite ease-in-out',
                    marginBottom: 4,
                    boxShadow: '0 8px 32px rgba(30, 143, 130, 0.3)',
                    '@keyframes pulseLoaderFullScreen': {
                        '0%': {
                            transform: 'scale(0.8)',
                            opacity: 0.7,
                            boxShadow: '0 0 0 rgba(30, 143, 130, 0.4)'
                        },
                        '50%': {
                            transform: 'scale(1.15)',
                            opacity: 1,
                            boxShadow: '0 0 35px rgba(30, 143, 130, 0.9)'
                        },
                        '100%': {
                            transform: 'scale(0.8)',
                            opacity: 0.7,
                            boxShadow: '0 0 0 rgba(30, 143, 130, 0.4)'
                        }
                    }
                }}
            >
                <span style={{ fontWeight: 900, fontSize: '36px', userSelect: 'none', letterSpacing: '-1px' }}>Z</span>
            </Box>
            
            <Typography 
                variant="h6" 
                sx={{ 
                    color: '#F8FAFC', 
                    fontWeight: 700, 
                    letterSpacing: '0.5px',
                    marginBottom: 1
                }}
            >
                Zlendo Editor
            </Typography>
            
            <Typography 
                variant="body2" 
                sx={{ 
                    color: '#94A3B8', 
                    fontWeight: 500,
                    animation: 'fadeInOut 2s infinite ease-in-out'
                }}
            >
                {subLabel}
            </Typography>
            
            <style>
                {`
                    @keyframes fadeInOut {
                        0%, 100% { opacity: 0.5; }
                        50% { opacity: 1; }
                    }
                `}
            </style>
        </Box>
    );
};
