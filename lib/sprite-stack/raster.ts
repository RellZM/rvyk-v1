import {
  BAYER4,
  MAT_CHROME,
  MAT_GLASS,
  MAT_SATIN,
  clamp,
  mulVec3,
  packRgba,
} from "./math";
import type {
  DecodedDecal,
  Light,
  Mat3,
  PartTransform,
  RasterContext,
  ShadeFn,
  Stage,
  Vec3,
  Volume,
  VolumeInstance,
} from "./types";

function buildCelLut(vol: Volume, amb: number, emiBoost: number): Uint32Array {
  const { palRgb, palCount } = vol;
  const lut =
    vol._celLut && vol._celLut.length === palCount * 5
      ? vol._celLut
      : new Uint32Array(palCount * 5);
  const b0 = 0.73 * amb;
  const b1 = 0.87 * amb;
  const b2 = 1.01 * amb;
  const b3 = 1.14 * amb;
  for (let p = 0; p < palCount; p++) {
    const r = palRgb[p * 3];
    const g = palRgb[p * 3 + 1];
    const b = palRgb[p * 3 + 2];
    const o = p * 5;
    lut[o] = packRgba(clamp(Math.round(r * b0), 0, 255), clamp(Math.round(g * b0), 0, 255), clamp(Math.round(b * b0), 0, 255));
    lut[o + 1] = packRgba(clamp(Math.round(r * b1), 0, 255), clamp(Math.round(g * b1), 0, 255), clamp(Math.round(b * b1), 0, 255));
    lut[o + 2] = packRgba(clamp(Math.round(r * b2), 0, 255), clamp(Math.round(g * b2), 0, 255), clamp(Math.round(b * b2), 0, 255));
    lut[o + 3] = packRgba(clamp(Math.round(r * b3), 0, 255), clamp(Math.round(g * b3), 0, 255), clamp(Math.round(b * b3), 0, 255));
    lut[o + 4] = packRgba(
      Math.min(255, Math.round(r * emiBoost + 16)),
      Math.min(255, Math.round(g * emiBoost + 12)),
      Math.min(255, Math.round(b * emiBoost + 8)),
    );
  }
  vol._celLut = lut;
  vol._celAmb = amb;
  vol._celEmi = emiBoost;
  return lut;
}

export function defaultShadeVoxel(
  r8: number,
  g8: number,
  b8: number,
  wnx: number,
  wny: number,
  wnz: number,
  matId: number,
  isEmi: number,
  light: Light,
): number {
  if (isEmi) {
    const boost = light.emissiveBoost ?? 1.12;
    return packRgba(
      Math.min(255, Math.round(r8 * boost + 16)),
      Math.min(255, Math.round(g8 * boost + 12)),
      Math.min(255, Math.round(b8 * boost + 8)),
    );
  }
  const ndl = clamp(wnx * light.lx + wny * light.ly + wnz * light.lz, -1, 1);
  const amb = light.ambient ?? 1;
  const cel = (ndl > 0.52 ? 1.14 : ndl > 0.12 ? 1.01 : ndl > -0.34 ? 0.87 : 0.73) * amb;
  const ndh = clamp(wnx * light.hx + wny * light.hy + wnz * light.hz, 0, 1);
  let spec = 0;
  if (matId === MAT_SATIN && ndh > 0.85) spec = 18;
  else if (matId === MAT_CHROME && ndh > 0.8) spec = ndh > 0.9 ? 50 : 22;
  else if (matId === MAT_GLASS && ndh > 0.88) spec = 48;
  return packRgba(
    clamp(Math.round(r8 * cel + spec), 0, 255),
    clamp(Math.round(g8 * cel + spec * 0.98), 0, 255),
    clamp(Math.round(b8 * cel + spec * 1.02), 0, 255),
  );
}

