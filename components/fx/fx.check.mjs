// Run: node components/fx/fx.check.mjs  (Node 22.18+ strips the TS types itself)
import assert from "node:assert/strict";

// just enough browser for the player
const pending = new Map();
let nextId = 0, now = 0, onIntersect, onMotionChange;
const motion = { matches: false, addEventListener: (_, f) => (onMotionChange = f), removeEventListener() {} };
globalThis.matchMedia = () => motion;
globalThis.requestAnimationFrame = (f) => (pending.set(++nextId, f), nextId);
globalThis.cancelAnimationFrame = (id) => pending.delete(id);
globalThis.IntersectionObserver = class {
  constructor(cb) { onIntersect = (v) => cb([{ isIntersecting: v }]); }
  observe() {}
  disconnect() {}
};
globalThis.ImageData = class {
  constructor(w, h) { this.data = new Uint8ClampedArray(w * h * 4); }
};
globalThis.document = { documentElement: { dataset: {} } };

const { playFx } = await import("./player.ts");
const exhaust = await import("./exhaust.js");
const burst = await import("./pixelfx/fx/pickups/collect-burst.js");

function screen() {
  const s = { shown: [], cleared: 0 };
  s.canvas = { getContext: () => ({ putImageData: (img) => s.shown.push(img.data.slice()), clearRect: () => s.cleared++ }) };
  return s;
}
function run(seconds) {
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    now += 1000 / 30;
    const due = [...pending.values()];
    pending.clear();
    due.forEach((f) => f(now));
  }
}
const painted = (d) => d.some((v, i) => i % 4 === 3 && v > 0);
const colours = (frames) => new Set(frames.flatMap((d) => {
  const out = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] === 255) out.push(`${d[i]},${d[i + 1]},${d[i + 2]}`);
  return out;
}));
const themes = { dark: { palette: ["#111111", "#222222", "#333333"] }, light: { palette: ["#aaaaaa", "#bbbbbb", "#cccccc"] } };

// runs only while on screen
let s = screen();
let stop = playFx(s.canvas, exhaust, themes);
assert.equal(pending.size, 0, "nothing scheduled before the canvas is known to be visible");
onIntersect(true);
run(1);
assert.ok(s.shown.some(painted), "draws once visible");
onIntersect(false);
assert.equal(pending.size, 0, "off screen: no frame pending");
onIntersect(true);
assert.equal(pending.size, 1, "resumes");
stop();
assert.equal(pending.size, 0, "cleanup cancels the frame");

// reduced motion: nothing moves, and it follows the setting live
motion.matches = true;
s = screen();
stop = playFx(s.canvas, exhaust, themes);
onIntersect(true);
assert.equal(pending.size, 0);
assert.equal(s.shown.length, 0);
motion.matches = false;
onMotionChange();
run(0.5);
assert.ok(s.shown.some(painted));
motion.matches = true;
onMotionChange();
assert.equal(pending.size, 0);
assert.ok(s.cleared > 0, "leftover frame is wiped");
motion.matches = false;
stop();

// the exhaust loops, stays clear of the canvas edges, and follows the theme
s = screen();
let done = 0;
stop = playFx(s.canvas, exhaust, themes, () => done++);
onIntersect(true);
run(12);
assert.equal(done, 0);
const [w, h] = exhaust.meta.size;
for (const d of s.shown)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) assert.equal(d[(y * w + x) * 4 + 3], 0, `clipped at ${x},${y}`);
assert.ok(colours(s.shown).has("34,34,34"), "dark palette");
document.documentElement.dataset.theme = "light";
s.shown.length = 0;
run(1);
assert.ok(colours(s.shown).has("187,187,187"), "light palette after a theme switch");
assert.ok(!colours(s.shown).has("34,34,34"));
stop();

// the burst ends by itself, leaves nothing behind, and can swap pure white for light backgrounds
s = screen();
done = 0;
stop = playFx(s.canvas, burst, { dark: {}, light: { white: "#6a00ff", light: 0 } }, () => done++);
onIntersect(true);
run(2);
assert.equal(done, 1);
assert.equal(pending.size, 0);
assert.ok(s.shown.some(painted));
assert.ok(s.cleared > 0);
assert.ok(!colours(s.shown).has("255,255,255"), "no invisible white on cream");
stop();

console.log("fx ok");
