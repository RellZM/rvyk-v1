"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import PixelFx from "@/components/fx/PixelFx";
import SpriteStackCanvas, {
  type SpriteStackCanvasHandle,
  type SpriteStackPose,
} from "@/components/SpriteStackCanvas";
import { BIKE, BIKE_COLORS, SPOKES, WHEEL_COLORS, toPaths, wheelRows } from "@/components/hero/pixels";
import {
  BILLBOARD_WINDOWS,
  PARK_BUBBLE,
  ROADTRIP_STOPS,
  UPRIGHT_SQUASH,
  evaluateRoadtrip,
} from "@/components/hero/roadtrip";
import type { FlexCarouselItem } from "@/components/work/FlexCarousel";
import { DEFAULT_WORK_ITEMS } from "@/components/work/workItems";
import { drive, isReducedMotion, refreshScroll, scrollToTarget } from "@/lib/scroll/engine";
import { clamp, range } from "@/lib/scroll/math";
import type { ProjectedPoint } from "@/lib/sprite-stack";

const BIKE_PATHS = toPaths(BIKE, BIKE_COLORS);
const STATIC_WHEEL_PATHS = toPaths(wheelRows(9, 0), WHEEL_COLORS);

// Skyline & Surabaya street tiles (city pixel units).
const CLOUDS = { w: 280, h: 28 };
const FAR = {
  w: 160,
  h: 64,
  blocks: [
    [0, 14, 38], [14, 10, 46], [26, 16, 36], [44, 8, 50], [54, 18, 40],
    [74, 12, 44], [88, 9, 36], [116, 14, 42], [132, 10, 48], [144, 16, 39],
  ],
};
const SURABAYA_STREET = { w: 256, h: 46 };
const WARKOP_RIBS = Array.from({ length: 17 }, (_, i) => 104 + i * 4);
const WARTEG_GROUT_X = [195, 200, 205, 210, 215, 220, 225];
const DASH_W = 32;

// 1x art-pixel stage for Aerox (bounds 72x25x53); extra headroom accommodates upright & +90° front-facing view.
const AEROX_STAGE = [90, 82] as const;
const AEROX_ORIGIN = [45, 65] as const;
const DEFAULT_MUFFLER_ART = [10.5, 55] as const;

const INITIAL_POSE: SpriteStackPose = {
  yaw: 0,
  roll: 0,
  pitch: -0.4,
  squash: UPRIGHT_SQUASH,
  lift: 1,
  wheelPhase: 0,
  parts: { wheel_f: { angleDeg: 0 } },
};

const REDUCED_POSE: SpriteStackPose = {
  yaw: 4,
  roll: 0,
  pitch: 0,
  squash: UPRIGHT_SQUASH,
  lift: 1,
  wheelPhase: 0,
  parts: { wheel_f: { angleDeg: 0 } },
};

const REDUCED_PARK_POSE: SpriteStackPose = {
  yaw: 0,
  roll: 0,
  pitch: 0,
  squash: UPRIGHT_SQUASH,
  lift: 1,
  wheelPhase: 0,
  parts: { wheel_f: { angleDeg: 0 } },
};

function readScaleTier(): { scale: number; isDesktop: boolean } {
  if (typeof window === "undefined") return { scale: 5, isDesktop: true };
  const w = window.innerWidth;
  if (w >= 1680) return { scale: 6, isDesktop: true };
  if (w >= 1024) return { scale: 5, isDesktop: true };
  if (w >= 640) return { scale: 4, isDesktop: false };
  return { scale: 3, isDesktop: false };
}

function calcCityPx(): number {
  if (typeof window === "undefined") return 4;
  const w = window.innerWidth;
  const h = window.innerHeight;
  return w >= 1024 ? Math.max(4, Math.min(w * 0.0022, h * 0.0042)) : 3;
}

function Pixels({ paths }: { paths: { fill: string; d: string }[] }) {
  return paths.map((p, i) => <path key={i} d={p.d} style={{ fill: p.fill }} />);
}

function TiledStrip({
  w,
  h,
  className,
  panRef,
  children,
}: {
  w: number;
  h: number;
  className?: string;
  panRef: React.RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const rawId = useId();
  const tileId = `hero-tile-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const copies = Math.ceil(4000 / (w * 3)) + 2;
  return (
    <div
      ref={panRef}
      className={`absolute left-0 will-change-transform ${className ?? ""}`}
      style={{
        width: `calc(${w * copies} * var(--px))`,
        height: `calc(${h} * var(--px))`,
      }}
    >
      <svg
        className="h-full w-full"
        viewBox={`0 0 ${w * copies} ${h}`}
        shapeRendering="crispEdges"
      >
        <defs>
          <g id={tileId}>{children}</g>
        </defs>
        {Array.from({ length: copies }, (_, i) => (
          <use key={i} href={`#${tileId}`} x={i * w} />
        ))}
      </svg>
    </div>
  );
}

function Skyline({ tile, fill }: { tile: typeof FAR; fill: string }) {
  return tile.blocks.map(([x, w, h]) => (
    <rect key={x} x={x} y={tile.h - h} width={w} height={h} fill={fill} />
  ));
}

/** 4 soft stepped pixel cloud silhouettes (100% CSS custom properties for safe SVG <use>). */
function PixelCloudsTile() {
  return (
    <>
      {/* Cloud A (x: 10..56) */}
      <rect x={26} y={4} width={10} height={4} fill="var(--cloud-main)" />
      <rect x={20} y={6} width={20} height={6} fill="var(--cloud-main)" />
      <rect x={42} y={9} width={10} height={6} fill="var(--cloud-main)" />
      <rect x={14} y={10} width={36} height={6} fill="var(--cloud-main)" />
      <rect x={10} y={14} width={46} height={6} fill="var(--cloud-main)" />
      <rect x={26} y={4} width={10} height={1} fill="var(--cloud-highlight)" />
      <rect x={20} y={6} width={7} height={1} fill="var(--cloud-highlight)" />
      <rect x={14} y={10} width={6} height={1} fill="var(--cloud-highlight)" />
      <rect x={42} y={9} width={8} height={1} fill="var(--cloud-highlight)" />
      <rect x={12} y={17} width={42} height={1} fill="var(--cloud-shade)" />
      <rect x={10} y={18} width={46} height={2} fill="var(--cloud-shade)" />

      {/* Cloud B (x: 92..118) */}
      <rect x={100} y={12} width={10} height={4} fill="var(--cloud-main)" />
      <rect x={96} y={15} width={18} height={5} fill="var(--cloud-main)" />
      <rect x={92} y={18} width={26} height={4} fill="var(--cloud-main)" />
      <rect x={100} y={12} width={9} height={1} fill="var(--cloud-highlight)" />
      <rect x={96} y={15} width={4} height={1} fill="var(--cloud-highlight)" />
      <rect x={92} y={20} width={26} height={2} fill="var(--cloud-shade)" />

      {/* Cloud C (x: 148..206) */}
      <rect x={170} y={5} width={10} height={3} fill="var(--cloud-main)" />
      <rect x={164} y={7} width={22} height={5} fill="var(--cloud-main)" />
      <rect x={188} y={9} width={12} height={6} fill="var(--cloud-main)" />
      <rect x={156} y={11} width={42} height={6} fill="var(--cloud-main)" />
      <rect x={148} y={15} width={58} height={6} fill="var(--cloud-main)" />
      <rect x={170} y={5} width={10} height={1} fill="var(--cloud-highlight)" />
      <rect x={164} y={7} width={6} height={1} fill="var(--cloud-highlight)" />
      <rect x={156} y={11} width={8} height={1} fill="var(--cloud-highlight)" />
      <rect x={188} y={9} width={10} height={1} fill="var(--cloud-highlight)" />
      <rect x={152} y={18} width={50} height={1} fill="var(--cloud-shade)" />
      <rect x={148} y={19} width={58} height={2} fill="var(--cloud-shade)" />

      {/* Cloud D (x: 234..266) */}
      <rect x={243} y={11} width={12} height={4} fill="var(--cloud-main)" />
      <rect x={238} y={14} width={24} height={5} fill="var(--cloud-main)" />
      <rect x={234} y={17} width={32} height={4} fill="var(--cloud-main)" />
      <rect x={243} y={11} width={11} height={1} fill="var(--cloud-highlight)" />
      <rect x={238} y={14} width={5} height={1} fill="var(--cloud-highlight)" />
      <rect x={234} y={19} width={32} height={2} fill="var(--cloud-shade)" />
    </>
  );
}

