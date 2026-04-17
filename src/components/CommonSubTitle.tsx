import React from "react";
import { Typography, useTheme } from "@mui/material";
import type { TypographyProps } from "@mui/material";

interface SubTitleProps extends TypographyProps {
    subtitle: string;
    children?: React.ReactNode;
}

const SubTitle: React.FC<SubTitleProps> = ({ subtitle, sx, ...props }) => {
    const theme = useTheme();
    return (
        <Typography
        variant="subtitle1"
        sx={{
            fontWeight: theme.typography.subtitle1.fontWeight,
            color: theme.palette.text.primary,
            fontSize: theme.typography.subtitle1.fontSize,
            letterSpacing: theme.typography.subtitle1.letterSpacing,
            mb: 2,
            ...sx,
        }}
        {...props}
        >
        {subtitle}
        </Typography>
    );
    };

    export default SubTitle;
