import React, { useCallback, useState, useMemo, useRef, useEffect } from 'react';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import type { LineMaterial } from '../../../core/models/Line';
import type { AreaMaterialConfig } from '../../../core/models/Area';
import type { TextureLibraryItem, WallSide, EditorMode } from '../shared/editorTypes';
import { calculateInnerPolygon } from '../../../core/geometry/polygonUtils';
import type { Point2D } from '../../../core/geometry/polygonUtils';
import { isPointInPolygon } from '../../../core/geometry/polygonUtils';
import { getBaseTexture, getNormalTexture, getRoughnessTexture, getMetallicTexture } from '../../../core/utils/imageUtils';
import {
    DEFAULT_REPEAT_MM,
    DEFAULT_ROUGHNESS,
    DEFAULT_METALNESS,
    DEFAULT_WALL_COLOR,
    DEFAULT_WALL_COLOR_HASH,
    TEXTURE_APPLIED_COLOR,
    MATERIAL_CODE_DEFAULT,
    MATERIAL_CODE_TEXTURE,
    EMPTY_MATERIAL_URLS,
} from '../../../core/constants/materialConstants';
import { MaterialEditorLeftPanel } from './MaterialEditorLeftPanel';
import { MaterialEditorCanvas } from './MaterialEditorCanvas';
import { MaterialEditorRightPanel } from './MaterialEditorRightPanel';
import { CurrentTextureIndicator } from './CurrentTextureIndicator';
import { useFloorDrawingMode } from './useFloorDrawingMode';
import { Edit as EditIcon, Delete as DeleteIcon, DragIndicator as DragIndicatorIcon } from '@mui/icons-material';

interface MaterialEditorProps {
    elementId: string;
    /** When provided (3D), side is fixed; when null (2D), user picks side in left panel */
    side: 'inner' | 'outer' | null;
    onClose: () => void;
    editorMode?: EditorMode;
}

/**
 * Full-screen Material Editor dialog.
 * Common editor for wall / floor sub-editors.
 *
 * repeatX / repeatY = physical tile size in mm (how wide/tall one texture image is in the real world).
 * Canvas uses: numberOfTiles = wallSizeMm / repeatX  →  tilePixels = canvasRectPx / numberOfTiles
 * If repeatX == wallWidth, one image fills the wall.
 */
