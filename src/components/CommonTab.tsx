import React from "react";
import { Tabs, Tab, Box, styled, alpha } from "@mui/material";
import type { SxProps, Theme } from "@mui/material";

export interface TabItem {
  /** Unique value/identifier for the tab */
  value: any;
  /** Label text for the tab */
  label: string;
  /** Optional icon for the tab */
  icon?: React.ReactElement;
  /** Disable the tab */
  disabled?: boolean;
}

interface CommonTabProps {
  /** List of tabs to display */
  tabs: TabItem[];
  /** Current active tab value */
  value: any;
  /** Callback on tab change */
  onChange: (event: React.SyntheticEvent, newValue: any) => void;
  /** Whether the tabs should take full width */
  fullWidth?: boolean;
  /** Optional orientation */
  orientation?: "horizontal" | "vertical";
  /** Optional sx for the outer container */
  sx?: SxProps<Theme>;
  /** Optional sx for the Tabs component */
  tabsSx?: SxProps<Theme>;
  /** Optional sx for individual Tab components */
  tabSx?: SxProps<Theme>;
  /** Whether to show a border at the bottom */
  showDivider?: boolean;
  /** Optional color overrides for active state */
  activeColor?: string;
}

const StyledTabs = styled(Tabs, {
  shouldForwardProp: (prop) => prop !== "activeColor",
})<{ activeColor?: string }>(({ theme, activeColor, orientation }) => {
  const primaryColor = activeColor || theme.palette.primary.main;

  return {
    minHeight: 48,
    "& .MuiTabs-indicator": {
      height: 3,
      borderRadius: "3px 3px 0 0",
      backgroundColor: primaryColor,
      boxShadow: `0 -1px 10px ${alpha(primaryColor, 0.5)}`,
    },
    ...(orientation === "vertical" && {
      borderRight: `1px solid ${theme.palette.divider}`,
      "& .MuiTabs-indicator": {
        width: 3,
        height: "auto",
        borderRadius: "0 3px 3px 0",
        left: 0,
        right: "auto",
      },
    }),
  };
});

const StyledTab = styled(Tab, {
  shouldForwardProp: (prop) => prop !== "activeColor",
})<{ activeColor?: string }>(({ theme, activeColor }) => {
  const primaryColor = activeColor || theme.palette.primary.main;

  return {
    textTransform: "none",
    fontWeight: 600,
    fontSize: "0.95rem",
    minHeight: 48,
    minWidth: 100,
    padding: "12px 20px",
    transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
    color: theme.palette.text.secondary,
    opacity: 0.7,

    "&:hover": {
      color: primaryColor,
      opacity: 1,
      backgroundColor: alpha(primaryColor, 0.04),
    },

    "&.Mui-selected": {
      color: primaryColor,
      opacity: 1,
    },

    "& .MuiTab-iconWrapper": {
      marginBottom: "0 !important",
      marginRight: theme.spacing(1),
    },
  };
});

/**
 * CommonTab - A premium, reusable tab component with an elegant underline style.
 */
const CommonTab: React.FC<CommonTabProps> = ({
  tabs,
  value,
  onChange,
  fullWidth = false,
  orientation = "horizontal",
  sx,
  tabsSx,
  tabSx,
  showDivider = true,
  activeColor,
}) => {
  return (
    <Box
      sx={{
        width: fullWidth ? "100%" : "auto",
        borderBottom: showDivider ? 1 : 0,
        borderColor: "divider",
        ...sx,
      }}
    >
      <StyledTabs
        value={value}
        onChange={onChange}
        variant={fullWidth ? "fullWidth" : "scrollable"}
        scrollButtons="auto"
        orientation={orientation}
        activeColor={activeColor}
        sx={tabsSx}
      >
        {tabs.map((tab) => (
          <StyledTab
            key={tab.value}
            label={tab.label}
            value={tab.value}
            icon={tab.icon}
            iconPosition="start"
            disabled={tab.disabled}
            activeColor={activeColor}
            sx={tabSx}
          />
        ))}
      </StyledTabs>
    </Box>
  );
};

export default CommonTab;
