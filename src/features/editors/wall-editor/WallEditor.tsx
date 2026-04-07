import React, { useCallback, useState, useMemo, useRef, useEffect } from 'react';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import type { LineMaterial } from '../../../core/models/Line';
import type { TextureLibraryItem, WallSide } from '../shared/editorTypes';
import { WallEditorLeftPanel } from './WallEditorLeftPanel';
import { WallEditorCanvas } from './WallEditorCanvas';
import { WallEditorRightPanel } from './WallEditorRightPanel';
import { CurrentTextureIndicator } from './CurrentTextureIndicator';

interface WallEditorProps {
    wallId: string;
    onClose: () => void;
}

/**
 * Full-screen Wall Editor dialog.
 *
 * Architecture for performance:
 *  - Uses Zustand selectors (not full store) to minimise re-renders
 *  - Local state for editing; commits to store only on Finish/Texture Select
 *  - Canvas rendering is rAF-based, decoupled from React render cycle
 *  - Components are React.memo'd with stable callbacks
 *  - Initial material snapshot stored in ref for Reset
 */
export const WallEditor: React.FC<WallEditorProps> = React.memo(({ wallId, onClose }) => {
    const wall = useSceneStore(useCallback(s => s.activeLayer.lines[wallId], [wallId]));
    const vertices = useSceneStore(s => s.activeLayer.vertices);
    const allLines = useSceneStore(s => s.activeLayer.lines);
    const updateWall = useSceneStore(s => s.updateWall);
    const unit = useUIStore(s => s.unit);

    const [side, setSide] = useState<WallSide>('outer');
    const [textureScale, setTextureScale] = useState(100);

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
        // Find base/diffuse texture URL matching existing project's getBaseTexture logic.
        // Priority: low_Resolution_Url (existing project uses this) > high_Resolution_Url > thumbnailIcon
        const baseKeywords = ['base', 'basecolor', 'diffuse', 'albedo', 'diff', 'color'];
        let mapUrl = '';

        // Try low_Resolution_Url first (matches existing project)
        const urlArrays = [
            tex.low_Resolution_Url,
            tex.high_Resolution_Url,
        ];
        for (const urls of urlArrays) {
            if (mapUrl) break;
            if (Array.isArray(urls) && urls.length > 0) {
                const baseUrl = urls.find((u: string) => {
                    const lower = u.toLowerCase();
                    return baseKeywords.some(k => lower.includes(k));
                });
                mapUrl = baseUrl || urls[0];
            }
        }
        // Fallback to thumbnail if no texture URL found
        if (!mapUrl) mapUrl = tex.thumbnailIcon || '';

        const repeatX = tex.scale ? 1 / tex.scale : 1;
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

    const handleReset = useCallback(() => {
        if (!initialRef.current) return;
        updateWall(wallId, {
            inner_properties: { material: { ...initialRef.current.inner } },
            outer_properties: { material: { ...initialRef.current.outer } },
        });
        setTextureScale(100);
    }, [wallId, updateWall]);

    const handleFinish = useCallback(() => {
        // Apply texture scale if non-default
        if (textureScale !== 100) {
            const scale = textureScale / 100;
            const prop = side === 'inner' ? 'inner_properties' : 'outer_properties';
            updateWall(wallId, {
                [prop]: {
                    material: {
                        ...currentMaterial,
                        repeatX: (currentMaterial.repeatX ?? 1) * scale,
                        repeatY: (currentMaterial.repeatY ?? 1) * scale,
                    },
                },
            });
        }
        onClose();
    }, [wallId, side, textureScale, updateWall, currentMaterial, onClose]);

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
                <WallEditorLeftPanel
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
                    <WallEditorCanvas
                        wall={wall}
                        vertices={vertices}
                        unit={unit}
                        side={side}
                        allLines={allLines}
                    />
                </div>

                {/* Right Panel */}
                <WallEditorRightPanel
                    wall={wall}
                    vertices={vertices}
                    unit={unit}
                    side={side}
                    textureScale={textureScale}
                    onTextureScaleChange={setTextureScale}
                    onReset={handleReset}
                    onFinish={handleFinish}
                    allLines={allLines}
                />
            </div>
        </div>
    );
});

WallEditor.displayName = 'WallEditor';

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
