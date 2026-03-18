import * as THREE from 'three';
import type { LineMaterial } from '../models/Line';
import type { AreaMaterialConfig } from '../models/Area';
import { getSmartTexture } from './TextureManager';

/**
 * Material Manager
 * Integrates with high-performance TextureManager
 */

const DEBUG = import.meta.env.DEV;
const materialCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Returns a material for a given config.
 * Uses shared texture objects from TextureManager.
 */
export function getLineMaterial(mat: LineMaterial): THREE.MeshStandardMaterial {
    if (!mat) {
        return new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
    }

    const key = JSON.stringify(mat);
    if (materialCache.has(key)) return materialCache.get(key)!;

    // Cache miss — create the material (this is the expensive path)
    if (DEBUG) console.log(`[MaterialManager] Cache miss — creating material:`, mat);

    // Sanitize hex colors (JSON imports sometimes omit the `#` like "ffffff")
    let safeColor = mat.color || '#ffffff';
    if (typeof safeColor === 'string' && /^[0-9A-Fa-f]{6}$/.test(safeColor)) safeColor = '#' + safeColor;

    // 1. Create base material
    const material = new THREE.MeshStandardMaterial({
        color: safeColor,
        roughness: mat.roughness ?? 0.8,
        metalness: mat.metalness ?? 0,
    });

    // 2. Handle maps (both lowercase 'map' and uppercase 'Map' from some legacy tools)
    const textureUrl = mat.map || (mat as any).Map;
    if (textureUrl) {
        // getSmartTexture returns a texture object IMMEDIATELY.
        // It handles internal async loading/IDB/CORS.
        material.map = getSmartTexture(textureUrl, mat.repeatX || 1, mat.repeatY || 1);
    }

    materialCache.set(key, material);
    return material;
}

/**
 * Returns a material for an area (floor/ceiling)
 */
export function getAreaMaterial(mat: AreaMaterialConfig): THREE.MeshStandardMaterial {
    if (!mat) {
        return new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
    }

    const key = `area_${JSON.stringify(mat)}`;
    if (materialCache.has(key)) return materialCache.get(key)!;

    // Sanitize hex colors (JSON imports sometimes omit the `#` like "ffffff")
    let safeColor = mat.color || '#ffffff';
    if (typeof safeColor === 'string' && /^[0-9A-Fa-f]{6}$/.test(safeColor)) safeColor = '#' + safeColor;

    const material = new THREE.MeshStandardMaterial({
        color: safeColor,
        roughness: mat.roughness ?? 0.8,
        metalness: mat.metalness ?? 0,
        opacity: mat.opacity ?? 1,
        transparent: (mat.opacity ?? 1) < 1,
    });

    const textureUrl = mat?.mapUrl;
    if (textureUrl) {
        const [rx, ry] = mat.repeat || [1, 1];
        material.map = getSmartTexture(textureUrl, rx, ry);
    }

    materialCache.set(key, material);
    return material;
}

/**
 * Helper to dispose resources
 */
export function clearMaterialCache() {
    materialCache.forEach(m => {
        // Texture disposal is handled by TextureManager
        m.dispose();
    });
    materialCache.clear();
}
