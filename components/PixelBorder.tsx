import type { CSSProperties } from "react";

// Pixel-art building edge down one side of the landing content, same palette as the hero skyline.
// Uses a single 24x48 SVG tile repeated vertically via CSS so it covers any page height without clipping.
const W = 24;
const TILE_H = 48;
// [y, height, width] of each block in a tile
const BLOCKS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 14, 14],
  [14, 8, 10],
  [22, 16, 18],
  [38, 10, 12],
];

function buildTileUri(cityNear: string, cityWindow: string, cityWindowOff: string): string {
  const rects: string[] = [];
  for (const [y, h, w] of BLOCKS) {
    rects.push(`<rect y="${y}" width="${w}" height="${h}" fill="${cityNear}"/>`);
    for (const x of [2, 6, 10, 14]) {
      if (x + 2 < w) {
        const fill = (x + y) % 3 ? cityWindowOff : cityWindow;
        rects.push(`<rect x="${x}" y="${y + 3}" width="2" height="2" fill="${fill}"/>`);
      }
    }
  }
  for (const y of [2, 14, 26, 38]) {
    rects.push(`<rect x="${W - 2}" y="${y}" width="2" height="6" fill="#6A00FF"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${TILE_H}" viewBox="0 0 ${W} ${TILE_H}" shape-rendering="crispEdges">${rects.join("")}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const TILE_VARS = {
  "--tile-dark": buildTileUri("#2a2150", "#ffc861", "#3a3066"),
  "--tile-light": buildTileUri("#c9b393", "#f4ede0", "#b39d7c"),
} as CSSProperties;

export default function PixelBorder({
  side,
  className = "",
}: {
  side: "left" | "right";
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      style={TILE_VARS}
      className={`pixel-border pointer-events-none absolute inset-y-0 hidden w-8 lg:block xl:w-24 2xl:w-[10vw] ${
        side === "left" ? "left-0" : "right-0 -scale-x-100"
      } ${className}`}
    />
  );
}
