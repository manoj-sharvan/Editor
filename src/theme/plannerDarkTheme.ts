import { createTheme } from '@mui/material/styles';

const plannerDarkTheme = createTheme({
    palette: {
        mode: 'dark',
        primary: {
            main: '#00e5ff',
            light: 'rgba(0, 229, 255, 0.2)',
            dark: '#00bcd4',
            contrastText: '#080e18',
        },
        secondary: {
            main: '#00bcd4',
            light: 'rgba(0, 188, 212, 0.15)',
            dark: '#0097a7',
            contrastText: '#ffffff',
        },
        background: {
            default: '#080e18',
            paper: '#0e1621',
        },
        text: {
            primary: '#dde6f0',
            secondary: '#8da0b2',
            disabled: '#4a607a',
        },
        error: {
            main: '#f44336',
        },
        warning: {
            main: '#ff9800',
        },
        info: {
            main: '#00e5ff',
        },
        success: {
            main: '#4caf50',
        },
        divider: 'rgba(0, 229, 255, 0.1)',
        action: {
            hover: 'rgba(0, 229, 255, 0.07)',
            selected: 'rgba(0, 229, 255, 0.12)',
        },
        // Custom tokens
        canvas: {
            background: '#080e18',
            grid: 'rgba(0, 229, 255, 0.08)',
            selection: '#00e5ff',
            wall: '#b0c4d8',
            room: 'rgba(0, 229, 255, 0.06)',
        },
        toolbar: {
            background: '#0e1621',
            active: '#00e5ff',
            hover: 'rgba(0, 229, 255, 0.07)',
        },
    },
    shape: {
        borderRadius: 12,
    },
    typography: {
        fontFamily: 'Nunito',
        fontWeightRegular: 400,
        fontWeightMedium: 600,
        fontWeightBold: 700,
        h6: { fontWeight: 700, fontSize: '1rem', lineHeight: 1.5 },
        subtitle1: { fontWeight: 600, fontSize: '1rem', lineHeight: 1.5 },
        subtitle2: { fontWeight: 600, fontSize: '0.875rem', lineHeight: 1.5 },
        body1: { fontSize: '0.95rem', lineHeight: 1.6 },
        body2: { fontSize: '0.875rem', lineHeight: 1.6 },
        button: {
            textTransform: 'none',
            fontWeight: 600,
            fontSize: '0.9375rem',
            letterSpacing: '0.02em',
        },
        caption: { fontSize: '0.75rem', lineHeight: 1.6 },
    },
    components: {
        MuiCssBaseline: {
            styleOverrides: {
                body: {
                    scrollbarColor: 'rgba(0, 229, 255, 0.2) transparent',
                },
            },
        },
        MuiPaper: {
            styleOverrides: {
                root: {
                    backgroundImage: 'none',
                    backgroundColor: '#0e1621',
                    border: '1px solid rgba(0, 229, 255, 0.1)',
                },
            },
        },
        MuiButton: {
            styleOverrides: {
                root: {
                    borderRadius: 8,
                    padding: '8px 16px',
                },
            },
        },
    },
});

export default plannerDarkTheme;
