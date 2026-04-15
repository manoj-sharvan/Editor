import {
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Typography,
  Box,
  useTheme,
  type SxProps,
  type Theme
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
 
interface CommonAccordionProps {
  /**
   * The title of the accordion
   */
  title: string;
  /**
   * Optional secondary text to display in the header
   */
  secondaryText?: string ;
  /**
   * Optional subtitle text to display in the header (alias for secondaryText)
   */
  subtitle?: string ;
  /**
   * Optional label text to display above the title
   */
  label?: string ;
  /**
   * Optional description text to display below the title
   */
  description?: string;
  /**
   * The content to display when the accordion is expanded
   */
  children: React.ReactNode;
  /**
   * Whether the accordion is expanded by default (for uncontrolled mode)
   */
  defaultExpanded?: boolean;
  /**
   * Controlled expansion state
   */
  expanded?: boolean;
  /**
   * Callback fired when the expansion state changes
   */
  onChange?: (event: React.SyntheticEvent, isExpanded: boolean) => void;
  /**
   * Whether to show a colored dot in the header
   */
  showDot?: boolean ;
  /**
   * The color of the dot
   */
  dotColor?: string ;
  /**
   * Custom styles for the root Accordion component
   */
  sx?: SxProps<Theme>;
  /**
   * Custom styles for the AccordionSummary component
   */
  summarySx?: SxProps<Theme>;
  /**
   * Custom styles for the AccordionDetails component
   */
  detailsSx?: SxProps<Theme>;
  /**
   * Whether to remove the padding from the details section
   */
  disableDetailsPadding?: boolean;
  /**
   * Whether to show the border top in details
   */
  showDetailsBorderTop?: boolean;
}

const CommonAccordion: React.FC<CommonAccordionProps> = ({
  title,
  secondaryText,
  subtitle,
  label,
  description,
  children,
  defaultExpanded = true,
  expanded,
  onChange,
  sx,
  summarySx,
  detailsSx,
  showDot = false,
  dotColor,
  disableDetailsPadding = true,
  showDetailsBorderTop = true,
}) => {
  const theme = useTheme();
  const activeDotColor = dotColor || theme.palette.primary.main;
  const activeSubtitle = subtitle || secondaryText;

  return (
    <Accordion
      disableGutters
      elevation={0}
      defaultExpanded={defaultExpanded}
      expanded={expanded}
      onChange={onChange}
      sx={{
        backgroundColor: theme.palette.background.paper,
        borderRadius: '16px !important',
        mb: 1,
        border: `1px solid ${theme.palette.divider}`,
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.02)',
        overflow: 'hidden',
        transition: 'all 0.3s ease',
        '&:hover': {
          boxShadow: '0 8px 30px rgba(0, 0, 0, 0.05)',
          borderColor: theme.palette.primary.light
        },
        '&:before': { display: 'none' },
        ...sx
      }}
    >
      <AccordionSummary
        expandIcon={
          <Box sx={{
            backgroundColor: `${theme.palette.primary.main}1a`, // 10% opacity
            borderRadius: '50%',
            width: 32,
            height: 32,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <ExpandMoreIcon sx={{ color: theme.palette.primary.main, fontSize: 20 }} />
          </Box>
        }
        sx={{
          px: 2,
          py: 1,
          transition: 'background-color 0.3s ease',
          '& .MuiAccordionSummary-content': {
            margin: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%'
          },
          ...summarySx
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', flex: 1 }}>
          {showDot && (
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: activeDotColor,
                mr: 2,
                boxShadow: `0 0 10px ${activeDotColor}66`
              }}
            />
          )}
          <Box sx={{ display: 'flex', flexDirection: 'column' }}>
            {label && (
              <Typography
                variant="caption"
                sx={{
                  color: theme.palette.primary.main,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: 1,
                  fontSize: '0.65rem',
                  mb: 0.25
                }}
              >
                {label}
              </Typography>
            )}
            <Typography
              variant="h6"
              sx={{
                fontWeight: 800,
                color: theme.palette.text.primary,
                fontSize: '1.1rem',
                fontFamily: theme.typography.fontFamily,
              }}
            >
              {title}
            </Typography>
            {description && (
              <Typography
                variant="body2"
                sx={{
                  color: theme.palette.text.secondary,
                  fontSize: '0.75rem',
                  mt: 0.25
                }}
              >
                {description}
              </Typography>
            )}
          </Box>
        </Box>

        {activeSubtitle && (
          <Typography
            sx={{
              color: theme.palette.text.secondary,
              fontSize: '0.875rem',
              fontFamily: theme.typography.fontFamily,
              ml: 2,
              mr: 1,
              whiteSpace: 'nowrap'
            }}
          >
            {activeSubtitle}
          </Typography>
        )}
      </AccordionSummary>
      <AccordionDetails 
        sx={{ 
          p: disableDetailsPadding ? 0 : 2, 
          borderTop: showDetailsBorderTop ? `1px solid ${theme.palette.divider}` : 'none',
          ...detailsSx 
        }}
      >
        {children}
      </AccordionDetails>
    </Accordion>
  );
};

export default CommonAccordion;
