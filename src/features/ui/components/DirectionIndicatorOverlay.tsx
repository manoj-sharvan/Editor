import React, { useState, useEffect } from 'react';
import { Box, Popover, Slider, Typography, Button, TextField, useTheme } from '@mui/material';
import { useSceneStore } from '../../../store/sceneStore';

interface DirectionIndicatorOverlayProps {
    // Optional props if needed
}

// Standalone North Arrow Icon Component
const NorthArrowIcon = ({ angle, primaryColor }: { angle: number, primaryColor: string }) => {
    return (
        <svg
            width="100%"
            height="100%"
            viewBox="0 0 100 120"
            style={{
                transform: `rotate(${angle}deg)`,
                transition: 'transform 0.3s ease',
            }}
        >
            {/* 'N' Text */}
            <text
                x="50"
                y="25"
                textAnchor="middle"
                fontSize="24"
                fontWeight="bold"
                fill={primaryColor}
                style={{ fontFamily: 'Arial, sans-serif' }}
            >
                N
            </text>

            {/* Left half (Outline) */}
            <path
                d="M 50 35 L 20 105 L 50 85 Z"
                fill="#FFFFFF"
                stroke={primaryColor}
                strokeWidth="2"
                strokeLinejoin="round"
            />

            {/* Right half (Filled with primary color) */}
            <path
                d="M 50 35 L 80 105 L 50 85 Z"
                fill={primaryColor}
                stroke={primaryColor}
                strokeWidth="2"
                strokeLinejoin="round"
            />
        </svg>
    );
};

export const DirectionIndicatorOverlay: React.FC<DirectionIndicatorOverlayProps> = () => {
    const theme = useTheme();
    const directionAngle = useSceneStore((state) => state.project.directionangle);
    const setDirectionAngle = useSceneStore((state) => state.setDirectionAngle);

    // Local state for UI responsiveness and to prevent flooding
    const [localAngle, setLocalAngle] = useState(directionAngle || 0);
    const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

    // Sync local angle with state ONLY when not interacting or initially
    useEffect(() => {
        setLocalAngle(directionAngle || 0);
    }, [directionAngle]);

    const handleClick = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
    };

    const handleClose = () => {
        setAnchorEl(null);
    };

    const open = Boolean(anchorEl);
    const id = open ? 'direction-popover' : undefined;

    const handleSliderChange = (_event: Event, newValue: number | number[]) => {
        setLocalAngle(newValue as number);
    };

    const handleSliderChangeCommitted = (_event: Event | React.SyntheticEvent, newValue: number | number[]) => {
        setDirectionAngle(newValue as number);
    };

    const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const val = Number(event.target.value);
        if (!isNaN(val) && val >= 0 && val <= 360) {
            setLocalAngle(val);
        }
    };

    const handleInputCommit = () => {
        if (localAngle !== directionAngle) {
            setDirectionAngle(localAngle);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            handleInputCommit();
        }
    };

    const snapAngle = (angle: number) => {
        setLocalAngle(angle);
        setDirectionAngle(angle);
    };

    return (
        <>
            <Box
                onClick={handleClick}
                sx={{
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '100%',
                    height: '100%',
                    transition: 'transform 0.3s ease',
                    '&:hover': {
                        opacity: 0.8
                    }
                }}
            >
                <NorthArrowIcon angle={localAngle} primaryColor={theme.palette.primary.main} />
            </Box>

            <Popover
                id={id}
                open={open}
                anchorEl={anchorEl}
                onClose={handleClose}
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'left',
                }}
                transformOrigin={{
                    vertical: 'top',
                    horizontal: 'left',
                }}
                PaperProps={{
                    sx: {
                        p: 2,
                        width: 250,
                        mt: 1,
                        borderRadius: 2,
                        boxShadow: 3
                    }
                }}
            >
                <Typography variant="subtitle2" gutterBottom sx={{ fontWeight: 600 }}>
                    Project Orientation (0-360°)
                </Typography>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
                    <Slider
                        value={localAngle}
                        onChange={handleSliderChange}
                        onChangeCommitted={handleSliderChangeCommitted}
                        min={0}
                        max={360}
                        valueLabelDisplay="auto"
                        sx={{ flexGrow: 1 }}
                    />
                    <TextField
                        value={localAngle}
                        onChange={handleInputChange}
                        onBlur={handleInputCommit}
                        onKeyDown={handleKeyDown}
                        size="small"
                        type="number"
                        slotProps={{
                            htmlInput: {
                                min: 0,
                                max: 360,
                                style: { padding: '4px 4px', textAlign: 'center', width: '50px' }
                            }
                        }}
                        variant="outlined"
                    />
                </Box>

                <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                    Snap to Cardinal:
                </Typography>

                <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                    <Button
                        variant="outlined"
                        size="small"
                        onClick={() => snapAngle(0)}
                        sx={{ minWidth: 40, p: 0.5 }}
                    >
                        N
                    </Button>
                    <Button
                        variant="outlined"
                        size="small"
                        onClick={() => snapAngle(90)}
                        sx={{ minWidth: 40, p: 0.5 }}
                    >
                        E
                    </Button>
                    <Button
                        variant="outlined"
                        size="small"
                        onClick={() => snapAngle(180)}
                        sx={{ minWidth: 40, p: 0.5 }}
                    >
                        S
                    </Button>
                    <Button
                        variant="outlined"
                        size="small"
                        onClick={() => snapAngle(270)}
                        sx={{ minWidth: 40, p: 0.5 }}
                    >
                        W
                    </Button>
                </Box>
            </Popover>
        </>
    );
};
