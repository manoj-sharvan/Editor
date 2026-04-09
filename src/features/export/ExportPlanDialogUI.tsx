import React from 'react';
import {
    Box, Typography, IconButton, Button, Tooltip, Menu, MenuItem, ListItemText, CircularProgress, Paper, TextField, Popover, Checkbox, FormControlLabel, Stack, useTheme,
    Dialog, Radio, alpha, styled
} from '@mui/material';
import {
    GridView as GalleryIcon,
    KeyboardArrowDown as ArrowDownIcon,
    Download as DownloadIcon,
    ZoomIn as ZoomInIcon,
    ZoomOut as ZoomOutIcon,
    RestartAlt as ResetIcon,
    Close as CloseIcon,
    Save as SaveIcon,
    VisibilityOutlined as VisibilityIcon,
    Home as HomeIcon,
    ArrowBack as BackIcon,
    ChevronLeft as ChevronLeftIcon,
    ChevronRight as ChevronRightIcon,
    Settings as SettingsIcon,
    StackedLineChart as AreaIcon,
    Straighten as DimensionIcon
} from '@mui/icons-material';
import { Save as LucideSave } from 'lucide-react';
import type { LengthUnit, AreaUnitKey, AreaDimVisibilityMode, StyleConfig } from './renderUtils';

interface ToolbarProps {
    onSettingsOpen: () => void;
    isExporting: boolean;
    downloadAnchorEl: any;
    setDownloadAnchorEl: (el: any) => void;
    imageMenuAnchorEl: any;
    setImageMenuAnchorEl: (el: any) => void;
    pdfMenuAnchorEl: any;
    setPdfMenuAnchorEl: (el: any) => void;
    handleDownload: (format: any) => void;
    handlePdfDownload: (size: any) => void;
    onSaveClick: () => void;
    onGalleryClick: () => void;
    onClose: () => void;
}
interface CanvasProps {
    onWheel: (e: any) => void;
    onMouseDown: (e: any) => void;
    onMouseMove: (e: any) => void;
    onMouseUp: () => void;
    isDragging: boolean;
    background: string;
    selectedStyle: string;
    pan: { x: number; y: number };
    zoom: number;
    previewSvg: string | null;
    handleZoomOut: () => void;
    handleZoomIn: () => void;
    handleReset: () => void;
    activeLayer: any;
    projectLayers: Record<string, any>;
    selectedLayerId: string;
    setSelectedLayerId: (id: string) => void;
    layerAnchorEl: any;
    setLayerAnchorEl: (el: any) => void;
    showDoors: boolean;
    setShowDoors: (v: any) => void;
    showFurniture: boolean;
    setShowFurniture: (v: any) => void;
    showDimensions: boolean;
    setShowDimensions: (v: any) => void;
    visibilityAnchorEl: any;
    setVisibilityAnchorEl: (el: any) => void;
    totalArea: string;
}
interface SidebarProps {
    STYLES: StyleConfig[];
    selectedStyle: string;
    setSelectedStyle: (s: any) => void;
    isOpen: boolean;
    onToggle: () => void;
}
export const LENGTH_UNITS: { value: LengthUnit; label: string }[] = [
    { value: 'cm', label: 'Centimeters' },
    { value: 'm', label: 'Meters' },
    { value: 'mm', label: 'Millimeters' },
    { value: 'ft', label: 'Feet' },
    { value: 'inch', label: 'Inches' },
];
// Theme colors now supplied dynamically via MUI useTheme
export function StyleThumbnail({ style }: { style: StyleConfig }) {
    const isColored = style.areaFill === 'colored';
    const isHatched = typeof style.wallFill === 'string' && style.wallFill.includes('url');
    return renderStyleThumbnail({ style, isColored, isHatched });
}
export const GeneratorSidebar: React.FC<SidebarProps> = (props) => {
    const theme = useTheme();
    return renderGeneratorSidebar({ ...props, theme });
};

export const HoleStylePanel: React.FC<{
    hole: any;
    onClose: () => void;
    onStyleChange: (style: string) => void;
}> = (props) => {
    const { hole } = props;
    if (!hole) return null;
    const isWindow = (hole.type?.toLowerCase().includes('window') || hole.name?.toLowerCase().includes('window'));
    const styles = isWindow ? ['Casement Window', 'Fixed Window', 'Sliding Window', 'Double-Hung', 'Awning Window', 'Bay Window'] : ['Single Door', 'Double Door', 'Sliding Door', 'French Door', 'Bifold Door', 'Pocket Door', 'Opening'];
    const currentName = hole.name || (isWindow ? 'Window' : 'Door');
    const theme = useTheme();
    return renderHoleStylePanel({ ...props, isWindow, styles, currentName, theme });
};

