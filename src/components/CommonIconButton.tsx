import React from "react";
import {
  Box,
  IconButton,
  keyframes,
  Tooltip,
  useTheme,
} from "@mui/material";
import type { IconButtonProps, TooltipProps } from "@mui/material";

interface CommonIconButtonProps extends IconButtonProps {
  tooltip?: string;
  tooltipProps?: Omit<TooltipProps, "children" | "title">;
  notification?: boolean;
}

const ping = keyframes`
  0% {
    transform: scale(1);
    opacity: 1;
  }
  75%, 100% {
    transform: scale(2);
    opacity: 0;
  }
`;

const CommonIconButton = React.forwardRef<HTMLButtonElement, CommonIconButtonProps>(({
  tooltip,
  tooltipProps,
  sx,
  children,
  notification = false,
  ...props
}, ref) => {
  const theme = useTheme();

  const baseButton = (
    <IconButton
      ref={ref}
      sx={{
        cursor: "pointer",
        // border: "1px solid #ccc",
        backgroundColor: "background.paper",
        "&:hover": {
          backgroundColor: theme.palette.action.hover,
        },
        ...sx,
      }}
      {...props}
    >
      {children}
    </IconButton>
  );

  const buttonWithNotification = (
    <Box sx={{ position: "relative", display: "inline-flex" }}>
      {baseButton}
      <Box sx={{ position: "absolute", top: 0, right: 4, width: 8, height: 8 }}>
        <Box
          sx={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "100%",
            height: "100%",
            borderRadius: "50%",
            backgroundColor: theme.palette.error.main,
            animation: `${ping} 1.4s cubic-bezier(0, 0, 0.2, 1) infinite`,
          }}
        />
        <Box
          sx={{
            position: "relative",
            width: "8px",
            height: "8px",
            borderRadius: "50%",
            backgroundColor: theme.palette.error.main,
          }}
        />
      </Box>
    </Box>
  );

  const buttonContent = notification ? buttonWithNotification : baseButton;

  return tooltip ? (
    <Tooltip title={tooltip} {...tooltipProps}>
      {buttonContent}
    </Tooltip>
  ) : (
    buttonContent
  );
});

CommonIconButton.displayName = 'CommonIconButton';

export default CommonIconButton;
