import React from "react";
import { Box } from "@mui/material";
import { styled, useTheme } from "@mui/material/styles";

interface CommonToggleSwitchProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  labels: [string, string];
  disabled?: boolean;
  size?: "small" | "medium" | "large";
  sx?: any;
}

const ToggleContainer = styled(Box, { shouldForwardProp: p => p !== 'disabled' })<{ disabled?: boolean }>(({ theme, disabled }) => ({
  display: "inline-grid",
  gridTemplateColumns: "1fr 1fr",
  position: "relative",
  borderRadius: 18,
  background: disabled ? theme.palette.action.disabledBackground : theme.palette.background.paper,
  opacity: disabled ? 0.6 : 1,
  pointerEvents: disabled ? "none" : "auto", 
   border: `1px solid ${theme.palette.divider}`,
  height: 36, // reduced height
  minWidth: 120, // generic fallback
  padding: 2,
}))

const sizeMap = {
  small: { height: 36, minWidth: 120 },
  medium: { height: 44, minWidth: 160 },
  large: { height: 52, minWidth: 200 },
};


const SlidingHighlight = styled(Box, {
  shouldForwardProp: (prop) =>
    prop !== "highlightPosition" && prop !== "color" && prop !== "disabled",
})<{
  highlightPosition: "left" | "right";
  color: string;
  disabled?: boolean;
}>(({ highlightPosition,  color, disabled, theme }) => ({
  position: "absolute",
  top: 2,
  bottom: 2,
  width: "calc(50% - 2px)",
  left: highlightPosition === "left" ? 2 : "50%",
  background: disabled ? theme.palette.action.disabled : color,
  borderRadius: 16,
  transition: "left 0.28s cubic-bezier(0.4,0,0.2,1), background .18s",
  zIndex: 1,
}));

const ToggleLabel = styled(Box)<{ selected: boolean }>(({ selected, theme }) => ({
  zIndex: 2,
  cursor: "pointer",
  userSelect: "none",
  textAlign: "center",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: selected ? 600 : 500,
  fontSize: 14,
  color: selected ? theme.palette.primary.contrastText : theme.palette.text.secondary,
  transition: "color .22s",
  padding: "0 16px",
  whiteSpace: "nowrap",
}));

const CommonToggleSwitch: React.FC<CommonToggleSwitchProps> = ({
  id,
  value,
  onChange,
  labels,
  disabled,
  size = "small",
  sx,
}) => {
  const theme = useTheme();
  const { height, minWidth } = sizeMap[size];
  const leftSelected = value === labels[0];
  return (

    <ToggleContainer id={id} sx={{ height, minWidth, ...sx }}  disabled={disabled}>
      <SlidingHighlight
        highlightPosition={leftSelected ? "left" : "right"}
        color={theme.palette.primary.main}
        disabled={disabled}
      />

      {[0, 1].map((idx) => (
        <ToggleLabel
          key={labels[idx]}
          selected={value === labels[idx]}
          onClick={() => {
            if (value !== labels[idx]) onChange(labels[idx]);
          }}
        >
          {labels[idx]}
        </ToggleLabel>
      ))}
    </ToggleContainer >
  );
};

export default CommonToggleSwitch;
