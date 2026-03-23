import React, { useRef, useEffect, useMemo, useCallback } from 'react';
import * as THREE from 'three';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { useShallow } from 'zustand/react/shallow';
import { getAreaMaterial } from '../../../core/engine/materialManager';
import {
    requestAreaGeometry,
    applyBuffersToGeometry,
} from '../worker/SceneManager3D';
import type { AreaBuildParams } from '../worker/geometry.worker';

const SCALE_3D = 1000;
const sc = (v: number) => v / SCALE_3D;

interface Area3DProps { areaId: string; }

export const Area3D: React.FC<Area3DProps> = ({ areaId }) => {
    // ── Granular selectors ────────────────────────────────────────────────────
    const area = useSceneStore((s) => s.activeLayer.areas[areaId]);
    const vIds = area?.vertices || [];
    const perimeterVertices = useSceneStore(
        useShallow((s) => vIds.map(vid => s.activeLayer.vertices[vid]).filter(Boolean))
    );
    const select         = useUIStore((s) => s.select);
    const selectedId     = useUIStore((s) => s.selectedId);
    const selectedType   = useUIStore((s) => s.selectedType);
    const hideCeiling    = useUIStore((s) => s.hideCeilingFromAbove);

    // ── Persistent geometries ─────────────────────────────────────────────────
    const floorGeoRef   = useRef<THREE.BufferGeometry>(new THREE.BufferGeometry());
    const ceilGeoRef    = useRef<THREE.BufferGeometry>(new THREE.BufferGeometry());
    const selGeoRef     = useRef<THREE.BufferGeometry>(new THREE.BufferGeometry());

    // ── Worker-driven geometry update ─────────────────────────────────────────
    useEffect(() => {
        if (!area || perimeterVertices.length < 3) return;

        // Flat perimeter [x0,y0, x1,y1 …] in mm
        const perimeter: number[] = [];
        for (const v of perimeterVertices) { perimeter.push(v.x, v.y); }

        const params: AreaBuildParams = {
            perimeter,
            floorThickness:   area.floor_properties.thickness   || 20,
            ceilingThickness: area.ceiling_properties.thickness || 152.4,
            roomHeight:       area.properties.height.length,
        };

        let cancelled = false;
        requestAreaGeometry(areaId, params).then(({ floor, ceil }) => {
            if (cancelled) return;
            applyBuffersToGeometry(floorGeoRef.current,  floor);
            applyBuffersToGeometry(ceilGeoRef.current,   ceil);
            // Selection highlight reuses the floor shape (no extrusion needed)
            applyBuffersToGeometry(selGeoRef.current,    floor);
        }).catch(reason => {
            if (reason !== 'superseded' && reason !== 'cancelled') {
                console.warn('[Area3D] geometry error:', areaId, reason);
            }
        });

        return () => { cancelled = true; };
    }, [area, perimeterVertices, areaId]);

    // ── Dispose on unmount ────────────────────────────────────────────────────
    useEffect(() => {
        return () => {
            floorGeoRef.current.dispose();
            ceilGeoRef.current.dispose();
            selGeoRef.current.dispose();
        };
    }, []);

    if (!area) return null;

    const isSelected = selectedId === areaId && selectedType === 'area';
    const areaHeight = sc(area.properties.height.length);

    const handleClick = useCallback((e: any) => {
        if (useUIStore.getState().interactionMode3D !== 'EDIT') return;
        e.stopPropagation();
        select('area', areaId);
    }, [select, areaId]);

    // Floor and ceiling materials (shared via materialManager cache)
    const floorMat   = useMemo(() => getAreaMaterial(area.floor_properties.material),   [area.floor_properties.material]);
    const ceilingMat = useMemo(() => getAreaMaterial(area.ceiling_properties.material), [area.ceiling_properties.material]);

    return (
        <group>
            {/* Floor slab */}
            {area.floor_properties.isvisible && (
                <mesh
                    geometry={floorGeoRef.current}
                    receiveShadow
                    frustumCulled
                    onClick={handleClick}
                >
                    <primitive object={floorMat} attach="material" side={THREE.DoubleSide} />
                </mesh>
            )}

            {/* Ceiling slab */}
            {area.ceiling_properties.isvisible && (
                <mesh
                    geometry={hideCeiling ? floorGeoRef.current : ceilGeoRef.current}
                    position={[0, areaHeight, 0]}
                    receiveShadow
                    frustumCulled
                    onClick={handleClick}
                >
                    <primitive
                        object={ceilingMat}
                        attach="material"
                        side={hideCeiling ? THREE.BackSide : THREE.DoubleSide}
                    />
                </mesh>
            )}

            {/* Selection highlight */}
            {isSelected && (
                <mesh
                    geometry={selGeoRef.current}
                    position={[0, 0.012, 0]}
                >
                    <meshBasicMaterial color="#00d4ff" transparent opacity={0.2} side={THREE.DoubleSide} />
                </mesh>
            )}
        </group>
    );
};
