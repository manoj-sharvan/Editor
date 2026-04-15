import { TextField, InputAdornment } from "@mui/material";
import React from "react";
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';

interface CommonNumberFieldProps extends React.ComponentProps<typeof TextField> {
  withIcon?: React.ReactNode | 'expand';
  step?: number | string;
  min?: number | string;
  max?: number | string;
  readOnly?: boolean;
}

const CommonNumberField: React.FC<CommonNumberFieldProps> = ({
  withIcon,
  InputProps,
  step = 'any',
  min,
  max,
  readOnly,
  ...props
}) => {
  return (
    <TextField
      fullWidth
      variant="outlined"
      margin="normal"
      type="number"
      InputProps={{
        ...InputProps,
        readOnly, // Pass readOnly to InputProps
        inputProps: {
          ...InputProps?.inputProps,
          step,
          min,
          max,
        },
        endAdornment: withIcon ? (
          <InputAdornment position="end">
            {withIcon === 'expand' ? <ExpandMoreIcon /> : withIcon}
          </InputAdornment>
        ) : (
          InputProps?.endAdornment
        ),
      }}
      {...props}
    />
  );
};

export default CommonNumberField;