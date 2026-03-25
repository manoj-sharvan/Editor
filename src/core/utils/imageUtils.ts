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
        urlStr = `${base}${relUrl}`;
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
