"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { WHEEL_COLORS, toPaths, wheelRows } from "@/components/hero/pixels";

const TAPS_TO_OPEN = 3;
const KEY = "rvyk_sewer_open";
const VALVE = toPaths(wheelRows(11, 0), WHEEL_COLORS);

const noSubscribe = () => () => {};
function alreadyOpened() {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return true; // storage blocked: never lock the page
  }
}

// Visible height between navbar and footer.
const GATE_H = "h-[calc(100dvh-6rem)] min-h-96";

const PIPE =
  "linear-gradient(to bottom, #0c0912 0 3%, #8d8a99 3% 12%, #d3d1da 12% 22%, #8d8a99 22% 60%, #6a6776 60% 82%, #47444f 82% 97%, #0c0912 97%)";

/** One big pipe on a plain background, drawn once per half so the two halves meet without a seam. */
function Wall() {
  return (
    <div className="absolute inset-0 bg-background">
      <div className="absolute inset-x-0 top-1/2 h-48 -translate-y-1/2 sm:h-64" style={{ background: PIPE }}>
        {/* flanges */}
        {["12%", "88%"].map((left) => (
          <div
            key={left}
            className="absolute -inset-y-4 w-10 -translate-x-1/2 border-4 border-[#0c0912] sm:w-14"
            style={{ left, background: PIPE }}
          />
        ))}
      </div>
    </div>
  );
}

export default function SewerGate({ children }: { children: ReactNode }) {
  // Server renders the page open, so content stays readable without JS and for search engines.
  const seen = useSyncExternalStore(noSubscribe, alreadyOpened, () => true);
  const [taps, setTaps] = useState(0);
  const showGate = taps > 0 || !seen;
  const open = taps >= TAPS_TO_OPEN;
  const locked = showGate && !open;
  const left = TAPS_TO_OPEN - taps;

  function turn() {
    const next = taps + 1;
    setTaps(next);
    if (next >= TAPS_TO_OPEN) {
      try {
        sessionStorage.setItem(KEY, "1");
      } catch {
        // not remembered, nothing else to do
      }
    }
  }

  return (
    <div className="relative">
      <div className={locked ? `${GATE_H} overflow-clip` : undefined} inert={locked}>
        {children}
      </div>

      {showGate && (
        <div
          className={`absolute inset-x-0 top-0 z-40 overflow-hidden ${GATE_H} ${
            open ? "pointer-events-none invisible transition-[visibility] delay-700 motion-reduce:delay-0" : ""
          }`}
        >
          {(["left", "right"] as const).map((side) => (
            <div
              key={side}
              aria-hidden
              className={`absolute inset-y-0 w-1/2 overflow-hidden transition-transform duration-700 ease-in motion-reduce:transition-none ${
                side === "left" ? "left-0" : "right-0"
              } ${open ? (side === "left" ? "-translate-x-full" : "translate-x-full") : ""}`}
            >
              <div className={`absolute inset-y-0 w-[200%] ${side === "left" ? "left-0" : "right-0"}`}>
                <Wall />
              </div>
            </div>
          ))}

          <div className={`relative flex h-full items-center justify-center transition-opacity duration-200 ${open ? "opacity-0" : ""}`}>
            <div className="absolute inset-x-6 bottom-[calc(50%+8rem)] flex justify-center sm:bottom-[calc(50%+10rem)]">
              <div className="border-4 border-[#0c0912] bg-white px-4 py-2 text-center text-black">
                <p className="font-mono text-sm font-bold">Mampet, rek! Turn the valve {TAPS_TO_OPEN} times.</p>
                <p className="text-xs text-neutral-500">mampet = clogged</p>
              </div>
            </div>

            <button
              type="button"
              onClick={turn}
              aria-label={`Turn the valve to open the next section, ${left} to go`}
              className="sewer-nudge rounded-full p-2 focus-visible:outline-4 focus-visible:outline-[#6A00FF]"
            >
              <svg
                className="block h-16 w-16 transition-transform duration-300 ease-out motion-reduce:transition-none"
                style={{ transform: `rotate(${taps * 108}deg)` }}
                viewBox="0 0 22 22"
                shapeRendering="crispEdges"
                aria-hidden
              >
                {VALVE.map((p, i) => (
                  <path key={i} d={p.d} style={{ fill: p.fill }} />
                ))}
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
