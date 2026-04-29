import React, { useMemo, useState, useEffect } from 'react';
import { Dialog, Box } from '@mui/material';
import { useAuthStore } from '../../store/authStore';
import { useSceneStore } from '../../store/sceneStore';
import { useBlueprintStore } from '../../store/savefloorplan';
import { useNotificationStore } from '../../store/notificationStore';
import { generateSVG, computeTotalArea, STYLES } from './utils';
import type { FloorplanStyle, LengthUnit, AreaUnitKey, AreaDimVisibilityMode } from './renderUtils';
import { exportAsImage, exportAsPDF, type ExportImageFormat, generateExportBlob } from './exportFormats';
import {
    GeneratorSidebar, GeneratorToolbar, GeneratorCanvas, HoleStylePanel, SavePlanDialog, GalleryDialog, GeneratorSettingsDialog
} from './ExportPlanDialogUI';

interface FloorPlanGeneratorDialogProps {
    open: boolean;
    onClose: () => void;
}

export const FloorPlanGeneratorDialog: React.FC<FloorPlanGeneratorDialogProps> = ({ open, onClose }) => {
    const { activeLayer, project, updateHole } = useSceneStore();
    const { user, projectBasicDetails } = useAuthStore();
    const { createBlueprint, projectBlueprints, fetchProjectBlueprints, saveplanloading } = useBlueprintStore();
    const showNotification = useNotificationStore(s => s.showNotification);

    const [selectedStyle, setSelectedStyle] = useState<FloorplanStyle>('classic');
    const [selectedLayerId, setSelectedLayerId] = useState<string | null>(activeLayer?.id || null);
    const [selectedHoleId, setSelectedHoleId] = useState<string | null>(null);
    const getInitialUnit = (u: any): LengthUnit => {
        if (!u) return 'm';
        const str = String(u).toLowerCase();
        if (str === 'in' || str === 'inch') return 'inch';
        if (str === 'ft' || str === 'feet') return 'ft';
        if (str === 'cm') return 'cm';
        if (str === 'mm') return 'mm';
        return 'm';
    };

    const initialUnit = getInitialUnit(project.unit);
    const [lengthUnit, setLengthUnit] = useState<LengthUnit>(initialUnit);
    const [areaUnit, setAreaUnit] = useState<AreaUnitKey>(['ft', 'inch'].includes(initialUnit) ? 'ft2' : 'm2');
    const [showDoors, setShowDoors] = useState(true);
    const [showFurniture, setShowFurniture] = useState(true);
    const [showDimensions, setShowDimensions] = useState(true);
    const [dimVisibilityMode, setDimVisibilityMode] = useState<AreaDimVisibilityMode>('area');
    const [isExporting, setIsExporting] = useState(false);
    const [zoom, setZoom] = useState(4);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
    const [isSaveDialogOpen, setIsSaveDialogOpen] = useState(false);
    const [savePlanName, setSavePlanName] = useState('');
    const [isGalleryOpen, setIsGalleryOpen] = useState(false);
    const [isSidebarOpen, setIsSidebarOpen] = useState(true);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);

    const [downloadAnchorEl, setDownloadAnchorEl] = useState<null | HTMLElement>(null);
    const [imageMenuAnchorEl, setImageMenuAnchorEl] = useState<null | HTMLElement>(null);
    const [pdfMenuAnchorEl, setPdfMenuAnchorEl] = useState<null | HTMLElement>(null);
    const [visibilityAnchorEl, setVisibilityAnchorEl] = useState<null | HTMLElement>(null);
    const [layerAnchorEl, setLayerAnchorEl] = useState<null | HTMLElement>(null);
    const styleConfig = STYLES.find(s => s.id === selectedStyle) ?? STYLES[1];
    const displayLayer = project.layers[selectedLayerId || ''] || activeLayer;
    const totalArea = useMemo(() => computeTotalArea(displayLayer, areaUnit), [displayLayer, areaUnit]);
    const [previewSvg, setPreviewSvg] = useState<string | null>(null);
    const [isLoadingSvg, setIsLoadingSvg] = useState(false);

    useEffect(() => {
        if (!displayLayer) {
            setPreviewSvg(null);
            return;
        }

        const timer = setTimeout(() => {
            setIsLoadingSvg(true);
            generateSVG(displayLayer, lengthUnit, areaUnit, styleConfig, showDoors, showFurniture, showDimensions, true, { dimVisibilityMode })
                .then(setPreviewSvg)
                .finally(() => setIsLoadingSvg(false));
        }, 300);

        return () => clearTimeout(timer);
    }, [displayLayer, lengthUnit, areaUnit, styleConfig, showDoors, showFurniture, showDimensions, dimVisibilityMode]);

    const handleDownload = async (format: ExportImageFormat = 'png') => {
        if (!previewSvg || !displayLayer) return;
        setIsExporting(true); setDownloadAnchorEl(null); setImageMenuAnchorEl(null);
        const sqft = parseFloat(computeTotalArea(displayLayer, 'ft2').split(' ')[0]);
        try { await exportAsImage({ svgData: previewSvg, format, resolution: 6000, backgroundColor: styleConfig.background, fileName: `${project.name || 'FloorPlan'}_${selectedStyle}`, projectName: project.name, floorName: displayLayer.name, totalSqft: sqft, direction: project.directionangle || 0 }); }
        catch (e) { console.error(e); } finally { setIsExporting(false); }
    };

    const handlePdfDownload = async (pageSize: string) => {
        if (!previewSvg || !displayLayer) return;
        setIsExporting(true); setDownloadAnchorEl(null); setPdfMenuAnchorEl(null);
        const sqft = parseFloat(computeTotalArea(displayLayer, 'ft2').split(' ')[0]);
        try { await exportAsPDF({ svgData: previewSvg, pageSize, backgroundColor: styleConfig.background, fileName: `${project.name || 'FloorPlan'}_${selectedStyle}`, projectName: project.name, floorName: displayLayer.name, totalSqft: sqft, direction: project.directionangle || 0 }); }
        catch (e) { console.error(e); } finally { setIsExporting(false); }
    };

    const handleSavePlan = async (planName: string) => {
        if (!user || !project || !activeLayer || !projectBasicDetails?.projectId) {
            console.error('Missing user, project details, or active layer for save');
            showNotification('Missing required details to save plan', 'error');
            return;
        }

        try {
            const sqft = parseFloat(computeTotalArea(activeLayer, 'ft2').split(' ')[0]);

            const blob = await generateExportBlob({
                svgData: previewSvg || '',
                projectName: project.name,
                floorName: activeLayer.name,
                totalSqft: sqft,
                floorAreaStats: [], // Can be calculated if needed
                backgroundColor: '#f2f2f2'
            });

            if (!blob) throw new Error('Failed to generate image blob');

            const fileName = `${planName.replace(/\s+/g, '_')}_${Date.now()}.png`;
            const imageFile = new File([blob], fileName, { type: 'image/png' });

            const response = await createBlueprint({
                ProjectId: projectBasicDetails.projectId,
                UserId: user.userId,
                BluePrintName: planName,
                ImageUrl: imageFile,
                IsActive: true,
                ModuleName: 'Editor',
                Activity: 'Save Plan'
            });

            // Refresh project blueprints after saving
            fetchProjectBlueprints(projectBasicDetails.projectId);

            setIsSaveDialogOpen(false);
            showNotification(response?.message,'success');
        } catch (error) {
            console.error('Save plan failed:', error);
            showNotification('Failed to save floor plan. Please try again.', 'error');
        }
    };

    return (
        <Dialog open={open} onClose={onClose} fullScreen sx={{ zIndex: 1300 }} PaperProps={{ sx: { bgcolor: '#e8ecef', overflow: 'hidden' } }}>
            <GeneratorToolbar
                onSettingsOpen={() => setIsSettingsOpen(true)}
                isExporting={isExporting}
                downloadAnchorEl={downloadAnchorEl}
                setDownloadAnchorEl={setDownloadAnchorEl}
                imageMenuAnchorEl={imageMenuAnchorEl}
                setImageMenuAnchorEl={setImageMenuAnchorEl}
                pdfMenuAnchorEl={pdfMenuAnchorEl}
                setPdfMenuAnchorEl={setPdfMenuAnchorEl}
                handleDownload={handleDownload}
                handlePdfDownload={handlePdfDownload}
                onSaveClick={() => setIsSaveDialogOpen(true)}
                onGalleryClick={() => {
                    if (projectBasicDetails?.projectId) {
                        fetchProjectBlueprints(projectBasicDetails.projectId);
                    }
                    setIsGalleryOpen(true);
                }}
                onClose={onClose}
            />

            <Box sx={{ display: 'flex', flex: 1, overflow: 'hidden', position: 'relative' }}>
                <GeneratorSidebar
                    STYLES={STYLES}
                    selectedStyle={selectedStyle}
                    setSelectedStyle={setSelectedStyle}
                    isOpen={isSidebarOpen}
                    onToggle={() => setIsSidebarOpen(!isSidebarOpen)}
                />
                <GeneratorCanvas
                    onWheel={(e: React.WheelEvent) => {
                        const d = e.deltaY > 0 ? 0.9 : 1.111;
                        setZoom(z => Math.min(Math.max(z * d, 0.1), 10));
                    }}
                    onMouseDown={(e: React.MouseEvent) => {
                        const target = e.target as HTMLElement;
                        const holeContainer = target.closest('[data-hole-id]');
                        if (holeContainer) {
                            const holeId = holeContainer.getAttribute('data-hole-id');
                            setSelectedHoleId(holeId);
                            return;
                        }
                        setIsDragging(true);
                        setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
                    }}
                    onMouseMove={(e: React.MouseEvent) => { if (isDragging) setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y }); }}
                    onMouseUp={() => setIsDragging(false)}
                    isDragging={isDragging}
                    background={styleConfig.background}
                    selectedStyle={selectedStyle}
                    pan={pan}
                    zoom={zoom}
                    previewSvg={previewSvg}
                    isLoadingSvg={isLoadingSvg}
                    handleZoomOut={() => setZoom(z => Math.max(z - 0.1, 0.1))}
                    handleZoomIn={() => setZoom(z => Math.min(z + 0.1, 10))}
                    handleReset={() => { setZoom(4); setPan({ x: 0, y: 0 }); }}
                    activeLayer={displayLayer}
                    projectLayers={project.layers}
                    selectedLayerId={selectedLayerId || activeLayer?.id || ''}
                    setSelectedLayerId={setSelectedLayerId}
                    layerAnchorEl={layerAnchorEl}
                    setLayerAnchorEl={setLayerAnchorEl}
                    showDoors={showDoors}
                    setShowDoors={setShowDoors}
                    showFurniture={showFurniture}
                    setShowFurniture={setShowFurniture}
                    showDimensions={showDimensions}
                    setShowDimensions={setShowDimensions}
                    visibilityAnchorEl={visibilityAnchorEl}
                    setVisibilityAnchorEl={setVisibilityAnchorEl}
                    totalArea={totalArea}
                    isSidebarOpen={isSidebarOpen}
                />

                {selectedHoleId && displayLayer?.holes[selectedHoleId] && (
                    <HoleStylePanel
                        hole={displayLayer.holes[selectedHoleId]}
                        onClose={() => setSelectedHoleId(null)}
                        onStyleChange={(st: string) => {
                            const hole = displayLayer.holes[selectedHoleId!];
                            const isWindow = (hole.type?.toLowerCase().includes('window') || hole.name?.toLowerCase().includes('window'));
                            const suffix = isWindow ? 'Window' : 'Door';
                            updateHole(selectedHoleId!, { name: `${st.charAt(0).toUpperCase() + st.slice(1)} ${suffix}` });
                        }}
                    />
                )}
            </Box>

            <SavePlanDialog
                open={isSaveDialogOpen}
                onClose={() => setIsSaveDialogOpen(false)}
                planName={savePlanName}
                setPlanName={setSavePlanName}
                onSave={() => handleSavePlan(savePlanName)}
                loading={saveplanloading}
            />

            <GalleryDialog
                open={isGalleryOpen}
                onClose={() => setIsGalleryOpen(false)}
                blueprints={projectBlueprints}
                loading={saveplanloading}
            />

            <GeneratorSettingsDialog
                open={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
                lengthUnit={lengthUnit}
                setLengthUnit={setLengthUnit}
                setAreaUnit={setAreaUnit}
                dimVisibilityMode={dimVisibilityMode}
                setDimVisibilityMode={setDimVisibilityMode}
            />
        </Dialog>
    );
};
