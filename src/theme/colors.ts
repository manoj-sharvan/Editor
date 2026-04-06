import type { PaletteOptions } from '@mui/material/styles';

export const colors: PaletteOptions = {
    mode: 'light',
    primary: {
        main: '#29B0A1', // Light theme target Teal
        light: '#C8EEEA',
        dark: '#1E8C7F',
        contrastText: '#FFFFFF',
    },
    secondary: {
        main: '#90e0ef',
        light: '#CAF0F8',
        dark: '#48CAE4',
        contrastText: '#1c1c1c',
    },
    background: {
        default: '#f8fafc', // Light theme background
        paper: '#ffffff',
    },
    text: {
        primary: '#1c1c1c',
        secondary: '#3D3D3D',
        disabled: '#959494',
    },
    error: { main: '#FF3B30' },
    warning: { main: '#FF9500' },
    info: { main: '#007AFF' },
    success: { main: '#34C759' },
    divider: 'rgba(0, 0, 0, 0.08)',
    canvas: {
        background: '#f0f0f0',
        grid: '#ffffff', // White grid lines to match 3D view
        selection: '#29B0A1', // Teal selection
        wall: '#333333',
        room: 'rgba(41, 176, 161, 0.1)',
    },
    toolbar: {
        background: '#ffffff',
        active: '#29B0A1', // Teal active state
        hover: 'rgba(41, 176, 161, 0.08)',
    }
};
