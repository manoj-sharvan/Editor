import React, { useState, useEffect, useRef } from "react";
import {
  Paper,
  type PaperProps,
  Typography,
  Box,
  styled,
  Skeleton,
  CircularProgress,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  IconButton,
} from "@mui/material";
import {
  Add,
  MoreHoriz,
  OpenInNew,
  Edit,
  ContentCopy,
  // Share,
  Archive,
  Unarchive,
  // Replay,
  ErrorOutline,
  InfoOutlined,
  PlayArrow,
  Refresh,
  Star as FaCrown, // Fallback for FaCrown since react-icons is missing
} from "@mui/icons-material";
// import { FaCrown } from "react-icons/fa6";
// import CommonIconButton from "./CommonIconButton";
// import theme from "../../theme";
const dashboardIcon = "https://placehold.co/600x400/f1f5f9/64748b?text=Zlendo+Realty";
// import WatermarkOverlay from "./WatermarkOverlay";
// import { APP_LOGO } from "../../constants/appAssets";
// import { fetchBlobUrl } from "../../services/downloadFileService";


export interface MenuAction {
  label: string;
  action: string;
  icon?: React.ReactElement;
  disabled?: boolean;
}

interface CommonGalleryCardProps extends PaperProps {
  item?: any;
  title?: string;
  isTitleShown?: boolean;
  time?: string;
  isNew?: boolean;
  imageUrl?: string;
  onClick?: () => void;
  isLoading?: boolean;
  isMoreIcon?: boolean;
  error?: string;
  status?: string;
  projectStatus?: string;
  has3D?: boolean;
  projectId?: number;
  projectName?: string;
  isArchive?: boolean;
  onMenuAction?: (action: string, projectId?: number, projectName?: string) => void;
  customMenuActions?: MenuAction[];
  useDefaultMenu?: boolean;
  showStatusChip?: boolean; // Flag to show status chips (for render cards only)
  renderType?: 'screenshot' | 'realistic' | 'video' | '360walkthrough' | '360panorama' | 'NightConversion'; // Type of render
  isLocked?: boolean; // Flag to show a crown symbol for locked templates
  showWatermark?: boolean; // Flag to show watermark for free plan users
  onRetryClick?: (itemId: string | number) => void; // Callback when retry button is clicked
  isRetrying?: boolean; // Loading state for retry
  onVisibleLoad?: () => void;
}

const CardBase = styled(Paper, {
  shouldForwardProp: (prop) => prop !== "isLoading" && prop !== "hasError",
})<{ isLoading?: boolean; hasError?: boolean }>(
  ({ theme, isLoading, hasError }) => ({
    borderRadius: "16px",
    overflow: "hidden", // Keep hidden for image container
    height: 234.14,
    width: "100%",
    maxWidth: 224.388,
    border: hasError ? "1px solid red" : "1px solid rgba(226, 232, 240, 0.8)", // Lighter, cooler gray
    boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.05), 0 1px 2px -1px rgba(0, 0, 0, 0.05)", // Tailwind-like subtle shadow
    transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
    cursor: isLoading ? "default" : "pointer",
    display: "flex",
    flexDirection: "column",
    flexShrink: 0,
    position: "relative",
    backgroundColor: "#ffffff",
    "&:hover": {
      transform: isLoading ? "none" : "translateY(-4px)",
      boxShadow: isLoading ? "none" : "0 10px 20px -5px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)", // Premium elevation on hover
      borderColor: "rgba(30, 143, 130, 0.2)", // Subtle brand tint on hover
    },
    [theme.breakpoints.down("sm")]: {
      height: "auto",
    },
  })
);

const NewCard = styled(CardBase)(({ theme }) => ({
  backgroundColor: "#F8FAFC", // Very light slate background
  borderStyle: "dashed",
  borderColor: "#CBD5E1",
  color: theme.palette.text.primary,
  justifyContent: "center",
  alignItems: "center",
  fontWeight: theme.typography.fontWeightBold,
  gap: theme.spacing(1),
  "&:hover": {
    borderColor: "#1E8F82",
    backgroundColor: "#F0FDFA",
    transform: "translateY(-4px)",
    boxShadow: "0 10px 15px -3px rgba(30, 143, 130, 0.08), 0 4px 6px -4px rgba(30, 143, 130, 0.04)",
  },
  [theme.breakpoints.down("sm")]: {
    height: 180,
  },
}));

