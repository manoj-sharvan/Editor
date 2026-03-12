import { createTheme } from '@mui/material/styles';

declare module '@mui/material/styles' {
  interface Palette {
    canvas: {
      background: string;
      grid: string;
      selection: string;
      wall: string;
      room: string;
    };
    toolbar: {
      background: string;
      active: string;
      hover: string;
    };
  }

  interface PaletteOptions {
    canvas?: {
      background?: string;
      grid?: string;
      selection?: string;
      wall?: string;
      room?: string;
    };
    toolbar?: {
      background?: string;
      active?: string;
      hover?: string;
    };
  }
}

const plannerTheme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#29B0A1',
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
      default: '#f7f9fc',
      paper: '#ffffff',
    },
    text: {
      primary: '#1c1c1c',
      secondary: '#3D3D3D',
      disabled: '#959494',
    },
    error: {
      main: '#FF3B30',
    },
    warning: {
      main: '#FF9500',
    },
    info: {
      main: '#007AFF',
    },
    success: {
      main: '#34C759',
    },
    divider: 'rgba(0, 0, 0, 0.12)',
    // Custom colors for Planner 5D
    canvas: {
      background: '#ffffff',
      grid: '#e0e0e0',
      selection: '#0066ff',
      wall: '#333333',
      room: 'rgba(41, 176, 161, 0.1)',
    },
    toolbar: {
      background: '#f5f5f5',
      active: '#29B0A1',
      hover: 'rgba(41, 176, 161, 0.08)',
    }
  },
  shape: {
    borderRadius: 12,
  },
  typography: {
    fontFamily: 'Nunito',
    fontWeightRegular: 400,
    fontWeightMedium: 600,
    fontWeightBold: 700,
    h1: { fontWeight: 800, fontSize: '2.5rem', lineHeight: 1.2 },
    h2: { fontWeight: 700, fontSize: '2rem', lineHeight: 1.3 },
    h3: { fontWeight: 700, fontSize: '1.75rem', lineHeight: 1.3 },
    h4: { fontWeight: 700, fontSize: '1.5rem', lineHeight: 1.4 },
    h5: { fontWeight: 700, fontSize: '1.25rem', lineHeight: 1.4 },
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
    overline: {
      fontSize: '0.75rem',
      fontWeight: 600,
      lineHeight: 1.6,
      textTransform: 'uppercase',
      letterSpacing: '0.05em',
    },
  },
  // ... existing code ...
  components: {
    MuiCssBaseline: {
      styleOverrides: () => `
        @font-face {
          font-family: 'Nunito';
          src: url('/fonts/Nunito/Nunito-Light.ttf') format('truetype');
          font-weight: 300;
          font-style: normal;
          font-display: swap;
        }
        @font-face {
          font-family: 'Nunito';
          src: url('/fonts/Nunito/Nunito-LightItalic.ttf') format('truetype');
          font-weight: 300;
          font-style: italic;
          font-display: swap;
        }
        @font-face {
          font-family: 'Nunito';
          src: url('/fonts/Nunito/Nunito-Regular.ttf') format('truetype');
          font-weight: 400;
          font-style: normal;
          font-display: swap;
        }
        @font-face {
          font-family: 'Nunito';
          src: url('/fonts/Nunito/Nunito-Italic.ttf') format('truetype');
          font-weight: 400;
          font-style: italic;
          font-display: swap;
        }
        @font-face {
          font-family: 'Nunito';
          src: url('/fonts/Nunito/Nunito-Medium.ttf') format('truetype');
          font-weight: 500;
          font-style: normal;
          font-display: swap;
        }
        @font-face {
          font-family: 'Nunito';
          src: url('/fonts/Nunito/Nunito-SemiBold.ttf') format('truetype');
          font-weight: 600;
          font-style: normal;
          font-display: swap;
        }
        @font-face {
          font-family: 'Nunito';
          src: url('/fonts/Nunito/Nunito-Bold.ttf') format('truetype');
          font-weight: 700;
          font-style: normal;
          font-display: swap;
        }
        @font-face {
          font-family: 'Nunito';
          src: url('/fonts/Nunito/Nunito-ExtraBold.ttf') format('truetype');
          font-weight: 800;
          font-style: normal;
          font-display: swap;
        }
        @font-face {
          font-family: 'Nunito';
          src: url('/fonts/Nunito/Nunito-Black.ttf') format('truetype');
          font-weight: 900;
          font-style: normal;
          font-display: swap;
        }
        
        html {
          scrollBehavior: "smooth",
        }
        body {
          font-family: 'Nunito';
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
        }
        * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }
        a {
          color: inherit;
          text-decoration: none;
        }
        
        /* Canvas specific styles */
        .planner-canvas {
          cursor: crosshair;
          user-select: none;
          touch-action: none;
        }
        
        .planner-canvas.idle {
          cursor: default;
        }
        
        .planner-canvas.moving {
          cursor: move;
        }
        
        /* 3D Scene styles */
        .planner-3d-scene {
          width: 100%;
          height: 100%;
          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
        }
      `,
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          padding: '8px 16px',
        },
        outlined: {
          borderWidth: 2,
          '&:hover': {
            borderWidth: 2,
          },
        },
        sizeSmall: {
          padding: '4px 12px',
          fontSize: '0.8125rem',
        },
        sizeLarge: {
          padding: '10px 22px',
          fontSize: '1rem',
        },
      },
    },
    MuiTextField: {
      defaultProps: {
        variant: 'outlined',
        size: 'small',
      },
    },
    MuiInputBase: {
      styleOverrides: {
        root: {
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
            borderWidth: '1px',
          },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 8,
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          boxShadow: '0px 2px 8px rgba(0, 0, 0, 0.1)',
          transition: 'box-shadow 0.3s ease, transform 0.3s ease',
          '&:hover': {
            boxShadow: '0px 4px 12px rgba(0, 0, 0, 0.15)',
            transform: 'translateY(-2px)',
          },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          borderRadius: '12px 0 0 12px',
        },
      },
    },
    MuiAccordion: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          '&:before': {
            display: 'none',
          },
        },
      },
    },
    // Custom component overrides for Planner 5D
    MuiToolbar: {
      styleOverrides: {
        root: {
          backgroundColor: '#f5f5f5',
          borderRadius: 8,
          padding: '8px 12px',
        },
      },
    },
  },
});

export default plannerTheme;