"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent,
} from "react";
import PixelFx from "@/components/fx/PixelFx";
import SpriteStackCanvas, {
  type SpriteStackCanvasHandle,
  type SpriteStackPose,
} from "@/components/SpriteStackCanvas";
import { onFrame } from "@/lib/scroll/engine";

const BLINK_CLOSED_MS = 140;
const BLINK_MIN_OPEN_MS = 2200;
const BLINK_MAX_OPEN_MS = 4800;
const TOUCH_BUBBLE_MS = 3500;

const REST_YAW = 14;
const REST_PITCH = 0;
const MAX_FOLLOW_YAW = 28;
const MAX_FOLLOW_PITCH = 12;
const MAX_SCROLL_YAW = 14;
const MAX_SCROLL_PITCH = 4;
const FOLLOW_RADIUS_PX = 320;
const DRAG_THRESHOLD_PX = 6;
const DRAG_DEG_PER_PX = 0.9;
const DRAG_HOLD_MS = 650;
const LERP_RATE = 10;
const STOP_EPSILON = 0.08;

export const MASCOT_STAGE: readonly [number, number] = [42, 58];
export const MASCOT_ORIGIN: readonly [number, number] = [21, 41];
export const INITIAL_POSE: SpriteStackPose = { yaw: REST_YAW, pitch: REST_PITCH, roll: 0, squash: 0.75 };
export const REDUCED_POSE: SpriteStackPose = { yaw: 14, pitch: 0, roll: 0, squash: 0.75 };
export const MASCOT_OUTLINE = {
  dark: [74, 20, 40] as const, // #4A1428
  light: [36, 13, 18] as const, // #240D12
};

// [line, English meaning of the Javanese words]. The first line is the greeting.
export const CHAT_LINES: [string, string][] = [
  ["Hi rek, I'm Rvyk. Nice to meet u.", "rek = buddy, pal"],
  ["Suroboyo is panas pol today, right?", "Suroboyo = Surabaya · panas pol = crazy hot"],
  ["Wis mangan? Don't code on an empty stomach.", "wis mangan = eaten yet"],
  ["Any plans for the weekend? Maybe just turu all day.", "turu = sleep"],
  ["Yo opo kabare? Everything good?", "yo opo kabare = how are you"],
  ["Wanna ngopi later? I know a good spot.", "ngopi = grab a coffee"],
  ["That bug? Wis tak fix, santai ae.", "wis tak fix = I already fixed it · santai ae = just chill"],
  ["Scroll down, delok my work sek.", "delok = check out · sek = for a sec"],
  ["Ojo lali drink water, rek.", "ojo lali = don't forget · rek = buddy"],
  ["Suwun for stopping by, ati-ati yo!", "suwun = thanks · ati-ati = take care"],
];

export type Expression = "open" | "closed" | "hover" | "active";

const DESKTOP_MQ = "(min-width: 640px)";
function subscribeDesktop(cb: () => void) {
  const mq = window.matchMedia(DESKTOP_MQ);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const getDesktopSnapshot = () => window.matchMedia(DESKTOP_MQ).matches;
const getDesktopServerSnapshot = () => true;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wrapAngle(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a <= -180) a += 360;
  return a;
}

