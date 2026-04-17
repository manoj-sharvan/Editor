/**
 * MaterialEditorManager.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Worker-side manager for the material editor "mode".
 *
 * When active, the normal scene is hidden and a cloned copy of the selected
 * item is displayed in isolation with a ground grid. The user edits materials
 * on the clone; on commit, overrides are applied to the real item's LOD model.
 *
 * Key design decisions:
 *   - cloneSync() gives us the model in 0 ms (already parsed in memCache)
 *   - Thumbnails use OffscreenCanvas (worker-safe, no DOM)
 *   - Textures are loaded via WorkerTextureCache (fetch + createImageBitmap)
 */

import * as THREE from 'three';
import { workerAssetCache } from '../common/WorkerAssetCache';
import { applyItemMaterialOverrides, applySingleMaterialOverride } from '../common/MaterialUtils';
import type { CameraManager } from '../../CameraManager';
import type {
    WireMasterMaterialsMap,
    WireTextureThumbnail,
    WireItemMaterialOverride,
} from '../../protocol';

const THUMB_SIZE = 128;

/** Resolved target descriptor — caller builds this from either an item, hole, or structure. */
export interface MaterialEditorTarget {
    entityId: string;
    entityType: 'item' | 'hole' | 'structure';
    glbUrl: string;
    /** Target dimensions in mm (unused for structures) */
    width: number;
    height: number;
    depth: number;
    /** Pre-built Three.js group for procedural structures (no GLB) */
    structureGroup?: THREE.Group;
}

export class MaterialEditorManager {
    private _active = false;
    private _editClone: THREE.Group | null = null;
    private _groundGroup: THREE.Group | null = null;
    private _hiddenObjects: { obj: THREE.Object3D; wasVisible: boolean }[] = [];
    private _savedSpherical = new THREE.Spherical();
    private _savedTarget = new THREE.Vector3();
    private _savedMode: string = 'EDIT';
    private _entityId: string | null = null;
    private _entityType: 'item' | 'hole' | 'structure' | null = null;
    /** All currently highlighted materials and their saved emissive state */
    private _highlightedMats: { mat: THREE.MeshStandardMaterial; origEmissive: THREE.Color; origIntensity: number }[] = [];
    private _highlightPulseId: ReturnType<typeof setInterval> | null = null;

    get isActive(): boolean { return this._active; }
    get entityId(): string | null { return this._entityId; }
    get entityType(): 'item' | 'hole' | 'structure' | null { return this._entityType; }
    get editClone(): THREE.Group | null { return this._editClone; }

