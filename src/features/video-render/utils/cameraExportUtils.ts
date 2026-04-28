/**
 * cameraExportUtils.ts
 * Export pipeline for camera animation data.
 * Generates per-frame keyframes for backend 4K video rendering.
 */

import type { Lens, CameraState } from '../types/cameraTypes';
import { getCameraStateAtT } from './cameraPathUtils';
import { EXPORT_SCALE, EXPORT_FPS } from './cameraConstants';
import { Vector3, Matrix4, Euler, Quaternion } from 'three';

export interface VideoAnimationExport {
  video_animation: {
    duration_seconds: number;
    fps: number;
    fov: number;
    keyframes: Array<{
      frame: number;
      position: { x: number; y: number; z: number };
      target: { x: number; y: number; z: number };
      rotation: { x: number; y: number; z: number };
      fov: number;
      unreal_position: { x: number; y: number; z: number };
      unreal_rotation: { roll: number; pitch: number; yaw: number };
      threejs_camera_data?: {
        position: { x: number; y: number; z: number };
        lookAt: { x: number; y: number; z: number };
        quaternion: { x: number; y: number; z: number; w: number };
        euler: { x: number; y: number; z: number };
        fov: number;
      };
    }>;
  };
  threejs_camera: {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number };
    target: { x: number; y: number; z: number };
    unreal_position: { x: number; y: number; z: number };
    unreal_rotation: { pitch: number; yaw: number; roll: number };
    fov: number;
    near: number;
    far: number;
  };
}

function getCameraRotationData(
  pos: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number },
) {
  const m = new Matrix4();
  const eye = new Vector3(pos.x, pos.y, pos.z);
  const tgt = new Vector3(target.x, target.y, target.z);
  const up = new Vector3(0, 1, 0);
  m.lookAt(eye, tgt, up);
  const euler = new Euler().setFromRotationMatrix(m);
  const quaternion = new Quaternion().setFromRotationMatrix(m);
  return { euler, quaternion };
}

function toFixed4(n: number): number {
  return Number(n.toFixed(4));
}

/**
 * Convert camera lens path to backend video animation format with per-frame keyframes
 */
