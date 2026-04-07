import React, { useCallback, useState, useMemo, useRef, useEffect } from 'react';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import type { LineMaterial } from '../../../core/models/Line';
import type { TextureLibraryItem, WallSide } from '../shared/editorTypes';
import { toDisplay, toInternal } from '../../../core/utils/units';
import { MaterialEditorLeftPanel } from './MaterialEditorLeftPanel';
import { MaterialEditorCanvas } from './MaterialEditorCanvas';
import { MaterialEditorRightPanel } from './MaterialEditorRightPanel';
import { CurrentTextureIndicator } from './CurrentTextureIndicator';

interface MaterialEditorProps {
    wallId: string;
    onClose: () => void;
}

/**
 * Full-screen Material Editor dialog.
 *
 * Architecture for performance:
 *  - Uses Zustand selectors (not full store) to minimise re-renders
 *  - Local state for editing; commits to store only on Finish/Texture Select
 *  - Canvas rendering is rAF-based, decoupled from React render cycle
 *  - Components are React.memo'd with stable callbacks
 *  - Initial material snapshot stored in ref for Reset
 */
export const MaterialEditor: React.FC<MaterialEditorProps> = React.memo(({ wallId, onClose }) => {
    const wall = useSceneStore(useCallback(s => s.activeLayer.lines[wallId], [wallId]));
    const vertices = useSceneStore(s => s.activeLayer.vertices);
    const allLines = useSceneStore(s => s.activeLayer.lines);
    const updateWall = useSceneStore(s => s.updateWall);
    const unit = useUIStore(s => s.unit);

    const [side, setSide] = useState<WallSide>('outer');

    // Snapshot for reset
    const initialRef = useRef<{ inner: LineMaterial; outer: LineMaterial } | null>(null);
    useEffect(() => {
        if (wall && !initialRef.current) {
            initialRef.current = {
                inner: { ...wall.inner_properties.material },
                outer: { ...wall.outer_properties.material },
            };
        }
    }, [wall]);

    const currentMaterial = useMemo<LineMaterial>(() => {
        if (!wall) return { code: 'DEFAULT', color: '#b0bec5' };
        return side === 'inner' ? wall.inner_properties.material : wall.outer_properties.material;
    }, [wall, side]);

    const handleTextureSelect = useCallback((tex: TextureLibraryItem) => {
        // Find base/diffuse texture URL from low_Resolution_Url only (matching existing project)
        const baseKeywords = ['base', 'basecolor', 'diffuse', 'albedo', 'diff', 'color'];
        let mapUrl = '';

        // Use low_Resolution_Url only (existing project uses this)
        if (Array.isArray(tex.low_Resolution_Url) && tex.low_Resolution_Url.length > 0) {
            const baseUrl = tex.low_Resolution_Url.find((u: string) => {
                const lower = u.toLowerCase();
                return baseKeywords.some(k => lower.includes(k));
            });
            mapUrl = baseUrl || tex.low_Resolution_Url[0];
        }
        // Fallback to thumbnail if no texture URL found
        if (!mapUrl) mapUrl = tex.thumbnailIcon || '';

        const scaleVal = Number(tex.scale);
        const repeatX = Number.isFinite(scaleVal) && scaleVal > 0 ? 1 / scaleVal : 1;
        const prop = side === 'inner' ? 'inner_properties' : 'outer_properties';
        updateWall(wallId, {
            [prop]: {
                material: {
                    code: tex.textureLibraryName || 'TEXTURE',
                    map: mapUrl,
                    color: currentMaterial.color,
                    roughness: currentMaterial.roughness ?? 0.8,
                    metalness: currentMaterial.metalness ?? 0,
                    repeatX,
                    repeatY: repeatX,
                },
            },
        });
    }, [wallId, side, updateWall, currentMaterial]);

    const handleColorChange = useCallback((color: string) => {
        const hexColor = color.replace('#', '');
        const prop = side === 'inner' ? 'inner_properties' : 'outer_properties';
        updateWall(wallId, {
            [prop]: {
                material: {
                    ...currentMaterial,
                    color: hexColor,
                },
            },
        });
    }, [wallId, side, updateWall, currentMaterial]);

    const handleColorClear = useCallback(() => {
        const prop = side === 'inner' ? 'inner_properties' : 'outer_properties';
        updateWall(wallId, {
            [prop]: {
                material: {
                    ...currentMaterial,
                    color: 'b0bec5',
                    map: undefined,
                },
            },
        });
    }, [wallId, side, updateWall, currentMaterial]);

    // Update repeatX when user changes Width input (value is in display unit, stored as mm internally)
    const handleRepeatXChange = useCallback((displayVal: number) => {
        const mmVal = toInternal(displayVal, unit);
        if (!Number.isFinite(mmVal) || mmVal <= 0) return;
        const prop = side === 'inner' ? 'inner_properties' : 'outer_properties';
        updateWall(wallId, {
            [prop]: { material: { ...currentMaterial, repeatX: mmVal } },
        });
    }, [wallId, side, updateWall, currentMaterial, unit]);

    // Update repeatY when user changes Depth input (value is in display unit, stored as mm internally)
    const handleRepeatYChange = useCallback((displayVal: number) => {
        const mmVal = toInternal(displayVal, unit);
        if (!Number.isFinite(mmVal) || mmVal <= 0) return;
        const prop = side === 'inner' ? 'inner_properties' : 'outer_properties';
        updateWall(wallId, {
            [prop]: { material: { ...currentMaterial, repeatY: mmVal } },
        });
    }, [wallId, side, updateWall, currentMaterial, unit]);

    const handleReset = useCallback(() => {
        if (!initialRef.current) return;
        updateWall(wallId, {
            inner_properties: { material: { ...initialRef.current.inner } },
            outer_properties: { material: { ...initialRef.current.outer } },
        });
    }, [wallId, updateWall]);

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

    if (!wall) {
        return (
            <div style={overlayStyle} onClick={onClose}>
                <div style={{ color: '#fff', fontSize: 16 }}>Wall not found</div>
            </div>
        );
    }

    return (
        <div style={overlayStyle}>
            <div style={editorShellStyle} onClick={e => e.stopPropagation()}>
                {/* Left Panel */}
                <MaterialEditorLeftPanel
                    wallSide={side}
                    onWallSideChange={setSide}
                    currentMaterial={currentMaterial}
                    onTextureSelect={handleTextureSelect}
                    onColorChange={handleColorChange}
                    onColorClear={handleColorClear}
                    onClose={onClose}
                />

                {/* Center Canvas */}
                <div style={{ flex: 1, position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                    <CurrentTextureIndicator
                        material={currentMaterial}
                        sideLabel={side === 'inner' ? 'inner' : 'outer'}
                    />
                    <MaterialEditorCanvas
                        wall={wall}
                        vertices={vertices}
                        unit={unit}
                        side={side}
                        allLines={allLines}
                    />
                </div>

                {/* Right Panel */}
                <MaterialEditorRightPanel
                    wall={wall}
                    vertices={vertices}
                    unit={unit}
                    side={side}
                    repeatX={Number.isFinite(currentMaterial.repeatX) ? currentMaterial.repeatX! : 1}
                    repeatY={Number.isFinite(currentMaterial.repeatY) ? currentMaterial.repeatY! : 1}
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
