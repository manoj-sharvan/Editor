import type { BaseElement } from './BaseElement';

export interface GroupChild {
    id: string;
    type: 'item' | 'structure';
    /** Offset from group origin at time of grouping */
    offsetX: number;
    offsetY: number;
    /** Original rotation at time of grouping */
    originalRotation: number;
}

export interface Group extends BaseElement {
    /** Group center (average of children positions) */
    x: number;
    y: number;
    altitude?: number;
    /** Group rotation in radians */
    rotation: number;
    scaleX: number;
    scaleY: number;
    children: GroupChild[];
    /** AABB bounding box relative to group origin */
    boundingBox: {
        minX: number; minY: number;
        maxX: number; maxY: number;
    };
    isLock?: boolean;
    /** If true, ungrouping is restricted (predefined model set) */
    isPredefined?: boolean;
}
