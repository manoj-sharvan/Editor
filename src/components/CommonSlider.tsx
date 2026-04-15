import React from 'react';
import { Slider, type SliderProps } from '@mui/material';
import { styled } from '@mui/material/styles';

const StyledSlider = styled(Slider)(() => ({
  color: '#29B0A1',
  height: 6,
  padding: '13px 0',
  '& .MuiSlider-thumb': {
    height: 20,
    width: 20,
    backgroundColor: '#fff',
    border: '2px solid currentColor',
    '&:hover': {
      boxShadow: '0 0 0 8px rgba(41, 176, 161, 0.16)',
    },
    '& .MuiSlider-valueLabel': {
      lineHeight: 1.2,
      fontSize: 12,
      background: 'unset',
      padding: 0,
      width: 32,
      height: 32,
      borderRadius: '50% 50% 50% 0',
      backgroundColor: '#29B0A1',
      transformOrigin: 'bottom left',
      transform: 'translate(50%, -100%) rotate(-45deg) scale(0)',
      '&:before': { display: 'none' },
      '&.MuiSlider-valueLabelOpen': {
        transform: 'translate(50%, -100%) rotate(-45deg) scale(1)',
      },
      '& > *': {
        transform: 'rotate(45deg)',
      },
    },
  },
  '& .MuiSlider-track': {
    height: 6,
    borderRadius: 3,
  },
  '& .MuiSlider-rail': {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#e0e0e0',
  },
}));

const CommonSlider: React.FC<SliderProps> = (props) => {
  return <StyledSlider {...props} />;
};

export default CommonSlider;
