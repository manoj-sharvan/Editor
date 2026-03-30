import React, { useRef, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useSceneStore } from '../../../store/sceneStore';
import { useUIStore } from '../../../store/uiStore';
import { getLineMaterial } from '../../../core/engine/materialManager';
import { validateHolePlacement, computeItemSnapping, checkItemOverlap, computeJoins, lOff, rOff } from '../../../core/geometry/wallGeometry';
import { snapToWallLine } from '../../../core/geometry/snapping';
import { useShallow } from 'zustand/react/shallow';
import { HoleGLB3D } from './HoleGLB3D';
import {
    requestWallGeometry,
    applyBuffersToGeometry,
} from '../worker/SceneManager3D';
import type { WallBuildParams } from '../worker/geometry.worker';

// ΓöÇΓöÇΓöÇ helpers ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ

function getWallFootprint(wall: any, vertices: any, join: any): number[] | null {
    const va = vertices[wall.vertices[0]], vb = vertices[wall.vertices[1]];
    if (!va || !vb) return null;

    const lo = lOff(wall);
    const ro = rOff(wall);

    const dx = vb.x - va.x, dy = vb.y - va.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;
    const sc = join?.start ?? {
        left:  { x: va.x + nx * lo, y: va.y + ny * lo },
        right: { x: va.x - nx * ro, y: va.y - ny * ro },
    };
    const ec = join?.end ?? {
        left:  { x: vb.x + nx * lo, y: vb.y + ny * lo },
        right: { x: vb.x - nx * ro, y: vb.y - ny * ro },
    };
    return [sc.left.x, sc.left.y, ec.left.x, ec.left.y, ec.right.x, ec.right.y, sc.right.x, sc.right.y];
}

// ΓöÇΓöÇΓöÇ component ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ

