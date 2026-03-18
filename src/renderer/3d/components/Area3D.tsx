import React, { useMemo, useCallback } from 'react';
import * as THREE from 'three';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { useShallow } from 'zustand/react/shallow';
import { getAreaMaterial } from '../../../core/engine/materialManager';

const SCALE_3D = 1000;
const sc = (v: number) => v / SCALE_3D;

interface Area3DProps {
    areaId: string;
}

export const Area3D: React.FC<Area3DProps> = ({ areaId }) => {
    // 🎯 ULTRA-GRANULAR SELECTORS
    const area = useSceneStore((s) => s.activeLayer.areas[areaId]);

    // Only re-renders if the SPECIFIC vertices defining this room change
    const vIds = area?.vertices || [];
    const perimeterVertices = useSceneStore(
        useShallow((s) => vIds.map(vid => s.activeLayer.vertices[vid]).filter(Boolean))
    );

    const select = useUIStore((s) => s.select);
    const selectedId = useUIStore((s) => s.selectedId);
    const selectedType = useUIStore((s) => s.selectedType);
    const hideCeilingFromAbove = useUIStore((s) => s.hideCeilingFromAbove);

    if (!area) return null;

    const isSelected = selectedId === areaId && selectedType === 'area';

    const shape = useMemo(() => {
        if (perimeterVertices.length < 3) return null;
        return new THREE.Shape(perimeterVertices.map((v) => new THREE.Vector2(sc(v.x), -sc(v.y))));
    }, [perimeterVertices]);

    const floorGeometry = useMemo(() => {
        if (!shape) return null;
        const thickness = sc(area.floor_properties.thickness || 20);
        if (thickness > 0) {
            return new THREE.ExtrudeGeometry(shape, {
                depth: thickness,
                bevelEnabled: false
            });
        }
        return new THREE.ShapeGeometry(shape);
    }, [shape, area.floor_properties.thickness]);

    const ceilingGeometry = useMemo(() => {
        if (!shape) return null;
        const thickness = sc(area.ceiling_properties.thickness || 152.4);
        if (thickness > 0) {
            return new THREE.ExtrudeGeometry(shape, {
                depth: thickness,
                bevelEnabled: false
            });
        }
        return new THREE.ShapeGeometry(shape);
    }, [shape, area.ceiling_properties.thickness]);

    if (!shape) return null;

    const areaHeight = sc(area.properties.height.length);
    const ceilThick = sc(area.ceiling_properties.thickness || 152.4);

    // ⚡ Memoize ceiling fallback geometry & selection geometry (was inline `new` in JSX = GC spike)
    const ceilingFlatGeo = useMemo(() => shape ? new THREE.ShapeGeometry(shape) : null, [shape]);
    const selectionGeo = useMemo(() => shape ? new THREE.ShapeGeometry(shape) : null, [shape]);

    const handleClick = useCallback((e: any) => {
        if (useUIStore.getState().interactionMode3D !== 'EDIT') return;
        e.stopPropagation();
        select('area', areaId);
    }, [select, areaId]);

    return (
        <group>
            {/* Layer */}
            {area.floor_properties.isvisible && floorGeometry && (
                <mesh
                    geometry={floorGeometry}
                    rotation={[-Math.PI / 2, 0, 0]}
                    receiveShadow
                    onClick={handleClick}
                >
                    <primitive
                        object={getAreaMaterial(area.floor_properties.material)}
                        attach="material"
                        side={THREE.DoubleSide}
                    />
                </mesh>
            )}

            {/* Ceiling */}
            {area.ceiling_properties.isvisible && (
                <mesh
                    geometry={(hideCeilingFromAbove ? ceilingFlatGeo : ceilingGeometry) as THREE.BufferGeometry}
                    rotation={[-Math.PI / 2, 0, 0]}
                    position={[0, hideCeilingFromAbove ? areaHeight : areaHeight + ceilThick, 0]}
                    receiveShadow
                    onClick={handleClick}
                >
                    <primitive
                        object={getAreaMaterial(area.ceiling_properties.material)}
                        attach="material"
                        side={hideCeilingFromAbove ? THREE.BackSide : THREE.DoubleSide}
                    />
                </mesh>
            )}

            {/* Selection Highlight */}
            {isSelected && selectionGeo && (
                <mesh
                    geometry={selectionGeo}
                    rotation={[-Math.PI / 2, 0, 0]}
                    position={[0, 0.012, 0]}
                >
                    <meshBasicMaterial
                        color="#00d4ff"
                        transparent
                        opacity={0.2}
                        side={THREE.DoubleSide}
                    />
                </mesh>
            )}
        </group>
    );
};
