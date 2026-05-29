import type { WireHole } from '../../protocol';
import { sc, normalInline, emptyBuffers, type GeoBuffers, EPS } from '../common/Utils';

export function buildWallGeometry(points: number[], height: number, holes: WireHole[], customHeight?: { left: number; center: number; right: number; centerX?: number } | null): GeoBuffers {
    if (points.length < 8) return emptyBuffers();
    const H = sc(height);
    const p0x = sc(points[0]), p0z = sc(points[1]);
    const p1x = sc(points[2]), p1z = sc(points[3]);
    const p2x = sc(points[4]), p2z = sc(points[5]);
    const p3x = sc(points[6]), p3z = sc(points[7]);

    const cx0 = (p0x + p3x) / 2, cz0 = (p0z + p3z) / 2;
    const cx1 = (p1x + p2x) / 2, cz1 = (p1z + p2z) / 2;
    const cdx = cx1 - cx0, cdz = cz1 - cz0;
    const cLen = Math.sqrt(cdx * cdx + cdz * cdz);
    if (cLen < EPS) return emptyBuffers();
    const ux = cdx / cLen, uz = cdz / cLen;

    let getH = (_u: number) => H;
    if (customHeight) {
        const hL = sc(customHeight.left);
        const hC = sc(customHeight.center);
        const hR = sc(customHeight.right);
        const cx = customHeight.centerX !== undefined ? sc(customHeight.centerX) : cLen / 2;
        getH = (u: number) => {
            if (u <= cx) {
                if (cx < EPS) return hL;
                return hL + (hC - hL) * (u / cx);
            } else {
                const rem = cLen - cx;
                if (rem < EPS) return hC;
                return hC + (hR - hC) * ((u - cx) / rem);
            }
        };
    }

    const verts: number[] = [], norms: number[] = [], uvs: number[] = [];
    const idx0: number[] = [], idx1: number[] = [], idx2: number[] = [];
    let vi = 0;

    const addQuad = (
        v0x: number, v0y: number, v0z: number, v1x: number, v1y: number, v1z: number,
        v2x: number, v2y: number, v2z: number, v3x: number, v3y: number, v3z: number,
        group: 0 | 1 | 2,
        u0: number, _v0: number, u1: number, _v1: number, u2: number, _v2: number, u3: number, _v3: number,
    ) => {
        const s = vi;
        verts.push(v0x, v0y, v0z, v1x, v1y, v1z, v2x, v2y, v2z, v3x, v3y, v3z);
        let [nx, ny, nz] = normalInline(v0x, v0y, v0z, v1x, v1y, v1z, v3x, v3y, v3z);
        if (nx === 0 && ny === 0 && nz === 0) {
            [nx, ny, nz] = normalInline(v0x, v0y, v0z, v1x, v1y, v1z, v2x, v2y, v2z);
        }
        if (nx === 0 && ny === 0 && nz === 0) {
            [nx, ny, nz] = normalInline(v1x, v1y, v1z, v2x, v2y, v2z, v3x, v3y, v3z);
        }
        norms.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
        uvs.push(u0, _v0, u1, _v1, u2, _v2, u3, _v3);
        (group === 0 ? idx0 : group === 1 ? idx1 : idx2).push(s, s + 1, s + 2, s, s + 2, s + 3);
        vi += 4;
    };

    // We already moved these lines to the top in previous step, so delete the duplicated ones here.

    const raw: number[] = [0, cLen];
    for (const h of holes) {
        const center = sc(h.offset), hw = sc(h.width) / 2;
        const s = Math.max(0, center - hw), e = Math.min(cLen, center + hw);
        if (e - s > EPS) raw.push(s, e);
    }
    if (customHeight) {
        const cx = customHeight.centerX !== undefined ? sc(customHeight.centerX) : cLen / 2;
        if (cx > EPS && cx < cLen - EPS) raw.push(cx);
    }
    raw.sort((a, b) => a - b);
    const splits: number[] = [raw[0]];
    for (let i = 1; i < raw.length; i++) {
        if (raw[i] - splits[splits.length - 1] > EPS) splits.push(raw[i]);
    }

    const getProfile = (u: number) => {
        if (u <= EPS) return { ox: p0x, oz: p0z, ix: p3x, iz: p3z };
        if (u >= cLen - EPS) return { ox: p1x, oz: p1z, ix: p2x, iz: p2z };
        const mx = cx0 + ux * u, mz = cz0 + uz * u;
        const odx = p1x - p0x, odz = p1z - p0z;
        const dotO = odx * ux + odz * uz;
        let ox = mx, oz = mz;
        if (Math.abs(dotO) > 1e-6) { const t = ((mx - p0x) * ux + (mz - p0z) * uz) / dotO; ox = p0x + t * odx; oz = p0z + t * odz; }
        const idx2v = p2x - p3x, idz = p2z - p3z;
        const dotI = idx2v * ux + idz * uz;
        let ix = mx, iz = mz;
        if (Math.abs(dotI) > 1e-6) { const t = ((mx - p3x) * ux + (mz - p3z) * uz) / dotI; ix = p3x + t * idx2v; iz = p3z + t * idz; }
        return { ox, oz, ix, iz };
    };

    const buildBlock = (
        r1: number, r2: number, yMin: number, yMax1: number, yMax2: number,
        faces: { outer: boolean; inner: boolean; top: boolean },
        c: { o0x: number; o0z: number; o1x: number; o1z: number; i0x: number; i0z: number; i1x: number; i1z: number },
    ) => {
        const uv1 = yMin, uv2_1 = yMax1, uv2_2 = yMax2;
        if (faces.outer) addQuad(c.o0x, yMin, c.o0z, c.o1x, yMin, c.o1z, c.o1x, yMax2, c.o1z, c.o0x, yMax1, c.o0z, 0, r1, uv2_1, r2, uv2_2, r2, uv1, r1, uv1);
        if (faces.inner) {
            const iu1 = cLen - r1;
            const iu2 = cLen - r2;
            addQuad(c.i1x, yMin, c.i1z, c.i0x, yMin, c.i0z, c.i0x, yMax1, c.i0z, c.i1x, yMax2, c.i1z, 1, iu2, uv2_2, iu1, uv2_1, iu1, uv1, iu2, uv1);
        }
        if (faces.top) addQuad(c.o0x, yMax1, c.o0z, c.o1x, yMax2, c.o1z, c.i1x, yMax2, c.i1z, c.i0x, yMax1, c.i0z, 2, r1, 0, r2, 0, r2, 1, r1, 1);
    };

    const segCount = splits.length - 1;
    for (let i = 0; i < segCount; i++) {
        const u1 = splits[i], u2 = splits[i + 1];
        if (u2 - u1 < EPS) continue;
        const r1 = u1, r2 = u2; // World-space U coordination (meters)
        const uMid = (u1 + u2) / 2;
        const pr1 = getProfile(u1), pr2 = getProfile(u2);
        const c = { o0x: pr1.ox, o0z: pr1.oz, o1x: pr2.ox, o1z: pr2.oz, i0x: pr1.ix, i0z: pr1.iz, i1x: pr2.ix, i1z: pr2.iz };

        const H1 = getH(u1);
        const H2 = getH(u2);

        const getHole = (u: number) => {
            if (u < 0) return undefined;
            return holes.find(h => { 
                const center = sc(h.offset); 
                const hw = sc(h.width) / 2; 
                return u >= center - hw - EPS && u <= center + hw + EPS; 
            });
        };

        const prevMid = i > 0 ? (splits[i - 1] + splits[i]) / 2 : -1;
        const nextMid = i < segCount - 1 ? (splits[i + 1] + splits[i + 2]) / 2 : -1;

        const hole = getHole(uMid);
        const prevHole = getHole(prevMid);
        const nextHole = getHole(nextMid);

        if (hole) {
            const sill = sc(hole.altitude), hTop = sill + sc(hole.height);
            if (sill > EPS) buildBlock(r1, r2, 0, sill, sill, { outer: true, inner: true, top: true }, c);
            if (hTop < H1 - EPS || hTop < H2 - EPS) buildBlock(r1, r2, hTop, Math.max(hTop, H1), Math.max(hTop, H2), { outer: true, inner: true, top: true }, c);
            
            const drawLeftFace = !prevHole || prevHole.id !== hole.id;
            const drawRightFace = !nextHole || nextHole.id !== hole.id;

            if (drawLeftFace) {
                addQuad(c.o0x, sill, c.o0z, c.i0x, sill, c.i0z, c.i0x, hTop, c.i0z, c.o0x, hTop, c.o0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            }
            if (drawRightFace) {
                addQuad(c.i1x, sill, c.i1z, c.o1x, sill, c.o1z, c.o1x, hTop, c.o1z, c.i1x, hTop, c.i1z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            }

            addQuad(c.o0x, hTop, c.o0z, c.o1x, hTop, c.o1z, c.i1x, hTop, c.i1z, c.i0x, hTop, c.i0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
            if (sill > EPS) addQuad(c.i0x, sill, c.i0z, c.i1x, sill, c.i1z, c.o1x, sill, c.o1z, c.o0x, sill, c.o0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
        } else {
            buildBlock(r1, r2, 0, H1, H2, { outer: true, inner: true, top: true }, c);
        }
        if (i === 0) addQuad(c.i0x, 0, c.i0z, c.o0x, 0, c.o0z, c.o0x, H1, c.o0z, c.i0x, H1, c.i0z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
        if (i === segCount - 1) addQuad(c.o1x, 0, c.o1z, c.i1x, 0, c.i1z, c.i1x, H2, c.i1z, c.o1x, H2, c.o1z, 2, 0, 0, 1, 0, 1, 1, 0, 1);
    }

    const allIdx = [...idx0, ...idx1, ...idx2];
    return {
        position: new Float32Array(verts),
        normal: new Float32Array(norms),
        uv: new Float32Array(uvs),
        index: new Uint32Array(allIdx),
        groups: [
            0, idx0.length, 0,
            idx0.length, idx1.length, 1,
            idx0.length + idx1.length, idx2.length, 2,
        ],
    };
}

export function mergeGeoBuffers(buffers: GeoBuffers[]): GeoBuffers | null {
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

    let vCursor  = 0;
    let iCursor  = 0;

    const matIdxArrays = new Map<number, number[]>();

    for (const b of buffers) {
        const vOff = vCursor;

        pos.set(b.position, vCursor * 3);
        norm.set(b.normal,  vCursor * 3);
        uv.set(b.uv,        vCursor * 2);
        vCursor += b.position.length / 3;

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

    const sortedMats = [...matIdxArrays.keys()].sort((a, b) => a - b);
    for (const matIdx of sortedMats) {
        const indices = matIdxArrays.get(matIdx)!;
        const start   = iCursor;
        for (let i = 0; i < indices.length; i++) {
            idx[iCursor++] = indices[i];
        }
        groups.push(start, indices.length, matIdx);
    }

    return { position: pos, normal: norm, uv, index: idx, groups };
}
