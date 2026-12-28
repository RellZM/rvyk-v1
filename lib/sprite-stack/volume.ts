import { mul3, mulVec3, packRgba, rotAxis, rotXYZ } from "./math";
import type {
  DecalMeta,
  DecodedDecal,
  ImageLike,
  PartMeta,
  PartState,
  PartTransform,
  RigMeta,
  SurfacePoints,
  Vec3,
  Volume,
} from "./types";

export interface DecodeStripOptions {
  normals?: ImageLike | null;
  materials?: ImageLike | null;
  emissive?: ImageLike | null;
  yOffset?: number;
  isAtlas?: boolean;
}

export function decodeStripVolume(
  slices: ImageLike,
  meta: Pick<PartMeta, "w" | "l" | "h"> & Partial<Pick<PartMeta, "name" | "offset" | "pivot">>,
  { normals = null, materials = null, emissive = null, yOffset = 0, isAtlas = false }: DecodeStripOptions = {},
): Volume {
  const { w, l, h } = meta;
  const label = meta.name || "part";

  if (!Number.isInteger(w) || !Number.isInteger(l) || !Number.isInteger(h) || w <= 0 || l <= 0 || h <= 0) {
    throw new RangeError(`Invalid volume dimensions for ${label}: ${w}x${l}x${h}`);
  }
  if (!Number.isInteger(yOffset) || yOffset < 0) {
    throw new RangeError(`Invalid yOffset for ${label}: ${yOffset}`);
  }

  // Enforce strip divisibility at load time so slice-count drift fails loudly.
  if (!isAtlas) {
    if (slices.width % h !== 0) {
      throw new Error(
        `Strip width ${slices.width} for ${label} is not divisible by sliceCount ${h}`,
      );
    }
    if (slices.width !== w * h || slices.height !== l) {
      throw new Error(
        `Strip mismatch for ${label}: got ${slices.width}x${slices.height}, expected ${w * h}x${l}`,
      );
    }
  } else {
    const rowWidth = w * h;
    if (slices.width < rowWidth || yOffset + l > slices.height) {
      throw new Error(
        `Atlas row out of bounds for ${label}: need ${rowWidth}x(${yOffset}+${l}), atlas is ${slices.width}x${slices.height}`,
      );
    }
  }

  const n = w * l * h;
  const sw = slices.width;
  const minBytes = (yOffset + l) * sw * 4;
  const maps: [ImageLike | null, string][] = [
    [slices, "slices"],
    [normals, "normals"],
    [materials, "materials"],
    [emissive, "emissive"],
  ];
  for (const [img, tag] of maps) {
    if (!img) continue;
    if (img.width !== sw || img.height < yOffset + l) {
      throw new Error(`${tag} mismatch for ${label}: got ${img.width}x${img.height}`);
    }
    if (img.data.length < minBytes) {
      throw new RangeError(`${tag} buffer too short for ${label}`);
    }
  }

  const sD = slices.data;
  const nD = normals ? normals.data : null;
  const mD = materials ? materials.data : null;
  const eD = emissive ? emissive.data : null;
  const strideZ = l * w;

  const sliceBounds = new Int16Array(h * 4);
  const sliceNonEmpty = new Uint8Array(h);
  const boundsXZ = new Int16Array(l * 4);
  const nonEmptyXZ = new Uint8Array(l);
  const boundsYZ = new Int16Array(w * 4);
  const nonEmptyYZ = new Uint8Array(w);

  for (let y = 0; y < l; y++) {
    const o = y * 4;
    boundsXZ[o] = w;
    boundsXZ[o + 1] = -1;
    boundsXZ[o + 2] = h;
    boundsXZ[o + 3] = -1;
  }
  for (let x = 0; x < w; x++) {
    const o = x * 4;
    boundsYZ[o] = l;
    boundsYZ[o + 1] = -1;
    boundsYZ[o + 2] = h;
    boundsYZ[o + 3] = -1;
  }

  let voxId: Uint16Array | Int32Array = new Uint16Array(n);
  let cap = Math.min(n + 1, Math.max(256, (n >> 2) + 16));
  let vPalBuf = new Uint32Array(cap);
  let vNormBuf = nD ? new Int8Array(cap * 3) : null;
  let vMetaBuf = mD || eD ? new Uint8Array(cap) : null;

  const grow = () => {
    const nCap = Math.min(n + 1, cap * 2);
    const np = new Uint32Array(nCap);
    np.set(vPalBuf);
    vPalBuf = np;
    if (vNormBuf) {
      const nn = new Int8Array(nCap * 3);
      nn.set(vNormBuf);
      vNormBuf = nn;
    }
    if (vMetaBuf) {
      const nm = new Uint8Array(nCap);
      nm.set(vMetaBuf);
      vMetaBuf = nm;
    }
    cap = nCap;
  };

  const palMap = new Map<number, number>();
  const palList: number[] = [];
  let lastKey = -1;
  let lastPid = 0;
  let nextId = 1;
  let hasSpec = false;
  let hasEmi = false;
  const nScale = 127 / 127.5;

  for (let z = 0; z < h; z++) {
    let x0 = w, x1 = -1, y0 = l, y1 = -1;
    const xOff = z * w;
    const zB = z * strideZ;
    for (let y = 0; y < l; y++) {
      const rImg = (yOffset + y) * sw + xOff;
      const rVol = zB + y * w;
      const xzO = y * 4;
      let rx0 = boundsXZ[xzO], rx1 = boundsXZ[xzO + 1];
      let rz0 = boundsXZ[xzO + 2], rz1 = boundsXZ[xzO + 3];
      for (let x = 0; x < w; x++) {
        const pi = (rImg + x) * 4;
        if (!(sD[pi + 3] > 127)) continue;
        if (nextId === 65535 && voxId instanceof Uint16Array) {
          const wide = new Int32Array(n);
          wide.set(voxId);
          voxId = wide;
        }
        if (nextId >= cap) grow();
        const sid = nextId++;
        voxId[rVol + x] = sid;

        const r8 = sD[pi], g8 = sD[pi + 1], b8 = sD[pi + 2];
        const key = (r8 << 16) | (g8 << 8) | b8;
        let pid: number;
        if (key === lastKey) {
          pid = lastPid;
        } else {
          const found = palMap.get(key);
          if (found === undefined) {
            pid = palList.length / 3;
            palMap.set(key, pid);
            palList.push(r8, g8, b8);
          } else {
            pid = found;
          }
          lastKey = key;
          lastPid = pid;
        }
        vPalBuf[sid] = pid;

        if (vNormBuf && nD) {
          const ni = sid * 3;
          vNormBuf[ni] = Math.round(nD[pi] * nScale - 127);
          vNormBuf[ni + 1] = Math.round(nD[pi + 1] * nScale - 127);
          vNormBuf[ni + 2] = Math.round(nD[pi + 2] * nScale - 127);
        }
        if (vMetaBuf) {
          const mv = mD ? (mD[pi] < 43 ? 0 : mD[pi] < 128 ? 1 : mD[pi] < 213 ? 2 : 3) : 0;
          const ev = eD && eD[pi + 3] > 127 ? 1 : 0;
          if (mv > 0) hasSpec = true;
          if (ev) hasEmi = true;
          vMetaBuf[sid] = mv | (ev << 2);
        }

        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (x < rx0) rx0 = x;
        if (x > rx1) rx1 = x;
        if (z < rz0) rz0 = z;
        if (z > rz1) rz1 = z;

        const yzO = x * 4;
        if (y < boundsYZ[yzO]) boundsYZ[yzO] = y;
        if (y > boundsYZ[yzO + 1]) boundsYZ[yzO + 1] = y;
        if (z < boundsYZ[yzO + 2]) boundsYZ[yzO + 2] = z;
        if (z > boundsYZ[yzO + 3]) boundsYZ[yzO + 3] = z;
      }
      boundsXZ[xzO] = rx0;
      boundsXZ[xzO + 1] = rx1;
      boundsXZ[xzO + 2] = rz0;
      boundsXZ[xzO + 3] = rz1;
    }
    const zO = z * 4;
    sliceBounds[zO] = x0;
    sliceBounds[zO + 1] = x1;
    sliceBounds[zO + 2] = y0;
    sliceBounds[zO + 3] = y1;
    sliceNonEmpty[z] = x1 >= x0 ? 1 : 0;
  }

  for (let y = 0; y < l; y++) nonEmptyXZ[y] = boundsXZ[y * 4 + 1] >= boundsXZ[y * 4] ? 1 : 0;
  for (let x = 0; x < w; x++) nonEmptyYZ[x] = boundsYZ[x * 4 + 1] >= boundsYZ[x * 4] ? 1 : 0;

  const occCount = nextId - 1;
  const palCount = palList.length / 3;
  const palRgb = new Uint8Array(palList);
  const vPal =
    palCount <= 255
      ? new Uint8Array(nextId)
      : palCount <= 65535
        ? new Uint16Array(nextId)
        : new Uint32Array(nextId);
  for (let i = 1; i < nextId; i++) vPal[i] = vPalBuf[i];
  const vNorm = vNormBuf ? vNormBuf.slice(0, nextId * 3) : null;
  const vMeta = vMetaBuf ? vMetaBuf.slice(0, nextId) : null;

  const vol: Volume = {
    name: label,
    w,
    l,
    h,
    strideZ,
    occCount,
    palCount,
    palRgb,
    offset: meta.offset ? [meta.offset[0], meta.offset[1], meta.offset[2]] : [0, 0, 0],
    // Symmetric rotation centre `(w - 1) * 0.5, (l - 1) * 0.5` prevents 0.5-art-px wobble on 90° turns.
    pivot: meta.pivot ? [meta.pivot[0], meta.pivot[1], meta.pivot[2]] : [(w - 1) * 0.5, (l - 1) * 0.5, 0],
    voxId,
    vPal,
    vNorm,
    vMeta,
    hasSpec,
    hasEmi,
    sliceBounds,
    sliceNonEmpty,
    boundsXZ,
    nonEmptyXZ,
    boundsYZ,
    nonEmptyYZ,
    _celLut: null,
    _celAmb: NaN,
    _celEmi: NaN,
    _lazySurf: null,
    get surf(): SurfacePoints {
      if (!vol._lazySurf) {
        const sxL: number[] = [];
        const syL: number[] = [];
        const szL: number[] = [];
        const viL: number[] = [];
        for (let z = 0; z < h; z++) {
          if (!sliceNonEmpty[z]) continue;
          const zB = z * strideZ;
          const zO = z * 4;
          const x0 = sliceBounds[zO], x1 = sliceBounds[zO + 1];
          const y0 = sliceBounds[zO + 2], y1 = sliceBounds[zO + 3];
          for (let y = y0; y <= y1; y++) {
            const rVol = zB + y * w;
            for (let x = x0; x <= x1; x++) {
              const vi = rVol + x;
              if (!voxId[vi]) continue;
              if (
                x === 0 || x === w - 1 ||
                y === 0 || y === l - 1 ||
                z === 0 || z === h - 1 ||
                !voxId[vi - 1] || !voxId[vi + 1] ||
                !voxId[vi - w] || !voxId[vi + w] ||
                !voxId[vi - strideZ] || !voxId[vi + strideZ]
              ) {
                sxL.push(x);
                syL.push(y);
                szL.push(z);
                viL.push(vi);
              }
            }
          }
        }
        vol._lazySurf = {
          count: sxL.length,
          x: new Float32Array(sxL),
          y: new Float32Array(syL),
          z: new Float32Array(szL),
          vi: new Int32Array(viL),
        };
      }
      return vol._lazySurf;
    },
  };

  return vol;
}

