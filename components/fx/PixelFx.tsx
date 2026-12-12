"use client";

import { useEffect, useRef } from "react";
import * as exhaust from "@/components/fx/exhaust";
import * as burst from "@/components/fx/pixelfx/fx/pickups/collect-burst";
import { playFx, type Themes } from "@/components/fx/player";

// Effects are picked by name so server components can render this.
const EFFECTS = {
  exhaust: {
    mod: exhaust,
    themes: {
      dark: { palette: ["#4a4366", "#7a719c", "#b3accd"] },
      light: { palette: ["#6d6272", "#968b98", "#c4b9c0"], light: 0.5 },
    },
  },
  burst: {
    mod: burst,
    themes: {
      dark: { palette: ["#140a26", "#2b1252", "#481c88", "#6a00ff", "#8a3cff", "#b47cff", "#ddc4ff", "#ffffff"] },
      // additive glow and white both vanish on cream
      light: { palette: ["#140a26", "#2b1252", "#2b1252", "#3a0a8c", "#4b06b0", "#6a00ff", "#8a3cff", "#b47cff"], light: 0, white: "#6a00ff" },
    },
  },
} satisfies Record<string, { mod: object; themes: Themes }>;

type Props = {
  name: keyof typeof EFFECTS;
  /** CSS length of one art pixel. */
  unit: string;
  /** CSS position, inside the nearest positioned parent, of the effect's origin. */
  at: [left: string, top: string];
  /** One-shot effects only; keep it stable or the effect restarts. */
  onDone?: () => void;
};

export default function PixelFx({ name, unit, at, onDone }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { mod, themes } = EFFECTS[name];
  const [w, h] = mod.meta.size;
  const [x, y] = mod.meta.origin;

  useEffect(() => playFx(ref.current!, mod, themes, onDone), [mod, themes, onDone]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      width={w}
      height={h}
      className="pointer-events-none absolute max-w-none [image-rendering:pixelated]"
      style={{
        width: `calc(${w} * ${unit})`,
        height: `calc(${h} * ${unit})`,
        left: `calc(${at[0]} - ${x} * ${unit})`,
        top: `calc(${at[1]} - ${y} * ${unit})`,
      }}
    />
  );
}
