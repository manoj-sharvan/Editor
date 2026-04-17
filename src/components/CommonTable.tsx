import React from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Box,
  Typography,
  Stack,
  IconButton,
  Menu,
  MenuItem,
  alpha,
  styled,
  useTheme,
} from "@mui/material";
import type { MenuProps } from "@mui/material";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import EditIcon from "@mui/icons-material/Edit";
import VisibilityIcon from "@mui/icons-material/Visibility";
import DeleteIcon from "@mui/icons-material/Delete";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import PowerSettingsNewIcon from "@mui/icons-material/PowerSettingsNew";
import RemoveCircleOutlineIcon from "@mui/icons-material/RemoveCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";

// Interface for column definition
export interface ITableColumn {
  Field: string;
  DisplayName: string;
  align?: "left" | "center" | "right";
  width?: string | number;
  render?: (row: any, index: number) => React.ReactNode;
  type?: "string" | "number" | "bool" | "button";
}

interface CommonTableProps {
  rowData: any[];
  columns: (ITableColumn | string)[];
  style?: any;
  handleAction?: (row: any, action: string, index: number) => void;
  isEdit?: boolean;
  isView?: boolean;
  isDelete?: boolean;
  showDeleteButton?: boolean;
  disableAction?: boolean;
  statusIdMapping?: Record<string, string>;
  isDownload?: boolean;
  table_name?: string;
  noDataMessage?: string;
  stickyHeader?: boolean;
  headerSx?: any;
  height?: string | number;
}

const StyledMenu = styled((props: MenuProps) => (
  <Menu
    elevation={0}
    anchorOrigin={{
      vertical: "bottom",
      horizontal: "right",
    }}
    transformOrigin={{
      vertical: "top",
      horizontal: "right",
    }}
    {...props}
  />
))(({ theme }) => ({
  "& .MuiPaper-root": {
    borderRadius: 8,
    marginTop: theme.spacing(1),
    minWidth: 150,
    color: theme.palette.text.primary,
    boxShadow:
      "rgb(255, 255, 255) 0px 0px 0px 0px, rgba(0, 0, 0, 0.05) 0px 0px 0px 1px, rgba(0, 0, 0, 0.1) 0px 10px 15px -3px, rgba(0, 0, 0, 0.05) 0px 4px 6px -2px",
    "& .MuiMenu-list": {
      padding: "4px 0",
    },
    "& .MuiMenuItem-root": {
      fontSize: "0.875rem",
      fontWeight: 500,
      fontFamily: "'Nunito', sans-serif",
      gap: theme.spacing(1.5),
      "& .MuiSvgIcon-root": {
        fontSize: 18,
        color: theme.palette.text.secondary,
      },
      "&:active": {
        backgroundColor: alpha(theme.palette.primary.main, theme.palette.action.selectedOpacity),
      },
    },
  },
}));