const ImageContainer = styled(Box)(({ theme }) => ({
  height: 171,
  width: "100%",
  backgroundColor: "#F1F5F9",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  overflow: "hidden",
  position: "relative",
  [theme.breakpoints.down("sm")]: {
    height: 150,
  },
}));


const Details = styled(Box)(({ theme }) => ({
  padding: theme.spacing(2),
  paddingRight: theme.spacing(1.5), // Slightly less right padding to ensure button has space
  display: "flex",
  flexDirection: "column",
  gap: theme.spacing(0.5),
  backgroundColor: "#ffffff",
  [theme.breakpoints.down("sm")]: {
    padding: theme.spacing(1.5),
    paddingTop: theme.spacing(1),
  },
}));

// const StatusBadge = styled(Box)(({ theme }) => ({
//   position: "absolute",
//   top: 8,
//   right: 8,
//   backgroundColor: "rgba(0,0,0,0.6)",
//   color: "white",
//   borderRadius: 4,
//   padding: theme.spacing(0.5, 1),
//   fontSize: 12,
//   fontWeight: 500,
//   boxShadow: theme.shadows[1],
// }));

const SkeletonPulse = styled(Skeleton)(({ theme }) => ({
  // FIX: Corrected syntax for gradient
  "&::after": {
    background: `linear-gradient(90deg, transparent, ${theme.palette.action.hover}, transparent)`,
  },
}));