/** Seamless Surabaya street tile (256x46): Minimarket, Warkop, Warteg & alleys (100% CSS vars). */
function SurabayaStreetTile() {
  return (
    <>
      {/* Left alley (x: 0..10) seamless with right alley (x: 244..256) */}
      <rect x={0} y={38} width={10} height={8} fill="var(--shop-wall-shade)" />
      <rect x={0} y={37} width={10} height={1} fill="var(--shop-trim)" />
      <rect x={2} y={38} width={1} height={8} fill="var(--shop-frame)" />
      <rect x={4} y={34} width={5} height={4} fill="var(--shop-foliage)" />
      <rect x={5} y={33} width={3} height={2} fill="var(--shop-foliage)" />

      {/* 1. Minimarket (x: 10..84) */}
      {/* Rooftop AC outdoor unit */}
      <rect x={68} y={7} width={8} height={5} fill="var(--shop-frame)" />
      <rect x={69} y={8} width={6} height={3} fill="var(--shop-wall-light)" />
      <rect x={70} y={8} width={3} height={3} fill="var(--shop-wall-shade)" />
      <rect x={76} y={10} width={1} height={2} fill="var(--shop-frame)" />
      {/* Roof slab & wide fascia canopy */}
      <rect x={12} y={12} width={70} height={2} fill="var(--shop-roof)" />
      <rect x={10} y={14} width={74} height={8} fill="var(--shop-frame)" />
      <rect x={11} y={15} width={72} height={4} fill="var(--shop-trim)" />
      {/* Abstract geometric signboard blocks (no brand text) */}
      <rect x={25} y={16} width={9} height={2} fill="var(--mini-stripe-1)" />
      <rect x={36} y={16} width={8} height={2} fill="var(--shop-frame)" />
      <rect x={46} y={16} width={10} height={2} fill="var(--shop-frame)" />
      <rect x={58} y={16} width={7} height={2} fill="var(--mini-stripe-2)" />
      {/* 3 horizontal fascia stripes */}
      <rect x={11} y={19} width={72} height={1} fill="var(--mini-stripe-1)" />
      <rect x={11} y={20} width={72} height={1} fill="var(--mini-stripe-2)" />
      <rect x={11} y={21} width={72} height={1} fill="var(--mini-stripe-3)" />
      {/* Under-canopy shadow & facade wall */}
      <rect x={12} y={22} width={70} height={1} fill="var(--shop-roof)" />
      <rect x={12} y={23} width={70} height={23} fill="var(--shop-wall-light)" />
      <rect x={12} y={23} width={3} height={23} fill="var(--shop-wall-mid)" />
      <rect x={79} y={23} width={3} height={23} fill="var(--shop-wall-mid)" />
      <rect x={12} y={44} width={70} height={2} fill="var(--shop-wall-shade)" />
      {/* Left outdoor beverage cooler */}
      <rect x={16} y={28} width={10} height={17} fill="var(--shop-frame)" />
      <rect x={17} y={30} width={8} height={11} fill="var(--mini-cooler)" />
      <rect x={18} y={31} width={2} height={4} fill="var(--shop-glass-glint)" />
      <rect x={17} y={33} width={8} height={1} fill="var(--shop-frame)" />
      <rect x={17} y={37} width={8} height={1} fill="var(--shop-frame)" />
      <rect x={17} y={42} width={8} height={2} fill="var(--shop-wall-shade)" />
      {/* Center double glass doors */}
      <rect x={30} y={26} width={18} height={20} fill="var(--shop-frame)" />
      <rect x={32} y={28} width={6} height={16} fill="var(--shop-glass)" />
      <rect x={40} y={28} width={6} height={16} fill="var(--shop-glass)" />
      <rect x={32} y={41} width={6} height={3} fill="var(--shop-glass-dim)" />
      <rect x={40} y={41} width={6} height={3} fill="var(--shop-glass-dim)" />
      <rect x={33} y={29} width={2} height={3} fill="var(--shop-glass-glint)" />
      <rect x={41} y={29} width={2} height={3} fill="var(--shop-glass-glint)" />
      <rect x={37} y={35} width={1} height={3} fill="var(--shop-frame)" />
      <rect x={40} y={35} width={1} height={3} fill="var(--shop-frame)" />
      {/* Right large showcase glass window */}
      <rect x={52} y={26} width={25} height={15} fill="var(--shop-frame)" />
      <rect x={53} y={27} width={23} height={13} fill="var(--shop-glass)" />
      <rect x={64} y={27} width={1} height={13} fill="var(--shop-frame)" />
      <rect x={54} y={34} width={9} height={1} fill="var(--shop-glass-dim)" />
      <rect x={54} y={37} width={9} height={1} fill="var(--shop-glass-dim)" />
      <rect x={66} y={34} width={9} height={1} fill="var(--shop-glass-dim)" />
      <rect x={66} y={37} width={9} height={1} fill="var(--shop-glass-dim)" />
      <rect x={55} y={28} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={54} y={30} width={2} height={2} fill="var(--shop-glass-glint)" />
      <rect x={67} y={28} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={52} y={41} width={25} height={3} fill="var(--shop-wall-mid)" />

      {/* 2. Alley transition 1 (x: 84..102): low fence, bush, small street lamp */}
      <rect x={84} y={38} width={18} height={8} fill="var(--shop-wall-shade)" />
      <rect x={84} y={37} width={18} height={1} fill="var(--shop-trim)" />
      <rect x={90} y={38} width={1} height={8} fill="var(--shop-frame)" />
      <rect x={86} y={34} width={8} height={4} fill="var(--shop-foliage)" />
      <rect x={88} y={32} width={5} height={3} fill="var(--shop-foliage)" />
      <rect x={96} y={20} width={2} height={26} fill="var(--shop-frame)" />
      <rect x={93} y={20} width={5} height={1} fill="var(--shop-frame)" />
      <rect x={93} y={21} width={2} height={2} fill="var(--warkop-bulb)" />

      {/* 3. Warung Kopi / Warkop (x: 102..172) */}
      <rect x={104} y={13} width={66} height={5} fill="var(--shop-roof)" />
      {/* Long horizontal signboard */}
      <rect x={105} y={11} width={64} height={5} fill="var(--shop-frame)" />
      <rect x={106} y={12} width={62} height={3} fill="var(--warkop-sign-bg)" />
      <rect x={114} y={13} width={14} height={1} fill="var(--warkop-wood)" />
      <rect x={132} y={13} width={12} height={1} fill="var(--warkop-wood)" />
      <rect x={148} y={13} width={11} height={1} fill="var(--warkop-wood)" />
      {/* Sloped corrugated canopy */}
      <rect x={102} y={17} width={70} height={5} fill="var(--warkop-canopy)" />
      {WARKOP_RIBS.map((rx) => (
        <rect key={rx} x={rx} y={17} width={2} height={6} fill="var(--warkop-canopy-shade)" />
      ))}
      <rect x={102} y={22} width={70} height={1} fill="var(--warkop-canopy-shade)" />
      {/* Warm glowing open stall interior */}
      <rect x={105} y={23} width={64} height={23} fill="var(--warkop-interior)" />
      <rect x={105} y={23} width={64} height={2} fill="var(--warkop-interior-shade)" />
      <rect x={105} y={23} width={3} height={23} fill="var(--warkop-interior-shade)" />
      <rect x={166} y={23} width={3} height={23} fill="var(--warkop-interior-shade)" />
      {/* Back wall shelf & jars */}
      <rect x={110} y={29} width={24} height={1} fill="var(--warkop-wood)" />
      <rect x={112} y={27} width={2} height={2} fill="var(--warkop-sign-bg)" />
      <rect x={116} y={27} width={2} height={2} fill="var(--shop-glass-glint)" />
      <rect x={121} y={27} width={3} height={2} fill="var(--warkop-sign-bg)" />
      <rect x={127} y={27} width={2} height={2} fill="var(--shop-glass-glint)" />
      {/* 2 hanging bulbs */}
      <rect x={122} y={23} width={1} height={3} fill="var(--shop-frame)" />
      <rect x={121} y={26} width={3} height={2} fill="var(--warkop-bulb)" />
      <rect x={150} y={23} width={1} height={3} fill="var(--shop-frame)" />
      <rect x={149} y={26} width={3} height={2} fill="var(--warkop-bulb)" />
      {/* Thin canopy support posts */}
      <rect x={104} y={23} width={2} height={23} fill="var(--shop-frame)" />
      <rect x={135} y={23} width={1} height={23} fill="var(--shop-frame)" />
      <rect x={169} y={23} width={2} height={23} fill="var(--shop-frame)" />
      {/* Left counter & snack showcase */}
      <rect x={107} y={37} width={27} height={9} fill="var(--warkop-wood)" />
      <rect x={106} y={36} width={29} height={1} fill="var(--shop-trim)" />
      <rect x={109} y={31} width={12} height={5} fill="var(--shop-frame)" />
      <rect x={110} y={32} width={10} height={4} fill="var(--shop-glass)" />
      <rect x={111} y={32} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={125} y={33} width={3} height={3} fill="var(--shop-trim)" />
      {/* Center wooden table, bench & coffee cups */}
      <rect x={140} y={37} width={14} height={2} fill="var(--warkop-wood)" />
      <rect x={142} y={39} width={1} height={7} fill="var(--shop-frame)" />
      <rect x={151} y={39} width={1} height={7} fill="var(--shop-frame)" />
      <rect x={143} y={35} width={2} height={2} fill="var(--warkop-bulb)" />
      <rect x={149} y={35} width={2} height={2} fill="var(--warkop-bulb)" />
      <rect x={138} y={41} width={18} height={2} fill="var(--warkop-wood)" />
      <rect x={140} y={43} width={1} height={3} fill="var(--shop-frame)" />
      <rect x={153} y={43} width={1} height={3} fill="var(--shop-frame)" />
      {/* Small parked motorbike silhouette on right */}
      <rect x={158} y={42} width={3} height={3} fill="var(--shop-frame)" />
      <rect x={165} y={42} width={3} height={3} fill="var(--shop-frame)" />
      <rect x={158} y={38} width={8} height={4} fill="var(--shop-wall-shade)" />
      <rect x={164} y={35} width={3} height={3} fill="var(--shop-frame)" />
      <rect x={167} y={37} width={1} height={1} fill="var(--warkop-bulb)" />

      {/* 4. Alley transition 2 (x: 172..188): low fence & bush */}
      <rect x={172} y={38} width={16} height={8} fill="var(--shop-wall-shade)" />
      <rect x={172} y={37} width={16} height={1} fill="var(--shop-trim)" />
      <rect x={180} y={38} width={1} height={8} fill="var(--shop-frame)" />
      <rect x={174} y={34} width={11} height={4} fill="var(--shop-foliage)" />
      <rect x={176} y={32} width={7} height={3} fill="var(--shop-foliage)" />

      {/* 5. Warteg (x: 188..244) */}
      {/* Small sloped roof */}
      <rect x={192} y={12} width={48} height={2} fill="var(--warteg-roof)" />
      <rect x={188} y={14} width={56} height={3} fill="var(--warteg-roof)" />
      <rect x={188} y={17} width={56} height={1} fill="var(--shop-frame)" />
      {/* Facade base wall */}
      <rect x={190} y={18} width={52} height={28} fill="var(--shop-wall-mid)" />
      {/* Compact horizontal signboard */}
      <rect x={196} y={15} width={40} height={5} fill="var(--shop-frame)" />
      <rect x={197} y={16} width={38} height={3} fill="var(--warteg-sign-bg)" />
      <rect x={202} y={17} width={8} height={1} fill="var(--warteg-neon)" />
      <rect x={213} y={17} width={8} height={1} fill="var(--warteg-neon)" />
      <rect x={224} y={17} width={6} height={1} fill="var(--warteg-neon)" />
      {/* Bright neon tube bar above showcases */}
      <rect x={192} y={21} width={48} height={3} fill="var(--warteg-neon-glow)" />
      <rect x={194} y={22} width={44} height={1} fill="var(--warteg-neon)" />
      {/* 2 framed glass showcase windows with dish plates */}
      <rect x={193} y={25} width={16} height={11} fill="var(--shop-frame)" />
      <rect x={194} y={26} width={14} height={9} fill="var(--shop-glass)" />
      <rect x={195} y={27} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={194} y={30} width={14} height={1} fill="var(--shop-frame)" />
      <rect x={196} y={29} width={4} height={1} fill="var(--warteg-neon)" />
      <rect x={202} y={29} width={4} height={1} fill="var(--shop-glass-dim)" />
      <rect x={196} y={33} width={4} height={1} fill="var(--shop-glass-dim)" />
      <rect x={202} y={33} width={4} height={1} fill="var(--warteg-neon)" />

      <rect x={211} y={25} width={16} height={11} fill="var(--shop-frame)" />
      <rect x={212} y={26} width={14} height={9} fill="var(--shop-glass)" />
      <rect x={213} y={27} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={212} y={30} width={14} height={1} fill="var(--shop-frame)" />
      <rect x={214} y={29} width={4} height={1} fill="var(--shop-glass-dim)" />
      <rect x={220} y={29} width={4} height={1} fill="var(--warteg-neon)" />
      <rect x={214} y={33} width={4} height={1} fill="var(--warteg-neon)" />
      <rect x={220} y={33} width={4} height={1} fill="var(--shop-glass-dim)" />

      {/* Lower ceramic tiled wall with horizontal & vertical grout */}
      <rect x={190} y={36} width={39} height={10} fill="var(--warteg-tile)" />
      <rect x={190} y={39} width={39} height={1} fill="var(--warteg-tile-grout)" />
      <rect x={190} y={42} width={39} height={1} fill="var(--warteg-tile-grout)" />
      <rect x={190} y={45} width={39} height={1} fill="var(--warteg-tile-grout)" />
      {WARTEG_GROUT_X.map((gx) => (
        <rect key={gx} x={gx} y={36} width={1} height={10} fill="var(--warteg-tile-grout)" />
      ))}

      {/* Open doorway on right */}
      <rect x={230} y={25} width={11} height={21} fill="var(--shop-frame)" />
      <rect x={232} y={26} width={5} height={20} fill="var(--warkop-interior-shade)" />
      <rect x={237} y={26} width={3} height={20} fill="var(--warteg-door-leaf)" />
      <rect x={238} y={36} width={1} height={1} fill="var(--warteg-neon)" />

      {/* Right alley (x: 244..256) seamless with left alley (x: 0..10) */}
      <rect x={244} y={38} width={12} height={8} fill="var(--shop-wall-shade)" />
      <rect x={244} y={37} width={12} height={1} fill="var(--shop-trim)" />
      <rect x={249} y={38} width={1} height={8} fill="var(--shop-frame)" />
      <rect x={245} y={35} width={7} height={3} fill="var(--shop-foliage)" />
      <rect x={247} y={33} width={4} height={2} fill="var(--shop-foliage)" />
    </>
  );
}

function FallbackScooter({ scale }: { scale: number }) {
  return (
    <svg
      width={72 * scale}
      height={53 * scale}
      viewBox="0 0 72 53"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block max-w-full"
      style={{ marginBottom: `${9 * scale}px` }}
    >
      {[5, 49].map((x) => (
        <g key={x} transform={`translate(${x} 35)`}>
          <Pixels paths={STATIC_WHEEL_PATHS} />
        </g>
      ))}
      <Pixels paths={BIKE_PATHS} />
    </svg>
  );
}

function StreetLampPost({ className, flip = false }: { className?: string; flip?: boolean }) {
  return (
    <svg
      className={`pointer-events-none select-none ${className ?? ""}`}
      viewBox="0 0 24 120"
      shapeRendering="crispEdges"
      aria-hidden="true"
      style={flip ? { transform: "scaleX(-1)" } : undefined}
    >
      {/* Subtle warm pixel light cone in dark mode only */}
      <polygon
        points="13,14 21,14 24,120 8,120"
        className="fill-[#ffd166] opacity-[0.09] in-data-[theme=light]:hidden"
      />
      {/* Pole shaft with crisp 1px pixel shading */}
      <rect
        x="4"
        y="8"
        width="3"
        height="112"
        className="fill-[#2b2547] in-data-[theme=light]:fill-[#6e655b]"
      />
      <rect
        x="5"
        y="8"
        width="1"
        height="112"
        className="fill-[#4d4475] in-data-[theme=light]:fill-[#9c9286]"
      />
      {/* Stepped concrete/iron base plinth */}
      <rect
        x="2"
        y="104"
        width="7"
        height="16"
        className="fill-[#1f1a36] in-data-[theme=light]:fill-[#574f47]"
      />
      <rect
        x="3"
        y="102"
        width="5"
        height="2"
        className="fill-[#3b335c] in-data-[theme=light]:fill-[#7d7368]"
      />
      {/* Overhanging arm & pixel fixture hood */}
      <rect
        x="5"
        y="8"
        width="13"
        height="2"
        className="fill-[#3b335c] in-data-[theme=light]:fill-[#6e655b]"
      />
      <rect
        x="7"
        y="10"
        width="2"
        height="2"
        className="fill-[#2b2547] in-data-[theme=light]:fill-[#574f47]"
      />
      <rect
        x="13"
        y="10"
        width="8"
        height="2"
        className="fill-[#1f1a36] in-data-[theme=light]:fill-[#474039]"
      />
      {/* Glowing lamp lens */}
      <rect
        x="14"
        y="12"
        width="6"
        height="2"
        className="fill-[#fff2bd] in-data-[theme=light]:fill-[#f4ede0]"
      />
      <rect
        x="13"
        y="14"
        width="8"
        height="2"
        className="fill-[#ffd166] opacity-55 in-data-[theme=light]:hidden"
      />
    </svg>
  );
}

/** Crisp multi-tone pixel bush cluster (dark & light adaptive, crispEdges). */
function PixelBushCluster({ className }: { className?: string }) {
  return (
    <svg
      className={`pointer-events-none block select-none ${className ?? ""}`}
      viewBox="0 0 32 14"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Ground shade under foliage */}
      <rect x="2" y="12" width="28" height="2" className="fill-[#143625] in-data-[theme=light]:fill-[#265c30]" />
      {/* Base deep foliage silhouette */}
      <rect x="1" y="8" width="30" height="5" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
      <rect x="3" y="5" width="12" height="4" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
      <rect x="11" y="2" width="11" height="7" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
      <rect x="20" y="4" width="9" height="5" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
      {/* Mid foliage clumps */}
      <rect x="3" y="6" width="9" height="4" className="fill-[#2f7a4f] in-data-[theme=light]:fill-[#4d9954]" />
      <rect x="12" y="3" width="9" height="6" className="fill-[#2f7a4f] in-data-[theme=light]:fill-[#4d9954]" />
      <rect x="21" y="5" width="7" height="5" className="fill-[#2f7a4f] in-data-[theme=light]:fill-[#4d9954]" />
      {/* Bright sunlit top leaf clusters */}
      <rect x="5" y="5" width="5" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
      <rect x="13" y="2" width="6" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
      <rect x="15" y="4" width="3" height="1" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
      <rect x="22" y="4" width="4" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
      {/* Subtle tiny pixel blossom accents */}
      <rect x="7" y="7" width="1" height="1" className="fill-[#ffd166] in-data-[theme=light]:fill-[#fff0a6]" />
      <rect x="17" y="5" width="1" height="1" className="fill-[#ff9eb5] in-data-[theme=light]:fill-[#ffe082]" />
      <rect x="25" y="7" width="1" height="1" className="fill-[#ffd166] in-data-[theme=light]:fill-[#fff0a6]" />
    </svg>
  );
}

/** Crisp pixel ornamental yard tree planted beside the house. */
function PixelYardTree({ className }: { className?: string }) {
  return (
    <svg
      className={`pointer-events-none block select-none ${className ?? ""}`}
      viewBox="0 0 28 42"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Trunk & root flare */}
      <rect x="12" y="22" width="4" height="18" className="fill-[#3b261e] in-data-[theme=light]:fill-[#5e3d2c]" />
      <rect x="13" y="23" width="2" height="17" className="fill-[#54372b] in-data-[theme=light]:fill-[#7d543e]" />
      <rect x="11" y="38" width="6" height="2" className="fill-[#3b261e] in-data-[theme=light]:fill-[#5e3d2c]" />
      {/* Lower shaded canopy */}
      <rect x="3" y="16" width="22" height="8" className="fill-[#143625] in-data-[theme=light]:fill-[#265c30]" />
      <rect x="2" y="12" width="24" height="8" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
      <rect x="5" y="6" width="18" height="8" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
      <rect x="9" y="2" width="10" height="5" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
      {/* Mid-tone leafy crown */}
      <rect x="4" y="12" width="19" height="6" className="fill-[#2f7a4f] in-data-[theme=light]:fill-[#4d9954]" />
      <rect x="6" y="6" width="15" height="7" className="fill-[#2f7a4f] in-data-[theme=light]:fill-[#4d9954]" />
      <rect x="10" y="3" width="8" height="4" className="fill-[#2f7a4f] in-data-[theme=light]:fill-[#4d9954]" />
      {/* Bright top leaf highlights */}
      <rect x="10" y="2" width="6" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
      <rect x="7" y="6" width="6" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
      <rect x="16" y="7" width="4" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
      <rect x="5" y="12" width="5" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
      {/* Low root bush */}
      <rect x="6" y="37" width="16" height="5" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
      <rect x="8" y="36" width="12" height="4" className="fill-[#2f7a4f] in-data-[theme=light]:fill-[#4d9954]" />
      <rect x="9" y="36" width="5" height="1" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
      <rect x="16" y="37" width="3" height="1" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
    </svg>
  );
}

