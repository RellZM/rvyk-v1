"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { BIKE, BIKE_COLORS, SPOKES, WHEEL_COLORS, toPaths, wheelRows } from "@/components/hero/pixels";

const BIKE_PATHS = toPaths(BIKE, BIKE_COLORS);
// Three spoke positions inside one spoke step, so cycling them reads as a clockwise spin.
const WHEEL_FRAMES = [0, 1, 2].map((i) => toPaths(wheelRows(9, (i * 2 * Math.PI) / SPOKES / 3), WHEEL_COLORS));
const FRAME_S = 0.27;

// Skyline [x, width, height], bottom-aligned in each tile. Units are city pixels.
const FAR = { w: 160, h: 44, blocks: [[0, 14, 18], [14, 10, 26], [26, 16, 14], [44, 8, 30], [54, 18, 20], [74, 12, 24], [88, 9, 15], [116, 14, 22], [132, 10, 28], [144, 16, 17]] };
const NEAR = { w: 128, h: 34, blocks: [[0, 18, 22], [20, 12, 30], [34, 20, 16], [62, 14, 26], [80, 20, 20], [102, 10, 28], [114, 14, 18]] };
const DASH_W = 32;

function Pixels({ paths }: { paths: { fill: string; d: string }[] }) {
  return paths.map((p, i) => <path key={i} d={p.d} style={{ fill: p.fill }} />);
}

/** A tile repeated enough times to cover a 4K screen, sliding left by exactly one tile per loop. */
function Strip({ w, h, seconds, className, children }: { w: number; h: number; seconds: number; className?: string; children: ReactNode }) {
  const copies = Math.ceil(4000 / (w * 3)) + 1;
  const style = {
    "--tile": `calc(${w} * var(--px))`,
    width: `calc(${w * copies} * var(--px))`,
    height: `calc(${h} * var(--px))`,
    animationDuration: `${seconds}s`,
  } as CSSProperties;
  return (
    <svg className={`hero-scroll absolute left-0 ${className ?? ""}`} style={style} viewBox={`0 0 ${w * copies} ${h}`} shapeRendering="crispEdges">
      {Array.from({ length: copies }, (_, i) => (
        <g key={i} transform={`translate(${i * w} 0)`}>
          {children}
        </g>
      ))}
    </svg>
  );
}

function Skyline({ tile, fill, windows }: { tile: typeof FAR; fill: string; windows?: boolean }) {
  return tile.blocks.map(([x, w, h]) => (
    <g key={x}>
      <rect x={x} y={tile.h - h} width={w} height={h} style={{ fill }} />
      {windows && <rect x={x + 2} y={tile.h - h + 2} width={w - 4} height={h - 4} fill="url(#hero-windows)" />}
    </g>
  ));
}

function Scene() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <svg className="absolute h-0 w-0">
        <pattern id="hero-windows" width="8" height="8" patternUnits="userSpaceOnUse">
          <rect x="1" y="1" width="2" height="2" style={{ fill: "var(--city-window)" }} />
          <rect x="5" y="1" width="2" height="2" style={{ fill: "var(--city-window-off)" }} />
          <rect x="1" y="5" width="2" height="2" style={{ fill: "var(--city-window-off)" }} />
          <rect x="5" y="5" width="2" height="2" style={{ fill: "var(--city-window)" }} />
        </pattern>
      </svg>
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_35%,var(--sky-glow))]" />
      {/* moon at night, sun in light mode */}
      <svg className="absolute left-[14%] top-[16%] hidden w-[calc(12*var(--px))] lg:block" viewBox="0 0 12 12" shapeRendering="crispEdges">
        <path d="M4 0h4v1h2v1h1v2h1v4h-1v2h-1v1h-2v1h-4v-1h-2v-1h-1v-2h-1v-4h1v-2h1v-1h2z" style={{ fill: "var(--sky-orb)" }} />
      </svg>

      <Strip w={FAR.w} h={FAR.h} seconds={30} className="bottom-[var(--road-h)]">
        <Skyline tile={FAR} fill="var(--city-far)" />
        {/* Tugu Pahlawan */}
        <rect x={98} y={41} width={12} height={3} style={{ fill: "var(--city-far)" }} />
        <rect x={101} y={10} width={6} height={31} style={{ fill: "var(--city-far)" }} />
        <rect x={102} y={4} width={4} height={6} style={{ fill: "var(--city-far)" }} />
        <rect x={103} y={1} width={2} height={3} style={{ fill: "var(--city-far)" }} />
      </Strip>

      <Strip w={NEAR.w} h={NEAR.h} seconds={9} className="bottom-[var(--road-h)]">
        <Skyline tile={NEAR} fill="var(--city-near)" windows />
        {/* street lamp */}
        <rect x={57} y={12} width={1} height={22} style={{ fill: "var(--city-near)" }} />
        <rect x={57} y={12} width={4} height={1} style={{ fill: "var(--city-near)" }} />
        <rect x={60} y={13} width={1} height={1} style={{ fill: "var(--city-window)" }} />
      </Strip>

      <div className="absolute inset-x-0 bottom-0 bg-[var(--road)]" style={{ height: "var(--road-h)", borderTop: "calc(2 * var(--px)) solid var(--road-curb)" }}>
        <Strip w={DASH_W} h={1} seconds={0.45} className="top-[calc(3*var(--px))]">
          <rect width={14} height={1} style={{ fill: "var(--road-line)" }} />
        </Strip>
      </div>
    </div>
  );
}

