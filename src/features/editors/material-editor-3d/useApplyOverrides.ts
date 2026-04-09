import { useEffect } from 'react';
import * as THREE from 'three';
import type { MasterMaterialsMap } from './useMasterMaterials';
import { getFullImageUrl } from '../../../core/utils/imageUtils';

/* ── Types ──────────────────────────────────────────────────────────────── */

export interface MaterialOverride {
    color?: string | null;
    emissive?: string | null;
    metalness?: number | null;
    roughness?: number | null;
    opacity?: number | null;
    transparent?: boolean | null;
    isColorEdited?: boolean | null;
    mapUrl?: string | null;
    normalUrl?: string | null;
    roughnessUrl?: string | null;
    metalnessUrl?: string | null;
    aoUrl?: string | null;
    emissionUrl?: string | null;
    displacementUrl?: string | null;
    repeat?: [number, number] | null;
    flipY?: boolean | null;
}

export type MaterialOverridesMap = Record<string, MaterialOverride | undefined>;

/* ── Helpers ────────────────────────────────────────────────────────────── */

const textureLoader = new THREE.TextureLoader();
const loadingTextures = new Map<string, Promise<THREE.Texture>>();

function loadTexture(url: string, isColorMap = false): Promise<THREE.Texture> {
    const fullUrl = getFullImageUrl(url);
    if (!fullUrl || fullUrl.includes('placeholder')) return Promise.reject(new Error('Invalid URL'));

    const existing = loadingTextures.get(fullUrl);
    if (existing) return existing;

    const promise = new Promise<THREE.Texture>((resolve, reject) => {
        textureLoader.load(
            fullUrl,
            (tex) => {
                tex.colorSpace = isColorMap ? THREE.SRGBColorSpace : THREE.NoColorSpace;
                tex.needsUpdate = true;
                resolve(tex);
            },
            undefined,
            reject,
        );
    });

    loadingTextures.set(fullUrl, promise);
    return promise;
}

function applyTextureSettings(tex: THREE.Texture, repeatX?: number | null, repeatY?: number | null, flipY?: boolean | null): void {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (repeatX != null && repeatY != null) {
        tex.repeat.set(repeatX, repeatY);
    }
    if (flipY != null) {
        tex.flipY = flipY;
    }
    tex.needsUpdate = true;
}

function parseColor(hex: string | null | undefined): THREE.Color | null {
    if (!hex) return null;
    try {
        return new THREE.Color(`#${hex.replace('#', '')}`);
    } catch {
        return null;
    }
}

/* ── Texture slot application ───────────────────────────────────────────── */

type TextureSlot = 'map' | 'normalMap' | 'roughnessMap' | 'metalnessMap' | 'aoMap' | 'emissiveMap' | 'displacementMap';

interface SlotMapping {
    slot: TextureSlot;
    overrideKey: keyof MaterialOverride;
    masterKey: string;
    isColorMap: boolean;
}

const SLOT_MAPPINGS: SlotMapping[] = [
    { slot: 'map', overrideKey: 'mapUrl', masterKey: 'map', isColorMap: true },
    { slot: 'normalMap', overrideKey: 'normalUrl', masterKey: 'normalMap', isColorMap: false },
    { slot: 'roughnessMap', overrideKey: 'roughnessUrl', masterKey: 'roughnessMap', isColorMap: false },
    { slot: 'metalnessMap', overrideKey: 'metalnessUrl', masterKey: 'metalnessMap', isColorMap: false },
    { slot: 'aoMap', overrideKey: 'aoUrl', masterKey: 'aoMap', isColorMap: false },
    { slot: 'emissiveMap', overrideKey: 'emissionUrl', masterKey: 'emissionMap', isColorMap: false },
    { slot: 'displacementMap', overrideKey: 'displacementUrl', masterKey: 'displacementMap', isColorMap: false },
];

/* ── Hook ───────────────────────────────────────────────────────────────── */

/**
 * Apply material overrides to a Three.js scene in real-time.
 * For each mesh, applies: color, metalness, roughness, opacity, textures.
 * Respects the `isColorEdited` flag: if true, removes ALL texture maps.
 */
export function useApplyOverrides(
    scene: THREE.Object3D | null,
    masterMaterials: MasterMaterialsMap | null,
    overrides: MaterialOverridesMap,
): void {
    useEffect(() => {
        if (!scene || !masterMaterials) return;

        let cancelled = false;

        scene.traverse((child: THREE.Object3D) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh || !mesh.material) return;

            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

            for (const mat of materials) {
                const std = mat as THREE.MeshStandardMaterial;
                const name = std.name || mesh.name;
                const master = masterMaterials[name];
                const override = overrides[name];

                if (!master) continue;

                // ── Scalar properties ──
                const color = parseColor(override?.color ?? master.color);
                if (color) std.color.copy(color);

                const emissive = parseColor(override?.emissive ?? master.emissive);
                if (emissive) std.emissive.copy(emissive);

                std.metalness = override?.metalness ?? master.metalness ?? 0;
                std.roughness = override?.roughness ?? master.roughness ?? 1;
                std.opacity = override?.opacity ?? master.opacity ?? 1;
                std.transparent = (std.opacity < 1) || (override?.transparent ?? master.transparent ?? false);

                // ── isColorEdited: remove ALL texture maps ──
                if (override?.isColorEdited) {
                    for (const mapping of SLOT_MAPPINGS) {
                        (std as any)[mapping.slot] = null;
                    }
                    std.needsUpdate = true;
                    continue;
                }

                // ── Texture maps ──
                for (const mapping of SLOT_MAPPINGS) {
                    const overrideUrl = override?.[mapping.overrideKey] as string | null | undefined;
                    const masterInfo = (master as any)[mapping.masterKey];

                    if (overrideUrl) {
                        // Override URL provided — load it
                        loadTexture(overrideUrl, mapping.isColorMap)
                            .then((tex) => {
                                if (cancelled) return;
                                applyTextureSettings(
                                    tex,
                                    override?.repeat?.[0] ?? masterInfo?.repeat?.x,
                                    override?.repeat?.[1] ?? masterInfo?.repeat?.y,
                                    override?.flipY ?? masterInfo?.flipY,
                                );
                                (std as any)[mapping.slot] = tex;
                                std.needsUpdate = true;
                            })
                            .catch(() => {
                                // Fallback to master texture
                                if (cancelled) return;
                                if (masterInfo?.texture) {
                                    (std as any)[mapping.slot] = masterInfo.texture;
                                    std.needsUpdate = true;
                                }
                            });
                    } else if (masterInfo?.texture) {
                        // No override, use master texture
                        const tex = masterInfo.texture;
                        const rx = override?.repeat?.[0];
                        const ry = override?.repeat?.[1];
                        if (rx != null && ry != null) {
                            applyTextureSettings(tex, rx, ry, override?.flipY);
                        }
                        (std as any)[mapping.slot] = tex;
                        std.needsUpdate = true;
                    }
                }

                std.needsUpdate = true;
            }
        });

        return () => {
            cancelled = true;
        };
    }, [scene, masterMaterials, overrides]);
}