/** Beat 6 Front Yard: opaque gray concrete courtyard, angled road turn-in apron, back grass strip & pixel greenery. */
function FrontYard({ riderFloor }: { riderFloor: string }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {/* Main full-height yard base covering 100% of road surface & lane dashes under yard and house */}
      <div className="pointer-events-none absolute bottom-0 right-0 flex h-[25svh] w-[88vw] flex-col lg:h-[27svh] lg:w-[82vw]">
        {/* Left angled driveway turn-in apron: transitions asphalt road smoothly onto the concrete front yard */}
        <svg
          className="pointer-events-none absolute bottom-0 right-full -mr-px h-full w-[11vw] min-w-[44px] max-w-[136px]"
          viewBox="0 0 28 36"
          preserveAspectRatio="none"
          shapeRendering="crispEdges"
        >
          {/* Stepped grass shoulder rising above road curb into the back grass border */}
          <rect x="22" y="0" width="6" height="6" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
          <rect x="19" y="2" width="9" height="4" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
          <rect x="15" y="4" width="13" height="2" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
          <rect x="22" y="0" width="6" height="2" className="fill-[#2f7a4f] in-data-[theme=light]:fill-[#4d9954]" />
          <rect x="19" y="2" width="9" height="2" className="fill-[#2f7a4f] in-data-[theme=light]:fill-[#4d9954]" />
          <rect x="23" y="0" width="5" height="1" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
          <rect x="19" y="2" width="4" height="1" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />

          {/* Curved stone garden curb turning from the street into the yard border */}
          <rect x="14" y="6" width="14" height="1" className="fill-[#7d788f] in-data-[theme=light]:fill-[#e5dfd3]" />
          <rect x="14" y="7" width="14" height="1" className="fill-[#464159] in-data-[theme=light]:fill-[#9e9587]" />

          {/* Angled concrete driveway ramp fanning down-left onto the road asphalt */}
          <rect x="13" y="8" width="15" height="4" className="fill-[#555163] in-data-[theme=light]:fill-[#c4bdb2]" />
          <rect x="11" y="12" width="17" height="4" className="fill-[#555163] in-data-[theme=light]:fill-[#c4bdb2]" />
          <rect x="9" y="16" width="19" height="4" className="fill-[#555163] in-data-[theme=light]:fill-[#c4bdb2]" />
          <rect x="7" y="20" width="21" height="4" className="fill-[#555163] in-data-[theme=light]:fill-[#c4bdb2]" />
          <rect x="5" y="24" width="23" height="4" className="fill-[#555163] in-data-[theme=light]:fill-[#c4bdb2]" />
          <rect x="3" y="28" width="25" height="4" className="fill-[#555163] in-data-[theme=light]:fill-[#c4bdb2]" />
          <rect x="1" y="32" width="27" height="4" className="fill-[#555163] in-data-[theme=light]:fill-[#c4bdb2]" />

          {/* Subtle under-curb apron shadow */}
          <rect x="14" y="8" width="14" height="2" className="fill-[#464254] in-data-[theme=light]:fill-[#b3aca0]" />

          {/* Crisp stepped stone driveway apron edge separating asphalt and concrete */}
          <rect x="12" y="8" width="2" height="4" className="fill-[#756f8a] in-data-[theme=light]:fill-[#dfd8cb]" />
          <rect x="10" y="12" width="2" height="4" className="fill-[#756f8a] in-data-[theme=light]:fill-[#dfd8cb]" />
          <rect x="8" y="16" width="2" height="4" className="fill-[#756f8a] in-data-[theme=light]:fill-[#dfd8cb]" />
          <rect x="6" y="20" width="2" height="4" className="fill-[#756f8a] in-data-[theme=light]:fill-[#dfd8cb]" />
          <rect x="4" y="24" width="2" height="4" className="fill-[#756f8a] in-data-[theme=light]:fill-[#dfd8cb]" />
          <rect x="2" y="28" width="2" height="4" className="fill-[#756f8a] in-data-[theme=light]:fill-[#dfd8cb]" />
          <rect x="0" y="32" width="2" height="4" className="fill-[#756f8a] in-data-[theme=light]:fill-[#dfd8cb]" />

          {/* Asphalt threshold contact shadow along outer ramp edge */}
          <rect x="11" y="8" width="1" height="4" className="fill-[#1c1926] in-data-[theme=light]:fill-[#6e675d]" />
          <rect x="9" y="12" width="1" height="4" className="fill-[#1c1926] in-data-[theme=light]:fill-[#6e675d]" />
          <rect x="7" y="16" width="1" height="4" className="fill-[#1c1926] in-data-[theme=light]:fill-[#6e675d]" />
          <rect x="5" y="20" width="1" height="4" className="fill-[#1c1926] in-data-[theme=light]:fill-[#6e675d]" />
          <rect x="3" y="24" width="1" height="4" className="fill-[#1c1926] in-data-[theme=light]:fill-[#6e675d]" />
          <rect x="1" y="28" width="1" height="4" className="fill-[#1c1926] in-data-[theme=light]:fill-[#6e675d]" />

          {/* Concrete ramp expansion seam */}
          <rect x="17" y="14" width="11" height="1" className="fill-[#433f52] in-data-[theme=light]:fill-[#aba397]" />
          <rect x="11" y="25" width="17" height="1" className="fill-[#433f52] in-data-[theme=light]:fill-[#aba397]" />
        </svg>

        {/* Back pixel grass strip running along the top of the front yard (above L6a curb) */}
        <div className="relative h-[16.7%] w-full bg-[#1e4d35] in-data-[theme=light]:bg-[#357a40]">
          <div className="h-[58%] w-full bg-[#2f7a4f] in-data-[theme=light]:bg-[#4d9954]" />
          <div className="absolute inset-x-0 top-0 h-[3px] bg-[#47a66a] in-data-[theme=light]:bg-[#72bd6a]" />
          {/* Crisp pixel grass blade tufts along top edge */}
          <div
            className="absolute inset-x-0 -top-1 h-1 opacity-95 in-data-[theme=light]:hidden"
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, #47a66a 0 6px, transparent 6px 14px, #2f7a4f 14px 20px, transparent 20px 30px)",
            }}
          />
          <div
            className="absolute inset-x-0 -top-1 hidden h-1 in-data-[theme=light]:block"
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, #72bd6a 0 6px, transparent 6px 14px, #4d9954 14px 20px, transparent 20px 30px)",
            }}
          />
        </div>

        {/* Stepped stone garden curb dividing grass strip from concrete front yard */}
        <div className="h-[5.6%] w-full border-t-2 border-t-[#7d788f] bg-[#5e5970] border-b-2 border-b-[#383447] in-data-[theme=light]:border-t-[#e5dfd3] in-data-[theme=light]:bg-[#aba396] in-data-[theme=light]:border-b-[#8a8275]" />

        {/* Solid opaque gray concrete courtyard slab (0 road pixels visible beneath yard or house) */}
        <div className="relative flex-1 w-full bg-[#555163] in-data-[theme=light]:bg-[#c4bdb2]">
          {/* Under-curb shadow band */}
          <div className="h-2 w-full bg-[#464254] in-data-[theme=light]:bg-[#b3aca0]" />
          {/* Concrete expansion joints */}
          <div className="absolute inset-y-0 left-[18%] w-[2px] bg-[#433f52]/85 in-data-[theme=light]:bg-[#a8a093]/85" />
          <div className="absolute inset-y-0 left-[40%] w-[2px] bg-[#433f52]/85 in-data-[theme=light]:bg-[#a8a093]/85" />
          <div className="absolute inset-y-0 left-[62%] w-[2px] bg-[#433f52]/85 in-data-[theme=light]:bg-[#a8a093]/85" />
          <div className="absolute inset-y-0 left-[82%] w-[2px] bg-[#433f52]/85 in-data-[theme=light]:bg-[#a8a093]/85" />
          <div className="absolute inset-x-0 top-[48%] h-[2px] bg-[#433f52]/75 in-data-[theme=light]:bg-[#a8a093]/75" />
          {/* Subtle lighter paving walkway strip leading toward the front door */}
          <div className="absolute left-[22%] top-[16%] h-3 w-[30%] border border-[#433f52]/40 bg-[#625d73]/60 in-data-[theme=light]:border-[#9e9689]/40 in-data-[theme=light]:bg-[#d4cdc2]/75 lg:left-[26%] lg:w-[26%]" />
          {/* Pixel concrete texture speckles */}
          <span className="absolute left-[10%] top-[28%] h-1 w-2 bg-[#474357] in-data-[theme=light]:bg-[#b0a89b]" />
          <span className="absolute left-[31%] top-[68%] h-1 w-2 bg-[#666178] in-data-[theme=light]:bg-[#d6cfc4]" />
          <span className="absolute left-[52%] top-[34%] h-1 w-1.5 bg-[#474357] in-data-[theme=light]:bg-[#b0a89b]" />
          <span className="absolute left-[71%] top-[62%] h-1 w-2 bg-[#666178] in-data-[theme=light]:bg-[#d6cfc4]" />
        </div>

        {/* Aspect-preserving pixel greenery bushes seated along the back grass border */}
        <PixelBushCluster className="absolute bottom-[84%] left-[2%] h-[5.2svh] max-h-[46px] w-auto lg:h-[6.4svh] lg:max-h-[56px]" />
        <PixelBushCluster className="absolute bottom-[84%] left-[24%] h-[4.4svh] max-h-[38px] w-auto lg:left-[23%] lg:h-[5.4svh] lg:max-h-[48px]" />
      </div>

      {/* Ornamental pixel yard tree planted beside the left wall of Rel's house */}
      <PixelYardTree className="absolute bottom-[21.5svh] right-[calc(36vw-6px)] h-[14svh] max-h-[120px] w-auto sm:right-[calc(42vw-6px)] lg:bottom-[23svh] lg:right-[calc(min(38vw,540px)-8px)] lg:h-[20svh] lg:max-h-[184px]" />

      {/* Front-of-house low porch greenery & potted plants seated at riderFloor (in front of PixelHouse plinth) */}
      <div
        className="pointer-events-none absolute right-0 z-20 flex w-[36vw] items-end justify-between px-1 sm:w-[42vw] lg:w-[min(38vw,540px)] lg:px-2"
        style={{ bottom: riderFloor }}
      >
        {/* Terracotta potted leafy plant flanking the left side of the front doorstep */}
        <svg
          className="h-[4.2svh] max-h-[38px] w-auto -translate-x-2 lg:h-[5.4svh] lg:max-h-[48px]"
          viewBox="0 0 12 16"
          shapeRendering="crispEdges"
        >
          <rect x="3" y="11" width="6" height="5" className="fill-[#7d4029] in-data-[theme=light]:fill-[#a85032]" />
          <rect x="2" y="10" width="8" height="2" className="fill-[#9e5337] in-data-[theme=light]:fill-[#c76442]" />
          <rect x="4" y="12" width="2" height="3" className="fill-[#9e5337] in-data-[theme=light]:fill-[#c76442]" />
          <rect x="2" y="5" width="8" height="5" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
          <rect x="3" y="3" width="6" height="6" className="fill-[#2f7a4f] in-data-[theme=light]:fill-[#4d9954]" />
          <rect x="4" y="2" width="4" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
          <rect x="2" y="6" width="2" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
        </svg>

        {/* Trimmed pixel hedge planter tucked beneath the large 4-pane house window */}
        <svg
          className="mr-[16%] h-[3.8svh] max-h-[34px] w-auto lg:mr-[22%] lg:h-[4.8svh] lg:max-h-[42px]"
          viewBox="0 0 36 12"
          shapeRendering="crispEdges"
        >
          {/* Low stone planter curb */}
          <rect x="1" y="9" width="34" height="3" className="fill-[#3b3652] in-data-[theme=light]:fill-[#8a7f72]" />
          <rect x="1" y="9" width="34" height="1" className="fill-[#5e5780] in-data-[theme=light]:fill-[#b5aa9c]" />
          {/* Lush layered pixel hedge */}
          <rect x="2" y="4" width="32" height="5" className="fill-[#1e4d35] in-data-[theme=light]:fill-[#357a40]" />
          <rect x="3" y="2" width="30" height="6" className="fill-[#2f7a4f] in-data-[theme=light]:fill-[#4d9954]" />
          <rect x="4" y="1" width="7" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
          <rect x="14" y="1" width="9" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
          <rect x="26" y="2" width="6" height="2" className="fill-[#47a66a] in-data-[theme=light]:fill-[#72bd6a]" />
          <rect x="9" y="4" width="1" height="1" className="fill-[#ffd166] in-data-[theme=light]:fill-[#fff0a6]" />
          <rect x="21" y="5" width="1" height="1" className="fill-[#ff9eb5] in-data-[theme=light]:fill-[#ffe082]" />
          <rect x="30" y="4" width="1" height="1" className="fill-[#ffd166] in-data-[theme=light]:fill-[#fff0a6]" />
        </svg>
      </div>
    </div>
  );
}

const HOUSE_ROOF_STEPS = Array.from({ length: 22 }, (_, i) => i);

