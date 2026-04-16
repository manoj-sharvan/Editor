/**
 * Blender Camera Converter Utility
 * Converts Three.js camera data to Blender-compatible format
 */

import * as THREE from 'three';

export interface ThreeJSCameraData {
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  fov?: number;
  near?: number;
  far?: number;
}

export interface BlenderCameraData {
  location: [number, number, number];
  rotation_euler: [number, number, number];
  rotation_mode: 'XYZ';
  type: 'PERSP';
  lens_unit: 'FOV';
  lens: number;
  clip_start: number;
  clip_end: number;
  sensor_width: number;
  sensor_height: number;
  sensor_fit: 'AUTO';
  shift_x: number;
  shift_y: number;
}

export interface BlenderCameraTarget {
  location: [number, number, number];
  rotation_euler: [number, number, number];
  rotation_mode: 'XYZ';
  type: 'EMPTY';
  empty_display_type: 'PLAIN_AXES';
  empty_display_size: number;
}

/**
 * Convert Three.js camera data to Blender format
 * Handles coordinate system conversion (Y-up to Z-up)
 */
export class BlenderCameraConverter {
  /**
   * Convert Three.js position to Blender location
   * Three.js: Y-up, Blender: Z-up
   */
  static convertPosition(threePos: { x: number; y: number; z: number }): [number, number, number] {
    return [
      threePos.x,  // X stays the same
      -threePos.z, // Z becomes -Y in Blender
      threePos.y   // Y becomes Z in Blender
    ];
  }

  /**
   * Convert Three.js rotation to Blender rotation
   * Handles coordinate system conversion
   */
  static convertRotation(threeRot: { x: number; y: number; z: number }): [number, number, number] {
    // Convert from Three.js rotation to Blender rotation
    // This is a simplified conversion - you may need to adjust based on your specific setup
    return [
      threeRot.x,  // X rotation
      threeRot.y,  // Y rotation  
      threeRot.z   // Z rotation
    ];
  }

  /**
   * Calculate camera rotation to look at target
   * This is more reliable than using stored rotation values
   */
  static calculateLookAtRotation(
    cameraPos: { x: number; y: number; z: number },
    targetPos: { x: number; y: number; z: number }
  ): [number, number, number] {
    // Convert to Blender coordinates
    const camPos = this.convertPosition(cameraPos);
    const targetPosBlender = this.convertPosition(targetPos);
    
    // Calculate direction vector
    const direction = new THREE.Vector3(
      targetPosBlender[0] - camPos[0],
      targetPosBlender[1] - camPos[1],
      targetPosBlender[2] - camPos[2]
    ).normalize();
    
    // Calculate rotation angles
    const rotationX = Math.atan2(-direction.y, Math.sqrt(direction.x * direction.x + direction.z * direction.z));
    const rotationY = 0; // Y rotation is typically 0 for look-at
    const rotationZ = Math.atan2(direction.x, direction.z);
    
    return [rotationX, rotationY, rotationZ];
  }

  /**
   * Convert Three.js camera to Blender camera data
   */
  static convertCamera(threeCamera: ThreeJSCameraData): BlenderCameraData {
    const position = this.convertPosition(threeCamera.position);
    const rotation = this.calculateLookAtRotation(threeCamera.position, threeCamera.target);
    
    return {
      location: position,
      rotation_euler: rotation,
      rotation_mode: 'XYZ',
      type: 'PERSP',
      lens_unit: 'FOV',
      lens: threeCamera.fov || 50, // Default FOV
      clip_start: threeCamera.near || 0.1,
      clip_end: threeCamera.far || 1000,
      sensor_width: 32, // Default sensor width
      sensor_height: 18, // Default sensor height  
      sensor_fit: 'AUTO',
      shift_x: 0,
      shift_y: 0
    };
  }

  /**
   * Create Blender camera target (Empty object)
   */
  static createCameraTarget(targetPos: { x: number; y: number; z: number }): BlenderCameraTarget {
    const position = this.convertPosition(targetPos);
    
    return {
      location: position,
      rotation_euler: [0, 0, 0],
      rotation_mode: 'XYZ',
      type: 'EMPTY',
      empty_display_type: 'PLAIN_AXES',
      empty_display_size: 1
    };
  }