function rasterSlicePlane(
  stage: Stage,
  vol: Volume,
  M: Mat3,
  bx: number,
  by: number,
  bz: number,
  partId: number,
  originX: number,
  originY: number,
  squash: number,
  lift: number,
  light: Light,
  shadeFn: ShadeFn,
  uCol: number,
  vCol: number,
  sCol: number,
  sLen: number,
  sStep: number,
  strideU: number,
  strideV: number,
  strideS: number,
  boundsArr: Int16Array,
  nonEmptyArr: Uint8Array,
) {
  const { aw, ah, buf32, zBuf, idBuf, emiBuf } = stage;
  const { voxId, vPal, vNorm, vMeta, palRgb, hasSpec, hasEmi } = vol;
  const { sinE, cosE } = light;

  const A11 = M[uCol];
  const A12 = M[vCol];
  const A21 = M[3 + uCol] * squash - M[6 + uCol] * lift;
  const A22 = M[3 + vCol] * squash - M[6 + vCol] * lift;
  const det = A11 * A22 - A12 * A21;
  if (Math.abs(det) < 0.08) return;

  const invDet = 1 / det;
  const duDx = A22 * invDet;
  const duDy = -A12 * invDet;
  const dvDx = -A21 * invDet;
  const dvDy = A11 * invDet;

  const ddDu = M[3 + uCol] * cosE + M[6 + uCol] * sinE;
  const ddDv = M[3 + vCol] * cosE + M[6 + vCol] * sinE;
  const ddDx = ddDu * duDx + ddDv * dvDx;
  const ddDy = ddDu * duDy + ddDv * dvDy;
  const ddDs = M[3 + sCol] * cosE + M[6 + sCol] * sinE;

  const duDxFp = Math.round(duDx * 65536);
  const dvDxFp = Math.round(dvDx * 65536);

  const steps = Math.floor((sLen - 0.01) / sStep);
  const reverse = ddDs >= 0;
  const sStart = reverse ? steps : 0;
  const sEnd = reverse ? -1 : steps + 1;
  const sDir = reverse ? -1 : 1;

  const isDefaultShade = shadeFn === defaultShadeVoxel;
  const amb = light.ambient ?? 1;
  const emiBoost = light.emissiveBoost ?? 1.12;
  const celLut = isDefaultShade
    ? vol._celAmb === amb && vol._celEmi === emiBoost && vol._celLut
      ? vol._celLut
      : buildCelLut(vol, amb, emiBoost)
    : null;

  const inv127 = 1 / 127;
  const llx = (M[0] * light.lx + M[3] * light.ly + M[6] * light.lz) * inv127;
  const lly = (M[1] * light.lx + M[4] * light.ly + M[7] * light.lz) * inv127;
  const llz = (M[2] * light.lx + M[5] * light.ly + M[8] * light.lz) * inv127;
  const lhx = (M[0] * light.hx + M[3] * light.hy + M[6] * light.hz) * inv127;
  const lhy = (M[1] * light.hx + M[4] * light.hy + M[7] * light.hz) * inv127;
  const lhz = (M[2] * light.hx + M[5] * light.hy + M[8] * light.hz) * inv127;

  const flatNdl = M[2] * light.lx + M[5] * light.ly + M[8] * light.lz;
  const flatNdh = M[2] * light.hx + M[5] * light.hy + M[8] * light.hz;
  const flatBand = flatNdl > 0.52 ? 3 : flatNdl > 0.12 ? 2 : flatNdl > -0.34 ? 1 : 0;

  const padX = 0.5 * (Math.abs(A11) + Math.abs(A12));
  const padY = 0.5 * (Math.abs(A21) + Math.abs(A22));
  let dMinX = aw, dMinY = ah, dMaxX = -1, dMaxY = -1;

  const fastFlatMatte = isDefaultShade && !vNorm && !hasSpec && !hasEmi && celLut !== null;
  const fastMatte = isDefaultShade && !hasSpec && !hasEmi && vNorm !== null && celLut !== null;
  const b0 = 0.73 * amb, b1 = 0.87 * amb, b2 = 1.01 * amb, b3 = 1.14 * amb;
  const mS0 = M[sCol], mS1 = M[3 + sCol], mS2 = M[6 + sCol];
  const fullId = partId << 7;

  for (let si = sStart; si !== sEnd; si += sDir) {
    const sf = si * sStep;
    const s = Math.min(sLen - 1, Math.floor(sf));
    if (!nonEmptyArr[s]) continue;

    const bOff = s * 4;
    const u0 = boundsArr[bOff], u1 = boundsArr[bOff + 1];
    const v0 = boundsArr[bOff + 2], v1 = boundsArr[bOff + 3];
    const sBase = s * strideS;
    const depthBias = sStep < 0.9 && sf - s > 0.25 ? -0.25 : 0;

    const wx0 = bx + mS0 * sf;
    const wy0 = by + mS1 * sf;
    const wz0 = bz + mS2 * sf;
    const sx0 = originX + wx0;
    const sy0 = originY + wy0 * squash - wz0 * lift;
    const d0 = wy0 * cosE + wz0 * sinE + depthBias;

    const c0x = sx0 + A11 * u0 + A12 * v0, c0y = sy0 + A21 * u0 + A22 * v0;
    const c1x = sx0 + A11 * u1 + A12 * v0, c1y = sy0 + A21 * u1 + A22 * v0;
    const c2x = sx0 + A11 * u0 + A12 * v1, c2y = sy0 + A21 * u0 + A22 * v1;
    const c3x = sx0 + A11 * u1 + A12 * v1, c3y = sy0 + A21 * u1 + A22 * v1;

    const minX = Math.max(1, Math.floor(Math.min(c0x, c1x, c2x, c3x) - padX));
    const maxX = Math.min(aw - 2, Math.ceil(Math.max(c0x, c1x, c2x, c3x) + padX));
    const minY = Math.max(1, Math.floor(Math.min(c0y, c1y, c2y, c3y) - padY));
    const maxY = Math.min(ah - 2, Math.ceil(Math.max(c0y, c1y, c2y, c3y) + padY));
    if (minX > maxX || minY > maxY) continue;

    if (minX < dMinX) dMinX = minX;
    if (minY < dMinY) dMinY = minY;
    if (maxX > dMaxX) dMaxX = maxX;
    if (maxY > dMaxY) dMaxY = maxY;

    const uLo = u0 - 0.5, uHi = u1 + 0.5;
    const vLo = v0 - 0.5, vHi = v1 + 0.5;
    const uMinFp = u0 * 65536, uMaxFp = (u1 + 1) * 65536 - 1;
    const vMinFp = v0 * 65536, vMaxFp = (v1 + 1) * 65536 - 1;

    let uRow = duDx * (minX - sx0) + duDy * (minY - sy0);
    let vRow = dvDx * (minX - sx0) + dvDy * (minY - sy0);
    let dRow = d0 + ddDx * (minX - sx0) + ddDy * (minY - sy0);

    for (let py = minY; py <= maxY; py++, uRow += duDy, vRow += dvDy, dRow += ddDy) {
      let xA = minX, xB = maxX;
      if (duDx > 1e-7) {
        const a = minX + Math.ceil((uLo - uRow) / duDx - 1e-9);
        const b = minX + Math.floor((uHi - uRow) / duDx + 1e-9);
        if (a > xA) xA = a;
        if (b < xB) xB = b;
      } else if (duDx < -1e-7) {
        const a = minX + Math.ceil((uHi - uRow) / duDx - 1e-9);
        const b = minX + Math.floor((uLo - uRow) / duDx + 1e-9);
        if (a > xA) xA = a;
        if (b < xB) xB = b;
      } else if (uRow < uLo || uRow > uHi) {
        continue;
      }
      if (xA > xB) continue;

      if (dvDx > 1e-7) {
        const a = minX + Math.ceil((vLo - vRow) / dvDx - 1e-9);
        const b = minX + Math.floor((vHi - vRow) / dvDx + 1e-9);
        if (a > xA) xA = a;
        if (b < xB) xB = b;
      } else if (dvDx < -1e-7) {
        const a = minX + Math.ceil((vHi - vRow) / dvDx - 1e-9);
        const b = minX + Math.floor((vLo - vRow) / dvDx + 1e-9);
        if (a > xA) xA = a;
        if (b < xB) xB = b;
      } else if (vRow < vLo || vRow > vHi) {
        continue;
      }
      if (xA > xB) continue;

      const skip = xA - minX;
      let uFp = Math.floor((uRow + duDx * skip + 0.5) * 65536);
      let vFp = Math.floor((vRow + dvDx * skip + 0.5) * 65536);
      let depth = dRow + ddDx * skip;
      if (!Number.isFinite(uFp) || !Number.isFinite(vFp)) continue;

      while (xA <= xB && (uFp < uMinFp || uFp > uMaxFp || vFp < vMinFp || vFp > vMaxFp)) {
        if (
          (uFp < uMinFp && duDxFp <= 0) ||
          (uFp > uMaxFp && duDxFp >= 0) ||
          (vFp < vMinFp && dvDxFp <= 0) ||
          (vFp > vMaxFp && dvDxFp >= 0)
        ) {
          xA = xB + 1;
          break;
        }
        xA++;
        uFp += duDxFp;
        vFp += dvDxFp;
        depth += ddDx;
      }
      while (xB >= xA) {
        const span = xB - xA;
        const uE = uFp + duDxFp * span;
        const vE = vFp + dvDxFp * span;
        if (uE >= uMinFp && uE <= uMaxFp && vE >= vMinFp && vE <= vMaxFp) break;
        xB--;
      }
      if (xA > xB) continue;

      const row = py * aw;
      const idxEnd = row + xB;
      if (fastFlatMatte) {
        for (let idx = row + xA; idx <= idxEnd; idx++, uFp += duDxFp, vFp += dvDxFp, depth += ddDx) {
          if (!(depth > zBuf[idx])) continue;
          const sid = voxId[sBase + (uFp >> 16) * strideU + (vFp >> 16) * strideV];
          if (!sid) continue;
          zBuf[idx] = depth;
          buf32[idx] = celLut[vPal[sid] * 5 + flatBand];
          idBuf[idx] = fullId;
          emiBuf[idx] = 0;
        }
      } else if (fastMatte) {
        for (let idx = row + xA; idx <= idxEnd; idx++, uFp += duDxFp, vFp += dvDxFp, depth += ddDx) {
          if (!(depth > zBuf[idx])) continue;
          const sid = voxId[sBase + (uFp >> 16) * strideU + (vFp >> 16) * strideV];
          if (!sid) continue;
          zBuf[idx] = depth;
          const ni = sid * 3;
          const ndl = vNorm[ni] * llx + vNorm[ni + 1] * lly + vNorm[ni + 2] * llz;
          const band = ndl > 0.52 ? 3 : ndl > 0.12 ? 2 : ndl > -0.34 ? 1 : 0;
          buf32[idx] = celLut[vPal[sid] * 5 + band];
          idBuf[idx] = fullId;
          emiBuf[idx] = 0;
        }
      } else if (isDefaultShade && celLut !== null) {
        for (let idx = row + xA; idx <= idxEnd; idx++, uFp += duDxFp, vFp += dvDxFp, depth += ddDx) {
          if (!(depth > zBuf[idx])) continue;
          const sid = voxId[sBase + (uFp >> 16) * strideU + (vFp >> 16) * strideV];
          if (!sid) continue;
          zBuf[idx] = depth;
          idBuf[idx] = fullId;
          const md = vMeta ? vMeta[sid] : 0;
          const pIdx = vPal[sid];
          if (md & 4) {
            buf32[idx] = celLut[pIdx * 5 + 4];
            emiBuf[idx] = 1;
            continue;
          }
          let band = flatBand;
          let ndh = flatNdh;
          if (vNorm) {
            const ni = sid * 3;
            const nx = vNorm[ni], ny = vNorm[ni + 1], nz = vNorm[ni + 2];
            const ndl = nx * llx + ny * lly + nz * llz;
            band = ndl > 0.52 ? 3 : ndl > 0.12 ? 2 : ndl > -0.34 ? 1 : 0;
            ndh = nx * lhx + ny * lhy + nz * lhz;
          }
          let spec = 0;
          const mv = md & 3;
          if (mv > 0) {
            if (mv === 1 && ndh > 0.85) spec = 18;
            else if (mv === 2 && ndh > 0.8) spec = ndh > 0.9 ? 50 : 22;
            else if (mv === 3 && ndh > 0.88) spec = 48;
          }
          if (spec === 0) {
            buf32[idx] = celLut[pIdx * 5 + band];
          } else {
            const cel = band === 3 ? b3 : band === 2 ? b2 : band === 1 ? b1 : b0;
            const po = pIdx * 3;
            const rr = Math.min(255, Math.max(0, (palRgb[po] * cel + spec + 0.5) | 0));
            const gg = Math.min(255, Math.max(0, (palRgb[po + 1] * cel + spec * 0.98 + 0.5) | 0));
            const bb = Math.min(255, Math.max(0, (palRgb[po + 2] * cel + spec * 1.02 + 0.5) | 0));
            buf32[idx] = ((255 << 24) | (bb << 16) | (gg << 8) | rr) >>> 0;
          }
          emiBuf[idx] = 0;
        }
      } else {
        for (let idx = row + xA; idx <= idxEnd; idx++, uFp += duDxFp, vFp += dvDxFp, depth += ddDx) {
          if (!(depth > zBuf[idx])) continue;
          const sid = voxId[sBase + (uFp >> 16) * strideU + (vFp >> 16) * strideV];
          if (!sid) continue;
          zBuf[idx] = depth;
          idBuf[idx] = fullId;
          const po = vPal[sid] * 3;
          let nx = 0, ny = 0, nz = 1;
          if (vNorm) {
            const ni = sid * 3;
            nx = vNorm[ni] * inv127;
            ny = vNorm[ni + 1] * inv127;
            nz = vNorm[ni + 2] * inv127;
          }
          const wnx = M[0] * nx + M[1] * ny + M[2] * nz;
          const wny = M[3] * nx + M[4] * ny + M[5] * nz;
          const wnz = M[6] * nx + M[7] * ny + M[8] * nz;
          const md = vMeta ? vMeta[sid] : 0;
          const ev = (md >> 2) & 1;
          buf32[idx] = shadeFn(palRgb[po], palRgb[po + 1], palRgb[po + 2], wnx, wny, wnz, md & 3, ev, light);
          emiBuf[idx] = ev;
        }
      }
    }
  }

  if (dMaxX >= dMinX) stage.markDirty(dMinX - 1, dMinY - 1, dMaxX + 1, dMaxY + 1);
}

