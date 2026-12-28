"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  applyOutlines,
  composeHierarchy,
  createStage,
  drawDecalInverse,
  drawEmissive,
  drawProjectedShadow,
  drawVolumeInverse,
  loadRig,
  makeLight,
  mul3,
  mulVec3,
  packRgba,
  projectPoint,
  rigCameraMatrix,
  type DecodedRig,
  type PartState,
  type ProjectedPoint,
  type Stage,
  type Volume,
} from "@/lib/sprite-stack";

export interface SpriteStackPose {
  /** Yaw in degrees (rotation around vertical Z axis). */
  yaw: number;
  /** Pitch in degrees (nose/face tilt). Default `0`. */
  pitch?: number;
  /** Roll in degrees (side-to-side bank). Default `0`. */
  roll?: number;
  /** Camera vertical squash (`0.2`–`1.0`). Default `0.75`. */
  squash?: number;
  /** Vertical slice spacing. Default `1`. */
  lift?: number;
  /** Continuous vertical bob offset in display pixels (snapped once at final blit). */
  bobPx?: number;
  /** Continuous horizontal offset in display pixels (snapped once at final blit). */
  offsetPx?: number;
  /** Per-part articulation overrides (e.g. `{ wheel_f: { angleDeg: 6 } }`). */
  parts?: Record<string, PartState>;
  /** Floating-point wheel spin phase (wraps modulo `wheelPhases[part].length`). */
  wheelPhase?: number;
  /** Active expression decal key from `rig.expressions.files` (e.g. `"open" | "closed" | "hover" | "active"`). */
  activeDecal?: string;
}

export interface SpriteStackCanvasHandle {
  /** Render a new pose imperatively with zero React state updates. Returns projected attachment coordinates in display px. */
  render(pose: SpriteStackPose): Record<string, ProjectedPoint> | null;
  /** Latest projected display-pixel coordinate for a named attachment in `rig.attachments`. */
  projectAttachment(name: string): ProjectedPoint | null;
  /** Current integer display scale. */
  getScale(): number;
  /** Whether the rig atlas is decoded and ready to draw. */
  isReady(): boolean;
}

export interface SpriteStackCanvasProps {
  /** Base URL folder containing `rig.json` and PNG strips/atlases (e.g. `"/sprites/aerox"`). */
  src: string;
  /** Integer art-pixel to display-pixel scale factor. */
  scale: number;
  /** Initial / declarative pose (re-renders when values change). */
  pose?: SpriteStackPose;
  /** Static 3/4 pose locked when `prefers-reduced-motion: reduce` is active. */
  reducedPose?: SpriteStackPose;
  /** Convenience prop for active expression/decal key (overrides `pose.activeDecal`). */
  activeDecal?: string;
  /** Optional explicit 1x art-pixel stage dimensions `[width, height]`. Auto-computed from `rig.bounds` if omitted. */
  stageSize?: readonly [number, number];
  /** Optional explicit 1x art-pixel ground anchor `[originX, originY]`. Auto-computed if omitted. */
  origin?: readonly [number, number];
  /** Show Bayer 4x4 projected ground shadow (`(+2, +3)` art px). Default `true`. */
  shadow?: boolean;
  /** Show single post-stack 1px outer outline + part creases. Default `true`. */
  outline?: boolean;
  /** Optional theme-aware RGB outer outline override (defaults to `--bike-line`). */
  outlineColors?: {
    dark: readonly [number, number, number];
    light: readonly [number, number, number];
  };
  /** Enable dark-mode emissive glow from `atlas_emissive.png`. Default `true`. */
  emissive?: boolean;
  /** Optional accessible label; if omitted, canvas is `aria-hidden`. */
  alt?: string;
  /** Callback fired after load and render with projected attachment display coordinates. */
  onAttachments?: (points: Record<string, ProjectedPoint>) => void;
  /** Callback fired once the rig finishes decoding and paints its first frame. */
  onReady?: () => void;
  /** Fallback rendered while the rig PNGs are loading (or if loading fails). */
  fallback?: ReactNode;
  className?: string;
  style?: CSSProperties;
  "aria-hidden"?: boolean;
}

const DEFAULT_POSE: SpriteStackPose = { yaw: 18, pitch: 0, roll: 0, squash: 0.75, lift: 1 };
const DEFAULT_REDUCED_POSE: SpriteStackPose = { yaw: 18, pitch: 0, roll: 0, squash: 0.75, lift: 1 };

