import React from 'react';
import {
    IconButton,
    Typography,
    Box,
    Dialog,
    DialogContent,
    useTheme,
    Fade,
    useMediaQuery,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import OpenWithIcon from '@mui/icons-material/OpenWith';
import SwapVertIcon from '@mui/icons-material/SwapVert';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';

interface ShortcutsModalProps {
    open: boolean;
    onClose: () => void;
}

const MouseIcon = ({ active = 'none', sx, primaryColor }: { active?: 'left' | 'wheel' | 'none'; sx?: any; primaryColor?: string }) => (
    <Box
        component="svg"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        sx={{ width: 24, height: 24, ...sx, color: '#333' }}
    >
        <rect
            x="7"
            y="3"
            width="10"
            height="18"
            rx="5"
            stroke="currentColor"
            strokeWidth="1.5"
        />
        <path d="M12 3V10" stroke="currentColor" strokeWidth="1.5" />
        <path d="M7 10H17" stroke="currentColor" strokeWidth="1.5" />
        {active === 'left' && (
            <path
                d="M7 8C7 5.23858 9.23858 3 12 3V10H7V8Z"
                fill={primaryColor || '#00FFE3'}
                fillOpacity="0.3"
                stroke={primaryColor || '#00FFE3'}
                strokeWidth="1"
            />
        )}
        {active === 'wheel' && (
            <rect x="11" y="5" width="2" height="4" rx="1" fill={primaryColor || '#00FFE3'} stroke="none" />
        )}
    </Box>
);

const KeyCap = ({ children, sx }: { children: React.ReactNode; sx?: any }) => (
    <Box
        sx={{
            minWidth: 32,
            height: 32,
            px: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '6px',
            border: '1px solid #e0e0e0',
            bgcolor: '#fff',
            fontSize: '12px',
            fontWeight: 700,
            color: '#666',
            boxShadow: '0 1px 0 rgba(0,0,0,0.1)',
            ...sx
        }}
    >
        {children}
    </Box>
);

const WASDLayout = () => (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 30px)', gap: '4px', justifyItems: 'center' }}>
        <Box sx={{ gridColumn: 2 }}><KeyCap sx={{ minWidth: 26, height: 26, fontSize: '10px' }}>W</KeyCap></Box>
        <Box sx={{ gridRow: 2 }}><KeyCap sx={{ minWidth: 26, height: 26, fontSize: '10px' }}>A</KeyCap></Box>
        <Box sx={{ gridRow: 2 }}><KeyCap sx={{ minWidth: 26, height: 26, fontSize: '10px' }}>S</KeyCap></Box>
        <Box sx={{ gridRow: 2 }}><KeyCap sx={{ minWidth: 26, height: 26, fontSize: '10px' }}>D</KeyCap></Box>
    </Box>
);