export function drawVolumeInverse(
  stage: Stage,
  vol: Volume,
  inst: VolumeInstance,
  ctx: RasterContext,
): void {
  const { w, l, h, strideZ, sliceBounds, sliceNonEmpty, boundsXZ, nonEmptyXZ, boundsYZ, nonEmptyYZ } = vol;
  const { M, bx, by, bz, partId = 1 } = inst;
  const { originX, originY, squash = 0.75, lift = 1, light, shadeFn = defaultShadeVoxel, planeHysteresis = 0 } = ctx;

  const detXY = M[0] * (M[4] * squash - M[7] * lift) - M[1] * (M[3] * squash - M[6] * lift);
  const detXZ = M[0] * (M[5] * squash - M[8] * lift) - M[2] * (M[3] * squash - M[6] * lift);
  const detYZ = M[1] * (M[5] * squash - M[8] * lift) - M[2] * (M[4] * squash - M[7] * lift);
  const aXY = Math.abs(detXY), aXZ = Math.abs(detXZ), aYZ = Math.abs(detYZ);

  const preferXY = planeHysteresis > 0 && aXY >= planeHysteresis;
  if ((preferXY && aXY >= 0.08) || (aXY >= aXZ && aXY >= aYZ && aXY >= 0.16)) {
    const zStep = preferXY || Math.abs(M[2]) > 0.3 || Math.abs(M[5] * squash - M[8] * lift) > 0.94 ? 0.5 : 1;
    rasterSlicePlane(
      stage, vol, M, bx, by, bz, partId, originX, originY, squash, lift, light, shadeFn,
      0, 1, 2, h, zStep, 1, w, strideZ, sliceBounds, sliceNonEmpty,
    );
  } else if (aXZ >= aYZ && aXZ >= 0.16) {
    const yStep = Math.abs(M[1]) > 0.3 || Math.abs(M[4] * squash - M[7] * lift) > 0.94 ? 0.5 : 1;
    rasterSlicePlane(
      stage, vol, M, bx, by, bz, partId, originX, originY, squash, lift, light, shadeFn,
      0, 2, 1, l, yStep, 1, strideZ, w, boundsXZ, nonEmptyXZ,
    );
  } else if (aYZ >= 0.16) {
    const xStep = Math.abs(M[0]) > 0.3 || Math.abs(M[3] * squash - M[6] * lift) > 0.94 ? 0.5 : 1;
    rasterSlicePlane(
      stage, vol, M, bx, by, bz, partId, originX, originY, squash, lift, light, shadeFn,
      1, 2, 0, w, xStep, w, strideZ, 1, boundsYZ, nonEmptyYZ,
    );
  }
}