    /**
     * Enter material editor mode.
     * - Clones the entity's GLB model (instant from memCache)
     * - Hides all scene objects
     * - Sets up isolated view with ground grid
     * - Returns serializable master materials map
     */
    async enter(
        target: MaterialEditorTarget,
        scene: THREE.Scene,
        camMgr: CameraManager,
    ): Promise<WireMasterMaterialsMap> {
        if (this._active) this.exit(scene, camMgr);

        this._entityId = target.entityId;
        this._entityType = target.entityType;

        let clone: THREE.Group;

        if (target.entityType === 'structure' && target.structureGroup) {
            // ── Structure: deep-clone the procedural group in-place ──
            clone = target.structureGroup.clone(true);
            // Deep-clone materials to prevent corruption of originals
            clone.traverse(obj => {
                const m = obj as THREE.Mesh;
                if (m.isMesh && m.material) {
                    m.castShadow = true;
                    m.receiveShadow = true;
                    m.frustumCulled = false;
                    if (Array.isArray(m.material)) {
                        m.material = m.material.map(mat => {
                            const c = mat.clone();
                            c.side = THREE.DoubleSide;
                            return c;
                        });
                    } else {
                        m.material = m.material.clone();
                        (m.material as THREE.Material).side = THREE.DoubleSide;
                    }
                }
            });
            // Reset transform so clone sits at world origin
            clone.position.set(0, 0, 0);
            clone.rotation.set(0, 0, 0);
            clone.scale.set(1, 1, 1);
            clone.visible = true;
            clone.updateMatrixWorld(true);

            // Re-center vertically so base sits on ground
            const bbox = new THREE.Box3().setFromObject(clone);
            clone.position.y = -bbox.min.y;
            clone.updateMatrixWorld(true);

            clone.name = 'matEditor-clone';
            this._editClone = clone;

            // ── At this point we have a valid clone — commit to active state ──
            this._active = true;
        } else {
            // ── 1. Clone the GLB — instant if in memCache ──
            let glbClone = workerAssetCache.cloneSync(target.glbUrl);
            if (!glbClone) {
                glbClone = await workerAssetCache.load(target.glbUrl);
            }

            // ── At this point we have a valid clone — commit to active state ──
            this._active = true;

            // ── 2. Scale clone to match entity dimensions ──
            const sc = (mm: number) => mm / 1000;
            const tW = Math.max(sc(target.width), 0.001);
            const tD = Math.max(sc(target.depth), 0.001);
            const tH = Math.max(sc(target.height), 0.001);

            glbClone.scale.set(1, 1, 1);
            glbClone.position.set(0, 0, 0);
            glbClone.rotation.set(0, 0, 0);
            glbClone.visible = true;
            glbClone.updateMatrixWorld(true);

            const bbox = new THREE.Box3().setFromObject(glbClone);
            const size = new THREE.Vector3(); bbox.getSize(size);
            const center = new THREE.Vector3(); bbox.getCenter(center);

            const sx = size.x > 0.0001 ? tW / size.x : 1;
            const sy = size.y > 0.0001 ? tH / size.y : 1;
            const sz = size.z > 0.0001 ? tD / size.z : 1;

            glbClone.scale.set(sx, sy, sz);
            glbClone.position.set(-center.x * sx, -bbox.min.y * sy, -center.z * sz);
            glbClone.updateMatrixWorld(true);
            glbClone.name = 'matEditor-clone';

            // Deep-clone materials so that disposing the editor clone does NOT
            // corrupt the shared material instances living in WorkerAssetCache.
            // Also force DoubleSide + disable frustumCulling so the isolated model
            // is always visible regardless of normal orientation or bounding sphere.
            glbClone.traverse(obj => {
                const m = obj as THREE.Mesh;
                if (m.isMesh) {
                    m.castShadow = true;
                    m.receiveShadow = true;
                    m.frustumCulled = false;
                    if (Array.isArray(m.material)) {
                        m.material = m.material.map(mat => {
                            const c = mat.clone();
                            c.side = THREE.DoubleSide;
                            return c;
                        });
                    } else if (m.material) {
                        m.material = m.material.clone();
                        (m.material as THREE.Material).side = THREE.DoubleSide;
                    }
                }
            });

            clone = glbClone;
            this._editClone = clone;
        }

        // ── 4. Save camera state ──
        this._savedSpherical.copy(camMgr.orbit.spherical);
        this._savedTarget.copy(camMgr.orbit.target);
        this._savedMode = camMgr.mode;

        // ── 5. Hide all scene objects ──
        this._hiddenObjects = [];
        for (const child of scene.children) {
            this._hiddenObjects.push({ obj: child, wasVisible: child.visible });
            child.visible = false;
        }

        // ── 6. Add clone + ground to scene ──
        this._groundGroup = this._createGround();
        scene.add(clone);
        scene.add(this._groundGroup);

        // ── 7. Position camera ──
        const cloneBBox = new THREE.Box3().setFromObject(clone);
        const cloneCenter = new THREE.Vector3(); cloneBBox.getCenter(cloneCenter);
        const cloneSize = new THREE.Vector3(); cloneBBox.getSize(cloneSize);
        const maxDim = Math.max(cloneSize.x, cloneSize.y, cloneSize.z);

        camMgr.orbit.target.copy(cloneCenter);
        camMgr.orbit.spherical.set(maxDim * 2.5, Math.PI / 3, Math.PI / 4);
        if (camMgr.mode !== 'EDIT') camMgr.setMode('EDIT');

        // ── 8. Extract master materials ──
        return this._extractMasterMaterials(clone);
    }

    /**
     * Apply a single material override for live preview.
     */
    async applyOverride(meshName: string, override: WireItemMaterialOverride): Promise<void> {
        if (!this._editClone) return;
        await applySingleMaterialOverride(this._editClone, meshName, override);
    }

    /**
     * Commit overrides: apply to the real model, then clean up.
     */
    async commit(
        overrides: Record<string, WireItemMaterialOverride>,
        realModel: THREE.Object3D | null,
        scene: THREE.Scene,
        camMgr: CameraManager,
    ): Promise<void> {
        if (realModel) {
            await applyItemMaterialOverrides(realModel, overrides);
        }

        this._cleanup(scene, camMgr);
    }

    /**
     * Exit without saving — restore scene to original state.
     */
    exit(scene: THREE.Scene, camMgr: CameraManager): void {
        this._cleanup(scene, camMgr);
    }

