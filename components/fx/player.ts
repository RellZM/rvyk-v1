// Plays one pixelfx effect on a canvas sized in art pixels (CSS scales it up).
// Framework-free so `node fx.check.mjs` can run it directly. Hidden tabs need nothing: the browser stops rAF.
import { createFrame, clearFrame, createFx, composite, hex, WHITE } from "./pixelfx/core/index.js";

type Mod = Parameters<typeof createFx>[0] & { meta: { size: number[]; origin: number[] } };

/** Effect options per site theme. `white` replaces pure white, which vanishes on the cream background. */
export type Themes = Record<"dark" | "light", { palette?: string[]; light?: number; white?: string }>;

const STEP = 1000 / 30;

/** Returns the cleanup. `onDone` fires once, for one-shot effects only. */
export function playFx(canvas: HTMLCanvasElement, mod: Mod, themes: Themes, onDone?: () => void) {
  const [w, h] = mod.meta.size;
  const [x, y] = mod.meta.origin;
  const ctx = canvas.getContext("2d")!;
  const frame = createFrame(w, h);
  const image = new ImageData(w, h);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let fx: ReturnType<typeof createFx> | undefined;
  let theme: keyof Themes | undefined;
  let visible = false;
  let raf = 0;
  let last = 0;

  function tick(now: number) {
    raf = requestAnimationFrame(tick);
    if (last && now - last < STEP - 1) return;
    const dt = last ? Math.min((now - last) / 1000, 0.1) : STEP / 1000;
    last = now;

    const current = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    if (!fx || current !== theme) {
      theme = current;
      fx = createFx(mod, { ...themes[theme], x, y });
    }
    fx.update(dt);
    if (fx.done()) {
      cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, w, h);
      onDone?.();
      return;
    }
    clearFrame(frame);
    fx.draw(frame);
    const swap = themes[current].white;
    if (swap) {
      const to = hex(swap);
      for (let i = 0; i < frame.color.length; i++) if (frame.color[i] === WHITE >>> 0) frame.color[i] = to;
    }
    composite(frame, image.data);
    ctx.putImageData(image, 0, 0);
  }

  function sync() {
    cancelAnimationFrame(raf);
    last = 0;
    if (motion.matches) ctx.clearRect(0, 0, w, h);
    else if (visible) raf = requestAnimationFrame(tick);
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  observer.observe(canvas);
  motion.addEventListener("change", sync);

  return () => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    motion.removeEventListener("change", sync);
  };
}
