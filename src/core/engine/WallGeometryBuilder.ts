import * as THREE from 'three';
import type { Hole } from '../models/Hole';

export interface WallGeometryParams {
    points: number[];
    height: number;
    holes: Hole[];
}

const SCALE_3D = 1000;
const sc = (v: number) => v / SCALE_3D;


/** Compute face normal inline without allocating Vector3 */
function computeNormalInline(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number
): [number, number, number] {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return [nx / len, ny / len, nz / len];
}

export class WallGeometryBuilder {
    private static cache = new Map<string, { geo: THREE.BufferGeometry; ts: number }>();

    static getGeometry(params: WallGeometryParams): THREE.BufferGeometry {
        const key =
            JSON.stringify({
                pts: params.points.map(p => Number(p.toFixed(2))),
                h: Number(params.height.toFixed(2)),
                holes: params.holes.map(h => ({
                    o: Number(h.offset.toFixed(2)),
                    w: Number(h.properties.width.length.toFixed(2)),
                    hh: Number(h.properties.height.length.toFixed(2)),
                    a: Number(h.properties.altitude.length.toFixed(2)),
                })),
            }) + '|v4';

        const cached = this.cache.get(key);
        if (cached) {
            cached.ts = Date.now();
            return cached.geo;
        }

        const geometry = this.build(params);
        this.cache.set(key, { geo: geometry, ts: Date.now() });
        return geometry;
    }

    // ─── Evict stale cache entries (call from housekeeping, e.g. every 60 s) ───
    static evictStale(maxAgeMs = 120_000): void {
        const now = Date.now();
        for (const [key, entry] of this.cache) {
            if (now - entry.ts > maxAgeMs) {
                entry.geo.dispose();
                this.cache.delete(key);
            }
        }
    }

