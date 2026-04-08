import { keyframes, styled } from "@mui/material";
import OfflineIcon from "@mui/icons-material/CloudOff";
import OnlineIcon from "@mui/icons-material/CloudDone";

const slideIn = keyframes`
  from { transform: translateX(100%); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
`;

const fadeInOut = keyframes`
  0% { opacity: 0; transform: translateX(100%); }
  10% { opacity: 1; transform: translateX(0); }
  90% { opacity: 1; transform: translateX(0); }
  100% { opacity: 0; transform: translateX(100%); }
`;

const StatusWrapper = styled("div")(({ theme }) => ({
  position: "fixed",
  bottom: 80, // Moved up to avoid overlapping with StatusBar/RenderActions
  right: 20,
  zIndex: theme.zIndex.snackbar + 100,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  pointerEvents: 'none',
}));

const StatusBubble = styled("div")(({ theme }) => ({
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: "10px 20px",
  borderRadius: "50px",
  color: theme.palette.common.white,
  boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
  backdropFilter: 'blur(8px)',
  fontSize: '0.85rem',
  fontWeight: 700,
  pointerEvents: 'auto',
  "& svg": {
    fontSize: "1.2rem",
  },
}));

interface NetworkStatusProps {
  showOfflineStatus: boolean;
  showOnlineStatus: boolean;
}

export const NetworkStatus = ({
  showOfflineStatus,
  showOnlineStatus,
}: NetworkStatusProps) => {
  return (
    <StatusWrapper>
      {showOfflineStatus && (
        <StatusBubble
          sx={{
            backgroundColor: 'rgba(211, 47, 47, 0.95)',
            animation: `${slideIn} 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards`,
          }}
        >
          <OfflineIcon />
          <span>Offline Mode — Changes may not be saved</span>
        </StatusBubble>
      )}

      {showOnlineStatus && (
        <StatusBubble
          sx={{
            backgroundColor: 'rgba(46, 125, 50, 0.95)',
            animation: `${fadeInOut} 4s forwards`,
          }}
        >
          <OnlineIcon />
          <span>Restored Connection</span>
        </StatusBubble>
      )}
    </StatusWrapper>
  );
};