  /**
   * Generate Blender Python script to set up camera
   */
  static generateBlenderScript(threeCamera: ThreeJSCameraData): string {
    const cameraData = this.convertCamera(threeCamera);
    const targetData = this.createCameraTarget(threeCamera.target);
    
    return `
import bpy
import bmesh
from mathutils import Vector, Euler

# Clear existing camera and target
if "Camera" in bpy.data.objects:
    bpy.data.objects.remove(bpy.data.objects["Camera"], do_unlink=True)
if "CameraTarget" in bpy.data.objects:
    bpy.data.objects.remove(bpy.data.objects["CameraTarget"], do_unlink=True)

# Create camera
bpy.ops.object.camera_add()
camera = bpy.context.object
camera.name = "Camera"

# Set camera properties
camera.location = (${cameraData.location[0]}, ${cameraData.location[1]}, ${cameraData.location[2]})
camera.rotation_euler = (${cameraData.rotation_euler[0]}, ${cameraData.rotation_euler[1]}, ${cameraData.rotation_euler[2]})
camera.rotation_mode = '${cameraData.rotation_mode}'
camera.data.type = '${cameraData.type}'
camera.data.lens_unit = '${cameraData.lens_unit}'
camera.data.lens = ${cameraData.lens}
camera.data.clip_start = ${cameraData.clip_start}
camera.data.clip_end = ${cameraData.clip_end}
camera.data.sensor_width = ${cameraData.sensor_width}
camera.data.sensor_height = ${cameraData.sensor_height}
camera.data.sensor_fit = '${cameraData.sensor_fit}'
camera.data.shift_x = ${cameraData.shift_x}
camera.data.shift_y = ${cameraData.shift_y}

# Create camera target (Empty object)
bpy.ops.object.empty_add(type='PLAIN_AXES')
target = bpy.context.object
target.name = "CameraTarget"
target.location = (${targetData.location[0]}, ${targetData.location[1]}, ${targetData.location[2]})
target.rotation_euler = (${targetData.rotation_euler[0]}, ${targetData.rotation_euler[1]}, ${targetData.rotation_euler[2]})
target.empty_display_size = ${targetData.empty_display_size}

# Set camera to track target
camera.constraints.new(type='TRACK_TO')
camera.constraints["Track To"].target = target
camera.constraints["Track To"].track_axis = 'TRACK_NEGATIVE_Z'
camera.constraints["Track To"].up_axis = 'UP_Y'

# Set camera as active camera
bpy.context.scene.camera = camera

print("Camera setup complete!")
print(f"Camera location: {camera.location}")
print(f"Camera rotation: {camera.rotation_euler}")
print(f"Target location: {target.location}")
print(f"Camera FOV: {camera.data.lens}")
`;
  }

  /**
   * Debug function to compare camera data
   */
  static debugCameraData(_threeCamera: ThreeJSCameraData): void {
    // const blenderCamera = this.convertCamera(threeCamera);
    // const blenderTarget = this.createCameraTarget(threeCamera.target);
    
    // console.log('=== CAMERA CONVERSION DEBUG ===');
    // console.log('Three.js Camera Data:');
    // console.log('  Position:', threeCamera.position);
    // console.log('  Rotation:', threeCamera.rotation);
    // console.log('  Target:', threeCamera.target);
    // console.log('  FOV:', threeCamera.fov);
    
    // console.log('\nBlender Camera Data:');
    // console.log('  Location:', blenderCamera.location);
    // console.log('  Rotation:', blenderCamera.rotation_euler);
    // console.log('  Lens (FOV):', blenderCamera.lens);
    // console.log('  Clip Start:', blenderCamera.clip_start);
    // console.log('  Clip End:', blenderCamera.clip_end);
    
    // console.log('\nBlender Target Data:');
    // console.log('  Location:', blenderTarget.location);
    
    // console.log('\nCoordinate System Conversion:');
    // console.log('  Three.js (Y-up) -> Blender (Z-up)');
    // console.log('  X: unchanged');
    // console.log('  Y -> Z');
    // console.log('  Z -> -Y');
  }
}

export default BlenderCameraConverter;

