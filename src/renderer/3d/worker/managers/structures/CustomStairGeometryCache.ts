import * as THREE from 'three';

export interface CachedCustomStair {
    group: THREE.Group;
    bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

class CustomStairGeometryCacheManager {
    private cache = new Map<string, CachedCustomStair>();

    get(key: string): CachedCustomStair | undefined {
        return this.cache.get(key);
    }

    set(key: string, data: CachedCustomStair) {
        this.cache.set(key, data);
    }

    disposeGeometryCache(stairId: string) {
        const keysToDelete: string[] = [];
        this.cache.forEach((value, key) => {
            if (key.startsWith(stairId + '_')) {
                // To dispose group geometries properly, traverse and dispose
                value.group.traverse((child) => {
                    if (child instanceof THREE.Mesh) {
                        child.geometry.dispose();
                    }
                });
                keysToDelete.push(key);
            }
        });
        for (const key of keysToDelete) {
            this.cache.delete(key);
        }
    }

    clearAll() {
        this.cache.forEach(value => {
            value.group.traverse((child) => {
                if (child instanceof THREE.Mesh) {
                    child.geometry.dispose();
                }
            });
        });
        this.cache.clear();
    }
}

export const customStairGeometryCache = new CustomStairGeometryCacheManager();
