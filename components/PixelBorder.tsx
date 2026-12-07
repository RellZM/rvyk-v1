// Pixel-art building edge down one side of the landing content, same palette as the hero skyline.
const W = 24;
const TILE_H = 48;
// shortcut: 40 tiles cover about 2500px of content, raise it if the landing page grows past that.
const COPIES = 40;
// [y, height, width] of each block in a tile
const BLOCKS = [[0, 14, 14], [14, 8, 10], [22, 16, 18], [38, 10, 12]];

export default function PixelBorder({ side }: { side: "left" | "right" }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-y-0 hidden w-8 overflow-hidden lg:block xl:w-24 2xl:w-[10vw] ${
        side === "left" ? "left-0" : "right-0 -scale-x-100"
      }`}
    >
      <svg className="block w-full" viewBox={`0 0 ${W} ${TILE_H * COPIES}`} shapeRendering="crispEdges">
        {Array.from({ length: COPIES }, (_, i) => (
          <g key={i} transform={`translate(0 ${i * TILE_H})`}>
            {BLOCKS.map(([y, h, w]) => (
              <g key={y}>
                <rect y={y} width={w} height={h} style={{ fill: "var(--city-near)" }} />
                {[2, 6, 10, 14].filter((x) => x + 2 < w).map((x) => (
                  <rect
                    key={x}
                    x={x}
                    y={y + 3}
                    width={2}
                    height={2}
                    style={{ fill: (x + y) % 3 ? "var(--city-window-off)" : "var(--city-window)" }}
                  />
                ))}
              </g>
            ))}
            {/* dashed edge line */}
            {[2, 14, 26, 38].map((y) => (
              <rect key={y} x={W - 2} y={y} width={2} height={6} fill="#6A00FF" />
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}
