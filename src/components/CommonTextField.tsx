import { TextField, InputAdornment } from "@mui/material";
import React from "react";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";

interface CommonTextFieldProps extends React.ComponentProps<typeof TextField> {
  withIcon?: React.ReactNode;
  readOnly?: boolean;
}

const CommonTextField: React.FC<CommonTextFieldProps> = ({
  withIcon,
  InputProps,
  readOnly,
  ...props
}) => {
  // Destructure endAdornment to avoid duplication when spreading InputProps
  const { endAdornment, ...restInputProps } = InputProps || {};

  return (
    <TextField
      fullWidth
      variant="outlined"
      margin="normal"
      InputProps={{
        ...restInputProps,
        readOnly: readOnly,
        sx: {
          // height: '46px', // Original height
          '& .MuiInputBase-input': {
            color: readOnly ? '#1E293B' : 'inherit', // Darker text for readOnly
            WebkitTextFillColor: readOnly ? '#1E293B' : 'inherit',
          },
          '& .MuiInputLabel-root': {
            color: '#94A3B8',
          },
          ...restInputProps?.sx,
        },
        endAdornment: withIcon ? (
          <InputAdornment position="end">
            {withIcon === "expand" ? <ExpandMoreIcon /> : withIcon}
          </InputAdornment>
        ) : (
          endAdornment
        ),
      }}
      {...props}
    />
  );
};

export default CommonTextField;
