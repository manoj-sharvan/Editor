import * as THREE from 'three';
import { workerTextureCache } from './WorkerTextureCache';
import type { WireMatConfig as MatCfg, WireItemMaterialOverride, WireStructureMaterial } from '../../protocol';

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
        color: cfg.color ? (cfg.color.startsWith('#') ? cfg.color : `#${cfg.color}`) : DEFAULT_COLOR,
        // roughness: cfg.roughness ?? 0.1,
        roughness: 0.1, 
        metalness: cfg.metalness ?? 0.0,
        opacity: cfg.opacity ?? 1,
        transparent: (cfg.opacity ?? 1) < 1,
        side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
}

/**
 * Build a safe, renderer-compatible MeshStandardMaterial from any source
 * material that came out of a GLB/GLTF loader.
 *
 * WHY THIS EXISTS:
 * THREE.js's refreshUniformsCommon / refreshUniformsStandard functions access
 * `uniforms.normalMap.value`, `uniforms.roughnessMap.value` etc. directly on
 * the compiled program's uniform map.  GLB materials that use GLTF extensions
 * (KHR_materials_unlit, KHR_materials_transmission, KHR_materials_clearcoat,
 * MeshPhysicalMaterial variants, custom ShaderMaterial injections …) are
 * compiled with different shader defines, resulting in a uniform layout that
 * is missing those keys.  Cloning such a material and rendering it as a
 * standard mesh then crashes:
 *   "TypeError: Cannot set properties of undefined (setting 'value')"
 *
 * The fix: create a fresh MeshStandardMaterial that we fully control and
 * only copy the visual properties that are safe for the standard render path.
 *
 * Used in:
 *   - InstanceGroupManager.initFromTemplate  (INSTANCED path)
 *   - ItemManager._attachLODLevels           (UNIQUE path)
 */
/** Convert one source material into a safe MeshStandardMaterial. */
function _buildOneSafe(s: THREE.Material): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
    // Preserve name — applyItemMaterialOverrides looks up by std.name || mesh.name
    mat.name = s.name ?? '';
    if ((s as any).color instanceof THREE.Color) mat.color.copy((s as any).color);
    if (typeof (s as any).roughness  === 'number') mat.roughness  = (s as any).roughness;
    if (typeof (s as any).metalness  === 'number') mat.metalness  = (s as any).metalness;
    if (typeof (s as any).opacity    === 'number') mat.opacity    = (s as any).opacity;
    if (typeof (s as any).alphaTest  === 'number') mat.alphaTest  = (s as any).alphaTest;
    mat.transparent = (s as any).transparent === true || mat.opacity < 1;
    if ((s as any).side !== undefined) mat.side = (s as any).side;
    if ((s as any).map          instanceof THREE.Texture) mat.map          = (s as any).map;
    if ((s as any).normalMap    instanceof THREE.Texture) mat.normalMap    = (s as any).normalMap;
    if ((s as any).roughnessMap instanceof THREE.Texture) mat.roughnessMap = (s as any).roughnessMap;
    if ((s as any).metalnessMap instanceof THREE.Texture) mat.metalnessMap = (s as any).metalnessMap;
    if ((s as any).aoMap        instanceof THREE.Texture) mat.aoMap        = (s as any).aoMap;
    if ((s as any).emissiveMap  instanceof THREE.Texture) mat.emissiveMap  = (s as any).emissiveMap;
    if ((s as any).envMap       instanceof THREE.Texture) mat.envMap       = (s as any).envMap;
    if ((s as any).emissive instanceof THREE.Color) mat.emissive.copy((s as any).emissive);
    if (typeof (s as any).emissiveIntensity === 'number') mat.emissiveIntensity = (s as any).emissiveIntensity;
    return mat;
}

/**
 * Build a safe MeshStandardMaterial from a single source.
 * Returns a single material (uses first element if src is an array).
 * Prefer buildSafeGLBMaterialSlot for meshes that may have multi-material arrays.
 */
