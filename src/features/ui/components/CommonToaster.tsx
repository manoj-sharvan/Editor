import { Snackbar, Alert, Slide, Button } from '@mui/material';
import type { AlertColor, SlideProps } from '@mui/material';
import { useNotificationStore } from '../../../store/notificationStore';

function TransitionLeft(props: SlideProps) {
    return <Slide {...props} direction="left" />;
}

export const CommonToaster: React.FC = () => {
    const { open, message, type, duration, actionLabel, onAction, hideNotification } = useNotificationStore();

    const handleAction = () => {
        if (onAction) onAction();
        hideNotification();
    };

    return (
        <Snackbar
            open={open}
            autoHideDuration={duration}
            onClose={(_event, reason) => {
                // Don't dismiss on clickaway — the same click that triggers
                // an error notification would immediately close it.
                if (reason === 'clickaway') return;
                hideNotification();
            }}
            anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
            TransitionComponent={TransitionLeft}
            sx={{ mt: 7, zIndex: 30000 }} // Below the top bar, above editor overlays (which use 20000)
        >
            <Alert 
                onClose={hideNotification} 
                severity={type as AlertColor} 
                variant="filled"
                action={
                    actionLabel && onAction && (
                        <Button 
                            color="inherit" 
                            size="small" 
                            onClick={handleAction}
                            sx={{ fontWeight: 700, textTransform: 'uppercase' }}
                        >
                            {actionLabel}
                        </Button>
                    )
                }
                sx={{ 
                    width: '100%',
                    borderRadius: '12px',
                    fontWeight: 600,
                    boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
                    backdropFilter: 'blur(8px)',
                }}
            >
                {message}
            </Alert>
        </Snackbar>
    );
};
