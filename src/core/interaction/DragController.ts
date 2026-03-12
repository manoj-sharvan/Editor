import * as THREE from 'three';
import type { Item } from '../models/Item';
import { CollisionSystem } from './CollisionSystem';

export class DragController {
    private raycaster = new THREE.Raycaster();
    private mouse = new THREE.Vector2();

    constructor() { }

    public getFloorIntersection(event: MouseEvent | TouchEvent, camera: THREE.Camera, floor: THREE.Object3D): THREE.Vector3 | null {
        let clientX: number, clientY: number;
        if (event instanceof MouseEvent) {
            clientX = event.clientX;
            clientY = event.clientY;
        } else {
            clientX = (event as TouchEvent).touches[0].clientX;
            clientY = (event as TouchEvent).touches[0].clientY;
        }

        // Convert to normalized device coordinates (-1 to +1)
        this.mouse.x = (clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(clientY / window.innerHeight) * 2 + 1;

        this.raycaster.setFromCamera(this.mouse, camera);
        const intersects = this.raycaster.intersectObject(floor);

        if (intersects.length > 0) {
            return intersects[0].point;
        }

        return null;
    }

    public handleDrag(item: Item, newPosition: { x: number; z: number }, others: Item[]): { x: number; z: number } {
        // Item in model has x, y. In 3D logic, newPosition.z maps to item.y
        const originalPos = { x: item.x ?? 0, z: item.y ?? 0 };
        const updatedItem = { ...item, x: newPosition.x, y: newPosition.z };

        if (CollisionSystem.checkCollision(updatedItem, others)) {
            // Block move or snap back if colliding
            return { x: originalPos.x, z: originalPos.z };
        }

        return newPosition;
    }
}

export const dragController = new DragController();
