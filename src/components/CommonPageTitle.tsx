import React from "react";
import { Typography, useTheme } from "@mui/material";
import type { TypographyProps } from "@mui/material";

interface CommonPageTitleProps extends TypographyProps {
    pagetitle: string;
    children?: React.ReactNode;
}

/**
 * CommonPageTitle component
 * Uses the h2 sizing with custom typography for prominent headers.
 */
const CommonPageTitle: React.FC<CommonPageTitleProps> = ({ pagetitle, children, sx, ...props }) => {
    const theme = useTheme();
    
    return (
        <Typography
            variant="h2"
            sx={{
                fontWeight: theme.typography.h2.fontWeight || 800,
                color: theme.palette.text.primary,
                fontSize: "18px",
                letterSpacing: theme.typography.h2.letterSpacing || "0.02em",
                mb: 0,
                ...sx,
            }}
            {...props}
        >
            {pagetitle}
            {children}
        </Typography>
    );
};
    
export default CommonPageTitle;