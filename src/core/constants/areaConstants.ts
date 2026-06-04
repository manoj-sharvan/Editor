export const WALL_MATERIAL_OPTIONS = [
    { value: 'solid_hatch', label: 'Solid Hatch' },
    { value: 'brickwork', label: 'Brickwork' },
    { value: 'pcc', label: 'PCC' },
    { value: 'rcc', label: 'RCC' },
    { value: 'gravel', label: 'Gravel' },
    { value: 'glass', label: 'Glass' },
    { value: 'stone', label: 'Stone' },
    { value: 'insulation', label: 'Insulation' },
    { value: 'rigid_insulation', label: 'Rigid Insulation' },
    { value: 'wood', label: 'Wood' },
    { value: 'ply_engineered_wood', label: 'Ply / Engineered Wood' },
    { value: 'sand', label: 'Sand' }
] as const;

export const MATERIAL_OPTIONS = [
    { value: 'solid_hatch', label: 'Solid Hatch' },
    { value: 'brickwork', label: 'Brickwork' },
    { value: 'pcc', label: 'PCC' },
    { value: 'rcc', label: 'RCC' },
    { value: 'gravel', label: 'Gravel' },
    { value: 'earth', label: 'Earth' },
    { value: 'glass', label: 'Glass' },
    { value: 'stone', label: 'Stone' },
    { value: 'insulation', label: 'Insulation' },
    { value: 'rigid_insulation', label: 'Rigid Insulation' },
    { value: 'wood', label: 'Wood' },
    { value: 'ply_engineered_wood', label: 'Ply / Engineered Wood' },
    { value: 'sand', label: 'Sand' }
] as const;

export type MaterialType = typeof WALL_MATERIAL_OPTIONS[number]['value'] | typeof MATERIAL_OPTIONS[number]['value'];


