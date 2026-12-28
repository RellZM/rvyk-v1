export const clamp = (v: number, min = 0, max = 1): number =>
  Math.min(max, Math.max(min, v));

export const lerp = (a: number, b: number, t: number): number =>
  a + (b - a) * t;

/** Where `v` sits between `a` and `b`, clamped to 0–1. */
export const range = (v: number, a: number, b: number): number =>
  a === b ? (v >= b ? 1 : 0) : clamp((v - a) / (b - a));

export const smoothstep = (t: number): number => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};

export const easeOutCubic = (t: number): number => {
  const c = clamp(t);
  return 1 - (1 - c) ** 3;
};

/**
 * Scroll beat windows (`p` 0 → 1) for the `#ride` stage (Spec T1).
 * 0.00–0.18  Establish
 * 0.18–0.58  Hero Cruise & 3D Yaw Sweep
 * 0.58–0.80  Foreground Rush
 * 0.80–1.00  Apron Hand-off
 */
export const BEATS = {
  establish: [0.0, 0.18],
  cruise: [0.18, 0.58],
  rush: [0.58, 0.8],
  apron: [0.8, 1.0],
} as const satisfies Record<string, readonly [number, number]>;

export type BeatName = keyof typeof BEATS;

/**
 * Progress through a tall section whose child is `position: sticky`.
 * 0 when the section's top meets the viewport top, 1 when the pinned child is about to unpin.
 */
export function pinProgress(el: HTMLElement): {
  p: number;
  rect: DOMRect;
  vh: number;
} {
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight;
  return { p: clamp(-rect.top / Math.max(1, rect.height - vh)), rect, vh };
}
