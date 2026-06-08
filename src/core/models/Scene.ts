import type { Vertex } from './Vertex';
import type { Line } from './Line';
import type { Area } from './Area';
import type { Item } from './Item';
import type { Hole } from './Hole';
import type { ExternalArea } from './ExternalArea';
import type { Structure } from './Structure';
import type { Group } from './Group';
import type { ProjectTool } from './Tool';
import type { CustomLight } from './CustomLight';

export type { Vertex, Line, Area, Item, Hole, ExternalArea, Structure, CustomLight, Group };
export type { DimensionData, GridLineData, ProjectTool } from './Tool';

export type Units = 'mm' | 'cm' | 'm' | 'ft' | 'in';

//interface name Floor change to  "Layer"
export interface Layer {
    id: string;
    name: string;
    altitude: number;
    order: number;
    opacity: number;
    visible: boolean;
    locked: boolean;
    color: string;
    vertices: Record<string, Vertex>;
    //  lines: Record<string, Line>;
    lines: Record<string, Line>;
    areas: Record<string, Area>;
    items: Record<string, Item>;
    holes: Record<string, Hole>;
    externalAreas: Record<string, ExternalArea>;
    structures: Record<string, Structure>;
    customLights?: Record<string, CustomLight>;
    groups?: Record<string, Group>;
    tool?: ProjectTool;
    isBasement?: boolean;
    basementSourceLayerId?: string;
    basementHeight?: number;
}

export interface Project {
    id: string;
    name: string;
    unit: Units;
    directionangle: number;
    version: string
    selectedLayer: string;
    layers: Record<string, Layer>;
    showAllFloors?: boolean;
}
