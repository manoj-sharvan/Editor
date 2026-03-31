/**
 * geometry.worker.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Runs ALL heavy 3D geometry computation off the main thread.
 *
 * Messages IN  (from main thread):
 *   { type: 'BUILD_WALL',  id, params: WallBuildParams }
 *   { type: 'BUILD_AREA',  id, params: AreaBuildParams  }
 *   { type: 'BUILD_CHUNK', chunkId, walls: ChunkWallParam[], lodLevel: 0|1|2 }
 *   { type: 'CANCEL',      id }
 *   { type: 'CLEAR_ALL' }
 *
 * Messages OUT (to main thread) via transferable ArrayBuffers:
 *   { type: 'WALL_DONE',  id, buffers: GeoBuffers }
 *   { type: 'AREA_DONE',  id, floorBuffers: GeoBuffers, ceilBuffers: GeoBuffers }
 *   { type: 'CHUNK_DONE', chunkId, wallPos, wallNorm, wallUV, wallIdx, wallGroups }
 *   { type: 'ERROR',      id, message }
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export interface GeoBuffers {
    position: Float32Array;
    normal:   Float32Array;
    uv:       Float32Array;
    index:    Uint32Array;
    /** [start, count, materialIndex][] */
    groups:   number[];    // flat: 3 numbers per group
}

export interface WallBuildParams {
    /** 8-element flat footprint [p0x,p0y, p1x,p1y, p2x,p2y, p3x,p3y] in mm */
    points:  number[];
    /** wall height in mm */
    height:  number;
    holes:   HoleParam[];
}

/** Per-wall data sent inside a BUILD_CHUNK task */
export interface ChunkWallParam {
    id:     string;
    points: number[];   // same as WallBuildParams.points
    height: number;
    holes:  HoleParam[];
}

export interface HoleParam {
    offset:   number;   // mm along centre-line
    width:    number;   // mm
    height:   number;   // mm
    altitude: number;   // mm (sill height)
}

export interface AreaBuildParams {
    /** perimeter vertices in mm: [x0,y0, x1,y1 …] */
    perimeter: number[];
    floorThickness:   number;   // mm
    ceilingThickness: number;   // mm
    roomHeight:       number;   // mm
}

// ─── Constants ────────────────────────────────────────────────────────────────

const SCALE = 1 / 1000;   // mm → metres
const EPS   = 0.001;

// ─────────────────────────────────────────────────────────────────────────────
// Wall geometry builder (pure arrays, zero Three.js)
// ─────────────────────────────────────────────────────────────────────────────

function sc(v: number) { return v * SCALE; }

function normalInline(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
): [number, number, number] {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return [nx / len, ny / len, nz / len];
}

