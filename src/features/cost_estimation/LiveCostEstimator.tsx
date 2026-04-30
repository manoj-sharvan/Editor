import React, { useState, useEffect } from 'react';
import {
  Popper,
  Paper,
  Box,
  IconButton,
  CircularProgress,
  Fade,
} from '@mui/material';

import {
  Close as CloseIcon,
  TrendingDown as TrendingDownIcon,
  Refresh as RefreshIcon,
  History as HistoryIcon,
  Calculate as CalculateIcon,
} from '@mui/icons-material';
import { useSceneStore } from '../../store/sceneStore';
import { useAuthStore } from '../../store/authStore';
import { useCostEstimationStore } from '../../store/costEstimationStore';
import { useNotificationStore } from '../../store/notificationStore';
import CommonComponentCard from '../../components/CommonCardComponent';
import Label from '../../components/CommonLabel';
import SubLabel from '../../components/CommonSubLabel';
import SubTitle from '../../components/CommonSubTitle';
import CommonButton from '../../components/CommonButton';
import { dispatchCostEstimation, useCostValues } from './FullCostEditUtils';
import CostEstimationDetails from './CostEstimationDetails';
import costEstimationService from '../../services/costEstimationService';
import { useUserFeatureStore } from '../../store/userFeatureStore';
import { UpgradeButton } from '../../ui/components/UpgradeButton';
import * as FEATURE from '../../core/constants/featureConstants.ts';

interface LiveCostEstimatorProps {
  open: boolean;
  onClose?: () => void;
  anchorEl?: HTMLElement | null;
  inline?: boolean;
}