export function convertLensesToVideoAnimation(
  lenses: Lens[],
  currentCameraState: CameraState | null | undefined,
  fps: number = EXPORT_FPS,
  maxDurationSeconds: number = 30,
): VideoAnimationExport {
  const safeCameraState = currentCameraState || (lenses.length > 0 ? getCameraStateAtT(lenses, 0).cameraState : {
    position: { x: 0, y: 1500, z: 0 },
    lookAt: { x: 0, y: 1500, z: -1 },
    fov: 50
  });

  const totalDuration = lenses.reduce((acc, l) => acc + l.duration, 0);
  const durationSeconds = Math.min(totalDuration, maxDurationSeconds);
  const totalFrames = Math.round(durationSeconds * fps);

  const defaultPosition = {
    x: safeCameraState.position.x * EXPORT_SCALE,
    y: safeCameraState.position.y * EXPORT_SCALE,
    z: safeCameraState.position.z * EXPORT_SCALE,
  };
  const defaultLookAt = {
    x: safeCameraState.lookAt.x * EXPORT_SCALE,
    y: safeCameraState.lookAt.y * EXPORT_SCALE,
    z: safeCameraState.lookAt.z * EXPORT_SCALE,
  };

  // Calculate drift direction for cinematic yaw assist
  let driftSign = 0;
  if (lenses.length > 0) {
    try {
      const startState = getCameraStateAtT(lenses, 0).cameraState;
      const endState = getCameraStateAtT(lenses, 1).cameraState;
      if (endState.position.x > startState.position.x) driftSign = -1;
      else if (endState.position.x < startState.position.x) driftSign = 1;
    } catch { /* ignore */ }
  }

  const keyframes = [];

  if (lenses.length > 0) {
    for (let frame = 0; frame <= totalFrames; frame++) {
      const time = frame / fps;
      const normalizedT = totalDuration > 0 ? time / totalDuration : 0;

      let position = defaultPosition;
      let lookAt = defaultLookAt;

      try {
        const { cameraState } = getCameraStateAtT(lenses, normalizedT);
        if (cameraState) {
          position = {
            x: cameraState.position.x * EXPORT_SCALE,
            y: cameraState.position.y * EXPORT_SCALE,
            z: cameraState.position.z * EXPORT_SCALE,
          };
          lookAt = {
            x: cameraState.lookAt.x * EXPORT_SCALE,
            y: cameraState.lookAt.y * EXPORT_SCALE,
            z: cameraState.lookAt.z * EXPORT_SCALE,
          };
        }
      } catch { /* use defaults */ }

      const { euler: rotation, quaternion } = getCameraRotationData(position, lookAt);

      const unrealPos = { x: position.z, y: position.x, z: position.y };

      const dirX = lookAt.x - position.x;
      const dirY = lookAt.y - position.y;
      const dirZ = lookAt.z - position.z;

      const unrealPitch = Math.atan2(-dirY, Math.sqrt(dirX * dirX + dirZ * dirZ)) * (180 / Math.PI);
      let unrealYaw = Math.atan2(dirX, -dirZ) * (180 / Math.PI) - 90;

      // Cinematic drift
      const DRIFT_AMOUNT = 0.5;
      const progress = frame / (totalFrames || 1);
      unrealYaw += progress * DRIFT_AMOUNT * driftSign;

      const currentFov = getCameraStateAtT(lenses, normalizedT).cameraState.fov;

      keyframes.push({
        frame,
        position: { x: toFixed4(position.x), y: toFixed4(position.y), z: toFixed4(position.z) },
        target: { x: toFixed4(lookAt.x), y: toFixed4(lookAt.y), z: toFixed4(lookAt.z) },
        rotation: {
          x: toFixed4(rotation.x + Math.PI / 2),
          y: toFixed4(rotation.z),
          z: toFixed4(rotation.y),
        },
        fov: currentFov,
        unreal_position: { x: toFixed4(unrealPos.y), y: toFixed4(unrealPos.x), z: toFixed4(unrealPos.z) },
        unreal_rotation: {
          roll: toFixed4(unrealPitch),
          pitch: toFixed4(unrealYaw),
          yaw: 0.0,
        },
        threejs_camera_data: {
          position: { x: toFixed4(position.x), y: toFixed4(position.y), z: toFixed4(position.z) },
          lookAt: { x: toFixed4(lookAt.x), y: toFixed4(lookAt.y), z: toFixed4(lookAt.z) },
          quaternion: { x: toFixed4(quaternion.x), y: toFixed4(quaternion.y), z: toFixed4(quaternion.z), w: toFixed4(quaternion.w) },
          euler: { x: toFixed4(rotation.x), y: toFixed4(rotation.y), z: toFixed4(rotation.z) },
          fov: currentFov,
        },
      });
    }
  } else {
    const { euler: rotation, quaternion } = getCameraRotationData(defaultPosition, defaultLookAt);
    keyframes.push({
      frame: 0,
      position: { x: toFixed4(defaultPosition.x), y: toFixed4(defaultPosition.y), z: toFixed4(defaultPosition.z) },
      target: { x: toFixed4(defaultLookAt.x), y: toFixed4(defaultLookAt.y), z: toFixed4(defaultLookAt.z) },
      rotation: { x: toFixed4(rotation.x + Math.PI / 2), y: toFixed4(rotation.z), z: toFixed4(rotation.y) },
      fov: safeCameraState.fov,
      unreal_position: { x: toFixed4(defaultPosition.x), y: toFixed4(defaultPosition.z), z: toFixed4(defaultPosition.y) },
      unreal_rotation: { roll: 0, pitch: 0, yaw: 0 },
      threejs_camera_data: {
        position: { x: toFixed4(defaultPosition.x), y: toFixed4(defaultPosition.y), z: toFixed4(defaultPosition.z) },
        lookAt: { x: toFixed4(defaultLookAt.x), y: toFixed4(defaultLookAt.y), z: toFixed4(defaultLookAt.z) },
        quaternion: { x: toFixed4(quaternion.x), y: toFixed4(quaternion.y), z: toFixed4(quaternion.z), w: toFixed4(quaternion.w) },
        euler: { x: toFixed4(rotation.x), y: toFixed4(rotation.y), z: toFixed4(rotation.z) },
        fov: safeCameraState.fov,
      },
    });
  }

  // Current camera state for threejs_camera section
  const posM = {
    x: safeCameraState.position.x * EXPORT_SCALE,
    y: safeCameraState.position.y * EXPORT_SCALE,
    z: safeCameraState.position.z * EXPORT_SCALE,
  };
  const lookAtM = {
    x: safeCameraState.lookAt.x * EXPORT_SCALE,
    y: safeCameraState.lookAt.y * EXPORT_SCALE,
    z: safeCameraState.lookAt.z * EXPORT_SCALE,
  };
  const { euler: camRotation } = getCameraRotationData(posM, lookAtM);

  const dX = lookAtM.x - posM.x;
  const dY = lookAtM.y - posM.y;
  const dZ = lookAtM.z - posM.z;

  return {
    video_animation: {
      duration_seconds: durationSeconds,
      fps,
      fov: safeCameraState.fov,
      keyframes,
    },
    threejs_camera: {
      position: { x: toFixed4(posM.x), y: toFixed4(posM.y), z: toFixed4(posM.z) },
      rotation: { x: toFixed4(camRotation.x + Math.PI / 2), y: toFixed4(camRotation.z), z: toFixed4(camRotation.y) },
      target: { x: toFixed4(lookAtM.x), y: toFixed4(lookAtM.y), z: toFixed4(lookAtM.z) },
      unreal_position: { x: toFixed4(posM.z), y: toFixed4(posM.x), z: toFixed4(posM.y) },
      unreal_rotation: {
        pitch: toFixed4(Math.atan2(-dY, Math.sqrt(dX * dX + dZ * dZ)) * (180 / Math.PI)),
        yaw: toFixed4(Math.atan2(dX, -dZ) * (180 / Math.PI)),
        roll: 0.0,
      },
      fov: safeCameraState.fov,
      near: 0.1,
      far: 450,
    },
  };
}