function buildWallGeometry(params: WallBuildParams): GeoBuffers {
    const { points, height, holes } = params;
    if (points.length < 8) return emptyBuffers();

    const H = sc(height);
    const p0x = sc(points[0]), p0z = sc(points[1]);
    const p1x = sc(points[2]), p1z = sc(points[3]);
    const p2x = sc(points[4]), p2z = sc(points[5]);
    const p3x = sc(points[6]), p3z = sc(points[7]);

    const verts: number[] = [];
    const norms: number[] = [];
    const uvs:   number[] = [];
    const idx0:  number[] = [];
    const idx1:  number[] = [];
    const idx2:  number[] = [];
    let vi = 0;

    const addQuad = (
        v0x: number, v0y: number, v0z: number,
        v1x: number, v1y: number, v1z: number,
        v2x: number, v2y: number, v2z: number,
        v3x: number, v3y: number, v3z: number,
        group: 0 | 1 | 2,
        u0: number, _v0: number,
        u1: number, _v1: number,
        u2: number, _v2: number,
        u3: number, _v3: number,
    ) => {
        const s = vi;
        verts.push(v0x, v0y, v0z, v1x, v1y, v1z, v2x, v2y, v2z, v3x, v3y, v3z);
        const [nx, ny, nz] = normalInline(v0x, v0y, v0z, v1x, v1y, v1z, v3x, v3y, v3z);
        norms.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
        uvs.push(u0, _v0, u1, _v1, u2, _v2, u3, _v3);
        const arr = group === 0 ? idx0 : group === 1 ? idx1 : idx2;
        arr.push(s, s + 1, s + 2, s, s + 2, s + 3);
        vi += 4;
    };

    // Centre-line
    const cx0 = (p0x + p3x) / 2, cz0 = (p0z + p3z) / 2;
    const cx1 = (p1x + p2x) / 2, cz1 = (p1z + p2z) / 2;
    const cdx = cx1 - cx0, cdz = cz1 - cz0;
    const cLen = Math.sqrt(cdx * cdx + cdz * cdz);
    if (cLen < EPS) return emptyBuffers();

    const ux = cdx / cLen, uz = cdz / cLen;

    // Build split list
    const raw: number[] = [0, cLen];
    for (const h of holes) {
        const center = sc(h.offset);
        const hw = sc(h.width) / 2;
        const s = Math.max(0, center - hw);
        const e = Math.min(cLen, center + hw);
        if (e - s > EPS) { raw.push(s, e); }
    }
    raw.sort((a, b) => a - b);
    const splits: number[] = [raw[0]];
    for (let i = 1; i < raw.length; i++) {
        if (raw[i] - splits[splits.length - 1] > EPS) splits.push(raw[i]);
    }

    // Profile helper
    const getProfile = (u: number) => {
        if (u <= EPS) return { ox: p0x, oz: p0z, ix: p3x, iz: p3z };
        if (u >= cLen - EPS) return { ox: p1x, oz: p1z, ix: p2x, iz: p2z };
        const mx = cx0 + ux * u, mz = cz0 + uz * u;
        const odx = p1x - p0x, odz = p1z - p0z;
        const dotO = odx * ux + odz * uz;
        let ox = mx, oz = mz;
        if (Math.abs(dotO) > 1e-6) { const t = ((mx - p0x) * ux + (mz - p0z) * uz) / dotO; ox = p0x + t * odx; oz = p0z + t * odz; }
        const idx2 = p2x - p3x, idz = p2z - p3z;
        const dotI = idx2 * ux + idz * uz;
        let ix = mx, iz = mz;
        if (Math.abs(dotI) > 1e-6) { const t = ((mx - p3x) * ux + (mz - p3z) * uz) / dotI; ix = p3x + t * idx2; iz = p3z + t * idz; }
        return { ox, oz, ix, iz };
    };

    const buildBlock = (
        r1: number, r2: number, yMin: number, yMax: number,
        faces: { outer: boolean; inner: boolean; top: boolean; bot: boolean },
        c: { o0x: number; o0z: number; o1x: number; o1z: number; i0x: number; i0z: number; i1x: number; i1z: number },
    ) => {
        const ux1 = r1, ux2 = r2;
        const uv1 = yMin / H, uv2 = yMax / H;
        if (faces.outer) addQuad(c.o0x, yMin, c.o0z, c.o1x, yMin, c.o1z, c.o1x, yMax, c.o1z, c.o0x, yMax, c.o0z, 0, ux1, uv1, ux2, uv1, ux2, uv2, ux1, uv2);
        if (faces.inner) addQuad(c.i1x, yMin, c.i1z, c.i0x, yMin, c.i0z, c.i0x, yMax, c.i0z, c.i1x, yMax, c.i1z, 1, ux2, uv1, ux1, uv1, ux1, uv2, ux2, uv2);
        if (faces.top)   addQuad(c.o0x, yMax, c.o0z, c.i0x, yMax, c.i0z, c.i1x, yMax, c.i1z, c.o1x, yMax, c.o1z, 2, ux1, 0, ux1, 1, ux2, 1, ux2, 0);
        if (faces.bot)   addQuad(c.o0x, yMin, c.o0z, c.o1x, yMin, c.o1z, c.i1x, yMin, c.i1z, c.i0x, yMin, c.i0z, 2, ux1, 0, ux2, 0, ux2, 1, ux1, 1);
    };

    const segCount = splits.length - 1;
    for (let i = 0; i < segCount; i++) {
        const u1 = splits[i], u2 = splits[i + 1];
        if (u2 - u1 < EPS) continue;
        const r1 = u1 / cLen, r2 = u2 / cLen;
        const uMid = (u1 + u2) / 2;
        const pr1 = getProfile(u1), pr2 = getProfile(u2);
        const c = { o0x: pr1.ox, o0z: pr1.oz, o1x: pr2.ox, o1z: pr2.oz, i0x: pr1.ix, i0z: pr1.iz, i1x: pr2.ix, i1z: pr2.iz };

        const hole = holes.find(h => { const center = sc(h.offset); const hw = sc(h.width) / 2; return uMid >= center - hw && uMid <= center + hw; });

        if (hole) {
            const sill = sc(hole.altitude);
            const hTop = sill + sc(hole.height);
            if (sill > EPS)      buildBlock(r1, r2, 0, sill, { outer: true, inner: true, top: true,  bot: false }, c);
            if (hTop < H - EPS)  buildBlock(r1, r2, hTop, H, { outer: true, inner: true, top: true,  bot: false }, c);
            // Jambs + header + sill face
            addQuad(c.o0x, sill, c.o0z, c.i0x, sill, c.i0z, c.i0x, hTop, c.i0z, c.o0x, hTop, c.o0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            addQuad(c.i1x, sill, c.i1z, c.o1x, sill, c.o1z, c.o1x, hTop, c.o1z, c.i1x, hTop, c.i1z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            addQuad(c.o0x, hTop, c.o0z, c.o1x, hTop, c.o1z, c.i1x, hTop, c.i1z, c.i0x, hTop, c.i0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            if (sill > EPS) addQuad(c.i0x, sill, c.i0z, c.i1x, sill, c.i1z, c.o1x, sill, c.o1z, c.o0x, sill, c.o0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
        } else {
            buildBlock(r1, r2, 0, H, { outer: true, inner: true, top: true, bot: false }, c);
        }

        // End caps
        if (i === 0)           addQuad(c.i0x, 0, c.i0z, c.o0x, 0, c.o0z, c.o0x, H, c.o0z, c.i0x, H, c.i0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
        if (i === segCount - 1) addQuad(c.o1x, 0, c.o1z, c.i1x, 0, c.i1z, c.i1x, H, c.i1z, c.o1x, H, c.o1z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
    }

    const allIdx = [...idx0, ...idx1, ...idx2];
    return {
        position: new Float32Array(verts),
        normal:   new Float32Array(norms),
        uv:       new Float32Array(uvs),
        index:    new Uint32Array(allIdx),
        groups: [
            0,        idx0.length, 0,
            idx0.length, idx1.length, 1,
            idx0.length + idx1.length, idx2.length, 2,
        ],
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Area (floor / ceiling) — earcut triangulation, no Three.js needed
// ─────────────────────────────────────────────────────────────────────────────

/** Tiny earcut for convex+simple polygons. Works for all typical room shapes. */
function earcut(flat: number[], dim = 2): number[] {
    const n = flat.length / dim;
    if (n < 3) return [];

    // Build index array
    const result: number[] = [];
    const remaining = Array.from({ length: n }, (_, i) => i);

    const px = (i: number) => flat[i * dim];
    const py = (i: number) => flat[i * dim + 1];

    const area2 = (a: number, b: number, c: number) =>
        (px(b) - px(a)) * (py(c) - py(a)) - (px(c) - px(a)) * (py(b) - py(a));

    const isInsideTriangle = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, px2: number, py2: number) => {
        const d1 = (px2 - bx) * (ay - by) - (ax - bx) * (py2 - by);
        const d2 = (px2 - cx) * (by - cy) - (bx - cx) * (py2 - cy);
        const d3 = (px2 - ax) * (cy - ay) - (cx - ax) * (py2 - ay);
        const has_neg = (d1 < 0) || (d2 < 0) || (d3 < 0);
        const has_pos = (d1 > 0) || (d2 > 0) || (d3 > 0);
        return !(has_neg && has_pos);
    };

    let iters = 0;
    while (remaining.length >= 3 && iters++ < remaining.length * remaining.length + 10) {
        let earFound = false;
        for (let i = 0; i < remaining.length; i++) {
            const prev = remaining[(i - 1 + remaining.length) % remaining.length];
            const curr = remaining[i];
            const next = remaining[(i + 1) % remaining.length];

            if (area2(prev, curr, next) <= 0) continue; // Not a left turn (not an ear)

            // Check no other vertex is inside this triangle
            let clean = true;
            for (let j = 0; j < remaining.length; j++) {
                const v = remaining[j];
                if (v === prev || v === curr || v === next) continue;
                if (isInsideTriangle(px(prev), py(prev), px(curr), py(curr), px(next), py(next), px(v), py(v))) {
                    clean = false;
                    break;
                }
            }

            if (clean) {
                result.push(prev, curr, next);
                remaining.splice(i, 1);
                earFound = true;
                break;
            }
        }
        if (!earFound) break;
    }

    return result;
}

function buildAreaGeometry(perimeter: number[], thicknessMm: number): GeoBuffers {
    const n = perimeter.length / 2;
    if (n < 3) return emptyBuffers();

    const thick = sc(thicknessMm);

    // Perimeter in Three.js coords: mm-x → x, mm-y → -z (flip y→z axis)
    const xs = new Float32Array(n);
    const zs = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        xs[i] = sc(perimeter[i * 2]);
        zs[i] = sc(perimeter[i * 2 + 1]);   // scene_y → world_z  (positive, matches wall builder)
    }

    // Flatten for earcut (2D XZ plane)
    const flat2D: number[] = [];
    for (let i = 0; i < n; i++) { flat2D.push(xs[i], zs[i]); }

    const triIdx = earcut(flat2D, 2);
    if (triIdx.length === 0) return emptyBuffers();

    const verts:  number[] = [];
    const norms:  number[] = [];
    const uvArr:  number[] = [];
    const idx:    number[] = [];

    let vi = 0;

    // ── Top face (y = thick) ──────────────────────────────────────────────────
    if (thick > EPS) {
        const topStart = vi;
        for (let i = 0; i < n; i++) {
            verts.push(xs[i], thick, zs[i]);
            norms.push(0, 1, 0);
            uvArr.push(xs[i], zs[i]);
        }
        for (const t of triIdx) idx.push(topStart + t);
        vi += n;
    }

    // ── Bottom face (y = 0) ───────────────────────────────────────────────────
    if (thick > EPS) {
        const botStart = vi;
        for (let i = 0; i < n; i++) {
            verts.push(xs[i], 0, zs[i]);
            norms.push(0, -1, 0);
            uvArr.push(xs[i], zs[i]);
        }
        for (let i = 0; i < triIdx.length; i += 3) {
            idx.push(botStart + triIdx[i], botStart + triIdx[i + 2], botStart + triIdx[i + 1]);
        }
        vi += n;
    }

    // ── Side walls ────────────────────────────────────────────────────────
    if (thick > EPS) {
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const x0 = xs[i], z0 = zs[i];
            const x1 = xs[j], z1 = zs[j];
            const dx = x1 - x0, dz = z1 - z0;
            const len = Math.sqrt(dx * dx + dz * dz) || 1;
            const nx = dz / len, nz = -dx / len;

            const s = vi;
            verts.push(x0, 0, z0, x1, 0, z1, x1, thick, z1, x0, thick, z0);
            norms.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
            uvArr.push(0, 0, 1, 0, 1, 1, 0, 1);
            idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
            vi += 4;
        }
    }

    return {
        position: new Float32Array(verts),
        normal:   new Float32Array(norms),
        uv:       new Float32Array(uvArr),
        index:    new Uint32Array(idx),
        groups:   [0, idx.length, 0],
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function emptyBuffers(): GeoBuffers {
    return {
        position: new Float32Array(0),
        normal:   new Float32Array(0),
        uv:       new Float32Array(0),
        index:    new Uint32Array(0),
        groups:   [],
    };
}

function transferList(b: GeoBuffers): ArrayBuffer[] {
    return [b.position.buffer as ArrayBuffer, b.normal.buffer as ArrayBuffer, b.uv.buffer as ArrayBuffer, b.index.buffer as ArrayBuffer];
}

// ─────────────────────────────────────────────────────────────────────────────
// Chunk geometry merge (pure typed arrays — no Three.js)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Merges an array of GeoBuffers into a single set of typed arrays.
 * Returns null when all inputs are empty.
 *
 * The group structure from each wall is preserved but re-indexed so that
 * material indices remain 0=outer, 1=inner, 2=top across the whole chunk.
 */
function mergeGeoBuffers(buffers: GeoBuffers[]): {
    pos:    Float32Array;
    norm:   Float32Array;
    uv:     Float32Array;
    idx:    Uint32Array;
    groups: number[];
} | null {
    let totalVerts  = 0;
    let totalIdx    = 0;

    for (const b of buffers) {
        totalVerts += b.position.length / 3;
        totalIdx   += b.index.length;
    }

    if (totalVerts === 0) return null;

    const pos    = new Float32Array(totalVerts * 3);
    const norm   = new Float32Array(totalVerts * 3);
    const uv     = new Float32Array(totalVerts * 2);
    const idx    = new Uint32Array(totalIdx);
    const groups: number[] = [];

    let vCursor  = 0;   // vertex offset in output (element count, not byte)
    let iCursor  = 0;   // index offset in output

    // We use a two-pass approach:
    // Pass 1 — write verts/indices, collect groups keyed by matIdx (merged across walls)
    // because chunk uses one mesh with 3 materials, same as individual walls.
    // Instead of per-wall groups, we emit one group per material per chunk.

    // Accumulate index sub-arrays per material index
    const matIdxArrays = new Map<number, number[]>();

    for (const b of buffers) {
        const vOff = vCursor;

        // Copy vertex data
        pos.set(b.position, vCursor * 3);
        norm.set(b.normal,  vCursor * 3);
        uv.set(b.uv,        vCursor * 2);
        vCursor += b.position.length / 3;

        // Re-index triangles per material
        for (let g = 0; g < b.groups.length; g += 3) {
            const gStart  = b.groups[g];
            const gCount  = b.groups[g + 1];
            const matIdx  = b.groups[g + 2];

            if (!matIdxArrays.has(matIdx)) matIdxArrays.set(matIdx, []);
            const arr = matIdxArrays.get(matIdx)!;

            for (let i = gStart; i < gStart + gCount; i++) {
                arr.push(b.index[i] + vOff);
            }
        }
    }

    // Now write merged indices in material order and build groups
    const sortedMats = [...matIdxArrays.keys()].sort((a, b) => a - b);
    for (const matIdx of sortedMats) {
        const indices = matIdxArrays.get(matIdx)!;
        const start   = iCursor;
        for (let i = 0; i < indices.length; i++) {
            idx[iCursor++] = indices[i];
        }
        groups.push(start, indices.length, matIdx);
    }

    return { pos, norm, uv, idx, groups };
}

// ─────────────────────────────────────────────────────────────────────────────
// Worker message handler
// ─────────────────────────────────────────────────────────────────────────────

const pending = new Set<string>();

self.onmessage = (e: MessageEvent) => {
    const { type, id, chunkId } = e.data;

    switch (type) {
        case 'BUILD_WALL': {
            const { params } = e.data;
            if (!pending.has(id)) pending.add(id);
            try {
                const buffers = buildWallGeometry(params as WallBuildParams);
                pending.delete(id);
                (self as any).postMessage({ type: 'WALL_DONE', id, buffers }, transferList(buffers));
            } catch (err: any) {
                pending.delete(id);
                (self as any).postMessage({ type: 'ERROR', id, message: String(err?.message ?? err) });
            }
            break;
        }

        case 'BUILD_AREA': {
            const { params } = e.data;
            if (!pending.has(id)) pending.add(id);
            try {
                const p = params as AreaBuildParams;
                const floorBuffers  = buildAreaGeometry(p.perimeter, p.floorThickness);
                const ceilBuffers   = buildAreaGeometry(p.perimeter, p.ceilingThickness);
                pending.delete(id);
                (self as any).postMessage(
                    { type: 'AREA_DONE', id, floorBuffers, ceilBuffers },
                    [...transferList(floorBuffers), ...transferList(ceilBuffers)],
                );
            } catch (err: any) {
                pending.delete(id);
                (self as any).postMessage({ type: 'ERROR', id, message: String(err?.message ?? err) });
            }
            break;
        }

        case 'BUILD_CHUNK': {
            // ── Merged chunk geometry ────────────────────────────────────
            // Build each wall individually then merge. LOD level controls
            // how much detail each wall has (LOD 2 = simplified, no holes).
            const { walls, lodLevel = 0 } = e.data as {
                chunkId: string;
                walls: Array<{
                    id: string;
                    points: number[];
                    height: number;
                    holes: HoleParam[];
                }>;
                lodLevel: 0 | 1 | 2;
            };

            try {
                const wallBuffers: GeoBuffers[] = [];

                for (const w of walls) {
                    const params: WallBuildParams = {
                        points: w.points,
                        height: w.height,
                        // LOD 1 → skip holes (faster + fewer tris)
                        // LOD 2 → skip holes, simplified geometry
                        holes: lodLevel === 0 ? w.holes : [],
                    };
                    wallBuffers.push(buildWallGeometry(params));
                }

                const merged = mergeGeoBuffers(wallBuffers);

                if (!merged) {
                    // Empty chunk — send empty arrays so the main thread removes the mesh
                    const empty = new Float32Array(0);
                    const emptyIdx = new Uint32Array(0);
                    (self as any).postMessage(
                        {
                            type: 'CHUNK_DONE',
                            chunkId,
                            wallPos: empty, wallNorm: empty, wallUV: empty, wallIdx: emptyIdx,
                            wallGroups: [],
                        },
                        [empty.buffer, emptyIdx.buffer],
                    );
                    break;
                }

                const { pos, norm, uv, idx, groups } = merged;
                (self as any).postMessage(
                    {
                        type: 'CHUNK_DONE',
                        chunkId,
                        wallPos: pos, wallNorm: norm, wallUV: uv, wallIdx: idx,
                        wallGroups: groups,
                    },
                    [pos.buffer, norm.buffer, uv.buffer, idx.buffer],
                );
            } catch (err: any) {
                (self as any).postMessage({
                    type: 'ERROR',
                    id: chunkId,
                    message: `BUILD_CHUNK error: ${String(err?.message ?? err)}`,
                });
            }
            break;
        }

        case 'CLEAR_ALL':
            pending.clear();
            break;
    }
};