/** Full-height pixel-art house anchored at right-0 bottom-0 (z-[45]), single sloped roof rising right. */
function PixelHouse({ className }: { className?: string }) {
  return (
    <svg
      className={`block select-none transition-[filter] duration-200 group-hover:drop-shadow-[0_0_20px_rgba(255,209,102,0.34)] group-focus-visible:drop-shadow-[0_0_20px_rgba(255,209,102,0.46)] motion-reduce:transition-none ${className ?? ""}`}
      viewBox="0 0 132 100"
      preserveAspectRatio="xMinYMax slice"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Left ground contact shadow grounding the house onto the road */}
      <rect x="0" y="96" width="6" height="4" fill="rgba(6,5,16,0.38)" />

      {/* Main plaster/brick wall body (lower rectangle + rising upper wall under sloped roof) */}
      <rect
        x="5"
        y="48"
        width="127"
        height="47"
        className="fill-[#1a172b] in-data-[theme=light]:fill-[#efe5d2]"
      />
      {HOUSE_ROOF_STEPS.slice(1).map((i) => (
        <rect
          key={`wall-${i}`}
          x={i * 6}
          y={48 - i * 2}
          width={132 - i * 6}
          height={2}
          className="fill-[#1a172b] in-data-[theme=light]:fill-[#efe5d2]"
        />
      ))}

      {/* Subtle secondary plaster band & left wall edge depth shade */}
      <rect
        x="5"
        y="48"
        width="3"
        height="47"
        className="fill-[#121021] in-data-[theme=light]:fill-[#d4c3a7]"
      />
      <rect
        x="8"
        y="84"
        width="124"
        height="11"
        className="fill-[#221d38] in-data-[theme=light]:fill-[#e5d8c0]"
      />

      {/* Crisp pixel brick & plaster texture accents */}
      <rect x="9" y="54" width="6" height="2" className="fill-[#282240] in-data-[theme=light]:fill-[#dfd0b6]" />
      <rect x="11" y="56" width="4" height="2" className="fill-[#231d38] in-data-[theme=light]:fill-[#e6d9c2]" />
      <rect x="33" y="48" width="6" height="2" className="fill-[#282240] in-data-[theme=light]:fill-[#dfd0b6]" />
      <rect x="52" y="40" width="7" height="2" className="fill-[#282240] in-data-[theme=light]:fill-[#dfd0b6]" />
      <rect x="56" y="42" width="5" height="2" className="fill-[#231d38] in-data-[theme=light]:fill-[#e6d9c2]" />
      <rect x="76" y="52" width="6" height="2" className="fill-[#282240] in-data-[theme=light]:fill-[#dfd0b6]" />
      <rect x="78" y="54" width="4" height="2" className="fill-[#231d38] in-data-[theme=light]:fill-[#e6d9c2]" />
      <rect x="35" y="87" width="7" height="2" className="fill-[#2d264a] in-data-[theme=light]:fill-[#d6c4a7]" />
      <rect x="40" y="89" width="5" height="2" className="fill-[#282240] in-data-[theme=light]:fill-[#dfd0b6]" />
      <rect x="64" y="88" width="8" height="2" className="fill-[#2d264a] in-data-[theme=light]:fill-[#d6c4a7]" />
      <rect x="96" y="78" width="7" height="2" className="fill-[#282240] in-data-[theme=light]:fill-[#dfd0b6]" />
      <rect x="108" y="60" width="8" height="2" className="fill-[#282240] in-data-[theme=light]:fill-[#dfd0b6]" />
      <rect x="112" y="34" width="7" height="2" className="fill-[#282240] in-data-[theme=light]:fill-[#dfd0b6]" />

      {/* Under-eave shadow cast onto upper wall */}
      {HOUSE_ROOF_STEPS.map((i) => (
        <rect
          key={`eave-sh-${i}`}
          x={Math.max(5, i * 6)}
          y={48 - i * 2}
          width={8}
          height={2}
          className="fill-[#0e0b1a] in-data-[theme=light]:fill-[#bfa98a]"
        />
      ))}

      {/* Single pitched pixel roof rising cleanly from left eave (x=0,y=40) to top-right (x=132,y=0) */}
      {HOUSE_ROOF_STEPS.map((i) => (
        <g key={`roof-${i}`}>
          <rect
            x={i * 6}
            y={40 - i * 2}
            width={8}
            height={8}
            className="fill-[#3b2854] in-data-[theme=light]:fill-[#c85a38]"
          />
          <rect
            x={i * 6}
            y={40 - i * 2}
            width={6}
            height={2}
            className="fill-[#62458a] in-data-[theme=light]:fill-[#de7350]"
          />
          <rect
            x={i * 6 + 1}
            y={43 - i * 2}
            width={5}
            height={1}
            className="fill-[#4d356e] in-data-[theme=light]:fill-[#b0492a]"
          />
          <rect
            x={i * 6}
            y={46 - i * 2}
            width={8}
            height={2}
            className="fill-[#221633] in-data-[theme=light]:fill-[#8c361e]"
          />
        </g>
      ))}

      {/* Stone foundation plinth */}
      <rect
        x="4"
        y="95"
        width="128"
        height="5"
        className="fill-[#131021] in-data-[theme=light]:fill-[#8a7e70]"
      />
      <rect
        x="4"
        y="95"
        width="128"
        height="1"
        className="fill-[#352e52] in-data-[theme=light]:fill-[#ab9f8f]"
      />
      <rect x="40" y="96" width="1" height="4" className="fill-[#241f3b] in-data-[theme=light]:fill-[#6e6458]" />
      <rect x="62" y="96" width="1" height="4" className="fill-[#241f3b] in-data-[theme=light]:fill-[#6e6458]" />
      <rect x="86" y="96" width="1" height="4" className="fill-[#241f3b] in-data-[theme=light]:fill-[#6e6458]" />
      <rect x="110" y="96" width="1" height="4" className="fill-[#241f3b] in-data-[theme=light]:fill-[#6e6458]" />

      {/* Warm porch lamp directly above left front door */}
      <polygon
        points="16,56 26,56 32,74 10,74"
        className="fill-[#ffd166] opacity-15 transition-opacity duration-200 group-hover:opacity-40 group-focus-visible:opacity-45 in-data-[theme=light]:opacity-0 in-data-[theme=light]:group-hover:opacity-25"
      />
      <rect
        x="15"
        y="50"
        width="12"
        height="8"
        className="fill-[#ffd166] opacity-25 transition-opacity duration-200 group-hover:opacity-70 group-focus-visible:opacity-75 in-data-[theme=light]:opacity-0 in-data-[theme=light]:group-hover:opacity-45"
      />
      <rect x="18" y="51" width="6" height="2" className="fill-[#121021] in-data-[theme=light]:fill-[#4a3e35]" />
      <rect
        x="19"
        y="53"
        width="4"
        height="3"
        className="fill-[#fff2bd] transition-colors duration-200 group-hover:fill-white in-data-[theme=light]:fill-[#fff4d1]"
      />
      <rect x="20" y="56" width="2" height="1" className="fill-[#ffd166] in-data-[theme=light]:fill-[#8a7c6d]" />

      {/* Left front door facing the street (warm hover/focus welcome glow) */}
      <rect
        x="10"
        y="58"
        width="22"
        height="37"
        className="fill-[#ffd166] opacity-0 transition-opacity duration-200 group-hover:opacity-28 group-focus-visible:opacity-32"
      />
      <rect x="12" y="60" width="18" height="35" className="fill-[#100d1c] in-data-[theme=light]:fill-[#4a3224]" />
      {/* Glowing transom window above door */}
      <rect
        x="14"
        y="62"
        width="14"
        height="3"
        className="fill-[#ffd166] transition-colors duration-200 group-hover:fill-[#fff8d6] group-focus-visible:fill-[#fff8d6] in-data-[theme=light]:fill-[#a9def0] in-data-[theme=light]:group-hover:fill-[#ffe082]"
      />
      <rect x="20" y="62" width="2" height="3" className="fill-[#100d1c] in-data-[theme=light]:fill-[#4a3224]" />
      {/* Wooden door panels */}
      <rect
        x="14"
        y="66"
        width="14"
        height="29"
        className="fill-[#4d2f2b] transition-colors duration-200 group-hover:fill-[#704334] group-focus-visible:fill-[#704334] in-data-[theme=light]:fill-[#8c5233] in-data-[theme=light]:group-hover:fill-[#a6623d]"
      />
      <rect
        x="16"
        y="69"
        width="10"
        height="9"
        className="fill-[#633e36] transition-colors duration-200 group-hover:fill-[#8f5742] group-focus-visible:fill-[#8f5742] in-data-[theme=light]:fill-[#a86844] in-data-[theme=light]:group-hover:fill-[#c47c52]"
      />
      <rect
        x="16"
        y="81"
        width="10"
        height="11"
        className="fill-[#633e36] transition-colors duration-200 group-hover:fill-[#8f5742] group-focus-visible:fill-[#8f5742] in-data-[theme=light]:fill-[#a86844] in-data-[theme=light]:group-hover:fill-[#c47c52]"
      />
      {/* Brass doorknob */}
      <rect x="25" y="79" width="2" height="2" className="fill-[#f5c842] group-hover:fill-[#fff2bd]" />
      {/* Concrete doorstep */}
      <rect x="9" y="95" width="24" height="2" className="fill-[#4a4369] in-data-[theme=light]:fill-[#c7bba8]" />
      <rect x="8" y="97" width="26" height="3" className="fill-[#322c4a] in-data-[theme=light]:fill-[#a69a88]" />

      {/* Small potted pixel plant beside left front doorstep */}
      <rect x="6" y="92" width="4" height="3" className="fill-[#8c4a32] in-data-[theme=light]:fill-[#b85a3a]" />
      <rect x="7" y="88" width="2" height="4" className="fill-[#2f7d57] in-data-[theme=light]:fill-[#3e8e5c]" />
      <rect x="6" y="89" width="4" height="2" className="fill-[#45a373] in-data-[theme=light]:fill-[#52ab71]" />

      {/* Large 4-pane pixel window to the RIGHT of the door */}
      <rect
        x="35"
        y="51"
        width="40"
        height="32"
        className="fill-[#ffd166] opacity-18 transition-opacity duration-200 group-hover:opacity-50 group-focus-visible:opacity-55 in-data-[theme=light]:opacity-0 in-data-[theme=light]:group-hover:opacity-40"
      />
      <rect x="38" y="54" width="34" height="26" className="fill-[#100d1c] in-data-[theme=light]:fill-[#5c4738]" />
      <rect
        x="40"
        y="56"
        width="30"
        height="22"
        className="fill-[#ffd166] transition-colors duration-200 group-hover:fill-[#fff2bd] group-focus-visible:fill-[#fff2bd] in-data-[theme=light]:fill-[#8ecae6] in-data-[theme=light]:group-hover:fill-[#ffe082]"
      />
      {/* Glass sheen highlights across the 4 panes */}
      <rect x="42" y="58" width="5" height="4" className="fill-[#fff2bd] in-data-[theme=light]:fill-[#d8f3ff]" />
      <rect x="59" y="58" width="4" height="3" className="fill-[#fff2bd] in-data-[theme=light]:fill-[#d8f3ff]" />
      <rect x="42" y="70" width="6" height="4" className="fill-[#ffe699] in-data-[theme=light]:fill-[#f4ede0]" />
      <rect x="60" y="71" width="7" height="5" className="fill-[#ffe699] in-data-[theme=light]:fill-[#f4ede0]" />
      {/* 4-pane mullions (vertical + horizontal crossbars) */}
      <rect x="54" y="56" width="2" height="22" className="fill-[#100d1c] in-data-[theme=light]:fill-[#5c4738]" />
      <rect x="40" y="66" width="30" height="2" className="fill-[#100d1c] in-data-[theme=light]:fill-[#5c4738]" />
      {/* Window sill & shadow */}
      <rect x="36" y="80" width="38" height="3" className="fill-[#473f6b] in-data-[theme=light]:fill-[#b59f84]" />
      <rect x="38" y="83" width="34" height="1" className="fill-[#100d1c] in-data-[theme=light]:fill-[#917e66]" />

      <g transform="translate(8 0)">
      {/* Upper studio clerestory window under rising right roof (visible on desktop) */}
      <rect
        x="82"
        y="32"
        width="24"
        height="12"
        className="fill-[#ffd166] opacity-14 transition-opacity duration-200 group-hover:opacity-45 group-focus-visible:opacity-45 in-data-[theme=light]:opacity-0"
      />
      <rect x="84" y="34" width="20" height="9" className="fill-[#100d1c] in-data-[theme=light]:fill-[#5c4738]" />
      <rect
        x="86"
        y="36"
        width="16"
        height="5"
        className="fill-[#ffc857] transition-colors duration-200 group-hover:fill-[#fff2bd] in-data-[theme=light]:fill-[#8ecae6] in-data-[theme=light]:group-hover:fill-[#ffe082]"
      />
      <rect x="93" y="36" width="2" height="5" className="fill-[#100d1c] in-data-[theme=light]:fill-[#5c4738]" />
      <rect x="83" y="43" width="22" height="2" className="fill-[#473f6b] in-data-[theme=light]:fill-[#b59f84]" />

      {/* Cozy second lower window on far right wall (visible on wide desktop) */}
      <rect x="84" y="56" width="16" height="18" className="fill-[#100d1c] in-data-[theme=light]:fill-[#5c4738]" />
      <rect
        x="86"
        y="58"
        width="12"
        height="14"
        className="fill-[#ffc857] transition-colors duration-200 group-hover:fill-[#fff2bd] in-data-[theme=light]:fill-[#8ecae6] in-data-[theme=light]:group-hover:fill-[#ffe082]"
      />
      <rect x="87" y="59" width="4" height="3" className="fill-[#fff2bd] in-data-[theme=light]:fill-[#d8f3ff]" />
      <rect x="86" y="64" width="12" height="2" className="fill-[#100d1c] in-data-[theme=light]:fill-[#5c4738]" />
      <rect x="82" y="74" width="20" height="2" className="fill-[#473f6b] in-data-[theme=light]:fill-[#b59f84]" />
      </g>
    </svg>
  );
}

/** Pixel-art standing rider matching Aerox palette: white helmet, dark visor, #6a00ff jacket, #4c628e denim, white sneakers. */
function PixelRiderStanding({
  svgRef,
  scale,
}: {
  svgRef: React.RefObject<SVGSVGElement | null>;
  scale: number;
}) {
  return (
    <svg
      ref={svgRef}
      data-pose="stand"
      width={18 * scale}
      height={44 * scale}
      viewBox="0 0 18 44"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block select-none [&[data-pose=stand]_.pose-stand]:inline [&[data-pose=step-a]_.pose-a]:inline [&[data-pose=step-b]_.pose-b]:inline"
    >
      {/* Ground contact shadow under sneakers */}
      <rect x="3" y="42" width="12" height="2" fill="rgba(6,5,16,0.38)" />

      {/* White helmet with violet stripe & dark reflective visor (facing right) */}
      <rect x="6" y="1" width="6" height="1" style={{ fill: "var(--bike-line)" }} />
      <rect x="5" y="2" width="8" height="1" style={{ fill: "var(--bike-line)" }} />
      <rect x="4" y="3" width="10" height="8" style={{ fill: "var(--bike-line)" }} />
      <rect x="5" y="11" width="8" height="1" style={{ fill: "var(--bike-line)" }} />
      {/* Helmet white shell */}
      <rect x="6" y="2" width="6" height="1" fill="#eeecf6" />
      <rect x="5" y="3" width="8" height="8" fill="#eeecf6" />
      <rect x="6" y="10" width="6" height="1" fill="#d8d4e8" />
      {/* Violet racing stripe across helmet crown */}
      <rect x="7" y="2" width="3" height="2" fill="#6a00ff" />
      <rect x="6" y="4" width="3" height="2" fill="#6a00ff" />
      {/* Dark visor + specular glint */}
      <rect x="9" y="5" width="4" height="4" fill="#17122b" />
      <rect x="11" y="6" width="1" height="2" fill="#7d8cff" />

      {/* Neck & purple jacket torso */}
      <rect x="6" y="12" width="6" height="1" style={{ fill: "var(--bike-line)" }} />
      <rect x="7" y="12" width="4" height="1" fill="#4b06b0" />
      <rect x="4" y="13" width="10" height="13" style={{ fill: "var(--bike-line)" }} />
      <rect x="5" y="14" width="8" height="11" fill="#6a00ff" />
      <rect x="5" y="14" width="2" height="11" fill="#4b06b0" />
      <rect x="11" y="15" width="1" height="9" fill="#8533ff" />
      <rect x="5" y="24" width="8" height="1" fill="#3a058a" />

      {/* Pose 1: Standing relaxed facing right */}
      <g className="pose-stand hidden">
        {/* Relaxed arm by side + dark glove */}
        <rect x="6" y="16" width="3" height="8" fill="#4b06b0" />
        <rect x="7" y="16" width="2" height="7" fill="#6a00ff" />
        <rect x="7" y="23" width="2" height="2" fill="#1d1b26" />
        {/* Slate denim jeans (two straight legs) */}
        <rect x="4" y="26" width="10" height="13" style={{ fill: "var(--bike-line)" }} />
        <rect x="5" y="26" width="3" height="13" fill="#36486b" />
        <rect x="9" y="26" width="4" height="13" fill="#4c628e" />
        <rect x="10" y="27" width="1" height="11" fill="#5e77a8" />
        {/* White sneakers with dark sole */}
        <rect x="4" y="39" width="5" height="4" style={{ fill: "var(--bike-line)" }} />
        <rect x="5" y="39" width="4" height="2" fill="#f4f6ff" />
        <rect x="5" y="41" width="4" height="1" fill="#1d1b26" />
        <rect x="9" y="39" width="6" height="4" style={{ fill: "var(--bike-line)" }} />
        <rect x="10" y="39" width="4" height="2" fill="#f4f6ff" />
        <rect x="10" y="41" width="4" height="1" fill="#1d1b26" />
      </g>

      {/* Pose 2: Walk stride A (front leg forward, back leg trailing) */}
      <g className="pose-a hidden">
        {/* Swinging arm forward */}
        <rect x="8" y="16" width="4" height="7" fill="#6a00ff" />
        <rect x="10" y="22" width="2" height="2" fill="#1d1b26" />
        {/* Trailing left leg */}
        <rect x="3" y="26" width="6" height="12" style={{ fill: "var(--bike-line)" }} />
        <rect x="4" y="26" width="4" height="12" fill="#36486b" />
        <rect x="2" y="38" width="6" height="4" style={{ fill: "var(--bike-line)" }} />
        <rect x="3" y="38" width="4" height="2" fill="#f4f6ff" />
        <rect x="3" y="40" width="4" height="1" fill="#1d1b26" />
        {/* Leading right leg */}
        <rect x="9" y="26" width="6" height="13" style={{ fill: "var(--bike-line)" }} />
        <rect x="10" y="26" width="4" height="13" fill="#4c628e" />
        <rect x="11" y="27" width="1" height="11" fill="#5e77a8" />
        <rect x="10" y="39" width="6" height="4" style={{ fill: "var(--bike-line)" }} />
        <rect x="11" y="39" width="4" height="2" fill="#f4f6ff" />
        <rect x="11" y="41" width="4" height="1" fill="#1d1b26" />
      </g>

      {/* Pose 3: Walk stride B (alternating stride) */}
      <g className="pose-b hidden">
        {/* Swinging arm back */}
        <rect x="5" y="16" width="4" height="7" fill="#4b06b0" />
        <rect x="5" y="22" width="2" height="2" fill="#1d1b26" />
        {/* Leading back-shaded leg */}
        <rect x="9" y="26" width="6" height="13" style={{ fill: "var(--bike-line)" }} />
        <rect x="10" y="26" width="4" height="13" fill="#36486b" />
        <rect x="10" y="39" width="6" height="4" style={{ fill: "var(--bike-line)" }} />
        <rect x="11" y="39" width="4" height="2" fill="#f4f6ff" />
        <rect x="11" y="41" width="4" height="1" fill="#1d1b26" />
        {/* Trailing near leg */}
        <rect x="3" y="26" width="6" height="12" style={{ fill: "var(--bike-line)" }} />
        <rect x="4" y="26" width="4" height="12" fill="#4c628e" />
        <rect x="5" y="27" width="1" height="10" fill="#5e77a8" />
        <rect x="2" y="38" width="6" height="4" style={{ fill: "var(--bike-line)" }} />
        <rect x="3" y="38" width="4" height="2" fill="#f4f6ff" />
        <rect x="3" y="40" width="4" height="1" fill="#1d1b26" />
      </g>
    </svg>
  );
}