export const GeneratorToolbar: React.FC<ToolbarProps> = (props) => {
    const theme = useTheme();
    return renderGeneratorToolbar({ ...props, theme });
};

const SettingCard = styled(Paper, {
    shouldForwardProp: (prop) => prop !== 'active'
})<{ active?: boolean }>(({ theme, active }) => ({
    padding: theme.spacing(1),
    borderRadius: 12,
    border: `1.5px solid ${active ? theme.palette.primary.main : theme.palette.divider}`,
    backgroundColor: active ? alpha(theme.palette.primary.main, 0.05) : theme.palette.background.paper,
    transition: 'all 0.2s ease-in-out',
    cursor: 'pointer',
    '&:hover': {
        borderColor: active ? theme.palette.primary.main : alpha(theme.palette.primary.main, 0.4),
        boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
    },
}));
export const GeneratorSettingsDialog: React.FC<{
    open: boolean;
    onClose: () => void;
    lengthUnit: LengthUnit;
    setLengthUnit: (u: LengthUnit) => void;
    setAreaUnit: (u: AreaUnitKey) => void;
    dimVisibilityMode: AreaDimVisibilityMode;
    setDimVisibilityMode: (m: AreaDimVisibilityMode) => void;
}> = ({ open, onClose, lengthUnit, setLengthUnit, setAreaUnit, dimVisibilityMode, setDimVisibilityMode }) => {
    const theme = useTheme();
    const TEAL = theme.palette.primary.main;
    const TEAL_DARK = theme.palette.primary.dark;

    const handleLengthUnitChange = (u: LengthUnit) => {
        setLengthUnit(u);
        // Automatically set corresponding area unit
        if (['ft', 'inch'].includes(u)) {
            setAreaUnit('ft2');
        } else {
            setAreaUnit('m2');
        }
    };
    return (
        <Dialog
            open={open}
            onClose={onClose}
            sx={{ zIndex: 11000, '& .MuiDialog-paper': { maxWidth: '440px', width: '100%' } }} // Reduced width to 440px
            PaperProps={{ sx: { borderRadius: '24px', overflow: 'hidden' } }}
        >
            <Box sx={{ p: 3 }}>
                {/* Header */}
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                    <Typography variant="h6" sx={{ fontWeight: 800, fontSize: '1.15rem', letterSpacing: '-0.5px', color: theme.palette.text.primary }}>
                        General Preferences
                    </Typography>
                    <IconButton onClick={onClose} size="small" sx={{ borderRadius: '10px', bgcolor: theme.palette.grey[100] }}>
                        <CloseIcon sx={{ fontSize: 18, color: theme.palette.text.secondary }} />
                    </IconButton>
                </Box>
                <Typography variant="body2" sx={{ color: theme.palette.text.secondary, mb: 3 }}>
                    Configure your workspace unit and editor appearance.
                </Typography>

                {/* Length Unit System */}
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: theme.palette.text.primary, textTransform: 'uppercase', fontSize: '0.75rem', mb: 1.5, letterSpacing: '0.5px' }}>
                    UNIT SYSTEM
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1.5, mb: 4 }}>
                    {LENGTH_UNITS.map((item) => (
                        <SettingCard
                            key={item.value}
                            elevation={0}
                            active={lengthUnit === item.value}
                            onClick={() => handleLengthUnitChange(item.value)}
                        >
                            <Box sx={{ display: 'flex', alignItems: 'center' }}>
                                <Radio checked={lengthUnit === item.value} size="small" color="primary" sx={{ p: 0.2, color: lengthUnit === item.value ? TEAL : theme.palette.grey[300], '&.Mui-checked': { color: TEAL } }} />
                                <Box sx={{ ml: 1 }}>
                                    <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: lengthUnit === item.value ? TEAL : theme.palette.text.primary }}>{item.label}</Typography>
                                    <Typography variant="caption" sx={{ color: theme.palette.text.secondary, fontSize: '0.68rem', display: 'block', mt: -0.2 }}>
                                        {item.value === 'mm' ? 'High precision' : (item.value === 'ft' ? 'Imperial sys' : 'Standard unit')}
                                    </Typography>
                                </Box>
                            </Box>
                        </SettingCard>
                    ))}
                </Box>
                {/* Area Dimension Visibility */}
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: theme.palette.text.primary, textTransform: 'uppercase', fontSize: '0.75rem', mb: 1.5, letterSpacing: '0.5px' }}>
                    AREA DIMENSION VISIBILITY
                </Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mb: 4 }}>
                    <SettingCard
                        elevation={0}
                        active={dimVisibilityMode === 'area'}
                        onClick={() => setDimVisibilityMode('area')}
                    >
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center' }}>
                                <Box sx={{ p: 1, borderRadius: '8px', bgcolor: dimVisibilityMode === 'area' ? alpha(TEAL, 0.1) : theme.palette.grey[100], mr: 1.5, display: 'flex' }}>
                                    <AreaIcon sx={{ fontSize: 18, color: dimVisibilityMode === 'area' ? TEAL : theme.palette.text.secondary }} />
                                </Box>
                                <Typography sx={{ fontSize: '0.85rem', fontWeight: 700, color: dimVisibilityMode === 'area' ? TEAL : theme.palette.text.primary }}>Area Dimension</Typography>
                            </Box>
                            <Radio checked={dimVisibilityMode === 'area'} size="small" color="primary" sx={{ p: 0.2, color: dimVisibilityMode === 'area' ? TEAL : theme.palette.grey[300] }} />
                        </Box>
                    </SettingCard>

                    <SettingCard
                        elevation={0}
                        active={dimVisibilityMode === 'l_x_w'}
                        onClick={() => setDimVisibilityMode('l_x_w')}
                    >
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center' }}>
                                <Box sx={{ p: 1, borderRadius: '8px', bgcolor: dimVisibilityMode === 'l_x_w' ? alpha(TEAL, 0.1) : theme.palette.grey[100], mr: 1.5, display: 'flex' }}>
                                    <DimensionIcon sx={{ fontSize: 18, color: dimVisibilityMode === 'l_x_w' ? TEAL : theme.palette.text.secondary }} />
                                </Box>
                                <Typography sx={{ fontSize: '0.85rem', fontWeight: 700, color: dimVisibilityMode === 'l_x_w' ? TEAL : theme.palette.text.primary }}>Length x width dimension</Typography>
                            </Box>
                            <Radio checked={dimVisibilityMode === 'l_x_w'} size="small" color="primary" sx={{ p: 0.2, color: dimVisibilityMode === 'l_x_w' ? TEAL : theme.palette.grey[300] }} />
                        </Box>
                    </SettingCard>
                </Box>
                <Button
                    fullWidth
                    variant="contained"
                    onClick={onClose}
                    sx={{
                        bgcolor: TEAL,
                        color: theme.palette.primary.contrastText,
                        borderRadius: '12px',
                        py: 1.4,
                        fontWeight: 700,
                        textTransform: 'none',
                        boxShadow: 'none',
                        '&:hover': { bgcolor: TEAL_DARK, boxShadow: 'none' }
                    }}
                >
                    Done
                </Button>
            </Box>
        </Dialog>
    );
};

