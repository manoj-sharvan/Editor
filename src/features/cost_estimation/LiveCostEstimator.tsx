import React, { useState, useEffect } from 'react';
import {
  Popper,
  Paper,
  Box,
  IconButton,
  CircularProgress,
  Alert,
  Fade,
} from '@mui/material';

import {
  Close as CloseIcon,
  TrendingDown as TrendingDownIcon,
  Refresh as RefreshIcon,
  History as HistoryIcon,
  Calculate as CalculateIcon,
} from '@mui/icons-material';
import { useAuthStore } from '../../store/authStore';
import { useSceneStore } from '../../store/sceneStore';
import { useCostEstimationStore, FALLBACK_DATA } from '../../store/costEstimationStore';
import { useNotificationStore } from '../../store/notificationStore';
import CommonComponentCard from '../../components/CommonCardComponent';
import Label from '../../components/CommonLabel';
import SubLabel from '../../components/CommonSubLabel';
import SubTitle from '../../components/CommonSubTitle';
import CommonButton from '../../components/CommonButton';
import { dispatchCostEstimation, useCostValues } from './FullCostEditUtils';
import CostEstimationDetails from './CostEstimationDetails';
import costEstimationService from '../../services/costEstimationService';

interface LiveCostEstimatorProps {
  open: boolean;
  onClose?: () => void;
  anchorEl?: HTMLElement | null;
  inline?: boolean;
}