export const MaterialEditor: React.FC<MaterialEditorProps> = React.memo(({ elementId, side: sideProp, onClose, editorMode = 'wall' }) => {
    const isFloor = editorMode === 'floor';

    // Wall data
    const wallElement = useSceneStore(useCallback(s => isFloor ? null : s.activeLayer.lines[elementId], [elementId, isFloor]));
    // Floor data
    const areaElement = useSceneStore(useCallback(s => isFloor ? s.activeLayer.areas[elementId] : null, [elementId, isFloor]));

    const vertices = useSceneStore(s => s.activeLayer.vertices);
    const allLines = useSceneStore(s => s.activeLayer.lines);
    const updateWall = useSceneStore(s => s.updateWall);
    const updateArea = useSceneStore(s => s.updateArea);
    const unit = useUIStore(s => s.unit);

    // 2D mode: user picks side in left panel (internal state)
    // 3D mode: side is fixed from prop
    // Floor mode: no sides
    const [localSide, setLocalSide] = useState<WallSide>('outer');
    const activeSide: WallSide = sideProp ?? localSide;

    // Snapshot for reset
    const initialRef = useRef<{ inner?: LineMaterial; outer?: LineMaterial; floor?: AreaMaterialConfig } | null>(null);
    useEffect(() => {
        if (initialRef.current) return;
        if (isFloor && areaElement) {
            initialRef.current = {
                floor: { ...areaElement.floor_properties.material },
            };
        } else if (!isFloor && wallElement) {
            initialRef.current = {
                inner: { ...wallElement.inner_properties.material },
                outer: { ...wallElement.outer_properties.material },
            };
        }
    }, [wallElement, areaElement, isFloor]);

    // ── Floor drawing mode ──
    const floorPolygon = useMemo<Point2D[]>(() => {
        if (!isFloor || !areaElement) return [];
        const pts: Point2D[] = [];
        for (const vid of areaElement.vertices) {
            const v = vertices[vid];
            if (v) pts.push({ x: v.x, y: v.y });
        }
        return pts;
    }, [isFloor, areaElement, vertices]);

    // Compute half-wall-thickness per edge for floor rendering
    const floorEdgeThicknesses = useMemo<number[]>(() => {
        if (!isFloor || !areaElement) return [];
        const thicknesses: number[] = [];
        const areaVerts = areaElement.vertices;
        for (let i = 0; i < areaVerts.length; i++) {
            const v1 = areaVerts[i];
            const v2 = areaVerts[(i + 1) % areaVerts.length];
            // Find the wall (line) connecting these two vertices
            let wallThickness = 10; // default 10mm
            for (const lineId of Object.keys(allLines)) {
                const line = allLines[lineId];
                if ((line.vertices[0] === v1 && line.vertices[1] === v2) ||
                    (line.vertices[0] === v2 && line.vertices[1] === v1)) {
                    wallThickness = line.properties?.thickness?.length ?? 10;
                    break;
                }
            }
            thicknesses.push(wallThickness / 2);
        }
        return thicknesses;
    }, [isFloor, areaElement, allLines]);

    // Compute the inner floor polygon (inset from wall centerlines by half wall thickness + safety margin)
    // This matches the existing project's calculateInnerPolygonPointsWithIndividualThicknesses
    const innerFloorPolygon = useMemo<Point2D[]>(() => {
        if (floorPolygon.length < 3 || floorEdgeThicknesses.length === 0) return floorPolygon;
        // Add 0.5mm safety margin per edge, matching existing project
        const thicknessesWithMargin = floorEdgeThicknesses.map(t => t + 0.5);
        return calculateInnerPolygon(floorPolygon, thicknessesWithMargin);
    }, [floorPolygon, floorEdgeThicknesses]);

    const handleShapesChange = useCallback((shapes: import('../../../core/models/Area').CustomShape[]) => {
        if (!isFloor) return;
        updateArea(elementId, {
            floor_properties: { customShapes: shapes },
        } as any);
    }, [isFloor, elementId, updateArea]);

    const floorDrawing = useFloorDrawingMode({
        floorPolygon: innerFloorPolygon,
        initialShapes: areaElement?.floor_properties.customShapes ?? [],
        onShapesChange: handleShapesChange,
    });

    // Ensure only one tool is active at a time
    const handleStartDrawing = useCallback(() => {
        floorDrawing.startDrawing();
    }, [floorDrawing]);

    const handleRightClick = useCallback(() => {
        if (floorDrawing.isDrawing) {
            floorDrawing.stopDrawing();
        }
    }, [floorDrawing]);

    // Draw menu state
    const [showDrawMenu, setShowDrawMenu] = useState(false);

    // Unified click/move handlers that dispatch to the active tool
    const handleCanvasClick = useCallback((worldPt: { x: number; y: number }, zoom: number) => {
        if (floorDrawing.isDrawing) {
            floorDrawing.handleClick(worldPt, zoom);
        } else {
            // Selection mode — allow clicking shapes
            floorDrawing.handleClick(worldPt, zoom);
        }
    }, [floorDrawing]);

    const handleCanvasMouseMove = useCallback((worldPt: { x: number; y: number }, zoom: number) => {
        if (floorDrawing.isDrawing) {
            floorDrawing.handleMouseMove(worldPt, zoom);
        }
    }, [floorDrawing]);

    // Paving context menu handler
    const handlePavingMenuSelect = useCallback((action: string) => {
        if (!floorDrawing.selectedShapeId) return;
        if (action === 'delete') {
            floorDrawing.deleteShape(floorDrawing.selectedShapeId);
        }
    }, [floorDrawing]);

    // Unified current material — both LineMaterial and AreaMaterialConfig share code, color, mapUrl, repeatX, repeatY, roughness, metalness
    const currentMaterial = useMemo<LineMaterial>(() => {
        if (isFloor && areaElement) {
            const fm = areaElement.floor_properties.material;
            return {
                code: fm.code ?? MATERIAL_CODE_DEFAULT,
                color: fm.color,
                mapUrl: fm.mapUrl,
                normalUrl: fm.normalUrl,
                roughnessUrl: fm.roughnessUrl,
                metalnessUrl: fm.metalnessUrl,
                aoUrl: fm.aoUrl,
                emissionUrl: fm.emissionUrl,
                displacementUrl: fm.displacementUrl,
                roughness: fm.roughness,
                metalness: fm.metalness,
                repeatX: fm.repeatX,
                repeatY: fm.repeatY,
            };
        }
        if (!isFloor && wallElement) {
            return activeSide === 'inner' ? wallElement.inner_properties.material : wallElement.outer_properties.material;
        }
        return { code: MATERIAL_CODE_DEFAULT, color: DEFAULT_WALL_COLOR_HASH };
    }, [wallElement, areaElement, activeSide, isFloor]);

    const handleTextureSelect = useCallback((tex: TextureLibraryItem) => {
        const lowRes = tex.low_Resolution_Url || '';
        const baseUrl = getBaseTexture(lowRes) || tex.thumbnailIcon || '';
        const normalUrl = getNormalTexture(lowRes) || '';
        const roughnessUrl = getRoughnessTexture(lowRes) || '';
        const metalnessUrl = getMetallicTexture(lowRes) || '';

        const materialUpdate = {
            code: tex.textureLibraryName || MATERIAL_CODE_TEXTURE,
            mapUrl: baseUrl,
            normalUrl,
            roughnessUrl,
            metalnessUrl,
            color: TEXTURE_APPLIED_COLOR,
            aoUrl: '',
            emissionUrl: '',
            displacementUrl: '',
            roughness: currentMaterial.roughness ?? DEFAULT_ROUGHNESS,
            metalness: currentMaterial.metalness ?? DEFAULT_METALNESS,
            repeatX: (Number.isFinite(currentMaterial.repeatX) && currentMaterial.repeatX! > 0) ? currentMaterial.repeatX! : DEFAULT_REPEAT_MM,
            repeatY: (Number.isFinite(currentMaterial.repeatY) && currentMaterial.repeatY! > 0) ? currentMaterial.repeatY! : DEFAULT_REPEAT_MM,
        };

        if (isFloor) {
            // If a custom shape is selected, apply texture to that shape only
            if (floorDrawing.selectedShapeId) {
                floorDrawing.updateShapeMaterial(floorDrawing.selectedShapeId, materialUpdate);
                return;
            }
            updateArea(elementId, {
                floor_properties: { material: materialUpdate },
            } as any);
        } else {
            const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
            updateWall(elementId, {
                [prop]: { material: materialUpdate },
            });
        }
    }, [elementId, activeSide, updateWall, updateArea, currentMaterial, isFloor, floorDrawing]);

    // Texture drag-and-drop handler — works for both floor and wall modes
    const handleCanvasDrop = useCallback((worldPt: { x: number; y: number }, e: React.DragEvent) => {
        try {
            const data = e.dataTransfer.getData('application/json');
            if (!data) return;
            const tex = JSON.parse(data) as TextureLibraryItem;

            const lowRes = tex.low_Resolution_Url || '';
            const baseUrl = getBaseTexture(lowRes) || tex.thumbnailIcon || '';
            const normalUrl = getNormalTexture(lowRes) || '';
            const roughnessUrl = getRoughnessTexture(lowRes) || '';
            const metalnessUrl = getMetallicTexture(lowRes) || '';

            const materialUpdate = {
                code: tex.textureLibraryName || MATERIAL_CODE_TEXTURE,
                mapUrl: baseUrl,
                normalUrl,
                roughnessUrl,
                metalnessUrl,
                color: TEXTURE_APPLIED_COLOR,
                aoUrl: '',
                emissionUrl: '',
                displacementUrl: '',
                roughness: currentMaterial.roughness ?? DEFAULT_ROUGHNESS,
                metalness: currentMaterial.metalness ?? DEFAULT_METALNESS,
                repeatX: (Number.isFinite(currentMaterial.repeatX) && currentMaterial.repeatX! > 0) ? currentMaterial.repeatX! : DEFAULT_REPEAT_MM,
                repeatY: (Number.isFinite(currentMaterial.repeatY) && currentMaterial.repeatY! > 0) ? currentMaterial.repeatY! : DEFAULT_REPEAT_MM,
            };

            if (isFloor) {
                // Hit-test: find which custom shape the drop landed on
                const shapes = floorDrawing.shapes;
                let hitShapeId: string | null = null;
                for (let i = shapes.length - 1; i >= 0; i--) {
                    if (isPointInPolygon(worldPt, shapes[i].points)) {
                        hitShapeId = shapes[i].id;
                        break;
                    }
                }
                if (hitShapeId) {
                    floorDrawing.updateShapeMaterial(hitShapeId, materialUpdate);
                } else {
                    updateArea(elementId, {
                        floor_properties: { material: materialUpdate },
                    } as any);
                }
            } else {
                // Wall mode
                const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
                updateWall(elementId, {
                    [prop]: { material: materialUpdate },
                });
            }
        } catch (err) {
            console.error('Error parsing dropped texture', err);
        }
    }, [isFloor, elementId, activeSide, updateWall, updateArea, currentMaterial, floorDrawing]);

    const handleColorChange = useCallback((color: string) => {
        const hexColor = color.replace('#', '');
        const materialUpdate = {
            ...currentMaterial,
            ...EMPTY_MATERIAL_URLS,
            color: hexColor,
        };

        if (isFloor) {
            if (floorDrawing.selectedShapeId) {
                floorDrawing.updateShapeMaterial(floorDrawing.selectedShapeId, materialUpdate);
                return;
            }
            updateArea(elementId, {
                floor_properties: { material: materialUpdate },
            } as any);
        } else {
            const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
            updateWall(elementId, {
                [prop]: { material: materialUpdate },
            });
        }
    }, [elementId, activeSide, updateWall, updateArea, currentMaterial, isFloor, floorDrawing]);

    const handleColorClear = useCallback(() => {
        const materialUpdate = {
            ...currentMaterial,
            ...EMPTY_MATERIAL_URLS,
            color: DEFAULT_WALL_COLOR,
        };

        if (isFloor) {
            if (floorDrawing.selectedShapeId) {
                floorDrawing.updateShapeMaterial(floorDrawing.selectedShapeId, materialUpdate);
                return;
            }
            updateArea(elementId, {
                floor_properties: { material: materialUpdate },
            } as any);
        } else {
            const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
            updateWall(elementId, {
                [prop]: { material: materialUpdate },
            });
        }
    }, [elementId, activeSide, updateWall, updateArea, currentMaterial, isFloor, floorDrawing]);

    // Width/Depth inputs: value arrives already in mm from the right panel
    const handleRepeatXChange = useCallback((mmVal: number) => {
        if (!Number.isFinite(mmVal) || mmVal <= 0) return;
        if (isFloor) {
            updateArea(elementId, {
                floor_properties: { material: { ...currentMaterial, repeatX: mmVal } },
            } as any);
        } else {
            const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
            updateWall(elementId, {
                [prop]: { material: { ...currentMaterial, repeatX: mmVal } },
            });
        }
    }, [elementId, activeSide, updateWall, updateArea, currentMaterial, isFloor]);

    const handleRepeatYChange = useCallback((mmVal: number) => {
        if (!Number.isFinite(mmVal) || mmVal <= 0) return;
        if (isFloor) {
            updateArea(elementId, {
                floor_properties: { material: { ...currentMaterial, repeatY: mmVal } },
            } as any);
        } else {
            const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
            updateWall(elementId, {
                [prop]: { material: { ...currentMaterial, repeatY: mmVal } },
            });
        }
    }, [elementId, activeSide, updateWall, updateArea, currentMaterial, isFloor]);

    const handleReset = useCallback(() => {
        if (!initialRef.current) return;
        if (isFloor && initialRef.current.floor) {
            updateArea(elementId, {
                floor_properties: { material: { ...initialRef.current.floor } },
            } as any);
        } else if (!isFloor) {
            const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
            const mat = initialRef.current[activeSide];
            if (mat) {
                updateWall(elementId, {
                    [prop]: { material: { ...mat } },
                });
            }
        }
    }, [elementId, activeSide, updateWall, updateArea, isFloor]);

    const handleFinish = useCallback(() => {
        onClose();
    }, [onClose]);

    // Escape key handler
    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (isFloor && floorDrawing.handleEscape()) return;
                onClose();
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [onClose, isFloor, floorDrawing]);

    const element = isFloor ? areaElement : wallElement;
    if (!element) {
        return (
            <div style={overlayStyle} onClick={onClose}>
                <div style={{ color: '#fff', fontSize: 16 }}>Element not found</div>
            </div>
        );
    }

    return (
        <div style={overlayStyle}>
            <div style={editorShellStyle} onClick={e => e.stopPropagation()}>
                {/* Left Panel */}
                <MaterialEditorLeftPanel
                    currentMaterial={currentMaterial}
                    onTextureSelect={handleTextureSelect}
                    onColorChange={handleColorChange}
                    onColorClear={handleColorClear}
                    onClose={onClose}
                    side={!isFloor && !sideProp ? localSide : undefined}
                    onSideChange={!isFloor && !sideProp ? setLocalSide : undefined}
                    editorMode={editorMode}
                />

                {/* Center Canvas */}
                <div
                    style={{ flex: 1, position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
                >
                    <CurrentTextureIndicator
                        material={currentMaterial}
                        sideLabel={isFloor ? 'floor' : activeSide}
                    />

                    {/* Floating Draw button — floor mode only */}
                    {isFloor && (
                        <div style={floatingDrawContainerStyle}>
                            <button
                                onClick={() => {
                                    if (floorDrawing.isDrawing) {
                                        floorDrawing.stopDrawing();
                                        setShowDrawMenu(false);
                                    } else {
                                        setShowDrawMenu(prev => !prev);
                                    }
                                }}
                                style={{
                                    ...floatingDrawBtnStyle,
                                    background: floorDrawing.isDrawing ? '#29B0A1' : '#2B2D31',
                                }}
                                title="Draw"
                            >
                                <EditIcon style={{ fontSize: 18, color: '#fff' }} />
                            </button>
                            {/* Dropdown menu */}
                            {showDrawMenu && !floorDrawing.isDrawing && (
                                <div style={drawMenuStyle}>
                                    <button
                                        onClick={() => {
                                            handleStartDrawing();
                                            setShowDrawMenu(false);
                                        }}
                                        style={drawMenuItemStyle}
                                    >
                                        straight line
                                    </button>
                                </div>
                            )}
                            {floorDrawing.isDrawing && (
                                <div style={floatingTooltipStyle}>straight line</div>
                            )}
                        </div>
                    )}
                    <MaterialEditorCanvas
                        element={isFloor ? undefined : wallElement!}
                        area={isFloor ? areaElement! : undefined}
                        vertices={vertices}
                        unit={unit}
                        side={activeSide}
                        allLines={allLines}
                        editorMode={editorMode}
                        currentMaterial={currentMaterial}
                        isDrawingMode={isFloor ? floorDrawing.isDrawing : undefined}
                        drawPoints={isFloor ? floorDrawing.drawPoints : undefined}
                        currentMousePos={isFloor ? floorDrawing.currentMousePos : undefined}
                        customShapes={isFloor ? floorDrawing.shapes : undefined}
                        selectedShapeId={isFloor ? floorDrawing.selectedShapeId : undefined}
                        onCanvasClick={isFloor ? handleCanvasClick : undefined}
                        onCanvasMouseMove={isFloor ? handleCanvasMouseMove : undefined}
                        onRightClick={isFloor ? handleRightClick : undefined}
                        onCanvasDrop={handleCanvasDrop}
                        innerFloorPolygon={isFloor ? innerFloorPolygon : undefined}
                    />

                    {/* Paving context menu — appears when a shape is selected */}
                    {isFloor && floorDrawing.selectedShapeId && !floorDrawing.isDrawing && (
                        <div style={pavingMenuStyle}>
                            <div style={pavingMenuDragHandle}>
                                <DragIndicatorIcon style={{ fontSize: 16, color: '#fff', transform: 'rotate(90deg)' }} />
                            </div>
                            <div style={pavingMenuRow}>
                                <button
                                    onClick={handlePavingMenuSelect.bind(null, 'delete')}
                                    style={pavingMenuBtnStyle}
                                    title="Delete"
                                >
                                    <DeleteIcon style={{ fontSize: 20, color: '#fff' }} />
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Right Panel */}
                <MaterialEditorRightPanel
                    element={isFloor ? undefined : wallElement!}
                    area={isFloor ? areaElement! : undefined}
                    vertices={vertices}
                    unit={unit}
                    side={activeSide}
                    repeatX={Number.isFinite(currentMaterial.repeatX) && currentMaterial.repeatX! > 0 ? currentMaterial.repeatX! : DEFAULT_REPEAT_MM}
                    repeatY={Number.isFinite(currentMaterial.repeatY) && currentMaterial.repeatY! > 0 ? currentMaterial.repeatY! : DEFAULT_REPEAT_MM}
                    onRepeatXChange={handleRepeatXChange}
                    onRepeatYChange={handleRepeatYChange}
                    onReset={handleReset}
                    onFinish={handleFinish}
                    allLines={allLines}
                    editorMode={editorMode}
                />
            </div>
        </div>
    );
});

MaterialEditor.displayName = 'MaterialEditor';

/* ── Styles ── */

const overlayStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 20000,
    display: 'flex',
    alignItems: 'stretch',
    justifyContent: 'stretch',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    backdropFilter: 'blur(2px)',
};

const editorShellStyle: React.CSSProperties = {
    display: 'flex',
    width: '100%',
    height: '100%',
    background: '#F8FAFC',
    fontFamily: "'Nunito', sans-serif",
};

const floatingDrawContainerStyle: React.CSSProperties = {
    position: 'absolute',
    top: 16,
    left: 16,
    zIndex: 200,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 6,
};

const floatingDrawBtnStyle: React.CSSProperties = {
    width: 44,
    height: 44,
    borderRadius: 12,
    border: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
    transition: 'all 0.2s',
};

const floatingTooltipStyle: React.CSSProperties = {
    background: '#2B2D31',
    color: '#fff',
    fontSize: '0.72rem',
    fontWeight: 600,
    padding: '4px 10px',
    borderRadius: 6,
    whiteSpace: 'nowrap',
    fontFamily: "'Nunito', sans-serif",
};

const drawMenuStyle: React.CSSProperties = {
    background: '#2B2D31',
    borderRadius: 6,
    padding: '2px 0',
    boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
    minWidth: 120,
};

const drawMenuItemStyle: React.CSSProperties = {
    display: 'block',
    width: '100%',
    background: 'transparent',
    border: 'none',
    color: '#fff',
    fontSize: '0.8rem',
    fontWeight: 500,
    padding: '8px 14px',
    cursor: 'pointer',
    textAlign: 'left',
    fontFamily: "'Nunito', sans-serif",
};

const pavingMenuStyle: React.CSSProperties = {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: 300,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
};

const pavingMenuDragHandle: React.CSSProperties = {
    background: '#202020',
    borderTopLeftRadius: 10,
    borderTopRightRadius: 0,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    padding: 4,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'grab',
};

const pavingMenuRow: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'row',
    gap: 4,
    background: '#202020',
    borderRadius: 4,
    borderTopLeftRadius: 0,
    padding: '4px 4px',
};

const pavingMenuBtnStyle: React.CSSProperties = {
    background: 'transparent',
    border: 'none',
    padding: 8,
    cursor: 'pointer',
    borderRadius: 4,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
};
