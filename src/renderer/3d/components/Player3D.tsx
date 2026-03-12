import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PointerLockControls } from '@react-three/drei';
import * as THREE from 'three';

// ⚡ Module-level vectors — zero GC in render loop
const _direction = new THREE.Vector3();
const _frontVector = new THREE.Vector3();
const _sideVector = new THREE.Vector3();
const _targetPos = new THREE.Vector3();

interface Player3DProps {
    enabled?: boolean;
    isStatic?: boolean;
}

export const Player3D: React.FC<Player3DProps> = ({ enabled = false, isStatic = false }) => {
    const { camera } = useThree();
    const moveSpeed = 12;
    const playerHeight = 1.6;

    // ⚡ Use ref for movement state — no re-renders on keypress
    const moveRef = useRef({ forward: false, backward: false, left: false, right: false });

    useEffect(() => {
        if (!enabled || isStatic) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            const m = moveRef.current;
            switch (e.code) {
                case 'KeyW': m.forward = true; break;
                case 'KeyS': m.backward = true; break;
                case 'KeyA': m.left = true; break;
                case 'KeyD': m.right = true; break;
            }
        };
        const handleKeyUp = (e: KeyboardEvent) => {
            const m = moveRef.current;
            switch (e.code) {
                case 'KeyW': m.forward = false; break;
                case 'KeyS': m.backward = false; break;
                case 'KeyA': m.left = false; break;
                case 'KeyD': m.right = false; break;
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            // Reset on unmount
            moveRef.current = { forward: false, backward: false, left: false, right: false };
        };
    }, [enabled, isStatic]);

    useFrame((state, delta) => {
        if (!enabled || isStatic) return;

        const m = moveRef.current;

        _frontVector.set(0, 0, (m.backward ? 1 : 0) - (m.forward ? 1 : 0));
        _sideVector.set((m.left ? 1 : 0) - (m.right ? 1 : 0), 0, 0);

        _direction.subVectors(_frontVector, _sideVector).normalize().multiplyScalar(moveSpeed).applyEuler(camera.rotation);
        _direction.y = 0;

        _targetPos.copy(camera.position).addScaledVector(_direction, delta);

        const time = state.clock.elapsedTime;
        const isMoving = m.forward || m.backward || m.left || m.right;
        const bobAmount = isMoving ? Math.sin(time * 10) * 0.03 : 0;

        _targetPos.y = playerHeight + bobAmount;

        camera.position.lerp(_targetPos, 0.2);
    });

    if (!enabled) return null;

    return <PointerLockControls />;
};
