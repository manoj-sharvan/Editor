/**
 * MaterialRegistry.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Singleton shared-material store.
 *
 * RULES:
 *  ✅ One material instance per logical "slot" (wall-outer, wall-inner, wall-top,
 *     area-floor, area-ceiling)
 *  ✅ No per-mesh material clones — mutations go through update* helpers
 *  ❌ Never call new THREE.Material() outside this file for scene geometry
 */

import * as THREE from 'three';

const DEFAULT_ROUGHNESS = 0.8;
const DEFAULT_METALNESS = 0.0;

// ─── Wall materials (3 slots: outer, inner, top) ───────────────────────────

const _wallOuter = new THREE.MeshStandardMaterial({
    color: 0xb0bec5,
    roughness: DEFAULT_ROUGHNESS,
    metalness: DEFAULT_METALNESS,
    side: THREE.FrontSide,
    name: 'wall-outer',
});

const _wallInner = new THREE.MeshStandardMaterial({
    color: 0xb0bec5,
    roughness: DEFAULT_ROUGHNESS,
    metalness: DEFAULT_METALNESS,
    side: THREE.FrontSide,
    name: 'wall-inner',
});

const _wallTop = new THREE.MeshStandardMaterial({
    color:            0xdedad4,         // warm off-white plaster — distinct from side gray
    roughness:        0.35,
    metalness:        0.0,
    emissive:         new THREE.Color(0x504e4a), // strong enough to stay visible in full shadow
    emissiveIntensity: 1.0,
    side:             THREE.DoubleSide, // MUST be double-sided: winding flips for different wall directions
    name:             'wall-top',
});

// ─── Area materials ────────────────────────────────────────────────────────

const _areaFloor = new THREE.MeshStandardMaterial({
    color: 0xd4c5a9,
    roughness: 0.9,
    metalness: 0,
    side: THREE.FrontSide,
    name: 'area-floor',
});

const _areaCeiling = new THREE.MeshStandardMaterial({
    color: 0xf5f5f0,
    roughness: 0.9,
    metalness: 0,
    side: THREE.BackSide,
    name: 'area-ceiling',
});

// ─── Selection highlight overlay ──────────────────────────────────────────

const _selectionWireframe = new THREE.MeshBasicMaterial({
    color: 0x00d4ff,
    wireframe: true,
    transparent: true,
    opacity: 0.3,
    name: 'selection-wireframe',
    depthWrite: false,
});

// ─── Public API ───────────────────────────────────────────────────────────

export class MaterialRegistry {
    // Wall geometry uses a 3-material array (indices 0/1/2 match geo groups)
    static getWallMaterials(): THREE.MeshStandardMaterial[] {
        return [_wallOuter, _wallInner, _wallTop];
    }

    static getWallOuter() { return _wallOuter; }
    static getWallInner() { return _wallInner; }
    static getWallTop()   { return _wallTop; }

    static getAreaFloor()   { return _areaFloor; }
    static getAreaCeiling() { return _areaCeiling; }

    static getSelectionWireframe() { return _selectionWireframe; }

    /**
     * Toggle wall transparency mode.
     * Applied globally — all walls flip at once, no per-mesh work.
     */
    static setWallTransparency(on: boolean): void {
        for (const m of [_wallOuter, _wallInner, _wallTop]) {
            m.transparent = on;
            m.opacity      = on ? 0.4 : 1.0;
            m.depthWrite   = !on;
        }
    }

    /**
     * Apply a custom color to wall materials (global scene override).
     * For per-wall colors you'd need per-chunk material clones — avoid that
     * unless the design specifically requires it.
     */
    static setWallColor(hexOuter: string, hexInner: string, hexTop: string): void {
        _wallOuter.color.set(hexOuter);
        _wallInner.color.set(hexInner);
        _wallTop.color.set(hexTop);
    }
}