function Scooter() {
  return (
    <svg
      className="relative w-[calc(72*var(--bpx))] h-[calc(53*var(--bpx))] max-w-full shrink-0"
      viewBox="0 0 72 53"
      shapeRendering="crispEdges"
      aria-hidden
    >
      {[5, 49].map((x) => (
        <g key={x} transform={`translate(${x} 35)`}>
          {WHEEL_FRAMES.map((frame, i) => (
            <g key={i} className="hero-frame" style={{ animationDuration: `${FRAME_S}s`, animationDelay: `${-(((3 - i) % 3) * FRAME_S) / 3}s` }}>
              <Pixels paths={frame} />
            </g>
          ))}
        </g>
      ))}
      <g className="hero-bob">
        <Pixels paths={BIKE_PATHS} />
      </g>
    </svg>
  );
}

export default function Hero() {
  const [paused, setPaused] = useState(false);

  return (
    <div className="hero relative flex min-h-full flex-col overflow-hidden" data-paused={paused || undefined}>
      <div className="pointer-events-none absolute inset-0 bg-circuit opacity-[0.06]" aria-hidden />
      <Scene />

      <div className="relative flex flex-1 flex-col gap-6 px-6 pt-10 pb-[calc(var(--road-h)-6*var(--px))] sm:px-10 lg:flex-row-reverse lg:items-end lg:justify-between lg:gap-8">
        <h1 className="isolate mt-auto mb-[6vh] text-[clamp(2.75rem,17vw,6rem)] sm:text-[clamp(4rem,11vw,6.5rem)] lg:mb-auto lg:mt-[8vh] lg:text-[clamp(4rem,7vw,8rem)] font-extrabold leading-[1.06] sm:leading-[0.98] tracking-tight">
          <span className="block whitespace-nowrap text-[#6A00FF]">Make Your</span>
          <span className="relative mt-2 sm:mt-2.5 inline-block">
            <span
              className="absolute inset-0 -z-10 rounded-sm bg-[#631DC4]"
              style={{ transform: "rotate(-3.5deg)" }}
              aria-hidden
            />
            <span className="relative px-2.5 py-0.5 sm:px-3 sm:py-1 text-white">Dream</span>
          </span>
          <span className="text-foreground">,</span>
          <span className="block pt-3 sm:pt-4 text-[clamp(1.75rem,9vw,2.75rem)] sm:text-[clamp(1.85rem,5vw,3rem)] lg:text-[clamp(1.75rem,3.2vw,3.25rem)] text-[#6A00FF]">
            Out Of{" "}
            <span className="relative inline-block">
              Nothing.
              <span
                className="absolute left-0 right-0 top-[52%] h-[2.5px] sm:h-[3px] -translate-y-1/2 bg-foreground"
                aria-hidden
              />
            </span>
          </span>
        </h1>

        <div className="hero-drift -ml-2 lg:ml-0">
          <Scooter />
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-[calc(3*var(--px))] flex items-center justify-center font-mono text-[0.6875rem] uppercase tracking-widest text-[var(--road-line)]">
        <a href="#intro" className="flex items-center gap-1.5 rounded px-2 py-1.5 hover:text-white focus-visible:outline-2 focus-visible:outline-[#6A00FF]">
          scroll
          <svg className="hero-cue h-3 w-3" viewBox="0 0 5 4" shapeRendering="crispEdges" aria-hidden>
            <path d="M0 0h1v1h1v1h1v-1h1v-1h1v1h-1v1h-1v1h-1v-1h-1v-1h-1z" fill="currentColor" />
          </svg>
        </a>
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          aria-label="Pause animation"
          className="absolute right-3 flex h-8 w-8 items-center justify-center rounded hover:text-white focus-visible:outline-2 focus-visible:outline-[#6A00FF] motion-reduce:hidden sm:right-6"
        >
          <svg className="h-3 w-3" viewBox="0 0 4 5" shapeRendering="crispEdges" aria-hidden>
            <path d={paused ? "M0 0h1v1h1v1h1v1h-1v1h-1v1h-1z" : "M0 0h1v5h-1zM3 0h1v5h-1z"} fill="currentColor" />
          </svg>
        </button>
      </div>
    </div>
  );
}
