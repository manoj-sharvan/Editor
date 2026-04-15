import React from 'react';
import { Menu, MenuItem, ListItemIcon, ListItemText } from '@mui/material';
import AdsClickIcon from '@mui/icons-material/AdsClick';
import RouteIcon from '@mui/icons-material/Route';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import { styled } from '@mui/material/styles';

// Help Center URL
const HELP_CENTER_URL = 'https://helpcenter.zlendorealty.com/';

const StyledMenu = styled(Menu)(({ theme }) => ({
    '& .MuiPaper-root': {
        borderRadius: 12,
        marginTop: theme.spacing(1),
        minWidth: 200,
        boxShadow: '0px 4px 20px rgba(0, 0, 0, 0.1)',
        border: '1px solid rgba(0, 0, 0, 0.05)',
    },
}));

const StyledMenuItem = styled(MenuItem)(({ theme }) => ({
    padding: '12px 16px',
    '&:hover': {
        backgroundColor: `${theme.palette.primary.main}14`,
        '& .MuiListItemIcon-root': {
            color: theme.palette.primary.main,
        },
        '& .MuiListItemText-primary': {
            color: theme.palette.primary.main,
        }
    },
    '& .MuiListItemIcon-root': {
        minWidth: 40,
        color: 'rgba(0, 0, 0, 0.7)',
        transition: 'color 0.2s',
    },
    '& .MuiListItemText-primary': {
        fontSize: '0.95rem',
        fontWeight: 500,
        color: 'rgba(0, 0, 0, 0.8)',
        transition: 'color 0.2s',
    }
}));

interface HelpMenuProps {
    anchorEl: HTMLElement | null;
    open: boolean;
    onClose: () => void;
    onShortcutsClick: () => void;
    onTourClick: () => void;
}

const HelpMenu: React.FC<HelpMenuProps> = ({ anchorEl, open, onClose, onShortcutsClick, onTourClick }) => {
    return (
        <StyledMenu
            anchorEl={anchorEl}
            open={open}
            onClose={onClose}
            anchorOrigin={{
                vertical: 'top',
                horizontal: 'left',
            }}
            transformOrigin={{
                vertical: 'bottom',
                horizontal: 'left',
            }}
            elevation={0}
            disableScrollLock
        >
            <StyledMenuItem onClick={() => { onShortcutsClick(); onClose(); }}>
                <ListItemIcon>
                    <AdsClickIcon />
                </ListItemIcon>
                <ListItemText primary="Navigation & Hotkeys" />
            </StyledMenuItem>
            <StyledMenuItem onClick={() => { onTourClick(); onClose(); }}>
                <ListItemIcon>
                    <RouteIcon />
                </ListItemIcon>
                <ListItemText primary="Start Product Tour" />
            </StyledMenuItem>
            <StyledMenuItem onClick={() => { window.open(HELP_CENTER_URL, '_blank'); onClose(); }}>
                <ListItemIcon>
                    <HelpOutlineIcon />
                </ListItemIcon>
                <ListItemText primary="Help Center" />
            </StyledMenuItem>
        </StyledMenu>
    );
};

export default HelpMenu;
