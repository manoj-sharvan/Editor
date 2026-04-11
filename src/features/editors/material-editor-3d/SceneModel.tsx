import React, { useState, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { useMasterMaterials, type MasterMaterialsMap } from './useMasterMaterials';
import { useApplyOverrides } from './useApplyOverrides';
import type { MaterialOverridesMap } from './useApplyOverrides';

/* ── Module-level GLTFLoader + DRACOLoader + cache ───────────────────── */
// Mirrors the existing project's AssetManager: load GLB with GLTFLoader,
// cache the parsed scene, never use useGLTF (which suspends and breaks
// under React StrictMode's double-mount).

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
dracoLoader.setDecoderConfig({ type: 'js' });
dracoLoader.preload();

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);
const gltfCache = new Map<string, THREE.Group>();
const gltfLoadingPromises = new Map<string, Promise<THREE.Group>>();

/**
 * Load and parse a GLB from a blob: URL. Caches the result.
 * Expects a blob: URL from fetchBlobUrl — local, no CORS, no auth.
 * Exported so preloadGlb.ts can warm the cache on hover.
 */
export function loadGltfScene(blobUrl: string): Promise<THREE.Group> {
    const cached = gltfCache.get(blobUrl);
    if (cached) return Promise.resolve(cached);

    const existing = gltfLoadingPromises.get(blobUrl);
    if (existing) return existing;

    const promise = new Promise<THREE.Group>((resolve, reject) => {
        gltfLoader.load(
            blobUrl,
            (gltf) => {
                gltfCache.set(blobUrl, gltf.scene);
                gltfLoadingPromises.delete(blobUrl);
                resolve(gltf.scene);
            },
            undefined,
            (err) => {
                gltfLoadingPromises.delete(blobUrl);
                reject(err);
            },
        );
    });

    gltfLoadingPromises.set(blobUrl, promise);
    return promise;
}

/* ── Component ─────────────────────────────────────────────────────────── */

interface SceneModelProps {
    url: string;
    overrides: MaterialOverridesMap;
    targetSize?: [number, number, number];
    onMasterMaterials?: (materials: MasterMaterialsMap | null) => void;
}

/**
 * R3F component that loads and renders a GLB model.
 *
 * Uses GLTFLoader directly (not useGLTF) to avoid Suspense inside the
 * Canvas, which breaks under React StrictMode. Expects a blob: URL
 * (from fetchBlobUrl) — local fetch, no CORS.
 */
export const SceneModel: React.FC<SceneModelProps> = ({ url, overrides, onMasterMaterials }) => {
    const { invalidate } = useThree();
    const [scene, setScene] = useState<THREE.Group | null>(() => gltfCache.get(url) ?? null);
    const [scale, setScale] = useState<[number, number, number]>([1, 1, 1]);
    const onMasterMaterialsRef = useRef(onMasterMaterials);
    onMasterMaterialsRef.current = onMasterMaterials;

    // Load GLB via GLTFLoader (no Suspense)
    useEffect(() => {
        // If already in cache, set immediately
        const cached = gltfCache.get(url);
        if (cached) {
            setScene(cached);
            invalidate();
            return;
        }

        let cancelled = false;

        loadGltfScene(url)
            .then((loadedScene) => {
                if (!cancelled) {
                    setScene(loadedScene);
                    invalidate(); // Force R3F to render immediately with the new scene
                }
            })
            .catch((err) => {
                console.error('[SceneModel] Failed to load GLB:', err);
            });

        return () => { cancelled = true; };
    }, [url, invalidate]);

    // Extract master materials from the parsed scene
    const masterMaterials = useMasterMaterials(scene);

    // Notify parent when master materials are extracted.
    // flushSync is required because SceneModel lives inside R3F's Canvas,
    // which uses a separate React reconciler. Without it, the state update
    // (setMasterForPanel in the DOM tree) gets enqueued but never flushed —
    // it only appears once an external DOM event (like a resize from opening
    // dev tools) forces the DOM reconciler to process pending updates.
    useEffect(() => {
        if (onMasterMaterialsRef.current) {
            flushSync(() => {
                onMasterMaterialsRef.current!(masterMaterials);
            });
        }
    }, [masterMaterials]);

    // Compute uniform scale to fit model in viewport
    useEffect(() => {
        if (!scene) return;

        const box = new THREE.Box3().setFromObject(scene);
        const size = box.getSize(new THREE.Vector3());

        if (size.x > 0 && size.y > 0 && size.z > 0) {
            const maxDim = Math.max(size.x, size.y, size.z);
            const uniformScale = 2.0 / maxDim;
            setScale([uniformScale, uniformScale, uniformScale]);
        } else {
            setScale([1, 1, 1]);
        }

        invalidate();
    }, [scene, invalidate]);

    // Apply overrides
    useApplyOverrides(scene, masterMaterials, overrides);

    // Force re-render when overrides change
    useEffect(() => {
        if (scene && masterMaterials) {
            scene.traverse((child: THREE.Object3D) => {
                const mesh = child as THREE.Mesh;
                if (mesh.isMesh && mesh.material) {
                    (mesh.material as THREE.Material).needsUpdate = true;
                }
            });
            invalidate();
        }
    }, [overrides, scene, masterMaterials, invalidate]);

    if (!scene) return null;

    return <primitive object={scene} scale={scale} />;
};
