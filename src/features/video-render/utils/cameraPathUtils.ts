/**
 * cameraPathUtils.ts
 * Core interpolation math for camera path animation.
 * Ported from existing 3D editor, adapted for updated_Editor.
 */

import type {
  Lens,
  Point2D,
  Point3D,
  CameraInterpolationResult,
  StraightLens,
  CurvedLens,
  VerticalLens,
} from '../types/cameraTypes';
import { EYE_HEIGHT, CANVAS_TO_WORLD_SCALE } from './cameraConstants';

const WORLD_Y_UP_OFFSET = EYE_HEIGHT;

// ============================================================================
// COORDINATE CONVERSION
// ============================================================================

export function convert2DTo3D(
  point2D: Point2D,
  lens?: Lens,
  localT?: number,
): Point3D {
  let height = WORLD_Y_UP_OFFSET;

  if (localT !== undefined) {
    if (lens?.type === 'VERTICAL') {
      const v = lens as VerticalLens;
      height = v.path.startHeight + (v.path.endHeight - v.path.startHeight) * localT;
    } else if (lens?.type === 'STRAIGHT') {
      const s = lens as StraightLens;
      height = s.startHeight + (s.endHeight - s.startHeight) * localT;
    } else if (lens?.type === 'CURVED') {
      const c = lens as CurvedLens;
      height = c.startHeight + (c.endHeight - c.startHeight) * localT;
    }
  }

  return {
    x: point2D.x * CANVAS_TO_WORLD_SCALE,
    y: height,
    z: point2D.y * CANVAS_TO_WORLD_SCALE,
  };
}

// ============================================================================
// BEZIER CURVE MATHEMATICS
// ============================================================================

export function quadraticBezier(p0: Point2D, p1: Point2D, p2: Point2D, t: number): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * p0.x + 2 * mt * t * p1.x + t2 * p2.x,
    y: mt2 * p0.y + 2 * mt * t * p1.y + t2 * p2.y,
  };
}

export function calculateBezierLength(p0: Point2D, p1: Point2D, p2: Point2D, samples = 20): number {
  let length = 0;
  let prevPoint = p0;
  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const currPoint = quadraticBezier(p0, p1, p2, t);
    const dx = currPoint.x - prevPoint.x;
    const dy = currPoint.y - prevPoint.y;
    length += Math.sqrt(dx * dx + dy * dy);
    prevPoint = currPoint;
  }
  return length;
}

export function quadraticBezierTangent(p0: Point2D, p1: Point2D, p2: Point2D, t: number): Point2D {
  const mt = 1 - t;
  const dx = 2 * mt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * mt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  const length = Math.sqrt(dx * dx + dy * dy);
  if (length === 0) return { x: 0, y: 0 };
  return { x: dx / length, y: dy / length };
}

// ============================================================================
// LINEAR INTERPOLATION
// ============================================================================

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpPoint(p0: Point2D, p1: Point2D, t: number): Point2D {
  return { x: lerp(p0.x, p1.x, t), y: lerp(p0.y, p1.y, t) };
}

// ============================================================================
// CAMERA LOOKAT CALCULATION
// ============================================================================

export function calculateCameraLookAt(position: Point3D, lens: Lens, localT: number): Point3D {
  const LOOK_AHEAD = 3.0;

  if (lens.type === 'STRAIGHT') {
    const s = lens as StraightLens;
    const mode = s.lookAtMode || 'DIRECTION_OF_MOTION';

    if ((mode === 'FIXED_POINT' || mode === 'CUSTOM') && s.customLookAt) {
      return {
        x: s.customLookAt.x * CANVAS_TO_WORLD_SCALE,
        y: position.y,
        z: s.customLookAt.y * CANVAS_TO_WORLD_SCALE,
      };
    }

    const dx = s.path.end.x - s.path.start.x;
    const dy = s.path.end.y - s.path.start.y;
    const angle = Math.atan2(dy, dx);
    return {
      x: position.x + Math.cos(angle) * LOOK_AHEAD,
      y: position.y,
      z: position.z + Math.sin(angle) * LOOK_AHEAD,
    };
  }

  if (lens.type === 'CURVED') {
    const c = lens as CurvedLens;

    if (c.lookAt?.mode === 'FIXED_POINT' && c.lookAt.point) {
      return {
        x: c.lookAt.point.x * CANVAS_TO_WORLD_SCALE,
        y: position.y,
        z: c.lookAt.point.y * CANVAS_TO_WORLD_SCALE,
      };
    }

    if (c.lookAt?.mode === 'FREE' && c.rotation !== undefined) {
      const rad = (c.rotation * Math.PI) / 180;
      return {
        x: position.x + Math.cos(rad) * LOOK_AHEAD,
        y: position.y,
        z: position.z + Math.sin(rad) * LOOK_AHEAD,
      };
    }

    // Default: tangent
    const { start: p0, control: p1, end: p2 } = c.path;
    const controlPoint = {
      x: 2 * p1.x - 0.5 * p0.x - 0.5 * p2.x,
      y: 2 * p1.y - 0.5 * p0.y - 0.5 * p2.y,
    };
    const tangent = quadraticBezierTangent(p0, controlPoint, p2, localT);
    return {
      x: position.x + tangent.x * LOOK_AHEAD,
      y: position.y,
      z: position.z + tangent.y * LOOK_AHEAD,
    };
  }

  if (lens.type === 'VERTICAL') {
    const v = lens as VerticalLens;

    if (v.lookAtPoint) {
      return {
        x: v.lookAtPoint.x * CANVAS_TO_WORLD_SCALE,
        y: position.y,
        z: v.lookAtPoint.y * CANVAS_TO_WORLD_SCALE,
      };
    }

    const rot = v.rotation || 0;
    return {
      x: position.x + Math.cos(rot) * LOOK_AHEAD,
      y: position.y,
      z: position.z + Math.sin(rot) * LOOK_AHEAD,
    };
  }

  return { x: position.x, y: position.y, z: position.z + LOOK_AHEAD };
}

