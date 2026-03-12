import { useSceneStore } from '../store/sceneStore';

export const useScene = () => {
    const activeFloor = useSceneStore((s) => s.activeFloor);
    const project = useSceneStore((s) => s.project);

    return {
        activeFloor,
        project,
        walls: activeFloor.walls,
        vertices: activeFloor.vertices,
        areas: activeFloor.areas,
        items: activeFloor.items,
    };
};
