import { getFullImageUrl } from '../../../core/utils/imageUtils';
import { fetchBlobUrl } from '../../../core/utils/fetchBlobUrl';
import { loadGltfScene } from './SceneModel';

/**
 * Preload a GLB file into the shared caches so the 3D editor opens instantly.
 * Call this on hover/mouseenter of the "Material Editor" button.
 *
 * Flow: fetchBlobUrl (IndexedDB + network → blob: URL)
 *     → loadGltfScene (GLTFLoader parse → gltfCache)
 *
 * Uses the same caches as SceneModel, so when the editor opens,
 * the parsed GLTF is already available — no loading delay.
 */
export function preloadGlb(rawGlbUrl: string | null | undefined): void {
    if (!rawGlbUrl) return;
    const fullUrl = getFullImageUrl(rawGlbUrl);
    if (!fullUrl || fullUrl.includes('placeholder')) return;

    // Fetch blob URL (cached in IndexedDB), then parse into GLTFLoader cache
    fetchBlobUrl(rawGlbUrl)
        .then((blobUrl) => loadGltfScene(blobUrl))
        .catch(() => {
            // Silently ignore preload failures — the editor will retry on open
        });
}