// ============================================================================
// FOV VISUALIZATION
// ============================================================================

export function getFOVCone2D(
  position: Point2D,
  rotation: number,
  fov: number,
  distance: number,
  near?: number,
): Point2D[] {
  const halfFov = (fov * Math.PI) / 180 / 2;
  const CANVAS_SCALE = 100;

  const left = {
    x: position.x + Math.cos(rotation - halfFov) * distance,
    y: position.y + Math.sin(rotation - halfFov) * distance,
  };
  const right = {
    x: position.x + Math.cos(rotation + halfFov) * distance,
    y: position.y + Math.sin(rotation + halfFov) * distance,
  };

  if (near && near > 0) {
    const nearPx = near * CANVAS_SCALE;
    const nearLeft = {
      x: position.x + Math.cos(rotation - halfFov) * nearPx,
      y: position.y + Math.sin(rotation - halfFov) * nearPx,
    };
    const nearRight = {
      x: position.x + Math.cos(rotation + halfFov) * nearPx,
      y: position.y + Math.sin(rotation + halfFov) * nearPx,
    };
    return [nearLeft, left, right, nearRight];
  }

  return [position, left, right];
}

// ============================================================================
// CURVED LENS CONTROL POINT
// ============================================================================

export function generateCurvedControlPoint(start: Point2D, end: Point2D, bowDistance = 100): Point2D {
  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const perpX = -dy;
  const perpY = dx;
  const length = Math.sqrt(perpX * perpX + perpY * perpY);
  if (length === 0) return { x: midX, y: midY };
  return { x: midX + (perpX / length) * bowDistance, y: midY + (perpY / length) * bowDistance };
}

// ============================================================================
// LENS SEGMENT INTERPOLATION
// ============================================================================