export function buildSafeGLBMaterial(
    src: THREE.Material | THREE.Material[] | undefined | null,
): THREE.MeshStandardMaterial {
    const s = Array.isArray(src) ? src[0] : src;
    if (!s) return new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
    return _buildOneSafe(s);
}

/**
 * Build safe material(s) preserving the original array/single structure.
 * Multi-material meshes keep ALL their slots with correct names.
 * Use this in _attachLODLevels instead of buildSafeGLBMaterial.
 */
export function buildSafeGLBMaterialSlot(
    src: THREE.Material | THREE.Material[] | undefined | null,
): THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[] {
    if (Array.isArray(src)) return src.map(m => _buildOneSafe(m));
    if (!src) return new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
    return _buildOneSafe(src);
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
             if (cfg.color) material.color.set(cfg.color.startsWith('#') ? cfg.color : `#${cfg.color}`);
            else material.color.set(0xffffff);
            material.needsUpdate = true;
        }
    } catch (err) {
        console.warn(`[MaterialUtils] Failed to load texture ${url}:`, err);
    }
}
/**
 * Apply per-slot material overrides from the right-panel material editor to a loaded GLB.
 * - `materials` is a Record<slotName, WireStructureMaterial> (e.g. { "Wood": {...} })
 * - Meshes are matched by their name; if no per-name match exists, the *first* override
 *   is applied to all meshes (common for single-material assets like furniture).
 */
export async function applyWireMaterialOverrides(
    root: THREE.Object3D,
    materials: Record<string, WireStructureMaterial>,
): Promise<void> {
    const keys = Object.keys(materials);
    if (keys.length === 0) return;

    root.traverse((child) => {
        const m = child as THREE.Mesh;
        if (!m.isMesh) return;

        const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[];

        mats.forEach((mat) => {
            if (!(mat instanceof THREE.MeshStandardMaterial)) return;

            // Derive name EXACTLY as useMasterMaterials.ts does on the frontend
            const name = mat.name || m.name || '';

            // Try exact match first (case-sensitive as generated by useMasterMaterials)
            let cfg: WireStructureMaterial | undefined = materials[name];

            if (!cfg) {
                // Fallback to exactly matching case-insensitive
                const lName = name.toLowerCase();
                const matchedKey = keys.find(k => k.toLowerCase() === lName);
                if (matchedKey) cfg = materials[matchedKey];
            }

            // Global fallback for truly single-material un-named assets
            if (!cfg && keys.length === 1 && mats.length === 1) {
                // Only if the user provided exactly 1 override AND the mesh only has 1 material total
                // This is a much safer fallback than blindly applying 1 override to 10 materials.
                // We'll skip this to be safe, exact match or fuzzy match should be enough since UI generates exact names.
            }

            if (!cfg) return;

            if (cfg.color) mat.color.set(`#${cfg.color.replace(/^#/, '')}`);
            if (cfg.roughness !== undefined) mat.roughness = cfg.roughness;
            if (cfg.metalness !== undefined) mat.metalness = cfg.metalness;
            if (cfg.opacity !== undefined) {
                mat.opacity = cfg.opacity;
                mat.transparent = cfg.opacity < 1;
            }

            if (cfg.mapUrl) {
                const rx = 1000 / (cfg.repeatX || 1000);
                const ry = 1000 / (cfg.repeatY || 1000);
                const rot = ((cfg.rotation ?? 0) * Math.PI) / 180;

                // Do not block rendering, fire-and-forget the texture load
                workerTextureCache.load(cfg.mapUrl, {
                    repeatX: rx, repeatY: ry, rotation: rot, flipY: cfg.flipY ?? true,
                }).then(tex => {
                    mat.map = tex;
                    if (!cfg!.color) mat.color.set(0xffffff);
                    mat.needsUpdate = true;
                }).catch(() => { });
            } else if (cfg.color) {
                mat.map = null; // clear old texture if color-only override
            }

            mat.needsUpdate = true;
        });
    });
}




// ── Item Material Override Utilities ─────────────────────────────────────────