/**
 * Create complete export data payload for backend
 */
export function createCompleteExportData(
  lenses: Lens[],
  currentCameraState: CameraState | null | undefined,
  lightingMode: 'day' | 'night',
  floorPlanData?: any,
  lightingSettings?: any,
): any {
  const videoAnimation = convertLensesToVideoAnimation(lenses, currentCameraState);

  return {
    ...videoAnimation,
    units: 'cm',
    coordinate_system: 'threejs_rh_y_up',
    target_coordinate_system: 'unreal_lh_z_up',
    // Full lighting settings object (mirrors image render `_lightingSettings`)
    _lightingSettings: lightingSettings ?? {},
    // Top-level lighting fields (aligned with existing project backend contract)
    ambient_light: {
      intensity: lightingMode === 'night' ? 0.1 : 0.5,
    },
    directional_light: {
      intensity: lightingSettings.directional ?? 3.0,
      position: lightingSettings.directionalPosition ?? { x: 0, y: 100, z: 0 },
      color: lightingSettings.directionalColor ?? { r: 1, g: 1, b: 1 },
      target: lightingSettings.directionalTarget ?? { x: 0, y: 0, z: 0 },
      cast_shadow: lightingSettings.directionalCastShadow ?? true,
      shadow_map_size: lightingSettings.directionalShadowMapSize ?? 1024,
      shadow_bias: lightingSettings.directionalShadowBias ?? -0.0001
    },
    day_render: lightingMode === 'day',
    night_render: lightingMode === 'night',
    aspect_ratio: '16:9',
    render_quality: '4k',
    timestamp: Date.now(),
    floor_plan_data: floorPlanData,
  };
}