/** Crisp pixel-art roadside LED billboard with top pixel floodlights & flush stepped trapezoid bracket. */
function RoadsideBillboardFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex flex-col">
      {/* Overhead pixel floodlights standing directly on top of the frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none mx-8 flex items-end justify-between lg:mx-14"
      >
        {[0, 1, 2].map((lamp) => (
          <svg
            key={lamp}
            className="block h-3.5 w-6 lg:h-4 lg:w-7"
            viewBox="0 0 12 7"
            shapeRendering="crispEdges"
          >
            <rect x="1" y="0" width="10" height="3" className="fill-[#241f3b] in-data-[theme=light]:fill-[#4f473e]" />
            <rect x="2" y="1" width="8" height="1" className="fill-[#564d80] in-data-[theme=light]:fill-[#7d7266]" />
            <rect x="2" y="3" width="8" height="1" className="fill-[#fff3cf] in-data-[theme=light]:fill-[#f7ebd2]" />
            <rect x="5" y="4" width="2" height="3" className="fill-[#4a4270] in-data-[theme=light]:fill-[#5c5247]" />
          </svg>
        ))}
      </div>

      {/* Main crisp pixel signboard housing (zero rounded corners, bold 4px frame) */}
      <div className="relative overflow-hidden rounded-none border-4 border-[#4a4270] bg-[#0b0a15] shadow-[6px_6px_0_rgba(4,3,10,0.72)] in-data-[theme=light]:border-[#5c5247] in-data-[theme=light]:bg-[#fbf6ec] in-data-[theme=light]:shadow-[6px_6px_0_rgba(26,18,8,0.2)]">
        {/* Flush top violet pixel LED trim */}
        <div aria-hidden="true" className="h-1 w-full bg-[#6A00FF]" />

        {/* 4 corner pixel rivets */}
        <span aria-hidden="true" className="pointer-events-none absolute left-1.5 top-2.5 h-1.5 w-1.5 bg-[#6a6099] in-data-[theme=light]:bg-[#8c8070]" />
        <span aria-hidden="true" className="pointer-events-none absolute right-1.5 top-2.5 h-1.5 w-1.5 bg-[#6a6099] in-data-[theme=light]:bg-[#8c8070]" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-1.5 h-1.5 w-1.5 bg-[#6a6099] in-data-[theme=light]:bg-[#8c8070]" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 right-1.5 h-1.5 w-1.5 bg-[#6a6099] in-data-[theme=light]:bg-[#8c8070]" />

        {/* Side pixel frame accent ticks */}
        <span aria-hidden="true" className="pointer-events-none absolute left-0 top-1/2 h-4 w-1 -translate-y-1/2 bg-[#6A00FF]/70" />
        <span aria-hidden="true" className="pointer-events-none absolute right-0 top-1/2 h-4 w-1 -translate-y-1/2 bg-[#6A00FF]/70" />

        {/* Display screen body */}
        {children}
      </div>

      {/* Flush stepped pixel trapezoid bracket sitting directly under the bottom frame (zero gap) */}
      <div aria-hidden="true" className="pointer-events-none flex justify-center">
        <svg
          className="block h-6 w-[120px] lg:h-8 lg:w-[160px]"
          viewBox="0 0 40 10"
          shapeRendering="crispEdges"
        >
          {/* Outer pixel outline / stepped trapezoid silhouette */}
          <rect x="0" y="0" width="40" height="2" className="fill-[#4a4270] in-data-[theme=light]:fill-[#5c5247]" />
          <rect x="3" y="2" width="34" height="2" className="fill-[#4a4270] in-data-[theme=light]:fill-[#5c5247]" />
          <rect x="7" y="4" width="26" height="2" className="fill-[#4a4270] in-data-[theme=light]:fill-[#5c5247]" />
          <rect x="11" y="6" width="18" height="2" className="fill-[#4a4270] in-data-[theme=light]:fill-[#5c5247]" />
          <rect x="14" y="8" width="12" height="2" className="fill-[#4a4270] in-data-[theme=light]:fill-[#5c5247]" />
          {/* Inner pixel steel fill */}
          <rect x="1" y="0" width="38" height="2" className="fill-[#26213d] in-data-[theme=light]:fill-[#7d7367]" />
          <rect x="4" y="2" width="32" height="2" className="fill-[#26213d] in-data-[theme=light]:fill-[#7d7367]" />
          <rect x="8" y="4" width="24" height="2" className="fill-[#221d38] in-data-[theme=light]:fill-[#73695e]" />
          <rect x="12" y="6" width="16" height="2" className="fill-[#1e1933] in-data-[theme=light]:fill-[#695f55]" />
          <rect x="15" y="8" width="10" height="2" className="fill-[#1b172e] in-data-[theme=light]:fill-[#5e554c]" />
          {/* Left pixel specular highlight band */}
          <rect x="15" y="0" width="4" height="10" className="fill-[#3e3761] in-data-[theme=light]:fill-[#9c9184]" />
          <rect x="16" y="0" width="1" height="10" className="fill-[#595085] in-data-[theme=light]:fill-[#b8ad9e]" />
          {/* Right pixel shadow edge */}
          <rect x="23" y="0" width="2" height="10" className="fill-[#141124] in-data-[theme=light]:fill-[#4f473f]" />
          {/* Pixel flange bolts along top lip */}
          <rect x="4" y="0" width="2" height="1" className="fill-[#6e649c] in-data-[theme=light]:fill-[#b8ad9e]" />
          <rect x="34" y="0" width="2" height="1" className="fill-[#6e649c] in-data-[theme=light]:fill-[#b8ad9e]" />
        </svg>
      </div>
    </div>
  );
}

/** Crisp pixel-art steel monopole column rendered in z-[33] behind L6a road surface. */
function MonopoleColumn() {
  return (
    <div className="relative flex h-full w-9 flex-col items-center lg:w-12">
      {/* Pixelated vertical steel shaft with discrete hard-stop pixel bands */}
      <svg
        className="h-full w-full"
        viewBox="0 0 12 64"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
      >
        <rect x="0" y="0" width="12" height="64" className="fill-[#4a4270] in-data-[theme=light]:fill-[#5c5247]" />
        <rect x="1" y="0" width="10" height="64" className="fill-[#211c36] in-data-[theme=light]:fill-[#70675c]" />
        <rect x="1" y="0" width="2" height="64" className="fill-[#181429] in-data-[theme=light]:fill-[#5e564d]" />
        <rect x="3" y="0" width="2" height="64" className="fill-[#352e54] in-data-[theme=light]:fill-[#91867a]" />
        <rect x="4" y="0" width="1" height="64" className="fill-[#554c82] in-data-[theme=light]:fill-[#b5aa9c]" />
        <rect x="9" y="0" width="2" height="64" className="fill-[#131021] in-data-[theme=light]:fill-[#4f473f]" />
      </svg>
      {/* Mid-column bolted pixel steel flange collar */}
      <div className="absolute top-[42%] flex h-2.5 w-[calc(100%+8px)] items-center justify-between rounded-none border-2 border-[#4a4270] bg-[#2a2445] px-1 in-data-[theme=light]:border-[#5c5247] in-data-[theme=light]:bg-[#786e63]">
        <span className="h-1 w-1 bg-[#7369a3] in-data-[theme=light]:bg-[#b8ad9e]" />
        <span className="h-1 w-1 bg-[#7369a3] in-data-[theme=light]:bg-[#b8ad9e]" />
      </div>
      {/* Stepped pixel base plinth anchored cleanly at L6a roadside curb */}
      <div className="absolute bottom-0 h-3.5 w-[calc(100%+16px)] rounded-none border-2 border-[#4a4270] bg-[#1e1a33] in-data-[theme=light]:border-[#5c5247] in-data-[theme=light]:bg-[#5e554b]" />
    </div>
  );
}

