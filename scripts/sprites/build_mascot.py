#!/usr/bin/env python3
"""Build 3D sprite-stack voxel Mascot + 4 crisp eye decal PNGs for rv-yk.

Reads:
  public/mascot/mascot-base.svg
  public/mascot/eyes-{open,closed,hover,active}.svg

Writes:
  public/sprites/mascot/rig.json
  public/sprites/mascot/atlas_slices.png (+ normals, materials, per-part strips)
  public/sprites/mascot/eyes-{open,closed,hover,active}.png
  scripts/sprites/out/mascot_rig_check.png
"""
from __future__ import annotations

import json
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from PIL import Image

from _loader import load_articulate

ROOT = Path(__file__).resolve().parents[2]
MASCOT_SVG_DIR = ROOT / "public" / "mascot"
OUT_DIR = ROOT / "public" / "sprites" / "mascot"
PREVIEW_PATH = Path(__file__).resolve().parent / "out" / "mascot_rig_check.png"

# Nara T1 3-tone hue-shifted ramps
HAIR_SH = (153, 0, 36)     # #990024
HAIR_MID = (230, 25, 25)   # #E61919
HAIR_HI = (255, 82, 51)    # #FF5233

SKIN_SH = (201, 91, 91)    # #C95B5B
SKIN_MID = (242, 128, 111) # #F2806F
SKIN_HI = (255, 179, 153)  # #FFB399

EYE_INK = (18, 11, 24, 255)      # #120B18
EYE_GLINT = (255, 248, 240, 255) # #FFF8F0
EYE_BLUSH = (255, 59, 92, 255)   # #FF3B5C

SVG_NS = "{http://www.w3.org/2000/svg}"
STEP_X = 6.50527
STEP_Y = 6.51554


def parse_svg_grid(svg_path: Path) -> np.ndarray:
    """Parse 32x32 dot-matrix SVG into a 32x32 char array: '.' empty, 'R' red hair, 'F' salmon face, 'E' eye."""
    root = ET.parse(svg_path).getroot()
    grid = np.full((32, 32), ".", dtype="<U1")
    for rect in root.findall(f"{SVG_NS}rect"):
        x = int(round(float(rect.attrib.get("x", "0")) / STEP_X))
        y = int(round(float(rect.attrib.get("y", "0")) / STEP_Y))
        if not (0 <= x < 32 and 0 <= y < 32):
            continue
        fill = rect.attrib.get("fill", "").upper()
        if fill == "#FF0000":
            grid[y, x] = "R"
        elif "806F" in fill:
            grid[y, x] = "F"
        elif fill in ("BLACK", "#000000", "#000"):
            grid[y, x] = "E"
    return grid