const CommonTable: React.FC<CommonTableProps> = ({
  rowData,
  columns,
  style,
  handleAction,
  isEdit,
  isView,
  isDelete,
  showDeleteButton,
  disableAction,
  statusIdMapping,
  isDownload, // Placeholder for future export functionality
  table_name,
  noDataMessage = "No Records Found",
  stickyHeader = true,
  headerSx,
  height = "100%",
}) => {
  const theme = useTheme();
  const [anchorEl, setAnchorEl] = React.useState<{ [key: number]: HTMLElement | null }>({});

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>, index: number) => {
    setAnchorEl((prev) => ({
      ...prev,
      [index]: event.currentTarget,
    }));
  };

  const handleClose = (index: number) => {
    setAnchorEl((prev) => ({
      ...prev,
      [index]: null,
    }));
  };

  const getFieldValue = (row: any, column: ITableColumn | string) => {
    const field = typeof column === "object" ? column.Field : column;
    return row[field];
  };

  const getColumnKey = (column: ITableColumn | string) => {
    return typeof column === "object" ? column.Field : column;
  };

  const getColumnDisplayName = (column: ITableColumn | string) => {
    return typeof column === "object" ? column.DisplayName : column;
  };

  return (
    <Stack spacing={2} sx={{ width: "100%", height: height, overflow: "hidden", ...style }}>
      {/* Table Container with Flex to fill space */}
      <TableContainer
        component={Paper}
        elevation={0}
        sx={{
          borderRadius: "12px",
          border: "1px solid #E5E7EB",
          boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)",
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflow: "auto", // Allows scrolling on the container
          bgcolor: "#FFFFFF",
          "&::-webkit-scrollbar": {
            width: "8px",
            height: "8px",
          },
          "&::-webkit-scrollbar-thumb": {
            backgroundColor: "#E5E7EB",
            borderRadius: "4px",
          },
          "&::-webkit-scrollbar-track": {
            backgroundColor: "#F9FAFB",
          },
        }}
      >
        <Table stickyHeader={stickyHeader} aria-label={table_name || "common table"}>
          <TableHead>
            <TableRow sx={headerSx}>
              {columns.map((column, idx) => (
                <TableCell
                  key={getColumnKey(column) + idx}
                  align={typeof column === "object" ? column.align : "left"}
                  sx={{
                    bgcolor: headerSx ? "transparent" : "#F9FAFB",
                    color: headerSx ? "white" : "#374151",
                    fontWeight: 700,
                    fontSize: "0.875rem",
                    fontFamily: "'Nunito', sans-serif",
                    borderBottom: "2px solid #E5E7EB",
                    py: 2,
                    whiteSpace: "nowrap",
                    ...(typeof column === "object" && column.width ? { width: column.width } : {}),
                  }}
                >
                  {getColumnDisplayName(column)}
                </TableCell>
              ))}
              {(isEdit || isView || isDelete || showDeleteButton) && (
                <TableCell
                  align="center"
                  sx={{
                    bgcolor: headerSx ? "transparent" : "#F9FAFB",
                    color: headerSx ? "white" : "#374151",
                    fontWeight: 700,
                    fontSize: "0.875rem",
                    fontFamily: "'Nunito', sans-serif",
                    borderBottom: "2px solid #E5E7EB",
                    py: 2,
                    width: "80px",
                  }}
                >
                  Action
                </TableCell>
              )}
            </TableRow>
          </TableHead>
          <TableBody >
            {rowData && rowData.length > 0 ? (
              rowData.map((row, index) => (
                <TableRow
                  key={index}
                  hover
                  onDoubleClick={() => {
                    if (isView && handleAction) {
                      handleAction(row, "view", index);
                    }
                  }}
                  sx={{
                    cursor: isView ? "pointer" : "default",
                    "&:hover": {
                      bgcolor: alpha(theme.palette.primary.main, 0.02),
                    },
                    transition: "background-color 0.2s ease-in-out",
                  }}
                >
                  {columns.map((column, colIdx) => {
                    const fieldValue = getFieldValue(row, column);
                    const isCustomRender = typeof column === "object" && column.render;

                    return (
                      <TableCell
                        key={getColumnKey(column) + colIdx}
                        align={typeof column === "object" ? column.align : "left"}
                        sx={{
                          borderBottom: "1px solid #F3F4F6",
                          color: "#374151",
                          fontSize: "0.875rem",
                          fontFamily: "'Nunito', sans-serif",
                          py: 1.5,
                        }}
                      >
                        {isCustomRender ? (
                          column.render!(row, index)
                        ) : fieldValue?.toString()?.startsWith("data:image/") ||
                          fieldValue?.toString()?.includes("http") && (fieldValue.toString().match(/\.(jpeg|jpg|gif|png|webp|svg)$/) != null) ? (
                          <Box sx={{ width: "40px", height: "40px", borderRadius: "8px", overflow: "hidden", border: "1px solid #E5E7EB" }}>
                            <img
                              src={fieldValue}
                              style={{ width: "100%", height: "100%", objectFit: "cover" }}
                              alt={""}
                            />
                          </Box>
                        ) : (
                          fieldValue ?? "-"
                        )}
                      </TableCell>
                    );
                  })}

                  {(isEdit || isView || isDelete || showDeleteButton) && (
                    <TableCell align="center" sx={{ borderBottom: "1px solid #F3F4F6", py: 1 }}>
                      <IconButton
                        size="small"
                        disabled={disableAction}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleClick(e, index);
                        }}
                        sx={{
                          color: theme.palette.text.secondary,
                          "&:hover": {
                            bgcolor: alpha(theme.palette.primary.main, 0.08),
                            color: theme.palette.primary.main,
                          },
                        }}
                      >
                        <MoreVertIcon fontSize="small" />
                      </IconButton>

                      <StyledMenu
                        id={`menu-${index}`}
                        open={Boolean(anchorEl[index])}
                        anchorEl={anchorEl[index]}
                        onClose={() => handleClose(index)}
                      >
                        <Box sx={{ py: 0.5 }}>
                          {isView && handleAction && (
                            <MenuItem
                              onClick={() => {
                                handleAction(row, "view", index);
                                handleClose(index);
                              }}
                            >
                              <VisibilityIcon />
                              <Typography>View Details</Typography>
                            </MenuItem>
                          )}

                          {isDownload && handleAction && (
                            <MenuItem
                              onClick={() => {
                                handleAction(row, "download", index);
                                handleClose(index);
                              }}
                            >
                              <FileDownloadIcon />
                              <Typography>Download Invoice</Typography>
                            </MenuItem>
                          )}

                          {isEdit && handleAction && (
                            <MenuItem
                              onClick={() => {
                                handleAction(row, "edit", index);
                                handleClose(index);
                              }}
                            >
                              <EditIcon />
                              <Typography>Edit Record</Typography>
                            </MenuItem>
                          )}

                          {isDelete && handleAction && (
                            <MenuItem
                              onClick={() => {
                                // Logic from original template for toggle functionality if needed
                                const actionType = row.isActive || (statusIdMapping && statusIdMapping[row.Status] === "Active")
                                  ? "InActivate"
                                  : "Activate";
                                handleAction(row, actionType, index);
                                handleClose(index);
                              }}
                            >
                              {row.isActive || (statusIdMapping && statusIdMapping[row.Status] === "Active") ? (
                                <PowerSettingsNewIcon />
                              ) : (
                                <RemoveCircleOutlineIcon />
                              )}
                              <Typography>
                                {row.isActive || (statusIdMapping && statusIdMapping[row.Status] === "Active") ? "Deactivate" : "Activate"}
                              </Typography>
                            </MenuItem>
                          )}

                          {showDeleteButton && handleAction && (
                            <MenuItem
                              onClick={() => {
                                handleAction(row, "delete", index);
                                handleClose(index);
                              }}
                              sx={{ color: theme.palette.error.main, "& .MuiSvgIcon-root": { color: "inherit !important" } }}
                            >
                              <DeleteIcon />
                              <Typography>Delete Permanently</Typography>
                            </MenuItem>
                          )}
                        </Box>
                      </StyledMenu>
                    </TableCell>
                  )}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={(columns.length + ((isEdit || isView || isDelete || showDeleteButton) ? 1 : 0))} align="center" sx={{ py: 10 }}>
                  <Stack alignItems="center" spacing={1.5}>
                    <ErrorOutlineIcon sx={{ fontSize: 48, color: "#D1D5DB" }} />
                    <Typography
                      variant="body2"
                      sx={{
                        color: "#6B7280",
                        fontFamily: "'Nunito', sans-serif",
                        fontWeight: 500,
                      }}
                    >
                      {noDataMessage}
                    </Typography>
                  </Stack>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
};

export default CommonTable;
