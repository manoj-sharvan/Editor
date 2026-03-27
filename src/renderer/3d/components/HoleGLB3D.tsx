import React, { useEffect, useState, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useUIStore } from '../../../store/uiStore';
import { resourceCache } from '../../../core/scene/ResourceCache';
import type { Hole } from '../../../core/models/Hole';

// ⚡ Module-level cache for zero-GC culling math
const _projScreenMatrix = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _sphere = new THREE.Sphere();

interface HoleGLB3DProps {
    hole: Hole;
    x: number;
    z: number;
    rotation: number;
}

export const HoleGLB3D: React.FC<HoleGLB3DProps> = ({ hole, x, z, rotation }) => {
    const { camera } = useThree();
    const interactionMode3D = useUIStore((state) => state.interactionMode3D);

    const [model, setModel] = useState<THREE.Group | null>(null);
    const groupRef = useRef<THREE.Group>(null!);

    useEffect(() => {
        let isMounted = true;
        const load = async () => {
            const FALLBACK = '/glb-assets/Door/Doors/green_Door_LP.glb';
            const source = hole.asset_urls?.GLB_File_URL || FALLBACK;
            try {
                const loadedModel = await resourceCache.loadAsset(source);
                if (isMounted && loadedModel) {
                    const cloned = loadedModel.clone(true);
                    setModel(cloned);
                }
            } catch (err) {
                // Fails silently for default placeholders if no asset is assigned
                if (source !== FALLBACK) {
                    console.error('[HoleGLB3D] Failed to load hole asset:', err);
                }
            }
        };

        load();
        return () => { isMounted = false; };
    }, [hole.asset_urls?.GLB_File_URL, hole.type]);

    const sc = (v: number) => v / 1000;
    const w = sc(hole.properties.width.length);
    const h = sc(hole.properties.height.length);
    const d = sc(hole.properties.thickness.length);
    const altitude = sc(hole.properties.altitude.length);

    const baseSizeRef = React.useRef<THREE.Vector3 | null>(null);
    const originOffsetRef = React.useRef<THREE.Vector3 | null>(null);

    // Adapt the loaded GLB to perfectly fit the hole's dimensions
    const fittedModel = useMemo(() => {
        if (!model) return null;

        if (!baseSizeRef.current || !originOffsetRef.current) {
            // Calculate base size of the newly loaded, unscaled model
            model.scale.set(1, 1, 1);
            model.position.set(0, 0, 0);
            model.updateMatrixWorld(true);

            const bbox = new THREE.Box3();
            model.traverse((child) => {
                if ((child as THREE.Mesh).isMesh) {
                    bbox.expandByObject(child);
                }
            });

            // If the model has absolutely no meshes (unlikely but safe), fallback to basic box
            if (bbox.isEmpty()) {
                bbox.setFromObject(model);
            }

            const size = new THREE.Vector3();
            bbox.getSize(size);
            baseSizeRef.current = size;

            const center = new THREE.Vector3();
            bbox.getCenter(center);

            // We need the pure geometric center of the raw model to perfectly re-center it
            originOffsetRef.current = center;
        }

        const size = baseSizeRef.current;
        const origin = originOffsetRef.current;

        if (size && origin) {
            // Calculate scale multipliers against the original bounds
            const scaleX = size.x > 0 ? w / size.x : 1;
            const scaleY = size.y > 0 ? h / size.y : 1;
            const scaleZ = size.z > 0 ? d / size.z : 1;

            // Apply flipX/flipZ by negating scale on the appropriate axis
            const fx = hole.flipX ? -1 : 1;
            const fz = hole.flipZ ? -1 : 1;

            model.scale.set(scaleX * fx, scaleY, scaleZ * fz);

            // To center perfectly:
            // Shift the geometry against its new geometrically expanded boundaries
            model.position.set(-origin.x * scaleX * fx, -origin.y * scaleY, -origin.z * scaleZ * fz);

            model.updateMatrixWorld(true);
        }

        return model;
    }, [model, w, h, d, hole.flipX, hole.flipZ]);

    // ⚡ Fast Frustum & Distance Culling (LOD pseudo-optimization)
    useFrame(() => {
        if (!groupRef.current) return;
        const cullingDist = interactionMode3D === 'WALK' ? 60 : 120;
        const cullingDistBehind = interactionMode3D === 'WALK' ? 15 : 1;
        const distSq = camera.position.distanceToSquared(groupRef.current.position);

        // 1. Math Check: Is it too far away?
        if (distSq > cullingDist * cullingDist) {
            groupRef.current.visible = false;
            return; // Skip calculating Frustum if it's already far
        }

        // 2. Math Check: Is it actually in front of the camera or behind it?
        _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projScreenMatrix);

        // Estimate a generous radius from hole dimensions (so doors don't pop out when half-hidden)
        const radius = Math.max(w, h, d);

        _sphere.set(groupRef.current.position, radius);
        const inFrustum = _frustum.intersectsSphere(_sphere);

        if (inFrustum) {
            groupRef.current.visible = true;
        } else {
            // Not in frustum (behind camera). Keep visible if within the Behind-Camera Buffer
            groupRef.current.visible = distSq <= cullingDistBehind * cullingDistBehind;
        }
    });

    // Provide a standardized placeholder when no GLB exists
    if (!fittedModel) {
        return (
            <group ref={groupRef} position={[x, altitude + h / 2, z]} rotation={[0, rotation, 0]}>
                <mesh>
                    <boxGeometry args={[w, h, d + 0.02]} />
                    <meshStandardMaterial
                        transparent
                        opacity={0.3}
                        color={hole.type === 'door' ? '#55efc4' : '#a29bfe'}
                        wireframe
                    />
                </mesh>
            </group>
        );
    }
    return (
        <group ref={groupRef} position={[x, altitude + h / 2, z]} rotation={[0, rotation, 0]}>
            <primitive object={fittedModel} />
        </group>
    );
};