const LiveCostEstimator: React.FC<LiveCostEstimatorProps> = ({ open, onClose, anchorEl, inline = false }) => {
  const showNotification = useNotificationStore(s => s.showNotification);
  const currentProject = useSceneStore(s => s.project);
  const currentUser = useAuthStore(s => s.user);
  const loading = useCostEstimationStore(s => s.loading);
  const error = useCostEstimationStore(s => s.error);
  const clearStatus = useCostEstimationStore(s => s.clearStatus);
  const activeLayer = useSceneStore(s => s.activeLayer);
  const setEstimationData = useCostEstimationStore(s => s.setEstimationData);
  const setLoading = useCostEstimationStore(s => s.setLoading);

  const [openDetails, setOpenDetails] = useState(false);

  useEffect(() => {
    // Only clear status (errors/loading), keep data persistent
    if (open && typeof clearStatus === 'function') {
      clearStatus();
    }
  }, [open, clearStatus]);

  useEffect(() => {
    if (error) {
      showNotification(`Cost estimation failed: ${error}`, 'error');
      if (typeof clearStatus === 'function') clearStatus();
    }
  }, [error, clearStatus, showNotification]);

  const handleGetCostEstimation = async () => {
    if (!currentProject) {
      showNotification('No project data available', 'error');
      return;
    }

    try {
      if (!activeLayer || !activeLayer.areas || Object.keys(activeLayer.areas).length === 0) {
        showNotification('Please draw at least one room before generating an estimate.', 'warning');
        return;
      }

      if (typeof setLoading === 'function') setLoading(true);

      const lat = parseFloat((currentProject as any)?.latitude || (currentProject as any)?.Latitude) || 22.5726;
      const lon = parseFloat((currentProject as any)?.longitude || (currentProject as any)?.Longitude) || 88.3639;
      
      const buildingLayoutJson = JSON.stringify(activeLayer);
      
      // Trigger API call - even if session is expired, we let it try to show the trigger in network tab
      const resp = await dispatchCostEstimation(
        { ...currentProject, buildingLayoutJson }, 
        currentUser || { userId: 0, userName: 'Guest' }, 
        lat, lon
      );
      
      if (resp) {
        const parsedData = costEstimationService.parseCostEstimationData(resp);
        if (typeof setEstimationData === 'function') setEstimationData(parsedData);
        showNotification('Cost estimation calculated successfully', 'success');
      }
    } catch (error: any) {
      console.warn('[LiveCostEstimator] API call failed or session expired, using fallback:', error);
      showNotification('Using fallback data for preview...', 'warning');
      if (FALLBACK_DATA && typeof setEstimationData === 'function') {
        setEstimationData(FALLBACK_DATA);
      }
    } finally {
      if (typeof setLoading === 'function') setLoading(false);
    }
  };

  const handleClickOpenDetails = () => setOpenDetails(true);
  const handleCloseDetails = () => setOpenDetails(false);

  // --- Shared Calculation Source ---
  const { 
    totalEstimate: hookTotalEstimate, 
    totalAreaSqft, 
    furnitureTotal: furnitureCost, 
    totalsummary_cost_List, 
    getPaintingTotalCost, 
    getTilesTotalCost, 
    getPlumbingTotalCost, 
    getElectricalTotalCost,
    getCarpentryTotalCost, 
    doorsAndWindows,
    selectedPaintingQuality,
    selectedTileQuality,
    projectLocation: location
  } = useCostValues();

  // Formatters
  const formatToLakhs = (value: number) => {
    const num = Number(value) || 0;
    if (num >= 100000) {
      return `₹${(num / 100000).toFixed(2)} Lakh`;
    }
    return `₹${new Intl.NumberFormat('en-IN').format(num)}`;
  };

  const formatWithCommas = (value: any, decimals: number = 0) => {
    const num = Number(value) || 0;
    return new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(num);
  };

  // Derived values for the Live Estimator UI
  const totalConstructionCost = hookTotalEstimate - furnitureCost;
  
  // Breakdown Categories for UI
  const structuralShellCost = totalsummary_cost_List.reduce((s: number, i: any) => s + (i.cost || 0), 0);
  const finishesCost = getTilesTotalCost(selectedTileQuality) + getPaintingTotalCost(selectedPaintingQuality);
  const mepSystemsCost = getElectricalTotalCost() + getPlumbingTotalCost();
  const interiorsOpeningsCost = getCarpentryTotalCost() + (doorsAndWindows?.totalCost || 0);

  const currentPid = currentProject?.id || (currentProject as any)?.projectId || 3254;

  // Final totals for UI display
  const totalCost = totalConstructionCost > 0 ? totalConstructionCost : 0;
  const totalCostWithFurniture = totalCost > 0 ? totalCost + (furnitureCost || 0) : 0;
  const costPerSqft = (totalAreaSqft > 0 && totalCost > 0) ? totalCost / totalAreaSqft : 0;
  const getPercent = (cost: number) => {
    const numCost = Number(cost) || 0;
    const numTotal = Number(totalCost) || 0;
    return numTotal > 0 ? Math.round((numCost / numTotal) * 100) : 0;
  };

  // Budget logic
  let maxBudget = 1000000;
  if ((currentProject as any)?.budgetRange) {
    try {
      const budgetRange = JSON.parse((currentProject as any).budgetRange);
      maxBudget = budgetRange.Max || 1000000;
    } catch (e) { }
  }
  const remainingCost = maxBudget - totalCostWithFurniture;
  const isOverBudget = remainingCost < 0;

  const content = (
    <Paper
      elevation={inline ? 0 : 8}
      sx={{
        width: inline ? '100%' : 340,
        height: inline ? '100%' : 500,
        borderRadius: inline ? 0 : 2,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Header - Only shown when NOT inline (e.g. as a standalone floating panel) */}
      {!inline && (
        <Box
          sx={{
            p: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            bgcolor: '#29B0A1',
            color: 'white',
            flexShrink: 0,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <CalculateIcon sx={{ fontSize: 22 }} />
            <SubTitle subtitle="Live Cost Estimator" sx={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', m: 0, fontSize: '1.25rem', color: 'white' }} />
          </Box>
          <IconButton
            onClick={(e) => {
              e.stopPropagation();
              onClose?.();
            }}
            sx={{ color: 'rgba(255,255,255,0.7)', '&:hover': { color: 'white' } }}
            size="small"
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Box>
      )}

      {/* Quota Strip */}
      <Box sx={{ px: 2, py: 1, bgcolor: '#e0f2f1', borderBottom: '1px solid #b2dfdb', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
        <SubLabel sublabel="Advanced Estimation Active" sx={{ color: '#29B0A1', fontWeight: 800 }} />
      </Box>

      {/* Main Scrollable Content */}
      <Box sx={{
        p: 2,
        flex: 1,
        overflowY: 'auto',
        overflowX: 'hidden',
        bgcolor: '#f5f5f5',
        minHeight: 0,
        '&::-webkit-scrollbar': { width: '6px' },
        '&::-webkit-scrollbar-track': { background: '#f1f1f1' },
        '&::-webkit-scrollbar-thumb': { background: '#29B0A1', borderRadius: '3px' },
        '&::-webkit-scrollbar-thumb:hover': { background: '#1E8C7F' },
      }}>
        {error && (
          <Alert severity="error" sx={{ borderRadius: 0, border: '1px solid #ef9a9a', mb: 2 }}>
            {error}
          </Alert>
        )}

        {/* STATE 1: LOADING / PROCESSING */}
        {loading ? (
          <Box sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            minHeight: 250,
            gap: 2
          }}>
            <CircularProgress size={40} sx={{ color: '#29B0A1' }} />
            <Box sx={{ textAlign: 'center' }}>
              <SubTitle subtitle="Processing..." sx={{ fontWeight: "900", mb: 0.5, color: '#29B0A1' }} />
              <SubLabel sublabel="Analyzing layout & mapping market rates" sx={{ fontWeight: 600 }} />
            </Box>
          </Box>
        ) : totalCost === 0 ? (
          /* STATE 2: NO ESTIMATE YET (EMPTY STATE) */
          <Box sx={{
            p: 4,
            transition: 'all 0.3s ease',
            bgcolor: 'white',
            border: '1px dashed #bdbdbd',
            borderRadius: 2,
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 280,
            gap: 2.5
          }}>
            <Box sx={{
              width: 80,
              height: 80,
              bgcolor: '#f5f5f5',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <HistoryIcon sx={{ color: '#bdbdbd', fontSize: 40 }} />
            </Box>
            <Box sx={{ px: 2 }}>
              <SubTitle subtitle="No Estimate Found" sx={{ fontWeight: 800, mb: 1, textAlign: 'center', color: '#424242' }} />
              <SubLabel
                sublabel="Click the button below to generate your first construction cost estimate based on your current floor plan."
                sx={{ color: '#757575', textAlign: 'center', display: 'block', lineHeight: 1.5, fontWeight: 500 }}
              />
            </Box>
          </Box>
        ) : (
          /* STATE 3: RESULTS AVAILABLE */
          <>
            {/* Results State Rendering */}
            {furnitureCost > 0 && (
              <CommonComponentCard
                title="Total Estimate (Layout + Furniture)"
                value={totalCostWithFurniture}
                countryName="India"
                bgColor="#e8f5e9"
                sideLineColor="#2e7d32"
                sx={{ mb: 2 }}
                showDivider={false}
              />
            )}

            <Box sx={{ position: 'relative' }}>
              <CommonComponentCard
                title="Construction Estimate"
                value={totalCost}
                countryName="India"
                sideLineColor="#29B0A1"
                sx={{ mb: 2 }}
                items={[
                  { label: "Rate", value: `${formatWithCommas(costPerSqft)}/sqft`, isCurrency: true },
                  { label: "Build Area", value: `${formatWithCommas(totalAreaSqft)} sqft` }
                ]}
              />
            </Box>

            {furnitureCost > 0 && (
              <CommonComponentCard
                title="Furniture & Interiors"
                value={furnitureCost}
                countryName="India"
                bgColor="#f1f8e9"
                sideLineColor="#8bc34a"
                sx={{ mb: 2 }}
                showDivider={false}
              />
            )}

            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2 }}>
              <Box sx={{ px: 1.5, py: 0.5, bgcolor: '#f5f5f5', border: '1px solid #e0e0e0', borderRadius: '16px' }}>
                <Label label={location} sx={{ fontSize: '10px', fontWeight: 700, color: '#616161' }} />
              </Box>
            </Box>

            <Box sx={{ bgcolor: 'white', border: '1px solid #e0e0e0', mb: 2 }}>
              <Box sx={{ p: 1.5, bgcolor: '#fafafa', borderBottom: '1px solid #e0e0e0' }}>
                <SubLabel sublabel="Construction Estimate" sx={{ fontWeight: 800, textTransform: 'uppercase' }} />
              </Box>
              <Box sx={{ p: 1.5 }}>
                {[
                  { label: 'Structural Shell', cost: structuralShellCost, color: '#29B0A1' },
                  { label: 'Finishes (Paint/Tiles)', cost: finishesCost, color: '#0288d1' },
                  { label: 'MEP Systems', cost: mepSystemsCost, color: '#f57c00' },
                  { label: 'Interiors & Openings', cost: interiorsOpeningsCost, color: '#7b1fa2' },
                ].map((item, idx) => (
                  <Box key={idx} sx={{ mb: 1.5 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                      <SubLabel sublabel={`${item.label} (${getPercent(item.cost)}%)`} sx={{ color: 'text.secondary' }} />
                      <SubLabel sublabel={formatToLakhs(item.cost)} sx={{ fontWeight: 700 }} />
                    </Box>
                    <Box sx={{ height: 4, bgcolor: '#eeeeee', borderRadius: 1 }}>
                      <Box sx={{ height: '100%', bgcolor: item.color, width: `${getPercent(item.cost)}%`, borderRadius: 1 }} />
                    </Box>
                  </Box>
                ))}
                
                {!isOverBudget ? (
                  <Box sx={{ p: 1.5, bgcolor: '#e0f2f1', borderLeft: '4px solid #29B0A1', display: 'flex', alignItems: 'center', gap: 1.5, borderRadius: 1 }}>
                    <TrendingDownIcon sx={{ color: '#29B0A1', fontSize: 18 }} />
                    <Box>
                      <SubLabel sublabel="WITHIN BUDGET" sx={{ fontWeight: 800, color: '#1E8C7F' }} />
                      <Label label={`₹${formatWithCommas(remainingCost)} saved`} sx={{ fontWeight: 700, color: '#29B0A1' }} />
                    </Box>
                  </Box>
                ) : (
                  <Box sx={{ p: 1.5, bgcolor: '#ffebee', borderLeft: '4px solid #c62828', display: 'flex', alignItems: 'center', gap: 1.5, borderRadius: 1 }}>
                    <TrendingDownIcon sx={{ color: '#c62828', fontSize: 18, transform: 'rotate(180deg)' }} />
                    <Box>
                      <SubLabel sublabel="OVER BUDGET" sx={{ fontWeight: 800, color: '#b71c1c' }} />
                      <Label label={`₹${formatWithCommas(Math.abs(remainingCost))} exceeded`} sx={{ fontWeight: 700, color: '#c62828' }} />
                    </Box>
                  </Box>
                )}
              </Box>
            </Box>
          </>
        )}
      </Box>

      <Box sx={{ p: 2, bgcolor: 'white', borderTop: '1px solid #e0e0e0', display: 'flex', gap: 1.5, flexShrink: 0 }}>
        <CommonButton
          name="Full Details"
          variant="outlined"
          onClick={handleClickOpenDetails}
          disabled={loading || totalCost === 0}
          rounded={false}
          width="auto"
          sx={{
            flex: 1, borderColor: '#29B0A1', color: '#29B0A1', textTransform: 'uppercase', fontWeight: 800,
            '&:hover': { borderColor: '#1E8C7F', bgcolor: 'rgba(41,176,161,0.05)' }
          }}
        />
        <CommonButton
          name={loading ? 'Processing...' : (totalCost > 0 ? 'Update Estimate' : 'GET LATEST ESTIMATE')}
          variant="contained"
          disabled={loading}
          onClick={handleGetCostEstimation}
          startIcon={loading ? <CircularProgress size={16} color="inherit" sx={{ color: 'white' }} /> : <RefreshIcon />}
          rounded={false}
          width="auto"
          sx={{
            flex: 2,
            bgcolor: '#29B0A1',
            textTransform: 'uppercase',
            fontWeight: 900,
            boxShadow: 'none',
            '&:hover': { bgcolor: '#1E8C7F' },
            '&.Mui-disabled': { bgcolor: '#b2dfdb', color: 'white' }
          }}
        />
      </Box>

      {openDetails && (
        <CostEstimationDetails
          open={openDetails}
          onClose={handleCloseDetails}
          projectId={currentPid}
        />
      )}
    </Paper>
  );

  if (inline) {
    return open ? content : null;
  }

  return (
    <Popper
      open={open}
      anchorEl={anchorEl}
      placement="bottom-end"
      disablePortal
      style={{ zIndex: 10000 }}
    >
      <Fade in={open}>
        {content}
      </Fade>
    </Popper>
  );
};

export default LiveCostEstimator;
