import React from 'react';
import {
  Box,
  FormControlLabel,
  Switch,
} from '@mui/material';
import Label from '../../components/CommonLabel';
import SubLabel from '../../components/CommonSubLabel';
import SubTitle from '../../components/CommonSubTitle';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import CommonSelect from '../../components/CommonSelect';
import CommonButton from '../../components/CommonButton';

interface CostEstimationHeaderProps {
  currentProject: any;
  projectLocation: string;
  floorCount: number;
  totalAreaSqft: number;
  totalEstimate: number; // This prop now receives (Layout Tab Total + Furniture)
  showChanges: boolean;
  setShowChanges: (v: boolean) => void;
  selectedQuality: string;
  setSelectedQuality: (v: any) => void;
  onClose: () => void;
  onEdit: () => void;
  isDynamicLoading?: boolean;
  isBusinessUser?: boolean;
}

const CostEstimationHeader: React.FC<CostEstimationHeaderProps> = ({
  currentProject,
  projectLocation,
  floorCount,
  totalAreaSqft,
  totalEstimate,
  showChanges,
  setShowChanges,
  selectedQuality,
  setSelectedQuality,
  onClose,
  onEdit,
  isDynamicLoading = false,
  isBusinessUser = false,
}) => {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        px: 3,
        py: 1.5,
        borderBottom: '1px solid #e0e0e0',
        position: 'sticky',
        top: 0,
        bgcolor: 'white',
        zIndex: 10,
      }}
    >
      {/* ── Left Section: Project Identity ── */}
      <Box sx={{ display: 'flex', flexDirection: 'column' }}>
        <SubLabel
          sublabel="PROJECT"
          sx={{ color: 'text.secondary', fontWeight: 600, textTransform: 'uppercase', fontSize: '0.65rem', letterSpacing: '1px' }}
        />
        <SubTitle 
          subtitle={currentProject?.projectName || currentProject?.name || 'New Project'} 
          sx={{ fontWeight: 800, color: '#1a1a1a', lineHeight: 1.2, m: 0 }} 
        />
      </Box>

      {/* ── Center-Left Section: Location & Physical Specs ── */}
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, ml: 4 }}>
        <LocationOnIcon sx={{ color: '#666', fontSize: 22, mt: 0.2 }} />
        <Box>
          <Label 
            label={projectLocation || 'Location not set'} 
            sx={{ fontWeight: 700, color: '#1a1a1a', fontSize: '0.85rem' }} 
          />
          <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', mt: 0.3 }}>
            <SubLabel sublabel={`${floorCount || 1} Floors`} sx={{ color: 'text.secondary', fontWeight: 500 }} />
            <Box sx={{ width: 3, height: 3, borderRadius: '50%', bgcolor: 'text.disabled' }} />
            <SubLabel sublabel={`${Math.round(totalAreaSqft).toLocaleString()} Sq.ft`} sx={{ color: 'text.secondary', fontWeight: 500 }} />
          </Box>
        </Box>
      </Box>

      {/* ── Center Section: Dynamic Controls ── */}
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 2, mx: 'auto' }}>
        <FormControlLabel
          control={
            <Switch
              checked={showChanges}
              onChange={(e) => setShowChanges(e.target.checked)}
              sx={{
                '& .MuiSwitch-switchBase.Mui-checked': { color: '#29B0A1' },
                '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: '#29B0A1' },
              }}
            />
          }
          label={
            <Label label="Dynamic Updates" sx={{ fontWeight: 600, color: 'text.secondary', fontSize: '0.75rem' }} />
          }
          sx={{ mr: 0 }}
        />

        {showChanges && (
          <Box sx={{ width: '110px', position: 'relative' }}>
            <CommonSelect
              size="small"
              value={selectedQuality}
              disabled={isDynamicLoading}
              onChange={(e: any) => setSelectedQuality(e.target.value)}
              options={[
                { value: 'budget', label: 'Budget', key: 'budget' },
                { value: 'normal', label: 'Standard', key: 'normal' },
                { value: 'premium', label: 'Premium', key: 'premium' },
                { value: 'luxury', label: 'Luxury', key: 'luxury' },
              ]}
              label="QUALITY"
              formControlProps={{
                sx: {
                  width: '100%',
                  '& .MuiFormLabel-root': { fontSize: '0.65rem', fontWeight: 800, transform: 'translate(0, -15px) scale(1)' },
                  '& .MuiInputLabel-shrink': { fontSize: '0.65rem', fontWeight: 800, transform: 'translate(0, -15px) scale(1)' },
                  '& .MuiOutlinedInput-root': { borderRadius: 0, height: '32px', bgcolor: isDynamicLoading ? '#f5f5f5' : 'white', mt: 1.2 }
                }
              }}
              sx={{
                '& .MuiOutlinedInput-input': { py: 0.35, fontSize: '0.74rem', fontWeight: 800, paddingRight: '18px !important' },
                '& .MuiOutlinedInput-notchedOutline': { borderColor: '#e0e0e0' },
                '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#1a1a1a' },
                '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#1a1a1a' },
              }}
            />
          </Box>
        )}
      </Box>

      {/* ── Right Section: Financial Summary & Actions ── */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 3 }}>
        <Box sx={{
          textAlign: 'right',
          transition: 'all 0.3s ease',
          animation: isDynamicLoading ? 'headerPulse 1.5s infinite ease-in-out' : 'none',
          '@keyframes headerPulse': {
            '0%': { opacity: 1, transform: 'scale(1)' },
            '50%': { opacity: 0.6, transform: 'scale(0.98)' },
            '100%': { opacity: 1, transform: 'scale(1)' }
          }
        }}>
          <SubLabel
            sublabel="Total Estimate (Layout + Furniture)"
            sx={{ color: 'text.secondary', fontWeight: 800, textTransform: 'uppercase', fontSize: '0.62rem', letterSpacing: '0.5px' }}
          />
          <SubTitle
            subtitle={`₹${Math.round(totalEstimate).toLocaleString('en-IN')}`}
            sx={{
              fontWeight: 900,
              color: '#29B0A1',
              mt: 0.2,
              fontSize: '1.4rem',
              letterSpacing: '-0.5px',
              m: 0,
              textShadow: isDynamicLoading ? '0 0 10px rgba(41, 176, 161, 0.2)' : 'none'
            }}
          />
        </Box>
        
        <Box sx={{ display: 'flex', gap: 1 }}>
          <CommonButton
            name="CLOSE"
            variant="outlined"
            onClick={onClose}
            rounded={false}
            width="auto"
            sx={{
              borderColor: '#29B0A1', color: '#29B0A1', fontWeight: 800,
              height: '40px', px: 3,
              '&:hover': { borderColor: '#1a1a1a', bgcolor: 'rgba(41, 176, 161, 0.04)', color: '#1a1a1a' },
              borderWidth: '1.5px', fontSize: '0.75rem', borderRadius: 0
            }}
          />
          {isBusinessUser && (
            <CommonButton
              name="EDIT"
              variant="contained"
              onClick={onEdit}
              rounded={false}
              width="auto"
              sx={{
                bgcolor: '#29B0A1', color: 'white', fontWeight: 800,
                height: '40px', px: 3,
                '&:hover': { bgcolor: '#26a69a' },
                fontSize: '0.75rem', borderRadius: 0
              }}
            />
          )}
        </Box>
      </Box>
    </Box>
  );
};

export default CostEstimationHeader;