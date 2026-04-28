/**
 * Shared types for all material/texture editors (Wall, Floor, Ceiling, Material).
 * Designed for reuse — every editor maps textures onto surfaces.
 */

export interface TextureCategory {
    textureCategory_Id: number;
    textureCategoryName: string;
    categoryDescription?: string;
    displayOrder: number;
    thumbnailIcon?: string;
    isActive: boolean;
}

export interface TextureLibraryItem {
    textureLibrary_Id: number;
    textureLibraryName: string;
    textureCategoryId: number;
    thumbnailIcon?: string;
    high_Resolution_Url?: string[];
    low_Resolution_Url?: string[];
    scale?: number;
    brightness?: number;
    finishType?: string;
    tags?: string;
    accessType?: string;
    isActive: boolean;
    is_Asset_Texture?: boolean;
}

/** Side of a wall surface */
export type WallSide = 'inner' | 'outer';

/** Editor mode — wall, floor, ceiling, or external_area */
export type EditorMode = 'wall' | 'floor' | 'ceiling' | 'external_area';

/** Tab type for texture vs colour selection */
export type TextureTab = 'textures' | 'color';
