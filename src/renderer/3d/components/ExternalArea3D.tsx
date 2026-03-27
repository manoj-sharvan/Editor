import React, { useMemo, useCallback } from 'react';
import * as THREE from 'three';
import earcut from 'earcut';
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
    // We build a 3D slab manually to ensure 1:1 coordinate match with Area3D worker.
    // thickness is in mm, converts to metres for 3D.
    const geometry = useMemo(() => {
        if (!area || perimeterVertices.length < 3) return null;

        const thick = sc(area.properties.thickness?.length ?? 0);
        const n = perimeterVertices.length;
        const xs = new Float32Array(n);
        const zs = new Float32Array(n);
        const flat2D: number[] = [];

        for (let i = 0; i < n; i++) {
            const vx = sc(perimeterVertices[i].x);
            const vz = sc(perimeterVertices[i].y);
            xs[i] = vx;
            zs[i] = vz;
            flat2D.push(vx, vz);
        }

        // Triangulate the flat polygon (used for top and bot faces)
        const triIdx = earcut(flat2D, undefined, 2);
        if (triIdx.length === 0) return null;

        const verts: number[] = [];
        const norms: number[] = [];
        const uvs: number[] = [];
        const indices: number[] = [];

        // ── 1. Top Face (y = thick) ──────────────────────────────────────────
        const topStart = 0;
        for (let i = 0; i < n; i++) {
            verts.push(xs[i], thick, zs[i]);
            norms.push(0, 1, 0);
            uvs.push(xs[i], zs[i]);
        }
        for (const t of triIdx) indices.push(topStart + t);

        // ── 2. Side Walls & Bottom (if thickness > 0) ────────────────────────
        if (thick > 0.001) {
            // Bottom face (y = 0)
            const botStart = verts.length / 3;
            for (let i = 0; i < n; i++) {
                verts.push(xs[i], 0, zs[i]);
                norms.push(0, -1, 0);
                uvs.push(xs[i], zs[i]);
            }
            // Wind reverse for bottom
            for (let i = 0; i < triIdx.length; i += 3) {
                indices.push(botStart + triIdx[i], botStart + triIdx[i + 2], botStart + triIdx[i + 1]);
            }

            // Side faces
            for (let i = 0; i < n; i++) {
                const j = (i + 1) % n;
                const s = verts.length / 3;

                // Vertices for this quad (side)
                verts.push(xs[i], 0,     zs[i]); // 0
                verts.push(xs[j], 0,     zs[j]); // 1
                verts.push(xs[j], thick, zs[j]); // 2
                verts.push(xs[i], thick, zs[i]); // 3

                // Normal calculation for side
                const dx = xs[j] - xs[i];
                const dz = zs[j] - zs[i];
                const len = Math.sqrt(dx * dx + dz * dz) || 1;
                const nx = dz / len;
                const nz = -dx / len;

                norms.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
                
                // UVs for side (simple tiling)
                const wallLen = len;
                uvs.push(0, 0, wallLen, 0, wallLen, thick, 0, thick);

                indices.push(s, s + 1, s + 2, s, s + 2, s + 3);
            }
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(indices);
        geo.computeBoundingSphere();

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
            {/* Ground Plane (Identity rotation: X -> X, Y -> Z) */}
            <mesh
                geometry={geometry}
                material={material}
                position={[0, 0.005, 0]} 
                receiveShadow
                onClick={handleClick}
            />

            {/* Selection Highlight */}
            {isSelected && (
                <mesh
                    geometry={geometry}
                    material={highlightMaterial}
                    position={[0, 0.02, 0]} 
                />
            )}
        </group>
    );
};
