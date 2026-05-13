import * as THREE from 'three';
import type { WireCustomLight } from '../../protocol';

const sc = 0.001; // mm to m

export class LightSymbolManager {
    private scene: THREE.Scene;
    private symbols = new Map<string, THREE.Group>();

    // Shared geometries to save memory
    private sphereGeo = new THREE.SphereGeometry(0.06, 16, 16);
    private coneGeo = new THREE.ConeGeometry(0.15, 0.4, 16);
    private discGeo = new THREE.CircleGeometry(0.2, 32);
    private cylGeo = new THREE.CylinderGeometry(0.005, 0.005, 1, 8);

    private raycastMeshes: THREE.Mesh[] = [];

    // We only show these symbols on layer 2 (which is toggled on during RENDER mode)
    private readonly VISIBILITY_LAYER = 2;

    constructor(scene: THREE.Scene) {
        this.scene = scene;
        
        // Offset the geometries to pivot around the tip/base instead of center
        this.coneGeo.translate(0, -0.2, 0); // cone points down
    }

    public addSymbol(light: WireCustomLight): void {
        const group = new THREE.Group();
        group.name = `customLight_${light.id}`;
        group.userData = { id: light.id, type: 'customLight' };

        // Parse color
        const baseColor = new THREE.Color(light.color || '#FFEECC');
        const baseLightOn = !light.isOn || false ;
        if (baseLightOn) {
            baseColor.multiplyScalar(0.2); // Dim if off
        }

        // 1. Core Sphere (the "bulb")
        const sphereMat = new THREE.MeshBasicMaterial({ color: baseColor });
        const sphere = new THREE.Mesh(this.sphereGeo, sphereMat);
        sphere.name = 'icon';
        sphere.layers.set(this.VISIBILITY_LAYER);
        group.add(sphere);

        // 2. Shape representation
        if (light.lightType === 'spot' || light.lightType === 'ies' || light.lightType?.includes('ies')) {
            const coneMat = new THREE.MeshBasicMaterial({ color: baseColor, wireframe: true, transparent: true, opacity: 0.5 });
            const cone = new THREE.Mesh(this.coneGeo, coneMat);
            cone.name = 'shape';
            cone.layers.set(this.VISIBILITY_LAYER);
            // Adjust cone angle if spotlight
            if (light.lightType === 'spot' && light.coneAngle) {
                const radius = Math.tan(THREE.MathUtils.degToRad(light.coneAngle / 2)) * 0.4;
                cone.scale.set(radius / 0.15, 1, radius / 0.15);
            }
            group.add(cone);
        } else if (light.lightType === 'area_rect' || light.lightType === 'area_circle') {
            const discMat = new THREE.MeshBasicMaterial({ color: baseColor, wireframe: true, transparent: true, opacity: 0.5 });
            const disc = new THREE.Mesh(this.discGeo, discMat);
            disc.name = 'shape';
            disc.rotation.x = -Math.PI / 2; // Flat by default
            disc.layers.set(this.VISIBILITY_LAYER);
            group.add(disc);
        }

        // 3. Direction Arrow
        const arrowGroup = new THREE.Group();
        const dirMat = new THREE.MeshBasicMaterial({ color: baseColor });
        const stem = new THREE.Mesh(this.cylGeo, dirMat);
        stem.position.y = -0.5; // point down
        stem.layers.set(this.VISIBILITY_LAYER);
        arrowGroup.add(stem);
        arrowGroup.name = 'arrow';
        group.add(arrowGroup);

        // Raycast hit target (invisible proxy, slightly larger)
        const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 });
        const hitBox = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), hitMat);
        hitBox.userData = { id: light.id, type: 'customLight' };
        hitBox.layers.set(this.VISIBILITY_LAYER);
        group.add(hitBox);
        this.raycastMeshes.push(hitBox);

        // 4. Selection Highlight (initially hidden)
        const outlineMat = new THREE.MeshBasicMaterial({ 
            color: 0x00e5ff, 
            wireframe: true, 
            transparent: true, 
            opacity: 1.0,
            depthTest: false,
            depthWrite: false
        });
        const outline = new THREE.Mesh(this.sphereGeo, outlineMat);
        outline.name = 'selectionHighlight';
        outline.scale.setScalar(3.0); // Make it even larger and more obvious
        outline.renderOrder = 999; // Ensure it renders last
        outline.visible = false;
        outline.layers.set(this.VISIBILITY_LAYER);
        group.add(outline);

        this.applyTransform(group, light);

        this.scene.add(group);
        this.symbols.set(light.id, group);
    }

    public updateSymbol(id: string, patch: Partial<WireCustomLight>): void {
        const group = this.symbols.get(id);
        if (!group) return;

        const realLight = group.getObjectByName('realLight') as any;
        const icon = group.getObjectByName('icon') as THREE.Mesh;
        const shape = group.getObjectByName('shape') as THREE.Mesh;
        const arrow = group.getObjectByName('arrow') as THREE.Group;

        if (patch.color !== undefined || patch.brightness !== undefined || patch.isOn !== undefined) {
            const color = new THREE.Color(patch.color || (realLight ? realLight.color : '#ffffff'));
            const brightness = patch.brightness !== undefined ? patch.brightness : (realLight ? realLight.intensity / 10 : 1);
            const isOn = patch.isOn !== undefined ? patch.isOn : (realLight ? realLight.visible : true);

            if (realLight) {
                realLight.color.copy(color);
                realLight.intensity = brightness * 10;
                realLight.visible = isOn;
            }

            // Update symbol color
            const displayColor = color.clone();
            if (!isOn) displayColor.multiplyScalar(0.2);

            if (icon && icon.material instanceof THREE.MeshBasicMaterial) {
                icon.material.color.copy(displayColor);
            }
            if (shape && shape.material instanceof THREE.MeshBasicMaterial) {
                shape.material.color.copy(displayColor);
            }
            if (arrow && arrow.children[0] && (arrow.children[0] as THREE.Mesh).material instanceof THREE.MeshBasicMaterial) {
                ((arrow.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.copy(displayColor);
            }
        }

        // Apply transform updates
        this.applyTransform(group, { ...group.userData, ...patch } as any);
    }

    public updateSymbolFull(light: WireCustomLight): void {
        this.removeSymbol(light.id);
        this.addSymbol(light);
    }

    public removeSymbol(id: string): void {
        const group = this.symbols.get(id);
        if (group) {
            this.scene.remove(group);
            // Dispose materials
            group.traverse((child) => {
                if (child instanceof THREE.Mesh) {
                    child.material.dispose();
                }
            });
            this.symbols.delete(id);
            this.raycastMeshes = this.raycastMeshes.filter(m => m.userData.id !== id);
        }
    }

    public clearAll(): void {
        const ids = Array.from(this.symbols.keys());
        for (const id of ids) {
            this.removeSymbol(id);
        }
    }

    public getRaycastTargets(): THREE.Mesh[] {
        return this.raycastMeshes;
    }

    public setLightsVisible(_v: boolean): void {
        // No-op since we removed actual lights for efficiency
    }

    public setSelected(id: string | null): void {
        this.symbols.forEach((group, symbolId) => {
            const highlight = group.getObjectByName('selectionHighlight');
            if (highlight) {
                highlight.visible = (symbolId === id);
            }
        });
    }

    public getSymbol(id: string): THREE.Group | undefined {
        return this.symbols.get(id);
    }

    private applyTransform(group: THREE.Group, light: WireCustomLight): void {
        const layerAlt = light.layerAltitude || 0;
        group.position.set(light.x * sc, (layerAlt + light.altitude) * sc, light.y * sc);

        // Rotation
        group.rotation.y = light.rotationY || 0;

        // Tilt is applied to the shape and arrow, not the bulb itself
        const shape = group.getObjectByName('shape');
        const arrow = group.getObjectByName('arrow');
        
        const tiltRad = THREE.MathUtils.degToRad(light.tiltAngle || 0);
        
        if (shape) {
            shape.rotation.x = tiltRad;
        }
        if (arrow) {
            arrow.rotation.x = tiltRad;
        }

        // Update light target for spotlights
        const realLight = group.getObjectByName('realLight');
        if (realLight instanceof THREE.SpotLight) {
            const target = group.getObjectByName('lightTarget');
            if (target) {
                // Target is relative to the group, so we just set its local position based on tilt
                // Tilt 0 = pointing down (0, -1, 0)
                const dir = new THREE.Vector3(0, -1, 0);
                dir.applyAxisAngle(new THREE.Vector3(1, 0, 0), tiltRad);
                target.position.copy(dir);
            }
        }
    }
}