export interface DecalDrawOptions {
  Rcam: Mat3;
  center: Vec3;
  originX: number;
  originY: number;
  squash?: number;
  lift?: number;
  light: Light;
  xforms?: Map<string, PartTransform>;
  partId?: number;
  depthOffset?: number;
}

/**
 * Inverse-mapped 2D surface decal rendered into the stage's shared `zBuf`
 * (zero pinholes at 3D tilt; ready for T5 mascot eye expressions).
 */
export function drawDecalInverse(
  stage: Stage,
  decal: DecodedDecal,
  opts: DecalDrawOptions,
): void {
  const {
    Rcam,
    center,
    originX,
    originY,
    squash = 0.75,
    lift = 1,
    light,
    xforms,
    partId = 1,
    depthOffset = 0.6,
  } = opts;

  const xf = decal.part && xforms ? xforms.get(decal.part) : null;
  if (xf && !xf.visible) return;
  const R = xf ? xf.R : ([1, 0, 0, 0, 1, 0, 0, 0, 1] as Mat3);
  const t: Vec3 = xf ? xf.t : [0, 0, 0];
  const [rcx, rcy, rcz] = center;
  const { sinE, cosE } = light;

  const uRig = mulVec3(R, decal.uAxis[0], decal.uAxis[1], decal.uAxis[2]);
  const vRig = mulVec3(R, decal.vAxis[0], decal.vAxis[1], decal.vAxis[2]);
  const nRig: Vec3 = [
    uRig[1] * vRig[2] - uRig[2] * vRig[1],
    uRig[2] * vRig[0] - uRig[0] * vRig[2],
    uRig[0] * vRig[1] - uRig[1] * vRig[0],
  ];
  const nLen = Math.hypot(nRig[0], nRig[1], nRig[2]) || 1;
  nRig[0] /= nLen;
  nRig[1] /= nLen;
  nRig[2] /= nLen;

  const projectVec = (v: Vec3): Vec3 => {
    const [wx, wy, wz] = mulVec3(Rcam, v[0], v[1], v[2]);
    return [wx, wy * squash - wz * lift, wy * cosE + wz * sinE];
  };

  const [ux, uy, uz] = projectVec(uRig);
  const [vx, vy, vz] = projectVec(vRig);
  const det = ux * vy - uy * vx;
  if (Math.abs(det) < 1e-4) return;
  const invDet = 1 / det;

  const rp = mulVec3(R, decal.origin[0], decal.origin[1], decal.origin[2]);
  const basePt: Vec3 = [rp[0] + t[0] - rcx, rp[1] + t[1] - rcy, rp[2] + t[2] - rcz];
  const edgePacked = packRgba(decal.edgeColor[0], decal.edgeColor[1], decal.edgeColor[2]);
  const layers = Math.max(0, decal.thickness | 0);
  const fullId = partId << 7;
  const { aw, ah, buf32, zBuf, idBuf, emiBuf } = stage;

  let dMinX = aw, dMinY = ah, dMaxX = -1, dMaxY = -1;

  for (let pass = layers; pass >= 0; pass--) {
    const isEdge = pass > 0;
    const p3: Vec3 = [
      basePt[0] - nRig[0] * pass * 0.9,
      basePt[1] - nRig[1] * pass * 0.9,
      basePt[2] - nRig[2] * pass * 0.9,
    ];
    const [pSx, pSy, sz0] = projectVec(p3);
    const sx0 = originX + pSx;
    const sy0 = originY + pSy;
    const c1x = sx0 + ux * decal.w, c1y = sy0 + uy * decal.w;
    const c2x = sx0 + vx * decal.h, c2y = sy0 + vy * decal.h;
    const c3x = c1x + vx * decal.h, c3y = c1y + vy * decal.h;

    const minX = Math.max(1, Math.floor(Math.min(sx0, c1x, c2x, c3x)));
    const maxX = Math.min(aw - 2, Math.ceil(Math.max(sx0, c1x, c2x, c3x)));
    const minY = Math.max(1, Math.floor(Math.min(sy0, c1y, c2y, c3y)));
    const maxY = Math.min(ah - 2, Math.ceil(Math.max(sy0, c1y, c2y, c3y)));
    if (minX > maxX || minY > maxY) continue;

    if (minX < dMinX) dMinX = minX;
    if (minY < dMinY) dMinY = minY;
    if (maxX > dMaxX) dMaxX = maxX;
    if (maxY > dMaxY) dMaxY = maxY;

    for (let sy = minY; sy <= maxY; sy++) {
      const dy = sy - sy0;
      const rowOff = sy * aw;
      for (let sx = minX; sx <= maxX; sx++) {
        const dx = sx - sx0;
        const u = (dx * vy - dy * vx) * invDet;
        const v = (ux * dy - uy * dx) * invDet;
        if (u < 0 || u >= decal.w || v < 0 || v >= decal.h) continue;
        const col = decal.buf[(v | 0) * decal.w + (u | 0)];
        if (col === 0) continue;
        const depth = sz0 + u * uz + v * vz + depthOffset;
        const idx = rowOff + sx;
        if (depth > zBuf[idx]) {
          zBuf[idx] = depth;
          buf32[idx] = isEdge ? edgePacked : col;
          idBuf[idx] = fullId;
          emiBuf[idx] = !isEdge && decal.emissive ? 1 : 0;
        }
      }
    }
  }

  if (dMaxX >= dMinX) stage.markDirty(dMinX - 1, dMinY - 1, dMaxX + 1, dMaxY + 1);
}

