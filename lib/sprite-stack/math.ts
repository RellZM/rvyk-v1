import type { Light, Mat3, PartTransform, ProjectedPoint, Vec3 } from "./types";

export const MAT_MATTE = 0;
export const MAT_SATIN = 1;
export const MAT_CHROME = 2;
export const MAT_GLASS = 3;

export const BAYER4 = new Uint8Array([
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
]);

export const IDENTITY_MAT3: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export const clamp = (x: number, lo = 0, hi = 1): number =>
  x < lo ? lo : x > hi ? hi : x;

export const packRgba = (r: number, g: number, b: number, a = 255): number =>
  (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;

export function rotAxis(axis: "x" | "y" | "z" | null, rad: number): Mat3 {
  if (!axis || rad === 0) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  if (axis === "x") return [1, 0, 0, 0, c, -s, 0, s, c];
  if (axis === "y") return [c, 0, s, 0, 1, 0, -s, 0, c];
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

export function rotXYZ(rx: number, ry: number, rz: number): Mat3 {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  return [
    cz * cy,
    cz * sy * sx - sz * cx,
    cz * sy * cx + sz * sx,
    sz * cy,
    sz * sy * sx + cz * cx,
    sz * sy * cx - cz * sx,
    -sy,
    cy * sx,
    cy * cx,
  ];
}

/** Z * X * Y rotation matrix (`turn` around Z, `rx` around X, `ry` around Y). */
export function rotZXY(turn: number, rx: number, ry: number): Mat3 {
  const ct = Math.cos(turn), st = Math.sin(turn);
  const cp = Math.cos(rx), sp = Math.sin(rx);
  const cr = Math.cos(ry), sr = Math.sin(ry);
  return [
    ct * cr - st * sp * sr,
    -st * cp,
    ct * sr + st * sp * cr,
    st * cr + ct * sp * sr,
    ct * cp,
    st * sr - ct * sp * cr,
    -cp * sr,
    sp,
    cp * cr,
  ];
}

/**
 * Build a root camera rotation matrix respecting the rig's native forward axis:
 * - `"+x"` (Aerox): pitch tilts nose around Y, roll banks around X.
 * - `"+y"` (Mascot): pitch nods face around X, roll tilts around Y.
 */
export function rigCameraMatrix(
  yawDeg: number,
  pitchDeg: number,
  rollDeg: number,
  facing: "+x" | "+y" | "-y" | "-x" = "+y",
): Mat3 {
  const d2r = Math.PI / 180;
  const yaw = yawDeg * d2r;
  const pitch = pitchDeg * d2r;
  const roll = rollDeg * d2r;
  if (facing === "+x" || facing === "-x") {
    return rotZXY(yaw, roll, pitch);
  }
  return rotZXY(yaw, pitch, roll);
}

export function mul3(a: Mat3, b: Mat3): Mat3 {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}

export function mulVec3(m: Mat3, x: number, y: number, z: number): Vec3 {
  return [
    m[0] * x + m[1] * y + m[2] * z,
    m[3] * x + m[4] * y + m[5] * z,
    m[6] * x + m[7] * y + m[8] * z,
  ];
}

export function makeLight(
  keyDir: Vec3 = [-0.52, -0.4, 0.75],
  squash = 0.75,
  { ambient = 1, emissiveBoost = 1.12 } = {},
): Light {
  const elev = Math.asin(clamp(squash, 0.2, 1));
  const sinE = Math.sin(elev);
  const cosE = Math.cos(elev);
  const kl = Math.hypot(keyDir[0], keyDir[1], keyDir[2]) || 1;
  const lx = keyDir[0] / kl;
  const ly = keyDir[1] / kl;
  const lz = keyDir[2] / kl;
  const hx0 = lx;
  const hy0 = ly + cosE;
  const hz0 = lz + sinE;
  const hl = Math.hypot(hx0, hy0, hz0) || 1;
  return {
    lx, ly, lz,
    hx: hx0 / hl, hy: hy0 / hl, hz: hz0 / hl,
    sinE, cosE,
    ambient,
    emissiveBoost,
  };
}

/**
 * Project a rig-space local point (such as `rig.attachments.muffler.local`)
 * into display-pixel coordinates on the scaled canvas.
 */
export function projectPoint(
  local: Vec3,
  opts: {
    center: Vec3;
    Rcam: Mat3;
    originX: number;
    originY: number;
    squash?: number;
    lift?: number;
    scale?: number;
    blitX?: number;
    blitY?: number;
    partTransform?: PartTransform | null;
  },
): ProjectedPoint {
  const {
    center,
    Rcam,
    originX,
    originY,
    squash = 0.75,
    lift = 1,
    scale = 1,
    blitX = 0,
    blitY = 0,
    partTransform = null,
  } = opts;

  let px = local[0];
  let py = local[1];
  let pz = local[2];
  if (partTransform) {
    const rp = mulVec3(partTransform.R, px, py, pz);
    px = rp[0] + partTransform.t[0];
    py = rp[1] + partTransform.t[1];
    pz = rp[2] + partTransform.t[2];
  }

  const [wx, wy, wz] = mulVec3(Rcam, px - center[0], py - center[1], pz - center[2]);
  const artX = originX + wx;
  const artY = originY + wy * squash - wz * lift;
  const elev = Math.asin(clamp(squash, 0.2, 1));
  const depth = wy * Math.cos(elev) + wz * Math.sin(elev);

  return {
    x: artX * scale + blitX,
    y: artY * scale + blitY,
    artX,
    artY,
    depth,
  };
}
