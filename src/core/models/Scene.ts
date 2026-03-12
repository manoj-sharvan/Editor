import type { Vertex } from './Vertex';
import type { Wall } from './Wall';
import type { Area } from './Area';
import type { Item } from './Item';
import type { Hole } from './Hole';

export type { Vertex, Wall, Area, Item, Hole };

export type Units = 'mm' | 'cm' | 'm' | 'ft' | 'in';

export interface Scene {
    id: string;
    name: string;
    units: Units;
    vertices: Record<string, Vertex>;
    walls: Record<string, Wall>;
    areas: Record<string, Area>;
    items: Record<string, Item>;
    holes: Record<string, Hole>;
}

export interface Floor {
    id: string;
    name: string;
    elevation: number;
    visible: boolean;
    locked: boolean;
    color: string;
    vertices: Record<string, Vertex>;
    walls: Record<string, Wall>;
    areas: Record<string, Area>;
    items: Record<string, Item>;
    holes: Record<string, Hole>;
}

export interface Project {
    id: string;
    name: string;
    units: Units;
    activeFloorId: string;
    floors: Record<string, Floor>;
}