const LiveCostEstimator: React.FC<LiveCostEstimatorProps> = ({ open, onClose, anchorEl, inline = false }) => {
  const showNotification = useNotificationStore(s => s.showNotification);
  const storeProject = useAuthStore(s => s.projectBasicDetails);
  const loading = useCostEstimationStore(s => s.loading);
  const error = useCostEstimationStore(s => s.error);
  const clearStatus = useCostEstimationStore(s => s.clearStatus);
  const project = useSceneStore(s => s.project);
  const setEstimationData = useCostEstimationStore(s => s.setEstimationData);
  const setLoading = useCostEstimationStore(s => s.setLoading);
  const featureStatusMap = useUserFeatureStore((s) => s.featureStatus);
    const isCostEnabled = featureStatusMap[FEATURE.VASTHU_ANALYSICS]?.isEnabled ?? false;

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
    if (!storeProject) {
      showNotification('No project data available', 'error');
      return;
    }

    try {
      const allLayers = Object.values(project?.layers || {});
      const hasAnyAreas = allLayers.some(layer => layer.areas && Object.keys(layer.areas).length > 0);

      if (!hasAnyAreas) {
        showNotification('Please draw at least one room on any floor before generating an estimate.', 'warning');
        return;
      }

      if (typeof setLoading === 'function') setLoading(true);

      const lat = parseFloat((storeProject as any)?.latitude || (storeProject as any)?.Latitude) || 0;
      const lon = parseFloat((storeProject as any)?.longitude || (storeProject as any)?.Longitude) || 0;

      // Trigger API call with live project (includes all floors/layers) and coordinates
      const resp = await dispatchCostEstimation(project, lat, lon);

      if (resp) {
        // Handle cases where the backend returns a 200 OK but with a "Failed" status in the body
        if (resp.status === "Failed" || resp.Status === "Failed") {
          showNotification(resp.message || resp.Message || 'Cost estimation failed', 'error');
          return;
        }

        const parsedData = costEstimationService.parseCostEstimationData(resp);
        if (typeof setEstimationData === 'function') setEstimationData(parsedData);
        showNotification('Cost estimation calculated successfully', 'success');
      }
    } catch (error: any) {
      console.error('[LiveCostEstimator] Calculation failed:', error);
      
      const responseData = error?.response?.data;
      const backendMessage = typeof responseData === 'object' ? (responseData?.message || responseData?.Message) : null;
      
      let finalMsg = backendMessage || error?.message || 'Failed to update cost estimation. Please check your connection.';

      const isQuotaError = finalMsg.toLowerCase().includes('quota') || 
                          finalMsg.toLowerCase().includes('limit') ||
                          finalMsg.toLowerCase().includes('access denied') ||
                          error?.response?.status === 429;
      
      if (isQuotaError) {
        // Sanitize message: Remove "Please upgrade your plan..." part
        finalMsg = "Estimation limit reached for your current plan.";
        showNotification(finalMsg, 'warning');
      } else {
        showNotification(finalMsg, 'error');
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
    projectLocation: location,
    subStructure,
    additionalCosts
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

  // Breakdown Categories for UI - Mirroring FullCostEditUtils logic exactly
  const structuralShellCost = (totalsummary_cost_List || []).reduce((s: number, i: any) => s + (Number(i?.cost) || 0), 0);
  
  const finishesCost = (typeof getTilesTotalCost === 'function' ? getTilesTotalCost(selectedTileQuality || 'normal') : 0) +
    (typeof getPaintingTotalCost === 'function' ? getPaintingTotalCost(selectedPaintingQuality || 'normal') : 0);
  
  const mepSystemsCost = (typeof getElectricalTotalCost === 'function' ? getElectricalTotalCost() : 0) +
    (typeof getPlumbingTotalCost === 'function' ? getPlumbingTotalCost() : 0);
  
  const interiorsOpeningsCost = (typeof getCarpentryTotalCost === 'function' ? getCarpentryTotalCost() : 0) + 
    (Number(doorsAndWindows?.totalCost) || 0);

  const siteWorksCost = (Number(subStructure?.total) || 0) + (Number(additionalCosts?.total) || 0);

  const currentPid = storeProject?.projectId || 0;

  // Final totals for UI display
  const totalCost = totalConstructionCost > 0 ? totalConstructionCost : 0;
  const totalCostWithFurniture = totalCost > 0 ? totalCost + (furnitureCost || 0) : 0;
  const costPerSqft = (totalAreaSqft > 0 && totalCost > 0) ? totalCost / totalAreaSqft : 0;

  // Percentage calculation helper
  const getPercent = (cost: number) => {
    const numCost = Number(cost) || 0;
    const numTotal = Number(totalCost) || 0;
    if (numTotal <= 0) return 0;
    
    // We calculate the raw percentage and round it. 
    // For the UI to feel "correct", the sum of all parts should add up to approx 100%.
    return Math.round((numCost / numTotal) * 100);
  };

  // Budget logic
  let maxBudget = 1000000;
  if (storeProject?.budgetRange) {
    try {
      const budgetRange = JSON.parse(storeProject.budgetRange);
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
        {/* Standardized notification handled by useNotificationStore.showNotification in useEffect/actions */}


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
                  { label: 'Site Works & Foundation', cost: siteWorksCost, color: '#689f38' },
                ].filter(item => (Number(item.cost) || 0) > 0 || item.label === 'Structural Shell').map((item, idx) => (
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
        <Box sx={{ flex: 1 }}>
          <CommonButton
            name="Details"
            variant="outlined"
            onClick={handleClickOpenDetails}
            disabled={!useCostEstimationStore(s => s.data)}
            rounded={false}
            fullWidth
          />
        </Box>
        <Box sx={{ flex: 2 }}>
            {!isCostEnabled ? (
                                  <UpgradeButton
                                      fullWidth
                                      sx={{ py: 1.5, borderRadius: 2 }}
                                      onUpgradeClick={() => { }}
                                  >
                                      Upgrade Plan
                                  </UpgradeButton>
                              ) : (
          <CommonButton
            name={loading ? 'Processing...' : (totalCost > 0 ? 'Update Estimate' : 'Get Estimate')}
            variant="contained"
            disabled={loading}
            onClick={handleGetCostEstimation}
            startIcon={loading ? <CircularProgress size={16} color="inherit" sx={{ color: 'white' }} /> : <RefreshIcon />}
            rounded={false}
            fullWidth
          />)}
        </Box>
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