const CommonGalleryCard: React.FC<CommonGalleryCardProps> = ({
  isTitleShown = false,
  title,
  item,
  time = "12h ago",
  isNew = false,
  onClick,
  imageUrl,
  isLoading = false,
  isMoreIcon = true,
  error,
  status,
  projectStatus,
  has3D,
  projectId,
  projectName,
  isArchive = false,
  onMenuAction,
  customMenuActions,
  useDefaultMenu = true,
  showStatusChip = false,
  renderType,
  isLocked = false,
  showWatermark = false,
  onRetryClick,
  isRetrying = false,
  onVisibleLoad,
  ...props
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const [resolvedImageUrl, setResolvedImageUrl] = useState<string | undefined>(undefined);
  const lastObjectUrlRef = useRef<string | null>(null);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    action: string;
    title: string;
    message: string;
  }>({ open: false, action: '', title: '', message: '' });

  const handleMenuClick = (event: React.MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleMenuItemClick = (action: string) => {
    if (action === "Retry") {
      return;
    }

    // Show confirmation dialog for Duplicate and Archive/Unarchive actions
    if (action === 'Duplicate') {
      handleMenuClose();
      setConfirmDialog({
        open: true,
        action: action,
        title: 'Duplicate Project',
        message: `Are you sure you want to duplicate "${projectName || title}"?`
      });
      return;
    }

    if (action === 'Archive' || action === 'Unarchive') {
      handleMenuClose();
      setConfirmDialog({
        open: true,
        action: action,
        title: action === 'Archive' ? 'Archive Project' : 'Unarchive Project',
        message: action === 'Archive'
          ? `Are you sure you want to archive "${projectName || title}"? You can restore it later from the archived projects.`
          : `Are you sure you want to unarchive "${projectName || title}"?`
      });
      return;
    }

    handleMenuClose();

    // If "Open" is clicked, trigger the card's onClick to navigate
    if (action === 'Open' && onClick) {
      onClick();
    }

    if (onMenuAction) {
      onMenuAction(action, projectId, projectName || title);
    }
  };

  const handleConfirmAction = () => {
    const action = confirmDialog.action;
    setConfirmDialog({ open: false, action: '', title: '', message: '' });

    if (onMenuAction) {
      onMenuAction(action, projectId, projectName || title);
    }
  };

  const handleCancelConfirm = () => {
    setConfirmDialog({ open: false, action: '', title: '', message: '' });
  };

  // Default menu actions for project cards
  const defaultMenuActions: MenuAction[] = [
    { label: 'Open', action: 'Open', icon: <OpenInNew fontSize="small" /> },
    { label: 'Project Details', action: 'ProjectDetails', icon: <InfoOutlined fontSize="small" /> },
    { label: 'Rename', action: 'Rename', icon: <Edit fontSize="small" /> },
    { label: 'Duplicate', action: 'Duplicate', icon: <ContentCopy fontSize="small" /> },
    // { label: 'Share', action: 'Share', icon: <Share fontSize="small" />, disabled: true },
    {
      label: isArchive ? 'Unarchive' : 'Archive',
      action: isArchive ? 'Unarchive' : 'Archive',
      icon: isArchive ? <Unarchive fontSize="small" /> : <Archive fontSize="small" />
    },
  ];

  // Use custom menu actions if provided, otherwise use default
  const menuActions = customMenuActions || (useDefaultMenu ? defaultMenuActions : []);

  useEffect(() => {
    if (isNew || isLoading) {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsVisible(true);
             onVisibleLoad?.();  
            observer.disconnect();
          }
        });
      },
      { rootMargin: "100px" }
    );

    if (cardRef.current) {
      observer.observe(cardRef.current);
    }

    return () => {
      observer.disconnect();
    };
  }, [isNew, isLoading]);

  // Helper function to get render type display text
  const getRenderTypeDisplayText = (type?: string): string => {
    switch (type) {
      case 'screenshot':
        return 'Screenshot';
      case 'video':
        return 'Video Render';
      case 'realistic':
        return '4K Render';
      case '360walkthrough':
        return '360° Walkthrough';
      case '360panorama':
        return '360° Panorama';
      case 'NightConversion':
        return 'AI Render';
      default:
        return type || '';
    }
  };

  // Check if project is in progress or has error
  const normalizedStatus = (projectStatus || status || '').toLowerCase();
  const isInProgress = normalizedStatus.includes('progress') || normalizedStatus === 'pending' || normalizedStatus === 'processing';
  const isError = normalizedStatus === 'error' || normalizedStatus === 'failed';

  useEffect(() => {
    // let isActive = true;

    if (!imageUrl || typeof imageUrl !== "string") {
      setResolvedImageUrl(undefined);
      return;
    }

    const trimmed = imageUrl.trim();
    if (!trimmed) {
      setResolvedImageUrl(undefined);
      return;
    }

    if (!isVisible || isLoading) {
      return;
    }

    const isDirectUrl =
      trimmed.startsWith("http://") ||
      trimmed.startsWith("https://") ||
      trimmed.startsWith("blob:") ||
      trimmed.startsWith("data:");

    if (isDirectUrl) {
      setResolvedImageUrl(trimmed);
      return;
    }

    if (trimmed === "PENDING_UPLOAD" || trimmed.includes("PENDING_UPLOAD")) {
      setResolvedImageUrl(undefined);
      return;
    }

    // fetchBlobUrl(trimmed)
    //   .then((blobUrl) => {
    //     if (!isActive) return;
    //     if (lastObjectUrlRef.current && lastObjectUrlRef.current.startsWith("blob:")) {
    //       URL.revokeObjectURL(lastObjectUrlRef.current);
    //     }
    //     lastObjectUrlRef.current = blobUrl;
    //     setResolvedImageUrl(blobUrl);
    //   })
    //   .catch((error) => {
    //     console.warn("Failed to resolve image URL:", error);
    //     if (isActive) {
    //       setResolvedImageUrl(trimmed);
    //     }
    //   });

    // return () => {
    //   isActive = false;
    // };
  }, [imageUrl, isVisible, isLoading]);

  useEffect(() => {
    return () => {
      if (lastObjectUrlRef.current && lastObjectUrlRef.current.startsWith("blob:")) {
        URL.revokeObjectURL(lastObjectUrlRef.current);
      }
    };
  }, []);

  if (isNew) {
    return (
      <NewCard
        isLoading={isLoading}
        onClick={!isLoading ? onClick : undefined}
        {...props}
      >
        {isLoading ? (
          <SkeletonPulse
            variant="circular"
            width={64}
            height={64}
            animation="wave"
          />
        ) : (
          <IconButton
            sx={{
              backgroundColor: "#1E8F82", // Brand teal
              width: 64,
              height: 64,
              transition: "transform 0.2s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.2s ease",
              boxShadow: "0 4px 6px -1px rgba(30, 143, 130, 0.2)",
              "&:hover": {
                transform: "scale(1.1)",
                backgroundColor: "#178072",
                boxShadow: "0 10px 15px -3px rgba(30, 143, 130, 0.3)"
              },
            }}
          >
            <Add
              sx={{
                color: "#FFFFFF",
                fontWeight: 700,
                width: 32,
                height: 32,
              }}
            />
          </IconButton>
        )}
        <Typography variant="body1" fontWeight={700} sx={{ color: "#1E8F82" }}>
          {isLoading ? (
            <SkeletonPulse width={100} animation="wave" />
          ) : (
            "Create New"
          )}
        </Typography>
      </NewCard>
    );
  }
  return (
    <CardBase
      isLoading={isLoading}
      hasError={!!error}
      onClick={!isLoading && !isInProgress ? onClick : undefined}
      {...props}
      ref={cardRef}
    >
      <ImageContainer>
        {isLocked && (
          <Box
            sx={{
              position: "absolute",
              top: 12,
              right: 12,
              zIndex: 10,
              backgroundColor: "rgba(255, 255, 255, 0.9)",
              borderRadius: "50%",
              width: 32,
              height: 32,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
              color: "#BF953F", // Fallback color
              background: "white",
            }}
          >
            <FaCrown
              style={{
                fontSize: 18,
                fill: "url(#gold-gradient)", // Use SVG gradient if possible, or just a nice gold color
              }}
            />
            {/* SVG Gradient definition */}
            <svg width="0" height="0" style={{ position: "absolute" }}>
              <linearGradient id="gold-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" style={{ stopColor: "#BF953F", stopOpacity: 1 }} />
                <stop offset="25%" style={{ stopColor: "#FCF6BA", stopOpacity: 1 }} />
                <stop offset="50%" style={{ stopColor: "#B38728", stopOpacity: 1 }} />
                <stop offset="75%" style={{ stopColor: "#FBF5B7", stopOpacity: 1 }} />
                <stop offset="100%" style={{ stopColor: "#AA771C", stopOpacity: 1 }} />
              </linearGradient>
            </svg>
          </Box>
        )}
        {isInProgress || isError ? (
          // In Progress or Error UI
          <Box
            display="flex"
            flexDirection="column"
            justifyContent="center"
            alignItems="center"
            height="100%"
            width="100%"
            bgcolor={isError ? "#FFF5F5" : "white"}
            gap={0.4}
            p={2}
          >
            {isError && (
              <ErrorOutline sx={{ color: '#E53E3E', fontSize: 32, mb: 1 }} />
            )}

            {/* Status Text */}
            <Typography
              variant="body2"
              sx={{
                color: isError ? '#C53030' : 'primary.main',
                fontWeight: 600,
                fontSize: 14,
                textAlign: 'center',
                lineHeight: 1.2
              }}
            >
              {isError
                ? (item?.statusMessage || 'Render failed')
                : (showStatusChip
                  ? (status === "InProgress" || status === "processing" ? item?.statusMessage || 'Render in progress...' : 'Render in progress...')
                  : 'Recognition in progress...')}
            </Typography>

            {!isError && (item?.progress !== undefined && item?.progress !== null) && (
              <Typography
                variant="body2"
                sx={{
                  color: 'primary.main',
                  fontWeight: 600,
                  fontSize: 13,
                  textAlign: 'center'
                }}
              >
                {`${item.progress}%`}
              </Typography>
            )}

            {/* Loading Indicator for progress */}
            {!isError && (
              <Box sx={{ mt: 1 }}>
                <CircularProgress
                  size={20}
                  sx={{
                    color: 'primary.main',
                    '& .MuiCircularProgress-circle': {
                      strokeLinecap: 'round',
                    }
                  }}
                />
              </Box>
            )}

            {/* Retry Button for Failed Renders */}
           {/* Retry Button for Failed Renders */}
            {isError && onRetryClick && (
              <Button
                variant="outlined"
                onClick={(e) => {
                  e.stopPropagation();
                  if (item?.id) {
                    onRetryClick(item.id);
                  }
                }}
                disabled={isRetrying}
                sx={{
                  display:"none",
                  mt: 0.5,
                  fontSize: '0.875rem',
                  fontWeight: 500,
                  textTransform: 'none', 
                  py: 0.5,
                  px: 3.5, 
                  borderRadius: '24px', 
                  borderColor: '#E14B4B',
                  borderWidth: '1.5px', 
                  color: '#C63535',
                  '&:hover': {
                    borderColor: '#C63535',
                    borderWidth: '1.5px',
                    backgroundColor: 'rgba(225, 75, 75, 0.08)'
                  },
                  '&:disabled': {
                    borderColor: '#E53E3E',
                    color: '#E53E3E',
                    opacity: 0.6
                  }
                }}
                startIcon={
                  isRetrying ? 
                  <CircularProgress size={16} color="inherit" /> : 
                  <Refresh style={{ fontSize: '1.1rem' }} />
                }
              >
                {isRetrying ? 'Retrying...' : 'Retry'}
              </Button>
            )}
          </Box>
        ) : isLoading || !isVisible ? (
          <SkeletonPulse
            variant="rectangular"
            width="100%"
            height="100%"
            animation="wave"
          />
        ) : (
          <>
            {resolvedImageUrl && !error ? (
              <Box
                sx={{
                  width: "100%",
                  height: "100%",
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  position: 'relative',
                }}
              >
                    {renderType === "video" ? (
                      <video
                        
                        src={resolvedImageUrl}
                        muted
                        preload="metadata"
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                        }}
                      />
                    ) : (
                      <img
                      loading="lazy"
                  src={resolvedImageUrl}
                  alt={title || "Image"}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover'
                  }}
                  onError={(e) => {
                    // If image fails to load, replace with fallback image
                    const target = e.target as HTMLImageElement;
                    target.src = dashboardIcon;
                    target.onerror = null; // Prevent infinite loop if fallback also fails
                  }}
                />)}
                    {renderType === "video" && (
                      <Box
                        sx={{
                          position: "absolute",
                          top: "50%",
                          left: "50%",
                          transform: "translate(-50%, -50%)",
                          width: 56,
                          height: 56,
                          borderRadius: "50%",
                          background: "rgba(0,0,0,0.6)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          backdropFilter: "blur(4px)",
                        }}
                      >
                        <PlayArrow
                          sx={{
                            color: "white",
                            fontSize: 32,
                            ml: "2px", 
                          }}
                        />
                      </Box>
                    )}

                {/* Watermark overlay for free plan users */}
                {/* <WatermarkOverlay
                  show={showWatermark}
                  logoUrl={""}
                  size="small"
                  variant="tiled"
                  opacity={0.6}
                /> */}
                {showWatermark && (
                  <Box 
                    sx={{ 
                      position: 'absolute', top: 10, left: 10, opacity: 0.3,
                      pointerEvents: 'none', userSelect: 'none', fontSize: 10, fontWeight: 800
                    }}
                  >
                    ZLENDO REALTY
                  </Box>
                )}
              </Box>
            ) : error ? (
              <Box
                display="flex"
                justifyContent="center"
                alignItems="center"
                height="100%"
                width="100%"
                bgcolor="grey.200"
              >
                <Typography color="text.secondary">{error}</Typography>
              </Box>
            ) : (
              <Box
                sx={{
                  width: "100%",
                  height: "100%",
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <img
                  src={dashboardIcon}
                  alt="Dashboard"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover'
                  }}
                />
              </Box>
            )}
          </>
        )}
      </ImageContainer>
      <Details>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 1 }}>
          <Box sx={{ flex: 1, minWidth: 0, pr: 0.5 }}>
            {(!renderType || isTitleShown) && (
              <Typography
                variant="body1"
                fontWeight="medium"
                color="text.primary"
                title={title}
                noWrap
                sx={{
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >

                {isTitleShown ? title : isLoading ? (
                  <SkeletonPulse width="100%" animation="wave" />
                ) : (
                  title
                )}
              </Typography>
            )}
            {renderType && (
              <Chip
                label={getRenderTypeDisplayText(renderType)}
                size="small"
                sx={{
                  backgroundColor: 'primary.main',
                  color: 'white',
                  fontSize: '11px',
                  fontWeight: 600,
                  height: '20px',
                }}
              />
            )}
            <Typography
              variant="body2"
              color="text.secondary"
              noWrap
              title={time}
              sx={{
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {/* {isLoading ? (
                <SkeletonPulse width="80%" animation="wave" />
              ) : (
                time
              )} */}
              {time}
            </Typography>
          </Box>
          <Box
            onClick={(e) => e.stopPropagation()}
            sx={{
              flexShrink: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              minWidth: 32,
            }}
          >
            {isLoading && !isError ? (
              <SkeletonPulse
                variant="circular"
                width={32}
                height={32}
                animation="wave"
              />
            ) : (
              isMoreIcon && (
                <>
                  <IconButton
                    size="small"
                    onClick={isError ? () => handleMenuItemClick('Retry') : handleMenuClick}
                    sx={{
                      transition: "transform 0.2s ease",
                      "&:hover": { transform: "scale(1.1)" },
                      color: isError ? '#D32F2F' : 'inherit',
                      bgcolor: isError ? 'rgba(211, 47, 47, 0.04)' : 'transparent'
                    }}
                    title={isError ? "Retry Render" : "More Options"}
                  >
                    {/* {isError ? <Replay /> : <MoreHoriz />} */}
                    {isError ? "" : <MoreHoriz />}
                  </IconButton>

                  <Menu
                    anchorEl={anchorEl}
                    open={Boolean(anchorEl)}
                    onClose={handleMenuClose}
                    PaperProps={{
                      elevation: 3,
                      sx: {
                        mt: 1,
                        minWidth: 180,
                        borderRadius: 1,
                        boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                      },
                    }}
                    transformOrigin={{ horizontal: 'right', vertical: 'top' }}
                    anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {menuActions.map((menuAction, index) => (
                      <MenuItem
                        key={index}
                        onClick={() => handleMenuItemClick(menuAction.action)}
                        disabled={menuAction.disabled}
                      >
                        {menuAction.icon && (
                          <ListItemIcon>
                            {menuAction.icon}
                          </ListItemIcon>
                        )}
                        <ListItemText primary={menuAction.label} />
                      </MenuItem>
                    ))}
                  </Menu>
                </>
              )
            )}
          </Box>
        </Box>
      </Details>
      {/* {status!="Completed" && !isLoading && <StatusBadge>{status}</StatusBadge>} */}

      {/* Confirmation Dialog */}
      <Dialog
        open={confirmDialog.open}
        onClose={handleCancelConfirm}
        maxWidth="xs"
        fullWidth
        onClick={(e) => e.stopPropagation()}
        PaperProps={{
          sx: {
            borderRadius: 3,
          }
        }}
      >
        <DialogTitle sx={{ pb: 1, fontWeight: 600 }}>
          {confirmDialog.title}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {confirmDialog.message}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button
            onClick={(e) => {
              e.stopPropagation();
              handleCancelConfirm();
            }}
            sx={{
              borderRadius: 2,
              textTransform: 'none',
              fontWeight: 600,
              color: 'text.secondary',
              '&:hover': { bgcolor: 'action.hover' }
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={(e) => {
              e.stopPropagation();
              handleConfirmAction();
            }}
            variant="contained"
            disableElevation
            sx={{
              borderRadius: 2,
              textTransform: 'none',
              fontWeight: 600,
              bgcolor: 'primary.main',
              '&:hover': { bgcolor: 'primary.dark' }
            }}
          >
            Confirm
          </Button>
        </DialogActions>
      </Dialog>
    </CardBase>
  );
};

export default CommonGalleryCard;
