import React, { useState, useMemo } from "react";
import {
  Dialog,
  Box,
} from "@mui/material";
import { useSceneStore } from "../../store/sceneStore";
import { useCostEstimationStore } from "../../store/costEstimationStore";
import { useAuthStore } from "../../store/authStore";
import FullCostEditMode from './FullCostEditMode';

// Shared Components
import CostEstimationHeader from "./CostEstimationHeader";
import { Transition } from "./CostEstimationComponents";
import CommonTab from '../../components/CommonTab';
import ErrorBoundary from "../../components/SceneErrorBoundary";
import Label from '../../components/CommonLabel';

// Logic Hook
import { useCostValues } from "./FullCostEditUtils";

// Extracted Per-Tab Files
import LayoutTab from "./tabs/LayoutTab";
import LayoutPriceTab from "./tabs/LayoutPriceTab";
import InteriorTab from "./tabs/InteriorTab";
import FinalAnalysisTab from "./tabs/FinalAnalysisTab";

interface CostEstimationDetailsProps {
  open: boolean;
  onClose: () => void;
  projectId?: string | number;
}

const CostEstimationDetails: React.FC<CostEstimationDetailsProps> = ({
  open,
  onClose,
  projectId
}) => {
  // Zustand Stores
  const currentProject = useSceneStore(s => s.project);
  const EstimatedData = useCostEstimationStore(s => s.data);
  const dynamicEstimatedData = useCostEstimationStore(s => s.dynamicData);
  const fullEditModeOpen = useCostEstimationStore(s => s.fullEditModeOpen);
  const setFullEditModeOpen = useCostEstimationStore(s => s.setFullEditModeOpen);
  const currentUser = useAuthStore(s => s.user);
  const authProject = useAuthStore(s => s.projectBasicDetails);
  const isBusinessUser = currentUser?.accountTypeId === 2;

  // Tab State
  const [activeTab, setActiveTab] = useState("layout");

  // Custom Hook - Synchronized Bottom-Up Logic
  const {
    selectedBrickType,
    setSelectedBrickType,
    selectedRccGrade,
    setSelectedRccGrade,
    selectedTileQuality,
    setSelectedTileQuality,
    selectedPaintingQuality,
    setSelectedPaintingQuality,
    selectedSubStructureQuality,
    setSelectedSubStructureQuality,
    selectedExternalWorksQuality,
    setSelectedExternalWorksQuality,
    selectedMEPQuality,
    setSelectedMEPQuality,
    selectedQuality,
    setSelectedQuality,
    showChanges,
    setShowChanges,
    costPerSqFt,
    isDynamicDataActive,
    totalAreaSqft,
    projectLocation,
    floorCount,
    propertyDirection,
    totalEstimate,       // Synchronized: (Layout Tab Total + Furniture)
    furnitureTotal,
    bricksTotal,         // 🛠️ NEW: Centralized for Absolute Sync
    rccTotal,            // 🛠️ NEW: Centralized for Absolute Sync
    otherStructural,     // 🛠️ NEW: Centralized for Absolute Sync
    doorsAndWindows,
    getPaintingTotalCost,
    getTilesTotalCost,
    getPlumbingTotalCost,
    getCarpentryTotalCost,
    getElectricalTotalCost,
    totalsummary_cost_List,
    maxValue,
    selectedObject,
    setSelectedObject,
    selectedMaterial,
    setSelectedMaterial,
    objectTypes,
    itemsInSelectedArea,
    selectedRoomName,
    itemsGroupedByRoom,
    itemsWithCosts,
    allRoomsWithCosts,
    subStructure,
    additionalCosts,
    isDynamicLoading,
    thumbnailBlobUrls
  } = useCostValues();

  // Tab configuration
  const tabs = [
    { id: "layout", label: "Layout" },
    { id: "layoutPrice", label: "Layout Price Summary" },
    { id: "interior", label: "Interior Summary" },
    { id: "final", label: "Final Analysis" },
  ];

  // Memoize safe initialProps
  const safeInitialProps = useMemo(() => {
    const project = currentProject || {};
    return {
      projectId: project?.id || (project as any)?.projectId || authProject?.projectId || projectId,
      projectTitle: (project as any)?.projectName || (project as any)?.name || 'New Project',
      areaSqft: totalAreaSqft || 0,
      location: projectLocation || 'Unknown',
      projectType: propertyDirection || 'Residential',
      totalEstimate: totalEstimate,
      costPerSqft: Number(costPerSqFt) || 0,
      doorsAndWindowsCost: doorsAndWindows?.totalCost || 0,
      initialBrickType: selectedBrickType || 'red_bricks',
      initialRccGrade: selectedRccGrade || 'm20',
      initialTileQuality: selectedTileQuality || 'normal',
      initialPaintingQuality: selectedPaintingQuality || 'normal',
      initialTotals: {
        bricks: totalsummary_cost_List.find(i => i.name === 'Bricks & Mortar')?.cost || 0,
        rcc: totalsummary_cost_List.find(i => i.name === 'RCC Material')?.cost || 0,
        labour: totalsummary_cost_List.find(i => i.name === 'Structural Labour')?.cost || 0,
        subStructure: subStructure?.total || 0,
        additional: additionalCosts?.total || 0,
        borewell: totalsummary_cost_List.find(i => i.name === 'Bore Well')?.cost || 0,
        tiles: getTilesTotalCost(selectedTileQuality),
        painting: getPaintingTotalCost(selectedPaintingQuality),
        electrical: getElectricalTotalCost(),
        plumbing: getPlumbingTotalCost(),
        carpentry: getCarpentryTotalCost(),
        openings: doorsAndWindows?.totalCost || 0,
      },
      selectedReports: {
        specifications: true, cost_summary: true, area_analysis: true, floorPlans: true, renderGallery: true
      },
      totals: {
        grandTotal: totalEstimate,
        costPerSqft: Number(costPerSqFt) || 0,
        maxBudget: maxValue,
        isOverBudget: totalEstimate > maxValue
      }
    };
  }, [currentProject, projectId, projectLocation, propertyDirection, totalAreaSqft, totalEstimate, costPerSqFt, doorsAndWindows?.totalCost, selectedBrickType, selectedRccGrade, selectedTileQuality, selectedPaintingQuality, maxValue, totalsummary_cost_List, subStructure, additionalCosts, getTilesTotalCost, getPaintingTotalCost, getElectricalTotalCost, getPlumbingTotalCost, getCarpentryTotalCost]);

  const handleFullEditModeClose = () => {
    setFullEditModeOpen(false);
  };

  const isLoading = isDynamicLoading && !fullEditModeOpen;

  return (
    <>
      <Dialog
        fullScreen
        open={open && !fullEditModeOpen}
        onClose={onClose}
        TransitionComponent={Transition}
        sx={{ 
          "& .MuiDialog-paper": { 
            backgroundColor: "#ffffff",
            height: '100vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
          } 
        }}
      >
        {/* HEADER - Always shows synchronized totalEstimate (Layout + Furniture) */}
        <CostEstimationHeader
          currentProject={currentProject}
          projectLocation={projectLocation}
          floorCount={floorCount}
          totalAreaSqft={totalAreaSqft}
          totalEstimate={totalEstimate}
          showChanges={showChanges}
          setShowChanges={setShowChanges}
          selectedQuality={selectedQuality}
          setSelectedQuality={setSelectedQuality}
          onClose={onClose}
          onEdit={() => setFullEditModeOpen(true)}
          isDynamicLoading={isDynamicLoading}
          isBusinessUser={isBusinessUser}
        />

        <Box sx={{ px: 3, mt: 1 }}>
          <CommonTab
            value={activeTab}
            onChange={(_: any, newValue: any) => setActiveTab(newValue)}
            tabs={tabs.map(t => ({ value: t.id, label: t.label }))}
            activeColor="#26a69a"
            showDivider={true}
          />
        </Box>

        <Box sx={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {activeTab === "layout" && (
            <LayoutTab
              showChanges={showChanges}
              isDynamicDataActive={isDynamicDataActive}
              dynamicEstimatedData={dynamicEstimatedData}
              EstimatedData={EstimatedData}
              selectedRccGrade={selectedRccGrade}
              selectedBrickType={selectedBrickType}
              selectedTileQuality={selectedTileQuality}
              selectedPaintingQuality={selectedPaintingQuality}
              propertyDirection={propertyDirection}
              floorCount={floorCount}
              totalAreaSqft={totalAreaSqft}
              getPlumbingTotalCost={getPlumbingTotalCost}
              doorsAndWindows={doorsAndWindows}
              subStructure={subStructure}
              additionalCosts={additionalCosts}
              costPerSqFt={costPerSqFt}
            />
          )}

          {activeTab === "layoutPrice" && (
            <LayoutPriceTab
              showChanges={showChanges}
              selectedQuality={selectedQuality}
              setSelectedQuality={setSelectedQuality}
              costPerSqFt={costPerSqFt}
              selectedBrickType={selectedBrickType}
              setSelectedBrickType={setSelectedBrickType}
              selectedRccGrade={selectedRccGrade}
              setSelectedRccGrade={setSelectedRccGrade}
              isDynamicDataActive={isDynamicDataActive}
              dynamicEstimatedData={dynamicEstimatedData}
              EstimatedData={EstimatedData}
              selectedTileQuality={selectedTileQuality}
              setSelectedTileQuality={setSelectedTileQuality}
              selectedPaintingQuality={selectedPaintingQuality}
              setSelectedPaintingQuality={setSelectedPaintingQuality}
              getCarpentryTotalCost={getCarpentryTotalCost}
              getPlumbingTotalCost={getPlumbingTotalCost}
              getTilesTotalCost={getTilesTotalCost}
              getPaintingTotalCost={getPaintingTotalCost}
              getElectricalTotalCost={getElectricalTotalCost}
              maxValue={maxValue}
              total={totalEstimate}
              totalsummary_cost_List={totalsummary_cost_List}
              propertyDirection={propertyDirection}
              floorCount={floorCount}
              totalAreaSqft={totalAreaSqft}
              doorsAndWindows={doorsAndWindows}
              subStructure={subStructure}
              additionalCosts={additionalCosts}
              bricksTotal={bricksTotal} // 🛠️ Passed for Sync
              rccTotal={rccTotal}       // 🛠️ Passed for Sync
              otherStructural={otherStructural} // 🛠️ Passed for Sync
              selectedSubStructureQuality={selectedSubStructureQuality}
              setSelectedSubStructureQuality={setSelectedSubStructureQuality}
              selectedExternalWorksQuality={selectedExternalWorksQuality}
              setSelectedExternalWorksQuality={setSelectedExternalWorksQuality}
              selectedMEPQuality={selectedMEPQuality}
              setSelectedMEPQuality={setSelectedMEPQuality}
            />
          )}

          {activeTab === "interior" && (
            <InteriorTab
              selectedObject={selectedObject}
              setSelectedObject={setSelectedObject}
              objectTypes={objectTypes}
              setSelectedMaterial={setSelectedMaterial}
              selectedMaterial={selectedMaterial}
              itemsInSelectedArea={itemsInSelectedArea}
              EstimatedData={EstimatedData}
              selectedRoomName={selectedRoomName}
              floorPlanData={currentProject}
              itemsGroupedByRoom={itemsGroupedByRoom}
              itemsWithCosts={itemsWithCosts}
              allRoomsWithCosts={allRoomsWithCosts}
              maxValue={maxValue}
              thumbnailBlobUrls={thumbnailBlobUrls}
            />
          )}

          {activeTab === "final" && (
            <FinalAnalysisTab
              currentProject={currentProject}
              EstimatedData={EstimatedData}
              dynamicEstimatedData={dynamicEstimatedData}
              isDynamicDataActive={isDynamicDataActive}
              totalEstimate={totalEstimate}
              maxValue={maxValue}
              totalsummary_cost_List={totalsummary_cost_List}
              furnitureTotal={furnitureTotal}
              doorsAndWindows={doorsAndWindows}
              selectedBrickType={selectedBrickType}
              selectedRccGrade={selectedRccGrade}
              selectedTileQuality={selectedTileQuality}
              selectedPaintingQuality={selectedPaintingQuality}
              projectLocation={projectLocation}
              floorCount={floorCount}
              totalAreaSqft={totalAreaSqft}
              propertyDirection={propertyDirection}
              costPerSqFt={costPerSqFt}
              getPaintingTotalCost={getPaintingTotalCost}
              getTilesTotalCost={getTilesTotalCost}
              getPlumbingTotalCost={getPlumbingTotalCost}
              getCarpentryTotalCost={getCarpentryTotalCost}
              getElectricalTotalCost={getElectricalTotalCost}
              subStructure={subStructure}
              additionalCosts={additionalCosts}
            />
          )}
        </Box>
      </Dialog>

      {fullEditModeOpen && (
        <ErrorBoundary>
          {isLoading ? (
            <Dialog open={true} fullScreen>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', flexDirection: 'column', gap: 2 }}>
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#29B0A1]"></div>
                <Label label="Recalculating costs..." sx={{ color: '#64748b' }} />
              </Box>
            </Dialog>
          ) : (
            <FullCostEditMode
              open={fullEditModeOpen}
              onClose={handleFullEditModeClose}
              initialProps={safeInitialProps}
            />
          )}
        </ErrorBoundary>
      )}
    </>
  );
};

export default CostEstimationDetails;