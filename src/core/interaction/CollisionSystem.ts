import type { Item } from '../models/Item';

export interface BoundingBox {
    min: { x: number; z: number };
    max: { x: number; z: number };
}

export class CollisionSystem {
    public static getBoundingBox(item: Item): BoundingBox {
        const w = item.properties?.width?.length ?? 1000;
        const d = item.properties?.depth?.length ?? 600;
        const halfW = w / 2;
        const halfD = d / 2;

        // Simple AABB using x/y (where y represents z in top-down)
        return {
            min: { x: (item.x ?? 0) - halfW, z: (item.y ?? 0) - halfD },
            max: { x: (item.x ?? 0) + halfW, z: (item.y ?? 0) + halfD }
        };
    }

    public static isColliding(a: BoundingBox, b: BoundingBox): boolean {
        return !(
            a.max.x < b.min.x ||
            a.min.x > b.max.x ||
            a.max.z < b.min.z ||
            a.min.z > b.max.z
        );
    }

    public static checkCollision(item: Item, others: Item[]): boolean {
        const boxA = this.getBoundingBox(item);

        for (const other of others) {
            if (other.id === item.id) continue;
            const boxB = this.getBoundingBox(other);
            if (this.isColliding(boxA, boxB)) {
                return true;
            }
        }

        return false;
    }
}