    /**
     * Re-hide any scene objects that became visible while editor is active.
     * Called after SCENE_UPDATE — item/wall updates can flip `visible = true`
     * on objects that the editor previously hid.
     */
    rehideNewObjects(scene: THREE.Scene): void {
        if (!this._active) return;
        for (const child of scene.children) {
            if (child === this._editClone || child === this._groundGroup) continue;
            if (child.visible) {
                child.visible = false;
                // Track new objects so we can restore them on exit
                const known = this._hiddenObjects.find(h => h.obj === child);
                if (!known) {
                    this._hiddenObjects.push({ obj: child, wasVisible: true });
                }
            }
        }
    }

    /**
     * Highlight ALL meshes that use the given material/mesh name with an emissive pulse.
     * A single material name can be shared across multiple meshes (e.g. "Fabric" on
     * bedsheet + pillows), so we must highlight every match — not just the first.
     * Pass null to clear the highlight.
     */
    highlightMesh(meshName: string | null): void {
        if (!this._editClone) return;

        // Clear previous highlights
        this._clearHighlight();

        if (!meshName) return;

        // Collect ALL meshes/materials matching the name
        this._editClone.traverse((child: THREE.Object3D) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh || !mesh.material) return;
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of materials) {
                const std = mat as THREE.MeshStandardMaterial;
                const name = std.name || mesh.name;
                if (name === meshName) {
                    this._highlightedMats.push({
                        mat: std,
                        origEmissive: std.emissive.clone(),
                        origIntensity: std.emissiveIntensity,
                    });
                    // Set initial highlight
                    std.emissive.set(0x29b0a1);
                    std.emissiveIntensity = 0.4;
                    std.needsUpdate = true;
                }
            }
        });

        if (this._highlightedMats.length === 0) return;

        // Pulse animation across ALL highlighted materials
        let phase = 0;
        this._highlightPulseId = setInterval(() => {
            phase += 0.15;
            const intensity = 0.2 + 0.3 * Math.abs(Math.sin(phase));
            for (const entry of this._highlightedMats) {
                entry.mat.emissiveIntensity = intensity;
            }
        }, 50);
    }

    private _clearHighlight(): void {
        if (this._highlightPulseId !== null) {
            clearInterval(this._highlightPulseId);
            this._highlightPulseId = null;
        }
        for (const entry of this._highlightedMats) {
            entry.mat.emissive.copy(entry.origEmissive);
            entry.mat.emissiveIntensity = entry.origIntensity;
            entry.mat.needsUpdate = true;
        }
        this._highlightedMats = [];
    }

    // ── Private ──────────────────────────────────────────────────────────────

    private _cleanup(scene: THREE.Scene, camMgr: CameraManager): void {
        // Clear any active highlight
        this._clearHighlight();

        // Remove clone + ground
        if (this._editClone) {
            scene.remove(this._editClone);
            this._disposeGroup(this._editClone);
            this._editClone = null;
        }
        if (this._groundGroup) {
            scene.remove(this._groundGroup);
            this._disposeGroup(this._groundGroup);
            this._groundGroup = null;
        }

        // Restore hidden objects
        for (const { obj, wasVisible } of this._hiddenObjects) {
            obj.visible = wasVisible;
        }
        this._hiddenObjects = [];

        // Restore camera
        camMgr.orbit.spherical.copy(this._savedSpherical);
        camMgr.orbit.target.copy(this._savedTarget);
        if (camMgr.mode !== this._savedMode) {
            camMgr.setMode(this._savedMode as any);
        }

        this._active = false;
        this._entityId = null;
        this._entityType = null;
    }

    private _createGround(): THREE.Group {
        const group = new THREE.Group();
        group.name = 'matEditor-ground';

        // Grid — match the normal scene's platformGrid (white on #f0f0f0 background)
        const grid = new THREE.GridHelper(700, 700, 0xffffff, 0xffffff);
        grid.position.y = -0.001;
        group.add(grid);

        // Lighting (scene lights are hidden while editor is active)
        const ambient = new THREE.AmbientLight(0xffffff, 0.6);
        group.add(ambient);

        const hemi = new THREE.HemisphereLight(0xffffff, 0xb0b0b0, 0.5);
        group.add(hemi);

        const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
        dirLight.position.set(5, 10, 7);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.set(1024, 1024);
        dirLight.shadow.camera.near = 0.1;
        dirLight.shadow.camera.far = 50;
        dirLight.shadow.camera.left = -10;
        dirLight.shadow.camera.right = 10;
        dirLight.shadow.camera.top = 10;
        dirLight.shadow.camera.bottom = -10;
        group.add(dirLight);

        return group;
    }

    private _extractMasterMaterials(root: THREE.Object3D): WireMasterMaterialsMap {
        const result: WireMasterMaterialsMap = {};

        root.traverse((child: THREE.Object3D) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh || !mesh.material) return;

            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

            for (const mat of materials) {
                const std = mat as THREE.MeshStandardMaterial;
                const name = std.name || mesh.name || `Material_${Object.keys(result).length}`;
                if (result[name]) continue;

                result[name] = {
                    name,
                    color: std.color ? std.color.getHexString() : 'ffffff',
                    metalness: std.metalness ?? 0,
                    roughness: std.roughness ?? 1,
                    emissive: std.emissive ? std.emissive.getHexString() : '000000',
                    opacity: std.opacity ?? 1,
                    transparent: std.transparent ?? false,
                    map: this._texThumb(std.map),
                    normalMap: this._texThumb(std.normalMap),
                    roughnessMap: this._texThumb(std.roughnessMap),
                    metalnessMap: this._texThumb(std.metalnessMap),
                    aoMap: this._texThumb(std.aoMap),
                    displacementMap: this._texThumb(std.displacementMap),
                    emissiveMap: this._texThumb(std.emissiveMap),
                };
            }
        });

        return result;
    }

    private _texThumb(tex: THREE.Texture | null): WireTextureThumbnail | null {
        if (!tex || !tex.image) return null;

        let dataUrl: string | null = null;
        const img = tex.image;

        try {
            // Works for both ImageBitmap and OffscreenCanvas images in workers
            const w = (img as any).width ?? THUMB_SIZE;
            const h = (img as any).height ?? THUMB_SIZE;
            const tw = Math.min(w, THUMB_SIZE);
            const th = Math.min(h, THUMB_SIZE);

            const canvas = new OffscreenCanvas(tw, th);
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.drawImage(img as CanvasImageSource, 0, 0, tw, th);
                // convertToBlob is async, but we need synchronous data URL.
                // Use getImageData + manual encoding, or just pass null and let UI show placeholder.
                // Actually, OffscreenCanvas doesn't have toDataURL. We'll use a sync workaround.
                // For worker compatibility, we extract pixel data and encode manually.
                const imageData = ctx.getImageData(0, 0, tw, th);
                dataUrl = this._imageDataToDataUrl(imageData, tw, th);
            }
        } catch {
            // Extraction failed — leave as null
        }

        return {
            dataUrl,
            repeatX: tex.repeat?.x ?? 1,
            repeatY: tex.repeat?.y ?? 1,
            flipY: tex.flipY ?? true,
        };
    }

    /**
     * Convert ImageData to a BMP data URL (synchronous, no async API needed).
     * BMP is simpler to encode than JPEG/PNG and works fine for small thumbnails.
     */
    private _imageDataToDataUrl(imageData: ImageData, w: number, h: number): string {
        // Use a simple uncompressed BMP format
        const rowSize = Math.ceil((w * 3) / 4) * 4; // rows are padded to 4 bytes
        const pixelDataSize = rowSize * h;
        const fileSize = 54 + pixelDataSize;

        const buf = new ArrayBuffer(fileSize);
        const view = new DataView(buf);

        // BMP Header
        view.setUint8(0, 0x42); // 'B'
        view.setUint8(1, 0x4D); // 'M'
        view.setUint32(2, fileSize, true);
        view.setUint32(10, 54, true); // pixel data offset

        // DIB Header (BITMAPINFOHEADER)
        view.setUint32(14, 40, true); // header size
        view.setInt32(18, w, true);
        view.setInt32(22, -h, true); // negative = top-down
        view.setUint16(26, 1, true); // planes
        view.setUint16(28, 24, true); // bits per pixel
        view.setUint32(34, pixelDataSize, true);

        // Pixel data (BGR, top-down)
        const data = imageData.data;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const srcIdx = (y * w + x) * 4;
                const dstIdx = 54 + y * rowSize + x * 3;
                view.setUint8(dstIdx, data[srcIdx + 2]);     // B
                view.setUint8(dstIdx + 1, data[srcIdx + 1]); // G
                view.setUint8(dstIdx + 2, data[srcIdx]);     // R
            }
        }

        // Convert to base64 data URL
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return `data:image/bmp;base64,${btoa(binary)}`;
    }

    private _disposeGroup(obj: THREE.Object3D): void {
        const isStructure = this._entityType === 'structure';
        obj.traverse(child => {
            const m = child as THREE.Mesh;
            if (m.isMesh) {
                // Dispose materials (deep-cloned in enter(), safe to dispose).
                const mat = m.material;
                if (Array.isArray(mat)) mat.forEach(x => x.dispose());
                else mat?.dispose();
                // For structures, geometry is also cloned (not shared with cache),
                // so it's safe to dispose. For GLB items, geometry is shared with
                // WorkerAssetCache — disposing it would corrupt the cache.
                if (isStructure && m.geometry) {
                    m.geometry.dispose();
                }
            }
        });
    }
}