type ItemTexSlot = 'map' | 'normalMap' | 'roughnessMap' | 'metalnessMap' | 'aoMap' | 'emissiveMap' | 'displacementMap';

interface ItemSlotMapping {
    slot: ItemTexSlot;
    overrideKey: keyof WireItemMaterialOverride;
    isColorMap: boolean;
}

const ITEM_SLOT_MAPPINGS: ItemSlotMapping[] = [
    { slot: 'map', overrideKey: 'mapUrl', isColorMap: true },
    { slot: 'normalMap', overrideKey: 'normalUrl', isColorMap: false },
    { slot: 'roughnessMap', overrideKey: 'roughnessUrl', isColorMap: false },
    { slot: 'metalnessMap', overrideKey: 'metalnessUrl', isColorMap: false },
    { slot: 'aoMap', overrideKey: 'aoUrl', isColorMap: false },
    { slot: 'emissiveMap', overrideKey: 'emissionUrl', isColorMap: false },
    { slot: 'displacementMap', overrideKey: 'displacementUrl', isColorMap: false },
];

function parseColor(hex: string | null | undefined): THREE.Color | null {
    if (!hex) return null;
    try {
        return new THREE.Color(`#${hex.replace('#', '')}`);
    } catch {
        return null;
    }
}

/**
 * Apply material overrides to all MeshStandardMaterial instances in a scene graph.
 * Used by ItemManager on load and by MaterialEditorManager on commit.
 *
 * Matching priority:
 *  1. Exact match on std.name or mesh.name
 *  2. Case-insensitive match (GLB exporters vary in capitalisation)
 *  3. Single-override + single-material asset: apply the one override globally
 */
export async function applyItemMaterialOverrides(
    root: THREE.Object3D,
    overrides: Record<string, WireItemMaterialOverride>,
): Promise<void> {
    const promises: Promise<void>[] = [];
    const keys = Object.keys(overrides);
    if (keys.length === 0) return;

    // Pre-compute lower-case key map for fast case-insensitive lookup
    const lowerKeys: Record<string, string> = {};
    for (const k of keys) lowerKeys[k.toLowerCase()] = k;

    root.traverse((child: THREE.Object3D) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;

        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const isSingleMat = !Array.isArray(mesh.material);

        for (const mat of materials) {
            const std = mat as THREE.MeshStandardMaterial;
            const rawName = std.name || mesh.name || '';

            // 1. Exact match
            let override: WireItemMaterialOverride | undefined = overrides[rawName];

            // 2. Case-insensitive fallback
            if (!override) {
                const matched = lowerKeys[rawName.toLowerCase()];
                if (matched) override = overrides[matched];
            }

            // 3. Single-override, single-material asset — apply universally
            if (!override && keys.length === 1 && isSingleMat) {
                override = overrides[keys[0]];
            }

            if (!override) continue;

            // ── Synchronous pre-clear ──────────────────────────────────────
            // Clear any maps that will be replaced and set color to white if
            // a color texture is being applied. This prevents black rendering
            // during the async load window (GLB base color × old GLB map = black).
            const hasMapUrl    = !!(override as any).mapUrl;
            const hasExplicit  = !!(override as any).color;
            if (hasMapUrl && !hasExplicit && !override.isColorEdited) {
                // Pre-set white so the first rendered frame isn't black
                std.color.set(0xffffff);
            }
            // Clear each texture slot that we're about to replace, so the old
            // GLB-baked texture doesn't show while the new one loads.
            for (const mapping of ITEM_SLOT_MAPPINGS) {
                const url = override[mapping.overrideKey] as string | null | undefined;
                if (url) (std as any)[mapping.slot] = null;
            }

            _applyScalars(std, override);

            if (override.isColorEdited) {
                // Clear all texture slots for solid-colour overrides
                for (const mapping of ITEM_SLOT_MAPPINGS) {
                    (std as any)[mapping.slot] = null;
                }
                std.needsUpdate = true;
                continue;
            }

            _loadTextures(std, override, promises);
            std.needsUpdate = true;
        }
    });

    await Promise.all(promises);
}

