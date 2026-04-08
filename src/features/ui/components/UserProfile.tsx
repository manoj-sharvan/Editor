import React, { useState } from 'react';
import { 
    Box, 
    Avatar, 
    Popover, 
    Typography, 
    Button
} from '@mui/material';
import { 
    ChevronDown,
    Mail,
    Shield
} from 'lucide-react';
import { useUIStore } from '../../../store/uiStore';
import { lt, dk } from '../right-panel/theme';

const UserProfile: React.FC = () => {
    const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
    
    const appTheme = useUIStore((s: any) => s.theme);
    const t = appTheme === 'dark' ? dk : lt;

    const handleClick = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
    };

    const handleClose = () => {
        setAnchorEl(null);
    };

    const open = Boolean(anchorEl);

    // Mock User Data
    const userData = {
        name: 'John Zrealty',
        email: 'john@zrealty.io',
        role: 'Pro Architect',
        avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?ixlib=rb-1.2.1&auto=format&fit=crop&w=100&q=80'
    };

    return (
        <>
            <Box
                onClick={handleClick}
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.25,
                    pl: 1,
                    pr: 1.5,
                    py: 0.5,
                    borderRadius: '24px',
                    cursor: 'pointer',
                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                    border: `1px solid ${t.border}`,
                    bgcolor: open ? t.accent + '11' : 'transparent',
                    '&:hover': {
                        bgcolor: appTheme === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)',
                        borderColor: t.accent + '66'
                    }
                }}
            >
                <Avatar 
                    src={userData.avatar} 
                    sx={{ 
                        width: 28, 
                        height: 28, 
                        border: `1.5px solid ${t.accent}`,
                        boxShadow: `0 0 8px ${t.accent}33`
                    }} 
                />
                <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
                    <Typography sx={{ 
                        fontSize: '12px', 
                        fontWeight: 800, 
                        color: t.headerColor,
                        lineHeight: 1
                    }}>
                        {userData.name}
                    </Typography>
                    <Typography sx={{ 
                        fontSize: '9px', 
                        fontWeight: 600, 
                        color: t.accent,
                        textTransform: 'uppercase',
                        letterSpacing: '0.4px',
                        mt: 0.2
                    }}>
                        {userData.role}
                    </Typography>
                </Box>
                <ChevronDown size={14} color={t.textMuted} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.3s' }} />
            </Box>

            <Popover
                open={open}
                anchorEl={anchorEl}
                onClose={handleClose}
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'right',
                }}
                transformOrigin={{
                    vertical: 'top',
                    horizontal: 'right',
                }}
                PaperProps={{
                    sx: {
                        mt: 1.5,
                        width: 260,
                        borderRadius: '16px',
                        bgcolor: t.panelBg,
                        backgroundImage: 'none',
                        border: `1px solid ${t.border}`,
                        boxShadow: appTheme === 'dark' 
                            ? '0 12px 32px rgba(0,0,0,0.6)' 
                            : '0 12px 32px rgba(0,0,0,0.12)',
                        overflow: 'hidden'
                    }
                }}
            >
                {/* Profile Brief */}
                <Box sx={{ p: 2.5, bgcolor: appTheme === 'dark' ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.01)' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
                        <Avatar 
                            src={userData.avatar} 
                            sx={{ width: 48, height: 48, border: `2px solid ${t.accent}` }} 
                        />
                        <Box>
                            <Typography sx={{ fontWeight: 800, fontSize: '15px', color: t.headerColor }}>
                                {userData.name}
                            </Typography>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.2 }}>
                                <Shield size={10} color={t.accent} />
                                <Typography sx={{ fontSize: '10px', fontWeight: 700, color: t.accent, textTransform: 'uppercase' }}>
                                    Professional Plan
                                </Typography>
                            </Box>
                        </Box>
                    </Box>
                    
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Mail size={12} color={t.textMuted} />
                            <Typography sx={{ fontSize: '12px', color: t.textMuted }}>{userData.email}</Typography>
                        </Box>
                    </Box>

                    <Button 
                        fullWidth 
                        size="small"
                        sx={{ 
                            mt: 2, 
                            bgcolor: t.accent + '22', 
                            color: t.accent,
                            fontWeight: 800,
                            borderRadius: '8px',
                            textTransform: 'none',
                            fontSize: '12px',
                            '&:hover': { bgcolor: t.accent + '33' }
                        }}
                    >
                        View Profile
                    </Button>
                </Box>

              
            </Popover>
        </>
    );
};



export default UserProfile;
