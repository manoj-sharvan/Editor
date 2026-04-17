import React from "react";
import {
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  type SelectProps,
  useTheme,
  FormHelperText,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";

type CommonSelectProps = SelectProps & {
  options?: any[];
  label?: string;
  placeholder?: string;
  error?: boolean;
  helperText?: string;
  required?: boolean;
  formControlProps?: any;
  optionLabelKey?: string;
  optionValueKey?: string;
  readOnly?: boolean;
};

const CommonSelect: React.FC<CommonSelectProps> = ({
  options = [],
  label,
  placeholder,
  error,
  helperText,
  required,
  formControlProps,
  optionLabelKey,
  optionValueKey,
  readOnly,
  ...props
}) => {
  const theme = useTheme();
  const selectId =
    props.id ||
    `common-select-${label?.toLowerCase().replace(/\s+/g, "-") || "select"}`;

  return (
    <FormControl
      sx={{
        backgroundColor: readOnly || props.disabled ? "#F8FAFC" : theme.palette.background.paper,
        borderRadius: "12px",
        ...formControlProps,
      }}
      error={error}
      disabled={props.disabled || readOnly}
      fullWidth
    >
      {label && (
        <InputLabel id={`${selectId}-label`} required={required}>
          {label}
        </InputLabel>
      )}
      <Select
        labelId={`${selectId}-label`}
        id={selectId}
        label={label}
        displayEmpty={!!placeholder}
        renderValue={
          placeholder
            ? (selected: any) => {
              if (
                !selected ||
                (Array.isArray(selected) && selected.length === 0)
              ) {
                return (
                  <span style={{ color: theme.palette.text.disabled }}>
                    {placeholder}
                  </span>
                );
              }

              if (props.multiple && Array.isArray(selected)) {
                return selected
                  .map((val) => {
                    const opt = options.find((o) => {
                      const optValue = optionValueKey ? o[optionValueKey] : o.value;
                      return optValue === val;
                    });
                    return opt ? (optionLabelKey ? opt[optionLabelKey] : opt.label) : val;
                  })
                  .join(", ");
              }

              const selectedOption = options.find((opt) => {
                const optValue = optionValueKey ? opt[optionValueKey] : opt.value;
                return optValue === selected;
              });

              return selectedOption
                ? optionLabelKey
                  ? selectedOption[optionLabelKey]
                  : selectedOption.label
                : selected;
            }
            : undefined
        }
        IconComponent={ExpandMoreIcon}
        inputProps={{ readOnly }}
        {...props}
      >
        {options.map((option, index) => {
          const itemLabel = optionLabelKey ? option[optionLabelKey] : option.label;
          const itemValue = optionValueKey ? option[optionValueKey] : option.value;
          const itemKey = optionValueKey ? option[optionValueKey] : (option.key || index);

          return (
            <MenuItem key={itemKey} value={itemValue}>
              {itemLabel}
            </MenuItem>
          );
        })}
      </Select>
      {helperText && <FormHelperText>{helperText}</FormHelperText>}
    </FormControl>
  );
};

export default CommonSelect;
