import { useEffect, useRef } from 'react';
import { useSceneStore } from '../store/sceneStore';

export const useAutoAreaDetection = () => {
    const recomputeAreas = useSceneStore((s) => s.recomputeAreas);
    const activeLayerId = useSceneStore((s) => s.activeLayer.id);
    const wallsCount = useSceneStore((s) => Object.keys(s.activeLayer.lines).length);
    const verticesCount = useSceneStore((s) => Object.keys(s.activeLayer.vertices).length);

    const lastCounts = useRef({ w: 0, v: 0 });

    useEffect(() => {
        lastCounts.current = { w: -1, v: -1 };
    }, [activeLayerId]);

    useEffect(() => {
        if (wallsCount === lastCounts.current.w && verticesCount === lastCounts.current.v) return;

        const timer = setTimeout(() => {
            recomputeAreas();
            lastCounts.current = { w: wallsCount, v: verticesCount };
        }, 200);

        return () => clearTimeout(timer);
    }, [wallsCount, verticesCount, recomputeAreas]);
};
