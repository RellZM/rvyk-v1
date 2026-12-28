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
import Mascot, {
  CHAT_LINES,
  INITIAL_POSE,
  MASCOT_ORIGIN,
  MASCOT_OUTLINE,
  MASCOT_STAGE,
  REDUCED_POSE,
  type Expression,
} from "@/components/Mascot";
import SpriteStackCanvas from "@/components/SpriteStackCanvas";
import { loadRig } from "@/lib/sprite-stack";

// Warm the shared rig cache as soon as this chunk loads so the 3D avatar is ready before it mounts.
if (typeof window !== "undefined") void loadRig("/sprites/mascot?v=2").catch(() => {});

const FLOAT_SIZE = 84;
const SAFE_X = 8;
const SAFE_TOP = 56; // 48px Navbar + 8px breathing room
const SAFE_BOTTOM = 12;
const INITIAL_RIGHT = 16;
const INITIAL_BOTTOM = 20;
const DRAG_THRESHOLD_PX = 6;
const TOUCH_BUBBLE_MS = 3500;
const BLINK_CLOSED_MS = 140;
const BLINK_MIN_OPEN_MS = 2200;
const BLINK_MAX_OPEN_MS = 4800;

const LG_MQ = "(min-width: 1024px)";
function subscribeLg(cb: () => void) {
  const mq = window.matchMedia(LG_MQ);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const getLgSnapshot = () => window.matchMedia(LG_MQ).matches;
const getLgServerSnapshot = () => true;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampPos(x: number, y: number): { x: number; y: number } {
  const maxX = Math.max(SAFE_X, window.innerWidth - FLOAT_SIZE - SAFE_X);
  const maxY = Math.max(SAFE_TOP, window.innerHeight - FLOAT_SIZE - SAFE_BOTTOM);
  return {
    x: clamp(x, SAFE_X, maxX),
    y: clamp(y, SAFE_TOP, maxY),
  };
}

interface BubbleLayout {
  alignRight: boolean;
  placeBelow: boolean;
  maxWidth: number;
}

function computeBubbleLayout(x: number, y: number): BubbleLayout {
  const vw = window.innerWidth;
  const alignRight = x + FLOAT_SIZE * 0.5 > vw * 0.5;
  const placeBelow = y < 160;
  const available = alignRight ? x + FLOAT_SIZE - 12 : vw - x - 12;
  return {
    alignRight,
    placeBelow,
    maxWidth: Math.max(160, Math.min(256, Math.floor(available))),
  };
}

function FloatingMascot() {
  const [blinkClosed, setBlinkClosed] = useState(false);
  const [open, setOpen] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [lineIndex, setLineIndex] = useState(0);
  const [burst, setBurst] = useState(0);
  const [bubbleLayout, setBubbleLayout] = useState<BubbleLayout>({
    alignRight: true,
    placeBelow: false,
    maxWidth: 240,
  });

  const endBurst = useCallback(() => setBurst(0), []);

  const wrapRef = useRef<HTMLDivElement>(null);
  const hasGreeted = useRef(false);
  const openRef = useRef(false);
  const bubbleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const posRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef({
    active: false,
    moved: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const expression: Expression = pressed
    ? "active"
    : open
      ? "hover"
      : blinkClosed
        ? "closed"
        : "open";
  const [line, gloss] = CHAT_LINES[lineIndex];

  const applyTransform = useCallback((x: number, y: number) => {
    const el = wrapRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  }, []);

  // Place safely at bottom-right on mount and re-clamp on viewport resize
  useEffect(() => {
    const init = clampPos(
      window.innerWidth - FLOAT_SIZE - INITIAL_RIGHT,
      window.innerHeight - FLOAT_SIZE - INITIAL_BOTTOM,
    );
    posRef.current = init;
    applyTransform(init.x, init.y);
    if (wrapRef.current) {
      wrapRef.current.style.opacity = "1";
    }

    const onResize = () => {
      const next = clampPos(posRef.current.x, posRef.current.y);
      posRef.current = next;
      applyTransform(next.x, next.y);
      if (openRef.current) {
        setBubbleLayout(computeBubbleLayout(next.x, next.y));
      }
    };

    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, [applyTransform]);

  // Random blink loop (disabled under prefers-reduced-motion: reduce)
  useEffect(() => {
    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timeout: ReturnType<typeof setTimeout> | null = null;

    const clearBlink = () => {
      if (timeout !== null) {
        clearTimeout(timeout);
        timeout = null;
      }
    };

    const scheduleBlink = () => {
      if (motionMq.matches) return;
      const openFor = BLINK_MIN_OPEN_MS + Math.random() * (BLINK_MAX_OPEN_MS - BLINK_MIN_OPEN_MS);
      timeout = setTimeout(() => {
        if (motionMq.matches) return;
        setBlinkClosed(true);
        timeout = setTimeout(() => {
          setBlinkClosed(false);
          scheduleBlink();
        }, BLINK_CLOSED_MS);
      }, openFor);
    };

    const onMotionChange = () => {
      clearBlink();
      if (motionMq.matches) {
        setBlinkClosed(false);
      } else {
        scheduleBlink();
      }
    };

    scheduleBlink();
    motionMq.addEventListener("change", onMotionChange);
    return () => {
      clearBlink();
      motionMq.removeEventListener("change", onMotionChange);
      if (bubbleTimer.current) clearTimeout(bubbleTimer.current);
    };
  }, []);

  const close = useCallback(() => {
    if (bubbleTimer.current) {
      clearTimeout(bubbleTimer.current);
      bubbleTimer.current = null;
    }
    openRef.current = false;
    setOpen(false);
    setPressed(false);
  }, []);

  const say = useCallback(
    (autoClose: boolean) => {
      if (bubbleTimer.current) {
        clearTimeout(bubbleTimer.current);
        bubbleTimer.current = null;
      }
      setBubbleLayout(computeBubbleLayout(posRef.current.x, posRef.current.y));
      setLineIndex(hasGreeted.current ? 1 + Math.floor(Math.random() * (CHAT_LINES.length - 1)) : 0);
      hasGreeted.current = true;
      openRef.current = true;
      setOpen(true);
      if (autoClose) {
        bubbleTimer.current = setTimeout(close, TOUCH_BUBBLE_MS);
      }
    },
    [close],
  );

  function handlePointerDown(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    setPressed(true);
    const d = dragRef.current;
    d.active = true;
    d.moved = false;
    d.pointerId = e.pointerId;
    d.startX = e.clientX;
    d.startY = e.clientY;
    d.originX = posRef.current.x;
    d.originY = posRef.current.y;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function handlePointerMove(e: PointerEvent<HTMLButtonElement>) {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      d.moved = true;
      if (openRef.current) {
        if (bubbleTimer.current) {
          clearTimeout(bubbleTimer.current);
          bubbleTimer.current = null;
        }
        openRef.current = false;
        setOpen(false);
      }
    }

    const next = clampPos(d.originX + dx, d.originY + dy);
    posRef.current = next;
    applyTransform(next.x, next.y);
  }

  function finishPointer(e: PointerEvent<HTMLButtonElement>, cancelled: boolean) {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const wasMoved = d.moved;
    d.active = false;
    d.moved = false;
    d.pointerId = -1;
    setPressed(false);

    if (!cancelled && !wasMoved) {
      say(true);
      setBurst((n) => n + 1);
    }
  }

  return (
    <div
      ref={wrapRef}
      style={{ opacity: 0, willChange: "transform" }}
      className="fixed left-0 top-0 z-40 lg:hidden"
    >
      <div className="relative h-[84px] w-[84px]">
        {burst > 0 && (
          <div className="pointer-events-none absolute inset-0 [--fx-px:2px]">
            <PixelFx
              key={burst}
              name="burst"
              unit="var(--fx-px)"
              at={["50%", "50% + 30 * var(--fx-px)"]}
              onDone={endBurst}
            />
          </div>
        )}

        <div
          aria-hidden
          style={{ maxWidth: bubbleLayout.maxWidth }}
          className={`pointer-events-none absolute z-30 w-max rounded-2xl bg-white px-3.5 py-2 text-center text-black shadow-lg transition-all duration-150 ease-out motion-reduce:transition-none ${
            bubbleLayout.alignRight ? "right-0" : "left-0"
          } ${
            bubbleLayout.placeBelow ? "top-full mt-3" : "bottom-full mb-3"
          } ${
            open
              ? "translate-y-0 opacity-100"
              : bubbleLayout.placeBelow
                ? "-translate-y-1 opacity-0"
                : "translate-y-1 opacity-0"
          }`}
        >
          <span className="block text-xs font-medium leading-snug">{line}</span>
          <span className="mt-0.5 block text-[0.6875rem] leading-snug text-neutral-500">
            {gloss}
          </span>
          <span
            className={`absolute h-2.5 w-2.5 rotate-45 bg-white ${
              bubbleLayout.alignRight ? "right-9" : "left-9"
            } ${
              bubbleLayout.placeBelow
                ? "bottom-full translate-y-1/2"
                : "top-full -translate-y-1/2"
            }`}
          />
        </div>

        <span className="sr-only" aria-live="polite">
          {open ? `${line} (${gloss})` : ""}
        </span>

        <button
          type="button"
          aria-label="Rvyk mascot, tap to say hi or drag to move"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishPointer(e, false)}
          onPointerCancel={(e) => finishPointer(e, true)}
          onFocus={(e) => e.currentTarget.matches(":focus-visible") && say(false)}
          onBlur={close}
          onClick={(e) => {
            if (e.detail === 0) {
              say(true);
              setBurst((n) => n + 1);
            }
          }}
          onKeyDown={(e) => e.key === "Escape" && close()}
          className="relative flex h-[84px] w-[84px] cursor-grab touch-none select-none items-center justify-center transition-transform duration-150 ease-out active:scale-95 active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6A00FF] motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          <SpriteStackCanvas
            src="/sprites/mascot?v=2"
            scale={2}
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
                width={64}
                height={64}
                aria-hidden
                className="h-16 w-16"
              />
            }
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          />
        </button>
      </div>
    </div>
  );
}

export default function AboutMascot() {
  const isLg = useSyncExternalStore(subscribeLg, getLgSnapshot, getLgServerSnapshot);

  if (!isLg) {
    return <FloatingMascot />;
  }

  return (
    <aside aria-label="Rvyk mascot" className="hidden lg:block">
      <div className="sticky top-36 z-20 flex justify-center pt-4">
        <Mascot />
      </div>
    </aside>
  );
}
