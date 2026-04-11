/**
 * Utility function to construct a full Azure Blob Storage URL.
 * Safely parses the URL and prevents appending redundant SAS tokens
 * if the API has already provided them.
 */
export function getFullImageUrl(thumbnailPath?: string): string {
    if (!thumbnailPath) return 'https://via.placeholder.com/200?text=No+Image';
    if (thumbnailPath.startsWith('blob:') || thumbnailPath.startsWith('data:')) return thumbnailPath;
    
    // Safety check for Vite worker & main thread context
    const apiKeyRaw = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BLOB_KEY) || '';
    const apiKey = apiKeyRaw.startsWith('?') ? apiKeyRaw.substring(1) : apiKeyRaw;

    let urlStr = thumbnailPath;
    if (!thumbnailPath.startsWith('http')) {
        const basePath = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BLOB_BASE_URL) || 'https://zrealtystoragedev.blob.core.windows.net/';
        const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
        const relUrl = thumbnailPath.startsWith('/') ? thumbnailPath.substring(1) : thumbnailPath;
        // Encode each path segment to handle spaces/special chars in filenames
        // (e.g. "Pantry Rack.svg" → "Pantry%20Rack.svg"). decodeURIComponent
        // first prevents double-encoding already-encoded segments.
        const encodedRelUrl = relUrl
            .split('/')
            .map(seg => encodeURIComponent(decodeURIComponent(seg)))
            .join('/');
        urlStr = `${base}${encodedRelUrl}`;
    }

    try {
        const urlObj = new URL(urlStr);
        // If the URL already contains a signature or token, do not append the local key
        if (urlObj.searchParams.has('sig') || urlObj.searchParams.has('sv')) return urlStr;
        
        if (apiKey) {
            const separator = urlStr.includes('?') ? '&' : '?';
            return `${urlStr}${separator}${apiKey}`;
        }
        return urlStr;
    } catch {
        return urlStr;
    }
}

/* ── Texture-type helpers (matches existing project's assetManager pattern) ── */

type TextureType = 'base' | 'normal' | 'roughness' | 'metallic' | 'unknown';

function getTextureType(url: string): TextureType {
    const lower = url.toLowerCase();
    if (/base|basecolor|diffuse|albedo|diff|color/.test(lower)) return 'base';
    if (/normal|bump/.test(lower)) return 'normal';
    if (/roughness|rough/.test(lower)) return 'roughness';
    if (/metallic|metal/.test(lower)) return 'metallic';
    return 'unknown';
}

function parseTextures(data: any): string[] | null {
    if (Array.isArray(data)) return data;
    if (typeof data === 'string') {
        try { const parsed = JSON.parse(data); return Array.isArray(parsed) ? parsed : null; }
        catch { return null; }
    }
    return null;
}

export function getBaseTexture(textureData: any): string | null {
    const textures = parseTextures(textureData);
    return textures?.find(t => getTextureType(t) === 'base') ?? null;
}

export function getNormalTexture(textureData: any): string | null {
    const textures = parseTextures(textureData);
    return textures?.find(t => getTextureType(t) === 'normal') ?? null;
}

export function getRoughnessTexture(textureData: any): string | null {
    const textures = parseTextures(textureData);
    return textures?.find(t => getTextureType(t) === 'roughness') ?? null;
}

export function getMetallicTexture(textureData: any): string | null {
    const textures = parseTextures(textureData);
    return textures?.find(t => getTextureType(t) === 'metallic') ?? null;
}
