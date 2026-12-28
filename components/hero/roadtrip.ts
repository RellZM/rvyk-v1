import { clamp, lerp, range, smoothstep } from "../../lib/scroll/math";

/** Upright side-view squash (`asin(0.32) ≈ 18.7°`) matching the classic 2D Aerox silhouette. */
export const UPRIGHT_SQUASH = 0.32;

export const PARK_BUBBLE =
  "Sudah sampai rumah! Mau mampir masuk kenalan lebih jauh, atau cek project lainnya?";

/** C2-continuous quintic ease-in-out (zero 1st & 2nd derivatives at both endpoints). */
function smootherstep(t: number): number {
  const c = clamp(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

/** Smooth C1 bell pulse on 0..1 (peaks at 1 for t=0.5, zero slope at t=0 and t=1). */
function smoothBell(t: number): number {
  const s = Math.sin(Math.PI * clamp(t));
  return s * s;
}

export interface RoadtripStop {
  id: string;
  code: string;
  label: string;
  targetP: number;
}

export interface BillboardWindow {
  id: string;
  enterStart: number;
  holdStart: number;
  holdEnd: number;
  exitEnd: number;
  brakeStart: number;
  accelEnd: number;
  staysAtEnd?: boolean;
  bubble: string;
}

export interface BillboardFrame {
  xVw: number;
  opacity: number;
  active: boolean;
  bubbleOpacity: number;
  bubbleYPx: number;
}

export interface ParkFinaleFrame {
  bayXVw: number;
  bayOpacity: number;
  parkDriveT: number;
  headlampOpacity: number;
  dismountT: number;
  bubbleOpacity: number;
  bubbleYPx: number;
  ctaOpacity: number;
  ctaYPx: number;
  ctaActive: boolean;
}

export interface RoadtripFrame {
  beatIndex: 0 | 1 | 2 | 3 | 4 | 5;
  scrollCueOpacity: number;
  tagline: {
    opacity: number;
    xPx: number;
    yPx: number;
    active: boolean;
  };
  speedFactor: number;
  exhaustOpacity: number;
  aerox: {
    yaw: number;
    roll: number;
    pitch: number;
    squash: number;
    steerDeg: number;
  };
  billboards: BillboardFrame[];
  park: ParkFinaleFrame;
}

export const ROADTRIP_STOPS: readonly RoadtripStop[] = [
  { id: "ride", code: "01", label: "RIDE", targetP: 0.12 },
  { id: "rel", code: "02", label: "REL", targetP: 0.285 },
  { id: "nulis", code: "03", label: "NULIS", targetP: 0.445 },
  { id: "petrolida", code: "04", label: "PETROLIDA", targetP: 0.605 },
  { id: "ibl", code: "05", label: "IBL", targetP: 0.765 },
  { id: "park", code: "06", label: "PARK", targetP: 0.97 },
] as const;

export const BILLBOARD_WINDOWS: readonly BillboardWindow[] = [
  {
    id: "profile",
    enterStart: 0.2,
    holdStart: 0.24,
    holdEnd: 0.33,
    exitEnd: 0.365,
    brakeStart: 0.215,
    accelEnd: 0.365,
    bubble:
      "Eh bentar rek, kenalan dulu! I'm Rel, a web developer focused on building thoughtful digital experiences.",
  },
  {
    id: "nulis",
    enterStart: 0.36,
    holdStart: 0.4,
    holdEnd: 0.49,
    exitEnd: 0.525,
    brakeStart: 0.37,
    accelEnd: 0.525,
    bubble:
      "Ini Nulis, aplikasi catatan stylus Android yang kubuat pakai Kotlin & Jetpack Compose. Semua data offline di device!",
  },
  {
    id: "petrolida",
    enterStart: 0.52,
    holdStart: 0.56,
    holdEnd: 0.65,
    exitEnd: 0.685,
    brakeStart: 0.53,
    accelEnd: 0.685,
    bubble:
      "Kalau yang ini Petrolida 2027 buat SPE ITS. Aku bangun halaman frontend sekaligus integrasi API-nya.",
  },
  {
    id: "ibl",
    enterStart: 0.68,
    holdStart: 0.72,
    holdEnd: 0.81,
    exitEnd: 0.845,
    brakeStart: 0.69,
    accelEnd: 0.845,
    bubble:
      "Satu lagi, IBL 2026! Ada real-time live score dashboard & galeri pemain pakai Next.js. Lanjut ke parkiran yuk!",
  },
] as const;

export function computeBeatIndex(p: number): 0 | 1 | 2 | 3 | 4 | 5 {
  if (p < 0.195) return 0;
  if (p < 0.36) return 1;
  if (p < 0.52) return 2;
  if (p < 0.68) return 3;
  if (p < 0.845) return 4;
  return 5;
}

/**
 * Pure 6-beat Surabaya road-trip timeline evaluator (`p` in `0..1`).
 * Zero DOM dependencies so it stays deterministic and testable directly in Node.
 */
export function evaluateRoadtrip(rawP: number, reduced: boolean): RoadtripFrame {
  const p = clamp(rawP);
  const beatIndex = computeBeatIndex(p);
  const scrollCueOpacity = 1 - range(p, 0.0, 0.06);

  // Beat 1 tagline: rides clean 0.00-0.055, fades in 0.055-0.105, holds 0.105-0.16, exits 0.16-0.205
  const tagIn = smoothstep(range(p, 0.055, 0.105));
  const tagOut = smoothstep(range(p, 0.16, 0.205));
  const tagOpacity = tagIn * (1 - tagOut);
  const tagline = {
    opacity: tagOpacity,
    xPx: reduced ? 0 : lerp(0, -48, tagOut),
    yPx: reduced ? 0 : lerp(24, 0, tagIn) + lerp(0, -24, tagOut),
    active: tagOpacity > 0.02,
  };

  // Evaluate each roadside billboard and its rider speech bubble
  const billboards: BillboardFrame[] = BILLBOARD_WINDOWS.map((w) => {
    const enterT = smoothstep(range(p, w.enterStart, w.holdStart));
    const exitT = w.staysAtEnd ? 0 : smoothstep(range(p, w.holdEnd, w.exitEnd));

    let xVw: number;
    let opacity: number;
    if (p < w.enterStart) {
      xVw = 105;
      opacity = 0;
    } else if (p < w.holdStart) {
      xVw = reduced ? 0 : lerp(105, 0, enterT);
      opacity = reduced ? enterT : clamp(range(p, w.enterStart, w.enterStart + 0.018));
    } else if (w.staysAtEnd || p <= w.holdEnd) {
      xVw = 0;
      opacity = 1;
    } else if (p < w.exitEnd) {
      xVw = reduced ? 0 : lerp(0, -110, exitT);
      opacity = reduced ? 1 - exitT : 1 - range(p, w.exitEnd - 0.015, w.exitEnd);
    } else {
      xVw = -110;
      opacity = 0;
    }

    // Active (clickable & keyboard focusable) strictly during the stop hold window
    const active = p >= w.holdStart - 0.008 && (w.staysAtEnd ? true : p <= w.holdEnd + 0.008);

    // Rider bubble rises gently during the stop and tucks away before launch
    const bIn = smoothstep(range(p, w.holdStart - 0.005, w.holdStart + 0.016));
    const bOut = w.staysAtEnd
      ? 0
      : smoothstep(range(p, w.holdEnd - 0.014, w.holdEnd + 0.004));
    const bubbleOpacity = bIn * (1 - bOut);
    const bubbleYPx = reduced ? 0 : lerp(10, 0, bIn) + lerp(0, -6, bOut);

    return { xVw, opacity, active, bubbleOpacity, bubbleYPx };
  });

  // Compute motor speedFactor (1 = cruising, 0 = stopped at billboard/park) with C2 quintic ramps
  let speedFactor = 1;
  let stopPresence = 0; // 1 while fully stopped at any billboard or parked
  let billboardStopPresence = 0; // 1 while stopped at Beats 2-5 billboards (subtle +4 deg viewer peek)
  let brakeWave = 0; // smooth bell pulse during braking nose-dive
  let accelWave = 0; // smooth bell pulse during acceleration launch

  for (const w of BILLBOARD_WINDOWS) {
    if (p >= w.brakeStart && p < w.holdStart) {
      const tBrakeRaw = range(p, w.brakeStart, w.holdStart);
      const tBrake = smootherstep(tBrakeRaw);
      speedFactor = Math.min(speedFactor, 1 - tBrake);
      stopPresence = Math.max(stopPresence, tBrake);
      billboardStopPresence = Math.max(billboardStopPresence, tBrake);
      brakeWave = Math.max(brakeWave, smoothBell(tBrakeRaw));
    } else if (p >= w.holdStart && (w.staysAtEnd || p <= w.holdEnd)) {
      speedFactor = 0;
      stopPresence = 1;
      billboardStopPresence = 1;
    } else if (!w.staysAtEnd && p > w.holdEnd && p <= w.accelEnd) {
      const tAccel = range(p, w.holdEnd, w.accelEnd);
      const ramp = smootherstep(tAccel);
      speedFactor = Math.min(speedFactor, ramp);
      stopPresence = Math.max(stopPresence, 1 - ramp);
      billboardStopPresence = Math.max(billboardStopPresence, 1 - ramp);
      accelWave = Math.max(accelWave, smoothBell(tAccel));
    }
  }

  // Beat 6 (06 PARK): brake straight into the stop in front of the house (0.855-0.895), then stay parked (0.895-1.00)
  if (p >= 0.855 && p < 0.895) {
    const tParkBrakeRaw = range(p, 0.855, 0.895);
    const tParkBrake = smootherstep(tParkBrakeRaw);
    speedFactor = Math.min(speedFactor, 1 - tParkBrake);
    stopPresence = Math.max(stopPresence, tParkBrake);
    brakeWave = Math.max(brakeWave, smoothBell(tParkBrakeRaw));
  } else if (p >= 0.895) {
    speedFactor = 0;
    stopPresence = 1;
  }

  // Straight parking finale: house enters from right, bike stops facing right (yaw=0), rider dismounts (0.90-0.96)
  const parkSettle = smootherstep(range(p, 0.885, 0.915));
  const bayEnterT = smoothstep(range(p, 0.84, 0.895));
  const parkBayXVw = reduced ? 0 : lerp(105, 0, bayEnterT);
  const parkBayOpacity = reduced
    ? smoothstep(range(p, 0.845, 0.87))
    : clamp(range(p, 0.84, 0.865));
  const parkDriveT = reduced ? (p >= 0.895 ? 1 : 0) : smootherstep(range(p, 0.84, 0.895));
  const parkHeadlampOpacity = reduced
    ? p >= 0.895
      ? 1
      : 0
    : smoothstep(range(p, 0.885, 0.925));
  const dismountT = reduced ? (p >= 0.895 ? 1 : 0) : smootherstep(range(p, 0.9, 0.96));
  const parkBubbleIn = smoothstep(range(p, 0.92, 0.955));
  const parkCtaIn = smoothstep(range(p, 0.92, 0.955));
  const park: ParkFinaleFrame = {
    bayXVw: parkBayXVw,
    bayOpacity: parkBayOpacity,
    parkDriveT,
    headlampOpacity: parkHeadlampOpacity,
    dismountT,
    bubbleOpacity: reduced ? (p >= 0.895 ? 1 : 0) : parkBubbleIn,
    bubbleYPx: reduced ? 0 : lerp(10, 0, parkBubbleIn),
    ctaOpacity: reduced ? (p >= 0.895 ? 1 : 0) : parkCtaIn,
    ctaYPx: reduced ? 0 : lerp(18, 0, parkCtaIn),
    ctaActive: p >= 0.92,
  };

  // Aerox 3D pose: upright side-view during Beats 1-5 (`yaw` within ±4°, `roll = 0`, `squash = 0.32`),
  // then brakes smoothly and parks straight facing right (`yaw = 0°`, `pitch = 0°`, `roll = 0°`) at Beat 6.
  let yaw: number;
  let roll: number;
  let pitch: number;
  let squash: number;

  if (reduced) {
    yaw = p >= 0.895 ? 0 : 4;
    roll = 0;
    pitch = 0;
    squash = UPRIGHT_SQUASH;
    speedFactor = 0;
  } else {
    let baseYaw = 0;
    if (p >= 0.055 && p < 0.12) {
      baseYaw = lerp(0, 4, smootherstep(range(p, 0.055, 0.12)));
    } else if (p >= 0.12 && p < 0.19) {
      baseYaw = lerp(4, 0, smootherstep(range(p, 0.12, 0.19)));
    }

    yaw = lerp(baseYaw, 4, billboardStopPresence) - accelWave * 2.5;
    roll = 0;
    pitch = lerp(-0.4, 0, stopPresence) + brakeWave * 2.2 - accelWave * 2.4;
    squash = UPRIGHT_SQUASH - accelWave * 0.01;
  }

  const steerDeg = reduced ? 0 : clamp(yaw / 28, -0.35, 0.35) * 4;
  const exhaustOpacity = reduced
    ? 0
    : clamp((lerp(0.14, 0.92, clamp(speedFactor)) + accelWave * 0.12) * (1 - parkSettle), 0, 1);

  return {
    beatIndex,
    scrollCueOpacity,
    tagline,
    speedFactor,
    exhaustOpacity,
    aerox: { yaw, roll, pitch, squash, steerDeg },
    billboards,
    park,
  };
}
