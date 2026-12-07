// Pixel-art helpers for the hero scene. Kept dependency-free so `node pixels.check.mjs` can run it directly.

export type PixelPath = { fill: string; d: string };

/** One SVG path per colour; each horizontal run of the same char becomes one rectangle. "." is transparent. */
export function toPaths(rows: string[], palette: Record<string, string>): PixelPath[] {
  const byChar: Record<string, string> = {};
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      let end = x + 1;
      while (row[end] === c) end++;
      if (c !== ".") {
        if (!(c in palette)) throw new Error(`No colour for "${c}" at ${x},${y}`);
        byChar[c] = (byChar[c] ?? "") + `M${x} ${y}h${end - x}v1h${x - end}z`;
      }
      x = end;
    }
  });
  return Object.keys(byChar).map((c) => ({ fill: palette[c], d: byChar[c] }));
}

export const SPOKES = 5;

/**
 * A wheel of diameter 2r as pixel rows: tyre "K", red rim "r", dark inside "k", spokes "r", hub "S".
 * `phase` (radians) rotates the spokes clockwise on screen; frames repeat every 2π/SPOKES.
 */
export function wheelRows(r: number, phase: number): string[] {
  const rows: string[] = [];
  for (let y = 0; y < 2 * r; y++) {
    let row = "";
    for (let x = 0; x < 2 * r; x++) {
      const dx = x + 0.5 - r;
      const dy = y + 0.5 - r;
      const d = Math.hypot(dx, dy);
      let c = ".";
      if (d <= r) c = "K";
      if (d <= r - 2) c = "r";
      if (d <= r - 3) {
        c = "k";
        for (let i = 0; i < SPOKES; i++) {
          const a = phase + (i * 2 * Math.PI) / SPOKES;
          const along = dx * Math.cos(a) + dy * Math.sin(a);
          const across = Math.abs(dy * Math.cos(a) - dx * Math.sin(a));
          if (along > 0 && across < 0.8) c = "r";
        }
      }
      if (d <= 1.5) c = "S";
      row += c;
    }
    rows.push(row);
  }
  return rows;
}

export const WHEEL_COLORS = { K: "#0e0c14", r: "#e3261c", k: "#1d1b26", S: "#b8bcc9" };

// "K" is the outline: themed so the dark body still separates from a dark background.
export const BIKE_COLORS = {
  K: "var(--bike-line)", k: "#1d1b26", g: "#3b3946", G: "#5d5a6b",
  B: "#1e2c6e", b: "#2d47ab", P: "#4a2d92", p: "#56b4ff",
  R: "#ff5a2c", r: "#e3261c", W: "#f4f6ff", Y: "#ffb020", S: "#b8bcc9",
  H: "#eeecf6", h: "#6a00ff", V: "#17122b", v: "#7d8cff",
  J: "#6a00ff", j: "#4b06b0", D: "#9a8560", d: "#7a6846",
};

