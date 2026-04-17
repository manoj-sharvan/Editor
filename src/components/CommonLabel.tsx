import React from "react";
import { Typography, useTheme } from "@mui/material";
import type { TypographyProps } from "@mui/material";

interface LabelProps extends TypographyProps {
  label: string;
  children?: React.ReactNode;
}

//Label common component
//Page-level label component using theme typography.
const Label: React.FC<LabelProps> = ({ label, children, sx, ...props }) => {
  const theme = useTheme();

  return (
    <Typography
      variant="body2"
      component="span"
      sx={{
        fontWeight: theme.typography.fontWeightMedium, // 600 weight
        color: theme.palette.text.primary,
        fontSize: theme.typography.body2.fontSize,
        lineHeight: theme.typography.body2.lineHeight,
        ...sx,
      }}
      {...props}
    >
      {label}
      {children}
    </Typography>
  );
};

export default Label;