function computeStageMetrics(
  rig: DecodedRig,
  stageSize?: readonly [number, number],
  origin?: readonly [number, number],
) {
  const { w, l, h } = rig.meta.bounds;
  const diag = Math.ceil(Math.hypot(w, l));
  const aw = stageSize ? Math.max(8, Math.round(stageSize[0])) : diag + 14;
  const ah = stageSize ? Math.max(8, Math.round(stageSize[1])) : Math.ceil(h + diag * 0.85) + 14;
  const originX = origin ? origin[0] : Math.round(aw * 0.5);
  const originY = origin ? origin[1] : Math.round(ah - diag * 0.4 - 6);
  return { aw, ah, originX, originY };
}

function readIsDarkTheme(): boolean {
  if (typeof document === "undefined") return true;
  return document.documentElement.dataset.theme !== "light";
}

function readReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const SpriteStackCanvas = forwardRef<SpriteStackCanvasHandle, SpriteStackCanvasProps>(
  function SpriteStackCanvas(
    {
      src,
      scale,
      pose = DEFAULT_POSE,
      reducedPose = DEFAULT_REDUCED_POSE,
      activeDecal,
      stageSize,
      origin,
      shadow = true,
      outline = true,
      outlineColors,
      emissive = true,
      alt,
      onAttachments,
      onReady,
      fallback,
      className,
      style,
      "aria-hidden": ariaHidden,
    },
    ref,
  ) {
    const intScale = Math.max(1, Math.round(scale));
    const [ready, setReady] = useState(false);

    const wrapRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const rigRef = useRef<DecodedRig | null>(null);
    const stageRef = useRef<Stage | null>(null);
    const bufCvRef = useRef<HTMLCanvasElement | null>(null);
    const bufCtxRef = useRef<CanvasRenderingContext2D | null>(null);
    const bufImgRef = useRef<ImageData | null>(null);
    const buf32Ref = useRef<Uint32Array | null>(null);

    const visibleRef = useRef(true);
    const isDarkRef = useRef(true);
    const reducedMotionRef = useRef(false);
    const latestPoseRef = useRef<SpriteStackPose>(pose);
    const lastAttachmentsRef = useRef<Record<string, ProjectedPoint> | null>(null);

    const optsRef = useRef({
      intScale,
      reducedPose,
      activeDecal,
      stageSize,
      origin,
      shadow,
      outline,
      outlineColors,
      emissive,
      onAttachments,
      onReady,
    });
    useEffect(() => {
      optsRef.current = {
        intScale,
        reducedPose,
        activeDecal,
        stageSize,
        origin,
        shadow,
        outline,
        outlineColors,
        emissive,
        onAttachments,
        onReady,
      };
    }, [intScale, reducedPose, activeDecal, stageSize, origin, shadow, outline, outlineColors, emissive, onAttachments, onReady]);

    const drawPose = useCallback((inputPose: SpriteStackPose, force = false): Record<string, ProjectedPoint> | null => {
      latestPoseRef.current = inputPose;
      const rig = rigRef.current;
      const canvas = canvasRef.current;
      if (!rig || !canvas) return null;
      if (!force && !visibleRef.current) return lastAttachmentsRef.current;

      const {
        intScale: curScale,
        reducedPose: curReduced,
        activeDecal: decalProp,
        stageSize: curStageSize,
        origin: curOrigin,
        shadow: drawShadow,
        outline: drawOutline,
        outlineColors: curOutlineColors,
        emissive: drawEmi,
        onAttachments: emitAttachments,
      } = optsRef.current;

      const { aw, ah, originX, originY } = computeStageMetrics(rig, curStageSize, curOrigin);

      if (!stageRef.current || stageRef.current.aw !== aw || stageRef.current.ah !== ah) {
        stageRef.current = createStage(aw, ah);
        const off = document.createElement("canvas");
        off.width = aw;
        off.height = ah;
        const offCtx = off.getContext("2d");
        if (!offCtx) return null;
        const img = offCtx.createImageData(aw, ah);
        bufCvRef.current = off;
        bufCtxRef.current = offCtx;
        bufImgRef.current = img;
        buf32Ref.current = new Uint32Array(img.data.buffer);
      }

      const stage = stageRef.current;
      const bufCv = bufCvRef.current!;
      const bufCtx = bufCtxRef.current!;
      const bufImg = bufImgRef.current!;
      const buf32View = buf32Ref.current!;

      const outW = aw * curScale;
      const outH = ah * curScale;
      if (canvas.width !== outW || canvas.height !== outH) {
        canvas.width = outW;
        canvas.height = outH;
      }

      const reduced = reducedMotionRef.current;
      const activePose = reduced ? curReduced : inputPose;
      const yaw = activePose.yaw;
      const pitch = activePose.pitch ?? 0;
      const roll = activePose.roll ?? 0;
      const squash = activePose.squash ?? 0.75;
      const lift = activePose.lift ?? 1;
      const blitX = reduced ? 0 : Math.round(activePose.offsetPx ?? 0);
      const blitY = reduced ? 0 : Math.round(activePose.bobPx ?? 0);
      const wheelPhase = reduced ? 0 : (activePose.wheelPhase ?? 0);
      const partStates = activePose.parts ?? {};
      const exprKey = decalProp ?? inputPose.activeDecal;

      const isDark = isDarkRef.current;
      const light = makeLight(
        isDark ? [-0.48, -0.35, 0.8] : [-0.52, -0.4, 0.75],
        squash,
        {
          ambient: isDark ? 0.92 : 1.0,
          emissiveBoost: isDark ? 1.24 : 1.06,
        },
      );

      const Rcam = rigCameraMatrix(yaw, pitch, roll, rig.meta.facing ?? "+y");
      const xforms = composeHierarchy(rig.meta.parts, partStates, rig.meta.center);

      stage.clear(0);

      const instances: Array<{
        vol: Volume;
        M: ReturnType<typeof mul3>;
        bx: number;
        by: number;
        bz: number;
        partId: number;
      }> = [];

      for (let i = 0; i < rig.meta.parts.length; i++) {
        const partMeta = rig.meta.parts[i];
        const xf = xforms.get(partMeta.name);
        if (!xf || !xf.visible) continue;

        let vol: Volume | undefined = rig.parts[partMeta.name];
        const phases = rig.wheelPhases[partMeta.name];
        if (phases && phases.length > 0) {
          const idx = ((Math.floor(wheelPhase) % phases.length) + phases.length) % phases.length;
          vol = phases[idx];
        }
        if (!vol) continue;

        const M = mul3(Rcam, xf.R);
        const [bx, by, bz] = mulVec3(Rcam, xf.base[0], xf.base[1], xf.base[2]);
        instances.push({ vol, M, bx, by, bz, partId: i + 1 });
      }

      if (drawShadow) {
        drawProjectedShadow(stage, instances, {
          originX,
          originY,
          squash,
          offsetX: 2,
          offsetY: 3,
          dither: true,
          nearCol: isDark ? packRgba(6, 5, 16, 175) : packRgba(26, 20, 14, 105),
          farCol: isDark ? packRgba(6, 5, 16, 100) : packRgba(26, 20, 14, 58),
        });
      }

      for (let i = 0; i < instances.length; i++) {
        const inst = instances[i];
        drawVolumeInverse(stage, inst.vol, inst, {
          originX,
          originY,
          squash,
          lift,
          light,
        });
      }

      // Inverse-mapped surface decals / expressions sharing zBuf
      if (exprKey && rig.expressions[exprKey]) {
        drawDecalInverse(stage, rig.expressions[exprKey], {
          Rcam,
          center: rig.meta.center,
          originX,
          originY,
          squash,
          lift,
          light,
          xforms,
          partId: rig.meta.parts.length + 1,
        });
      } else if (rig.decals.length > 0) {
        for (let di = 0; di < rig.decals.length; di++) {
          drawDecalInverse(stage, rig.decals[di], {
            Rcam,
            center: rig.meta.center,
            originX,
            originY,
            squash,
            lift,
            light,
            xforms,
            partId: rig.meta.parts.length + di + 1,
          });
        }
      }

      if (drawOutline) {
        const outlineRgb = isDark
          ? (curOutlineColors?.dark ?? [103, 92, 163])
          : (curOutlineColors?.light ?? [11, 10, 18]);
        applyOutlines(stage, {
          // Defaults to `--bike-line` so dark volumes separate crisply on dark mode and cream light mode.
          outlineCol: packRgba(outlineRgb[0], outlineRgb[1], outlineRgb[2]),
          creaseCol: isDark ? packRgba(26, 22, 46) : packRgba(26, 20, 32),
        });
      }

      if (drawEmi && isDark) {
        drawEmissive(stage, { radius: 3, strength: 1 });
      }

      buf32View.set(stage.buf32);
      bufCtx.putImageData(bufImg, 0, 0);

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, outW, outH);
        ctx.drawImage(bufCv, 0, 0, aw, ah, blitX, blitY, outW, outH);
      }

      let projected: Record<string, ProjectedPoint> | null = null;
      if (rig.meta.attachments) {
        projected = {};
        for (const [name, att] of Object.entries(rig.meta.attachments)) {
          projected[name] = projectPoint(att.local, {
            center: rig.meta.center,
            Rcam,
            originX,
            originY,
            squash,
            lift,
            scale: curScale,
            blitX,
            blitY,
            partTransform: xforms.get(att.part) ?? null,
          });
        }
        lastAttachmentsRef.current = projected;
        emitAttachments?.(projected);
      }

      return projected;
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        render: (nextPose) => drawPose(nextPose),
        projectAttachment: (name) => lastAttachmentsRef.current?.[name] ?? null,
        getScale: () => optsRef.current.intScale,
        isReady: () => rigRef.current !== null,
      }),
      [drawPose],
    );

    // Load rig assets once per `src`
    useEffect(() => {
      let cancelled = false;
      isDarkRef.current = readIsDarkTheme();
      reducedMotionRef.current = readReducedMotion();

      loadRig(src)
        .then((rig) => {
          if (cancelled) return;
          rigRef.current = rig;
          drawPose(latestPoseRef.current, true);
          setReady(true);
          optsRef.current.onReady?.();
        })
        .catch(() => {
          // Keep fallback visible if rig decoding fails.
        });

      return () => {
        cancelled = true;
      };
    }, [src, drawPose]);

    // Pause rasterizing off-screen, watch live theme toggles, and watch reduced-motion changes
    useEffect(() => {
      const target = wrapRef.current;
      let io: IntersectionObserver | null = null;
      if (target && typeof IntersectionObserver !== "undefined") {
        io = new IntersectionObserver(
          ([entry]) => {
            const wasVisible = visibleRef.current;
            visibleRef.current = entry.isIntersecting;
            if (!wasVisible && entry.isIntersecting && rigRef.current) {
              drawPose(latestPoseRef.current, true);
            }
          },
          { rootMargin: "120px 0px" },
        );
        io.observe(target);
      }

      const mo = new MutationObserver(() => {
        const nextDark = readIsDarkTheme();
        if (nextDark !== isDarkRef.current) {
          isDarkRef.current = nextDark;
          if (rigRef.current) drawPose(latestPoseRef.current, true);
        }
      });
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });

      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      const onMotion = () => {
        reducedMotionRef.current = mq.matches;
        if (rigRef.current) drawPose(latestPoseRef.current, true);
      };
      mq.addEventListener("change", onMotion);

      return () => {
        io?.disconnect();
        mo.disconnect();
        mq.removeEventListener("change", onMotion);
      };
    }, [drawPose]);

    // Re-draw when declarative props change (used by T5 Mascot & scale breakpoint changes)
    const stageW = stageSize?.[0];
    const stageH = stageSize?.[1];
    const originX = origin?.[0];
    const originY = origin?.[1];
    const prevPosePropRef = useRef(pose);
    useEffect(() => {
      if (prevPosePropRef.current !== pose) {
        prevPosePropRef.current = pose;
        latestPoseRef.current = pose;
      }
      if (rigRef.current) {
        drawPose(latestPoseRef.current, true);
      }
    }, [
      pose,
      intScale,
      activeDecal,
      stageW,
      stageH,
      originX,
      originY,
      shadow,
      outline,
      outlineColors,
      emissive,
      drawPose,
    ]);

    const boxStyle: CSSProperties = {
      ...(stageSize ? { width: stageSize[0] * intScale, height: stageSize[1] * intScale } : {}),
      ...style,
    };

    const isHidden = ariaHidden ?? !alt;

    return (
      <div ref={wrapRef} className={`relative select-none ${className ?? ""}`} style={boxStyle}>
        {!ready && fallback && (
          <div className="pointer-events-none absolute inset-0 flex items-end justify-center">
            {fallback}
          </div>
        )}
        <canvas
          ref={canvasRef}
          role={alt && !isHidden ? "img" : undefined}
          aria-label={alt && !isHidden ? alt : undefined}
          aria-hidden={isHidden ? true : undefined}
          className="block transition-opacity duration-300 ease-out [image-rendering:pixelated] motion-reduce:transition-none"
          style={{
            width: stageSize ? stageSize[0] * intScale : undefined,
            height: stageSize ? stageSize[1] * intScale : undefined,
            opacity: ready ? 1 : 0,
          }}
        />
      </div>
    );
  },
);

export default SpriteStackCanvas;
