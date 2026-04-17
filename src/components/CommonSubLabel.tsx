import { Typography, useTheme } from "@mui/material";
import type { TypographyProps } from "@mui/material";

interface SubLabelProps extends TypographyProps {
  sublabel: string;
  children?: React.ReactNode;
}

/**
 * SubLabel common component
 * Page-level sub label component using theme typography.
 */
const SubLabel: React.FC<SubLabelProps> = ({ sublabel, children, sx, ...props }) => {
  const theme = useTheme();

  return (
    <Typography
      variant="caption"
      component="span"
      sx={{
        fontWeight: theme.typography.fontWeightMedium, // 600 weight
        color: theme.palette.text.secondary,
        fontSize: theme.typography.caption.fontSize,
        lineHeight: theme.typography.caption.lineHeight,
        ...sx,
      }}
      {...props}
    >
      {sublabel}
      {children}
    </Typography>
  );
};

export default SubLabel;
