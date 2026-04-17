import React from "react";
import { Typography, useTheme } from "@mui/material";
import type { TypographyProps } from "@mui/material";

interface DescriptionProps extends TypographyProps {
  description: string;
  children?: React.ReactNode;
}

/**
 * Description common component
 * Page-level description component using theme typography.
 */
const Description: React.FC<DescriptionProps> = ({ description, children, sx, ...props }) => {
  const theme = useTheme();

  return (
    <Typography
      variant="body1"
      component="p"
      sx={{
        fontWeight: theme.typography.fontWeightRegular, // 400 weight
        color: theme.palette.text.secondary,
        fontSize: theme.typography.body1.fontSize,
        lineHeight: theme.typography.body1.lineHeight,
        ...sx,
      }}
      {...props}
    >
      {description}
      {children}
    </Typography>
  );
};

export default Description;