export function interpolateLensSegment(
  lens: Lens,
  localT: number,
): { position: Point2D; rotation: number; pitch: number } {
  const t = Math.max(0, Math.min(1, localT));
  let position: Point2D;
  let rotation = 0;
  let pitch = 0;

  switch (lens.type) {
    case 'STRAIGHT': {
      const s = lens as StraightLens;
      pitch = s.pitch || 0;
      position = lerpPoint(s.path.start, s.path.end, t);

      if (s.rotation != null) {
        rotation = (s.rotation * Math.PI) / 180;
      } else {
        const dx = s.path.end.x - s.path.start.x;
        const dy = s.path.end.y - s.path.start.y;
        rotation = Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1
          ? Math.atan2(dy, dx)
          : -Math.PI / 2;
      }
      break;
    }

    case 'CURVED': {
      const c = lens as CurvedLens;
      pitch = c.pitch || 0;
      const { start, control, end } = c.path;

      if ((c.lookAt?.mode === 'FIXED_POINT' || c.lookAt?.mode === 'FOCUS_SWITCH') && c.lookAt.point) {
        const target = c.lookAt.point;
        const targetHeight = c.lookAt.height || 0;
        const realControl = {
          x: 2 * control.x - 0.5 * start.x - 0.5 * end.x,
          y: 2 * control.y - 0.5 * start.y - 0.5 * end.y,
        };
        position = quadraticBezier(start, realControl, end, t);

        const camPos3D = convert2DTo3D(position, c, t);
        const targetPos3D = {
          x: target.x * CANVAS_TO_WORLD_SCALE,
          y: targetHeight,
          z: target.y * CANVAS_TO_WORLD_SCALE,
        };
        const dx = targetPos3D.x - camPos3D.x;
        const dy = targetPos3D.y - camPos3D.y;
        const dz = targetPos3D.z - camPos3D.z;
        rotation = Math.atan2(dz, dx);
        const hDist = Math.sqrt(dx * dx + dz * dz);
        pitch = (Math.atan2(dy, hDist) * 180) / Math.PI;
      } else if (c.lookAt?.mode === 'FREE' && c.rotation !== undefined) {
        const realControl = {
          x: 2 * control.x - 0.5 * start.x - 0.5 * end.x,
          y: 2 * control.y - 0.5 * start.y - 0.5 * end.y,
        };
        position = quadraticBezier(start, realControl, end, t);
        rotation = (c.rotation * Math.PI) / 180;
      } else {
        const realControl = {
          x: 2 * control.x - 0.5 * start.x - 0.5 * end.x,
          y: 2 * control.y - 0.5 * start.y - 0.5 * end.y,
        };
        position = quadraticBezier(start, realControl, end, t);
        const tangent = quadraticBezierTangent(start, realControl, end, t);
        rotation = Math.atan2(tangent.y, tangent.x);
      }
      break;
    }

    case 'VERTICAL': {
      const v = lens as VerticalLens;
      position = v.path.start;
      const startH = v.path.startHeight || 0;
      const endH = v.path.endHeight;
      const currentHeight = startH + (endH - startH) * t;
      let currentRotation = ((v.rotation || 0) * Math.PI) / 180;
      let currentPitch = v.startTiltAngle ?? v.tiltAngle ?? 0;

      if (v.lookAtMode === 'FIXED_POINT' && v.lookAtPoint) {
        const tX = v.lookAtPoint.x * CANVAS_TO_WORLD_SCALE;
        const tZ = v.lookAtPoint.y * CANVAS_TO_WORLD_SCALE;
        const tY = v.lookAtHeight || 0;
        const pX = position.x * CANVAS_TO_WORLD_SCALE;
        const pZ = position.y * CANVAS_TO_WORLD_SCALE;
        const pY = currentHeight;
        const dx = tX - pX;
        const dy = tY - pY;
        const dz = tZ - pZ;
        currentRotation = Math.atan2(dz, dx);
        const hDist = Math.sqrt(dx * dx + dz * dz);
        currentPitch = (Math.atan2(dy, hDist) * 180) / Math.PI;
      } else {
        const startTilt = v.startTiltAngle ?? v.tiltAngle ?? 0;
        const endTilt = v.endTiltAngle ?? startTilt;
        currentPitch = startTilt + (endTilt - startTilt) * t;
      }

      return {
        position,
        rotation: currentRotation,
        pitch: currentPitch,
        // Extended fields for vertical lens
        ...(({ currentHeight, isVerticalLens: true }) as any),
      };
    }

    default:
      throw new Error('Unknown lens type');
  }

  return { position, rotation, pitch };
}

// ============================================================================
// GLOBAL TIMELINE INTERPOLATION
// ============================================================================

export function getTotalDuration(lenses: Lens[]): number {
  return lenses.reduce((sum, lens) => sum + lens.duration, 0);
}

export function getCameraStateAtT(lenses: Lens[], globalT: number): CameraInterpolationResult {
  if (lenses.length === 0) {
    return {
      cameraState: { position: { x: 0, y: 0, z: 0 }, lookAt: { x: 0, y: 0, z: 0 }, fov: 60 },
      activeLensIndex: -1,
      localT: 0,
    };
  }

  const t = Math.max(0, Math.min(1, globalT));
  const totalDuration = getTotalDuration(lenses);
  const absoluteTime = t * totalDuration;

  let accumulatedTime = 0;
  let activeLensIndex = 0;
  let localT = 0;

  for (let i = 0; i < lenses.length; i++) {
    const segmentEnd = accumulatedTime + lenses[i].duration;
    if (absoluteTime < segmentEnd || i === lenses.length - 1) {
      activeLensIndex = i;
      const timeInSegment = absoluteTime - accumulatedTime;
      localT = lenses[i].duration > 0 ? timeInSegment / lenses[i].duration : 0;
      localT = Math.max(0, Math.min(1, localT));
      break;
    }
    accumulatedTime = segmentEnd;
  }

  const lens = lenses[activeLensIndex];
  const { position, rotation, pitch } = interpolateLensSegment(lens, localT);
  const position3D = convert2DTo3D(position, lens, localT);
  const forwardDistance = 2;
  const pitchRad = ((pitch || 0) * Math.PI) / 180;
  const horizontalDist = forwardDistance * Math.cos(pitchRad);

  const lookAt: Point3D = {
    x: position3D.x + Math.cos(rotation) * horizontalDist,
    y: position3D.y + Math.sin(pitchRad) * forwardDistance,
    z: position3D.z + Math.sin(rotation) * horizontalDist,
  };

  return {
    cameraState: { position: position3D, lookAt, fov: lens.fov },
    activeLensIndex,
    localT,
  };
}

