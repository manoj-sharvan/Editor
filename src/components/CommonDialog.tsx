import React from "react";
import type { ReactNode } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Box,
  useTheme,
} from "@mui/material";
import type { DialogProps } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import CommonIconButton from "./CommonIconButton";

interface CommonDialogProps {
  show: boolean;
  onHide: () => void;
  header: string;
  contentNode?: ReactNode;
  headerSecoundaryNode?: ReactNode;
  actionNode?: ReactNode;
  maxWidth?: any;
  minHeight?: any;
  style?: any;
  isCloseIconDisabled?: boolean;
  hideBackdrop?: boolean;
  hideDivider?: boolean;
  key?: string;
  isEdit_Backdrop?: any;
  isEdit?: boolean;
  isContentScrollHidden?: boolean;
  scrollRef?: React.RefObject<HTMLDivElement>;
  fullScreen?: boolean;
  dialogContentStyle?: any;
  dialogHeaderStyle?: any;
  dialogCloseIconStyle?: any;
}

const CommonDialog: React.FC<CommonDialogProps> = (props) => {
  const theme = useTheme();
  const {
    key = "showPopupValue",
    show,
    onHide,
    header,
    headerSecoundaryNode,
    contentNode,
    actionNode,
    maxWidth = "lg",
    style,
    isCloseIconDisabled,
    hideBackdrop,
    hideDivider,
    isContentScrollHidden=false,
    scrollRef,
    fullScreen = false,
    dialogContentStyle, dialogHeaderStyle, dialogCloseIconStyle
  } = props;
  const [scroll] = React.useState<DialogProps["scroll"]>("paper");
  // const [isVisible, setIsVisible] = React.useState<boolean>(false);
  // const [timeout, setTimeout] = React.useState<any>(null);

  // const handleBackdropClick = () => {
  //   if (isEdit_Backdrop) {
  //     setIsVisible(true);
  //   }
  // };

  return (
    <>
      <Dialog
        key={`${key}-popupfor`}
        open={show}
        hideBackdrop={hideBackdrop}
        // onClose={onHide}
        aria-labelledby="alert-dialog-title"
        aria-describedby="alert-dialog-description"
        maxWidth={maxWidth}
        fullWidth
        fullScreen={fullScreen}
        sx={{ style }}
        scroll={scroll}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100% !important",
            ...dialogHeaderStyle
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              width: "90% !important",
            }}
          >
            <DialogTitle
              sx={{ width: headerSecoundaryNode ? "auto" : "100% !important", ...dialogHeaderStyle }}
              id="alert-dialog-title"
            >
              {header}
            </DialogTitle>
            <> {headerSecoundaryNode}</>
          </Box>
          <Box>
            {!isCloseIconDisabled && (
              <CommonIconButton
                aria-label="close"
                tooltip="Close"
                onClick={onHide}
                sx={{
                  position: "absolute",
                  right: 8,
                  top: 8,
                  color: (dialogHeaderStyle?.color) || theme.palette.grey[500],
                  width: 30,
                  height: 30,
                  "& .MuiSvgIcon-root": {
                    fontSize: "1.2rem",
                  },
                  ...dialogCloseIconStyle
                }}
              >
                <CloseIcon />
              </CommonIconButton>
            )}
          </Box>
        </Box>

        <DialogContent style={{ overflow: isContentScrollHidden ? "hidden" : "auto" }} ref={scrollRef} dividers={!hideDivider} sx={dialogContentStyle}>
          {contentNode}
        </DialogContent>
        {actionNode ? <DialogActions>{actionNode}</DialogActions> : null}
      </Dialog>
    </>
  );
};

export default CommonDialog;
