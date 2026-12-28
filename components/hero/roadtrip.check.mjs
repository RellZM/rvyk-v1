// Run: node components/hero/roadtrip.check.mjs (Node 24 strips TS types natively)
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import { resolve as resolvePath, dirname } from "node:path";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier.startsWith(".") &&
      !specifier.endsWith(".ts") &&
      !specifier.endsWith(".mjs") &&
      context.parentURL?.endsWith(".ts")
    ) {
      const dir = dirname(fileURLToPath(context.parentURL));
      return { url: pathToFileURL(resolvePath(dir, `${specifier}.ts`)).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const {
  evaluateRoadtrip,
  ROADTRIP_STOPS,
  BILLBOARD_WINDOWS,
  PARK_BUBBLE,
  UPRIGHT_SQUASH,
} = await import("./roadtrip.ts");

assert.equal(ROADTRIP_STOPS.length, 6);
assert.equal(ROADTRIP_STOPS[5].code, "06");
assert.equal(ROADTRIP_STOPS[5].label, "PARK");
assert.equal(BILLBOARD_WINDOWS.length, 4);
assert.ok(PARK_BUBBLE.includes("Sudah sampai rumah!"), `unexpected park bubble copy: ${PARK_BUBBLE}`);
assert.ok(!PARK_BUBBLE.includes("\u2014"), "park bubble must not contain em-dash");
for (const w of BILLBOARD_WINDOWS) {
  assert.ok(!w.bubble.includes("\u2014"), `billboard ${w.id} bubble must not contain em-dash`);
}
assert.ok(UPRIGHT_SQUASH >= 0.28 && UPRIGHT_SQUASH <= 0.36, `upright squash out of range: ${UPRIGHT_SQUASH}`);

// 1. Beat 1: cruising clean upright at p=0.00, tagline visible at p=0.12, exits by p=0.22
const f0 = evaluateRoadtrip(0.0, false);
assert.equal(f0.beatIndex, 0);
assert.equal(f0.scrollCueOpacity, 1);
assert.equal(f0.tagline.opacity, 0);
assert.equal(f0.speedFactor, 1);
assert.equal(f0.aerox.yaw, 0);
assert.equal(f0.aerox.roll, 0);
assert.equal(f0.aerox.squash, UPRIGHT_SQUASH);
assert.equal(f0.park.parkDriveT, 0);
assert.equal(f0.park.ctaActive, false);

const fCueMid = evaluateRoadtrip(0.03, false);
assert.ok(fCueMid.scrollCueOpacity > 0.4 && fCueMid.scrollCueOpacity < 0.6, `scroll cue fading at p=0.03, got ${fCueMid.scrollCueOpacity}`);
assert.equal(evaluateRoadtrip(0.065, false).scrollCueOpacity, 0, "scroll cue faded out for p > 0.06");

const fTag = evaluateRoadtrip(0.12, false);
assert.equal(fTag.beatIndex, 0);
assert.equal(fTag.scrollCueOpacity, 0);
assert.equal(fTag.tagline.opacity, 1);
assert.ok(Math.abs(fTag.aerox.yaw) <= 4.1, `expected upright yaw within ±4 at p=0.12, got ${fTag.aerox.yaw}`);
assert.equal(fTag.aerox.roll, 0);
assert.equal(fTag.park.ctaActive, false);

const fTagExit = evaluateRoadtrip(0.225, false);
assert.equal(fTagExit.tagline.opacity, 0);
assert.ok(fTagExit.aerox.pitch > 0, "braking nose-dive entering Beat 2 stop");

// 2. All 4 billboard stops (02 REL - 05 IBL): upright side-view, bike stops, billboard centered & active
const stopSamples = [
  { p: 0.285, beat: 1, idx: 0 },
  { p: 0.445, beat: 2, idx: 1 },
  { p: 0.605, beat: 3, idx: 2 },
  { p: 0.765, beat: 4, idx: 3 },
];

for (const s of stopSamples) {
  const f = evaluateRoadtrip(s.p, false);
  assert.equal(f.beatIndex, s.beat, `beat at p=${s.p}`);
  assert.equal(f.speedFactor, 0, `bike stopped at p=${s.p}`);
  assert.ok(Math.abs(f.aerox.yaw) <= 4.1, `upright yaw within ±4 at p=${s.p}, got ${f.aerox.yaw}`);
  assert.equal(f.aerox.roll, 0, `zero sideways roll at p=${s.p}`);
  assert.equal(f.aerox.squash, UPRIGHT_SQUASH, `upright squash at p=${s.p}`);
  assert.equal(f.billboards[s.idx].xVw, 0, `billboard ${s.idx} centered at p=${s.p}`);
  assert.equal(f.billboards[s.idx].active, true, `billboard ${s.idx} active at p=${s.p}`);
  assert.equal(f.billboards[s.idx].bubbleOpacity, 1, `bubble ${s.idx} visible at p=${s.p}`);
  assert.equal(f.park.ctaActive, false, `park CTAs inactive at p=${s.p}`);
}

// 3. Ride-between-stops acceleration legs (including IBL -> PARK leg at p=0.83)
for (const accelP of [0.348, 0.508, 0.668, 0.828]) {
  const f = evaluateRoadtrip(accelP, false);
  assert.ok(f.speedFactor > 0.5, `bike moving at p=${accelP}, got ${f.speedFactor}`);
  assert.ok(f.aerox.pitch < -1.2, `acceleration pitch at p=${accelP}, got ${f.aerox.pitch}`);
  assert.equal(f.aerox.roll, 0, `upright roll during accel at p=${accelP}`);
  assert.ok(f.exhaustOpacity > 0.6, `exhaust puffing on launch at p=${accelP}`);
  assert.equal(f.park.ctaActive, false, `park CTAs inactive during accel at p=${accelP}`);
}

// 3b. Smooth launch out of every stop (zero revSurge spike, zero-slope start at holdEnd, C1 continuity)
for (const w of BILLBOARD_WINDOWS) {
  const fAtHoldEnd = evaluateRoadtrip(w.holdEnd, false);
  assert.equal(fAtHoldEnd.speedFactor, 0, `still stopped at holdEnd for ${w.id}`);

  const span = w.accelEnd - w.holdEnd;
  const fEarlyLaunch = evaluateRoadtrip(w.holdEnd + span * 0.05, false);
  assert.ok(
    fEarlyLaunch.speedFactor > 0 && fEarlyLaunch.speedFactor < 0.015,
    `expected ultra-gentle launch at 5% past holdEnd for ${w.id}, got ${fEarlyLaunch.speedFactor}`,
  );

  let prevSpeed = 0;
  for (let s = 1; s <= 20; s++) {
    const cur = evaluateRoadtrip(w.holdEnd + (span * s) / 20, false);
    assert.ok(
      cur.speedFactor >= prevSpeed - 1e-9 && cur.speedFactor <= 1.0001,
      `non-monotonic or overshoot launch speed for ${w.id} at step ${s}: ${prevSpeed} -> ${cur.speedFactor}`,
    );
    prevSpeed = cur.speedFactor;
  }
}

// Fine-grained continuity sweep across 0..1: zero discontinuous jumps in speedFactor, pitch, or yaw
{
  const steps = 500;
  let prev = evaluateRoadtrip(0, false);
  for (let i = 1; i <= steps; i++) {
    const p = i / steps;
    const cur = evaluateRoadtrip(p, false);
    const dSpeed = Math.abs(cur.speedFactor - prev.speedFactor);
    const dPitch = Math.abs(cur.aerox.pitch - prev.aerox.pitch);
    const dYaw = Math.abs(cur.aerox.yaw - prev.aerox.yaw);
    const dDismount = Math.abs(cur.park.dismountT - prev.park.dismountT);
    const dParkDrive = Math.abs(cur.park.parkDriveT - prev.park.parkDriveT);
    assert.ok(dSpeed <= 0.18, `speedFactor discontinuity (${dSpeed.toFixed(4)}) at p=${p}`);
    assert.ok(dPitch <= 0.65, `pitch discontinuity (${dPitch.toFixed(4)}) at p=${p}`);
    assert.ok(dYaw <= 2.5, `yaw discontinuity (${dYaw.toFixed(4)}) at p=${p}`);
    assert.ok(dDismount <= 0.12, `dismountT discontinuity (${dDismount.toFixed(4)}) at p=${p}`);
    assert.ok(dParkDrive <= 0.12, `parkDriveT discontinuity (${dParkDrive.toFixed(4)}) at p=${p}`);
    prev = cur;
  }

  // Exact boundary smoothness check (zero step jump & near-zero slope at stop/start transitions)
  const boundaries = [
    ...BILLBOARD_WINDOWS.flatMap((w) => [w.brakeStart, w.holdStart, w.holdEnd, w.accelEnd]),
    0.855,
    0.895,
  ];
  for (const b of boundaries) {
    const before = evaluateRoadtrip(b - 0.0005, false);
    const at = evaluateRoadtrip(b, false);
    const after = evaluateRoadtrip(b + 0.0005, false);
    assert.ok(
      Math.abs(after.speedFactor - before.speedFactor) < 0.01,
      `non-zero speed jump across boundary p=${b}: ${before.speedFactor} -> ${at.speedFactor} -> ${after.speedFactor}`,
    );
    assert.ok(
      Math.abs(after.aerox.pitch - before.aerox.pitch) < 0.03,
      `non-zero pitch jump across boundary p=${b}: ${before.aerox.pitch} -> ${at.aerox.pitch} -> ${after.aerox.pitch}`,
    );
  }
}

// 4. Beat 6 (06 PARK): drive onto front yard (0.84 -> 0.895), straight stop facing right (yaw=0), rider dismounts (0.90 -> 0.96)
const fParkApproach = evaluateRoadtrip(0.8675, false);
assert.ok(
  fParkApproach.park.parkDriveT > 0.45 && fParkApproach.park.parkDriveT < 0.55,
  `smooth mid parkDriveT at p=0.8675, got ${fParkApproach.park.parkDriveT}`,
);

const fParkStop = evaluateRoadtrip(0.895, false);
assert.equal(fParkStop.beatIndex, 5);
assert.equal(fParkStop.speedFactor, 0);
assert.equal(fParkStop.aerox.yaw, 0, `straight yaw=0 at park stop, got ${fParkStop.aerox.yaw}`);
assert.equal(fParkStop.park.bayXVw, 0, "house settled when bike stops");
assert.equal(fParkStop.park.parkDriveT, 1, "bike fully driven onto front yard at park stop");
assert.equal(fParkStop.park.dismountT, 0, "rider still on bike before p=0.90");

const fDismountMid = evaluateRoadtrip(0.93, false);
assert.equal(fDismountMid.beatIndex, 5);
assert.equal(fDismountMid.speedFactor, 0);
assert.equal(fDismountMid.aerox.yaw, 0, `straight yaw=0 while dismounting, got ${fDismountMid.aerox.yaw}`);
assert.ok(
  fDismountMid.park.dismountT > 0.45 && fDismountMid.park.dismountT < 0.55,
  `smooth mid-dismount at p=0.93, got ${fDismountMid.park.dismountT}`,
);

for (const parkP of [0.96, 0.97, 1.0]) {
  const f = evaluateRoadtrip(parkP, false);
  assert.equal(f.beatIndex, 5, `beat 6 at p=${parkP}`);
  assert.equal(f.speedFactor, 0, `bike stopped at p=${parkP}`);
  assert.equal(f.exhaustOpacity, 0, `exhaust off while parked at p=${parkP}`);
  assert.equal(f.aerox.yaw, 0, `straight right-facing yaw=0 at p=${parkP}`);
  assert.equal(f.aerox.roll, 0, `zero roll at p=${parkP}`);
  assert.equal(f.aerox.pitch, 0, `zero pitch at p=${parkP}`);
  assert.equal(f.aerox.squash, UPRIGHT_SQUASH, `upright squash at p=${parkP}`);
  assert.equal(f.aerox.steerDeg, 0, `straight handlebar at p=${parkP}`);
  assert.equal(f.park.bayXVw, 0, `house settled at p=${parkP}`);
  assert.equal(f.park.bayOpacity, 1, `house visible at p=${parkP}`);
  assert.equal(f.park.parkDriveT, 1, `bike parked in front yard at p=${parkP}`);
  assert.equal(f.park.headlampOpacity, 1, `headlamp glow visible at p=${parkP}`);
  assert.equal(f.park.dismountT, 1, `rider fully dismounted at p=${parkP}`);
  assert.equal(f.park.bubbleOpacity, 1, `park bubble visible at p=${parkP}`);
  assert.equal(f.park.ctaOpacity, 1, `park CTAs visible at p=${parkP}`);
  assert.equal(f.park.ctaActive, true, `park CTAs interactive at p=${parkP}`);
  assert.ok(
    f.billboards.every((b) => !b.active && b.opacity === 0),
    `all billboards hidden & inactive at p=${parkP}`,
  );
}

// 5. Mutual exclusion across entire 0..1 timeline:
//    - At most 1 interactive surface (either a billboard OR Beat 6 CTAs)
//    - Entire ride stays upright side-view (|yaw| <= 4.1, roll === 0)
//    - dismountT === 0 throughout Beats 1-5 (beatIndex < 5)
//    - Park CTAs active ONLY during Beat 6 (beatIndex === 5)
for (let i = 0; i <= 250; i++) {
  const p = i / 250;
  const f = evaluateRoadtrip(p, false);
  const activeBoards = f.billboards.filter((b) => b.active).length;
  const totalInteractive = activeBoards + (f.park.ctaActive ? 1 : 0);
  assert.ok(totalInteractive <= 1, `overlapping interactive targets (${totalInteractive}) at p=${p}`);
  if (f.park.ctaActive) {
    assert.equal(f.beatIndex, 5, `park CTAs must only be active in Beat 6, got beat ${f.beatIndex} at p=${p}`);
  }
  if (f.beatIndex < 5) {
    assert.equal(f.park.dismountT, 0, `dismountT must stay 0 in Beats 1-5, got ${f.park.dismountT} at p=${p}`);
  }
  if (p <= 0.84) {
    assert.equal(f.park.parkDriveT, 0, `parkDriveT must stay 0 before p=0.84, got ${f.park.parkDriveT} at p=${p}`);
  }
  assert.equal(f.aerox.roll, 0, `roll must stay 0 at p=${p}`);
  assert.ok(f.aerox.squash >= 0.28 && f.aerox.squash <= 0.36, `upright squash at p=${p}, got ${f.aerox.squash}`);
  assert.ok(Math.abs(f.aerox.yaw) <= 4.1, `side-view yaw drift at p=${p}: ${f.aerox.yaw}`);
}

// 6. Reduced motion: upright static pose for stops, straight parked yaw=0 & dismounted at Beat 6 park, zero exhaust/speed
for (const s of stopSamples) {
  const f = evaluateRoadtrip(s.p, true);
  assert.equal(f.aerox.yaw, 4);
  assert.equal(f.aerox.pitch, 0);
  assert.equal(f.aerox.roll, 0);
  assert.equal(f.aerox.squash, UPRIGHT_SQUASH);
  assert.equal(f.speedFactor, 0);
  assert.equal(f.exhaustOpacity, 0);
  assert.equal(f.billboards[s.idx].xVw, 0);
  assert.equal(f.billboards[s.idx].opacity, 1);
  assert.equal(f.billboards[s.idx].active, true);
  assert.equal(f.park.parkDriveT, 0);
  assert.equal(f.park.dismountT, 0);
  assert.equal(f.park.ctaActive, false);
}

const fParkReduced = evaluateRoadtrip(1.0, true);
assert.equal(fParkReduced.beatIndex, 5);
assert.equal(fParkReduced.aerox.yaw, 0);
assert.equal(fParkReduced.aerox.squash, UPRIGHT_SQUASH);
assert.equal(fParkReduced.speedFactor, 0);
assert.equal(fParkReduced.exhaustOpacity, 0);
assert.equal(fParkReduced.park.parkDriveT, 1);
assert.equal(fParkReduced.park.dismountT, 1);
assert.equal(fParkReduced.park.ctaActive, true);
assert.equal(fParkReduced.park.ctaOpacity, 1);
assert.equal(fParkReduced.park.bubbleOpacity, 1);

console.log("roadtrip timeline ok");
