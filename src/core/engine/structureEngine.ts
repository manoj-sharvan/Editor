import { v4 as uuid } from 'uuid';
import type { Layer } from '../models/Scene';
import type { Structure, StructureMaterialConfig } from '../models/Structure';

const defaultStructureMaterialProperty: StructureMaterialConfig = {
    roughness: 0.7,
    metalness: 0.1,
    opacity: 1,
    color: '#cccccc',
    textureId: null,
    mapUrl: null,
    normalUrl: null,
    roughnessUrl: null,
    metalnessUrl: null,
    aoUrl: null,
    emissionUrl: null,
    displacementUrl: null,
    repeat: [1, 1],
    rotation: 0,
    flipY: false,
};

function getStructureLocalBounds(struct: any): { minX: number; minY: number; maxX: number; maxY: number } {
    const w = Math.abs(struct.properties?.width?.length ?? 500);
    const d = Math.abs(struct.properties?.depth?.length ?? 500);
    const sType = struct.structure_type || 'squarecolumn';

    if (sType !== 'staircase') {
        return { minX: -w / 2, minY: -d / 2, maxX: w / 2, maxY: d / 2 };
    }

    const stairType = struct.properties?.stair?.stair_type || 'straight';
    
    if (stairType === 'custom') {
        const customStair = struct.properties?.stair?.custom_stair;
        if (!customStair || !customStair.nodes || customStair.nodes.length === 0) {
            return { minX: -w / 2, minY: -d / 2, maxX: w / 2, maxY: d / 2 };
        }
        
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        
        for (const node of customStair.nodes) {
            minX = Math.min(minX, node.x);
            minY = Math.min(minY, node.y);
            maxX = Math.max(maxX, node.x);
            maxY = Math.max(maxY, node.y);
        }
        
        const padding = (customStair.stairWidth || w) / 2;
        return { 
            minX: minX - padding, 
            minY: minY - padding, 
            maxX: maxX + padding, 
            maxY: maxY + padding 
        };
    }

    const flight1 = struct.properties?.stair?.flights?.[0];
    const flight2 = struct.properties?.stair?.flights?.[1];
    const isMultiFlight = ['l_shaped', 'u_shaped', 'winder'].includes(stairType);

    const f1Count = flight1?.step_count || 10;
    const f2Count = flight2?.step_count || 10;
    const stepCount = isMultiFlight ? (f1Count + f2Count) : f1Count;

    const treadDepth = (flight1?.tread_depth && flight1.tread_depth > 0) ? flight1.tread_depth : null;
    const effectiveD = treadDepth !== null ? stepCount * treadDepth : d;
    const stepDepth = effectiveD / stepCount;

    const turnDir = struct.properties?.stair?.turn_direction || 'left';
    const turnSign = turnDir === 'left' ? 1 : -1;

    const f1Steps = isMultiFlight ? f1Count : stepCount;
    const f2Steps = isMultiFlight ? f2Count : 0;
    const f1D = f1Steps * stepDepth;
    const f2D = f2Steps * stepDepth;

    // Start with flight 1 bounds
    let minX = -w / 2, maxX = w / 2;
    let minY = -effectiveD / 2, maxY = -effectiveD / 2 + f1D;

    if (stairType === 'straight') {
        maxY = effectiveD / 2;
    } else if (stairType === 'l_shaped') {
        const customLanding = flight1?.landing_length || 0;
        const landingLen = w + customLanding;
        // Landing extends flight 1 bottom
        maxY = -effectiveD / 2 + f1D + landingLen;

        // Flight 2 is rotated 90 degrees at the side
        const f2X = turnSign * w / 2;
        const f2Y = -effectiveD / 2 + f1D + landingLen - w / 2;
        const angle = turnSign * -Math.PI / 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const f2corners = [
            { x: f2X + cos * (-w / 2) - sin * 0, y: f2Y + sin * (-w / 2) + cos * 0 },
            { x: f2X + cos * (w / 2) - sin * 0, y: f2Y + sin * (w / 2) + cos * 0 },
            { x: f2X + cos * (w / 2) - sin * f2D, y: f2Y + sin * (w / 2) + cos * f2D },
            { x: f2X + cos * (-w / 2) - sin * f2D, y: f2Y + sin * (-w / 2) + cos * f2D },
        ];
        for (const c of f2corners) {
            minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
            minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
        }
    } else if (stairType === 'u_shaped') {
        const customLanding = flight1?.landing_length || 0;
        const landingLen = w;
        const landingGap = customLanding;
        const landingWidth = w * 2 + landingGap;
        // Landing
        const landingX = turnSign === 1 ? -w / 2 : -w / 2 - w - landingGap;
        minX = Math.min(minX, landingX);
        maxX = Math.max(maxX, landingX + landingWidth);
        maxY = Math.max(maxY, -effectiveD / 2 + f1D + landingLen);

        // Flight 2 (rotated 180 degrees)
        const f2X = turnSign * (w + landingGap);
        const f2Y = -effectiveD / 2 + f1D;
        const f2corners = [
            { x: f2X + w / 2, y: f2Y }, { x: f2X - w / 2, y: f2Y },
            { x: f2X - w / 2, y: f2Y - f2D }, { x: f2X + w / 2, y: f2Y - f2D },
        ];
        for (const c of f2corners) {
            minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
            minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
        }
    } else if (stairType === 'winder') {
        const landingLen = w;
        maxY = Math.max(maxY, -effectiveD / 2 + f1D + landingLen);

        // Flight 2 same as l_shaped
        const f2X = turnSign * w / 2;
        const f2Y = -effectiveD / 2 + f1D + w / 2;
        const angle = turnSign * -Math.PI / 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const f2corners = [
            { x: f2X + cos * (-w / 2) - sin * 0, y: f2Y + sin * (-w / 2) + cos * 0 },
            { x: f2X + cos * (w / 2) - sin * 0, y: f2Y + sin * (w / 2) + cos * 0 },
            { x: f2X + cos * (w / 2) - sin * f2D, y: f2Y + sin * (w / 2) + cos * f2D },
            { x: f2X + cos * (-w / 2) - sin * f2D, y: f2Y + sin * (-w / 2) + cos * f2D },
        ];
        for (const c of f2corners) {
            minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
            minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
        }
    } else {
        maxY = effectiveD / 2;
    }

    return { minX, minY, maxX, maxY };
}

