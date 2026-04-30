import React from 'react';
import {
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Button,
    Typography,
    IconButton,
    useTheme,
    Box
} from '@mui/material';
import { X, AlertCircle } from 'lucide-react';

interface CommonConfirmationProps {
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    secondaryConfirmLabel?: string;
    cancelLabel?: string;
    onConfirm: () => void;
    onSecondaryConfirm?: () => void;
    onCancel: () => void;
    severity?: 'info' | 'warning' | 'error';
    isLoading?: boolean;
    customConfirmButton?: React.ReactNode;
}

export const CommonConfirmation: React.FC<CommonConfirmationProps> = ({
    open,
    title,
    message,
    confirmLabel = 'Confirm',
    secondaryConfirmLabel,
    cancelLabel = 'Cancel',
    onConfirm,
    onSecondaryConfirm,
    onCancel,
    severity = 'info',
    isLoading = false,
    customConfirmButton
}) => {
    const theme = useTheme();

    const getSeverityColor = () => {
        switch (severity) {
            case 'warning': return theme.palette.warning.main;
            case 'error': return theme.palette.error.main;
            default: return theme.palette.primary.main;
        }
    };

    return (
        <Dialog
            open={open}
            onClose={onCancel}
            PaperProps={{
                sx: {
                    borderRadius: '20px',
                    width: '100%',
                    maxWidth: '400px',
                    bgcolor: 'background.paper',
                    backgroundImage: 'none',
                    boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
                }
            }}
            BackdropProps={{
                sx: {
                    backdropFilter: 'blur(8px)',
                    backgroundColor: 'rgba(0,0,0,0.4)'
                }
            }}
        >
            <DialogTitle sx={{ m: 0, p: 2, display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <AlertCircle size={24} color={getSeverityColor()} />
                <Typography component="span" variant="h6" sx={{ fontWeight: 800, fontFamily: 'Nunito, sans-serif' }}>
                    {title}
                </Typography>
                <IconButton
                    aria-label="close"
                    onClick={onCancel}
                    sx={{
                        position: 'absolute',
                        right: 8,
                        top: 8,
                        color: (theme) => theme.palette.grey[500],
                    }}
                >
                    <X size={20} />
                </IconButton>
            </DialogTitle>

            <DialogContent sx={{ px: 3, pb: 2 }}>
                <Typography sx={{ color: 'text.secondary', lineHeight: 1.6, fontSize: '0.95rem' }}>
                    {message}
                </Typography>
            </DialogContent>

            <DialogActions sx={{ p: 2, px: 3, gap: 1 }}>
                <Button
                    onClick={onCancel}
                    disabled={isLoading}
                    sx={{
                        textTransform: 'none',
                        fontWeight: 700,
                        color: 'text.secondary',
                        borderRadius: '10px',
                        px: 3
                    }}
                >
                    {cancelLabel}
                </Button>
                <Box sx={{ flex: 1 }} />
                {onSecondaryConfirm && secondaryConfirmLabel && (
                    <Button
                        onClick={onSecondaryConfirm}
                        disabled={isLoading}
                        sx={{
                            textTransform: 'none',
                            fontWeight: 700,
                            color: theme.palette.error.main,
                            borderRadius: '10px',
                            px: 3
                        }}
                    >
                        {secondaryConfirmLabel}
                    </Button>
                )}
                {customConfirmButton ? (
                    customConfirmButton
                ) : (
                    <Button
                        onClick={onConfirm}
                        variant="contained"
                        disabled={isLoading}
                        autoFocus
                        sx={{
                            textTransform: 'none',
                            fontWeight: 800,
                            borderRadius: '10px',
                            bgcolor: getSeverityColor(),
                            px: 4,
                            boxShadow: `0 4px 12px ${getSeverityColor()}44`,
                            '&:hover': {
                                bgcolor: getSeverityColor(),
                                filter: 'brightness(1.1)',
                                boxShadow: `0 6px 16px ${getSeverityColor()}66`,
                            }
                        }}
                    >
                        {isLoading ? 'Processing...' : confirmLabel}
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    );
};
