import React, { useMemo, useCallback } from 'react';
import * as THREE from 'three';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { useShallow } from 'zustand/react/shallow';

const SCALE_3D = 1000;
const sc = (v: number) => v / SCALE_3D;

interface ExternalArea3DProps {
    areaId: string;
}

export const ExternalArea3D: React.FC<ExternalArea3DProps> = ({ areaId }) => {
    // ── Granular selectors ────────────────────────────────────────────────────
    const area = useSceneStore((s) => s.activeLayer.externalAreas[areaId]);
    const vIds = area?.vertices || [];
    const perimeterVertices = useSceneStore(
        useShallow((s) => vIds.map(vid => s.activeLayer.vertices[vid]).filter(Boolean))
    );

    const select = useUIStore((s) => s.select);
    const selectedId = useUIStore((s) => s.selectedId);
    const selectedType = useUIStore((s) => s.selectedType);
    const isSelected = selectedId === areaId && selectedType === 'external_area';

    // ── Generate Geometry Sync ────────────────────────────────────────────────
    // Since external areas are simple flat ground polygons and usually not too complex,
    // we can generate the ShapeBuffer synchronously without the worker overhead,
    // or just generate the geometry directly here using THREE.ShapeGeometry.
    const geometry = useMemo(() => {
        if (!area || perimeterVertices.length < 3) return null;

        const shape = new THREE.Shape();
        shape.moveTo(sc(perimeterVertices[0].x), sc(perimeterVertices[0].y));
        for (let i = 1; i < perimeterVertices.length; i++) {
            shape.lineTo(sc(perimeterVertices[i].x), sc(perimeterVertices[i].y));
        }
        shape.closePath();

        // Create flat geometry instead of extruding
        const geo = new THREE.ShapeGeometry(shape);
        // Ensure UVs are correctly scaled (1 unit = 1 meter)
        const posAttribute = geo.attributes.position;
        const uvAttribute = geo.attributes.uv;
        for (let i = 0; i < posAttribute.count; i++) {
            uvAttribute.setXY(i, posAttribute.getX(i), posAttribute.getY(i));
        }
        geo.computeVertexNormals();

        // ShapeGeometry is drawn on XY plane. We rotate the mesh to lie on XZ floor.
        return geo;
    }, [area, perimeterVertices]);

    // ── Handle Material ───────────────────────────────────────────────────────
    const material = useMemo(() => {
        if (!area) return new THREE.MeshBasicMaterial({ color: 0x8B9A46 });

        const baseColor = parseInt((area.material?.color as string || '#8B9A46').replace('#', ''), 16);
        const mat = new THREE.MeshStandardMaterial({
            color: baseColor,
            roughness: 0.8,
            metalness: 0.1,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -1, // Pull slightly forward to prevent Z-fighting with ground
            polygonOffsetUnits: -1
        });
        return mat;
    }, [area?.material?.color]);

    const highlightMaterial = useMemo(() => {
        return new THREE.MeshBasicMaterial({ 
            color: 0x4CAF50, 
            transparent: true, 
            opacity: 0.3, 
            side: THREE.DoubleSide,
            depthTest: false
        });
    }, []);

    const handleClick = useCallback((e: any) => {
        if (useUIStore.getState().interactionMode3D !== 'EDIT') return;
        e.stopPropagation();
        select('external_area', areaId);
    }, [select, areaId]);

    if (!area || !geometry) return null;

    return (
        <group>
            {/* Ground Plane (ShapeGeometry drawn in XY, rotated to XZ) */}
            <mesh
                geometry={geometry}
                material={material}
                rotation={[-Math.PI / 2, 0, 0]}
                position={[0, 0.005, 0]} // Just slightly above 0 to prevent z-fighting with the main grid
                receiveShadow
                onClick={handleClick}
            />

            {/* Selection Highlight */}
            {isSelected && (
                <mesh
                    geometry={geometry}
                    material={highlightMaterial}
                    rotation={[-Math.PI / 2, 0, 0]}
                    position={[0, 0.02, 0]} // slightly above the area itself
                />
            )}
        </group>
    );
};