export const GeneratorCanvas: React.FC<CanvasProps> = (props) => {
    const theme = useTheme();
    return renderGeneratorCanvas({ ...props, theme });
};
export const SavePlanDialog: React.FC<{
    open: boolean;
    onClose: () => void;
    onSave: () => void;
    planName: string;
    setPlanName: (v: string) => void;
}> = ({ open, onClose, onSave, planName, setPlanName }) => {
    const theme = useTheme();
    const TEAL = theme.palette.primary.main;
    const TEAL_DARK = theme.palette.primary.dark;
    return (
        <Paper elevation={0} sx={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: 440, borderRadius: '24px', overflow: 'hidden', zIndex: 11000, boxShadow: '0 12px 40px rgba(0,0,0,0.15)', display: open ? 'block' : 'none', bgcolor: theme.palette.background.paper }}>
            <Box sx={{ p: 4 }}>
                <Typography variant="h6" sx={{ fontWeight: 800, fontSize: '1.25rem', mb: 4, letterSpacing: '-0.5px', color: theme.palette.text.primary }}>Save Floor Plan</Typography>

                <TextField
                    fullWidth
                    label="Plan Name"
                    placeholder="e.g. Modern Floorplan"
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    variant="outlined"
                    autoFocus
                    sx={{
                        mb: 4,
                        '& .MuiOutlinedInput-root': {
                            borderRadius: '12px',
                            '& fieldset': { borderColor: TEAL + '44', borderWidth: '2px' },
                            '&:hover fieldset': { borderColor: TEAL },
                            '&.Mui-focused fieldset': { borderColor: TEAL },
                        },
                        '& .MuiInputLabel-root': { fontWeight: 600, color: TEAL },
                        '& .MuiInputLabel-root.Mui-focused': { color: TEAL },
                    }}
                />
                <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2, alignItems: 'center' }}>
                    <Button
                        onClick={onClose}
                        sx={{
                            textTransform: 'none',
                            color: TEAL,
                            fontWeight: 700,
                            '&:hover': { background: TEAL + '0a' }
                        }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={onSave}
                        disabled={!planName.trim()}
                        startIcon={<SaveIcon />}
                        sx={{
                            textTransform: 'none',
                            background: planName.trim() ? TEAL : theme.palette.action.disabledBackground,
                            color: planName.trim() ? theme.palette.primary.contrastText : theme.palette.text.disabled,
                            fontWeight: 700,
                            px: 3,
                            py: 1,
                            borderRadius: '12px',
                            boxShadow: 'none',
                            '&:hover': { background: TEAL_DARK, boxShadow: 'none' },
                            '&.Mui-disabled': { background: theme.palette.action.disabledBackground, color: theme.palette.text.disabled }
                        }}
                    >
                        Save
                    </Button>
                </Box>
            </Box>
        </Paper>
    );
};
export const GalleryDialog: React.FC<{
    open: boolean;
    onClose: () => void;
    count?: number;
}> = ({ open, onClose, count = 0 }) => {
    const theme = useTheme();
    const TEAL = theme.palette.primary.main;
    const TEAL_DARK = theme.palette.primary.dark;
    return (
        <Paper elevation={0} sx={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: 440, minHeight: 400, borderRadius: '24px', overflow: 'hidden', zIndex: 11000, boxShadow: '0 12px 40px rgba(0,0,0,0.15)', display: open ? 'flex' : 'none', flexDirection: 'column', bgcolor: theme.palette.background.paper }}>
            <Box sx={{ p: 3, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `1px solid ${theme.palette.divider}` }}>
                <Typography variant="h6" sx={{ fontWeight: 800, fontSize: '1.2rem', letterSpacing: '-0.4px', color: theme.palette.text.primary }}>Floor Plan ({count})</Typography>
                <IconButton onClick={onClose} size="small"><CloseIcon sx={{ fontSize: 20, color: theme.palette.text.secondary }} /></IconButton>
            </Box>

            <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 4, textAlign: 'center' }}>
                <Typography sx={{ color: theme.palette.text.disabled, fontWeight: 600, fontSize: '0.95rem' }}>
                    No Floor Plan found for this project
                </Typography>
            </Box>
            <Box sx={{ p: 3, pt: 0 }}>
                <Button
                    variant="contained"
                    fullWidth
                    onClick={onClose}
                    sx={{
                        textTransform: 'none',
                        background: TEAL,
                        color: '#fff',
                        fontWeight: 700,
                        py: 1.5,
                        borderRadius: '15px',
                        boxShadow: 'none',
                        '&:hover': { background: TEAL_DARK, boxShadow: 'none' }
                    }}
                >
                    Close
                </Button>
            </Box>
        </Paper>
    );
};
function renderStyleThumbnail({ style, isColored, isHatched }: any) {
    return (
        <Box sx={{ width: 56, height: 42, borderRadius: '4px', border: `1.5px solid ${style.borderColor === 'transparent' ? '#ccc' : style.borderColor}`, background: style.background, position: 'relative', overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: isColored ? `linear-gradient(135deg, ${style.roomColors?.[0]} 50%, ${style.roomColors?.[1]} 50%)` : (style.areaFill === 'transparent' ? 'transparent' : style.areaFill), opacity: 0.3 }} />
            <Box sx={{ width: '70%', height: '50%', border: `4px solid ${isHatched ? '#555' : style.wallFill}`, borderRadius: '2px', zIndex: 1, background: isHatched ? 'repeating-linear-gradient(45deg, transparent, transparent 2px, #ccc 2px, #ccc 4px)' : 'transparent' }} />
            <Box sx={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: 6, height: 6, background: style.labelColor, borderRadius: '50%', zIndex: 2 }} />
        </Box>
    );
}
function renderGeneratorSidebar({ STYLES, selectedStyle, setSelectedStyle, isOpen, onToggle, theme }: any) {
    const TEAL = theme.palette.primary.main;
    return (
        <Box sx={{
            width: 320,
            flexShrink: 0,
            background: theme.palette.background.paper,
            borderRight: `1px solid ${theme.palette.divider}`,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'visible', // Changed to visible for toggle button
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: isOpen ? 0 : -320,
            zIndex: 1000,
            boxShadow: isOpen ? '4px 0 12px rgba(0,0,0,0.05)' : 'none',
            transition: 'left 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
        }}>
            {/* Style Content Container (to keep overflow hidden for content only) */}
            <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', height: '100%', background: theme.palette.background.paper }}>
                {/* Top Section: Styles */}
                <Box sx={{ p: 2.2, borderBottom: `1px solid ${theme.palette.divider}` }}>
                    <Typography sx={{ fontWeight: 800, fontSize: '0.95rem', color: theme.palette.text.primary, letterSpacing: '-0.3px' }}>Floorplan Styles</Typography>
                </Box>

                <Box sx={{ flex: 1, overflowY: 'auto', p: 2 }}>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                        {STYLES.map((s: any) => (
                            <Box key={s.id} onClick={() => setSelectedStyle(s.id)} sx={{ display: 'flex', alignItems: 'center', gap: 1.8, p: 1.8, borderRadius: '15px', cursor: 'pointer', border: '2px solid', borderColor: selectedStyle === s.id ? TEAL : theme.palette.grey[100], background: selectedStyle === s.id ? `${TEAL}08` : theme.palette.background.paper, transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)', '&:hover': { borderColor: TEAL, transform: 'translateY(-2px)', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' } }}>
                                <StyleThumbnail style={s} />
                                <Box><Typography sx={{ fontWeight: 700, fontSize: '0.9rem', lineHeight: 1.2, color: selectedStyle === s.id ? TEAL : theme.palette.text.primary }}>{s.name}</Typography><Typography variant="caption" sx={{ lineHeight: 1.3, color: theme.palette.text.secondary, display: 'block', mt: 0.3 }}>{s.description}</Typography></Box>
                            </Box>
                        ))}
                    </Box>
                </Box>
            </Box>
            {/* Toggle Button - Open/Close */}
            <Box
                onClick={onToggle}
                sx={{
                    position: "absolute",
                    right: -20,
                    top: "50%",
                    transform: "translateY(-50%)",
                    width: 20,
                    height: 38,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: theme.palette.background.paper,
                    borderRadius: "0 20px 20px 0",
                    boxShadow: "2px 0 8px rgba(0, 0, 0, 0.08)",
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                    border: `1px solid ${theme.palette.divider}`,
                    borderLeft: "none",
                    zIndex: 1001,
                    "&:hover": {
                        backgroundColor: TEAL,
                        color: theme.palette.primary.contrastText,
                        "& svg": { color: "white" },
                    },
                    "& svg": {
                        fontSize: "18px",
                        color: theme.palette.text.secondary,
                        transition: "all 0.2s ease",
                    },
                }}
            >
                {isOpen ? <ChevronLeftIcon /> : <ChevronRightIcon />}
            </Box>
        </Box>
    );
}
function renderHoleStylePanel({ onClose, onStyleChange, styles, currentName, theme }: any) {
    const TEAL = theme.palette.primary.main;
    return (
        <Paper elevation={8} sx={{ position: 'absolute', top: 24, right: 24, width: 320, borderRadius: '20px', overflow: 'hidden', zIndex: 100, border: '1px solid rgba(0,0,0,0.05)' }}>
            <Box sx={{ p: 2.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: theme.palette.text.secondary, letterSpacing: '0.5px' }}>HOLE</Typography>
                    <IconButton size="small" onClick={onClose}><CloseIcon sx={{ fontSize: 18, color: theme.palette.text.secondary }} /></IconButton>
                </Box>
                <Typography variant="h6" sx={{ fontWeight: 700, fontSize: '1.1rem', mb: 2, color: theme.palette.text.primary }}>{currentName}</Typography>

                <Box sx={{ position: 'relative', mb: 3 }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '0.75rem', color: theme.palette.text.primary, mb: 1.5 }}>STYLE OPTIONS</Typography>
                    <Box sx={{ position: 'absolute', bottom: -8, left: 0, width: '100%', height: '2px', background: `linear-gradient(270deg, transparent 0, ${TEAL})`, borderRadius: '2px' }} />
                </Box>

                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                    {styles.map((st: string) => {
                        const styleKey = st.replace(' Window', '').replace(' Door', '').toLowerCase();
                        const isActive = currentName.toLowerCase().includes(styleKey);
                        return (
                            <Button key={st} onClick={() => onStyleChange(styleKey)} sx={{ textTransform: 'none', py: 1.5, px: 1, fontSize: '0.75rem', fontWeight: 600, lineHeight: 1.2, borderRadius: '12px', border: '1px solid', borderColor: isActive ? TEAL : theme.palette.divider, color: isActive ? TEAL : theme.palette.text.primary, bgcolor: isActive ? `${TEAL}08` : theme.palette.background.paper, '&:hover': { bgcolor: isActive ? `${TEAL}0f` : theme.palette.grey[50], borderColor: TEAL } }}>
                                {st}
                            </Button>
                        );
                    })}
                </Box>
            </Box>
        </Paper>
    );
}
function renderGeneratorToolbar({ onSettingsOpen, isExporting, downloadAnchorEl, setDownloadAnchorEl, imageMenuAnchorEl, setImageMenuAnchorEl, pdfMenuAnchorEl, setPdfMenuAnchorEl, handleDownload, handlePdfDownload, onSaveClick, onGalleryClick, onClose, theme }: any) {
    const actionBtnSx = (type: 'primary' | 'secondary' | 'outlined') => ({
        textTransform: 'none',
        fontWeight: 600,
        borderRadius: '10px',
        px: { xs: 1.5, md: '16px' },
        py: 0,
        height: 36,
        boxShadow: 'none',
        whiteSpace: 'nowrap',
        fontSize: '14px',
        backgroundColor: type === 'primary' ? theme.palette.primary.main : (type === 'secondary' ? theme.palette.info.main : 'transparent'),
        color: type === 'outlined' ? theme.palette.primary.main : theme.palette.primary.contrastText,
        border: type === 'outlined' ? `1.5px solid ${theme.palette.primary.main}` : 'none',
        transition: 'background 0.2s, transform 0.15s',
        '&:hover': {
            backgroundColor: type === 'primary' ? theme.palette.primary.dark : (type === 'secondary' ? theme.palette.info.dark : `${theme.palette.primary.main}08`),
            boxShadow: 'none',
            transform: 'scale(1.03)',
        },
        '&:active': {
            transform: 'scale(0.98)',
        },
        '& .MuiButton-startIcon': { mr: '6px' }
    });
    return (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: { xs: 1.5, md: 3 }, py: 1.5, backgroundColor: theme.palette.background.paper, borderBottom: `1px solid ${theme.palette.divider}`, flexShrink: 0, gap: 1, overflowX: 'auto', '&::-webkit-scrollbar': { display: 'none' } }}>
            <Stack direction="row" alignItems="center" spacing={{ xs: 1, md: 1.5 }} sx={{ flexShrink: 0 }}>
                <IconButton
                    onClick={onClose}
                    size="small"
                    sx={{
                        color: theme.palette.primary.main,
                        '&:hover': { bgcolor: `${theme.palette.primary.main}10` }
                    }}
                >
                    <BackIcon sx={{ fontSize: 20 }} />
                </IconButton>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <HomeIcon sx={{ fontSize: 22, color: theme.palette.primary.main }} />
                    <Typography sx={{ fontWeight: 800, fontSize: { xs: '0.9rem', md: '1.05rem' }, color: theme.palette.text.primary, letterSpacing: '-0.3px', whiteSpace: 'nowrap', display: { xs: 'none', sm: 'block' } }}>
                        Floorplan Generator
                    </Typography>
                </Box>
            </Stack>

            <Stack direction="row" alignItems="center" spacing={{ xs: 1, md: 2 }} sx={{ flexShrink: 0 }}>
                <Stack direction="row" spacing={1.2} alignItems="center">
                    <Tooltip title="Generator Settings">
                        <IconButton
                            onClick={onSettingsOpen}
                            sx={{
                                width: 36,
                                height: 36,
                                color: theme.palette.text.secondary,
                                transform: 'none !important',
                                '&:hover': { background: theme.palette.action.hover, color: theme.palette.text.primary }
                            }}
                        >
                            <SettingsIcon sx={{ fontSize: 20 }} />
                        </IconButton>
                    </Tooltip>

                    <Tooltip title="View Project Gallery">
                        <Button variant="outlined" startIcon={<GalleryIcon />} onClick={onGalleryClick} sx={actionBtnSx('outlined')}>
                            <Typography sx={{ display: { xs: 'none', md: 'block' }, fontWeight: 'inherit', fontSize: 'inherit' }}>Gallery</Typography>
                        </Button>
                    </Tooltip>

                    <Button variant="contained" startIcon={isExporting ? <CircularProgress size={16} color="inherit" /> : <DownloadIcon />} onClick={(e) => setDownloadAnchorEl(e.currentTarget)} sx={actionBtnSx('primary')}>
                        <Typography sx={{ display: { xs: 'none', md: 'block' }, fontWeight: 'inherit', fontSize: 'inherit' }}>{isExporting ? 'Generating...' : 'Download'}</Typography>
                    </Button>

                    <Tooltip title="Save project" arrow placement="bottom">
                        <Button
                            variant="contained"
                            startIcon={<LucideSave size={16} />}
                            onClick={onSaveClick}
                            sx={actionBtnSx('primary')}
                        >
                            <Typography sx={{ display: { xs: 'none', md: 'block' }, fontWeight: 'inherit', fontSize: 'inherit' }}>Save</Typography>
                        </Button>
                    </Tooltip>
                </Stack>
            </Stack>

            <Menu anchorEl={downloadAnchorEl} open={Boolean(downloadAnchorEl)} onClose={() => setDownloadAnchorEl(null)} disablePortal PaperProps={{ sx: { borderRadius: '12px', mt: 1, minWidth: 200, boxShadow: '0 10px 25px rgba(0,0,0,0.1)' } }}><MenuItem onClick={(e) => setImageMenuAnchorEl(e.currentTarget)} sx={{ py: 1.2 }}><ListItemText primary="Export as Image" /><ArrowDownIcon sx={{ ml: 1, transform: 'rotate(-90deg)', fontSize: 18, color: theme.palette.text.secondary }} /></MenuItem><MenuItem onClick={(e) => setPdfMenuAnchorEl(e.currentTarget)} sx={{ py: 1.2 }}><ListItemText primary="Export as PDF" /><ArrowDownIcon sx={{ ml: 1, transform: 'rotate(-90deg)', fontSize: 18, color: theme.palette.text.secondary }} /></MenuItem></Menu>
            <Menu anchorEl={imageMenuAnchorEl} open={Boolean(imageMenuAnchorEl)} onClose={() => setImageMenuAnchorEl(null)} anchorOrigin={{ vertical: 'top', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }} disablePortal PaperProps={{ sx: { borderRadius: '12px', ml: 1 } }}>{['png', 'jpeg', 'gif'].map(f => (<MenuItem key={f} onClick={() => handleDownload(f as any)} sx={{ px: 3, py: 1 }}>{f.toUpperCase()}</MenuItem>))}</Menu>
            <Menu anchorEl={pdfMenuAnchorEl} open={Boolean(pdfMenuAnchorEl)} onClose={() => setPdfMenuAnchorEl(null)} anchorOrigin={{ vertical: 'top', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }} disablePortal PaperProps={{ sx: { borderRadius: '12px', ml: 1 } }}>{['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'Original'].map(size => (<MenuItem key={size} onClick={() => handlePdfDownload(size)} sx={{ px: 3, py: 1 }}>{size}</MenuItem>))}</Menu>
        </Box>
    );
}
function renderGeneratorCanvas({ onWheel, onMouseDown, onMouseMove, onMouseUp, isDragging, background, selectedStyle, pan, zoom, previewSvg, handleZoomOut, handleZoomIn, handleReset, activeLayer, projectLayers, selectedLayerId, setSelectedLayerId, layerAnchorEl, setLayerAnchorEl, showDoors, setShowDoors, showFurniture, setShowFurniture, showDimensions, setShowDimensions, visibilityAnchorEl, setVisibilityAnchorEl, totalArea, theme }: any) {
    const TEAL = theme.palette.primary.main;
    const layersList = Object.values(projectLayers || {}).sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0));
    const floorShortName = activeLayer?.name ? activeLayer.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() : 'GF';
    return (
        <Box onWheel={onWheel} onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={onMouseUp} sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background, p: 4, overflow: 'hidden', cursor: isDragging ? 'grabbing' : 'grab', backgroundImage: `linear-gradient(to right, ${selectedStyle === 'blueprint' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)'} 1px, transparent 1px), linear-gradient(to bottom, ${selectedStyle === 'blueprint' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)'} 1px, transparent 1px)`, backgroundSize: '40px 40px', position: 'relative' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', transition: isDragging ? 'none' : 'transform 0.15s ease-out', transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, '& svg': { display: 'block', maxWidth: '95vw', maxHeight: '85vh', width: '100%', height: 'auto', filter: 'drop-shadow(0 8px 30px rgba(0,0,0,0.15))' } }} dangerouslySetInnerHTML={{ __html: previewSvg ?? '' }} />

            <Box sx={{ position: 'absolute', bottom: 32, left: 32, zIndex: 10, display: 'flex', alignItems: 'center', gap: 1.5 }}>

                <Box sx={{ display: 'flex', alignItems: 'center', background: theme.palette.background.paper, borderRadius: '30px', padding: '6px', boxShadow: '0 8px 24px rgba(0,0,0,0.1)' }}>
                    <Box sx={{ px: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', '&:hover': { opacity: 0.8 } }} onClick={(e) => setLayerAnchorEl(e.currentTarget)}>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.85rem', color: TEAL }}>
                            {floorShortName}
                        </Typography>
                    </Box>
                    <Box sx={{ width: 1, height: 16, bgcolor: theme.palette.divider, mx: 1 }} />
                    <IconButton size="small" onClick={(e) => setVisibilityAnchorEl(visibilityAnchorEl ? null : e.currentTarget)} sx={{ color: visibilityAnchorEl ? TEAL : theme.palette.text.secondary, width: 28, height: 28, '&:hover': { background: `${TEAL}10`, color: TEAL } }}>
                        <VisibilityIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                    <Popover
                        open={Boolean(visibilityAnchorEl)}
                        anchorEl={visibilityAnchorEl}
                        onClose={() => setVisibilityAnchorEl(null)}
                        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
                        transformOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                        sx={{ zIndex: 13000 }}
                        PaperProps={{ sx: { borderRadius: '16px', mb: 2.5, p: 2.5, width: 220, boxShadow: '0 12px 32px rgba(0,0,0,0.15)', bgcolor: theme.palette.background.paper } }}
                    >
                        <Typography sx={{ fontSize: '0.75rem', fontWeight: 800, color: theme.palette.text.secondary, mb: 2, letterSpacing: '0.5px' }}>SHOW / HIDE</Typography>

                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                            {[
                                { label: 'Dimensions', v: showDimensions, set: setShowDimensions },
                                { label: 'Holes', v: showDoors, set: setShowDoors },
                                { label: 'Furniture', v: showFurniture, set: setShowFurniture }
                            ].map((item, index) => (
                                <FormControlLabel
                                    key={index}
                                    control={
                                        <Checkbox
                                            checked={item.v}
                                            onChange={(e) => item.set(e.target.checked)}
                                            sx={{ color: theme.palette.grey[300], '&.Mui-checked': { color: TEAL }, py: 0.8 }}
                                        />
                                    }
                                    label={<Typography sx={{ fontSize: '0.88rem', fontWeight: 500, color: theme.palette.text.primary }}>{item.label}</Typography>}
                                    sx={{ ml: -0.5, m: 0 }}
                                />
                            ))}
                        </Box>
                    </Popover>
                </Box>
                <Menu anchorEl={layerAnchorEl} open={Boolean(layerAnchorEl)} onClose={() => setLayerAnchorEl(null)} disablePortal sx={{ zIndex: 13000 }} PaperProps={{ sx: { width: 200, borderRadius: '12px', mb: 1, boxShadow: '0 10px 25px rgba(0,0,0,0.1)' } }} anchorOrigin={{ vertical: 'top', horizontal: 'left' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
                    {layersList.map((l: any) => (
                        <MenuItem key={l.id} selected={l.id === selectedLayerId} onClick={() => { setSelectedLayerId(l.id); setLayerAnchorEl(null); }} sx={{ py: 1.2 }}>
                            <ListItemText primaryTypographyProps={{ fontWeight: l.id === selectedLayerId ? 700 : 500 }}>{l.name || 'Floor'}</ListItemText>
                        </MenuItem>
                    ))}
                </Menu>
            </Box>
            {/* Center Area: Total Area Display */}
            <Box sx={{ position: 'absolute', bottom: 32, left: '50%', transform: 'translateX(-50%)', zIndex: 10 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', background: theme.palette.background.paper, borderRadius: '30px', padding: '8px 16px', boxShadow: '0 8px 24px rgba(0,0,0,0.1)' }}>
                    <Typography sx={{ fontWeight: 800, fontSize: '0.95rem', color: TEAL }}>
                        {totalArea}
                    </Typography>
                </Box>
            </Box>
            {/* Right Box: Zoom Controls */}
            <Box sx={{ position: 'absolute', bottom: 32, right: 32, display: 'flex', alignItems: 'center', gap: 1.5, zIndex: 10 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', background: theme.palette.background.paper, boxShadow: '0 8px 24px rgba(0,0,0,0.1)', borderRadius: '30px', padding: '4px 8px' }}>
                    <IconButton onClick={handleZoomOut} size="small" sx={{ color: TEAL }}><ZoomOutIcon sx={{ fontSize: 18 }} /></IconButton>
                    <Typography sx={{ minWidth: 48, textAlign: 'center', fontWeight: 700, fontSize: '0.85rem', color: TEAL }}>{Math.round(zoom * 100)}%</Typography>
                    <IconButton onClick={handleZoomIn} size="small" sx={{ color: TEAL }}><ZoomInIcon sx={{ fontSize: 18 }} /></IconButton>
                </Box>
                <IconButton onClick={handleReset} sx={{ background: theme.palette.background.paper, color: TEAL, boxShadow: '0 8px 24px rgba(0,0,0,0.1)', width: 36, height: 36 }}><ResetIcon fontSize="small" /></IconButton>
            </Box>
        </Box>
    );
}
