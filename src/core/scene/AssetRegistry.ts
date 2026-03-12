export type AssetDefinition = {
    id: string;              // stable ID
    name: string;
    glbSource: string;       // blob / CDN / local
    preview?: string;
    defaultSize: { w: number; d: number; h: number };
};

export const AssetRegistry: Record<string, AssetDefinition> = {
    chair_01: {
        id: 'chair_01',
        name: 'Modern Chair',
        glbSource: 'src/1068091.glb',
        defaultSize: { w: 1500, d: 1500, h: 1500 }
    },
    table_01: {
        id: 'table_01',
        name: 'Dining Table',
        glbSource: 'src/1082680.glb',
        defaultSize: { w: 1200, d: 800, h: 750 }
    },
    sofa_01: {
        id: 'sofa_01',
        name: 'Comfort Sofa',
        glbSource: 'src/2559498.glb',
        defaultSize: { w: 2100, d: 900, h: 850 }
    }
};
