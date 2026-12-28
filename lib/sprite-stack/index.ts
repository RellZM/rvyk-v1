export * from "./types";
export {
  BAYER4,
  IDENTITY_MAT3,
  MAT_CHROME,
  MAT_GLASS,
  MAT_MATTE,
  MAT_SATIN,
  clamp,
  makeLight,
  mul3,
  mulVec3,
  packRgba,
  projectPoint,
  rigCameraMatrix,
  rotAxis,
  rotXYZ,
  rotZXY,
} from "./math";
export { createStage } from "./stage";
export {
  composeHierarchy,
  decodeAtlasPart,
  decodeDecal,
  decodeStripVolume,
  decodeWheelPhases,
} from "./volume";
export {
  applyOutlines,
  defaultShadeVoxel,
  drawDecalInverse,
  drawEmissive,
  drawProjectedShadow,
  drawVolumeInverse,
} from "./raster";

import type { DecodedDecal, DecodedRig, ImageLike, RigMeta, Volume } from "./types";
import { decodeAtlasPart, decodeDecal, decodeStripVolume, decodeWheelPhases } from "./volume";

const rigCache = new Map<string, Promise<DecodedRig>>();

async function loadImageData(url: string): Promise<ImageLike> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.decoding = "async";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Failed to load sprite image: ${url}`));
    el.src = url;
  });
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  return { width: c.width, height: c.height, data: data.data };
}

function splitBaseUrl(baseUrl: string): { path: string; suffix: string; key: string } {
  const qIdx = baseUrl.indexOf("?");
  const rawPath = qIdx === -1 ? baseUrl : baseUrl.slice(0, qIdx);
  const suffix = qIdx === -1 ? "" : baseUrl.slice(qIdx);
  const path = rawPath.replace(/\/+$/, "");
  return { path, suffix, key: `${path}${suffix}` };
}

function joinUrl(base: string, file: string, suffix = ""): string {
  const joined = `${base.replace(/\/+$/, "")}/${file.replace(/^\/+/, "")}`;
  if (!suffix) return joined;
  return joined.includes("?") ? `${joined}&${suffix.slice(1)}` : `${joined}${suffix}`;
}

/**
 * Fetch and decode a rig folder (`rig.json` + atlas/wheelPhases/decals/expressions).
 * Supports optional cache-bust query strings (e.g. `"/sprites/aerox?v=3"`).
 * Cached per normalized `baseUrl` so remounts and StrictMode never duplicate decodes.
 */
export function loadRig(baseUrl: string): Promise<DecodedRig> {
  const { path, suffix, key } = splitBaseUrl(baseUrl);
  const cached = rigCache.get(key);
  if (cached) return cached;

  const task = (async (): Promise<DecodedRig> => {
    const rigUrl = joinUrl(path, "rig.json", suffix);
    const res = await fetch(rigUrl);
    if (!res.ok) throw new Error(`Failed to fetch ${rigUrl} (${res.status})`);
    const meta = (await res.json()) as RigMeta;

    // Deduplicate concurrent/repeated image fetches within a rig (e.g. eyes-open.png in decals & expressions)
    const imageCache = new Map<string, Promise<ImageLike>>();
    const loadImage = (file: string): Promise<ImageLike> => {
      const url = joinUrl(path, file, suffix);
      let pending = imageCache.get(url);
      if (!pending) {
        pending = loadImageData(url);
        imageCache.set(url, pending);
      }
      return pending;
    };

    const parts: Record<string, Volume> = {};
    if (meta.atlas) {
      const [slices, normals, materials, emissive] = await Promise.all([
        loadImage(meta.atlas.slices),
        meta.atlas.normals ? loadImage(meta.atlas.normals) : Promise.resolve(null),
        meta.atlas.materials ? loadImage(meta.atlas.materials) : Promise.resolve(null),
        meta.atlas.emissive ? loadImage(meta.atlas.emissive) : Promise.resolve(null),
      ]);
      for (const p of meta.parts) {
        parts[p.name] = decodeAtlasPart({ slices, normals, materials, emissive }, meta, p);
      }
    } else {
      await Promise.all(
        meta.parts.map(async (p) => {
          if (!p.slices) throw new Error(`Part '${p.name}' has no slices or atlas`);
          const [slices, normals, materials, emissive] = await Promise.all([
            loadImage(p.slices),
            p.normals ? loadImage(p.normals) : Promise.resolve(null),
            p.materials ? loadImage(p.materials) : Promise.resolve(null),
            p.emissive ? loadImage(p.emissive) : Promise.resolve(null),
          ]);
          parts[p.name] = decodeStripVolume(slices, p, { normals, materials, emissive });
        }),
      );
    }

    let wheelPhases: Record<string, Volume[]> = {};
    if (meta.wheelPhases) {
      const wp = meta.wheelPhases;
      const [slices, normals, materials] = await Promise.all([
        loadImage(wp.slices),
        wp.normals ? loadImage(wp.normals) : Promise.resolve(null),
        wp.materials ? loadImage(wp.materials) : Promise.resolve(null),
      ]);
      wheelPhases = decodeWheelPhases({ slices, normals, materials }, meta);
    }

    const decals: DecodedDecal[] = [];
    if (meta.decals?.length) {
      const loaded = await Promise.all(
        meta.decals
          .filter((d) => d.image)
          .map(async (d) => decodeDecal(await loadImage(d.image!), d)),
      );
      decals.push(...loaded);
    }

    const expressions: Record<string, DecodedDecal> = {};
    if (meta.expressions?.files) {
      const { plane, files } = meta.expressions;
      await Promise.all(
        Object.entries(files).map(async ([exprKey, file]) => {
          const img = await loadImage(file);
          expressions[exprKey] = decodeDecal(img, {
            name: exprKey,
            w: plane.w,
            h: plane.h,
            origin: plane.origin,
            uAxis: plane.uAxis,
            vAxis: plane.vAxis,
            part: plane.part,
            emissive: false,
            thickness: 0,
          });
        }),
      );
    }

    return { meta, parts, wheelPhases, decals, expressions };
  })().catch((err) => {
    rigCache.delete(key);
    throw err;
  });

  rigCache.set(key, task);
  return task;
}
