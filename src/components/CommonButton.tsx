import React, { forwardRef } from "react";
import { Button, CircularProgress, Typography } from "@mui/material";

interface Buttonfield {
  name: string;
  onClick?: (e: any, value?: any) => any;
  variant?: 'outlined' | 'text' | 'contained';
  size?: 'small' | 'medium' | 'large';
  color?: 'primary' | 'secondary' | 'inherit' | 'success' | 'error';
  disabled?: boolean | undefined;
  startIcon?: React.ReactNode;
  endIcon?: React.ReactNode;
  disableElevation?: boolean;
  href?: string;
  target?: string;
  type?: 'button' | 'submit' | 'reset';
  fullWidth?: boolean;
  loading?: boolean;
  rounded?: boolean;
  className?: string;
  valuePass?: any;
  ref?: any;
  sx?: any;
  form?: string;
  width?: string;
}

const CommonButton = forwardRef<HTMLButtonElement, Buttonfield>((props, ref) => {

  const {
    name = "",
    onClick,
    variant = 'contained',
    size = 'medium',
    color = 'primary',
    disabled,
    startIcon,
    endIcon,
    disableElevation = true,
    type = 'button',
    fullWidth,
    loading,
    className,
    valuePass,
    sx,
    form,
    width,
  } = props

  const handleClick = (e: any) => {
    if (onClick) {
      if (valuePass !== undefined) {
        onClick(e, valuePass)
      } else {
        onClick(e)
      }
    }
  }
  return (
    <Button id={`button-id-${name}`} key={`button-id-${name}`} onClick={handleClick} disableElevation={disableElevation} className={className} type={type} startIcon={startIcon} endIcon={endIcon} disabled={disabled || loading} size={size} fullWidth={fullWidth} color={color} variant={variant} ref={ref} sx={{ ...sx, width: width || sx?.width }} form={form} >
      {loading && <><CircularProgress size={24} color="inherit" />
        <span style={{ padding: "2px" }}>{`  `}</span>
      </>}
      {<Typography sx={{ whiteSpace: "nowrap", textTransform: 'capitalize' }}>{name}</Typography>}
    </Button>
  );
});

export default CommonButton;