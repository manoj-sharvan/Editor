import React, { useMemo } from 'react';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { getLineMaterial } from '../../../core/engine/materialManager';
import { WallGeometryBuilder } from '../../../core/engine/WallGeometryBuilder';
import { validateHolePlacement, computeItemSnapping, checkItemOverlap, computeJoins } from '../../../core/geometry/wallGeometry';
import { snapToWallLine } from '../../../core/geometry/snapping';
import { useShallow } from 'zustand/react/shallow';
import { HoleGLB3D } from './HoleGLB3D';

function getWallFootprint(wall: any, vertices: any, join: any) {
    const va = vertices[wall.vertices[0]], vb = vertices[wall.vertices[1]];
    if (!va || !vb) return null;

    const lo = (wall.properties.alignment === 'left') ? 0 : (wall.properties.alignment === 'right') ? wall.properties.thickness.length : wall.properties.thickness.length / 2;
    const ro = (wall.properties.alignment === 'left') ? wall.properties.thickness.length : (wall.properties.alignment === 'right') ? 0 : wall.properties.thickness.length / 2;

    const dx = vb.x - va.x, dy = vb.y - va.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;

    // Use specific join data for this wall
    const sc = join?.start ?? { left: { x: va.x + nx * lo, y: va.y + ny * lo }, right: { x: va.x - nx * ro, y: va.y - ny * ro } };
    const ec = join?.end ?? { left: { x: vb.x + nx * lo, y: vb.y + ny * lo }, right: { x: vb.x - nx * ro, y: vb.y - ny * ro } };

    return [sc.left.x, sc.left.y, ec.left.x, ec.left.y, ec.right.x, ec.right.y, sc.right.x, sc.right.y];
}

