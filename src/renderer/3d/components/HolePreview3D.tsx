import React, { useMemo } from 'react';
import { useUIStore } from '../../../store/uiStore';
import { useSceneStore } from '../../../store/sceneStore';

const SCALE_3D = 1000;
const sc = (v: number) => v / SCALE_3D;

export const HolePreview3D: React.FC = () => {
    const previewHole = useUIStore((s) => s.previewHole);
    const activeLayer = useSceneStore((s) => s.activeLayer);

    const transform = useMemo(() => {
        if (!previewHole || !previewHole.wallId) return null;
        const wall = activeLayer.lines[previewHole.wallId];
        if (!wall) return null;

        const va = activeLayer.vertices[wall.vertices[0]];
        const vb = activeLayer.vertices[wall.vertices[1]];
        if (!va || !vb) return null;

        const dx = vb.x - va.x;
        const dy = vb.y - va.y;
        const angle = -Math.atan2(dy, dx);
        const len = Math.sqrt(dx * dx + dy * dy);

        // Center position of preview
        const ux = dx / len;
        const uy = dy / len;

        const px = va.x + ux * previewHole.offset;
        const py = va.y + uy * previewHole.offset;

        const height = previewHole.height;
        const altitude = previewHole.type === 'door' ? 0 : 900;
        const thickness = wall.properties.thickness.length + 20; // slightly thicker for visibility

        return {
            pos: [sc(px), sc(altitude + height / 2), sc(py)],
            rot: [0, angle, 0],
            scale: [sc(previewHole.width), sc(height), sc(thickness)]
        };
    }, [previewHole, activeLayer]);

    if (!transform || !previewHole) return null;

    return (
        <mesh position={transform.pos as any} rotation={transform.rot as any}>
            <boxGeometry args={transform.scale as any} />
            <meshBasicMaterial
                color={previewHole.valid ? (previewHole.type === 'door' ? '#55efc4' : '#a29bfe') : '#ff7675'}
                transparent
                opacity={0.6}
                depthTest={false}
            />
        </mesh>
    );
};