def build_mascot_volume(art, base_grid: np.ndarray):
    """Sculpt 28x22x28 beveled voxel mascot head with 3D hair cap & protruding bangs."""
    W, L, H = 28, 22, 28
    vol = art.VoxelVolume(W, L, H)
    # Crop 2px margin off 32x32 so eyes & bangs map 1:1 with zero resampling distortion
    front_crop = base_grid[2:30, 2:30]  # [28, 28] (row 0 = top z=27, row 27 = chin z=0)

    # Track semantic material group per voxel: 1 = skin, 2 = hair
    group = np.zeros((H, L, W), dtype=np.uint8)

    # 1. Unified rounded-rectangle head silhouette (W=28, L=22, H=28) so sides/corners never sprout stray spikes.
    # Front face sits flush at y=20 so inverse-mapped eye decals sit cleanly at y=20.35.
    vol.rrect_prism(
        0, W - 1,
        1, 20,
        0, H - 1,
        r=3.5,
        col=SKIN_MID,
        taper_bottom=1.6,
        taper_top=1.8,
        material=art.MAT_MATTE,
    )
    group[vol.occ] = 1

    # Flatten the central front face at y=20 across the eye/cheek region so eyes never clip curvature
    vol.box(2, W - 3, 18, 20, 3, 24, col=SKIN_MID, material=art.MAT_MATTE)
    group[vol.occ & (group == 0)] = 1

    # 2. Paint red hair cap cleanly onto the unified beveled head shell (top, back, temples)
    zz, yy, xx = np.mgrid[0:H, 0:L, 0:W]
    # Top crown z >= 21
    is_top_hair = vol.occ & (zz >= 21)
    # Back hair curtain (y <= 6 down to z=6, softly stepped at bottom)
    back_floor = np.where((xx >= 5) & (xx <= W - 6), 6, 8)
    is_back_hair = vol.occ & (yy <= 6) & (zz >= back_floor)
    # Sideburns / temple sweep along left & right sides (x <= 3 or x >= W-4) tapering from back to front
    side_floor = np.where(yy <= 11, 10, np.where(yy <= 16, 14, 18))
    is_side_hair = vol.occ & ((xx <= 3) | (xx >= W - 4)) & (zz >= side_floor)

    hair_cap = is_top_hair | is_back_hair | is_side_hair
    vol.rgb[hair_cap] = HAIR_MID
    vol.mat[hair_cap] = art.MAT_MATTE
    group[hair_cap] = 2

    # 3. Sculpt front face hair bangs directly from mascot-base.svg (1:1 pixel fidelity)
    # On y=20 (face plane), paint exact SVG hair/face pattern; on y=21 (1-vox relief overhang),
    # extrude the red bangs forward above the forehead & between the eyes (inside clean horizontal margin).
    for row in range(H):
        z = H - 1 - row
        for x in range(W):
            if front_crop[row, x] == "R":
                if vol.occ[z, 20, x]:
                    vol.set(x, 20, z, HAIR_MID, material=art.MAT_MATTE)
                    group[z, 20, x] = 2
                # Extrude protruding 3D bangs at y=21 only where backed by solid y=20 and away from beveled outer corners
                if 2 <= x <= W - 3 and z <= H - 3 and vol.occ[z, 20, x]:
                    vol.set(x, 21, z, HAIR_MID, material=art.MAT_MATTE)
                    group[z, 21, x] = 2
            elif front_crop[row, x] == "F":
                if vol.occ[z, 20, x]:
                    vol.set(x, 20, z, SKIN_MID, material=art.MAT_MATTE)
                    group[z, 20, x] = 1

    # 4. Chamfer harsh outer 3-axis corners cleanly
    vol.bevel_edges(passes=1)

    # 5. Apply exact Nara 3-tone hue-shifted shading per material group
    occ = vol.occ
    top_open = np.zeros_like(occ)
    top_open[-1] = True
    top_open[:-1] = ~occ[1:]

    bot_open = np.zeros_like(occ)
    bot_open[0] = True
    bot_open[1:] = ~occ[:-1]

    # Hair shading: keep rich saturated red (#E61919) dominant so it contrasts strongly with salmon skin
    hair = occ & (group == 2)
    # Warm highlight band along front-top hair crest & sunlit top rim (no coin-slot stripe!)
    hair_hi = hair & (
        ((zz >= H - 2) & (yy >= 13) & (yy <= 18) & (xx >= 5) & (xx <= W - 6))
        | ((yy == 21) & (zz >= 23) & (xx >= 4) & (xx <= W - 5))
    )
    # Deep cool-shifted crimson shadows along underside, lower back nape, and bang tips
    hair_sh = hair & ~hair_hi & (
        bot_open
        | ((yy <= 4) & (zz <= 15))
        | ((zz <= 11) & (yy <= 12))
        | ((yy == 21) & (zz <= 15))
    )
    vol.rgb[hair] = HAIR_MID
    vol.rgb[hair_hi] = HAIR_HI
    vol.rgb[hair_sh] = HAIR_SH

    # Skin shading
    skin = occ & (group == 1)
    # 1px cast shadow on salmon face immediately underneath protruding red bangs & hairline
    bang_above = np.zeros_like(occ)
    bang_above[:-1] = (group[1:] == 2) & occ[1:]
    overhang_sh = np.zeros_like(occ)
    overhang_sh[:-1, 20, :] = occ[1:, 21, :] & (group[1:, 21, :] == 2)

    skin_hi = skin & (yy == 20) & (zz >= 9) & (zz <= 16) & (xx >= 4) & (xx <= W - 5) & ~overhang_sh & ~bang_above
    skin_sh = skin & (bot_open | (zz <= 2) | (yy <= 6) | overhang_sh | bang_above)

    vol.rgb[skin] = SKIN_MID
    vol.rgb[skin_hi] = SKIN_HI
    vol.rgb[skin_sh] = SKIN_SH

    return vol


