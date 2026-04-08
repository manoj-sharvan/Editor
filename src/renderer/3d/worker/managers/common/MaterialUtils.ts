import * as THREE from 'three';
import { workerTextureCache } from './WorkerTextureCache';
import type { WireMatConfig as MatCfg } from '../../protocol';

/**
 * MaterialUtils.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Shared logic for creating and applying textured materials across
 * Walls, Areas, and other scene elements.
 */

const DEFAULT_COLOR = '#dde0e3';

/**
 * Creates a standard material with basic properties.
 */
export function createMaterial(cfg: MatCfg, doubleSide: boolean = false): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color: cfg.color || DEFAULT_COLOR,
        roughness: cfg.roughness ?? 0.85,
        metalness: cfg.metalness ?? 0.0,
        opacity: cfg.opacity ?? 1,
        transparent: (cfg.opacity ?? 1) < 1,
        side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
}

/**
 * Asynchronously applies a texture to a mesh material.
 * Standardises physical tiling (mm) to Three.js world units (metres).
 */
export async function applyTexture(
    mesh: THREE.Mesh,
    cfg: MatCfg,
    materialIndex: number = 0
): Promise<void> {
    const url = cfg?.mapUrl;
    if (!url) return;

    try {
        // Physical tiling conversion:
        // Three.js UV 1.0 = 1 Metre
        // cfg.repeatX is Tile Size in Millimetres
        // repetitions = 1.0 / (cfg.repeatX / 1000) = 1000 / cfg.repeatX
        const rx = 1000 / (cfg.repeatX || 1000);
        const ry = 1000 / (cfg.repeatY || 1000);
        const rotRad = ((cfg.rotation ?? 0) * Math.PI) / 180;
        const flipY = cfg.flipY ?? true;

        const tex = await workerTextureCache.load(url, {
            repeatX: rx,
            repeatY: ry,
            rotation: rotRad,
            flipY,
        });

        // Ensure mesh is still valid/in scene
        if (!mesh) return;

        const material = Array.isArray(mesh.material)
            ? mesh.material[materialIndex]
            : mesh.material;

        if (material instanceof THREE.MeshStandardMaterial) {
            material.map = tex;
            // Respect the material color as a tint, even with a texture
            if (cfg.color) material.color.set(cfg.color);
            else material.color.set(0xffffff);
            material.needsUpdate = true;
        }
    } catch (err) {
        console.warn(`[MaterialUtils] Failed to load texture ${url}:`, err);
    }
}