export const Wall3D = React.memo<{ wallId: string }>(({ wallId }) => {
    // 🎯 SELECTOR: Re-renders ONLY when this specific wall's own data changes.
    // useShallow compares each key individually — so when an unrelated wall is
    // drawn (mutate shallow-clones the whole lines dict), this component bails
    // out if its own wall's fields are reference-equal, stopping the
    // getLineMaterial cascade.
    const wall = useSceneStore(
        useShallow((s): import('../../../core/models/Scene').Line | null => {
            const w = s.activeLayer.lines[wallId];
            return w ?? null;
        })
    );

    // 🎯 SELECTOR: Only the 2 vertices this wall depends on
    const vIds = wall?.vertices || [];
    const connectedVertices = useSceneStore(
        useShallow((s) => ({
            v0: s.activeLayer.vertices[vIds[0]],
            v1: s.activeLayer.vertices[vIds[1]]
        }))
    );

    // 🎯 LOCAL JOIN: Compute only this wall's join from its two vertices.
    // computeJoins is O(N²) on the full layer, but here we scope it to the
    // lines that share vertices with THIS wall — making it effectively O(k)
    // where k is the number of connected lines (typically 1-4).
    const wallsForJoin = useSceneStore(
        useShallow((s) => s.getConnectedWalls(vIds))
    );
    const wallJoin = useMemo(() => {
        if (!connectedVertices.v0 || !connectedVertices.v1) return undefined;
        const allVerts = useSceneStore.getState().activeLayer.vertices;
        const joins = computeJoins(wallsForJoin, allVerts);
        return joins.get(wallId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wallsForJoin, connectedVertices, wallId]);

    // 🎯 SELECTOR: Holes
    const wallHoleIds = wall?.holes || [];
    const wallHoles = useSceneStore(
        useShallow((s) => Array.from(new Set(wallHoleIds)).map(id => s.activeLayer.holes[id]).filter(Boolean))
    );

    const addHole = useSceneStore((s) => s.addHole);

    // UI Store (Gramular)
    const selectedId = useUIStore((s) => s.selectedId);
    const selectedType = useUIStore((s) => s.selectedType);
    const interactionMode3D = useUIStore((s) => s.interactionMode3D);
    const wallTransparency = useUIStore((s) => s.wallTransparency);
    const tool = useUIStore((s) => s.tool);
    const previewHole = useUIStore((s) => s.previewHole);
    const previewItem = useUIStore((s) => s.previewItem);
    const select = useUIStore((s) => s.select);
    const setPreviewHole = useUIStore((s) => s.setPreviewHole);
    const setPreviewItem = useUIStore((s) => s.setPreviewItem);

    if (!wall || wall.visible === false) return null;

    const isFullSelected = selectedId === wallId && selectedType === 'wall';

    // Materials
    const materialArray = useMemo<THREE.Material[]>(() => {
        const createMat = (sourceMat: any): THREE.MeshStandardMaterial => {
            const m = getLineMaterial(sourceMat).clone();
            m.side = THREE.DoubleSide;
            if (wallTransparency) {
                m.transparent = true;
                m.opacity = 0.4;
                m.depthWrite = false;
            } else {
                m.transparent = false; m.opacity = 1.0; m.depthWrite = true;
            }
            return m;
        };
        const defaultMat = {
            code: 'DEFAULT',
            color: wall.properties.color,
            roughness: 0.8,
            metalness: 0,
            map: "textures/LowResolution/Wood/Wood%20floor%20/Wood091A_4K-PNG_LR_Color.jpg"
        };
        return [
            createMat(wall.outer_properties?.material || defaultMat),
            createMat(wall.inner_properties?.material || defaultMat),
            createMat(wall.properties.topMaterial || defaultMat),
        ];
    }, [wall, wallTransparency]);

    const geometry = useMemo(() => {
        const v0 = connectedVertices.v0, v1 = connectedVertices.v1;
        if (!v0 || !v1) return new THREE.BufferGeometry();

        // Use the isolated join data
        const footprint = getWallFootprint(wall, { [vIds[0]]: v0, [vIds[1]]: v1 }, wallJoin);
        if (!footprint) return new THREE.BufferGeometry();

        return WallGeometryBuilder.getGeometry({
            points: footprint,
            height: wall.properties.height.length,
            holes: wallHoles,
        });
    }, [wall, connectedVertices, wallJoin, wallHoles]);

    const renderMaterials = useMemo<THREE.Material[]>(() => {
        if (!isFullSelected) return materialArray;
        const tinted = materialArray[0].clone() as THREE.MeshStandardMaterial;
        tinted.color.set('#00d4ff');
        return [tinted, materialArray[1], materialArray[2]];
    }, [isFullSelected, materialArray]);

    const holeElements = useMemo(() => {
        if (!wallHoles.length) return null;
        const pts = getWallFootprint(wall, { [vIds[0]]: connectedVertices.v0, [vIds[1]]: connectedVertices.v1 }, wallJoin);
        if (!pts) return null;

        const sc = (v: number) => v / 1000;
        const cx0 = sc(pts[0] + pts[6]) / 2, cz0 = sc(pts[1] + pts[7]) / 2;
        const cx1 = sc(pts[2] + pts[4]) / 2, cz1 = sc(pts[3] + pts[5]) / 2;
        const dx = cx1 - cx0, dz = cz1 - cz0;
        const len = Math.sqrt(dx * dx + dz * dz) || 1;
        const ux = dx / len, uz = dz / len;
        const rotation = -Math.atan2(dz, dx);

        return wallHoles.map(hole => {
            const offsetDist = sc(hole.offset);
            const x = cx0 + ux * offsetDist;
            const z = cz0 + uz * offsetDist;
            return <HoleGLB3D key={hole.id} hole={hole} x={x} z={z} rotation={rotation} />;
        });
    }, [wall, connectedVertices, wallJoin, wallHoles]);

    return (
        <group
            onClick={(e) => {
                if (interactionMode3D !== 'EDIT') return;
                e.stopPropagation();
                if (tool === 'item' && previewItem?.valid) {
                    const addItem = useSceneStore.getState().addItem;
                    const id = uuid();
                    addItem({ id, type: 'item', x: previewItem.x, y: previewItem.y, rotation: previewItem.rotation, mounting_type: previewItem.mounting_type, assetId: previewItem.assetId ?? 'chair_01', flipX: false, flipZ: false, properties: { width: { length: previewItem.width }, depth: { length: previewItem.depth }, height: { length: previewItem.height }, altitude: { length: previewItem.altitude } }, visible: true, prototype: 'item', selected: false } as any);
                    setPreviewItem(null); select('item', id);
                } else if ((tool === 'door' || tool === 'window') && previewHole?.valid && previewHole.wallId === wallId) {
                    addHole(wallId, { type: previewHole.type, offset: previewHole.offset, flipX: false, flipZ: false, line: wallId, visible: true, selected: false, prototype: 'hole', asset_urls: { GLB_File_URL: '/glb-assets/Door/Doors/green_Door_LP.glb' }, properties: { width: { length: previewHole.width }, height: { length: previewHole.height }, altitude: { length: previewHole.type === 'door' ? 0 : 900 }, thickness: { length: wall.properties.thickness.length } } } as any);
                } else {
                    select('wall', wallId);
                }
            }}
            onPointerMove={(e) => {
                if (interactionMode3D !== 'EDIT') return;
                e.stopPropagation();
                const pt2d = { x: e.point.x * 1000, y: e.point.z * 1000 };
                if (tool === 'door' || tool === 'window') {
                    const snap = snapToWallLine(pt2d, wall, { [vIds[0]]: connectedVertices.v0, [vIds[1]]: connectedVertices.v1 });
                    if (snap) {
                        const width = tool === 'door' ? 900 : 1200;
                        const valid = !!validateHolePlacement(snap.wallLen, wall.holes, snap.offset, width, useSceneStore.getState().activeLayer.holes);
                        setPreviewHole({ wallId, offset: snap.offset, valid, type: tool as 'door' | 'window', width, height: tool === 'door' ? 2100 : 1100, thickness: wall.properties.thickness.length, angle: Math.atan2(connectedVertices.v1.y - connectedVertices.v0.y, connectedVertices.v1.x - connectedVertices.v0.x), wallLen: snap.wallLen });
                    }
                } else if (tool === 'item') {
                    const width = 1000, depth = 600, height = 800, altitude = 0;
                    const targetFloor = useSceneStore.getState().activeLayer;
                    const snap = computeItemSnapping(pt2d.x, pt2d.y, 0, depth, targetFloor, false);
                    const hasOverlap = checkItemOverlap(snap.x, snap.y, snap.rotation, width, depth, targetFloor);
                    setPreviewItem({ x: snap.x, y: snap.y, rotation: snap.rotation, width, depth, height, altitude, mounting_type: 'layer', assetId: 'chair_01', valid: !hasOverlap, asset_urls: { SVG_URL: null, GLB_File_URL: null } });
                }
            }}
            onPointerOut={() => {
                if (tool === 'door' || tool === 'window') setPreviewHole(null);
                else if (tool === 'item') setPreviewItem(null);
            }}
        >
            <mesh geometry={geometry} material={renderMaterials} />
            {isFullSelected && (
                <mesh geometry={geometry}>
                    <meshBasicMaterial color="#00d4ff" wireframe transparent opacity={0.3} />
                </mesh>
            )}
            {holeElements}
        </group>
    );
});
