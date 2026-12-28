import Lenis from "lenis";
import { pinProgress } from "./math";

export interface FrameInfo {
  /** High-resolution timestamp from `requestAnimationFrame` (ms). */
  time: number;
  /** Delta time since the previous frame in seconds, capped at `0.1`. */
  dt: number;
  /** Scroll delta in pixels for the current frame (matches `lenis.velocity`). */
  velocity: number;
  /** Monotonic counter bumped by `refreshScroll` to force a resync pass. */
  epoch: number;
}

export type FrameSubscriber = (frame: FrameInfo) => void;

export type DriveRender = (
  progress: number,
  velocity: number,
  dt: number,
) => void;

export interface DriveOptions {
  /**
   * Continue invoking `render` every frame while the section is near/in the
   * viewport even when scroll progress hasn't changed (e.g. idle wheel/ambient
   * animation). Automatically suppressed when `prefers-reduced-motion: reduce`.
   */
  idle?: boolean;
  /** Extra px margin above and below the viewport considered active (default `120`). */
  margin?: number;
  /** Minimum progress change required to re-render (default `0.00005`). */
  epsilon?: number;
}

const DEFAULT_MARGIN = 120;
const DEFAULT_EPSILON = 0.00005;

const subscribers = new Set<FrameSubscriber>();
let lenis: Lenis | null = null;
let motionQuery: MediaQueryList | null = null;
let reducedMotion = false;
let rafId = 0;
let mountCount = 0;
let lastTime = 0;
let lastScrollY = 0;
let syncEpoch = 0;

function createLenis(): Lenis {
  return new Lenis({
    lerp: 0.09,
    smoothWheel: true,
    wheelMultiplier: 0.9,
    autoRaf: false,
    anchors: true,
    stopInertiaOnNavigate: true,
  });
}

function destroyLenis() {
  lenis?.destroy();
  lenis = null;
}

function onMotionChange(event: MediaQueryListEvent) {
  reducedMotion = event.matches;
  if (reducedMotion) {
    destroyLenis();
  } else if (mountCount > 0 && !lenis) {
    lenis = createLenis();
  }
  syncEpoch++;
}

function loop(time: number) {
  if (mountCount <= 0) return;
  const dt =
    lastTime > 0 ? Math.min(0.1, Math.max(0, (time - lastTime) / 1000)) : 1 / 60;
  lastTime = time;

  let velocity = 0;
  if (lenis) {
    lenis.raf(time);
    velocity = lenis.velocity;
    lastScrollY = lenis.scroll;
  } else {
    const y = window.scrollY;
    velocity = y - lastScrollY;
    lastScrollY = y;
  }

  const frame: FrameInfo = { time, dt, velocity, epoch: syncEpoch };
  subscribers.forEach((fn) => fn(frame));
  rafId = requestAnimationFrame(loop);
}

/**
 * Start the single page-wide scroll rAF loop and Lenis (disabled under
 * `prefers-reduced-motion: reduce`). Returns a cleanup function.
 */
export function startScroll(): () => void {
  if (typeof window === "undefined") return () => {};

  mountCount++;
  if (mountCount === 1) {
    motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotion = motionQuery.matches;
    motionQuery.addEventListener("change", onMotionChange);

    if (!reducedMotion) {
      lenis = createLenis();
    }

    lastTime = 0;
    lastScrollY = window.scrollY;
    rafId = requestAnimationFrame(loop);
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    mountCount = Math.max(0, mountCount - 1);
    if (mountCount === 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
      motionQuery?.removeEventListener("change", onMotionChange);
      motionQuery = null;
      destroyLenis();
    }
  };
}

/** Subscribe a raw callback to the shared rAF loop. Returns unsubscribe. */
export function onFrame(fn: FrameSubscriber): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

/**
 * Drive a scroll-linked section without triggering React re-renders.
 * Calls `render(progress, velocity, dt)` only while `section` is in/near the
 * viewport and `progress` moved by `>= epsilon` (or every frame when `idle`
 * is enabled and reduced motion is off). Returns an unsubscribe function.
 */
export function drive(
  section: HTMLElement,
  render: DriveRender,
  options: DriveOptions = {},
): () => void {
  const { idle = false, margin = DEFAULT_MARGIN, epsilon = DEFAULT_EPSILON } =
    options;
  let lastProgress = -1;
  let seenEpoch = -1;

  return onFrame(({ dt, velocity, epoch }) => {
    if (seenEpoch !== epoch) {
      seenEpoch = epoch;
      lastProgress = -1;
    }

    const { p, rect, vh } = pinProgress(section);
    const inView = rect.bottom >= -margin && rect.top <= vh + margin;

    if (!inView) {
      // Snap cleanly to 0 or 1 if a fast scroll jumped past the section edges.
      if (
        lastProgress !== -1 &&
        (p === 0 || p === 1) &&
        Math.abs(p - lastProgress) >= epsilon
      ) {
        lastProgress = p;
        render(p, 0, dt);
      }
      return;
    }

    const moved = lastProgress === -1 || Math.abs(p - lastProgress) >= epsilon;
    const tickIdle = idle && !reducedMotion;
    if (!moved && !tickIdle) return;

    lastProgress = p;
    render(p, velocity, dt);
  });
}

/** Scroll smoothly through Lenis (or jump natively when reduced motion is active). */
export function scrollToTarget(
  target: number | string | HTMLElement,
  options?: { immediate?: boolean; duration?: number; offset?: number },
): void {
  if (typeof window === "undefined") return;
  const el =
    typeof target === "string"
      ? document.querySelector<HTMLElement>(target)
      : target;
  if (el == null) return;

  if (lenis) {
    lenis.scrollTo(el, {
      duration: options?.duration ?? 1.2,
      immediate: options?.immediate,
      offset: options?.offset,
    });
    return;
  }

  if (typeof el === "number") {
    window.scrollTo({ top: el + (options?.offset ?? 0) });
  } else {
    el.scrollIntoView();
  }
}

/**
 * Recalculate scroll bounds and force active `drive()` sections to resync.
 * Pass `{ reset: true }` on route transitions to jump cleanly to the top.
 */
export function refreshScroll(options?: { reset?: boolean }): void {
  if (typeof window === "undefined") return;

  if (options?.reset) {
    if (lenis) {
      lenis.reset();
      lenis.scrollTo(0, { immediate: true, force: true });
    } else {
      window.scrollTo(0, 0);
    }
    lastScrollY = window.scrollY;
  }

  lenis?.resize();
  syncEpoch++;
}

/** Returns whether `prefers-reduced-motion: reduce` is currently active. */
export function isReducedMotion(): boolean {
  if (motionQuery) return reducedMotion;
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
