import { useMemo } from 'react';
import * as THREE from 'three';

/* ── Types ──────────────────────────────────────────────────────────────── */

export interface TextureInfo {
    url: string | null;
    texture?: THREE.Texture | null;
    repeat?: { x: number; y: number } | null;
    flipY?: boolean;
}

export interface MasterMaterial {
    name: string;
    color?: string | null;
    metalness?: number | null;
    roughness?: number | null;
    emissive?: string | null;
    opacity?: number | null;
    transparent?: boolean | null;
    map?: TextureInfo | null;
    normalMap?: TextureInfo | null;
    roughnessMap?: TextureInfo | null;
    metalnessMap?: TextureInfo | null;
    aoMap?: TextureInfo | null;
    displacementMap?: TextureInfo | null;
    emissionMap?: TextureInfo | null;
}

export type MasterMaterialsMap = Record<string, MasterMaterial>;

/* ── Helpers ────────────────────────────────────────────────────────────── */

// Global cache so we don't re-traverse the same scene
const masterMaterialsCache = new Map<string, MasterMaterialsMap>();

function colorToHex(color: THREE.Color): string {
    return color.getHexString();
}

function getTextureInfo(tex: THREE.Texture | null | undefined): TextureInfo | null {
    if (!tex) return null;

    let url: string | null = null;
    const img = tex.image;

    if (img instanceof HTMLImageElement && img.src) {
        url = img.src;
    } else if (img && typeof (img as { src?: string }).src === 'string') {
        url = (img as { src: string }).src;
    } else if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
        // GLB-embedded textures are decoded as ImageBitmap — extract a data URL
        try {
            const canvas = document.createElement('canvas');
            canvas.width = Math.min(img.width, 128);
            canvas.height = Math.min(img.height, 128);
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                url = canvas.toDataURL('image/jpeg', 0.7);
            }
        } catch {
            // Canvas tainted or not available — leave url null
        }
    }

    return {
        url,
        texture: tex,
        repeat: tex.repeat ? { x: tex.repeat.x, y: tex.repeat.y } : null,
        flipY: tex.flipY,
    };
}

/* ── Hook ───────────────────────────────────────────────────────────────── */

/**
 * Extracts a map of master (original) materials from a parsed Three.js scene.
 * Accepts the scene Group directly — no useGLTF, no Suspense.
 * Returns null when scene is null.
 */
export function useMasterMaterials(scene: THREE.Group | null): MasterMaterialsMap | null {
    return useMemo(() => {
        if (!scene) return null;

        // Use scene uuid as cache key
        const cacheKey = scene.uuid;
        const cached = masterMaterialsCache.get(cacheKey);
        if (cached) return cached;

        const result: MasterMaterialsMap = {};

        scene.traverse((child: THREE.Object3D) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh || !mesh.material) return;

            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

            for (const mat of materials) {
                const std = mat as THREE.MeshStandardMaterial;
                const name = std.name || mesh.name || `Material_${Object.keys(result).length}`;

                // Skip duplicates
                if (result[name]) continue;

                result[name] = {
                    name,
                    color: std.color ? colorToHex(std.color) : null,
                    metalness: std.metalness ?? null,
                    roughness: std.roughness ?? null,
                    emissive: std.emissive ? colorToHex(std.emissive) : null,
                    opacity: std.opacity ?? null,
                    transparent: std.transparent ?? null,
                    map: getTextureInfo(std.map),
                    normalMap: getTextureInfo(std.normalMap),
                    roughnessMap: getTextureInfo(std.roughnessMap),
                    metalnessMap: getTextureInfo(std.metalnessMap),
                    aoMap: getTextureInfo(std.aoMap),
                    displacementMap: getTextureInfo(std.displacementMap),
                    emissionMap: getTextureInfo(std.emissiveMap),
                };
            }
        });

        masterMaterialsCache.set(cacheKey, result);
        return result;
    }, [scene]);
}