// Side view, facing right, 72x53. Wheels are drawn separately (wheelRows) under this at x 5 and 49, y 35.
// Generated once from a scratch rasteriser, then committed as data.
export const BIKE = [
    "........................................................................",
    ".....................................K..................................",
    "...................................KKHKK................................",
    "..................................KHHhHHK...............................",
    ".................................KHHhHhHHK..............................",
    "................................KHHhHhVVVVK.............................",
    "................................KHhHhHVVVvK.............................",
    "................................KHHhHHVVVVK.............................",
    "................................KHHHHHVVVVK.............................",
    ".................................KHHHHHHHK..............................",
    "..................................KHHHHHK...............................",
    ".................................KJJJHKK................................",
    "................................KJJJJJJJK.........KKK...................",
    "...............................KJJJJJJJJJK.......KkkkK..................",
    "..............................KJJJJJJJJJJJKK.....KkkkK...KKK............",
    "..............................KJjJJJJJJJjJJJKK....KkkK..KVVVK...........",
    "..............................KJjJJJJJJJJjjJJJKKK..KkK.KVVvVK...........",
    "..............................KJjJJJJJJJJKKjjJJJJKKKkK.KVVvVK...........",
    "..............................KJjJJJJJJJJK.KKjJJJJkkkkKVVVVVK...........",
    ".............................KJJjJJJJJJJK....KKJJJkkkkkbbbbK............",
    ".......KKKKKKKKK.............KJJjJJJJJJKKKK....KKKJJkkpbbbbbKK..........",
    "......KkkkkkkkkkKK...........KJJjJJJJJJDDDDK.....KbbbpbbbbbbbbK.........",
    "..KKKKKKkkkkkkkkGGKKK........KJJjjjjjjDDDDDDK...KbbbpbbbbbbbbbBKK.......",
    ".KrrPPPPPkkkkkkkkGGGGKKKKKKKKKKDDDDDDDDDDDDDDK..KBbpbbbbbbbBBBBBpK......",
    ".KrrPPPPPppkkkkkkkkkGGGGGGGGGGGDDDDDDDDDDDddddKKBBpbbbbBBBBBBBWBBpK.....",
    "..KPRRPPPPppppkkkkkkkkkkkkkkkkkDDDDDDDDDDDddddKKBBBBBBBBBBBBBBBWWBpK....",
    "...KPPRRRPPPPppppkkkkkkkkkkkkkkkkkkkkkDDDDddddKBBBBBBBBBBBBBBBBBWWBpK...",
    "....KPPPPRRRPPPPppPPPPPPPPPPPPPPBBBBBBBBBBddddKBBBBBBBBRBBBBBBBBBWWBK...",
    ".....KPPPPPPRRPPPPBBBBBBBBBBBBBBBBBBBBBBBBddddKBBBBBBBRBBBBBBBBBBBWWBK..",
    "......KPPPPPPRRRPPPBBBBBBBBBBBBBBBBBBBBBBBddddBBBBBBBRBBBBBBBBBBBBBWBBK.",
    ".......KPPPPPPPPRRRRRBBBBBBBBBBBBBBBBBBBBBBddddBBBBBRBBBBBBBBBBBBBBBBK..",
    "........KKPPPPPPPPPPBRRRRRBBBBBBBBBRRRRRRRBddddBBBBRBBBBBBBBkkkkBBYYK...",
    "..........KPPPPPPPPPPPPPPPRRRRRRRRRBBBBBBBBddddBBBRBBBBBBkkkkkkkkBBK....",
    "..........KggKKKKKKKkkkkkkkkkkkkkkkkkkkkkkkddddBBRBBBBBBBkkkkkkkBBK.....",
    "..KK......KggK......KkkkkkkkkkkkkkkkkkkkkkkddddBRBBBBBBBBBBBBBBBKK......",
    ".KkkKK....KggK.......KkkkkkkkkkkkkkkkkkkkkWWWWWWBBBBBBBBBSSBBBBBBBK.....",
    "KSSkkkKK..KgggK.......KkkkkkkkkkkkkkkkkkkkWWWWWWBBBBBBBKKSSKKKBBBK......",
    "KSSkkkkkKK.KggK...KKKKKKKKKKkkkkkkkkkkkkkkkkkkBBBBBKBBK.KSSK..KKK.......",
    ".KKkkkkkkkKKggKKKKggggggggggggkkkkkkkkkkggggggBBBBK.KK..KSSK............",
    "...KKkkkkkkkggggggggggggggggggggggggggggkkkkkkkBBK......KSSK............",
    ".....KkkkkkkgggggggggggggggkgkgkkkkkkkkkkkkkkkkkkK......KSSK............",
    "......KKkkkgggGggggggggggggkgkgkkkkkkkkkKKKKKKKKK.......KSSK............",
    "........KkkggGGGgggggggggggkgkgkgggKKKKK................KSSK............",
    ".........KKgGGGGGggggggggggkgkgkggK.....................KSSSK...........",
    "..........KggGGGgggggggggggkgkgkgK.......................KSSK...........",
    "...........KggGgggggggggggggggggK.........................KK............",
    "............KKKggggggggggggggggK........................................",
    "...............KKKKKKKKKKKKKKKK.........................................",
    "........................................................................",
    "........................................................................",
    "........................................................................",
    "........................................................................",
    "........................................................................",
];
