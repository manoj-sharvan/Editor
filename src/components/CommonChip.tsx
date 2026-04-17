import { Chip, useTheme } from "@mui/material";
import type { ChipProps } from "@mui/material";
import React from "react";

interface CommonChipProps extends ChipProps {
  /**
   * Optional preset for glassmorphic effect
   */
  glass?: boolean;
  customColor?: string;
}

const CommonChip: React.FC<CommonChipProps> = ({
  glass = false,
  sx,
  customColor,
  ...props
}) => {
  const theme = useTheme();

  return (
    <Chip
      sx={{
        fontFamily: theme.typography.fontFamily,
        fontWeight: 600,
        borderRadius: "8px", // Default consistent border radius
        transition: "all 0.2s ease-in-out",
        ...(customColor && {
          backgroundColor: customColor,
          color: "#fff", // ✅ enforce white text
        }),
        ...(glass && {
          bgcolor: "rgba(255, 255, 255, 0.15)",
          color: "white",
          backdropFilter: "blur(8px)",
          border: "1px solid rgba(255, 255, 255, 0.1)",
          "& .MuiChip-icon": { color: "white" },
        }),
        ...sx,
      }}
      {...props}
    />
  );
};

export default CommonChip;