/**
 * Apply a single override to meshes matching a material name.
 * Used for live preview during material editing.
 */
export async function applySingleMaterialOverride(
    root: THREE.Object3D,
    meshName: string,
    override: WireItemMaterialOverride,
): Promise<void> {
    const promises: Promise<void>[] = [];
    const lowerTarget = meshName.toLowerCase();

    root.traverse((child: THREE.Object3D) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;

        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

        for (const mat of materials) {
            const std = mat as THREE.MeshStandardMaterial;
            const name = std.name || mesh.name || '';
            // Case-insensitive match
            if (name.toLowerCase() !== lowerTarget) continue;

            // Pre-clear: set white + null out replaced slots before async load
            const hasMapUrl   = !!(override as any).mapUrl;
            const hasExplicit = !!(override as any).color;
            if (hasMapUrl && !hasExplicit && !override.isColorEdited) {
                std.color.set(0xffffff);
            }
            for (const mapping of ITEM_SLOT_MAPPINGS) {
                const url = override[mapping.overrideKey] as string | null | undefined;
                if (url) (std as any)[mapping.slot] = null;
            }

            _applyScalars(std, override);

            if (override.isColorEdited) {
                // isColorEdited: already null'd maps in solid-colour block above,
                // but also clear any that weren't covered by mapUrl check
                for (const mapping of ITEM_SLOT_MAPPINGS) {
                    (std as any)[mapping.slot] = null;
                }
                std.needsUpdate = true;
                continue;
            }

            _loadTextures(std, override, promises);
            std.needsUpdate = true;
        }
    });

    await Promise.all(promises);
}

function _applyScalars(std: THREE.MeshStandardMaterial, override: WireItemMaterialOverride): void {
    const color = parseColor(override.color);
    if (color) {
        std.color.copy(color);
    } else if (override.isColorEdited) {
        // User picked solid color mode but no specific color was set.
        // Default to white so the material isn't black (GLB base color can be
        // (0,0,0) when the asset relied entirely on a texture for color).
        std.color.set(0xffffff);
    }
    if (override.metalness !== undefined) std.metalness = override.metalness;
    if (override.roughness !== undefined) std.roughness = override.roughness;
    if (override.opacity !== undefined) {
        std.opacity = override.opacity;
        std.transparent = override.opacity < 1;
    }
}

function _loadTextures(
    std: THREE.MeshStandardMaterial,
    override: WireItemMaterialOverride,
    promises: Promise<void>[],
): void {
    // Determine upfront if an explicit color is being overridden.
    // If not, and a color map is loaded, we must reset material.color to white
    // so that THREE.js doesn't multiply the texture by a dark GLB base color.
    // (THREE.js: finalColor = texture.rgb × material.color — black × anything = black)
    const hasExplicitColor = !!override.color;

    for (const mapping of ITEM_SLOT_MAPPINGS) {
        const url = override[mapping.overrideKey] as string | null | undefined;
        if (!url) continue;

        const repeatX = override.repeat?.[0] ?? 1;
        const repeatY = override.repeat?.[1] ?? 1;
        const rotation = override.rotation ?? 0;
        const flipY = override.flipY ?? true;

        promises.push(
            workerTextureCache.load(url, { repeatX, repeatY, rotation, flipY })
                .then(tex => {
                    tex.colorSpace = mapping.isColorMap ? THREE.SRGBColorSpace : THREE.NoColorSpace;
                    (std as any)[mapping.slot] = tex;
                    // When applying a color/albedo texture without an explicit color
                    // override, reset material.color to white so the texture renders
                    // at full brightness. GLB assets often store color = (0,0,0) when
                    // the artist relies on the albedo texture for all colour information.
                    if (mapping.isColorMap && !hasExplicitColor) {
                        std.color.set(0xffffff);
                    }
                    std.needsUpdate = true;
                })
                .catch(err => {
                    console.warn(`[MaterialUtils] Failed to load item texture ${url}:`, err);
                })
        );
    }
}
