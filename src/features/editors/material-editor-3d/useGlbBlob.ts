/**
 * React hook that fetches a GLB blob URL with IndexedDB caching.
 *
 * Uses fetchBlobUrl (same pattern as the existing project):
 *   1. Check IndexedDB cache (instant on repeat opens)
 *   2. Fetch from network if cache miss
 *   3. Store in IndexedDB for next time
 *   4. Return blob: URL for useGLTF
 *
 * Returns { blobUrl, loading, error }.
 */
import { useState, useEffect } from 'react';
import { fetchBlobUrl } from '../../../core/utils/fetchBlobUrl';

interface UseGlbBlobResult {
    blobUrl: string | null;
    loading: boolean;
    error: string | null;
}

export function useGlbBlob(rawGlbUrl: string | null | undefined): UseGlbBlobResult {
    const [blobUrl, setBlobUrl] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!rawGlbUrl) {
            setBlobUrl(null);
            setLoading(false);
            setError(null);
            return;
        }

        // Already a blob/data URL — use as-is
        if (rawGlbUrl.startsWith('blob:') || rawGlbUrl.startsWith('data:')) {
            setBlobUrl(rawGlbUrl);
            setLoading(false);
            setError(null);
            return;
        }

        let cancelled = false;
        setBlobUrl(null);
        setLoading(true);
        setError(null);

        fetchBlobUrl(rawGlbUrl)
            .then((url) => {
                if (!cancelled) {
                    setBlobUrl(url);
                    setLoading(false);
                }
            })
            .catch((err) => {
                console.error('[useGlbBlob] Failed to load GLB:', err);
                if (!cancelled) {
                    setError(err.message ?? 'Failed to load 3D model');
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [rawGlbUrl]);

    return { blobUrl, loading, error };
}
