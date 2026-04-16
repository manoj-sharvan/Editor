import * as THREE from 'three';
import type { LineMaterial } from '../models/Line';
import type { AreaMaterialConfig } from '../models/Area';
import { getSmartTexture } from './TextureManager';
import { DEFAULT_MATERIAL_COLOR, DEFAULT_ROUGHNESS, DEFAULT_METALNESS } from '../constants/materialConstants';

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
        return new THREE.MeshStandardMaterial({ color: DEFAULT_MATERIAL_COLOR, roughness: DEFAULT_ROUGHNESS });
    }

    const key = JSON.stringify(mat);
    if (materialCache.has(key)) return materialCache.get(key)!;

    // Cache miss — create the material (this is the expensive path)
    if (DEBUG) console.log(`[MaterialManager] Cache miss — creating material:`, mat);

    // Sanitize hex colors (JSON imports sometimes omit the `#` like "ffffff")
    let safeColor = mat.color || DEFAULT_MATERIAL_COLOR;
    if (typeof safeColor === 'string' && /^[0-9A-Fa-f]{6}$/.test(safeColor)) safeColor = '#' + safeColor;

    // 1. Create base material
    const material = new THREE.MeshStandardMaterial({
        color: safeColor,
        roughness: mat.roughness ?? DEFAULT_ROUGHNESS,
        metalness: mat.metalness ?? DEFAULT_METALNESS,
    });

    // 2. Handle maps — support both new 'mapUrl' and legacy 'map'/'Map' fields
    const textureUrl = mat.mapUrl || (mat as any).map || (mat as any).Map;
    if (textureUrl) {
        // getSmartTexture returns a texture object IMMEDIATELY.
        // It handles internal async loading/IDB/CORS.
        material.map = getSmartTexture(textureUrl, mat.repeatX || 1, mat.repeatY || 1);
    }

    materialCache.set(key, material);
    return material;
}

/**
 * Returns a material for an area (layer/ceiling)
 */
export function getAreaMaterial(mat: AreaMaterialConfig): THREE.MeshStandardMaterial {
    if (!mat) {
        return new THREE.MeshStandardMaterial({ color: DEFAULT_MATERIAL_COLOR, roughness: DEFAULT_ROUGHNESS });
    }

    const key = `area_${JSON.stringify(mat)}`;
    if (materialCache.has(key)) return materialCache.get(key)!;

    // Sanitize hex colors (JSON imports sometimes omit the `#` like "ffffff")
    let safeColor = mat.color || DEFAULT_MATERIAL_COLOR;
    if (typeof safeColor === 'string' && /^[0-9A-Fa-f]{6}$/.test(safeColor)) safeColor = '#' + safeColor;

    const material = new THREE.MeshStandardMaterial({
        color: safeColor,
        roughness: mat.roughness ?? DEFAULT_ROUGHNESS,
        metalness: mat.metalness ?? DEFAULT_METALNESS,
        opacity: mat.opacity ?? 1,
        transparent: (mat.opacity ?? 1) < 1,
    });

    const textureUrl = mat?.mapUrl;
    if (textureUrl) {
        const rx = mat.repeatX || 1;
        const ry = mat.repeatY || 1;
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
