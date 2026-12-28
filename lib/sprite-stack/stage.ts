import type { Stage } from "./types";

export function createStage(aw: number, ah: number): Stage {
  if (!Number.isInteger(aw) || !Number.isInteger(ah) || aw < 0 || ah < 0) {
    throw new RangeError(`Stage dimensions must be non-negative integers, got ${aw}x${ah}`);
  }
  const n = aw * ah;
  const buf32 = new Uint32Array(n);
  const zBuf = new Float32Array(n).fill(-1e9);
  const idBuf = new Uint16Array(n);
  const shBuf = new Uint8Array(n);
  const emiBuf = new Uint8Array(n);

  const stage: Stage = {
    aw,
    ah,
    buf32,
    zBuf,
    idBuf,
    shBuf,
    emiBuf,
    dirtyX0: 0,
    dirtyY0: 0,
    dirtyX1: aw - 1,
    dirtyY1: ah - 1,
    _dirtyAll: true,

    markDirty(x0: number, y0: number, x1: number, y1: number) {
      if (!(x0 <= x1 && y0 <= y1 && x1 >= 0 && y1 >= 0 && x0 < aw && y0 < ah)) return;
      const ix0 = Math.floor(x0);
      const iy0 = Math.floor(y0);
      const ix1 = Math.ceil(x1);
      const iy1 = Math.ceil(y1);
      if (ix0 < stage.dirtyX0) stage.dirtyX0 = ix0 < 0 ? 0 : ix0;
      if (iy0 < stage.dirtyY0) stage.dirtyY0 = iy0 < 0 ? 0 : iy0;
      if (ix1 > stage.dirtyX1) stage.dirtyX1 = ix1 >= aw ? aw - 1 : ix1;
      if (iy1 > stage.dirtyY1) stage.dirtyY1 = iy1 >= ah ? ah - 1 : iy1;
    },

    clear(bgCol = 0) {
      buf32.fill(bgCol);
      const dw = stage.dirtyX1 - stage.dirtyX0 + 1;
      const dh = stage.dirtyY1 - stage.dirtyY0 + 1;
      if (stage._dirtyAll || (dw > 0 && dh > 0 && dw * dh > n * 0.25)) {
        zBuf.fill(-1e9);
        idBuf.fill(0);
        shBuf.fill(0);
        emiBuf.fill(0);
      } else if (dw > 0 && dh > 0) {
        const x0 = stage.dirtyX0;
        const x1 = stage.dirtyX1 + 1;
        for (let y = stage.dirtyY0; y <= stage.dirtyY1; y++) {
          const r = y * aw;
          zBuf.fill(-1e9, r + x0, r + x1);
          idBuf.fill(0, r + x0, r + x1);
          shBuf.fill(0, r + x0, r + x1);
          emiBuf.fill(0, r + x0, r + x1);
        }
      }
      stage.dirtyX0 = aw;
      stage.dirtyY0 = ah;
      stage.dirtyX1 = -1;
      stage.dirtyY1 = -1;
      stage._dirtyAll = false;
    },

    clearFull(bgCol = 0) {
      buf32.fill(bgCol);
      zBuf.fill(-1e9);
      idBuf.fill(0);
      shBuf.fill(0);
      emiBuf.fill(0);
      stage.dirtyX0 = aw;
      stage.dirtyY0 = ah;
      stage.dirtyX1 = -1;
      stage.dirtyY1 = -1;
      stage._dirtyAll = false;
    },
  };

  return stage;
}