export interface AtlasImages {
  slices: ImageLike;
  normals?: ImageLike | null;
  materials?: ImageLike | null;
  emissive?: ImageLike | null;
}

export function decodeAtlasPart(
  atlasImages: AtlasImages,
  rigMeta: RigMeta,
  partMeta: PartMeta,
): Volume {
  const atlas = rigMeta.atlas;
  const row = atlas?.parts?.[partMeta.name];
  if (!atlas || !row) throw new Error(`Part '${partMeta.name}' not found in rig.atlas.parts`);
  if (
    atlasImages.slices.width !== atlas.width ||
    atlasImages.slices.height !== atlas.height
  ) {
    throw new Error(
      `Atlas mismatch for '${partMeta.name}': got ${atlasImages.slices.width}x${atlasImages.slices.height}, expected ${atlas.width}x${atlas.height}`,
    );
  }
  if (row.w !== partMeta.w || row.l !== partMeta.l || row.h !== partMeta.h) {
    throw new Error(
      `Atlas row mismatch for '${partMeta.name}': row ${row.w}x${row.l}x${row.h} vs part ${partMeta.w}x${partMeta.l}x${partMeta.h}`,
    );
  }
  const maxRowWidth = Math.max(...Object.values(atlas.parts).map((p) => p.w * p.h));
  if (row.w * row.h === maxRowWidth && atlasImages.slices.width % row.h !== 0) {
    throw new Error(
      `Atlas strip width ${atlasImages.slices.width} for '${partMeta.name}' not divisible by sliceCount ${row.h}`,
    );
  }
  return decodeStripVolume(atlasImages.slices, partMeta, {
    normals: atlasImages.normals ?? null,
    materials: atlasImages.materials ?? null,
    emissive: atlasImages.emissive ?? null,
    yOffset: row.y,
    isAtlas: true,
  });
}

