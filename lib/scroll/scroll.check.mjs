// Run: node lib/scroll/scroll.check.mjs (Node 24 strips TS types natively)
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve as resolvePath, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Allow Node ESM to resolve extensionless relative TS imports (e.g. "./math" -> "./math.ts")
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !specifier.includes(".", 1) && context.parentURL?.endsWith(".ts")) {
      const dir = dirname(fileURLToPath(context.parentURL));
      return { url: pathToFileURL(resolvePath(dir, `${specifier}.ts`)).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

// Minimal browser harness for engine.ts (reduced-motion mode avoids real Lenis DOM wiring)
const pending = new Map();
let nextId = 0;
let now = 0;
let motionListener = null;
const motion = {
  matches: true,
  addEventListener: (_, fn) => {
    motionListener = fn;
  },
  removeEventListener: () => {
    motionListener = null;
  },
};

globalThis.window = {
  innerHeight: 1000,
  scrollY: 0,
  matchMedia: () => motion,
  scrollTo: ({ top } = {}) => {
    if (typeof top === "number") globalThis.window.scrollY = top;
  },
};
globalThis.requestAnimationFrame = (fn) => {
  const id = ++nextId;
  pending.set(id, fn);
  return id;
};
globalThis.cancelAnimationFrame = (id) => {
  pending.delete(id);
};

const { clamp, lerp, range, smoothstep, easeOutCubic, BEATS, pinProgress } =
  await import("./math.ts");
const { startScroll, drive, refreshScroll, isReducedMotion } =
  await import("./engine.ts");

const approx = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} !== ${b}`);

// 1. Math helpers & BEATS spec T1
assert.equal(clamp(-2), 0);
assert.equal(clamp(2), 1);
assert.equal(clamp(5, 2, 4), 4);
assert.equal(lerp(10, 20, 0.25), 12.5);
approx(range(0.09, ...BEATS.establish), 0.5);
approx(range(0.18, ...BEATS.cruise), 0);
approx(range(0.58, ...BEATS.cruise), 1);
approx(range(0.69, ...BEATS.rush), 0.5);
approx(range(0.9, ...BEATS.apron), 0.5);
assert.equal(range(0.5, 0.5, 0.5), 1);
assert.equal(smoothstep(0), 0);
assert.equal(smoothstep(0.5), 0.5);
assert.equal(smoothstep(1), 1);
assert.equal(easeOutCubic(0), 0);
assert.equal(easeOutCubic(1), 1);
assert.ok(easeOutCubic(0.5) > 0.5);

function tick(ms = 16) {
  now += ms;
  const due = [...pending.values()];
  pending.clear();
  due.forEach((fn) => fn(now));
}

// 2. pinProgress & drive epsilon/viewport/cleanup/refresh
let rect = { top: 0, bottom: 3000, height: 3000 };
const section = { getBoundingClientRect: () => rect };
assert.equal(pinProgress(section).p, 0);

const stop = startScroll();
assert.equal(isReducedMotion(), true);

const calls = [];
const unsub = drive(section, (p, vel, dt) => calls.push({ p, vel, dt }));

// Initial render at p=0
tick();
assert.equal(calls.length, 1);
assert.equal(calls[0].p, 0);

// No movement -> should NOT re-render
tick();
assert.equal(calls.length, 1);

// Movement smaller than 0.00005 -> should NOT re-render
rect = { top: -0.05, bottom: 2999.95, height: 3000 }; // delta p = 0.000025
tick();
assert.equal(calls.length, 1);

// Meaningful scroll movement -> renders with progress & velocity
globalThis.window.scrollY = 1000;
rect = { top: -1000, bottom: 2000, height: 3000 }; // p = 0.5
tick();
assert.equal(calls.length, 2);
assert.equal(calls[1].p, 0.5);
assert.equal(calls[1].vel, 1000);

// Fast jump past bottom out of viewport -> snaps cleanly to 1 once, then stops
globalThis.window.scrollY = 4000;
rect = { top: -4000, bottom: -1000, height: 3000 }; // p = 1, off-screen
tick();
assert.equal(calls.length, 3);
assert.equal(calls[2].p, 1);
tick();
assert.equal(calls.length, 3);

// Refresh scroll resyncs when back in view
rect = { top: 0, bottom: 3000, height: 3000 };
refreshScroll({ reset: true });
tick();
assert.equal(calls.length, 4);
assert.equal(calls[3].p, 0);

// Reduced motion suppresses idle ticks
const idleCalls = [];
const unsubIdle = drive(section, (p) => idleCalls.push(p), { idle: true });
tick();
tick();
assert.equal(idleCalls.length, 1, "idle tick suppressed under reduced motion");

// Cleanup stops loop and unsubscribes cleanly
unsub();
unsubIdle();
stop();
assert.equal(pending.size, 0);
assert.equal(motionListener, null);

console.log("scroll engine ok");
