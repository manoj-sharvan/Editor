import { Tooltip, useTheme, Zoom } from "@mui/material";
import type { TooltipProps } from "@mui/material";
import React from "react";

interface TooltipWrapperProps extends TooltipProps { }

const TooltipWrapper: React.FC<TooltipWrapperProps> = ({
  children,
  title,
  placement = "bottom",
  arrow = true,
  ...props
}) => {
  const theme = useTheme();

  return (
    <Tooltip
      title={title}
      placement={placement}
      arrow={arrow}
      TransitionComponent={Zoom}
      TransitionProps={{ timeout: 300 }}
      slotProps={{
        tooltip: {
          sx: {
            backgroundColor: "rgba(15, 23, 42, 0.9)",
            color: "#ffffff",
            boxShadow: "0 4px 20px rgba(34, 32, 32, 0.15)",
            fontSize: "0.75rem",
            fontWeight: 600,
            padding: "8px 12px",
            borderRadius: "8px",
            backdropFilter: "blur(8px)",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            fontFamily: theme.typography.fontFamily,
            letterSpacing: "0.02em",
          },
        },
        arrow: {
          sx: {
            color: "rgba(15, 23, 42, 0.9)",
          },
        },
      }}
      {...props}
    >
      {children}
    </Tooltip>
  );
};

export default TooltipWrapper;
