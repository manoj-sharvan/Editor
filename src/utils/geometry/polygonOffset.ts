import type { Point } from './index';

export const calculatePolygonArea = (vertices: Point[]): number => {
  let area = 0;
  for (let i = 0; i < vertices.length; i++) {
    const j = (i + 1) % vertices.length;
    area += vertices[i].x * vertices[j].y;
    area -= vertices[j].x * vertices[i].y;
  }
  return Math.abs(area / 2);
};

/**
 * Calculate inner polygon points by offsetting each edge inward by wall thickness
 * This gives the usable interior area (excluding wall thickness)
 * 
 * @param outerVertices - Outer polygon vertices (vertex positions in cm)
 * @param wallThickness - Line thickness in cm (default: 10cm = 0.1m)
 * @returns Inner polygon points (usable interior area)
 */
export const calculateInnerPolygonPoints = (
  outerVertices: Point[],
  wallThickness: number = 10
): Point[] => {
  if (outerVertices.length < 3) return outerVertices;

  const innerPoints: Point[] = [];
  const n = outerVertices.length;

  // Determine polygon winding order (clockwise or counter-clockwise)
  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    signedArea += outerVertices[i].x * outerVertices[j].y - outerVertices[j].x * outerVertices[i].y;
  }
  const isClockwise = signedArea > 0;

  // For each vertex, calculate the offset inward
  for (let i = 0; i < n; i++) {
    const prev = outerVertices[(i - 1 + n) % n];
    const curr = outerVertices[i];
    const next = outerVertices[(i + 1) % n];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;

    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);

    if (len1 === 0 || len2 === 0) {
      innerPoints.push(curr);
      continue;
    }

    const dir1 = { x: dx1 / len1, y: dy1 / len1 };
    const dir2 = { x: dx2 / len2, y: dy2 / len2 };

    let perp1 = { x: dir1.y, y: -dir1.x };
    let perp2 = { x: dir2.y, y: -dir2.x };

    if (isClockwise) {
      perp1 = { x: -dir1.y, y: dir1.x };
      perp2 = { x: -dir2.y, y: dir2.x };
    }

    const bisector = {
      x: (perp1.x + perp2.x) / 2,
      y: (perp1.y + perp2.y) / 2,
    };

    const bisectorLen = Math.hypot(bisector.x, bisector.y);
    if (bisectorLen === 0) {
      const perp = isClockwise ? { x: -dir1.y, y: dir1.x } : { x: dir1.y, y: -dir1.x };
      innerPoints.push({
        x: curr.x + perp.x * wallThickness,
        y: curr.y + perp.y * wallThickness,
      });
      continue;
    }

    const normalizedBisector = {
      x: bisector.x / bisectorLen,
      y: bisector.y / bisectorLen,
    };

    const dot = dir1.x * dir2.x + dir1.y * dir2.y;
    const angle = Math.acos(Math.max(-1, Math.min(1, dot)));

    const offsetDistance = angle > 0.01 ? wallThickness / Math.cos(angle / 2) : wallThickness;

    const innerPoint = {
      x: curr.x + normalizedBisector.x * offsetDistance,
      y: curr.y + normalizedBisector.y * offsetDistance,
    };

    innerPoints.push(innerPoint);
  }

  return innerPoints;
};

/**
 * Calculate inner polygon points using individual wall thicknesses for each edge
 * 
 * @param outerVertices - Outer polygon vertices (vertex positions in cm)
 * @param edgeThicknesses - Array of wall thicknesses for each edge (in cm)
 * @returns Inner polygon points (usable interior area)
 */
export const calculateInnerPolygonPointsWithIndividualThicknesses = (
  outerVertices: Point[],
  edgeThicknesses: number[]
): Point[] => {
  if (outerVertices.length < 3) return outerVertices;
  if (edgeThicknesses.length !== outerVertices.length) {
    const avgThickness = edgeThicknesses.length > 0
      ? edgeThicknesses.reduce((a, b) => a + b, 0) / edgeThicknesses.length
      : 10;
    return calculateInnerPolygonPoints(outerVertices, avgThickness);
  }

  const innerPoints: Point[] = [];
  const n = outerVertices.length;

  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    signedArea += outerVertices[i].x * outerVertices[j].y - outerVertices[j].x * outerVertices[i].y;
  }
  const isClockwise = signedArea > 0;

  for (let i = 0; i < n; i++) {
    const prev = outerVertices[(i - 1 + n) % n];
    const curr = outerVertices[i];
    const next = outerVertices[(i + 1) % n];

    const prevEdgeThickness = edgeThicknesses[(i - 1 + n) % n];
    const currEdgeThickness = edgeThicknesses[i];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const len1 = Math.hypot(dx1, dy1);

    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len2 = Math.hypot(dx2, dy2);

    if (len1 === 0 || len2 === 0) {
      innerPoints.push(curr);
      continue;
    }

    const dir1 = { x: dx1 / len1, y: dy1 / len1 };
    const dir2 = { x: dx2 / len2, y: dy2 / len2 };

    let perp1 = { x: dir1.y, y: -dir1.x };
    let perp2 = { x: dir2.y, y: -dir2.x };

    if (isClockwise) {
      perp1 = { x: -dir1.y, y: dir1.x };
      perp2 = { x: -dir2.y, y: dir2.x };
    }

    const p1_offset = { x: prev.x + perp1.x * prevEdgeThickness, y: prev.y + perp1.y * prevEdgeThickness };
    const p2_offset = { x: curr.x + perp2.x * currEdgeThickness, y: curr.y + perp2.y * currEdgeThickness };

    const det = dir1.x * dir2.y - dir1.y * dir2.x;

    if (Math.abs(det) < 0.1) {
      const avgThick = (prevEdgeThickness + currEdgeThickness) / 2;
      innerPoints.push({
        x: curr.x + perp1.x * avgThick,
        y: curr.y + perp1.y * avgThick
      });
    } else {
      const dx = p2_offset.x - p1_offset.x;
      const dy = p2_offset.y - p1_offset.y;

      const u = (dx * dir1.y - dy * dir1.x) / det;

      const ix = p2_offset.x + u * dir2.x;
      const iy = p2_offset.y + u * dir2.y;

      // Clamp: at acute angles the intersection can extend far beyond the
      // wall boundary, creating spikes or tiny spurious rooms.  Limit the
      // offset to 2× the wall half-thickness so the inner point stays
      // inside the wall footprint.
      const maxOffset = Math.max(prevEdgeThickness, currEdgeThickness) * 2;
      const distFromVertex = Math.hypot(ix - curr.x, iy - curr.y);

      if (distFromVertex > maxOffset) {
        // Clamp toward the intersection direction but limit distance
        const scale = maxOffset / distFromVertex;
        innerPoints.push({
          x: curr.x + (ix - curr.x) * scale,
          y: curr.y + (iy - curr.y) * scale
        });
      } else {
        innerPoints.push({ x: ix, y: iy });
      }
    }
  }

  return innerPoints;
};
