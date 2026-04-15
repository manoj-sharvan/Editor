// src/components/common/CommonGalleryGrid.tsx
import { Box } from "@mui/material";
import type { BoxProps } from "@mui/material";
import React from "react";

const StyledGrid = ({ children, ...props }: CommonGalleryGridProps) => (
  <Box
    sx={{
      display: "grid",
      gridTemplateColumns: {
        xs: "repeat(1, 1fr)",
        sm: "repeat(2, 1fr)",
        md: "repeat(4, 1fr)",
        lg: "repeat(4, 1fr)",
        xl: "repeat(4, 1fr)",
      },
      gap: 3,
      width: "100%",
    }}
    {...props}
  >
    {children}
  </Box>
);

interface CommonGalleryGridProps extends BoxProps {
  children: React.ReactNode;
}

// Renamed for clarity to avoid confusion with the styled component.
const CommonGalleryGrid: React.FC<CommonGalleryGridProps> = ({
  children,
  ...props
}) => {
  return <StyledGrid {...props}>{children}</StyledGrid>;
};

export default CommonGalleryGrid;
