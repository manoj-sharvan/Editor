import { useSceneStore } from '../store/sceneStore';

export const useScene = () => {
    const activeLayer = useSceneStore((s) => s.activeLayer);
    const project = useSceneStore((s) => s.project);

    return {
        activeLayer,
        project,
        lines: activeLayer.lines,
        vertices: activeLayer.vertices,
        areas: activeLayer.areas,
        items: activeLayer.items,
    };
};
