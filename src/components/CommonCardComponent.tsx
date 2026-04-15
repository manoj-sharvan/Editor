import React from "react";
import { Box, Divider, useTheme } from "@mui/material";
import type { BoxProps } from "@mui/material";

import CommonPageTitle from "./CommonPageTitle.tsx";
import Label from "./CommonLabel";
import SubLabel from "./CommonSubLabel";

const getCurrencySymbolFromCountry = (country: string) => {
  if (country === "India") return "₹";
  return "$";
};

interface CommonComponentCardProps extends Omit<BoxProps, "color"> {
  /** Top label in overline style */
  title: string;
  /** numeric value to be formatted */
  value: number;
  /** Country name or currency symbol directly */
  countryName?: string;
  /** Custom color for the title text (optional) */
  titleColor?: string;
  /** Custom color for the large value text (optional) */
  valueColor?: string;
  /** Custom background color for the card (optional) */
  bgColor?: string;
  /** If true, shows a thick primary-colored border on the left */
  showSideLine?: boolean;
  /** Custom color for the side line (optional) */
  sideLineColor?: string;
  /** If true, shows the divider line */
  showDivider?: boolean;
  /** Array of detail items for the footer grid */
  items?: { label: string; value: number | string; labelColor?: string; isCurrency?: boolean }[];
}

/** Formats a numeric string or number with commas based on Indian System (en-IN) */
const formatNumberWithCommas = (value: number | string): string => {
  const num = typeof value === "string" ? parseFloat(value.replace(/,/g, "")) : value;
  if (isNaN(num)) return String(value);
  return num.toLocaleString("en-IN");
};

/** 
 * Helper to format a numeric value based on Indian numbering system:
 * - >= 1,00,00,000 -> Crore
 * - >= 1,00,000    -> Lakh
 * - >= 1,000      -> Thousand
 */
const formatValue = (value: string | number): string => {
  const num = typeof value === "string" ? parseFloat(value.replace(/,/g, "")) : value;
  if (isNaN(num)) return String(value);

  if (num >= 10000000) return `${(num / 10000000).toFixed(2)} Crore`;
  if (num >= 100000)   return `${(num / 100000).toFixed(2)} Lakh`;
  
  return formatNumberWithCommas(num);
};



/**
 * CommonCardComponent
 * A premium summary card with an optional side border, divider, and data grid.
 */
const CommonCardComponent: React.FC<CommonComponentCardProps> & { getcurrencySymbol?: (country: string) => string } = ({
  title,
  value,
  titleColor,
  valueColor,
  countryName = "India",
  bgColor,
  showSideLine = true,
  sideLineColor,
  showDivider = true,
  items = [],
  sx,
  ...props
}) => {
  const theme = useTheme();
  
  // 1. Format the numeric value using our helper (adds units like Lakh/Crore)
  const formattedValue = formatValue(value);
  
  // 2. Wrap it with the currency symbol based on country code
  const currencySymbol = getCurrencySymbolFromCountry(countryName);
  
  // 3. Only show currency if country name is passed explicitly
  const displayValue = countryName !== undefined
    ? `${currencySymbol}${formattedValue}`
    : formattedValue;

  const effectiveSideLineColor = sideLineColor || theme.palette.primary.dark;
  const hasItems = items && items.length > 0;

  return (
    <Box
      sx={{
        backgroundColor: bgColor || "background.paper",
        borderRadius: 1,
        border: "1px solid",
        borderColor: "divider",
        borderLeft: showSideLine ? `6px solid ${effectiveSideLineColor}` : "1px solid",
        borderLeftColor: showSideLine ? effectiveSideLineColor : "divider",
        p: 2.5,
        display: "flex",
        flexDirection: "column",
        gap: 1.5,
        boxShadow: "0px 2px 8px rgba(0, 0, 0, 0.05)",
        minWidth: 300,
        height: "min-content",
        ...sx,
      }}
      {...props}
    >
      <Label
        label={title}
        sx={{
          color: theme.palette.text.primary,
          textTransform: "overline",
          display: "block",
        }}
      />

      <CommonPageTitle
        pagetitle={displayValue}
        sx={{
          color:theme.palette.text.primary,
          mb: hasItems ? 0.5 : 0,
        }}
      />

      {hasItems && showDivider && (
        <Divider sx={{ opacity: 0.6 }} />
      )}

      {hasItems && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 2,
            mt: 0.5,
          }}
        >
          {items.map((item, index) => {
            // Add commas for numeric footer values too
            const displayItemValue = typeof item.value === "number" || (!isNaN(Number(item.value)) && String(item.value).trim() !== "")
              ? formatNumberWithCommas(item.value) 
              : item.value;

            const itemValue = String(item.isCurrency 
              ? `${getCurrencySymbolFromCountry(countryName)}${displayItemValue}` 
              : displayItemValue);

            return (
              <Box key={index}>
                <SubLabel
                  sublabel={item.label}
                  sx={{
                    color:theme.palette.text.secondary,
                    display: "block",
                    mb: 0.25,
                  }}
                />
                <Label
                  label={itemValue}
                  sx={{
                    fontWeight: theme.typography.fontWeightBold,
                    color: theme.palette.text.primary,
                    display: "block",
                  }}
                />
              </Box>
            );
          })}
        </Box>
      )}
    </Box>
  );
};

// Define static method for the component
// Static helper for currency symbol
(CommonCardComponent as any).getcurrencySymbol = getCurrencySymbolFromCountry;

export default CommonCardComponent;