export default function Mascot() {
  const [blinkClosed, setBlinkClosed] = useState(false);
  const [open, setOpen] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [lineIndex, setLineIndex] = useState(0);
  const [burst, setBurst] = useState(0); // click count while a burst is playing, 0 when idle
  const endBurst = useCallback(() => setBurst(0), []);

  const isDesktop = useSyncExternalStore(
    subscribeDesktop,
    getDesktopSnapshot,
    getDesktopServerSnapshot,
  );
  const scale = isDesktop ? 5 : 4;

  const hasGreeted = useRef(false);
  const bubbleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const mascotRef = useRef<SpriteStackCanvasHandle>(null);

  const animRef = useRef<{
    yaw: number;
    pitch: number;
    targetYaw: number;
    targetPitch: number;
    scrollYaw: number;
    scrollPitch: number;
    rafId: number | null;
    lastTime: number;
    activeDecal: Expression;
    isVisible: boolean;
    reducedMotion: boolean;
    canHover: boolean;
    isDragging: boolean;
    dragMoved: boolean;
    dragStartX: number;
    dragStartY: number;
    dragLastX: number;
    dragPointerId: number | null;
    suppressClick: boolean;
    returnTimer: ReturnType<typeof setTimeout> | null;
  }>({
    yaw: REST_YAW,
    pitch: REST_PITCH,
    targetYaw: REST_YAW,
    targetPitch: REST_PITCH,
    scrollYaw: 0,
    scrollPitch: 0,
    rafId: null,
    lastTime: 0,
    activeDecal: "open",
    isVisible: true,
    reducedMotion: false,
    canHover: true,
    isDragging: false,
    dragMoved: false,
    dragStartX: 0,
    dragStartY: 0,
    dragLastX: 0,
    dragPointerId: null,
    suppressClick: false,
    returnTimer: null,
  });

  const expression: Expression = pressed ? "active" : open ? "hover" : blinkClosed ? "closed" : "open";
  const [line, gloss] = CHAT_LINES[lineIndex];

  useEffect(() => {
    animRef.current.activeDecal = expression;
  }, [expression]);

  const startRaf = useCallback(() => {
    const a = animRef.current;
    if (a.rafId !== null || a.reducedMotion || !a.isVisible) return;
    a.lastTime = performance.now();

    const tick = (now: number) => {
      a.rafId = null;
      if (!a.isVisible || a.reducedMotion) return;

      const dt = Math.min((now - a.lastTime) / 1000, 0.05);
      a.lastTime = now;
      const alpha = 1 - Math.exp(-LERP_RATE * dt);

      const goalYaw = a.targetYaw + (a.reducedMotion ? 0 : a.scrollYaw);
      const goalPitch = a.targetPitch + (a.reducedMotion ? 0 : a.scrollPitch);

      a.yaw += (goalYaw - a.yaw) * alpha;
      a.pitch += (goalPitch - a.pitch) * alpha;

      const settled =
        !a.isDragging &&
        Math.abs(goalYaw - a.yaw) < STOP_EPSILON &&
        Math.abs(goalPitch - a.pitch) < STOP_EPSILON;

      if (settled) {
        a.yaw = goalYaw;
        a.pitch = goalPitch;
      }

      mascotRef.current?.render({
        yaw: a.yaw,
        pitch: a.pitch,
        roll: 0,
        squash: 0.75,
        activeDecal: a.activeDecal,
      });

      if (!settled) {
        a.rafId = requestAnimationFrame(tick);
      }
    };

    a.rafId = requestAnimationFrame(tick);
  }, []);

  // Random blink loop
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;

    const scheduleBlink = () => {
      const openFor = BLINK_MIN_OPEN_MS + Math.random() * (BLINK_MAX_OPEN_MS - BLINK_MIN_OPEN_MS);
      timeout = setTimeout(() => {
        setBlinkClosed(true);
        timeout = setTimeout(() => {
          setBlinkClosed(false);
          scheduleBlink();
        }, BLINK_CLOSED_MS);
      }, openFor);
    };

    scheduleBlink();
    return () => {
      clearTimeout(timeout);
      if (bubbleTimer.current) clearTimeout(bubbleTimer.current);
    };
  }, []);

  // Pointer-follow, visibility gating, and reduced-motion/hover capability listeners
  useEffect(() => {
    const a = animRef.current;
    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hoverMq = window.matchMedia("(hover: hover)");

    const syncCapabilities = () => {
      a.reducedMotion = motionMq.matches;
      a.canHover = hoverMq.matches;
      if (a.reducedMotion) {
        a.scrollYaw = 0;
        a.scrollPitch = 0;
        if (a.rafId !== null) {
          cancelAnimationFrame(a.rafId);
          a.rafId = null;
        }
      }
    };
    syncCapabilities();
    motionMq.addEventListener("change", syncCapabilities);
    hoverMq.addEventListener("change", syncCapabilities);

    let io: IntersectionObserver | null = null;
    if (btnRef.current && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        ([entry]) => {
          a.isVisible = entry.isIntersecting;
          if (!a.isVisible && a.rafId !== null) {
            cancelAnimationFrame(a.rafId);
            a.rafId = null;
          } else if (a.isVisible) {
            const goalYaw = a.targetYaw + (a.reducedMotion ? 0 : a.scrollYaw);
            const goalPitch = a.targetPitch + (a.reducedMotion ? 0 : a.scrollPitch);
            if (a.yaw !== goalYaw || a.pitch !== goalPitch) startRaf();
          }
        },
        { rootMargin: "120px 0px" },
      );
      io.observe(btnRef.current);
    }

    // Subtle scroll-linked yaw/tilt based on #intro position in viewport (additive with pointer-follow & drag)
    const unsubScroll = onFrame(() => {
      if (a.reducedMotion || !a.isVisible) return;
      const el = btnRef.current;
      if (!el) return;
      const anchor = el.closest<HTMLElement>("#intro") ?? el;
      const rect = anchor.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const centerNorm = clamp((rect.top + rect.height * 0.5 - vh * 0.5) / (vh * 0.65), -1, 1);
      const nextScrollYaw = centerNorm * MAX_SCROLL_YAW;
      const nextScrollPitch = -centerNorm * MAX_SCROLL_PITCH;
      if (
        Math.abs(nextScrollYaw - a.scrollYaw) > 0.05 ||
        Math.abs(nextScrollPitch - a.scrollPitch) > 0.05
      ) {
        a.scrollYaw = nextScrollYaw;
        a.scrollPitch = nextScrollPitch;
        startRaf();
      }
    });

    const onWindowPointerMove = (e: globalThis.PointerEvent) => {
      if (e.pointerType !== "mouse" || !a.canHover || a.reducedMotion || !a.isVisible || a.isDragging) {
        return;
      }
      if (a.returnTimer !== null) return;
      const el = btnRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const nx = clamp((e.clientX - (rect.left + rect.width * 0.5)) / FOLLOW_RADIUS_PX, -1, 1);
      const ny = clamp((e.clientY - (rect.top + rect.height * 0.5)) / FOLLOW_RADIUS_PX, -1, 1);
      // +y facing rig: negative yaw turns face right (+x), positive pitch tilts face up (+z)
      a.targetYaw = -nx * MAX_FOLLOW_YAW;
      a.targetPitch = -ny * MAX_FOLLOW_PITCH;
      startRaf();
    };

    const onDocPointerLeave = () => {
      if (a.reducedMotion || a.isDragging) return;
      a.targetYaw = REST_YAW;
      a.targetPitch = REST_PITCH;
      startRaf();
    };

    const onWindowPointerEnd = (e: globalThis.PointerEvent) => {
      if (!a.isDragging || a.dragPointerId !== e.pointerId || a.dragMoved) return;
      a.isDragging = false;
      a.dragPointerId = null;
      setPressed(false);
    };

    window.addEventListener("pointermove", onWindowPointerMove, { passive: true });
    window.addEventListener("pointerup", onWindowPointerEnd);
    window.addEventListener("pointercancel", onWindowPointerEnd);
    document.documentElement.addEventListener("pointerleave", onDocPointerLeave);

    return () => {
      unsubScroll();
      motionMq.removeEventListener("change", syncCapabilities);
      hoverMq.removeEventListener("change", syncCapabilities);
      io?.disconnect();
      window.removeEventListener("pointermove", onWindowPointerMove);
      window.removeEventListener("pointerup", onWindowPointerEnd);
      window.removeEventListener("pointercancel", onWindowPointerEnd);
      document.documentElement.removeEventListener("pointerleave", onDocPointerLeave);
      if (a.rafId !== null) {
        cancelAnimationFrame(a.rafId);
        a.rafId = null;
      }
      if (a.returnTimer !== null) {
        clearTimeout(a.returnTimer);
        a.returnTimer = null;
      }
    };
  }, [startRaf]);

  function say() {
    if (bubbleTimer.current) clearTimeout(bubbleTimer.current);
    setLineIndex(hasGreeted.current ? 1 + Math.floor(Math.random() * (CHAT_LINES.length - 1)) : 0);
    hasGreeted.current = true;
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setPressed(false);
  }

  function handlePointerDown(e: PointerEvent<HTMLButtonElement>) {
    setPressed(true);
    const a = animRef.current;
    if (a.returnTimer !== null) {
      clearTimeout(a.returnTimer);
      a.returnTimer = null;
    }
    a.isDragging = true;
    a.dragMoved = false;
    a.suppressClick = false;
    a.dragStartX = e.clientX;
    a.dragStartY = e.clientY;
    a.dragLastX = e.clientX;
    a.dragPointerId = e.pointerId;
  }

  function handlePointerMove(e: PointerEvent<HTMLButtonElement>) {
    const a = animRef.current;
    if (!a.isDragging || a.dragPointerId !== e.pointerId || a.reducedMotion) return;

    const dx = e.clientX - a.dragStartX;
    const dy = e.clientY - a.dragStartY;
    if (!a.dragMoved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      a.dragMoved = true;
      setPressed(false);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }

    const stepX = e.clientX - a.dragLastX;
    a.dragLastX = e.clientX;
    a.targetYaw -= stepX * DRAG_DEG_PER_PX;
    startRaf();
  }

  function finishDrag(e: PointerEvent<HTMLButtonElement>, cancelled: boolean) {
    const a = animRef.current;
    const wasMoved = a.dragMoved;

    if (wasMoved && a.dragPointerId === e.pointerId) {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      a.suppressClick = true;
      if (a.returnTimer !== null) clearTimeout(a.returnTimer);
      a.returnTimer = setTimeout(() => {
        a.returnTimer = null;
        if (a.isDragging || a.reducedMotion) return;
        a.yaw = wrapAngle(a.yaw);
        a.targetYaw = REST_YAW;
        a.targetPitch = REST_PITCH;
        startRaf();
      }, DRAG_HOLD_MS);
    }

    a.isDragging = false;
    a.dragMoved = false;
    a.dragPointerId = null;
    setPressed(false);

    if (!cancelled && !wasMoved && e.pointerType !== "mouse") {
      say();
      bubbleTimer.current = setTimeout(close, TOUCH_BUBBLE_MS);
    }
  }

  return (
    <div className="relative shrink-0">
      {/* click reward, behind the head; the effect's centre is 30 art px above its origin */}
      {burst > 0 && (
        <div className="pointer-events-none absolute inset-0 [--fx-px:4px] sm:[--fx-px:5px]">
          <PixelFx key={burst} name="burst" unit="var(--fx-px)" at={["50%", "50% + 30 * var(--fx-px)"]} onDone={endBurst} />
        </div>
      )}
      <div
        aria-hidden
        className={`pointer-events-none absolute bottom-full left-1/2 z-30 mb-3 w-max max-w-64 -translate-x-1/2 rounded-2xl bg-white px-4 py-2 text-center text-black shadow-lg transition-all duration-150 ease-out motion-reduce:transition-none ${
          open ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
        }`}
      >
        <span className="block text-sm font-medium">{line}</span>
        <span className="mt-1 block text-xs text-neutral-500">{gloss}</span>
        <span className="absolute left-1/2 top-full h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-white" />
      </div>
      <span className="sr-only" aria-live="polite">
        {open ? `${line} (${gloss})` : ""}
      </span>

      <button
        ref={btnRef}
        type="button"
        aria-label="Rvyk avatar, say hi"
        onPointerEnter={(e) => e.pointerType === "mouse" && say()}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") close();
          const a = animRef.current;
          if (a.isDragging && !a.dragMoved) {
            a.isDragging = false;
            a.dragPointerId = null;
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerCancel={(e) => finishDrag(e, true)}
        onPointerUp={(e) => finishDrag(e, false)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && say()}
        onBlur={close}
        onClick={(e) => {
          if (animRef.current.suppressClick) {
            animRef.current.suppressClick = false;
            return;
          }
          if (e.detail === 0) say();
          setBurst((n) => n + 1);
        }}
        onKeyDown={(e) => e.key === "Escape" && close()}
        className="relative block h-36 w-36 cursor-grab touch-pan-y select-none active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6A00FF] sm:h-44 sm:w-44"
      >
        <SpriteStackCanvas
          ref={mascotRef}
          src="/sprites/mascot"
          scale={scale}
          pose={INITIAL_POSE}
          reducedPose={REDUCED_POSE}
          activeDecal={expression}
          stageSize={MASCOT_STAGE}
          origin={MASCOT_ORIGIN}
          shadow
          outline
          outlineColors={MASCOT_OUTLINE}
          emissive={false}
          aria-hidden
          fallback={
            <Image
              src="/mascot/mascot-base.svg"
              alt=""
              width={144}
              height={144}
              aria-hidden
              className="my-auto h-36 w-36 sm:h-44 sm:w-44"
            />
          }
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        />
      </button>
    </div>
  );
}