// ============================================================================
// VALIDATION
// ============================================================================

export function isValidStraightPath(start: Point2D, end: Point2D): boolean {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  return Math.sqrt(dx * dx + dy * dy) > 10;
}

export function isValidCurvedPath(start: Point2D, end: Point2D): boolean {
  return isValidStraightPath(start, end);
}

// ============================================================================
// TIME FORMATTING
// ============================================================================

export function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// ============================================================================
// EASING
// ============================================================================

export const easingFunctions = {
  linear: (t: number) => t,
  easeInOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  easeInOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
};

// ============================================================================
// ROOM BOUNDARY VALIDATION (ray-casting point-in-polygon)
// ============================================================================

/**
 * Check if a 2D point lies inside any room area using the ray-casting algorithm.
 * @param point  World-coordinate point (in mm, matching vertex coordinates)
 * @param areas  Record of Area objects (from activeLayer)
 * @param vertices Record of Vertex objects (from activeLayer)
 * @returns true if the point is inside at least one room polygon
 */
// ============================================================================
// PATH-POINT HIT-TESTING
// ============================================================================

export type PointHit = { lensId: string; pointType: 'start' | 'end' | 'control' | 'body' };

/** Distance from point (px,py) to line segment (ax,ay)-(bx,by). */
export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.sqrt((px - ax) ** 2 + (py - ay) ** 2);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = ax + t * dx, projY = ay + t * dy;
  return Math.sqrt((px - projX) ** 2 + (py - projY) ** 2);
}

/**
 * Returns which point of which lens is under the cursor, or null.
 * 'body' means the cursor is on the path line itself (not a handle).
 */
export function hitTestPathPoints(
  world: { x: number; y: number },
  lenses: Lens[],
  zoom: number,
): PointHit | null {
  const HIT_RADIUS = 14 / zoom;
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

  for (const lens of lenses) {
    if (dist(world, lens.path.start) < HIT_RADIUS) {
      return { lensId: lens.id, pointType: 'start' };
    }

    if (lens.type === 'STRAIGHT') {
      if (dist(world, lens.path.end) < HIT_RADIUS) {
        return { lensId: lens.id, pointType: 'end' };
      }
    }

    if (lens.type === 'CURVED') {
      if (dist(world, lens.path.control) < HIT_RADIUS) {
        return { lensId: lens.id, pointType: 'control' };
      }
      if (dist(world, lens.path.end) < HIT_RADIUS) {
        return { lensId: lens.id, pointType: 'end' };
      }
    }

    if (lens.type === 'STRAIGHT') {
      const d = distToSegment(
        world.x, world.y,
        lens.path.start.x, lens.path.start.y,
        lens.path.end.x, lens.path.end.y,
      );
      if (d < HIT_RADIUS) return { lensId: lens.id, pointType: 'body' };
    }

    if (lens.type === 'CURVED') {
      const { start, control, end } = lens.path;
      const SAMPLES = 20;
      let prevX = start.x, prevY = start.y;
      for (let i = 1; i <= SAMPLES; i++) {
        const t = i / SAMPLES;
        const mt = 1 - t;
        const cx = mt * mt * start.x + 2 * mt * t * control.x + t * t * end.x;
        const cy = mt * mt * start.y + 2 * mt * t * control.y + t * t * end.y;
        const d = distToSegment(world.x, world.y, prevX, prevY, cx, cy);
        if (d < HIT_RADIUS) return { lensId: lens.id, pointType: 'body' };
        prevX = cx; prevY = cy;
      }
    }

    if (lens.type === 'VERTICAL') {
      if (dist(world, lens.path.start) < HIT_RADIUS * 1.5) {
        return { lensId: lens.id, pointType: 'body' };
      }
    }
  }
  return null;
}

// ============================================================================
// ROOM BOUNDARY VALIDATION (ray-casting point-in-polygon)
// ============================================================================

export function isPointInsideAnyRoom(
  point: Point2D,
  areas: Record<string, { vertices: string[] }>,
  vertices: Record<string, { x: number; y: number }>,
): boolean {
  const px = point.x;
  const py = point.y;

  for (const areaId of Object.keys(areas)) {
    const area = areas[areaId];
    // Build polygon from vertex IDs
    const poly: { x: number; y: number }[] = [];
    for (const vId of area.vertices) {
      const v = vertices[vId];
      if (v) poly.push({ x: v.x, y: v.y });
    }
    if (poly.length < 3) continue;

    // Ray-casting algorithm
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;

      const intersect =
        ((yi > py) !== (yj > py)) &&
        (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}