export function decodeWheelPhases(
  phaseImages: AtlasImages,
  rigMeta: RigMeta,
): Record<string, Volume[]> {
  const out: Record<string, Volume[]> = {};
  const wp = rigMeta.wheelPhases;
  if (!wp) return out;
  const partByName = new Map(rigMeta.parts.map((p) => [p.name, p]));

  for (const [wheelName, wheelSpec] of Object.entries(wp.wheels)) {
    const basePart = partByName.get(wheelName);
    out[wheelName] = wheelSpec.phases.map((row) => {
      if (phaseImages.slices.width % row.h !== 0) {
        throw new Error(
          `Wheel phase strip width ${phaseImages.slices.width} for '${wheelName}' not divisible by sliceCount ${row.h}`,
        );
      }
      return decodeStripVolume(
        phaseImages.slices,
        {
          name: `${wheelName}_p${row.phase}`,
          w: row.w,
          l: row.l,
          h: row.h,
          offset: basePart?.offset,
          pivot: basePart?.pivot,
        },
        {
          normals: phaseImages.normals ?? null,
          materials: phaseImages.materials ?? null,
          emissive: phaseImages.emissive ?? null,
          yOffset: row.y,
          isAtlas: true,
        },
      );
    });
  }
  return out;
}

export function decodeDecal(img: ImageLike, meta: DecalMeta): DecodedDecal {
  if (img.width !== meta.w || img.height !== meta.h) {
    throw new Error(
      `Decal '${meta.name}' mismatch: got ${img.width}x${img.height}, expected ${meta.w}x${meta.h}`,
    );
  }
  const n = img.width * img.height;
  const buf = new Uint32Array(n);
  const d = img.data;
  for (let i = 0; i < n; i++) {
    const pi = i * 4;
    buf[i] = d[pi + 3] > 127 ? packRgba(d[pi], d[pi + 1], d[pi + 2]) : 0;
  }
  return {
    name: meta.name,
    w: meta.w,
    h: meta.h,
    origin: [meta.origin[0], meta.origin[1], meta.origin[2]],
    uAxis: [meta.uAxis[0], meta.uAxis[1], meta.uAxis[2]],
    vAxis: [meta.vAxis[0], meta.vAxis[1], meta.vAxis[2]],
    emissive: !!meta.emissive,
    thickness: meta.thickness ?? 0,
    edgeColor: meta.edgeColor ? [meta.edgeColor[0], meta.edgeColor[1], meta.edgeColor[2]] : [18, 11, 24],
    part: meta.part,
    buf,
  };
}

