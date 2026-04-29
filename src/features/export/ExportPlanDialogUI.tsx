import React from 'react';
import {
    Box, Typography, IconButton, TextField, Radio, alpha, styled, useTheme, Dialog, Paper
} from '@mui/material';
import CommonButton from '../../components/CommonButton';
import {
    Close as CloseIcon,
    Save as SaveIcon,
    StackedLineChart as AreaIcon,
    Straighten as DimensionIcon
} from '@mui/icons-material';
import type { LengthUnit, AreaUnitKey, AreaDimVisibilityMode, StyleConfig } from './renderUtils';
import {
    renderGeneratorSidebar,
    renderHoleStylePanel,
    renderGeneratorToolbar,
    renderGeneratorCanvas
} from './ExportPlanRenderers';
import { getFullImageUrl } from '../../core/utils/imageUtils';

export interface ToolbarProps {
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
export interface CanvasProps {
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
    isLoadingSvg: boolean;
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
    isSidebarOpen: boolean;
}
export interface SidebarProps {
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

export const GeneratorCanvas: React.FC<CanvasProps> = (props) => {
    const theme = useTheme();
    return renderGeneratorCanvas({ ...props, theme });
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
            sx={{ zIndex: 11000, '& .MuiDialog-paper': { maxWidth: '440px', width: '100%' } }}
            PaperProps={{ sx: { borderRadius: '24px', overflow: 'hidden' } }}
        >
            <Box sx={{ p: 3 }}>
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
                <CommonButton
                    fullWidth
                    variant="contained"
                    onClick={onClose}
                    name="Done"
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
                />
            </Box>
        </Dialog>
    );
};

export const SavePlanDialog: React.FC<{
    open: boolean;
    onClose: () => void;
    onSave: () => void;
    planName: string;
    setPlanName: (v: string) => void;
    loading?: boolean;
}> = ({ open, onClose, onSave, planName, setPlanName, loading = false }) => {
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
                    <CommonButton
                        onClick={onClose}
                        name="Cancel"
                        sx={{
                            textTransform: 'none',
                            background: theme.palette.action.disabledBackground,
                            color: theme.palette.text.disabled,
                            fontWeight: 700,
                            px: 3,
                        }}
                    />
                    <CommonButton
                        variant="contained"
                        onClick={onSave}
                        disabled={!planName.trim() || loading}
                        loading={loading}
                        startIcon={!loading ? <SaveIcon /> : undefined}
                        name={loading ? 'Saving...' : 'Save'}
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
                    />
                </Box>
            </Box>
        </Paper>
    );
};

