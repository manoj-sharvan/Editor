import React, { useEffect, useRef, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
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
    const { camera, gl } = useThree();
    const moveSpeed = 12;
    const playerHeight = 1.6;

    // ⚡ Use ref for movement state — no re-renders on keypress
    const moveRef = useRef({ forward: false, backward: false, left: false, right: false });
    const isDragging = useRef(false);
    const euler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), []);

    useEffect(() => {
        if (!enabled) return;

        // ── Keyboard WASD Handlers ──
        const handleKeyDown = (e: KeyboardEvent) => {
            if (isStatic) return;
            const m = moveRef.current;
            switch (e.code) {
                case 'KeyW': m.forward = true; break;
                case 'KeyS': m.backward = true; break;
                case 'KeyA': m.left = true; break;
                case 'KeyD': m.right = true; break;
            }
        };
        const handleKeyUp = (e: KeyboardEvent) => {
            if (isStatic) return;
            const m = moveRef.current;
            switch (e.code) {
                case 'KeyW': m.forward = false; break;
                case 'KeyS': m.backward = false; break;
                case 'KeyA': m.left = false; break;
                case 'KeyD': m.right = false; break;
            }
        };

        // ── Mouse Look Handlers ──
        const handlePointerDown = (e: PointerEvent) => {
            if (e.button !== 0 && e.button !== 2) return;
            isDragging.current = true;
            gl.domElement.setPointerCapture(e.pointerId);
        };

        const handlePointerMove = (e: PointerEvent) => {
            if (!isDragging.current) return;

            const sensitivity = 0.003;
            euler.setFromQuaternion(camera.quaternion);

            // Yaw
            euler.y -= e.movementX * sensitivity;
            // Pitch
            euler.x -= e.movementY * sensitivity;
            // Clamp pitch to straight up/down max
            euler.x = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, euler.x));

            camera.quaternion.setFromEuler(euler);
        };

        const handlePointerUp = (e: PointerEvent) => {
            isDragging.current = false;
            gl.domElement.releasePointerCapture(e.pointerId);
        };

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        
        gl.domElement.addEventListener('pointerdown', handlePointerDown);
        gl.domElement.addEventListener('pointermove', handlePointerMove);
        gl.domElement.addEventListener('pointerup', handlePointerUp);
        gl.domElement.addEventListener('pointercancel', handlePointerUp);

        // Required to prevent right click menu constantly triggering while trying to look around with right click
        const handleContextMenu = (e: Event) => e.preventDefault();
        gl.domElement.addEventListener('contextmenu', handleContextMenu);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            
            gl.domElement.removeEventListener('pointerdown', handlePointerDown);
            gl.domElement.removeEventListener('pointermove', handlePointerMove);
            gl.domElement.removeEventListener('pointerup', handlePointerUp);
            gl.domElement.removeEventListener('pointercancel', handlePointerUp);
            gl.domElement.removeEventListener('contextmenu', handleContextMenu);
            
            // Reset state on unmount
            moveRef.current = { forward: false, backward: false, left: false, right: false };
            isDragging.current = false;
        };
    }, [enabled, isStatic, camera, gl.domElement, euler]);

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

        // Smooth translation
        camera.position.lerp(_targetPos, 0.2);
    });

    return null;
};