    private static build(params: WallGeometryParams): THREE.BufferGeometry {
        const { points, height, holes } = params;
        if (points.length < 8) return new THREE.BufferGeometry();

        const H = sc(height);
        const EPS = 0.001;

        // ── Footprint corners (plain numbers → no Vector3 alloc) ──────────────
        // Outer edge: p0 → p1   |   Inner edge: p3 → p2
        const p0x = sc(points[0]), p0z = sc(points[1]);
        const p1x = sc(points[2]), p1z = sc(points[3]);
        const p2x = sc(points[4]), p2z = sc(points[5]);
        const p3x = sc(points[6]), p3z = sc(points[7]);

        const vertices: number[] = [];
        const normals: number[] = [];
        const uvs: number[] = [];
        // groups: 0 = Outer, 1 = Inner, 2 = Edges (top / caps / hole interiors)
        const indices: [number[], number[], number[]] = [[], [], []];
        let vidx = 0;

        /**
         * Add a quad with FOUR flat-shaded vertices sharing the same face normal.
         * Vertex layout (CCW from front):  v0─v1
         *                                  v3─v2
         * Triangle A: v0, v1, v2   Triangle B: v0, v2, v3
         */
        const addQuad = (
            v0x: number, v0y: number, v0z: number,
            v1x: number, v1y: number, v1z: number,
            v2x: number, v2y: number, v2z: number,
            v3x: number, v3y: number, v3z: number,
            group: 0 | 1 | 2,
            u0: number, v_0: number,
            u1: number, v_1: number,
            u2: number, v_2: number,
            u3: number, v_3: number
        ) => {
            const start = vidx;

            vertices.push(
                v0x, v0y, v0z,
                v1x, v1y, v1z,
                v2x, v2y, v2z,
                v3x, v3y, v3z
            );

            // Normal from v0, v1, v3 (avoids winding-flip issues from v4)
            const [nx, ny, nz] = computeNormalInline(
                v0x, v0y, v0z,
                v1x, v1y, v1z,
                v3x, v3y, v3z
            );
            normals.push(
                nx, ny, nz,
                nx, ny, nz,
                nx, ny, nz,
                nx, ny, nz
            );

            uvs.push(u0, v_0, u1, v_1, u2, v_2, u3, v_3);

            indices[group].push(start, start + 1, start + 2, start, start + 2, start + 3);
            vidx += 4;
        };

        // ── Center Line calculations for physically accurate hole cuts ─────────
        const cx0 = (p0x + p3x) / 2, cz0 = (p0z + p3z) / 2;
        const cx1 = (p1x + p2x) / 2, cz1 = (p1z + p2z) / 2;
        const cdx = cx1 - cx0, cdz = cz1 - cz0;
        const cLen = Math.sqrt(cdx * cdx + cdz * cdz);
        if (cLen < EPS) return new THREE.BufferGeometry();

        const ux = cdx / cLen, uz = cdz / cLen;

        // ── Build split list based on Center Line ────────────────────────────
        const cSplits: number[] = [0, cLen];
        for (const h of holes) {
            // h.offset is in mm (from snapToWallLine), convert to meters for geometry
            const center = sc(h.offset);
            const hw = sc(h.properties.width.length) / 2;
            const s = Math.max(0, center - hw);
            const e = Math.min(cLen, center + hw);
            if (e - s > EPS) { cSplits.push(s, e); }
        }
        cSplits.sort((a, b) => a - b);

        // Deduplicate
        const splits: number[] = [cSplits[0]];
        for (let i = 1; i < cSplits.length; i++) {
            if (cSplits[i] - splits[splits.length - 1] > EPS) {
                splits.push(cSplits[i]);
            }
        }

        // ── Helper: build a full solid block ────────────────────────────────
        const buildBlock = (
            r1: number, r2: number,
            yMin: number, yMax: number,
            faces: { outer: boolean; inner: boolean; top: boolean; bot: boolean },
            corners: { o0x: number; o0z: number; o1x: number; o1z: number; i0x: number; i0z: number; i1x: number; i1z: number }
        ) => {
            const uvX1 = r1, uvX2 = r2;
            const uvY1 = yMin / H, uvY2 = yMax / H;

            const { o0x, o0z, o1x, o1z, i0x, i0z, i1x, i1z } = corners;

            // Outer face (faces away from interior)
            if (faces.outer) {
                addQuad(
                    o0x, yMin, o0z, o1x, yMin, o1z,
                    o1x, yMax, o1z, o0x, yMax, o0z,
                    0,
                    uvX1, uvY1, uvX2, uvY1, uvX2, uvY2, uvX1, uvY2
                );
            }

            // Inner face (faces into room)
            if (faces.inner) {
                addQuad(
                    i1x, yMin, i1z, i0x, yMin, i0z,
                    i0x, yMax, i0z, i1x, yMax, i1z,
                    1,
                    uvX2, uvY1, uvX1, uvY1, uvX1, uvY2, uvX2, uvY2
                );
            }

            // Top face
            if (faces.top) {
                addQuad(
                    o0x, yMax, o0z, i0x, yMax, i0z,
                    i1x, yMax, i1z, o1x, yMax, o1z,
                    2,
                    uvX1, 0, uvX1, 1, uvX2, 1, uvX2, 0
                );
            }

            // Bottom face
            if (faces.bot) {
                addQuad(
                    o0x, yMin, o0z, o1x, yMin, o1z,
                    i1x, yMin, i1z, i0x, yMin, i0z,
                    2,
                    uvX1, 0, uvX2, 0, uvX2, 1, uvX1, 1
                );
            }
        };

        // ── Iterate over wall segments ───────────────────────────────────────
        const segCount = splits.length - 1;

        // Unified Profile Generator: Projects Center Line 'u' perpendicularly to inner/outer boundaries
        const getProfile = (u: number) => {
            if (u <= EPS) return { ox: p0x, oz: p0z, ix: p3x, iz: p3z };
            if (u >= cLen - EPS) return { ox: p1x, oz: p1z, ix: p2x, iz: p2z };

            const mx = cx0 + ux * u;
            const mz = cz0 + uz * u;

            // Intersect cut plane (mx, mz, normal: ux, uz) with outer line (p0 -> p1)
            const odx = p1x - p0x, odz = p1z - p0z;
            const dotODir = odx * ux + odz * uz;
            let ox = mx, oz = mz; // Fallback
            if (Math.abs(dotODir) > 1e-6) {
                const tOut = ((mx - p0x) * ux + (mz - p0z) * uz) / dotODir;
                ox = p0x + tOut * odx;
                oz = p0z + tOut * odz;
            }

            // Intersect cut plane with inner line (p3 -> p2)
            const idx = p2x - p3x, idz = p2z - p3z;
            const dotIDir = idx * ux + idz * uz;
            let ix = mx, iz = mz; // Fallback
            if (Math.abs(dotIDir) > 1e-6) {
                const tIn = ((mx - p3x) * ux + (mz - p3z) * uz) / dotIDir;
                ix = p3x + tIn * idx;
                iz = p3z + tIn * idz;
            }

            return { ox, oz, ix, iz };
        };

        for (let i = 0; i < segCount; i++) {
            const u1 = splits[i], u2 = splits[i + 1];
            if (u2 - u1 < EPS) continue;

            const r1 = u1 / cLen, r2 = u2 / cLen;
            const uMid = (u1 + u2) / 2;

            // Generate seamless perfectly-perpendicular profiles for left and right of this segment
            const p1 = getProfile(u1);
            const p2 = getProfile(u2);

            const q0x = p1.ox, q0z = p1.oz;
            const q1x = p2.ox, q1z = p2.oz;
            const q2x = p2.ix, q2z = p2.iz;
            const q3x = p1.ix, q3z = p1.iz;

            const overrideCorners = { o0x: q0x, o0z: q0z, o1x: q1x, o1z: q1z, i0x: q3x, i0z: q3z, i1x: q2x, i1z: q2z };

            const hole = holes.find(h => {
                const center = sc(h.offset);
                const hw = sc(h.properties.width.length) / 2;
                return uMid >= center - hw && uMid <= center + hw;
            });

            if (hole) {
                const sill = sc(hole.properties.altitude.length);
                const hTop = sill + sc(hole.properties.height.length);

                // Block below sill
                if (sill > EPS) {
                    buildBlock(r1, r2, 0, sill, { outer: true, inner: true, top: true, bot: false }, overrideCorners);
                }
                // Block above header
                if (hTop < H - EPS) {
                    buildBlock(r1, r2, hTop, H, { outer: true, inner: true, top: true, bot: false }, overrideCorners);
                }

                // Hole interior faces (using exactly matched seamless corners)

                // Left jamb
                addQuad(
                    q0x, sill, q0z, q3x, sill, q3z,
                    q3x, hTop, q3z, q0x, hTop, q0z,
                    2,
                    0, 0, 1, 0, 1, 1, 0, 1
                );
                // Right jamb
                addQuad(
                    q2x, sill, q2z, q1x, sill, q1z,
                    q1x, hTop, q1z, q2x, hTop, q2z,
                    2,
                    0, 0, 1, 0, 1, 1, 0, 1
                );
                // Header (top of hole interior)
                addQuad(
                    q0x, hTop, q0z, q1x, hTop, q1z,
                    q2x, hTop, q2z, q3x, hTop, q3z,
                    2,
                    0, 0, 1, 0, 1, 1, 0, 1
                );
                // Sill (bottom of hole interior) — only when elevated
                if (sill > EPS) {
                    addQuad(
                        q3x, sill, q3z, q2x, sill, q2z,
                        q1x, sill, q1z, q0x, sill, q0z,
                        2,
                        0, 0, 1, 0, 1, 1, 0, 1
                    );
                }
            } else {
                buildBlock(r1, r2, 0, H, { outer: true, inner: true, top: true, bot: false }, overrideCorners);
            }

            // End caps (only at the very start and end of the wall)
            if (i === 0) {
                // Start cap
                addQuad(
                    q3x, 0, q3z, q0x, 0, q0z,
                    q0x, H, q0z, q3x, H, q3z,
                    2,
                    0, 0, 1, 0, 1, 1, 0, 1
                );
            }
            if (i === segCount - 1) {
                // End cap
                addQuad(
                    q1x, 0, q1z, q2x, 0, q2z,
                    q2x, H, q2z, q1x, H, q1z,
                    2,
                    0, 0, 1, 0, 1, 1, 0, 1
                );
            }
        }

        // ── Assemble BufferGeometry ──────────────────────────────────────────
        const geo = new THREE.BufferGeometry();

        geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

        const flatIdx = indices.flat();
        geo.setIndex(flatIdx);

        let groupStart = 0;
        for (let g = 0; g < 3; g++) {
            geo.addGroup(groupStart, indices[g].length, g);
            groupStart += indices[g].length;
        }

        // 🔥 Critical: enables frustum culling and corrects lighting normal artifacts
        geo.computeVertexNormals();
        geo.computeBoundingBox();
        geo.computeBoundingSphere();

        return geo;
    }
}
