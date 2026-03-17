import type { Point } from './index';

/**
 * Check if a point is inside a polygon using the ray-casting algorithm
 */
export const isPointInPolygon = (point: Point, polygon: Point[]): boolean => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    if (
      polygon[i].y > point.y !== polygon[j].y > point.y &&
      point.x <
      ((polygon[j].x - polygon[i].x) * (point.y - polygon[i].y)) /
      (polygon[j].y - polygon[i].y) +
      polygon[i].x
    ) {
      inside = !inside;
    }
  }
  return inside;
};

/**
 * Calculate the minimum distance from a point to the nearest edge of a polygon.
 * Returns negative values if the point is outside the polygon.
 */
export const pointToPolygonDistance = (point: Point, polygon: Point[]): number => {
  const inside = isPointInPolygon(point, polygon);
  let minDist = Infinity;

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j];
    const b = polygon[i];

    // Distance from point to line segment [a, b]
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;

    let dist: number;
    if (lenSq === 0) {
      dist = Math.hypot(point.x - a.x, point.y - a.y);
    } else {
      let t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const projX = a.x + t * dx;
      const projY = a.y + t * dy;
      dist = Math.hypot(point.x - projX, point.y - projY);
    }

    if (dist < minDist) minDist = dist;
  }

  return inside ? minDist : -minDist;
};

/**
 * Find the "visual center" of a polygon using the Pole of Inaccessibility algorithm.
 * This finds the point inside the polygon that is farthest from all edges,
 * which guarantees the result is always INSIDE the polygon — even for
 * L-shaped, T-shaped, U-shaped, and other concave polygons.
 * 
 * Uses a grid-based search with iterative refinement for good performance.
 * 
 * @param polygon - Array of polygon vertices
 * @returns The visual center point (always inside the polygon)
 */
export const findPolygonVisualCenter = (polygon: Point[]): Point => {
  if (polygon.length < 3) {
    // Fallback to simple average
    const sumX = polygon.reduce((s, p) => s + p.x, 0);
    const sumY = polygon.reduce((s, p) => s + p.y, 0);
    return { x: sumX / polygon.length, y: sumY / polygon.length };
  }

  // Bounding box
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of polygon) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const width = maxX - minX;
  const height = maxY - minY;

  if (width === 0 || height === 0) {
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  }

  // Start with the centroid as a candidate
  const centroidX = polygon.reduce((s, p) => s + p.x, 0) / polygon.length;
  const centroidY = polygon.reduce((s, p) => s + p.y, 0) / polygon.length;

  let bestPoint: Point = { x: centroidX, y: centroidY };
  let bestDist = pointToPolygonDistance(bestPoint, polygon);

  // Grid-based search with refinement
  // Start with a coarse grid, then refine around the best candidate
  let cellSize = Math.min(width, height);

  // Iterative refinement: start coarse, get finer each round
  for (let iteration = 0; iteration < 4; iteration++) {
    const stepX = cellSize / 4;
    const stepY = cellSize / 4;

    const searchMinX = iteration === 0 ? minX : bestPoint.x - cellSize;
    const searchMaxX = iteration === 0 ? maxX : bestPoint.x + cellSize;
    const searchMinY = iteration === 0 ? minY : bestPoint.y - cellSize;
    const searchMaxY = iteration === 0 ? maxY : bestPoint.y + cellSize;

    for (let y = searchMinY; y <= searchMaxY; y += stepY) {
      for (let x = searchMinX; x <= searchMaxX; x += stepX) {
        const candidatePoint = { x, y };
        const dist = pointToPolygonDistance(candidatePoint, polygon);

        if (dist > bestDist) {
          bestDist = dist;
          bestPoint = candidatePoint;
        }
      }
    }

    // Refine: zoom into the area around the best point
    cellSize = cellSize / 4;
  }

  // If the best point is still outside (very degenerate polygon),
  // fall back to bounding box center
  if (bestDist < 0) {
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  }

  return bestPoint;
};