export interface ShadowOptions {
  originX: number;
  originY: number;
  squash?: number;
  offsetX?: number;
  offsetY?: number;
  shiftX?: number;
  shiftY?: number;
  nearCol?: number;
  farCol?: number;
  dither?: boolean;
  stride?: number;
}

/**
 * Projected ground shadow with `(+2, +3)` art-pixel default offset and Bayer 4x4 dither.
 */
export function drawProjectedShadow(
  stage: Stage,
  instances: Array<Required<Pick<VolumeInstance, "vol" | "M" | "bx" | "by" | "bz">>>,
  {
    originX,
    originY,
    squash = 0.75,
    offsetX = 2,
    offsetY = 3,
    shiftX = 0.28,
    shiftY = 0.16,
    nearCol = packRgba(10, 8, 22, 165),
    farCol = packRgba(10, 8, 22, 95),
    dither = true,
    stride: strideOverride,
  }: ShadowOptions,
): void {
  const { aw, ah, buf32, shBuf } = stage;
  shBuf.fill(0);
  let sMinX = aw, sMinY = ah, sMaxX = -1, sMaxY = -1;

  for (let ii = 0; ii < instances.length; ii++) {
    const { vol, M, bx, by, bz } = instances[ii];
    const surf = vol.surf;
    const stride =
      strideOverride !== undefined && strideOverride >= 1
        ? Math.floor(strideOverride)
        : surf.count > 2200
          ? 2
          : 1;
    for (let k = 0; k < surf.count; k += stride) {
      const lx = surf.x[k], ly = surf.y[k], lz = surf.z[k];
      const wx = bx + M[0] * lx + M[1] * ly + M[2] * lz;
      const wy = by + M[3] * lx + M[4] * ly + M[5] * lz;
      const wz = Math.max(0, bz + M[6] * lx + M[7] * ly + M[8] * lz);
      const sxp = Math.round(originX + wx + wz * shiftX + offsetX);
      const syp = Math.round(originY + (wy + wz * shiftY) * squash + offsetY);
      if (sxp >= 0 && sxp < aw && syp >= 0 && syp < ah) {
        const val = wz < 9 ? 2 : 1;
        const idx = syp * aw + sxp;
        if (val > shBuf[idx]) shBuf[idx] = val;
        if (sxp < sMinX) sMinX = sxp;
        if (sxp > sMaxX) sMaxX = sxp;
        if (syp < sMinY) sMinY = syp;
        if (syp > sMaxY) sMaxY = syp;
      }
    }
  }

  if (sMaxX < sMinX) return;
  for (let py = sMinY; py <= sMaxY; py++) {
    const row = py * aw;
    const bRow = (py & 3) << 2;
    for (let px = sMinX; px <= sMaxX; px++) {
      const v = shBuf[row + px];
      if (!v) continue;
      if (dither && BAYER4[bRow | (px & 3)] >= (v === 2 ? 12 : 7)) continue;
      buf32[row + px] = v === 2 ? nearCol : farCol;
    }
  }
  stage.markDirty(sMinX, sMinY, sMaxX, sMaxY);
}