const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }: ShortcutsModalProps) => {
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
    const primaryColor = theme.palette.primary.main;

    const [os, setOs] = React.useState<'windows' | 'mac'>('windows');

    const shortcutSections = [
        {
            title: 'General',
            items: [
                {
                    label: 'Undo',
                    keys: [<KeyCap key="undo">{os === 'windows' ? 'Ctrl' : 'Cmd'} + Z</KeyCap>],
                },
                {
                    label: 'Redo',
                    keys: [<KeyCap key="redo">{os === 'windows' ? 'Ctrl + Y' : 'Cmd + Shift + Z'}</KeyCap>],
                },
                {
                    label: 'Save',
                    keys: [<KeyCap key="save">{os === 'windows' ? 'Ctrl' : 'Cmd'} + S</KeyCap>],
                },
                {
                    label: 'Delete',
                    keys: [<KeyCap key="delete">{os === 'windows' ? 'Del' : 'Backspace'}</KeyCap>],
                }
            ]
        },
        {
            title: '3D Navigation',
            items: [
                {
                    label: 'Rotate',
                    keys: [
                        <KeyCap key="rotate-mouse"><MouseIcon active="left" primaryColor={primaryColor} /></KeyCap>,
                        <KeyCap key="rotate-icon"><OpenWithIcon sx={{ fontSize: 18 }} /></KeyCap>
                    ],
                },
                {
                    label: 'Moving',
                    keys: [<WASDLayout key="wasd" />],
                },
                {
                    label: 'Zoom',
                    keys: [
                        <KeyCap key="zoom-mouse"><MouseIcon active="wheel" primaryColor={primaryColor} /></KeyCap>,
                        <KeyCap key="zoom-icon"><SwapVertIcon sx={{ fontSize: 18 }} /></KeyCap>
                    ],
                },
                {
                    label: 'Elevation',
                    keys: [
                        <KeyCap key="elevation-shift" sx={{ px: 1.5, gap: 0.5 }}>
                            <ArrowUpwardIcon sx={{ fontSize: 14 }} /> SHIFT
                        </KeyCap>,
                        <KeyCap key="elevation-minus" sx={{ minWidth: 32 }}>—</KeyCap>,
                        <KeyCap key="elevation-plus" sx={{ minWidth: 32 }}>+</KeyCap>
                    ],
                },
            ],
        },
        {
            title: '2D Navigation',
            items: [
                {
                    label: 'Moving',
                    keys: [
                        <KeyCap key="2d-moving-mouse"><MouseIcon active="left" primaryColor={primaryColor} /></KeyCap>,
                        <KeyCap key="2d-moving-icon"><OpenWithIcon sx={{ fontSize: 18 }} /></KeyCap>
                    ],
                },
                {
                    label: 'Zoom',
                    keys: [
                        <KeyCap key="2d-zoom-mouse"><MouseIcon active="wheel" primaryColor={primaryColor} /></KeyCap>,
                        <KeyCap key="2d-zoom-icon"><SwapVertIcon sx={{ fontSize: 18 }} /></KeyCap>
                    ],
                },
            ],
        },
    ];

    return (
        <Dialog
            open={open}
            onClose={onClose}
            TransitionComponent={Fade}
            maxWidth="sm"
            fullWidth
            TransitionProps={{ timeout: 400 }}
            hideBackdrop={false} // Keep backdrop for focus, or set to true if they want to interact
            PaperProps={{
                sx: {
                    borderRadius: isMobile ? '20px 20px 0 0' : '24px',
                    margin: isMobile ? '0' : '0 0 20px 0', // Bottom margin for desktop
                    maxHeight: isMobile ? '90vh' : 'calc(100vh - 40px)',
                    width: isMobile ? '100%' : '400px',
                    boxShadow: '0px 12px 48px rgba(0, 0, 0, 0.2)',
                    border: '1px solid rgba(0,0,0,0.08)',
                    backgroundImage: 'none',
                    overflow: 'hidden',
                }
            }}
            sx={{
                zIndex: 4000,
                '& .MuiDialog-container': {
                    justifyContent: isMobile ? 'center' : 'flex-start',
                    alignItems: isMobile ? 'flex-end' : 'flex-end',
                    paddingLeft: isMobile ? 0 : '100px', // Clear the toolbar
                    paddingBottom: isMobile ? 0 : '20px',
                }
            }}
        >
            {/* Header */}
            <Box sx={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'flex-start', 
                pt: isMobile ? 2.5 : 3.5, 
                px: isMobile ? 2.5 : 3.5, 
                pb: 1,
                borderBottom: '1px solid rgba(0,0,0,0.04)'
            }}>
                <Box>
                    <Typography variant="h5" sx={{ fontWeight: 800, color: '#222', lineHeight: 1.2, fontSize: isMobile ? '1.25rem' : '1.5rem' }}>
                        Shortcuts
                    </Typography>
                    <Typography sx={{ color: '#666', fontSize: isMobile ? '12px' : '14px', mt: 0.5 }}>
                        Keyboard and mouse navigation
                    </Typography>
                </Box>
                
                <Box sx={{ display: 'flex', alignItems: 'center', gap: isMobile ? 1 : 2 }}>
                    <Box
                        sx={{
                            display: 'flex',
                            bgcolor: '#f5f5f5',
                            borderRadius: '10px',
                            p: 0.6,
                            border: '1px solid #e0e0e0',
                        }}
                    >
                        <Box
                            onClick={() => setOs('windows')}
                            sx={{
                                px: isMobile ? 1.2 : 1.8,
                                py: 0.6,
                                borderRadius: '7px',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                bgcolor: os === 'windows' ? '#fff' : 'transparent',
                                color: os === 'windows' ? primaryColor : '#666',
                                boxShadow: os === 'windows' ? '0 2px 6px rgba(0,0,0,0.1)' : 'none',
                                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                                '&:hover': {
                                    color: os === 'windows' ? primaryColor : '#333',
                                }
                            }}
                        >
                            Win
                        </Box>
                        <Box
                            onClick={() => setOs('mac')}
                            sx={{
                                px: isMobile ? 1.2 : 1.8,
                                py: 0.6,
                                borderRadius: '7px',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                bgcolor: os === 'mac' ? '#fff' : 'transparent',
                                color: os === 'mac' ? primaryColor : '#666',
                                boxShadow: os === 'mac' ? '0 2px 6px rgba(0,0,0,0.1)' : 'none',
                                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                                '&:hover': {
                                    color: os === 'mac' ? primaryColor : '#333',
                                }
                            }}
                        >
                            Mac
                        </Box>
                    </Box>
                    <IconButton onClick={onClose} size="small" sx={{ color: '#333', bgcolor: 'rgba(0,0,0,0.03)', '&:hover': { bgcolor: 'rgba(0,0,0,0.08)' } }}>
                        <CloseIcon fontSize="small" />
                    </IconButton>
                </Box>
            </Box>

            {/* Content */}
            <DialogContent sx={{
                p: isMobile ? 2.5 : 3.5,
                pt: 1,
                '&::-webkit-scrollbar': { width: '6px' },
                '&::-webkit-scrollbar-thumb': { bgcolor: '#ddd', borderRadius: '3px' }
            }}>
                {shortcutSections.map((section, sectionIndex) => (
                    <Box key={sectionIndex} sx={{ mt: 1 }}>
                        <Typography
                            sx={{
                                color: '#aaa',
                                fontWeight: 800,
                                fontSize: '11px',
                                letterSpacing: '0.05em',
                                textTransform: 'uppercase',
                                mb: 2,
                                mt: sectionIndex === 0 ? 1 : 4,
                                borderBottom: '1px solid #f0f0f0',
                                pb: 1
                            }}
                        >
                            {section.title}
                        </Typography>

                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 2 : 2.5 }}>
                            {section.items.map((item, itemIndex) => (
                                <Box
                                    key={itemIndex}
                                    sx={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        flexWrap: 'wrap',
                                        gap: 1
                                    }}
                                >
                                    <Typography
                                        sx={{
                                            fontWeight: 700,
                                            color: '#333',
                                            fontSize: isMobile ? '14px' : '15px',
                                            flex: 1
                                        }}
                                    >
                                        {item.label}
                                    </Typography>

                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, justifyContent: 'flex-end' }}>
                                        {item.keys.map((key, keyIndex) => (
                                            <React.Fragment key={keyIndex}>
                                                {key}
                                            </React.Fragment>
                                        ))}

                                        <Box
                                            sx={{
                                                width: isMobile ? 24 : 28,
                                                height: isMobile ? 24 : 28,
                                                borderRadius: '50%',
                                                bgcolor: (theme) => `${theme.palette.primary.main}15`,
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                color: primaryColor,
                                                ml: 0.5
                                            }}
                                        >
                                            <PlayArrowIcon sx={{ fontSize: isMobile ? 14 : 16 }} />
                                        </Box>
                                    </Box>
                                </Box>
                            ))}
                        </Box>
                    </Box>
                ))}
            </DialogContent>
        </Dialog>
    );
};

export default ShortcutsModal;
