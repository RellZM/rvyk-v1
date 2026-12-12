"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import PixelFx from "@/components/fx/PixelFx";

const HEAD_SRC = "/mascot/mascot-base.svg";

const EYES_OPEN_SRC = "/mascot/eyes-open.svg";
const EYES_CLOSED_SRC = "/mascot/eyes-closed.svg";
const EYES_HOVER_SRC = "/mascot/eyes-hover.svg";
const EYES_ACTIVE_SRC = "/mascot/eyes-active.svg";

const BLINK_CLOSED_MS = 140;
const BLINK_MIN_OPEN_MS = 2200;
const BLINK_MAX_OPEN_MS = 4800;
const TOUCH_BUBBLE_MS = 3500;

// [line, English meaning of the Javanese words]. The first line is the greeting.
const CHAT_LINES: [string, string][] = [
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

type Expression = "open" | "closed" | "hover" | "active";

const EYES_SRC: Record<Expression, string> = {
  open: EYES_OPEN_SRC,
  closed: EYES_CLOSED_SRC,
  hover: EYES_HOVER_SRC,
  active: EYES_ACTIVE_SRC,
};

export default function Mascot() {
  const [blinkClosed, setBlinkClosed] = useState(false);
  const [open, setOpen] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [lineIndex, setLineIndex] = useState(0);
  const [burst, setBurst] = useState(0); // click count while a burst is playing, 0 when idle
  const endBurst = useCallback(() => setBurst(0), []);
  const hasGreeted = useRef(false);
  const bubbleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const expression: Expression = pressed ? "active" : open ? "hover" : blinkClosed ? "closed" : "open";
  const [line, gloss] = CHAT_LINES[lineIndex];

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
        className={`pointer-events-none absolute bottom-full left-1/2 z-30 mb-3 w-max max-w-64 -translate-x-1/2 rounded-2xl bg-white px-4 py-2 text-center text-black shadow-lg transition-all duration-150 ease-out ${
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
        type="button"
        aria-label="Rvyk avatar, say hi"
        onPointerEnter={(e) => e.pointerType === "mouse" && say()}
        onPointerLeave={(e) => e.pointerType === "mouse" && close()}
        onPointerDown={() => setPressed(true)}
        onPointerCancel={() => setPressed(false)}
        onPointerUp={(e) => {
          setPressed(false);
          if (e.pointerType === "mouse") return;
          say();
          bubbleTimer.current = setTimeout(close, TOUCH_BUBBLE_MS);
        }}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && say()}
        onBlur={close}
        onClick={(e) => {
          if (e.detail === 0) say();
          setBurst((n) => n + 1);
        }}
        onKeyDown={(e) => e.key === "Escape" && close()}
        // The dot-matrix face washes out on the cream background, so light mode gets a dark backing.
        className="relative block h-36 w-36 select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6A00FF] in-data-[theme=light]:bg-[#1a1208] sm:h-44 sm:w-44"
      >
        <img src={HEAD_SRC} alt="" loading="lazy" draggable={false} className="absolute inset-0 h-full w-full" />
        <img src={EYES_SRC[expression]} alt="" loading="lazy" draggable={false} className="absolute inset-0 h-full w-full" />
      </button>
    </div>
  );
}
