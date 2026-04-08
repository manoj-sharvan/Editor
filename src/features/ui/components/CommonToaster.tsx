import { Snackbar, Alert, Slide } from '@mui/material';
import type { AlertColor, SlideProps } from '@mui/material';
import { useNotificationStore } from '../../../store/notificationStore';

function TransitionLeft(props: SlideProps) {
    return <Slide {...props} direction="left" />;
}

export const CommonToaster: React.FC = () => {
    const { open, message, type, duration, hideNotification } = useNotificationStore();

    return (
        <Snackbar
            open={open}
            autoHideDuration={duration}
            onClose={hideNotification}
            anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
            TransitionComponent={TransitionLeft}
            sx={{ mt: 7 }} // Below the top bar
        >
            <Alert 
                onClose={hideNotification} 
                severity={type as AlertColor} 
                variant="filled"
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
