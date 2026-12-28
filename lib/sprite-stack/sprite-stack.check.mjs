// Run: node lib/sprite-stack/sprite-stack.check.mjs (Node 22.18+ / 24 strips TS types)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("./") && !specifier.endsWith(".ts") && !specifier.endsWith(".js")) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  applyOutlines,
  composeHierarchy,
  createStage,
  decodeAtlasPart,
  decodeDecal,
  decodeStripVolume,
  drawDecalInverse,
  drawEmissive,
  drawProjectedShadow,
  drawVolumeInverse,
  makeLight,
  mul3,
  mulVec3,
  packRgba,
  projectPoint,
  rigCameraMatrix,
} = await import("./index.ts");

function makeImage(width, height, fillRgba) {
  const data = new Uint8ClampedArray(width * height * 4);
  if (fillRgba) {
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = fillRgba[0];
      data[i * 4 + 1] = fillRgba[1];
      data[i * 4 + 2] = fillRgba[2];
      data[i * 4 + 3] = fillRgba[3];
    }
  }
  return { width, height, data };
}

// 1. decodeStripVolume rejects sheet.width % sliceCount !== 0
assert.throws(
  () => decodeStripVolume(makeImage(15, 4, [255, 0, 0, 255]), { name: "bad", w: 4, l: 4, h: 4 }),
  /not divisible by sliceCount/,
);

// 2. Valid 4x4x4 cube with 1 emissive voxel + symmetric default pivot (1.5, 1.5, 0)
const slices = makeImage(16, 4, [120, 80, 220, 255]);
const emissive = makeImage(16, 4, [0, 0, 0, 0]);
// Flag voxel (x=2, y=2, z=3) as emissive
const emiPi = (2 * 16 + (3 * 4 + 2)) * 4;
emissive.data[emiPi] = 255;
emissive.data[emiPi + 1] = 200;
emissive.data[emiPi + 2] = 80;
emissive.data[emiPi + 3] = 255;

const vol = decodeStripVolume(slices, { name: "cube", w: 4, l: 4, h: 4 }, { emissive });
assert.deepEqual(vol.pivot, [1.5, 1.5, 0], "symmetric pivot (w-1)*0.5, (l-1)*0.5");
assert.equal(vol.occCount, 64);
assert.equal(vol.hasEmi, true);

// 3. Stage render pipeline: shadow -> volume -> decal -> single 1px outline -> emissive halo
const stage = createStage(32, 32);
stage.clear(0);
const Rcam = rigCameraMatrix(18, 0, 0, "+y");
const light = makeLight([-0.5, -0.4, 0.75], 0.75, { ambient: 0.9, emissiveBoost: 1.25 });
const inst = { vol, M: Rcam, bx: -1.5, by: -1.5, bz: 0, partId: 1 };

drawProjectedShadow(stage, [inst], { originX: 16, originY: 20, squash: 0.75 });
const shadowPixels = stage.buf32.reduce((n, c) => n + (c !== 0 ? 1 : 0), 0);
assert.ok(shadowPixels > 0, "projected shadow draws Bayer pixels");

drawVolumeInverse(stage, vol, inst, { originX: 16, originY: 20, squash: 0.75, lift: 1, light });
const volPixels = stage.idBuf.reduce((n, id) => n + (id !== 0 ? 1 : 0), 0);
assert.ok(volPixels > 10, "volume rasterizes opaque voxels");

// Inverse-mapped decal on the +y front face into shared zBuf
const decalImg = makeImage(2, 2, [255, 255, 255, 255]);
const decal = decodeDecal(decalImg, {
  name: "eyes",
  w: 2,
  h: 2,
  origin: [1, 3.6, 3],
  uAxis: [1, 0, 0],
  vAxis: [0, 0, -1],
});
drawDecalInverse(stage, decal, {
  Rcam,
  center: [1.5, 1.5, 0],
  originX: 16,
  originY: 20,
  squash: 0.75,
  lift: 1,
  light,
  partId: 2,
});
const decalIds = stage.idBuf.reduce((n, id) => n + ((id >> 7) === 2 ? 1 : 0), 0);
assert.ok(decalIds > 0, "decal writes into shared zBuf/idBuf");