export interface OutlineOptions {
  outlineCol?: number;
  creaseCol?: number;
  creaseDepth?: number;
}

/** Single 1px outer silhouette outline + inter-part crease pass (post-stack, never per-slice). */
export function applyOutlines(
  stage: Stage,
  {
    outlineCol = packRgba(22, 26, 32),
    creaseCol = packRgba(34, 40, 48),
    creaseDepth = 3.5,
  }: OutlineOptions = {},
): void {
  const { aw, ah, buf32, zBuf, idBuf } = stage;
  const full = !!stage._dirtyAll;
  if (!full && (stage.dirtyX0 > stage.dirtyX1 || stage.dirtyY0 > stage.dirtyY1)) return;
  const y0 = full ? 1 : Math.max(1, stage.dirtyY0 - 1);
  const y1 = full ? ah - 2 : Math.min(ah - 2, stage.dirtyY1 + 1);
  const x0 = full ? 1 : Math.max(1, stage.dirtyX0 - 1);
  const x1 = full ? aw - 2 : Math.min(aw - 2, stage.dirtyX1 + 1);

  let oMinX = aw, oMinY = ah, oMaxX = -1, oMaxY = -1;
  for (let y = y0; y <= y1; y++) {
    const row = y * aw;
    for (let x = x0; x <= x1; x++) {
      const i = row + x;
      const id = idBuf[i];
      if (id === 0) {
        if ((idBuf[i - 1] || idBuf[i + 1] || idBuf[i - aw] || idBuf[i + aw]) && buf32[i] !== outlineCol) {
          buf32[i] = outlineCol;
          if (x < oMinX) oMinX = x;
          if (x > oMaxX) oMaxX = x;
          if (y < oMinY) oMinY = y;
          if (y > oMaxY) oMaxY = y;
        }
      } else {
        const pid = id >> 7;
        const nr = idBuf[i + 1];
        const nb = idBuf[i + aw];
        if (
          (nr && (nr >> 7) !== pid && zBuf[i] - zBuf[i + 1] > creaseDepth) ||
          (nb && (nb >> 7) !== pid && zBuf[i] - zBuf[i + aw] > creaseDepth)
        ) {
          buf32[i] = creaseCol;
        }
      }
    }
  }
  if (oMaxX >= oMinX) stage.markDirty(oMinX, oMinY, oMaxX, oMaxY);
}