/** Classic high-contrast comic-style rider speech bubble (crisp white + bold black outline). */
function RiderBubble({ text }: { text: string }) {
  return (
    <div className="relative rounded-none border-2 border-[#111111] bg-white px-3 py-2 text-left text-xs leading-snug text-[#111111] shadow-[3px_3px_0_#111111] lg:px-3.5 lg:py-2.5 lg:text-[0.8125rem]">
      <p className="font-medium text-[#111111]">{text}</p>
      {/* Downward white arrow with bold black outline directed at rider's helmet */}
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-full -translate-x-1/2 border-x-[8px] border-t-[9px] border-x-transparent border-t-[#111111]"
      />
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-full -mt-[2.5px] -translate-x-1/2 border-x-[6px] border-t-[7px] border-x-transparent border-t-white"
      />
    </div>
  );
}

export default function Hero({ items = DEFAULT_WORK_ITEMS.slice(0, 3) }: { items?: FlexCarouselItem[] }) {
  const topProjects = items.slice(0, 3);

  const [{ scale, isDesktop }, setTier] = useState<{ scale: number; isDesktop: boolean }>({
    scale: 5,
    isDesktop: true,
  });
  const riderFloor = `calc(${isDesktop ? "11svh" : "9svh"} + ${15 * scale}px)`;
  const [isParked, setIsParked] = useState<boolean>(false);

  const rideRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const spriteRef = useRef<SpriteStackCanvasHandle>(null);
  const emptySpriteRef = useRef<SpriteStackCanvasHandle>(null);

  const l0Ref = useRef<HTMLDivElement>(null);
  const cloudsPanRef = useRef<HTMLDivElement>(null);
  const orbRef = useRef<SVGSVGElement>(null);
  const l1PanRef = useRef<HTMLDivElement>(null);
  const l2PanRef = useRef<HTMLDivElement>(null);
  const roadPanRef = useRef<HTMLDivElement>(null);
  const l3Ref = useRef<HTMLDivElement>(null);
  const bikeDriftRef = useRef<HTMLDivElement>(null);
  const riderBikeWrapRef = useRef<HTMLDivElement>(null);
  const emptyBikeWrapRef = useRef<HTMLDivElement>(null);
  const riderWrapRef = useRef<HTMLDivElement>(null);
  const riderSvgRef = useRef<SVGSVGElement>(null);
  const exhaustAnchorRef = useRef<HTMLDivElement>(null);
  const headlampRef = useRef<HTMLDivElement>(null);
  const cueRef = useRef<HTMLDivElement>(null);
  const parkSceneRef = useRef<HTMLDivElement>(null);
  const parkLampRef = useRef<HTMLDivElement>(null);
  const parkHouseLinkRef = useRef<HTMLAnchorElement>(null);
  const parkBubbleRef = useRef<HTMLDivElement>(null);
  const parkCtaRef = useRef<HTMLDivElement>(null);

  const billboardRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null]);
  const billboardPoleRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null]);
  const bubbleRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null]);

  // Sync integer pixel scale only on breakpoint changes (zero scroll re-renders).
  useEffect(() => {
    const update = () => {
      const next = readScaleTier();
      setTier((prev) =>
        prev.scale === next.scale && prev.isDesktop === next.isDesktop ? prev : next,
      );
    };
    update();
    window.addEventListener("resize", update, { passive: true });
    return () => window.removeEventListener("resize", update);
  }, []);

  const syncMuffler = useCallback((points: Record<string, ProjectedPoint>) => {
    const m = points.muffler;
    if (m && exhaustAnchorRef.current) {
      exhaustAnchorRef.current.style.transform = `translate3d(${Math.round(m.x)}px, ${Math.round(m.y)}px, 0)`;
    }
  }, []);

  const jumpToProgress = useCallback((targetP: number, immediate = false) => {
    const ride = rideRef.current;
    if (!ride) return;
    const rect = ride.getBoundingClientRect();
    const vh = window.innerHeight;
    const navH = stageRef.current
      ? parseFloat(getComputedStyle(stageRef.current).top) || 48
      : 48;
    const rideTopDoc = window.scrollY + rect.top;
    const travel = Math.max(1, rect.height - (vh - navH));
    const targetY = Math.max(0, Math.round(rideTopDoc - navH + clamp(targetP) * travel));
    scrollToTarget(targetY, immediate ? { immediate: true } : { duration: 1.1 });
  }, []);

  // Single unified scroll + ambient rAF driver across all 6 Surabaya road-trip beats.
  useEffect(() => {
    const ride = rideRef.current;
    if (!ride) return;

    // Ensure off-screen billboards, finale CTAs & clickable house are inert immediately on mount before the first rAF tick.
    const decodeCleanups: (() => void)[] = [];
    for (let slot = 0; slot < billboardRefs.current.length; slot++) {
      const el = billboardRefs.current[slot];
      if (!el) continue;
      el.inert = true;
      // Pre-decode all 3 project billboard thumbnails at p = 0 so they never flash or pop in on Beats 3-5.
      if (slot >= 1) {
        const img = el.querySelector("img");
        if (img) {
          const predecode = () => {
            img.decode?.().catch(() => {});
          };
          if (img.complete) {
            predecode();
          } else {
            img.addEventListener("load", predecode, { once: true });
            decodeCleanups.push(() => img.removeEventListener("load", predecode));
          }
        }
      }
    }
    if (parkCtaRef.current) {
      parkCtaRef.current.inert = true;
    }
    if (parkHouseLinkRef.current) {
      parkHouseLinkRef.current.inert = true;
    }

    const hoverQuery = window.matchMedia("(hover: hover)");
    let pointerTarget = 0;
    let pointerCurrent = 0;

    const onPointerMove = (e: PointerEvent) => {
      if (!hoverQuery.matches || isReducedMotion()) return;
      const vw = window.innerWidth;
      if (vw <= 0) return;
      pointerTarget = clamp((e.clientX / vw) * 2 - 1, -1, 1);
    };
    const onPointerLeave = () => {
      pointerTarget = 0;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onPointerLeave, { passive: true });

    let cityPx = calcCityPx();
    let curScale = readScaleTier().scale;
    let navH = stageRef.current ? parseFloat(getComputedStyle(stageRef.current).top) || 48 : 48;
    const onResize = () => {
      cityPx = calcCityPx();
      curScale = readScaleTier().scale;
      navH = stageRef.current ? parseFloat(getComputedStyle(stageRef.current).top) || 48 : 48;
    };
    window.addEventListener("resize", onResize, { passive: true });

    let elapsed = 0;
    let ridePhase = 0;
    let driftCurrent = 0;
    let speedCurrent = 0;
    let yawCurrent = 0;
    let pitchCurrent = -0.4;
    let squashCurrent = UPRIGHT_SQUASH;
    let poseInitialized = false;
    let cloudTravel = 0;
    let farTravel = 0;
    let nearTravel = 0;
    let roadTravel = 0;
    let wheelSpin = 0;
    let lastP = 0;
    let lastParked = false;
    let lastEmptyShown = false;
    let reducedRendered = false;

    // Remember that the visitor already rode all the way home so coming back to / lands at the house.
    const END_KEY = "rv-ride-end";
    let hadEnd = false;
    try {
      hadEnd = sessionStorage.getItem(END_KEY) === "1" && !window.location.hash;
    } catch {}
    let endSaved = hadEnd;
    let armed = !hadEnd;
    const restoreTimers: ReturnType<typeof setTimeout>[] = [];
    if (hadEnd) {
      const restore = () => {
        if (window.scrollY < 8) jumpToProgress(1, true);
      };
      restoreTimers.push(setTimeout(restore, 0), setTimeout(restore, 120), setTimeout(restore, 320));
      restoreTimers.push(
        setTimeout(() => {
          armed = true;
        }, 600),
      );
    }

    const stopDrive = drive(
      ride,
      (_rawP, velocity, dt) => {
        const reduced = isReducedMotion();
        const rect = ride.getBoundingClientRect();
        const vh = window.innerHeight;
        const travel = Math.max(1, rect.height - (vh - navH));
        const p = clamp((navH - rect.top) / travel);
        const dp = Math.abs(p - lastP);
        lastP = p;

        try {
          if (p >= 0.97 && !endSaved) {
            sessionStorage.setItem(END_KEY, "1");
            endSaved = true;
          } else if (p < 0.85 && endSaved && armed) {
            sessionStorage.removeItem(END_KEY);
            endSaved = false;
          }
        } catch {}

        const frame = evaluateRoadtrip(p, reduced);

        if (!poseInitialized) {
          poseInitialized = true;
          speedCurrent = frame.speedFactor;
          yawCurrent = frame.aerox.yaw;
          pitchCurrent = frame.aerox.pitch;
          squashCurrent = frame.aerox.squash;
        }

        // Sync reduced-motion static pose flip once when entering/leaving Beat 6 parking.
        const nextParked = p >= 0.895;
        if (nextParked !== lastParked) {
          lastParked = nextParked;
          reducedRendered = false;
          setIsParked(nextParked);
        }

        // 1. Ambient & scroll-coupled road/skyline movement with exponential velocity & pose damping
        if (!reduced) {
          reducedRendered = false;
          elapsed += dt;

          const speedDamp = 1 - Math.exp(-5.0 * dt);
          speedCurrent += (frame.speedFactor - speedCurrent) * speedDamp;
          if (frame.speedFactor === 0 && speedCurrent < 0.004) {
            speedCurrent = 0;
          }

          const boost =
            1 +
            Math.min(2.2, Math.abs(velocity) * 0.025 + dp * 32) * (speedCurrent * speedCurrent);
          const move = speedCurrent * boost;

          cloudTravel = (cloudTravel + dt * (3 + 6 * move)) % (CLOUDS.w * cityPx);

          if (move > 0) {
            ridePhase += dt * clamp(speedCurrent, 0, 1.35);
            farTravel = (farTravel + dt * 26 * move) % (FAR.w * cityPx);
            nearTravel = (nearTravel + dt * 104 * move) % (SURABAYA_STREET.w * cityPx);
            roadTravel = (roadTravel + dt * 260 * move) % (DASH_W * cityPx);
            wheelSpin += dt * (SPOKES * 2.2) * move + dp * 36 * (speedCurrent * speedCurrent);
          }

          const poseDamp = 1 - Math.exp(-8.5 * dt);
          yawCurrent += (frame.aerox.yaw - yawCurrent) * poseDamp;
          pitchCurrent += (frame.aerox.pitch - pitchCurrent) * poseDamp;
          squashCurrent += (frame.aerox.squash - squashCurrent) * poseDamp;

          const damp = 1 - Math.exp(-7 * dt);
          pointerCurrent += (pointerTarget - pointerCurrent) * damp;

          // Subtle forward-backward cruising drift (damps smoothly to 0 when stopped or parked)
          const driftAmp = window.innerWidth >= 1024 ? 1 : 0.52;
          const cruiseWave =
            Math.sin(ridePhase * 0.85) * 18 + Math.sin(ridePhase * 0.37 + 1.1) * 9;
          const surgePx = Math.max(0, speedCurrent - 1) * 28;
          const driftTarget =
            (cruiseWave * clamp(speedCurrent) + surgePx) * driftAmp;
          driftCurrent += (driftTarget - driftCurrent) * (1 - Math.exp(-4.5 * dt));
        } else {
          speedCurrent = frame.speedFactor;
          yawCurrent = frame.aerox.yaw;
          pitchCurrent = frame.aerox.pitch;
          squashCurrent = frame.aerox.squash;
          pointerCurrent = 0;
          driftCurrent = 0;
        }

        const vw = window.innerWidth;
        const park = frame.park;
        const houseW =
          vw >= 1024 ? Math.min(vw * 0.38, 540) : vw >= 640 ? vw * 0.42 : vw * 0.36;
        const houseLeft = vw - houseW;

        let parkDriveX: number;
        let curParkScale = 1;
        let mobileGapRiderHouse = 8;

        if (vw >= 1024) {
          const desktopMaxDrive = houseLeft - (vw * 0.22 + 36 * curScale) - (18 * curScale + 24);
          const desktopTarget = Math.min(vw * 0.15, Math.max(vw * 0.1, desktopMaxDrive));
          parkDriveX = desktopTarget * park.parkDriveT;
        } else {
          const leftMargin = 6;
          const gapBikeRider = vw < 480 ? 6 : 12;
          mobileGapRiderHouse = vw < 480 ? 8 : 16;
          const availW = houseLeft - leftMargin - gapBikeRider - mobileGapRiderHouse;
          const targetParkScale = clamp(availW / (90 * curScale), 0.68, 1);
          curParkScale = 1 + (targetParkScale - 1) * park.parkDriveT;
          const desiredCenterX = Math.max(
            leftMargin + 36 * curScale * targetParkScale,
            houseLeft - mobileGapRiderHouse - gapBikeRider - 54 * curScale * targetParkScale,
          );
          parkDriveX = (desiredCenterX - vw * 0.5) * park.parkDriveT;
        }

        if (bikeDriftRef.current) {
          const scaleSuffix = curParkScale < 0.9995 ? ` scale(${curParkScale.toFixed(4)})` : "";
          bikeDriftRef.current.style.transform = `translate3d(${(driftCurrent + parkDriveX).toFixed(2)}px, 0, 0)${scaleSuffix}`;
        }

        // 2. Sky & Surabaya city parallax layers
        if (l0Ref.current) {
          const l0Y = reduced ? 0 : -2.5 * p;
          l0Ref.current.style.transform = `translate3d(0, ${l0Y.toFixed(3)}vh, 0)`;
        }
        if (cloudsPanRef.current) {
          cloudsPanRef.current.style.transform = reduced
            ? "translate3d(0px, 0, 0)"
            : `translate3d(${-cloudTravel.toFixed(2)}px, 0, 0)`;
        }
        if (orbRef.current) {
          const orbX = reduced ? 0 : -3.5 * p;
          const orbY = reduced ? 0 : -1.5 * p;
          orbRef.current.style.transform = `translate3d(${orbX.toFixed(3)}vw, ${orbY.toFixed(3)}vh, 0)`;
        }
        if (l1PanRef.current) {
          l1PanRef.current.style.transform = reduced
            ? "translate3d(0px, 0, 0)"
            : `translate3d(${-farTravel.toFixed(2)}px, 0, 0)`;
        }
        if (l2PanRef.current) {
          l2PanRef.current.style.transform = reduced
            ? "translate3d(0px, 0, 0)"
            : `translate3d(${-nearTravel.toFixed(2)}px, 0, 0)`;
        }
        if (roadPanRef.current) {
          roadPanRef.current.style.transform = reduced
            ? "translate3d(0px, 0, 0)"
            : `translate3d(${-roadTravel.toFixed(2)}px, 0, 0)`;
        }

        // 3. Beat 1 Tagline (L3)
        if (l3Ref.current) {
          l3Ref.current.style.opacity = frame.tagline.opacity.toFixed(4);
          l3Ref.current.style.transform = `translate3d(${frame.tagline.xPx.toFixed(2)}px, ${frame.tagline.yPx.toFixed(2)}px, 0)`;
          l3Ref.current.style.visibility = frame.tagline.active ? "visible" : "hidden";
        }

        // 4. Scroll cue: prominent CTA at p=0, fades out smoothly for p > 0.06
        if (cueRef.current) {
          const hidden = frame.scrollCueOpacity <= 0.04;
          cueRef.current.style.opacity = frame.scrollCueOpacity.toFixed(4);
          cueRef.current.style.pointerEvents = hidden ? "none" : "auto";
          cueRef.current.inert = hidden;
        }

        // 5. Roadside LED Billboards (4 stops), Monopole Columns (z-[33]), & Rider Speech Bubbles
        for (let i = 0; i < frame.billboards.length; i++) {
          const b = frame.billboards[i];
          const visible = b.opacity > 0.01;
          const boardTransform = `translate3d(${b.xVw.toFixed(3)}vw, 0, 0)`;
          const boardOpacity = b.opacity.toFixed(4);

          const boardEl = billboardRefs.current[i];
          if (boardEl) {
            boardEl.style.opacity = boardOpacity;
            boardEl.style.transform = boardTransform;
            boardEl.style.visibility = visible ? "visible" : "hidden";
            boardEl.style.pointerEvents = b.active ? "auto" : "none";
            boardEl.inert = !b.active;
            boardEl.setAttribute("aria-hidden", b.active ? "false" : "true");
          }

          const poleEl = billboardPoleRefs.current[i];
          if (poleEl) {
            poleEl.style.opacity = boardOpacity;
            poleEl.style.transform = boardTransform;
            poleEl.style.visibility = visible ? "visible" : "hidden";
          }

          const bubbleEl = bubbleRefs.current[i];
          if (bubbleEl) {
            const bVis = b.bubbleOpacity > 0.01;
            bubbleEl.style.opacity = b.bubbleOpacity.toFixed(4);
            bubbleEl.style.transform = `translate3d(0, ${b.bubbleYPx.toFixed(2)}px, 0)`;
            bubbleEl.style.visibility = bVis ? "visible" : "hidden";
            bubbleEl.setAttribute("aria-hidden", bVis ? "false" : "true");
          }
        }

        // 6. Beat 6 (06 PARK): Full-height PixelHouse + StreetLampPost (z-[45]), Headlamp Beam, Dismounted Rider + Bubble & 2 CTA Cards
        const bayVis = park.bayOpacity > 0.01;
        const bayTransform = `translate3d(${park.bayXVw.toFixed(3)}vw, 0, 0)`;
        const bayOpacity = park.bayOpacity.toFixed(4);

        if (parkSceneRef.current) {
          parkSceneRef.current.style.opacity = bayOpacity;
          parkSceneRef.current.style.transform = bayTransform;
          parkSceneRef.current.style.visibility = bayVis ? "visible" : "hidden";
        }
        if (parkLampRef.current) {
          parkLampRef.current.style.opacity = bayOpacity;
          parkLampRef.current.style.transform = bayTransform;
          parkLampRef.current.style.visibility = bayVis ? "visible" : "hidden";
        }
        if (parkHouseLinkRef.current) {
          parkHouseLinkRef.current.style.pointerEvents = park.ctaActive ? "auto" : "none";
          parkHouseLinkRef.current.inert = !park.ctaActive;
          parkHouseLinkRef.current.setAttribute("aria-hidden", park.ctaActive ? "false" : "true");
        }
        if (headlampRef.current) {
          const hlVis = park.headlampOpacity > 0.01;
          headlampRef.current.style.opacity = park.headlampOpacity.toFixed(4);
          headlampRef.current.style.visibility = hlVis ? "visible" : "hidden";
        }

        // Rider dismount from Aerox (dismountT > 0.05) -> seamless swap to aerox-empty & walk toward front door
        const dismountVisible = park.dismountT > 0.05;
        const showEmptyBike = dismountVisible && (emptySpriteRef.current?.isReady() ?? false);
        if (riderBikeWrapRef.current) {
          riderBikeWrapRef.current.style.opacity = showEmptyBike ? "0" : "1";
        }
        if (emptyBikeWrapRef.current) {
          emptyBikeWrapRef.current.style.opacity = showEmptyBike ? "1" : "0";
          emptyBikeWrapRef.current.style.visibility = showEmptyBike ? "visible" : "hidden";
        }
        if (showEmptyBike && !lastEmptyShown) {
          emptySpriteRef.current?.render({
            yaw: 0,
            roll: 0,
            pitch: 0,
            squash: UPRIGHT_SQUASH,
            lift: 1,
            bobPx: 0,
            wheelPhase: wheelSpin,
            parts: { wheel_f: { angleDeg: 0 } },
          });
        }
        lastEmptyShown = showEmptyBike;

        if (riderWrapRef.current) {
          if (dismountVisible) {
            const riderOpacity = reduced ? 1 : clamp(range(park.dismountT, 0.05, 0.16));
            let walkDist: number;
            if (vw >= 1024) {
              const seatX = vw * 0.22 + parkDriveX - 4 * curScale;
              const desiredStopX =
                houseLeft - Math.min(72, Math.max(42, (houseLeft - seatX) * 0.18));
              walkDist = Math.max(100, desiredStopX - seatX);
            } else {
              const s = Math.max(0.5, curParkScale);
              const bikeCenterX = vw * 0.5 + parkDriveX;
              const maxWalkToHouse = (houseLeft - mobileGapRiderHouse - bikeCenterX) / s - 5 * curScale;
              const minClearNose = 49 * curScale + (vw < 480 ? 6 : 12) / s;
              walkDist = Math.max(minClearNose, maxWalkToHouse);
            }

            const stepDownY = reduced
              ? 0
              : (1 - clamp(range(park.dismountT, 0.05, 0.22))) * (-4 * curScale);
            const isWalking = !reduced && park.dismountT > 0.15 && park.dismountT < 0.85;
            const walkBounceY = isWalking ? -curScale * 0.45 : 0;
            const walkX = park.dismountT * walkDist;

            riderWrapRef.current.style.opacity = riderOpacity.toFixed(4);
            riderWrapRef.current.style.visibility = "visible";
            riderWrapRef.current.style.transform = `translate3d(${walkX.toFixed(2)}px, ${(stepDownY + walkBounceY).toFixed(2)}px, 0)`;

            if (riderSvgRef.current) {
              if (isWalking) {
                const stepIdx = Math.floor(((park.dismountT - 0.15) / 0.7) * 6) % 2;
                riderSvgRef.current.dataset.pose = stepIdx === 0 ? "step-a" : "step-b";
              } else {
                riderSvgRef.current.dataset.pose = "stand";
              }
            }
          } else {
            riderWrapRef.current.style.opacity = "0";
            riderWrapRef.current.style.visibility = "hidden";
            riderWrapRef.current.style.transform = "translate3d(0px, 0px, 0)";
            if (riderSvgRef.current) {
              riderSvgRef.current.dataset.pose = "stand";
            }
          }
        }

        if (parkBubbleRef.current) {
          const pbVis = park.bubbleOpacity > 0.01 && dismountVisible;
          const bubbleInvScale =
            curParkScale < 0.9995 ? ` scale(${(1 / curParkScale).toFixed(4)})` : "";
          parkBubbleRef.current.style.opacity = pbVis ? park.bubbleOpacity.toFixed(4) : "0";
          parkBubbleRef.current.style.transform = `translate3d(0, ${park.bubbleYPx.toFixed(2)}px, 0)${bubbleInvScale}`;
          parkBubbleRef.current.style.visibility = pbVis ? "visible" : "hidden";
          parkBubbleRef.current.setAttribute("aria-hidden", pbVis ? "false" : "true");
        }
        if (parkCtaRef.current) {
          const ctaVis = park.ctaOpacity > 0.01;
          parkCtaRef.current.style.opacity = park.ctaOpacity.toFixed(4);
          parkCtaRef.current.style.transform = `translate3d(0, ${park.ctaYPx.toFixed(2)}px, 0)`;
          parkCtaRef.current.style.visibility = ctaVis ? "visible" : "hidden";
          parkCtaRef.current.style.pointerEvents = park.ctaActive ? "auto" : "none";
          parkCtaRef.current.inert = !park.ctaActive;
          parkCtaRef.current.setAttribute("aria-hidden", park.ctaActive ? "false" : "true");
        }

        // 7. Aerox 3D Pose & Exhaust (stays continuously on the road from p=0 to p=1)
        if (exhaustAnchorRef.current) {
          exhaustAnchorRef.current.style.opacity = frame.exhaustOpacity.toFixed(3);
        }

        if (!showEmptyBike && (!reduced || !reducedRendered)) {
          if (reduced) reducedRendered = true;
          const tiltYaw = !reduced && hoverQuery.matches && !nextParked ? pointerCurrent * 2.5 : 0;
          // Smoothly blended road vibration + soft engine idle hum, completely still when parked or reduced
          const rideBlend = clamp(speedCurrent);
          const idleAmp = frame.exhaustOpacity > 0.02 ? 0.35 * (1 - rideBlend) : 0;
          const bobPx = reduced
            ? 0
            : Math.sin(elapsed * 12) * (1.0 * rideBlend) + Math.sin(elapsed * 5.5) * idleAmp;

          spriteRef.current?.render({
            yaw: (reduced ? frame.aerox.yaw : yawCurrent) + tiltYaw,
            roll: frame.aerox.roll,
            pitch: reduced ? frame.aerox.pitch : pitchCurrent,
            squash: reduced ? frame.aerox.squash : squashCurrent,
            lift: 1,
            bobPx,
            wheelPhase: wheelSpin,
            parts: { wheel_f: { angleDeg: frame.aerox.steerDeg } },
          });
        }
      },
      { idle: true },
    );

    return () => {
      stopDrive();
      for (const t of restoreTimers) clearTimeout(t);
      for (const off of decodeCleanups) off();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [jumpToProgress]);

  return (
    <section
      ref={rideRef}
      id="ride"
      aria-label="Surabaya road-trip portfolio"
      className="hero relative isolate h-[560svh] lg:h-[620svh]"
    >
      {/* Single Continuous Sticky Viewport: Aerox + Surabaya skyline stay alive p = 0.00 -> 1.00 */}
      <div
        ref={stageRef}
        className="sticky top-12 h-[calc(100dvh-3rem)] overflow-hidden"
      >
        {/* L0 (z-10): Sky gradient, pixel clouds, pixel Sky Orb */}
        <div
          ref={l0Ref}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 will-change-transform"
        >
          <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_30%,var(--sky-glow))]" />
          <TiledStrip
            w={CLOUDS.w}
            h={CLOUDS.h}
            panRef={cloudsPanRef}
            className="top-[13svh] opacity-65 in-data-[theme=light]:opacity-85 lg:top-[16svh]"
          >
            <PixelCloudsTile />
          </TiledStrip>
          <svg
            ref={orbRef}
            className="absolute right-[10%] top-[3.5svh] w-[calc(10*var(--px))] will-change-transform lg:left-[10%] lg:right-auto lg:top-[4.5svh] lg:w-[calc(12*var(--px))]"
            viewBox="0 0 12 12"
            shapeRendering="crispEdges"
          >
            <path
              d="M4 0h4v1h2v1h1v2h1v4h-1v2h-1v1h-2v1h-4v-1h-2v-1h-1v-2h-1v-4h1v-2h1v-1h2z"
              style={{ fill: "var(--sky-orb)" }}
            />
          </svg>
        </div>

        {/* L1 (z-20): Far-city skyline Surabaya + Tugu Pahlawan */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20">
          <TiledStrip
            w={FAR.w}
            h={FAR.h}
            panRef={l1PanRef}
            className="bottom-[22svh] lg:bottom-[24svh]"
          >
            <Skyline tile={FAR} fill="var(--city-far)" />
            {/* Tugu Pahlawan */}
            <rect x={98} y={60} width={12} height={4} fill="var(--city-far)" />
            <rect x={100} y={56} width={8} height={4} fill="var(--city-far)" />
            <rect x={101} y={22} width={6} height={34} fill="var(--city-far)" />
            <rect x={102} y={10} width={4} height={12} fill="var(--city-far)" />
            <rect x={103} y={2} width={2} height={8} fill="var(--city-far)" />
          </TiledStrip>
        </div>

        {/* L2 (z-30): Surabaya roadside street (Minimarket, Warkop, Warteg) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
          <TiledStrip
            w={SURABAYA_STREET.w}
            h={SURABAYA_STREET.h}
            panRef={l2PanRef}
            className="bottom-[22svh] lg:bottom-[24svh]"
          >
            <SurabayaStreetTile />
          </TiledStrip>
        </div>

        {/* Beat 6 Pixel Street Lamp (z-[32]: planted strictly BEHIND L6a road curb beside the driveway turn-in) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[32]">
          <div
            ref={parkLampRef}
            className="pointer-events-none absolute inset-0 will-change-transform"
            style={{ opacity: 0, visibility: "hidden", transform: "translate3d(105vw, 0, 0)" }}
          >
            <div className="pointer-events-none absolute bottom-[22svh] left-[5vw] lg:bottom-[24svh] lg:left-[10vw]">
              <StreetLampPost className="h-[28svh] max-h-[210px] w-auto lg:h-[40svh] lg:max-h-[330px]" />
            </div>
          </div>
        </div>

        {/* Billboard Central Monopole Columns (z-[33]: planted behind L6a road curb, synced with z-[38] screens) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[33]">
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              ref={(el) => {
                billboardPoleRefs.current[slot] = el;
              }}
              className="absolute bottom-[22svh] left-4 right-4 top-[10svh] flex justify-center will-change-transform lg:bottom-[24svh] lg:left-auto lg:right-[5.5vw] lg:top-[12svh] lg:w-[min(520px,46vw)] 2xl:w-[min(600px,36vw)]"
              style={{ opacity: 0, visibility: "hidden", transform: "translate3d(105vw, 0, 0)" }}
            >
              <MonopoleColumn />
            </div>
          ))}
        </div>

        {/* L6a (z-[35]): Road surface, curb & dashed lane markings */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[35] h-[22svh] bg-[var(--road)] lg:h-[24svh]"
          style={{ borderTop: "calc(2 * var(--px)) solid var(--road-curb)" }}
        >
          <TiledStrip w={DASH_W} h={1} panRef={roadPanRef} className="top-[calc(3*var(--px))]">
            <rect width={14} height={1} fill="var(--road-line)" />
          </TiledStrip>
        </div>

        {/* Roadside LED Billboards Layer (z-[38]: elevated near Navbar, paired with z-[33] monopole columns) */}
        <div className="pointer-events-none absolute inset-0 z-[38]">
          {/* Billboard #1: Profile ("hi, i'm rel.") */}
          <div
            ref={(el) => {
              billboardRefs.current[0] = el;
            }}
            aria-hidden="true"
            className="pointer-events-none absolute left-4 right-4 top-[1svh] will-change-transform sm:top-[1.5svh] lg:left-auto lg:right-[5.5vw] lg:top-[2.5svh] lg:w-[min(520px,46vw)] 2xl:w-[min(600px,36vw)]"
            style={{ opacity: 0, visibility: "hidden", transform: "translate3d(105vw, 0, 0)" }}
          >
            <RoadsideBillboardFrame>
              <div className="p-3.5 sm:p-4 lg:p-6">
                <h2 className="text-[1.75rem] font-extrabold leading-[1.04] tracking-[-0.03em] text-foreground lg:text-[clamp(2.15rem,3.4vw,3.1rem)]">
                  hi, i&apos;m rel<span className="text-[#6A00FF]">.</span>
                </h2>
                <p className="mt-2.5 text-[0.8125rem] leading-[1.6] text-foreground/85 lg:mt-4 lg:text-[0.9375rem] lg:leading-[1.75]">
                  Yo, I&apos;m Rel or Rvyk, a student in Surabaya focused on web development. I enjoy
                  turning ideas into clean, intuitive interfaces and bringing projects to life
                  with thoughtful frontend development.
                </p>
                <div className="mt-3.5 lg:mt-6">
                  <Link
                    href="/about"
                    className="group inline-flex min-h-[40px] items-center gap-1.5 rounded-none border-2 border-[#6A00FF]/60 bg-[#6A00FF]/15 px-3.5 py-2 font-mono text-xs font-medium text-[#c89eff] transition-colors duration-150 hover:bg-[#6A00FF] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF] in-data-[theme=light]:border-[#6A00FF]/55 in-data-[theme=light]:bg-[#6A00FF]/10 in-data-[theme=light]:text-[#5400cc] in-data-[theme=light]:hover:bg-[#6A00FF] in-data-[theme=light]:hover:text-white lg:min-h-[44px] lg:text-sm"
                  >
                    more about me{" "}
                    <span
                      aria-hidden="true"
                      className="inline-block transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
                    >
                      →
                    </span>
                  </Link>
                </div>
              </div>
            </RoadsideBillboardFrame>
          </div>

          {/* Billboards #2, #3, #4: Top 3 Recent Projects */}
          {topProjects.map((item, idx) => {
            const slot = idx + 1;
            const isLast = idx === topProjects.length - 1;

            return (
              <div
                key={item.src}
                ref={(el) => {
                  billboardRefs.current[slot] = el;
                }}
                aria-hidden="true"
                className="pointer-events-none absolute left-4 right-4 top-[1svh] will-change-transform sm:top-[1.5svh] lg:left-auto lg:right-[5.5vw] lg:top-[2.5svh] lg:w-[min(520px,46vw)] 2xl:w-[min(600px,36vw)]"
                style={{ opacity: 0, visibility: "hidden", transform: "translate3d(105vw, 0, 0)" }}
              >
                <RoadsideBillboardFrame>
                  <div
                    className={`relative h-[clamp(86px,15dvh,124px)] max-h-[17svh] w-full overflow-hidden border-b-2 border-[#4a4270]/60 in-data-[theme=light]:border-[#5c5247]/40 sm:h-[144px] sm:max-h-none lg:h-[min(24svh,260px)] lg:max-h-none ${
                      item.src.includes("/nulis/") || item.title === "Nulis"
                        ? "bg-white"
                        : "bg-[#121022]"
                    }`}
                  >
                    <Image
                      src={item.src}
                      alt={item.alt ?? item.title ?? ""}
                      fill
                      preload
                      loading="eager"
                      decoding="sync"
                      sizes="(min-width: 1024px) 520px, calc(100vw - 32px)"
                      className="object-cover"
                      style={{ objectPosition: `${50 + (item.alignX ?? 0) * 50}% 50%` }}
                    />
                  </div>
                  <div className="p-3 sm:p-3.5 lg:p-4 xl:p-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <h2 className="text-lg font-extrabold tracking-tight text-foreground lg:text-2xl">
                        {item.title}
                      </h2>
                      <p className="font-mono text-[11px] tabular-nums text-foreground/60 lg:text-xs">
                        {item.subtitle}
                      </p>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-foreground/80 sm:mt-1.5 lg:mt-2.5 lg:line-clamp-3 lg:text-sm">
                      {item.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 sm:mt-3 lg:mt-4 lg:gap-2.5">
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-none border-2 border-[#6A00FF] bg-[#6A00FF] px-3.5 py-1.5 font-mono text-xs font-medium text-white transition-colors duration-150 hover:bg-[#5800d6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF] lg:min-h-[42px] lg:text-[0.8125rem]"
                      >
                        {item.linkLabel ?? "Visit live site"}{" "}
                        <span aria-hidden="true">↗</span>
                      </a>
                      {isLast && (
                        <Link
                          href="/work"
                          className="group inline-flex min-h-[38px] items-center gap-1.5 rounded-none border-2 border-foreground/25 bg-foreground/5 px-3.5 py-1.5 font-mono text-xs font-medium text-foreground transition-colors duration-150 hover:border-[#6A00FF] hover:text-[#b47cff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF] in-data-[theme=light]:hover:text-[#6A00FF] lg:min-h-[42px] lg:text-[0.8125rem]"
                        >
                          see all work{" "}
                          <span
                            aria-hidden="true"
                            className="inline-block transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
                          >
                            →
                          </span>
                        </Link>
                      )}
                    </div>
                  </div>
                </RoadsideBillboardFrame>
              </div>
            );
          })}
        </div>

        {/* L3 (z-40): Beat 1 Hero Tagline (appears 0.055-0.16, exits smoothly 0.16-0.205) */}
        <div
          ref={l3Ref}
          className="pointer-events-none absolute left-6 right-6 top-[5svh] z-40 will-change-transform lg:left-auto lg:right-[7.5vw] lg:top-[11vh] lg:max-w-[45vw]"
          style={{ opacity: 0, visibility: "hidden", transform: "translate3d(0, 24px, 0)" }}
        >
          <h1 className="isolate text-[clamp(2.4rem,11vw,4.1rem)] font-extrabold leading-[0.95] tracking-[-0.03em] lg:text-[clamp(2.75rem,6.8vw,6rem)]">
            <span className="block whitespace-nowrap text-[#6A00FF]">Make Your</span>
            <span className="relative mt-2 inline-block sm:mt-2.5">
              <span
                className="absolute inset-0 -z-10 rounded-sm bg-[#631DC4]"
                style={{ transform: "rotate(-3.5deg)" }}
                aria-hidden="true"
              />
              <span className="relative px-2.5 py-0.5 text-white sm:px-3 sm:py-1">Dream</span>
            </span>
            <span className="text-foreground">,</span>
            <span className="block pt-3 text-[clamp(1.45rem,5.8vw,2.2rem)] text-[#6A00FF] sm:pt-4 lg:text-[clamp(1.625rem,3.1vw,2.9rem)]">
              Out Of{" "}
              <span className="relative inline-block">
                Nothing.
                <span
                  className="absolute left-0 right-0 top-[52%] h-[2.5px] -translate-y-1/2 bg-foreground sm:h-[3px] lg:h-[max(3px,0.05em)]"
                  aria-hidden="true"
                />
              </span>
            </span>
          </h1>
        </div>

        {/* Beat 6 FrontYard (z-[44], fully covering L6a road beneath house & yard) + PixelHouse aligned to riderFloor */}
        <div className="pointer-events-none absolute inset-0 z-[44]">
          <div
            ref={parkSceneRef}
            className="pointer-events-none absolute inset-0 will-change-transform"
            style={{ opacity: 0, visibility: "hidden", transform: "translate3d(105vw, 0, 0)" }}
          >
            {/* Concrete front yard slab + driveway road turn-in apron + pixel greenery */}
            <FrontYard riderFloor={riderFloor} />

            {/* Clickable PixelHouse sitting flush on the right side of the gray concrete courtyard */}
            <div
              className="pointer-events-none absolute right-0 z-10 h-[30svh] w-[36vw] sm:h-[34svh] sm:w-[42vw] lg:h-[46svh] lg:w-[min(38vw,540px)]"
              style={{ bottom: riderFloor }}
            >
              <Link
                ref={parkHouseLinkRef}
                href="/about"
                aria-hidden="true"
                aria-label="Enter Rel's house to get to know about me more"
                title="Get to know about me more"
                className="group pointer-events-none block h-full w-full cursor-pointer rounded-none focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[#ffd166]"
              >
                <PixelHouse className="h-full w-full" />
              </Link>
            </div>
          </div>
        </div>

        {/* L4 (z-50): Aerox 3D (riding + empty swap) + Standing Rider + Forward Headlamp Beam + Exhaust + Speech Bubbles */}
        <div className="pointer-events-none absolute inset-0 z-50">
          <div className="absolute bottom-[9svh] left-1/2 -translate-x-1/2 lg:bottom-[11svh] lg:left-[22%]">
            <div
              ref={bikeDriftRef}
              className="relative will-change-transform"
              style={{
                width: `${AEROX_STAGE[0] * scale}px`,
                height: `${AEROX_STAGE[1] * scale}px`,
                transformOrigin: `50% calc(100% - ${15 * scale}px)`,
              }}
            >
              {/* Rider Speech Bubble stack for Beats 2-5: locked right above seated rider's helmet */}
              <div
                className="pointer-events-none absolute left-[51%] w-[min(296px,calc(100vw-32px))] -translate-x-1/2 lg:w-[300px]"
                style={{ bottom: `${69 * scale + 10}px` }}
              >
                {BILLBOARD_WINDOWS.map((win, idx) => (
                  <div
                    key={win.id}
                    ref={(el) => {
                      bubbleRefs.current[idx] = el;
                    }}
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 will-change-transform"
                    style={{
                      opacity: 0,
                      visibility: "hidden",
                      transform: "translate3d(0, 10px, 0)",
                    }}
                  >
                    <RiderBubble text={win.bubble} />
                  </div>
                ))}
              </div>

              {/* Dark-mode forward headlamp beam shining right toward the house door during Beat 6 */}
              <div
                ref={headlampRef}
                aria-hidden="true"
                className="pointer-events-none absolute in-data-[theme=light]:hidden"
                style={{
                  left: `${73 * scale}px`,
                  bottom: `${14 * scale}px`,
                  width: `${84 * scale}px`,
                  height: `${36 * scale}px`,
                  opacity: 0,
                  visibility: "hidden",
                }}
              >
                <div
                  className="h-full w-full"
                  style={{
                    clipPath: "polygon(0% 24%, 100% 0%, 100% 100%, 0% 44%)",
                    background:
                      "linear-gradient(90deg, rgba(255,253,240,0.48) 0%, rgba(226,238,255,0.22) 38%, rgba(255,209,102,0.08) 72%, rgba(0,0,0,0) 100%)",
                  }}
                />
                <div
                  className="absolute left-0 top-[28%] h-3 w-3 -translate-x-1/2 rounded-full blur-[4px]"
                  style={{ background: "rgba(255, 250, 224, 0.72)" }}
                />
              </div>

              {/* Exhaust sits behind the chassis canvas; origin tracks projected muffler coordinates */}
              <div
                ref={exhaustAnchorRef}
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-0"
                style={
                  {
                    "--aerox-scale": `${scale}px`,
                    transform: `translate3d(${Math.round(DEFAULT_MUFFLER_ART[0] * scale)}px, ${Math.round(DEFAULT_MUFFLER_ART[1] * scale)}px, 0)`,
                  } as CSSProperties
                }
              >
                <PixelFx name="exhaust" unit="var(--aerox-scale)" at={["0px", "0px"]} />
              </div>

              {/* Riding Aerox (with seated rider) */}
              <div ref={riderBikeWrapRef} className="relative">
                <SpriteStackCanvas
                  ref={spriteRef}
                  src="/sprites/aerox?v=4"
                  scale={scale}
                  pose={INITIAL_POSE}
                  reducedPose={isParked ? REDUCED_PARK_POSE : REDUCED_POSE}
                  stageSize={AEROX_STAGE}
                  origin={AEROX_ORIGIN}
                  shadow
                  outline
                  emissive
                  aria-hidden
                  onAttachments={syncMuffler}
                  fallback={<FallbackScooter scale={scale} />}
                />
              </div>

              {/* Parked empty Aerox (exact same bounds/origin/scale; swapped seamlessly when dismountT > 0.05) */}
              <div
                ref={emptyBikeWrapRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{ opacity: 0, visibility: "hidden" }}
              >
                <SpriteStackCanvas
                  ref={emptySpriteRef}
                  src="/sprites/aerox-empty?v=4"
                  scale={scale}
                  pose={REDUCED_PARK_POSE}
                  reducedPose={REDUCED_PARK_POSE}
                  stageSize={AEROX_STAGE}
                  origin={AEROX_ORIGIN}
                  shadow
                  outline
                  emissive
                  aria-hidden
                  onReady={() => refreshScroll()}
                />
              </div>

              {/* Standing pixel rider who dismounts from Aerox and walks right toward the house door + floating park speech bubble */}
              <div
                ref={riderWrapRef}
                className="pointer-events-none absolute will-change-transform"
                style={{
                  left: `${32 * scale}px`,
                  bottom: `${15 * scale}px`,
                  opacity: 0,
                  visibility: "hidden",
                }}
              >
                {/* Beat 6 parked speech bubble floating directly above standing rider's helmet */}
                <div
                  className="pointer-events-none absolute left-1/2 w-[min(248px,calc(100vw-32px))] -translate-x-1/2 lg:w-[296px]"
                  style={{ bottom: "calc(100% + 10px)" }}
                >
                  <div
                    ref={parkBubbleRef}
                    aria-hidden="true"
                    className="origin-bottom will-change-transform"
                    style={{
                      opacity: 0,
                      visibility: "hidden",
                      transform: "translate3d(0, 10px, 0)",
                    }}
                  >
                    <RiderBubble text={PARK_BUBBLE} />
                  </div>
                </div>
                <PixelRiderStanding svgRef={riderSvgRef} scale={scale} />
              </div>
            </div>
          </div>
        </div>

        {/* Beat 6 (06 PARK) Interactive 2-Card Finale CTAs (z-[52]: desktop top-left, mobile top, clear of house & rider) */}
        <div className="pointer-events-none absolute inset-0 z-[52]">
          <div
            ref={parkCtaRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-[max(3.5rem,9svh)] will-change-transform lg:left-[5vw] lg:right-auto lg:top-[4svh] lg:w-[min(440px,42vw)]"
            style={{ opacity: 0, visibility: "hidden", transform: "translate3d(0, 18px, 0)" }}
          >
            <div className="grid gap-2 lg:gap-3">
              <Link
                href="/work"
                className="group relative flex min-h-[60px] flex-col justify-center rounded-none border-4 border-[#4a4270] bg-[#0b0a15]/96 px-3 py-2.5 shadow-[5px_5px_0_rgba(4,3,10,0.75)] transition-[transform,border-color,background-color,box-shadow] duration-150 hover:-translate-y-0.5 hover:border-[#6A00FF] hover:bg-[#141129]/97 hover:shadow-[5px_5px_0_#6A00FF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF] motion-reduce:transition-none in-data-[theme=light]:border-[#5c5247] in-data-[theme=light]:bg-[#fbf6ec]/97 in-data-[theme=light]:shadow-[5px_5px_0_rgba(26,18,8,0.22)] in-data-[theme=light]:hover:border-[#6A00FF] in-data-[theme=light]:hover:bg-white in-data-[theme=light]:hover:shadow-[5px_5px_0_#6A00FF] lg:min-h-[84px] lg:px-5 lg:py-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[0.9375rem] font-extrabold tracking-tight text-foreground lg:text-xl">
                    Look for my other work{" "}
                    <span
                      aria-hidden="true"
                      className="inline-block text-[#b47cff] transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none in-data-[theme=light]:text-[#6A00FF]"
                    >
                      →
                    </span>
                  </span>
                  <span className="shrink-0 rounded-none border-2 border-[#6A00FF]/55 bg-[#6A00FF]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#c89eff] in-data-[theme=light]:text-[#5400cc]">
                    /work
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-snug text-foreground/75 lg:mt-1 lg:text-sm">
                  Browse all projects in the interactive gallery
                </p>
              </Link>

              <Link
                href="/about"
                className="group relative flex min-h-[60px] flex-col justify-center rounded-none border-4 border-[#4a4270] bg-[#0b0a15]/96 px-3 py-2.5 shadow-[5px_5px_0_rgba(4,3,10,0.75)] transition-[transform,border-color,background-color,box-shadow] duration-150 hover:-translate-y-0.5 hover:border-[#6A00FF] hover:bg-[#141129]/97 hover:shadow-[5px_5px_0_#6A00FF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF] motion-reduce:transition-none in-data-[theme=light]:border-[#5c5247] in-data-[theme=light]:bg-[#fbf6ec]/97 in-data-[theme=light]:shadow-[5px_5px_0_rgba(26,18,8,0.22)] in-data-[theme=light]:hover:border-[#6A00FF] in-data-[theme=light]:hover:bg-white in-data-[theme=light]:hover:shadow-[5px_5px_0_#6A00FF] lg:min-h-[84px] lg:px-5 lg:py-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[0.9375rem] font-extrabold tracking-tight text-foreground lg:text-xl">
                    Get to know about me{" "}
                    <span
                      aria-hidden="true"
                      className="inline-block text-[#b47cff] transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none in-data-[theme=light]:text-[#6A00FF]"
                    >
                      →
                    </span>
                  </span>
                  <span className="shrink-0 rounded-none border-2 border-foreground/25 bg-foreground/5 px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground/75">
                    /about
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-snug text-foreground/75 lg:mt-1 lg:text-sm">
                  Web development, tools, and the ideas behind what I build
                </p>
              </Link>
            </div>
          </div>
        </div>

        {/* Prominent Pixel Scroll CTA at p = 0 (z-55), fades smoothly for p > 0.06 */}
        <div className="pointer-events-none absolute inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[55] flex justify-center lg:bottom-7">
          <div ref={cueRef} className="pointer-events-auto">
            <button
              type="button"
              onClick={() => jumpToProgress(ROADTRIP_STOPS[0].targetP)}
              aria-label="Scroll to ride"
              className="group inline-flex min-h-[46px] cursor-pointer items-center gap-2.5 rounded-none border-2 border-[#d4b3ff] bg-[#6A00FF] px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.14em] text-white shadow-[4px_4px_0_#140b29] transition-[transform,background-color,box-shadow] duration-150 hover:-translate-y-0.5 hover:bg-[#7b1cff] hover:shadow-[5px_5px_0_#140b29] active:translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4b3ff] motion-reduce:transition-none in-data-[theme=light]:border-[#1a1208] in-data-[theme=light]:shadow-[4px_4px_0_#1a1208] in-data-[theme=light]:hover:shadow-[5px_5px_0_#1a1208] in-data-[theme=light]:focus-visible:outline-[#1a1208] lg:min-h-[50px] lg:px-6 lg:text-sm"
            >
              <span>Scroll to ride</span>
              <svg
                className="hero-cue h-4 w-4 shrink-0 motion-reduce:animate-none"
                viewBox="0 0 7 6"
                shapeRendering="crispEdges"
                aria-hidden="true"
              >
                <path
                  d="M3 0h1v3h1v-1h1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h1v1h1z"
                  fill="currentColor"
                />
              </svg>
            </button>
          </div>
        </div>

        {/* Overhead utility cables (z-60) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-60">
          <svg
            className="absolute inset-x-0 top-0 h-[3.5vh] w-full"
            viewBox="0 0 1000 35"
            preserveAspectRatio="none"
          >
            <path
              d="M0 4 Q 500 28 1000 4"
              fill="none"
              stroke="var(--road-curb)"
              strokeWidth="1.5"
              opacity="0.55"
            />
            <path
              d="M0 10 Q 500 32 1000 8"
              fill="none"
              stroke="var(--city-near)"
              strokeWidth="1"
              opacity="0.45"
            />
          </svg>
        </div>
      </div>
    </section>
  );
}