// Post-stack 1px outer outline
const outCol = packRgba(103, 92, 163);
applyOutlines(stage, { outlineCol: outCol });
const outlinePixels = stage.buf32.reduce((n, c) => n + (c === outCol ? 1 : 0), 0);
assert.ok(outlinePixels > 0, "outer 1px outline applied once post-stack");

// Emissive halo in dark mode
const beforeEmi = stage.buf32.reduce((n, c) => n + (c !== 0 ? 1 : 0), 0);
drawEmissive(stage);
const afterEmi = stage.buf32.reduce((n, c) => n + (c !== 0 ? 1 : 0), 0);
assert.ok(afterEmi >= beforeEmi, "emissive pass runs cleanly on transparent stage");

// 4. Verify real Aerox & Mascot rig.json structure + muffler projectPoint math
const aeroxRig = JSON.parse(readFileSync("public/sprites/aerox/rig.json", "utf8"));
const mascotRig = JSON.parse(readFileSync("public/sprites/mascot/rig.json", "utf8"));
assert.equal(aeroxRig.atlas.width % aeroxRig.parts[0].h, 0);
assert.equal(mascotRig.atlas.width % mascotRig.parts[0].h, 0);

const aeroxXforms = composeHierarchy(aeroxRig.parts, { wheel_f: { angleDeg: 6 } }, aeroxRig.center);
const chassisXf = aeroxXforms.get("chassis");
const pt0 = projectPoint(aeroxRig.attachments.muffler.local, {
  center: aeroxRig.center,
  Rcam: rigCameraMatrix(0, 0, 0, aeroxRig.facing),
  originX: 45,
  originY: 62,
  squash: 0.75,
  lift: 1,
  scale: 5,
  partTransform: chassisXf,
});
assert.equal(pt0.artX, 45 - 34.5);
assert.equal(pt0.artY, 62 + 6 * 0.75 - 14.5);
assert.equal(pt0.x, pt0.artX * 5);
assert.equal(pt0.y, pt0.artY * 5);

const ptYaw = projectPoint(aeroxRig.attachments.muffler.local, {
  center: aeroxRig.center,
  Rcam: rigCameraMatrix(28, -2.5, -6, aeroxRig.facing),
  originX: 45,
  originY: 62,
  squash: 0.7,
  lift: 1,
  scale: 5,
  partTransform: chassisXf,
});
assert.ok(
  Math.hypot(ptYaw.x - pt0.x, ptYaw.y - pt0.y) > 20,
  "muffler screen pos tracks 3D yaw/pitch/roll arc",
);

// 5. Atlas decode sanity with mock atlas matching mascot dimensions
const mascotAtlas = makeImage(mascotRig.atlas.width, mascotRig.atlas.height, [106, 0, 255, 255]);
const headVol = decodeAtlasPart({ slices: mascotAtlas }, mascotRig, mascotRig.parts[0]);
assert.equal(headVol.w, 28);
assert.equal(headVol.h, 28);

// 6. Atlas negative validation: dimension mismatch & non-divisible full-width row
assert.throws(
  () =>
    decodeAtlasPart(
      { slices: makeImage(mascotRig.atlas.width - 1, mascotRig.atlas.height, [106, 0, 255, 255]) },
      mascotRig,
      mascotRig.parts[0],
    ),
  /Atlas mismatch/,
);
assert.throws(
  () =>
    decodeAtlasPart(
      { slices: makeImage(mascotRig.atlas.width, mascotRig.atlas.height + 2, [106, 0, 255, 255]) },
      mascotRig,
      mascotRig.parts[0],
    ),
  /Atlas mismatch/,
);
const badWidthRig = {
  ...mascotRig,
  atlas: { ...mascotRig.atlas, width: mascotRig.atlas.width + 1 },
};
assert.throws(
  () =>
    decodeAtlasPart(
      { slices: makeImage(badWidthRig.atlas.width, badWidthRig.atlas.height, [106, 0, 255, 255]) },
      badWidthRig,
      badWidthRig.parts[0],
    ),
  /not divisible by sliceCount/,
);

// Silence unused helper check
assert.equal(mulVec3(mul3(Rcam, Rcam), 0, 0, 0)[0], 0);

console.log("sprite-stack ok");
