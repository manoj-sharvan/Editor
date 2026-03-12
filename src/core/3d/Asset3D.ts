import * as THREE from 'three';
import type { Item } from '../models/Item';
import { getSmartTexture } from '../engine/TextureManager';

const SCALE_FACTOR = 1000;
const sc = (v: number) => v / SCALE_FACTOR;

export class Asset3D {
    public container: THREE.Group;
    public model: THREE.Group | null = null;
    public placeholder: THREE.Mesh | null = null;
    public lightPositions: { x: number; y: number; z: number }[] = [];
    public item: Item;

    private baseSize = new THREE.Vector3(1, 1, 1);

    constructor(item: Item) {
        this.item = item;
        this.container = new THREE.Group();
        this.container.name = `Item_${item.id}`;

        this.createPlaceholder();
        this.updateTransform();
    }

    private createPlaceholder() {
        const geometry = new THREE.BoxGeometry(1, 1, 1);
        const material = new THREE.MeshStandardMaterial({
            color: '#00d4ff',
            transparent: true,
            opacity: 0.3,
            wireframe: true
        });
        this.placeholder = new THREE.Mesh(geometry, material);
        this.placeholder.position.y = 0.5;
        this.container.add(this.placeholder);
    }

    public setModel(model: THREE.Group) {
        if (this.placeholder) {
            this.container.remove(this.placeholder);
            this.placeholder.geometry.dispose();
            (this.placeholder.material as THREE.Material).dispose();
            this.placeholder = null;
        }

        if (this.model) {
            this.container.remove(this.model);
        }

        this.model = model;

        const bbox = new THREE.Box3();
        model.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
                bbox.expandByObject(child);
            }
        });

        if (bbox.isEmpty()) {
            bbox.setFromObject(model);
        }

        bbox.getSize(this.baseSize);

        const center = new THREE.Vector3();
        bbox.getCenter(center);
        model.position.set(-center.x, -bbox.min.y, -center.z);

        this.container.add(model);
        this.applyMaterials();

        // Reset light positions
        this.lightPositions = [];

        // 💡 Determine if this ITEM is a light fixture
        // Check ALL available data sources from the JSON
        const itemName = (this.item.name || '').toLowerCase();
        const glbUrl = (this.item.asset_urls?.GLB_File_URL || '').toLowerCase();
        const svgUrl = ((this.item.asset_urls as any)?.SVG_URL || '').toLowerCase();
        const assetId = (this.item.assetId || '').toLowerCase();
        const itemType = (this.item.type || '').toLowerCase();
        const searchText = `${itemName}|${glbUrl}|${svgUrl}|${assetId}|${itemType}`;

        // Keywords that indicate a light fixture asset
        const LIGHT_KEYWORDS = [
            '/lighting/',     // folder path in GLB
            'ceiling_lamps/', // folder path in SVG
            'light',          // generic: light, lighting, ceilinglight, wallmounting_light
            'lamp',           // table lamp, floor lamp, bedside lamp
            'bulb',
            'chandelier',
            'stalier',
            'pendant',
            'sconce',
            'lantern',
            'spotlight',
            'downlight',
            'candle',
            'torch',
        ];

        const isLightFixture = LIGHT_KEYWORDS.some(kw => searchText.includes(kw));

        // 🔍 Debug: Print full detection info
        if (import.meta.env.DEV) {
            console.log(
                `[Asset3D] 🔍 "${this.item.name || this.item.id}" → ${isLightFixture ? '✅ LIGHT' : '❌ NOT light'}`,
                { name: itemName, type: itemType, glb: glbUrl, svg: svgUrl, assetId }
            );
        }

        this.model.traverse((child: THREE.Object3D) => {
            if ((child as THREE.Mesh).isMesh) {
                child.castShadow = false;
                child.receiveShadow = true;
            }

            // Strategy 1: ACTUAL Light nodes baked into GLB (always pick up)
            if ((child as any).isLight) {
                const pos = new THREE.Vector3();
                child.getWorldPosition(pos);
                this.container.worldToLocal(pos); // Convert to container-local space
                this.lightPositions.push({ x: pos.x, y: pos.y, z: pos.z });
                return;
            }

            // Strategy 2: If it's a light fixture, look for emissive/bulb/glow nodes
            if (isLightFixture) {
                const nodeName = child.name.toLowerCase();
                if (nodeName.includes('emissive') || nodeName.includes('bulb') || nodeName.includes('glow') || nodeName.includes('light')) {
                    const pos = new THREE.Vector3();
                    child.getWorldPosition(pos);
                    this.container.worldToLocal(pos);
                    this.lightPositions.push({ x: pos.x, y: pos.y, z: pos.z });
                    return;
                }

                // Strategy 2b: Check if mesh has emissive material
                const mesh = child as THREE.Mesh;
                if (mesh.isMesh && mesh.material) {
                    const mat = mesh.material as THREE.MeshStandardMaterial;
                    if (mat.emissive && mat.emissiveIntensity > 0.1) {
                        const pos = new THREE.Vector3();
                        child.getWorldPosition(pos);
                        this.container.worldToLocal(pos);
                        this.lightPositions.push({ x: pos.x, y: pos.y, z: pos.z });
                    }
                }
            }
        });

        // Strategy 3: Light fixture but no specific nodes → center of model
        if (isLightFixture && this.lightPositions.length === 0) {
            const center = new THREE.Vector3();
            new THREE.Box3().setFromObject(this.model).getCenter(center);
            // center is already in world space from Box3, convert to container-local
            this.container.worldToLocal(center);
            this.lightPositions.push({ x: center.x, y: center.y, z: center.z });
        }

        if (import.meta.env.DEV && this.lightPositions.length > 0) {
            console.log(`[Asset3D] 💡 "${this.item.name || this.item.id}" has ${this.lightPositions.length} light point(s)`);
        }

        // Only disable matrixAutoUpdate on the container (not children)
        this.container.matrixAutoUpdate = false;
        this.updateTransform();
    }

    public updateTransform() {
        const props = this.item.properties;
        const altitude = props?.altitude?.length ?? 0;
        const width = props?.width?.length ?? 1000;
        const height = props?.height?.length ?? 1000;
        const depth = props?.depth?.length ?? 1000;

        this.container.position.set(
            sc(this.item.x ?? 0),
            sc(altitude),
            sc(this.item.y ?? 0)
        );
        this.container.rotation.y = -(this.item.rotation ?? 0);

        const targetW = sc(width);
        const targetH = sc(height);
        const targetD = sc(depth);

        const sx = targetW / (this.baseSize.x || 1);
        const sy = targetH / (this.baseSize.y || 1);
        const sz = targetD / (this.baseSize.z || 1);

        if (this.model) {
            this.model.scale.set(sx, sy, sz);
            // Force recursive world matrix update so raycasting and child positions are correct
            this.model.updateMatrixWorld(true);
        } else if (this.placeholder) {
            this.placeholder.scale.set(targetW, targetH, targetD);
            this.placeholder.position.y = targetH / 2;
            this.placeholder.updateMatrix();
        }

        this.container.updateMatrixWorld(true);
    }

    public applyMaterials() {
        if (!this.model) return;
        const materials = this.item.materials;
        if (!materials) return;

        this.model.traverse((child: THREE.Object3D) => {
            if ((child as THREE.Mesh).isMesh) {
                const mesh = child as THREE.Mesh;
                if (!mesh.material) return;

                // Support arrays of materials (though less common in GLB)
                const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

                mats.forEach((mat, idx) => {
                    // Try to match by Material Name first (standard JSON key), fallback to Node Name
                    const matName = mat.name;
                    const nodeName = child.name;
                    const config = materials[matName] || materials[nodeName];

                    if (config) {
                        // Clone so we don't accidentally mutate other instances sharing this material
                        const newMat = mat.clone() as THREE.MeshStandardMaterial;

                        if (config.color && 'color' in newMat) {
                            newMat.color.set(config.color);
                        }

                        // Apply repeat configs
                        const repeatX = config.repeat ? config.repeat[0] : 1;
                        const repeatY = config.repeat ? config.repeat[1] : 1;

                        // Load and apply custom textures dynamically via the High-Performance TextureManager
                        // The manager handles IndexedDB caching, ImageBitmap off-thread decoding, and repeats synchronously via proxies
                        if (config.mapUrl) {
                            newMat.map = getSmartTexture(config.mapUrl, repeatX, repeatY);
                            newMat.needsUpdate = true;
                        }

                        // if (config.normalUrl) {
                        //     newMat.normalMap = getSmartTexture(config.normalUrl, repeatX, repeatY);
                        //     newMat.needsUpdate = true;
                        // }

                        // if (config.roughnessUrl) {
                        //     newMat.roughnessMap = getSmartTexture(config.roughnessUrl, repeatX, repeatY);
                        //     newMat.needsUpdate = true;
                        // }
                        // Replace the original material with the customized one
                        if (Array.isArray(mesh.material)) {
                            mesh.material[idx] = newMat;
                        } else {
                            mesh.material = newMat;
                        }
                    }
                });
            }
        });
    }

    public destroy() {
        if (this.placeholder) {
            this.container.remove(this.placeholder);
            this.placeholder.geometry.dispose();
            (this.placeholder.material as THREE.Material).dispose();
        }
        if (this.model) {
            this.model.traverse((child: THREE.Object3D) => {
                if ((child as THREE.Mesh).isMesh) {
                    (child as THREE.Mesh).geometry.dispose();
                    if (Array.isArray((child as THREE.Mesh).material)) {
                        ((child as THREE.Mesh).material as THREE.Material[]).forEach(m => m.dispose());
                    } else {
                        ((child as THREE.Mesh).material as THREE.Material).dispose();
                    }
                }
            });
        }
        this.lightPositions = [];
    }
}
