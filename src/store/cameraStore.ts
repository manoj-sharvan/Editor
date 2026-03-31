import { create } from 'zustand';

interface CameraState {
    position: [number, number, number];
    target: [number, number, number];
    fov: number;
    rotationY: number; // yaw
    isTracking: boolean; // avoid feedback loops
    setCameraState: (pos: [number, number, number], target: [number, number, number], fov?: number, rotationY?: number) => void;
    setCameraRotation: (rotationY: number) => void;
    setIsTracking: (tracking: boolean) => void;
}

export const useCameraStore = create<CameraState>((set) => ({
    // metres — matches the render worker's hardcoded initial camera position.
    // StatusBar and CameraOverlay2D multiply by 1000 when displaying as mm.
    position: [7, 5, 7],
    target: [0, 0, 0],
    fov: 50,
    rotationY: 0,
    isTracking: false,
    setCameraState: (position: [number, number, number], target: [number, number, number], fov?: number, rotationY?: number) => set(() => ({ 
        position, 
        target, 
        ...(fov !== undefined ? { fov } : {}),
        ...(rotationY !== undefined ? { rotationY } : {})
    })),
    setCameraRotation: (rotationY) => set({ rotationY }),
    setIsTracking: (isTracking) => set({ isTracking })
}));