def build_eye_decals(out_dir: Path) -> dict[str, dict]:
    """Rasterize the 4 eye SVGs into crisp 24x10 RGBA PNGs with #120B18 ink (+ glint / blush)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    # Shared bounding box in 32x32 SVG space: x=[4..27] (w=24), y=[12..21] (h=10)
    x0, x1 = 4, 28
    y0, y1 = 12, 22
    dw, dh = x1 - x0, y1 - y0  # 24 x 10

    files = {}
    for expr in ("open", "closed", "hover", "active"):
        svg_path = MASCOT_SVG_DIR / f"eyes-{expr}.svg"
        grid = parse_svg_grid(svg_path)
        sub = grid[y0:y1, x0:x1]
        rgba = np.zeros((dh, dw, 4), dtype=np.uint8)
        rgba[sub == "E"] = EYE_INK

        if expr == "open":
            # Crisp 2x2 warm catchlight glint in upper-left of each iris (clear of red bangs)
            for gx in (1, 17):
                for dy in (3, 4):
                    for dx in (0, 1):
                        if sub[dy, gx + dx] == "E":
                            rgba[dy, gx + dx] = EYE_GLINT
        elif expr == "hover":
            # Subtle 3x2 cheek blush pixels below outer corners of eyes
            for bx0 in (0, 21):
                rgba[6:8, bx0 : bx0 + 3] = EYE_BLUSH
        elif expr == "active":
            # Held / pressed face: crisp 5x5 pixel X eyes (XX) plus the same cheek blush
            rgba[:] = 0
            for ex0 in (1, 17):
                for k in range(5):
                    rgba[k, ex0 + k] = EYE_INK
                    rgba[k, ex0 + 4 - k] = EYE_INK
            for bx0 in (0, 21):
                rgba[6:8, bx0 : bx0 + 3] = EYE_BLUSH

        fname = f"eyes-{expr}.png"
        Image.fromarray(rgba).save(out_dir / fname, optimize=True)
        files[expr] = fname

    return {
        "w": dw,
        "h": dh,
        "origin": [1.5, 20.35, 17.5],
        "uAxis": [1.0, 0.0, 0.0],
        "vAxis": [0.0, 0.0, -1.0],
        "files": files,
    }


def main() -> None:
    art, art_path = load_articulate()
    print(f"Using articulate from: {art_path}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for stale in OUT_DIR.glob("*.png"):
        stale.unlink()
    PREVIEW_PATH.parent.mkdir(parents=True, exist_ok=True)

    base_grid = parse_svg_grid(MASCOT_SVG_DIR / "mascot-base.svg")
    vol = build_mascot_volume(art, base_grid)

    head_meta = art.export_part(
        vol,
        OUT_DIR,
        "head",
        pivot=((vol.W - 1) * 0.5, (vol.L - 1) * 0.5, 0.0),
        origin=(0.0, 0.0, 0.0),
        axis=None,
        export_normals=True,
        export_emissive=False,
        export_materials=True,
    )

    decal_info = build_eye_decals(OUT_DIR)
    decals = [
        {
            "name": "eyes",
            "w": decal_info["w"],
            "h": decal_info["h"],
            "origin": decal_info["origin"],
            "uAxis": decal_info["uAxis"],
            "vAxis": decal_info["vAxis"],
            "emissive": False,
            "thickness": 0,
            "edgeColor": [18, 11, 24],
            "part": "head",
            "image": decal_info["files"]["open"],
        }
    ]

    rig_path = art.write_rig_manifest(OUT_DIR, [head_meta], (vol.W, vol.L, vol.H), decals=decals)

    # Enrich rig.json with explicit expression decal map & front face metadata for T4 runtime
    rig = json.loads(rig_path.read_text(encoding="utf-8"))
    rig["facing"] = "+y"
    rig["expressions"] = {
        "plane": {
            "part": "head",
            "faceY": 20.0,
            "origin": decal_info["origin"],
            "uAxis": decal_info["uAxis"],
            "vAxis": decal_info["vAxis"],
            "w": decal_info["w"],
            "h": decal_info["h"],
        },
        "files": decal_info["files"],
    }
    rig_path.write_text(json.dumps(rig, indent=2) + "\n", encoding="utf-8")

    # Run articulate.py --check --atlas --preview
    cmd = [
        sys.executable,
        str(art_path),
        str(rig_path),
        "--check",
        "--atlas",
        "--preview",
        str(PREVIEW_PATH),
    ]
    print("Running:", " ".join(cmd))
    res = subprocess.run(cmd, check=False, text=True, capture_output=True)
    if res.stdout:
        print(res.stdout.strip())
    if res.stderr:
        print(res.stderr.strip(), file=sys.stderr)
    if res.returncode != 0:
        raise SystemExit(res.returncode)

    # Assert strip width % slice_count === 0
    for png in OUT_DIR.glob("*.png"):
        with Image.open(png) as im:
            if png.name.startswith("eyes-"):
                continue
            assert im.width % head_meta["h"] == 0, f"{png.name}: width {im.width} not divisible by {head_meta['h']}"
    print("Mascot build & assertions OK.")


if __name__ == "__main__":
    main()
