// Run: node components/hero/pixels.check.mjs  (Node 22.18+ strips the TS types itself)
import assert from "node:assert/strict";
import { toPaths, wheelRows, SPOKES, BIKE, BIKE_COLORS, WHEEL_COLORS } from "./pixels.ts";

// every non-transparent pixel ends up in exactly one 1-row run of its colour
const area = (d) => [...d.matchAll(/h(\d+)/g)].reduce((s, m) => s + Number(m[1]), 0);
const paths = toPaths(["aab.", ".bba"], { a: "#a", b: "#b" });
assert.deepEqual(paths.map((p) => [p.fill, area(p.d)]), [["#a", 3], ["#b", 3]]);
assert.throws(() => toPaths(["x"], {}), /No colour/);

// sprite is a clean rectangle and every char has a colour
assert.equal(BIKE.length, 53);
assert.ok(BIKE.every((r) => r.length === 72));
toPaths(BIKE, BIKE_COLORS);

// wheel: 3 frames per spoke step loop seamlessly, and each frame actually moves
const step = (2 * Math.PI) / SPOKES;
const frames = [0, 1, 2, 3].map((i) => wheelRows(9, (i * step) / 3));
assert.deepEqual(frames[3], frames[0]);
assert.notDeepEqual(frames[1], frames[0]);
assert.notDeepEqual(frames[2], frames[1]);
assert.equal(frames[0].length, 18);
toPaths(frames[0], WHEEL_COLORS);

console.log("pixels ok");
