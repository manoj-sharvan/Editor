export interface DimensionData {
    id: string;
    p1: { x: number; y: number };
    p2: { x: number; y: number };
    offset: number;
    dimensionType: 'linear' | 'aligned';
}

export interface GridLineData {
    id: string;
    origin: { x: number; y: number };
    angle: number;
    locked: boolean;
    visible: boolean;
}

export interface ProjectTool {
    Dimension: Record<string, DimensionData>;
    GridLine: Record<string, GridLineData>;
}
