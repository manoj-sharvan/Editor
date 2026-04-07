import React, { useCallback, useState, useMemo, useRef, useEffect } from 'react';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import type { LineMaterial } from '../../../core/models/Line';
import type { TextureLibraryItem, WallSide } from '../shared/editorTypes';
import { computeJoins } from '../../../core/geometry/wallGeometry';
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
    FALLBACK_WALL_WIDTH,
    DEFAULT_WALL_HEIGHT,
    EMPTY_MATERIAL_URLS,
} from '../../../core/constants/materialConstants';
import { MaterialEditorLeftPanel } from './MaterialEditorLeftPanel';
import { MaterialEditorCanvas } from './MaterialEditorCanvas';
import { MaterialEditorRightPanel } from './MaterialEditorRightPanel';
import { CurrentTextureIndicator } from './CurrentTextureIndicator';

interface MaterialEditorProps {
    elementId: string;
    /** When provided (3D), side is fixed; when null (2D), user picks side in left panel */
    side: 'inner' | 'outer' | null;
    onClose: () => void;
}

/**
 * Full-screen Material Editor dialog.
 * Common editor for wall / floor / ceiling sub-editors.
 *
 * repeatX / repeatY = physical tile size in mm (how wide/tall one texture image is in the real world).
 * Canvas uses: numberOfTiles = wallSizeMm / repeatX  →  tilePixels = canvasRectPx / numberOfTiles
 * If repeatX == wallWidth, one image fills the wall.
 */
export const MaterialEditor: React.FC<MaterialEditorProps> = React.memo(({ elementId, side: sideProp, onClose }) => {
    const element = useSceneStore(useCallback(s => s.activeLayer.lines[elementId], [elementId]));
    const vertices = useSceneStore(s => s.activeLayer.vertices);
    const allLines = useSceneStore(s => s.activeLayer.lines);
    const updateElement = useSceneStore(s => s.updateWall);
    const unit = useUIStore(s => s.unit);

    // 2D mode: user picks side in left panel (internal state)
    // 3D mode: side is fixed from prop
    const [localSide, setLocalSide] = useState<WallSide>('outer');
    const activeSide: WallSide = sideProp ?? localSide;

    // Snapshot for reset
    const initialRef = useRef<{ inner: LineMaterial; outer: LineMaterial } | null>(null);
    useEffect(() => {
        if (element && !initialRef.current) {
            initialRef.current = {
                inner: { ...element.inner_properties.material },
                outer: { ...element.outer_properties.material },
            };
        }
    }, [element]);

    // Compute face dimensions (mm) for the active side
    const faceDimsMm = useMemo(() => {
        if (!element) return { widthMm: FALLBACK_WALL_WIDTH, heightMm: DEFAULT_WALL_HEIGHT };
        const va = vertices[element.vertices[0]];
        const vb = vertices[element.vertices[1]];
        if (!va || !vb) return { widthMm: FALLBACK_WALL_WIDTH, heightMm: DEFAULT_WALL_HEIGHT };

        const dx = vb.x - va.x;
        const dy = vb.y - va.y;
        const centerWidth = Math.sqrt(dx * dx + dy * dy);
        const heightMm = element.properties.height.length;

        const joins = computeJoins(allLines, vertices);
        const ej = joins.get(element.id);
        if (!ej) return { widthMm: centerWidth, heightMm };

        if (activeSide === 'inner') {
            const rdx = ej.end.right.x - ej.start.right.x;
            const rdy = ej.end.right.y - ej.start.right.y;
            return { widthMm: Math.sqrt(rdx * rdx + rdy * rdy), heightMm };
        }
        const ldx = ej.end.left.x - ej.start.left.x;
        const ldy = ej.end.left.y - ej.start.left.y;
        return { widthMm: Math.sqrt(ldx * ldx + ldy * ldy), heightMm };
    }, [element, vertices, allLines, activeSide]);

    const currentMaterial = useMemo<LineMaterial>(() => {
        if (!element) return { code: MATERIAL_CODE_DEFAULT, color: DEFAULT_WALL_COLOR_HASH };
        return activeSide === 'inner' ? element.inner_properties.material : element.outer_properties.material;
    }, [element, activeSide]);

    const handleTextureSelect = useCallback((tex: TextureLibraryItem) => {
        const lowRes = tex.low_Resolution_Url || '';

        const baseUrl = getBaseTexture(lowRes) || tex.thumbnailIcon || '';
        const normalUrl = getNormalTexture(lowRes) || '';
        const roughnessUrl = getRoughnessTexture(lowRes) || '';
        const metalnessUrl = getMetallicTexture(lowRes) || '';

        const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
        updateElement(elementId, {
            [prop]: {
                material: {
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
                },
            },
        });
    }, [elementId, activeSide, updateElement, currentMaterial]);

    const handleColorChange = useCallback((color: string) => {
        const hexColor = color.replace('#', '');
        const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
        updateElement(elementId, {
            [prop]: {
                material: {
                    ...currentMaterial,
                    ...EMPTY_MATERIAL_URLS,
                    color: hexColor,
                },
            },
        });
    }, [elementId, activeSide, updateElement, currentMaterial]);

    const handleColorClear = useCallback(() => {
        const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
        updateElement(elementId, {
            [prop]: {
                material: {
                    ...currentMaterial,
                    ...EMPTY_MATERIAL_URLS,
                    color: DEFAULT_WALL_COLOR,
                },
            },
        });
    }, [elementId, activeSide, updateElement, currentMaterial]);

    // Width/Depth inputs: value arrives already in mm from the right panel
    const handleRepeatXChange = useCallback((mmVal: number) => {
        if (!Number.isFinite(mmVal) || mmVal <= 0) return;
        const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
        updateElement(elementId, {
            [prop]: { material: { ...currentMaterial, repeatX: mmVal } },
        });
    }, [elementId, activeSide, updateElement, currentMaterial]);

    const handleRepeatYChange = useCallback((mmVal: number) => {
        if (!Number.isFinite(mmVal) || mmVal <= 0) return;
        const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
        updateElement(elementId, {
            [prop]: { material: { ...currentMaterial, repeatY: mmVal } },
        });
    }, [elementId, activeSide, updateElement, currentMaterial]);

    const handleReset = useCallback(() => {
        if (!initialRef.current) return;
        const prop = activeSide === 'inner' ? 'inner_properties' : 'outer_properties';
        updateElement(elementId, {
            [prop]: { material: { ...initialRef.current[activeSide] } },
        });
    }, [elementId, activeSide, updateElement]);

    const handleFinish = useCallback(() => {
        onClose();
    }, [onClose]);

    // Escape key to close
    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [onClose]);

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
                    side={sideProp ? undefined : localSide}
                    onSideChange={sideProp ? undefined : setLocalSide}
                />

                {/* Center Canvas */}
                <div style={{ flex: 1, position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                    <CurrentTextureIndicator
                        material={currentMaterial}
                        sideLabel={activeSide}
                    />
                    <MaterialEditorCanvas
                        element={element}
                        vertices={vertices}
                        unit={unit}
                        side={activeSide}
                        allLines={allLines}
                    />
                </div>

                {/* Right Panel */}
                <MaterialEditorRightPanel
                    element={element}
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