export const Wall3D = React.memo<{ wallId: string }>(({ wallId }) => {
    // ΓöÇΓöÇ Granular selectors ΓÇö same as before ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ
    const wall = useSceneStore(
        useShallow((s): import('../../../core/models/Scene').Line | null => s.activeLayer.lines[wallId] ?? null)
    );
    const vIds = wall?.vertices || [];
    const connectedVertices = useSceneStore(
        useShallow((s) => ({ v0: s.activeLayer.vertices[vIds[0]], v1: s.activeLayer.vertices[vIds[1]] }))
    );
    const wallsForJoin = useSceneStore(useShallow((s) => s.getConnectedWalls(vIds)));
    const wallJoin = useMemo(() => {
        if (!connectedVertices.v0 || !connectedVertices.v1) return undefined;
        const allVerts = useSceneStore.getState().activeLayer.vertices;
        return computeJoins(wallsForJoin, allVerts).get(wallId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wallsForJoin, connectedVertices, wallId]);

    const wallHoleIds = wall?.holes || [];
    const wallHoles = useSceneStore(
        useShallow((s) => Array.from(new Set(wallHoleIds)).map(id => s.activeLayer.holes[id]).filter(Boolean))
    );
    const addHole = useSceneStore((s) => s.addHole);

    const selectedId      = useUIStore((s) => s.selectedId);
    const selectedType    = useUIStore((s) => s.selectedType);
    const interactionMode = useUIStore((s) => s.interactionMode3D);
    const viewMode        = useUIStore((s) => s.viewMode);
    const wallTransparency = useUIStore((s) => s.wallTransparency);
    const tool            = useUIStore((s) => s.tool);
    const previewHole     = useUIStore((s) => s.previewHole);
    const previewItem     = useUIStore((s) => s.previewItem);
    const select          = useUIStore((s) => s.select);
    const setPreviewHole  = useUIStore((s) => s.setPreviewHole);
    const setPreviewItem  = useUIStore((s) => s.setPreviewItem);

    // ΓöÇΓöÇ Persistent Three.js geometry (lives for the lifetime of this component) ΓöÇ
    const geoRef  = useRef<THREE.BufferGeometry>(new THREE.BufferGeometry());
    const meshRef = useRef<THREE.Mesh>(null);

    // ΓöÇΓöÇ Materials ΓÇö shared via cache, no per-wall clones ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ
    const materialArray = useMemo<THREE.Material[]>(() => {
        const mk = (src: any): THREE.MeshStandardMaterial => {
            const m = getLineMaterial(src).clone();
            m.side = THREE.DoubleSide;
            if (wallTransparency) { m.transparent = true; m.opacity = 0.4; m.depthWrite = false; }
            else                  { m.transparent = false; m.opacity = 1.0; m.depthWrite = true; }
            return m;
        };
        const defaultMat = { code: 'DEFAULT', color: wall?.properties.color ?? '#b0bec5', roughness: 0.8, metalness: 0, map: 'textures/LowResolution/Wood/Wood%20floor%20/Wood091A_4K-PNG_LR_Color.jpg' };
        return [
            mk(wall?.outer_properties?.material || defaultMat),
            mk(wall?.inner_properties?.material || defaultMat),
            mk(wall?.properties.topMaterial      || defaultMat),
        ];
    }, [wall, wallTransparency]);

    const isSelected = selectedId === wallId && selectedType === 'wall';
    const renderMaterials = useMemo<THREE.Material[]>(() => {
        if (!isSelected) return materialArray;
        const tinted = materialArray[0].clone() as THREE.MeshStandardMaterial;
        tinted.color.set('#00d4ff');
        return [tinted, materialArray[1], materialArray[2]];
    }, [isSelected, materialArray]);

    // ΓöÇΓöÇ Worker-driven geometry update ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ
    useEffect(() => {
        if (!wall || !connectedVertices.v0 || !connectedVertices.v1) return;

        const footprint = getWallFootprint(
            wall,
            { [vIds[0]]: connectedVertices.v0, [vIds[1]]: connectedVertices.v1 },
            wallJoin,
        );
        if (!footprint) return;

        const params: WallBuildParams = {
            points: footprint,
            height: wall.properties.height.length,
            holes: wallHoles.map(h => ({
                offset:   h.offset,
                width:    h.properties.width.length,
                height:   h.properties.height.length,
                altitude: h.properties.altitude.length,
            })),
        };

        let cancelled = false;
        requestWallGeometry(wallId, params).then(buffers => {
            if (cancelled) return;
            applyBuffersToGeometry(geoRef.current, buffers);
            // Force mesh to pick up the new geometry bounding data for frustum culling
            if (meshRef.current) meshRef.current.geometry = geoRef.current;
        }).catch(reason => {
            if (reason !== 'superseded' && reason !== 'cancelled') {
                console.warn('[Wall3D] geometry error:', wallId, reason);
            }
        });

        return () => { cancelled = true; };
    }, [wall, connectedVertices, wallJoin, wallHoles, wallId, vIds]);

    // ΓöÇΓöÇ Dispose on unmount ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ
    useEffect(() => {
        return () => {
            geoRef.current.dispose();
        };
    }, []);

    // ΓöÇΓöÇ Hole GLB elements ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ
    const holeElements = useMemo(() => {
        if (!wallHoles.length) return null;
        const pts = getWallFootprint(
            wall,
            { [vIds[0]]: connectedVertices.v0, [vIds[1]]: connectedVertices.v1 },
            wallJoin,
        );
        if (!pts) return null;
        const s = (v: number) => v / 1000;
        const cx0 = s(pts[0] + pts[6]) / 2, cz0 = s(pts[1] + pts[7]) / 2;
        const cx1 = s(pts[2] + pts[4]) / 2, cz1 = s(pts[3] + pts[5]) / 2;
        const dx = cx1 - cx0, dz = cz1 - cz0;
        const len = Math.sqrt(dx * dx + dz * dz) || 1;
        const ux = dx / len, uz = dz / len;
        const rotation = -Math.atan2(dz, dx);
        return wallHoles.map(hole => {
            const x = cx0 + ux * s(hole.offset);
            const z = cz0 + uz * s(hole.offset);
            return <HoleGLB3D key={hole.id} hole={hole} x={x} z={z} rotation={rotation} />;
        });
    }, [wall, connectedVertices, wallJoin, wallHoles, vIds]);

    if (!wall || wall.visible === false) return null;

    return (
        <group
            onClick={(e) => {
                if (viewMode === '2d' || interactionMode !== 'EDIT') return;
                e.stopPropagation();
                if (tool === 'item' && previewItem?.valid) {
                    const addItem = useSceneStore.getState().addItem;
                    const id = uuid();
                    addItem({ id, type: 'item', x: previewItem.x, y: previewItem.y, rotation: previewItem.rotation, mounting_type: previewItem.mounting_type, assetId: previewItem.assetId ?? 'chair_01', name: previewItem.name || 'Item', asset_urls: previewItem.asset_urls, flipX: false, flipZ: false, properties: { width: { length: previewItem.width }, depth: { length: previewItem.depth }, height: { length: previewItem.height }, altitude: { length: previewItem.altitude } }, visible: true, prototype: 'item', selected: false } as any);
                    setPreviewItem(null); select('item', id);
                } else if ((tool === 'door' || tool === 'window') && previewHole?.valid && previewHole.wallId === wallId) {
                    addHole(wallId, { type: previewHole.type, offset: previewHole.offset, flipX: false, flipZ: false, line: wallId, visible: true, selected: false, prototype: 'hole', asset_urls: { GLB_File_URL: '/glb-assets/Door/Doors/green_Door_LP.glb' }, properties: { width: { length: previewHole.width }, height: { length: previewHole.height }, altitude: { length: previewHole.type === 'door' ? 0 : 900 }, thickness: { length: wall.properties.thickness.length } } } as any);
                } else {
                    select('wall', wallId);
                }
            }}
            onPointerMove={(e) => {
                if (viewMode === '2d' || interactionMode !== 'EDIT') return;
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
                    const pi = useUIStore.getState().previewItem;
                    const width = pi?.width || 1000, depth = pi?.depth || 600, height = pi?.height || 800, altitude = pi?.altitude || 0;
                    const targetFloor = useSceneStore.getState().activeLayer;
                    const snap = computeItemSnapping(pt2d.x, pt2d.y, 0, depth, targetFloor, false);
                    const hasOverlap = checkItemOverlap(snap.x, snap.y, snap.rotation, width, depth, targetFloor);
                    setPreviewItem({ ...pi, x: snap.x, y: snap.y, rotation: snap.rotation, width, depth, height, altitude, mounting_type: pi?.mounting_type || 'layer', assetId: pi?.assetId || 'default-furniture', name: pi?.name || 'Item', valid: !hasOverlap, asset_urls: pi?.asset_urls || { SVG_URL: null, GLB_File_URL: null } });
                }
            }}
            onPointerOut={() => {
                if (viewMode === '2d') return;
                if (tool === 'door' || tool === 'window') setPreviewHole(null);
                else if (tool === 'item') setPreviewItem(null);
            }}
        >
            <mesh ref={meshRef} geometry={geoRef.current} material={renderMaterials} frustumCulled />
            {isSelected && (
                <mesh geometry={geoRef.current}>
                    <meshBasicMaterial color="#00d4ff" wireframe transparent opacity={0.3} />
                </mesh>
            )}
            {holeElements}
        </group>
    );
});