/**
 * Dark-mode ordered Bayer 4x4 emissive halo around pixels flagged by `atlas_emissive.png`.
 * Preserves transparent stage pixels via alpha-weighted halo compositing.
 */
export function drawEmissive(stage: Stage, { radius = 3, strength = 1 } = {}): void {
  const { aw, ah, buf32, idBuf, emiBuf } = stage;
  const r = Math.max(1, Math.min(4, Math.floor(radius)));
  const r2 = r * r + 1;
  const full = !!stage._dirtyAll;
  if (!full && (stage.dirtyX0 > stage.dirtyX1 || stage.dirtyY0 > stage.dirtyY1)) return;

  const y0 = full ? r : Math.max(r, stage.dirtyY0);
  const y1 = full ? ah - 1 - r : Math.min(ah - 1 - r, stage.dirtyY1);
  const x0 = full ? r : Math.max(r, stage.dirtyX0);
  const x1 = full ? aw - 1 - r : Math.min(aw - 1 - r, stage.dirtyX1);

  let eMinX = aw, eMinY = ah, eMaxX = -1, eMaxY = -1;
  for (let y = y0; y <= y1; y++) {
    const row = y * aw;
    for (let x = x0; x <= x1; x++) {
      if (!emiBuf[row + x]) continue;
      const ec = buf32[row + x];
      const er = ec & 255;
      const eg = (ec >> 8) & 255;
      const eb = (ec >> 16) & 255;
      for (let dy = -r; dy <= r; dy++) {
        const yy = y + dy;
        const bRow = (yy & 3) << 2;
        const rOff = yy * aw;
        for (let dx = -r; dx <= r; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 === 0 || d2 > r2) continue;
          const xx = x + dx;
          const idx = rOff + xx;
          if (idBuf[idx] !== 0) continue;
          const near = d2 <= 3;
          if (BAYER4[bRow | (xx & 3)] >= (near ? 11 : 5)) continue;

          const dst = buf32[idx];
          const k = (near ? 0.42 : 0.2) * strength;
          const da = dst >>> 24;
          if (da === 0) {
            buf32[idx] = packRgba(er, eg, eb, Math.min(255, Math.round(255 * k)));
          } else {
            buf32[idx] = packRgba(
              Math.min(255, Math.round((dst & 255) + er * k)),
              Math.min(255, Math.round(((dst >> 8) & 255) + eg * k)),
              Math.min(255, Math.round(((dst >> 16) & 255) + eb * k)),
              Math.min(255, Math.round(da + (255 - da) * k)),
            );
          }
          if (xx < eMinX) eMinX = xx;
          if (xx > eMaxX) eMaxX = xx;
          if (yy < eMinY) eMinY = yy;
          if (yy > eMaxY) eMaxY = yy;
        }
      }
    }
  }
  if (eMaxX >= eMinX) stage.markDirty(eMinX, eMinY, eMaxX, eMaxY);
}
