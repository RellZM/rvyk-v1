// The Aerox's exhaust: put-put smoke puffs carried back by the wind, road dust off the rear tyre, a rare backfire.
// (0, 0) is the muffler tip. One unit is one bike pixel. Written for this site on top of pixelfx's painter.
import { Rng, fit, hex, WHITE } from "./pixelfx/core/index.js";

const WIND = -46; // what the smoke settles to, roughly the road's speed
const DUST_X = 6, DUST_Y = 14; // back of the rear tyre, where it meets the road

export const meta = {
  size: [80, 44],
  origin: [60, 26],
  loop: true,
  options: { palette: ["#4a4366", "#7a719c", "#b3accd"], flame: ["#ff5a2c", "#ffb020", "#fff3a6"], seed: 4 },
};

export function create(o) {
  const C = fit(o.palette, 3), F = o.flame.map(hex), R = new Rng(o.seed), puffs = [], sparks = [];
  let next = 0, beat = 0, dustNext = 0, popNext = 1.6, flash = 0;
  const puff = (x, y, vx, vy, life, r) => puffs.push({ x, y, vx, vy, life, r, age: 0 });
  return {
    update(dt) {
      flash = Math.max(0, flash - dt);
      if ((next -= dt) <= 0) {
        next += ++beat % 2 ? 0.12 : R.range(0.26, 0.36);
        puff(-1, 0, -R.range(12, 20), -R.range(3, 10), R.range(0.8, 1.1), beat % 2 ? R.range(4, 4.6) : R.range(3, 3.5));
      }
      if ((dustNext -= dt) <= 0) {
        dustNext += R.range(0.07, 0.15);
        puff(DUST_X, DUST_Y - 1, -R.range(20, 36), -R.range(5, 16), R.range(0.35, 0.6), R.range(2, 2.9));
      }
      if ((popNext -= dt) <= 0) {
        popNext += R.range(3, 5);
        flash = 0.1;
        for (let i = 0; i < 7; i++) sparks.push({ x: -2, y: 0, vx: -R.range(40, 90), vy: R.range(-34, 24), age: 0, life: R.range(0.2, 0.45) });
      }
      for (const list of [puffs, sparks])
        for (let i = list.length - 1; i >= 0; i--) {
          const q = list[i];
          if ((q.age += dt) >= q.life) {
            list.splice(i, 1);
            continue;
          }
          if (list === puffs) q.vx += (WIND - q.vx) * 1.5 * dt;
          else q.vy += 110 * dt;
          q.x += q.vx * dt;
          q.y += q.vy * dt;
          if (list === sparks && q.y > DUST_Y) {
            q.y = DUST_Y;
            q.vy *= -0.4;
          }
        }
    },
    draw(p) {
      // oldest first, so fresh puffs sit on top; they shrink away rather than dither, which would read as noise
      for (const q of puffs) {
        const u = q.age / q.life;
        const r = q.r * (u < 0.25 ? 0.55 + u * 1.8 : 1 - (u - 0.25) * 0.75);
        if (r < 1.5) continue;
        p.circle(q.x, q.y, r, u < 0.65 ? C[0] : C[1]);
        p.circle(q.x - r * 0.12, q.y - r * 0.18, r * 0.76, C[1]);
        if (u < 0.5) p.circle(q.x - r * 0.28, q.y - r * 0.38, r * 0.4, C[2]);
      }
      for (const q of sparks) {
        const k = 1 - q.age / q.life, c = k > 0.6 ? F[2] : k > 0.3 ? F[1] : F[0];
        p.line(q.x, q.y, q.x - q.vx * 0.05, q.y - q.vy * 0.05, c);
        p.glow(q.x, q.y, 3, F[1], 0.4 * k);
      }
      if (flash > 0) {
        const k = flash / 0.1;
        p.tri(-1, -3.5 * k, -1, 3.5 * k, -2 - 12 * k, 0, F[0]);
        p.tri(-1, -2.3 * k, -1, 2.3 * k, -2 - 8 * k, 0, F[1]);
        p.tri(-1, -1.2 * k, -1, 1.2 * k, -2 - 4 * k, 0, k > 0.6 ? WHITE : F[2]);
        p.glow(-4, 0, 9, F[0], 0.4 * k);
      }
    },
  };
}