export const structureEngine = {
    addStructure: (layer: Layer, structure: Omit<Structure, 'id'>) => {
        const id = uuid();
        layer.structures[id] = { ...structure, id } as Structure;
        return id;
    },

    deleteStructure: (layer: Layer, id: string) => {
        delete layer.structures[id];
    },

    updateStructure: (layer: Layer, id: string, updates: Partial<Structure>) => {
        const structure = layer.structures[id];
        if (!structure) return;

        const updated = { ...structure };

        if (updates.properties) {
            updated.properties = { ...structure.properties, ...updates.properties };
        }

        if (updates.materials) {
            updated.materials = { ...structure.materials, ...updates.materials };
        }

        const { properties, materials, ...rest } = updates;
        
        // Normalize rotation to [0, 2*PI)
        if (rest.rotation !== undefined) {
            const TWO_PI = Math.PI * 2;
            rest.rotation = ((rest.rotation % TWO_PI) + TWO_PI) % TWO_PI;
        }

        const oldFlipX = structure.flipX ?? false;
        const oldFlipZ = structure.flipZ ?? false;
        const newFlipX = updates.flipX !== undefined ? updates.flipX : oldFlipX;
        const newFlipZ = updates.flipZ !== undefined ? updates.flipZ : oldFlipZ;

        if (newFlipX !== oldFlipX || newFlipZ !== oldFlipZ) {
            const bounds = getStructureLocalBounds(structure);
            const cx = (bounds.minX + bounds.maxX) / 2;
            const cy = (bounds.minY + bounds.maxY) / 2;
            const rot = structure.rotation ?? 0;
            const cos = Math.cos(rot);
            const sin = Math.sin(rot);
            let dx = 0;
            let dy = 0;
            if (newFlipX !== oldFlipX) {
                const dfx = (newFlipX ? -1 : 1) - (oldFlipX ? -1 : 1);
                dx -= cx * dfx * cos;
                dy -= cx * dfx * sin;
            }
            if (newFlipZ !== oldFlipZ) {
                const dfz = (newFlipZ ? -1 : 1) - (oldFlipZ ? -1 : 1);
                dx += cy * dfz * sin;
                dy -= cy * dfz * cos;
            }
            if (updates.x === undefined) {
                rest.x = (structure.x ?? 0) + dx;
            }
            if (updates.y === undefined) {
                rest.y = (structure.y ?? 0) + dy;
            }
        }

        Object.assign(updated, rest);

        layer.structures[id] = updated;
    },

    copyStructure: (layer: Layer, id: string, offsetX = 500, offsetY = 500): string | null => {
        const structure = layer.structures[id];
        if (!structure) return null;

        const newId = uuid();
        layer.structures[newId] = {
            ...structure,
            id: newId,
            x: structure.x + offsetX,
            y: structure.y + offsetY,
            isLock: false,
        };
        return newId;
    },

    advancedMirrorStructure: (layer: Layer, structureId: string, direction: 'Right' | 'Left' | 'Top' | 'Bottom', distance: number, count: number): string[] => {
        const structure = layer.structures[structureId];
        if (!structure) return [];

        const newIds: string[] = [];
        let currentX = structure.x ?? 0;
        let currentY = structure.y ?? 0;

        const bounds = getStructureLocalBounds(structure);
        const width = bounds.maxX - bounds.minX;
        const depth = bounds.maxY - bounds.minY;
        const rot = structure.rotation || 0;

        let stepXLocal = 0;
        let stepYLocal = 0;

        if (direction === 'Right') {
            stepXLocal = width + distance;
        } else if (direction === 'Left') {
            stepXLocal = -(width + distance);
        } else if (direction === 'Bottom') {
            stepYLocal = depth + distance;
        } else if (direction === 'Top') {
            stepYLocal = -(depth + distance);
        }

        const cos = Math.cos(rot);
        const sin = Math.sin(rot);
        const dx = stepXLocal * cos - stepYLocal * sin;
        const dy = stepXLocal * sin + stepYLocal * cos;

        for (let i = 0; i < count; i++) {
            currentX += dx;
            currentY += dy;

            const newId = uuid();

            layer.structures[newId] = {
                ...structure,
                id: newId,
                x: currentX,
                y: currentY,
                isLock: false,
            };
            newIds.push(newId);
        }
        return newIds;
    },

    defaultStructureMaterialProperty,
};
