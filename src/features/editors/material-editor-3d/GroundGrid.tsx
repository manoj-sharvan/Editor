import React, { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';

/**
 * Ground grid for the 3D material editor preview.
 * Matches the existing project: large grid (5000x5000) with subtle lines
 * and a white ground plane underneath.
 */
export const GroundGrid: React.FC = React.memo(() => {
    const gridColor = 0xffffff;
    const gridArgs = useMemo(
        () => [5000, 5000, gridColor, gridColor] as [number, number, THREE.ColorRepresentation, THREE.ColorRepresentation],
        [],
    );

    // Make grid lines semi-transparent
    const gridRef = useRef<THREE.GridHelper>(null);
    useEffect(() => {
        if (gridRef.current) {
            const mat = gridRef.current.material as THREE.LineBasicMaterial;
            mat.transparent = true;
            mat.opacity = 0.65;
            mat.depthWrite = false;
        }
    }, []);

    return (
        <group>
            {/* Ground plane — large white surface */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1, 0]} receiveShadow>
                <planeGeometry args={[5000, 5000]} />
                <meshStandardMaterial
                    color="#ffffff"
                    roughness={0.8}
                    metalness={0.1}
                />
            </mesh>
            {/* Grid lines — subtle overlay */}
            <gridHelper ref={gridRef} args={gridArgs} position={[0, -0.05, 0]} />
        </group>
    );
});

GroundGrid.displayName = 'GroundGrid';
