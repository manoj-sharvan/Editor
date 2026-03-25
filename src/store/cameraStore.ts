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
    position: [0, 5000, 5000],
    target: [0, 0, 0],
    fov: 60,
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
