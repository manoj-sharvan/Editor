import React, { useMemo } from 'react';
import { useUIStore } from '../../../store/uiStore';

const SCALE_3D = 1000;
const sc = (v: number) => v / SCALE_3D;

export const ItemPreview3D: React.FC = () => {
    const previewItem = useUIStore((s) => s.previewItem);

    const transform = useMemo(() => {
        if (!previewItem) return null;

        return {
            pos: [sc(previewItem.x), sc(previewItem.altitude + previewItem.height / 2), sc(previewItem.y)],
            rot: [0, -previewItem.rotation, 0],
            scale: [sc(previewItem.width), sc(previewItem.height), sc(previewItem.depth)]
        };
    }, [previewItem]);

    if (!transform || !previewItem) return null;

    return (
        <group position={transform.pos as any} rotation={transform.rot as any}>
            <mesh>
                <boxGeometry args={transform.scale as any} />
                <meshBasicMaterial
                    color={previewItem.valid ? '#00d4ff' : '#ff7675'}
                    transparent
                    opacity={0.4}
                />
            </mesh>
            <mesh>
                <boxGeometry args={transform.scale as any} />
                <meshBasicMaterial
                    color={previewItem.valid ? '#00d4ff' : '#ff7675'}
                    wireframe
                    transparent
                    opacity={0.8}
                />
            </mesh>
        </group>
    );
};