export function composeHierarchy(
  parts: PartMeta[],
  stateByName: Record<string, PartState> = {},
  center: Vec3 = [0, 0, 0],
): Map<string, PartTransform> {
  const [rcx, rcy, rcz] = center;
  const byName = new Map(parts.map((p) => [p.name, p]));
  const resolved = new Map<string, PartTransform>();
  const visiting = new Set<string>();

  function solve(p: PartMeta): PartTransform {
    const cached = resolved.get(p.name);
    if (cached) return cached;
    if (visiting.has(p.name)) {
      return { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0], base: [0, 0, 0], visible: true };
    }
    visiting.add(p.name);

    const st = stateByName[p.name] || {};
    const visSelf = st.visible !== undefined ? !!st.visible : true;
    let deg = st.angleDeg !== undefined ? st.angleDeg : (p.initialAngle ?? 0);
    if (p.limits && p.limits.length === 2) {
      const lo = Math.min(p.limits[0], p.limits[1]);
      const hi = Math.max(p.limits[0], p.limits[1]);
      if (deg < lo) deg = lo;
      else if (deg > hi) deg = hi;
    }

    let Rloc = p.axis ? rotAxis(p.axis, (deg * Math.PI) / 180) : ([1, 0, 0, 0, 1, 0, 0, 0, 1] as const);
    if (st.rx || st.ry || st.rz) {
      Rloc = mul3([...Rloc], rotXYZ(st.rx || 0, st.ry || 0, st.rz || 0));
    }

    const [px, py, pz] = p.pivot;
    const rp = mulVec3([...Rloc], px, py, pz);
    const tloc: Vec3 = [
      px - rp[0] + (st.dx || 0),
      py - rp[1] + (st.dy || 0),
      pz - rp[2] + (st.dz || 0),
    ];

    let R = [...Rloc] as PartTransform["R"];
    let t: Vec3 = tloc;
    let vis = visSelf;

    const parentMeta = p.parent ? byName.get(p.parent) : undefined;
    if (parentMeta) {
      const par = solve(parentMeta);
      vis = vis && par.visible;
      R = mul3(par.R, R);
      const rt = mulVec3(par.R, tloc[0], tloc[1], tloc[2]);
      t = [rt[0] + par.t[0], rt[1] + par.t[1], rt[2] + par.t[2]];
    }

    const ro = mulVec3(R, p.offset[0], p.offset[1], p.offset[2]);
    const base: Vec3 = [ro[0] + t[0] - rcx, ro[1] + t[1] - rcy, ro[2] + t[2] - rcz];
    const res: PartTransform = { R, t, base, visible: vis };
    resolved.set(p.name, res);
    visiting.delete(p.name);
    return res;
  }

  for (const p of parts) solve(p);
  return resolved;
}