export const GalleryDialog: React.FC<{
    open: boolean;
    onClose: () => void;
    blueprints: any[];
    loading?: boolean;
}> = ({ open, onClose, blueprints = [], loading = false }) => {
    const theme = useTheme();
    const [selectedImage, setSelectedImage] = React.useState<string | null>(null);
    const TEAL = theme.palette.primary.main;
    const TEAL_DARK = theme.palette.primary.dark;

    return (
        <>
            <Paper
                elevation={0}
                sx={{
                    position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                    width: 520, maxHeight: '80vh', borderRadius: '24px', overflow: 'hidden',
                    zIndex: 11000, boxShadow: '0 12px 40px rgba(0,0,0,0.15)',
                    display: open ? 'flex' : 'none', flexDirection: 'column',
                    bgcolor: theme.palette.background.paper
                }}
            >
                <Box sx={{ p: 3, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `1px solid ${theme.palette.divider}` }}>
                    <Typography variant="h6" sx={{ fontWeight: 800, fontSize: '1.2rem', letterSpacing: '-0.4px', color: theme.palette.text.primary }}>
                        Floor Plan ({blueprints.length})
                    </Typography>
                    <IconButton onClick={onClose} size="small"><CloseIcon sx={{ fontSize: 20, color: theme.palette.text.secondary }} /></IconButton>
                </Box>

                <Box sx={{ flex: 1, overflowY: 'auto', p: 2 }}>
                    {loading ? (
                        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 200 }}>
                            <Typography sx={{ color: theme.palette.text.secondary, fontWeight: 600 }}>Loading your plans...</Typography>
                        </Box>
                    ) : blueprints.length > 0 ? (
                        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 2 }}>
                            {blueprints.map((plan, idx) => (
                                <Box
                                    key={plan.id || idx}
                                    onClick={() => setSelectedImage(getFullImageUrl(plan.imageUrl))}
                                    sx={{
                                        borderRadius: '16px', border: `1.5px solid ${theme.palette.divider}`,
                                        overflow: 'hidden', transition: 'all 0.2s', cursor: 'pointer',
                                        '&:hover': { borderColor: TEAL, transform: 'translateY(-2px)', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' },
                                        '&:hover .preview-overlay': { opacity: 1 }
                                    }}
                                >
                                    <Box sx={{ height: 160, bgcolor: theme.palette.grey[100], position: 'relative', overflow: 'hidden' }}>
                                        <img
                                            src={getFullImageUrl(plan.imageUrl)}
                                            alt={plan.bluePrintName}
                                            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                                            crossOrigin="anonymous"
                                        />
                                        <Box className="preview-overlay" sx={{
                                            position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
                                            bgcolor: 'rgba(0,0,0,0.4)', opacity: 0, transition: '0.2s',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            color: '#fff', fontWeight: 600
                                        }}>
                                            Click to View
                                        </Box>
                                    </Box>
                                    <Box sx={{ p: 1.5, bgcolor: '#fff' }}>
                                        <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', color: theme.palette.text.primary, mb: 0.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            {plan.bluePrintName}
                                        </Typography>
                                        <Typography variant="caption" sx={{ color: theme.palette.text.secondary, fontSize: '0.7rem' }}>
                                            {plan.createdDate ? new Date(plan.createdDate).toLocaleDateString() : 'Saved Recently'}
                                        </Typography>
                                    </Box>
                                </Box>
                            ))}
                        </Box>
                    ) : (
                        <Box sx={{ height: 250, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 4, textAlign: 'center' }}>
                            <Typography sx={{ color: theme.palette.text.disabled, fontWeight: 600, fontSize: '0.95rem' }}>
                                No Floor Plan found for this project
                            </Typography>
                        </Box>
                    )}
                </Box>

                <Box sx={{ p: 3, pt: 1 }}>
                    <CommonButton
                        variant="contained"
                        fullWidth
                        onClick={onClose}
                        name="Close"
                        sx={{
                            textTransform: 'none', background: TEAL, color: '#fff',
                            fontWeight: 700, py: 1.5, borderRadius: '15px', boxShadow: 'none',
                            '&:hover': { background: TEAL_DARK, boxShadow: 'none' }
                        }}
                    />
                </Box>
            </Paper>

            {/* Image Preview Overlay Modal */}
            <Dialog
                open={!!selectedImage}
                onClose={() => setSelectedImage(null)}
                maxWidth="xl"
                fullWidth
                sx={{ zIndex: 12000 }}
                PaperProps={{
                    sx: {
                        bgcolor: 'transparent',
                        boxShadow: 'none',
                        m: 2
                    }
                }}
            >
                <Box sx={{ position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'center', height: '90vh' }}>
                    <IconButton
                        onClick={() => setSelectedImage(null)}
                        sx={{
                            position: 'absolute', top: 0, right: 0,
                            bgcolor: 'rgba(255,255,255,0.9)',
                            '&:hover': { bgcolor: '#fff' },
                            zIndex: 10
                        }}
                    >
                        <CloseIcon />
                    </IconButton>
                    <img
                        src={selectedImage || ''}
                        alt="Zoomed Floorplan"
                        style={{
                            maxWidth: '100%', maxHeight: '100%',
                            objectFit: 'contain',
                            borderRadius: '12px',
                            boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
                        }}
                    />
                </Box>
            </Dialog>
        </>
    );
};
