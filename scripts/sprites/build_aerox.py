#!/usr/bin/env python3
"""Build Hero Articulated Multi-Part 3D Yamaha Aerox (+ Rider and Empty) sprite-stack rigs for rv-yk.

Native nose axis: +x (facing right), matching BIKE (72x53) in components/hero/pixels.ts.
Parts in rig.json:
  - chassis : (optional rider + helmet + visor) + matte-blue/purple sport fairing + red-silver stripes + dual-stepped charcoal seat + V-cut step-through + swept mirrors + upswept muffler + emissive lights
  - wheel_f : front 5-spoke red-rim wheel (parent=chassis, steer axis=z, 4 spin phases exported)
  - wheel_r : rear wider 5-spoke red-rim wheel (parent=chassis, spin axis=y, 4 spin phases exported)

Writes:
  public/sprites/aerox/rig.json (+ atlas, per-part strips, wheel_phases)
  public/sprites/aerox-empty/rig.json (+ atlas, per-part strips, wheel_phases; identical bounds & center, no rider)
  scripts/sprites/out/aerox_rig_check.png
  scripts/sprites/out/aerox_empty_rig_check.png
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from _loader import load_articulate

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public" / "sprites" / "aerox"
OUT_DIR_EMPTY = ROOT / "public" / "sprites" / "aerox-empty"
PREVIEW_PATH = Path(__file__).resolve().parent / "out" / "aerox_rig_check.png"
PREVIEW_PATH_EMPTY = Path(__file__).resolve().parent / "out" / "aerox_empty_rig_check.png"

# Nara T1 3-tone hue-shifted ramps (shadow, mid, highlight)
RAMP_BLUE = ((19, 28, 79), (36, 64, 168), (86, 180, 255))       # #131c4f -> #2440a8 -> #56b4ff
RAMP_REAR = ((43, 24, 97), (74, 45, 146), (118, 84, 199))       # #2b1861 -> #4a2d92 -> #7654c7
RAMP_HELM = ((185, 182, 212), (238, 236, 246), (255, 255, 255)) # #b9b6d4 -> #eeecf6 -> #ffffff
RAMP_JACKET = ((58, 5, 140), (106, 0, 255), (159, 92, 255))     # #3a058c -> #6a00ff -> #9f5cff
RAMP_VISOR = ((13, 10, 28), (23, 18, 43), (125, 140, 255))      # #0d0a1c -> #17122b -> #7d8cff
RAMP_STRIPE = ((156, 20, 36), (227, 38, 28), (255, 107, 53))    # #9c1424 -> #e3261c -> #ff6b35
RAMP_SEAT = ((35, 34, 44), (54, 53, 68), (80, 78, 99))          # #23222c -> #363544 -> #504e63 (matte charcoal sport seat)
RAMP_VELG = ((143, 17, 28), (227, 38, 28), (255, 90, 44))       # #8f111c -> #e3261c -> #ff5a2c
RAMP_DARK = ((14, 12, 20), (29, 27, 38), (59, 57, 70))          # #0e0c14 -> #1d1b26 -> #3b3946
RAMP_METAL = ((93, 90, 107), (184, 188, 201), (226, 229, 240))  # #5d5a6b -> #b8bcc9 -> #e2e5f0
RAMP_PANTS = ((43, 56, 88), (76, 98, 142), (125, 150, 196))     # #2b3858 -> #4c628e -> #7d96c4 (slate denim)
RAMP_SHOE = ((162, 160, 188), (222, 220, 236), (255, 255, 255)) # #a2a0bc -> #dedcec -> #ffffff (off-white sneakers)

# Emissive lamp colors
EMI_HEADLIGHT = (244, 246, 255) # #f4f6ff
EMI_SEIN = (255, 176, 32)       # #ffb020
EMI_TAILLIGHT = (255, 42, 60)   # #ff2a3c

# Volume dimensions matching BIKE (72x53) + 3D width (L=25, center CY=12.0)
W, L, H = 72, 25, 53
CY = 12.0
REAR_AXLE_X = 14.0
FRONT_AXLE_X = 58.0
AXLE_Z = 8.5
WHEEL_RADIUS = 8.5
SPOKES = 5
WHEEL_PHASES = 4

# Muffler nozzle tip in rig coordinates (matches (1, 38) in 72x53 BIKE, right side +y)
MUFFLER_ATTACH = (1.0, 18.0, 14.5)


def apply_ramp_shading(vol, ramp_id: np.ndarray, ramps: dict[int, tuple[tuple[int, int, int], ...]]) -> None:
    """Shade each semantic group with its exact Nara 3-tone hue-shifted ramp (respecting emissives)."""
    occ = vol.occ & ~vol.emi
    top_open = np.zeros_like(vol.occ)
    top_open[-1] = True
    top_open[:-1] = ~vol.occ[1:]

    bot_open = np.zeros_like(vol.occ)
    bot_open[0] = True
    bot_open[1:] = ~vol.occ[:-1]

    # Exposed upper-front faces get highlight; underside / rear-underside get cool shadow
    front_open = np.zeros_like(vol.occ)
    front_open[:, :, -1] = True
    front_open[:, :, :-1] = ~vol.occ[:, :, 1:]

    back_open = np.zeros_like(vol.occ)
    back_open[:, :, 0] = True
    back_open[:, :, 1:] = ~vol.occ[:, :, :-1]

    for gid, (c_sh, c_mid, c_hi) in ramps.items():
        m = occ & (ramp_id == gid)
        if not m.any():
            continue
        hi = m & top_open & ~bot_open
        sh = m & ~hi & (bot_open | (back_open & ~front_open))
        vol.rgb[m] = c_mid
        vol.rgb[hi] = c_hi
        vol.rgb[sh] = c_sh


def build_aerox_wheel(art, phase_idx: int, *, width: int = 5, radius: float = WHEEL_RADIUS):
    """Build 5-spoke red-velg Aerox tire at rotation phase_idx (0..3) using articulate.build_spinning_wheel()."""
    vol = art.build_spinning_wheel(
        phase_idx,
        style="sport",
        radius=radius,
        width=width,
        phases=WHEEL_PHASES,
        axis="x",
    )
    diam, w, h = vol.W, vol.L, vol.H
    c = (diam - 1) * 0.5
    zc = radius
    # 5-spoke wheel repeats every 2*pi/5 -> 4 evenly spaced phases inside one spoke step spin seamlessly
    angle_off = (int(phase_idx) % WHEEL_PHASES) * (2.0 * math.pi / SPOKES / WHEEL_PHASES)

    vol.occ[:] = False
    vol.emi[:] = False
    vol.mat[:] = art.MAT_MATTE

    for z in range(h):
        dz = z - zc
        for u in range(diam):
            du = u - c
            dist = math.hypot(du, dz)
            if dist > radius + 0.15:
                continue
            theta = math.atan2(dz, du)
            tread_groove = math.cos((theta + angle_off) * 10.0) > 0.35

            # Check 5 spokes (distance to nearest spoke ray, matching wheelRows logic)
            on_spoke = False
            for i in range(SPOKES):
                a = angle_off + (i * 2.0 * math.pi) / SPOKES
                along = du * math.cos(a) + dz * math.sin(a)
                across = abs(dz * math.cos(a) - du * math.sin(a))
                if along > 0.0 and across < 0.92:
                    on_spoke = True
                    break

            for v in range(w):
                outer_face = v == 0 or v == w - 1
                rim_depth = v <= 1 or v >= w - 2
                # Slightly chamfer outer tire shoulders for plump scooter tire profile
                if outer_face and dist > radius - 0.55:
                    continue

                if dist > radius - 2.15:
                    # Tire rubber & tread blocks
                    if not outer_face and tread_groove and dist > radius - 1.1:
                        col = RAMP_DARK[2]
                    elif outer_face:
                        col = RAMP_DARK[1] if dz > 0 else RAMP_DARK[0]
                    else:
                        col = RAMP_DARK[0] if dz < -2.0 else RAMP_DARK[1]
                    mat = art.MAT_MATTE
                elif dist > radius - 3.15:
                    # Signature red outer rim lip (#e3261c)
                    col = RAMP_VELG[2] if dz > 1.8 else (RAMP_VELG[0] if dz < -2.2 else RAMP_VELG[1])
                    mat = art.MAT_SATIN
                elif dist <= 1.85:
                    # Silver metallic center hub + axle collar
                    col = RAMP_METAL[2] if dz > 0.4 else RAMP_METAL[1]
                    mat = art.MAT_CHROME
                elif on_spoke and rim_depth:
                    # 5 crisp red spokes visible on both wheel faces
                    col = RAMP_VELG[2] if dz > 0.5 else RAMP_VELG[1]
                    mat = art.MAT_CHROME
                else:
                    # Dark recessed inner wheel & brake rotor core (solid center, slightly inset faces)
                    if outer_face and dist > 2.2:
                        continue
                    col = RAMP_DARK[0] if dist > 3.2 else RAMP_METAL[0]
                    mat = art.MAT_MATTE
                vol.set(u, v, z, col, material=mat)

    return vol


def build_aerox_chassis(art, include_rider: bool = True):
    """Sculpt full 3D Yamaha Aerox 155 (+ optional Rider) chassis anchored to BIKE (72x53), facing +x."""
    vol = art.VoxelVolume(W, L, H)
    # Semantic ramp group IDs for exact 3-tone Nara shading
    G_DARK, G_BLUE, G_REAR, G_STRIPE, G_SEAT, G_METAL, G_HELM, G_JACKET, G_VISOR, G_PANTS, G_SHOE = range(1, 12)
    ramps = {
        G_DARK: RAMP_DARK,
        G_BLUE: RAMP_BLUE,
        G_REAR: RAMP_REAR,
        G_STRIPE: RAMP_STRIPE,
        G_SEAT: RAMP_SEAT,
        G_METAL: RAMP_METAL,
        G_HELM: RAMP_HELM,
        G_JACKET: RAMP_JACKET,
        G_VISOR: RAMP_VISOR,
        G_PANTS: RAMP_PANTS,
        G_SHOE: RAMP_SHOE,
    }
    gid = np.zeros((H, L, W), dtype=np.uint8)

    def paint_new(mask_before: np.ndarray, group: int) -> None:
        gid[vol.occ & ~mask_before] = group

    def paint_box(x0, x1, y0, y1, z0, z1, group: int, col=None, material: int = art.MAT_MATTE, emissive: bool = False):
        c = col if col is not None else ramps[group][1]
        vol.box(x0, x1, y0, y1, z0, z1, col=c, material=material, emissive=emissive)
        xa, xb = max(0, int(math.floor(min(x0, x1)))), min(W - 1, int(math.ceil(max(x0, x1))))
        ya, yb = max(0, int(math.floor(min(y0, y1)))), min(L - 1, int(math.ceil(max(y0, y1))))
        za, zb = max(0, int(math.floor(min(z0, z1)))), min(H - 1, int(math.ceil(max(z0, z1))))
        if xa <= xb and ya <= yb and za <= zb:
            gid[za : zb + 1, ya : yb + 1, xa : xb + 1] = group

    # 1. LOWER MECHANICAL CHASSIS / UNDERBELLY / FOOTBOARD / CVT CASE (x=15..52, z=6..15)
    # Sleek tapered undercowl & engine bay that leaves clean daylight under the upswept rear tail
    def underbelly_prof(u: float):
        x = 15.0 + u * 37.0
        if x < 23.0:
            t = (x - 15.0) / 8.0
            return (3.6 + 1.8 * t, 9.5 - 3.0 * t, 16.0)
        if x < 45.0:
            return (5.4, 6.5, 14.5)
        t = (x - 45.0) / 7.0
        return (5.4 - 2.0 * t, 6.5 + 4.5 * t, 14.5)

    before = vol.occ.copy()
    vol.loft(underbelly_prof, 15, 52, axis="x", center=CY, col=RAMP_DARK[1], material=art.MAT_MATTE)
    paint_new(before, G_DARK)

    # Metallic silver CVT cover on left side (-y) and dark side radiator shroud on right side (+y)
    paint_box(16, 31, 6, 7, 8, 13, G_METAL, material=art.MAT_SATIN)
    paint_box(21, 28, CY + 4.8, CY + 6.4, 10, 16, G_DARK, material=art.MAT_MATTE)

    # 2. SCULPTED SPORT BODY FAIRING (UPSWEPT SHARP TAIL + OPEN V-CUT STEP-THROUGH + AGGRESSIVE V-NOSE)
    zz, yy, xx = np.mgrid[0:H, 0:L, 0:W]

    # 2a. Rear upswept sporty tail & mid-side body cowl (x=3..38)
    # Tapered sharp rear tail sitting high above rear tire, sloping down sharply into the rider seat & V-cut
    def rear_body_prof(u: float):
        x = 3.0 + u * 35.0
        if x < 13.0:
            t = (x - 3.0) / 10.0
            hw = 1.9 + 3.5 * (t ** 0.72)
            zb = 26.8 - 6.8 * t
            zt = 30.8 + 0.6 * t
            return (hw, zb, zt, 0.28, 0.26)
        if x < 23.0:
            t = (x - 13.0) / 10.0
            hw = 5.4 + 0.6 * math.sin(t * math.pi * 0.5)
            zb = 20.0 - 6.0 * t
            zt = 31.4 - 4.4 * (t ** 1.2)
            return (hw, zb, zt, 0.22, 0.24)
        # Forward flank under rider seat dropping sharply toward the V-cut footboard
        t = (x - 23.0) / 15.0
        hw = 6.0 - 0.8 * (t ** 1.2)
        zb = 14.0 - 1.5 * t
        zt = 27.0 - 4.0 * (t ** 1.15)
        return (hw, zb, zt, 0.20, 0.22)

    before = vol.occ.copy()
    vol.loft(rear_body_prof, 3, 38, axis="x", center=CY, col=RAMP_DARK[1], material=art.MAT_SATIN)
    rear_new = vol.occ & ~before
    # Sporty two-tone Aerox rear body: dark matte lower-side flank + matte-blue/purple upper tail ridge
    upper_tail = rear_new & (zz >= 23.5 - (xx - 12.0) * 0.26)
    purple_tip = upper_tail & (xx <= 18)
    blue_rear = upper_tail & (xx > 18)
    dark_flank = rear_new & ~upper_tail
    gid[dark_flank] = G_DARK
    gid[purple_tip] = G_REAR
    gid[blue_rear] = G_BLUE
    vol.rgb[dark_flank] = RAMP_DARK[1]
    vol.rgb[purple_tip] = RAMP_REAR[1]
    vol.rgb[blue_rear] = RAMP_BLUE[1]

    # Slim sporty rear hugger / license mudguard hanging cleanly behind rear tire (x=5..10, >=2px thick)
    before = vol.occ.copy()
    vol.tapered_limb((9.5, CY, 24.5), (5.0, CY, 18.0), 1.4, 1.3, RAMP_DARK[1], material=art.MAT_MATTE)
    paint_new(before, G_DARK)

    # 2b. Open V-cut step-through deck & slim central spine tunnel (x=35..50)
    # Footboard deck (z=10..12) + subtle matte-blue lower side sill along outer edge
    paint_box(33, 49, CY - 6.8, CY + 6.8, 10, 12, G_DARK, material=art.MAT_MATTE)
    for side in (-1.0, 1.0):
        sy0 = CY + side * 5.8
        sy1 = CY + side * 6.8
        paint_box(33, 49, min(sy0, sy1), max(sy0, sy1), 9, 10, G_BLUE, material=art.MAT_SATIN)
    # Slim concave V-shaped central spine tunnel between rider seat (x=38) and legshield (x=49)
    for xi in range(36, 50):
        # Deep crisp V trough at x=42..44 (z=16.5), sloping up cleanly to seat nose & front legshield
        if xi <= 43:
            zt_spine = 21.5 - (xi - 36) * 0.72
        else:
            zt_spine = 16.5 + (xi - 43) * 1.45
        zi_top = int(round(zt_spine))
        paint_box(xi, xi, CY - 2.1, CY + 2.1, 13, zi_top, G_DARK, material=art.MAT_MATTE)
        paint_box(xi, xi, CY - 1.2, CY + 1.2, zi_top, zi_top, G_BLUE, material=art.MAT_SATIN)

    # 2c. Aggressive forward-swept matte-blue front fairing, side wings & sharp V-nose (x=48..69)
    # Inner dark legshield apron rising from deck to steering column
    for xi in range(48, 54):
        t = (xi - 48) / 5.0
        hw_leg = 4.6 - 0.5 * t
        zb_leg = 12.0 + 2.0 * t
        zt_leg = 28.0 + 6.0 * t
        paint_box(xi, xi, CY - hw_leg, CY + hw_leg, zb_leg, zt_leg, G_DARK, material=art.MAT_MATTE)

    # Forward-raked Aerox matte-blue nose cowl diving sharply toward front wheel (leaving air gap above fender)
    def front_nose_prof(u: float):
        x = 49.0 + u * 20.0
        if x < 58.0:
            t = (x - 49.0) / 9.0
            hw = 5.2 + 0.7 * math.sin(t * math.pi * 0.6)
            zb = 14.0 + 5.0 * (t ** 1.1)
            zt = 34.0 - 2.5 * t
            return (hw, zb, zt, 0.22, 0.24)
        # Sharp tapered sport V-nose beak (under-chin clears front fender cleanly)
        t = (x - 58.0) / 11.0
        hw = 5.8 * (1.0 - 0.72 * (t ** 1.25))
        zb = 19.0 + 5.0 * (t ** 0.95)
        zt = 31.5 - 5.8 * (t ** 1.15)
        return (max(1.5, hw), zb, zt, 0.24, 0.28)

    before = vol.occ.copy()
    vol.loft(front_nose_prof, 49, 69, axis="x", center=CY, col=RAMP_BLUE[1], material=art.MAT_SATIN)
    front_new = vol.occ & ~before
    # Dark sporty upper-nose center brow / intake wedge on front hood (matches Aerox black center mask)
    nose_mask = front_new & (xx >= 54) & (xx <= 67) & (np.abs(yy - CY) <= 1.6) & (zz >= 26)
    gid[front_new & ~nose_mask] = G_BLUE
    gid[nose_mask] = G_DARK
    vol.rgb[front_new & ~nose_mask] = RAMP_BLUE[1]
    vol.rgb[nose_mask] = RAMP_DARK[1]
    vol.mat[nose_mask] = art.MAT_MATTE

    # Carve clean open V-cut recess directly behind front legshield (x=39..48, z=21..33) so silhouette reads sharp
    vol.box(39, 48, CY - 8.0, CY + 8.0, 22, 34, fill=False)
    gid[~vol.occ] = 0

    # Sculpt sleek lower-front shark-fin wing cheeks flanking the front fork (x=49..58, z=11..22)
    for side in (-1.0, 1.0):
        for xi in range(49, 58):
            t = (xi - 49) / 8.0
            wy = CY + side * (5.2 - 0.9 * t)
            zb_w = int(round(11.0 + 7.5 * t))
            zt_w = int(round(25.0 - 1.5 * t))
            paint_box(xi, xi, wy - 0.8, wy + 0.8, zb_w, zt_w, G_BLUE, material=art.MAT_SATIN)

    # 3. CARVE HOLLOW WHEEL WELLS (prevents tire clipping at all angles + steers cleanly)
    art.carve_wheel_wells(
        vol,
        axle_positions=(REAR_AXLE_X, FRONT_AXLE_X),
        side_edges=(int(CY - 6), int(CY + 6)),
        axis="x",
        radius=WHEEL_RADIUS + 1.35,
        depth=7,
        z_center=AXLE_Z,
        liner_col=RAMP_DARK[0],
    )
    gid[~vol.occ] = 0

    # Front aero matte-blue fender hugging closely over front tire with clean gap below headlamp chin
    for x in range(52, 67):
        dx = x - FRONT_AXLE_X
        z_arch = AXLE_Z + math.sqrt(max(1.0, (WHEEL_RADIUS + 2.0) ** 2 - dx * dx * 0.72))
        zf = int(round(z_arch))
        hw_f = 2.9 if x < 64 else max(1.6, 2.9 - (x - 63) * 0.45)
        if 16 <= zf <= 20:
            paint_box(x, x, CY - hw_f, CY + hw_f, zf, zf + 1, G_BLUE, material=art.MAT_SATIN)

    # 4. AGGRESSIVE RED-ORANGE & SILVER DIAGONAL RACING STRIPES ON SIDE FAIRINGS
    # Rear-to-mid diagonal red stripe sweeping from tail down toward footboard (matches Aerox photo)
    stripe_rear_red = (
        vol.occ
        & (xx >= 7) & (xx <= 36)
        & (np.abs(yy - CY) >= 3.2)
        & (np.abs((zz - 27.5) + (xx - 7.0) * 0.34) <= 1.15)
    )
    # Thin silver accent pin-stripe tucked right below the red diagonal slash
    stripe_rear_silver = (
        vol.occ
        & (xx >= 11) & (xx <= 35)
        & (np.abs(yy - CY) >= 3.4)
        & (np.abs((zz - 25.4) + (xx - 11.0) * 0.34) <= 0.65)
    )
    # Forward-swept red + silver racing graphics on matte-blue front wing cheeks (x=50..60, z=18..28)
    stripe_front_red = (
        vol.occ
        & (xx >= 50) & (xx <= 60)
        & (np.abs(yy - CY) >= 3.6)
        & (np.abs((zz - 19.5) - (xx - 50.0) * 0.72) <= 1.05)
    )
    stripe_front_silver = (
        vol.occ
        & (xx >= 51) & (xx <= 61)
        & (np.abs(yy - CY) >= 3.6)
        & (np.abs((zz - 17.6) - (xx - 51.0) * 0.72) <= 0.65)
    )
    red_mask = stripe_rear_red | stripe_front_red
    silver_mask = (stripe_rear_silver | stripe_front_silver) & ~red_mask
    gid[red_mask] = G_STRIPE
    vol.rgb[red_mask] = RAMP_STRIPE[1]
    vol.mat[red_mask] = art.MAT_SATIN
    gid[silver_mask] = G_METAL
    vol.rgb[silver_mask] = RAMP_METAL[2]
    vol.mat[silver_mask] = art.MAT_SATIN

    # Recessed dark lower-chin air vent beneath headlight
    intake = vol.occ & (xx >= 57) & (xx <= 63) & (zz >= 20) & (zz <= 22) & (np.abs(yy - CY) >= 2.8)
    gid[intake] = G_DARK
    vol.rgb[intake] = RAMP_DARK[0]
    vol.mat[intake] = art.MAT_MATTE

    # 5. DUAL-STEPPED MATTE CHARCOAL SPORT SEAT (sculpted continuous profile, x=8..39)
    # Low sculpted rider bucket (z=25..27) rising sharply at step (x=20..24) to tall pillion tail pad (z=29..32)
    def seat_prof(u: float):
        x = 8.0 + u * 31.0
        if x < 19.0:
            # High sporty rear pillion pad tapering smoothly into sharp tail
            t = (x - 8.0) / 11.0
            hw = 2.0 + 2.4 * (t ** 0.65)
            zb = 29.0 - 0.5 * t
            zt = 31.0 + 1.2 * math.sin(t * math.pi * 0.75)
            return (hw, zb, zt, 0.30, 0.35)
        if x < 24.5:
            # Crisp signature Aerox step drop from pillion to rider saddle
            t = (x - 19.0) / 5.5
            s = t * t * (3.0 - 2.0 * t)
            hw = 4.4 + 0.3 * s
            zb = 28.5 - 4.5 * s
            zt = 31.6 - 5.0 * s
            return (hw, zb, zt, 0.28, 0.32)
        # Low contoured rider seat (z_top ~ 25.5..26.6) tapering into V-cut nose at x=39
        t = (x - 24.5) / 14.5
        hw = 4.7 * (1.0 - 0.48 * (t ** 1.35))
        zb = 24.0 - 2.0 * t
        zt = 26.6 - 1.2 * math.sin(t * math.pi * 0.65) - 0.6 * t
        return (max(2.1, hw), zb, zt, 0.28, 0.34)

    before = vol.occ.copy()
    vol.loft(seat_prof, 8, 39, axis="x", center=CY, col=RAMP_SEAT[1], material=art.MAT_MATTE)
    paint_new(before, G_SEAT)
    # Ensure seat shell cleanly claims G_SEAT even where intersecting upper rear body seam
    seat_top_zone = vol.occ & (xx >= 9) & (xx <= 38) & (np.abs(yy - CY) <= 4.6) & (
        ((xx <= 21) & (zz >= 30)) | ((xx > 21) & (zz >= 25))
    )
    gid[seat_top_zone] = G_SEAT
    vol.rgb[seat_top_zone] = RAMP_SEAT[1]

    # 6. FRONT TELESCOPIC FORKS, REAR SWINGARM, TWIN SHOCKS & AXLE HUB PINS
    for side in (-1.0, 1.0):
        fy = CY + side * 3.6
        before = vol.occ.copy()
        vol.tapered_limb((FRONT_AXLE_X, fy, AXLE_Z), (51.5, fy, 33.5), 1.2, 1.25, RAMP_METAL[1], material=art.MAT_CHROME)
        paint_new(before, G_METAL)
        # Rear swingarm + twin angled rear shocks with red sport coils (visible in open gap above rear tire!)
        ry = CY + side * 4.5
        before = vol.occ.copy()
        vol.tapered_limb((REAR_AXLE_X, ry, AXLE_Z), (26.0, ry, 11.0), 1.1, 1.25, RAMP_DARK[1], material=art.MAT_MATTE)
        paint_new(before, G_DARK)
        before = vol.occ.copy()
        vol.tapered_limb(
            (REAR_AXLE_X + 1.0, ry, AXLE_Z + 2.0),
            (19.5, ry, 23.5),
            0.95, 0.95,
            RAMP_DARK[1],
            bands=3,
            band_col=RAMP_STRIPE[1],
            material=art.MAT_SATIN,
        )
        paint_new(before, G_DARK)

    # Solid center axle pins inside wheel hubs so wheel pivots attach directly to chassis (d_par = 0.0 <= 2.5)
    paint_box(FRONT_AXLE_X - 1, FRONT_AXLE_X + 1, CY - 3, CY + 3, AXLE_Z - 1, AXLE_Z + 1, G_METAL, material=art.MAT_CHROME)
    paint_box(REAR_AXLE_X - 1, REAR_AXLE_X + 1, CY - 4, CY + 4, AXLE_Z - 1, AXLE_Z + 1, G_METAL, material=art.MAT_CHROME)

    # 7. SLIM HANDLEBAR COWL, SWEPT-BACK SMOKED VISOR FLYSCREEN & ANGLED SPORT MIRRORS (x=44..56)
    # Compact tapered handlebar binnacle / steering head (x=48..54, z=33..38)
    for step in range(6):
        wz = 33 + step
        hw_b = 3.2 - step * 0.22
        paint_box(48 + step * 0.25, 54 - step * 0.35, CY - hw_b, CY + hw_b, wz, wz, G_DARK, material=art.MAT_SATIN)
    # Subtle matte-blue brow trim at base of handlebar cowl
    paint_box(51, 55, CY - 2.8, CY + 2.8, 33, 34, G_BLUE, material=art.MAT_SATIN)

    # Aerodynamic raked-back smoked flyscreen / windshield visor (x=55 -> 49, z=34 -> 40)
    for step in range(7):
        wx = 55.2 - step * 0.95
        wz = 34 + step
        hw_v = 2.8 - step * 0.22
        paint_box(wx - 1.1, wx + 0.6, CY - hw_v, CY + hw_v, wz, wz, G_VISOR, material=art.MAT_GLASS)

    # Wide sporty swept-back handlebars + dark grips + silver bar-ends (y = CY +- 9.5)
    before = vol.occ.copy()
    vol.tapered_limb((49.5, CY - 9.4, 36.0), (51.5, CY, 35.5), 1.1, 1.15, RAMP_DARK[1], material=art.MAT_MATTE)
    vol.tapered_limb((51.5, CY, 35.5), (49.5, CY + 9.4, 36.0), 1.15, 1.1, RAMP_DARK[1], material=art.MAT_MATTE)
    paint_new(before, G_DARK)
    # Crisp metallic brake levers & bar-end weights
    for side in (-1.0, 1.0):
        paint_box(49, 50, CY + side * 9.5 - 0.5, CY + side * 9.5 + 0.5, 35, 36, G_METAL, material=art.MAT_CHROME)

    # 2 sleek swept-back angled sport mirrors (stalks >= 2px via radius 0.95..1.0 so zero thin_runs blinking!)
    for side in (-1.0, 1.0):
        stalk_base = (51.2, CY + side * 4.5, 37.2)
        stalk_tip = (47.8, CY + side * 8.6, 42.4)
        before = vol.occ.copy()
        vol.tapered_limb(stalk_base, stalk_tip, 0.98, 0.92, RAMP_DARK[1], material=art.MAT_MATTE)
        paint_new(before, G_DARK)
        # Angled polygonal mirror head swept backward & outward (x=45..48, y=CY+-8.2..10.6, z=42..44)
        mh_in = (48.0, CY + side * 8.2, 42.6)
        mh_out = (45.6, CY + side * 10.6, 43.7)
        before = vol.occ.copy()
        vol.tapered_limb(mh_in, mh_out, 1.3, 1.15, RAMP_DARK[1], material=art.MAT_SATIN)
        paint_new(before, G_DARK)

    # 8. LARGE UPSWEPT MATTE-BLACK MUFFLER (x=1..26, right side +y, tip exact at MUFFLER_ATTACH = (1, 18, 14.5))
    before = vol.occ.copy()
    # Exhaust header pipe tucking out from right lower engine
    vol.tapered_limb((26.0, CY + 4.8, 7.8), (18.5, CY + 5.6, 8.8), 1.25, 1.45, RAMP_DARK[1], material=art.MAT_SATIN)
    # Chunky steeply upswept matte-black Aerox canister (x=18.5..4.0, rising from z=8.8 to z=15.0)
    vol.tapered_limb((18.5, CY + 5.8, 8.8), (4.0, CY + 6.0, 15.0), 2.15, 2.35, RAMP_DARK[1], material=art.MAT_MATTE)
    paint_new(before, G_DARK)
    # Sculpted outer heat-shield ridge along canister side for extra 3/4 depth readability
    before = vol.occ.copy()
    vol.tapered_limb((15.5, CY + 7.2, 10.0), (6.5, CY + 7.3, 14.0), 1.1, 1.15, RAMP_SEAT[1], material=art.MAT_SATIN)
    paint_new(before, G_SEAT)
    # Brushed metallic exhaust end-cap tapering into exact nozzle coordinate (1, 18, 14.5)
    before = vol.occ.copy()
    vol.tapered_limb((4.2, CY + 6.0, 15.0), (1.0, CY + 6.0, 14.5), 2.0, 1.55, RAMP_METAL[1], material=art.MAT_CHROME)
    paint_new(before, G_METAL)
    # Dark recessed exhaust opening right at nozzle center (1, 18, 14.5)
    vol.set(1, int(CY + 6), 14, RAMP_DARK[0], material=art.MAT_MATTE)
    vol.set(1, int(CY + 6), 15, RAMP_DARK[0], material=art.MAT_MATTE)
    gid[14:16, int(CY + 6), 1] = G_DARK

    # 9. RIDER: FULL-FACE WHITE HELMET + PURPLE STRIPE + VISOR + PURPLE JACKET + LEGS + SNEAKERS
    if include_rider:
        # Rider torso (purple hoodie/jacket leaning forward from low dual-stepped saddle bucket)
        for i in range(13):
            t = i / 12.0
            tx = 32.5 + t * 5.8
            tz = 27.2 + t * 11.4
            rx = 3.6 + 0.8 * math.sin(t * math.pi)
            ry = 4.6 + 1.1 * math.sin(t * math.pi)
            before = vol.occ.copy()
            vol.ellipsoid(tx, CY, tz, rx, ry, 2.1, RAMP_JACKET[1], material=art.MAT_MATTE)
            paint_new(before, G_JACKET)

        # Rider arms reaching from shoulders to swept-back handlebar grips
        for side in (-1.0, 1.0):
            before = vol.occ.copy()
            sh_pt = (38.0, CY + side * 4.8, 37.2)
            el_pt = (43.5, CY + side * 6.4, 35.6)
            gr_pt = (49.6, CY + side * 8.0, 36.0)
            vol.tapered_limb(sh_pt, el_pt, 1.9, 1.7, RAMP_JACKET[1], material=art.MAT_MATTE)
            vol.tapered_limb(el_pt, gr_pt, 1.7, 1.45, RAMP_JACKET[1], material=art.MAT_MATTE)
            paint_new(before, G_JACKET)
            # Dark riding gloves gripping handlebars
            before = vol.occ.copy()
            vol.ellipsoid(49.6, CY + side * 8.1, 36.0, 1.6, 1.6, 1.5, RAMP_DARK[1], material=art.MAT_MATTE)
            paint_new(before, G_DARK)

        # Rider legs (contrasting slate-denim pants) + crisp off-white sneakers with purple accent planted on footboards
        # Seated pelvis/waist resting squarely in the low rider seat bucket (z=25..28)
        paint_box(31, 36, CY - 4.7, CY + 4.7, 25, 28, G_PANTS, material=art.MAT_MATTE)
        for side in (-1.0, 1.0):
            hip = (34.2, CY + side * 4.8, 26.6)
            knee = (44.6, CY + side * 6.5, 22.8)
            ankle = (43.4, CY + side * 6.2, 16.0)
            before = vol.occ.copy()
            # Thigh extending forward from low saddle into V-cut leg bay
            vol.tapered_limb(hip, knee, 2.35, 2.05, RAMP_PANTS[1], material=art.MAT_MATTE)
            # Sculpted bent knee joint bulb (reads clearly from side & front +90 deg)
            vol.ellipsoid(knee[0] + 0.3, knee[1] + side * 0.15, knee[2], 2.1, 2.0, 2.0, RAMP_PANTS[1], material=art.MAT_MATTE)
            # Calf / shin descending firmly into footboard bay
            vol.tapered_limb(knee, ankle, 2.0, 1.65, RAMP_PANTS[1], material=art.MAT_MATTE)
            paint_new(before, G_PANTS)

            # Crisp off-white sneakers planted squarely on footboard deck (z=12..16, clear of wheel_f well)
            sy = CY + side * 6.2
            # Dark grip rubber outsole touching footboard at z=12..13
            paint_box(41.0, 48.0, sy - 1.5, sy + 1.5, 12, 13, G_DARK, material=art.MAT_MATTE)
            # Main off-white sneaker upper & collar (z=13..15)
            paint_box(41.0, 47.5, sy - 1.6, sy + 1.6, 13, 15, G_SHOE, material=art.MAT_MATTE)
            # Forward tapered toe box (x=46.5..48.5, z=13..14)
            paint_box(46.5, 48.5, sy - 1.25, sy + 1.25, 13, 14, G_SHOE, material=art.MAT_MATTE)
            # Ankle collar / sneaker tongue meeting pant cuff cleanly
            paint_box(41.5, 44.8, sy - 1.45, sy + 1.45, 15, 16, G_SHOE, material=art.MAT_MATTE)
            # Crisp purple midsole stripe & heel tab accent (#6a00ff matching jacket & helmet)
            outer_y = sy + side * 1.6
            paint_box(42.0, 46.0, min(outer_y - side * 0.4, outer_y), max(outer_y - side * 0.4, outer_y), 13, 13, G_JACKET, material=art.MAT_SATIN)
            paint_box(41.0, 41.8, sy - 1.4, sy + 1.4, 13, 14, G_JACKET, material=art.MAT_SATIN)

        # Neck collar
        paint_box(35, 38, CY - 2.2, CY + 2.2, 38, 41, G_DARK, material=art.MAT_MATTE)

        # Full-face White Helmet (x=31..41, z=40..50, cleanly behind swept mirrors)
        before = vol.occ.copy()
        vol.ellipsoid(36.4, CY, 45.2, 5.2, 4.6, 4.9, RAMP_HELM[1], material=art.MAT_SATIN)
        # Slight sporty rear helmet aero spoiler
        vol.box(30, 32, CY - 2.4, CY + 2.4, 45, 47, col=RAMP_HELM[1], material=art.MAT_SATIN)
        paint_new(before, G_HELM)

        # Purple helmet racing stripes (center mohawk stripe + side accents)
        helm_vox = vol.occ & (gid == G_HELM)
        helm_stripe = helm_vox & (
            ((np.abs(yy - CY) <= 1.2) & (zz >= 46) & (xx <= 38))
            | ((np.abs(yy - CY) >= 3.2) & (xx >= 33) & (xx <= 36) & (zz >= 44) & (zz <= 47))
        )
        gid[helm_stripe] = G_JACKET
        vol.rgb[helm_stripe] = RAMP_JACKET[1]

        # Bold wrap-around dark tinted visor on front of helmet (x >= 37, z = 43..47)
        visor_mask = helm_vox & (xx >= 37) & (zz >= 43) & (zz <= 47) & (np.abs(yy - CY) <= 4.1)
        gid[visor_mask] = G_VISOR
        vol.rgb[visor_mask] = RAMP_VISOR[1]
        vol.mat[visor_mask] = art.MAT_GLASS

    # 10. EMISSIVE LIGHTS (swept twin LED headlight #f4f6ff, lower-wing amber sein #ffb020, sharp rear taillight #ff2a3c)
    # Apply 3-tone hue-shifted ramp shading first (skips emissives)
    apply_ramp_shading(vol, gid, ramps)

    # Add crisp blue-violet specular reflection pixel band on helmet visor & swept flyscreen visor
    visor_spec = (gid == G_VISOR) & vol.occ & (
        ((zz == 46) & (xx >= 40) & (yy >= CY - 2) & (yy <= CY + 1))
        | ((zz >= 37) & (zz <= 39) & (xx >= 50) & (xx <= 54) & (yy >= CY - 2) & (yy <= CY + 1))
    )
    vol.rgb[visor_spec] = RAMP_VISOR[2]

    # Add crisp matte-blue fairing crease highlight along top nose & cowl shoulder (#56b4ff)
    blue_ridge = (gid == G_BLUE) & vol.occ & (xx >= 50) & (xx <= 67) & (zz >= 25) & (np.abs(yy - CY) <= 4.8)
    top_b = np.zeros_like(vol.occ)
    top_b[:-1] = ~vol.occ[1:]
    vol.rgb[blue_ridge & top_b] = RAMP_BLUE[2]

    # Stamp EMISSIVE lamps cleanly on the outer shell so dark mode lights them up!
    # Aggressive twin swept-back squinted LED Headlights (#f4f6ff) separated by a sharp center nose bridge
    for side in (-1.0, 1.0):
        for step in range(8):
            hx = 67 - step
            hz = int(round(25.2 + step * 0.65))
            hy0 = CY + side * (2.0 + step * 0.34)
            for dy in (-0.45, 0.45):
                yi = int(round(hy0 + dy))
                if abs(yi - CY) < 1.5:
                    continue
                for dz in (0, 1):
                    if 0 <= hx < W and 0 <= yi < L and 0 <= hz + dz < H and vol.occ[hz + dz, yi, hx]:
                        vol.set(hx, yi, hz + dz, EMI_HEADLIGHT, emissive=True, material=art.MAT_GLASS)
        # Sharp outer-corner DRL slit glow right near the beak tip (keeps center bridge dark/blue)
        vol.box(65, 67, CY + side * 2.2 - 0.4, CY + side * 2.2 + 0.4, 25, 26, col=EMI_HEADLIGHT, emissive=True, material=art.MAT_GLASS)

    # Amber turn signals / sein (#ffb020) tucked on lower front side wings (x=57..60, z=20..22, matching Aerox photo)
    for side in (-1.0, 1.0):
        sy = int(round(CY + side * 4.5))
        vol.box(57, 60, sy, sy + (1 if side > 0 else -1), 20, 21, col=EMI_SEIN, emissive=True, material=art.MAT_GLASS)

    # Sharp red LED Taillight (#ff2a3c) at upswept rear tail tip (x=2..4, z=28..30)
    vol.box(2, 4, CY - 1.8, CY + 1.8, 28, 30, col=EMI_TAILLIGHT, emissive=True, material=art.MAT_GLASS)

    # Gentle cavity AO inside wheel wells & under seat crevices (skips emissives)
    vol.compute_cavity_ao(strength=0.14)

    return vol


def export_wheel_phase_sheets(art, out_dir: Path) -> dict:
    """Export all 4 spinning phases (0..3) for wheel_f (w=5) and wheel_r (w=7) into packed phase sheets."""
    specs = [("wheel_f", 5), ("wheel_r", 7)]
    rows = []
    phase_meta: dict[str, dict] = {}
    max_w = 0
    total_h = 0

    for wname, w_width in specs:
        entries = []
        for p_idx in range(WHEEL_PHASES):
            wvol = build_aerox_wheel(art, p_idx, width=w_width, radius=WHEEL_RADIUS)
            zs, ys, xs = np.nonzero(wvol.occ)
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            z0, z1 = int(zs.min()), int(zs.max()) + 1
            rgba = wvol.to_rgba_volume()[z0:z1, y0:y1, x0:x1]
            norm = art.compute_normals(rgba)
            mat = wvol.to_material_volume()[z0:z1, y0:y1, x0:x1]
            s_strip = np.concatenate(list(rgba), axis=1)
            n_strip = np.concatenate(list(norm), axis=1)
            m_strip = np.concatenate(list(mat), axis=1)
            pw, pl, ph = int(x1 - x0), int(y1 - y0), int(z1 - z0)
            assert s_strip.shape == (pl, pw * ph, 4)
            rows.append((s_strip, n_strip, m_strip, pl, pw * ph))
            entries.append({"phase": p_idx, "y": total_h, "w": pw, "l": pl, "h": ph})
            max_w = max(max_w, pw * ph)
            total_h += pl
        phase_meta[wname] = {"count": WHEEL_PHASES, "spokes": SPOKES, "phases": entries}

    a_s = np.zeros((total_h, max_w, 4), dtype=np.uint8)
    a_n = np.zeros((total_h, max_w, 4), dtype=np.uint8)
    a_m = np.zeros((total_h, max_w, 4), dtype=np.uint8)
    y_cur = 0
    for s_strip, n_strip, m_strip, pl, sw in rows:
        a_s[y_cur : y_cur + pl, :sw] = s_strip
        a_n[y_cur : y_cur + pl, :sw] = n_strip
        a_m[y_cur : y_cur + pl, :sw] = m_strip
        y_cur += pl

    Image.fromarray(a_s).save(out_dir / "wheel_phases_slices.png", optimize=True)
    Image.fromarray(a_n).save(out_dir / "wheel_phases_normals.png", optimize=True)
    Image.fromarray(a_m).save(out_dir / "wheel_phases_materials.png", optimize=True)

    return {
        "width": int(max_w),
        "height": int(total_h),
        "slices": "wheel_phases_slices.png",
        "normals": "wheel_phases_normals.png",
        "materials": "wheel_phases_materials.png",
        "wheels": phase_meta,
    }


def export_aerox_variant(
    art,
    art_path: Path,
    out_dir: Path,
    preview_path: Path,
    *,
    include_rider: bool,
) -> dict:
    """Export one Aerox rig variant (with or without rider), pack atlas, validate via articulate --check."""
    out_dir.mkdir(parents=True, exist_ok=True)
    for stale in out_dir.glob("*.png"):
        stale.unlink()
    preview_path.parent.mkdir(parents=True, exist_ok=True)

    chassis_vol = build_aerox_chassis(art, include_rider=include_rider)
    wf_vol = build_aerox_wheel(art, 0, width=5, radius=WHEEL_RADIUS)
    wr_vol = build_aerox_wheel(art, 0, width=7, radius=WHEEL_RADIUS)

    # Compute exact placement origins so each wheel sits centered at (axle_x, CY, AXLE_Z) touching z=0
    wf_cx = (wf_vol.W - 1) * 0.5
    wf_cy = (wf_vol.L - 1) * 0.5
    wr_cx = (wr_vol.W - 1) * 0.5
    wr_cy = (wr_vol.L - 1) * 0.5

    wf_origin = (FRONT_AXLE_X - wf_cx, CY - wf_cy, 0.0)
    wr_origin = (REAR_AXLE_X - wr_cx, CY - wr_cy, 0.0)

    parts_meta = [
        art.export_part(
            chassis_vol,
            out_dir,
            "chassis",
            pivot=((W - 1) * 0.5, CY, 0.0),
            origin=(0.0, 0.0, 0.0),
            axis=None,
            attach=MUFFLER_ATTACH,
            export_normals=True,
            export_emissive=True,
            export_materials=True,
        ),
        art.export_part(
            wf_vol,
            out_dir,
            "wheel_f",
            pivot=(FRONT_AXLE_X, CY, AXLE_Z),
            origin=wf_origin,
            axis="z",
            parent="chassis",
            limits=(-22.0, 22.0),
            export_normals=True,
            export_emissive=False,
            export_materials=True,
        ),
        art.export_part(
            wr_vol,
            out_dir,
            "wheel_r",
            pivot=(REAR_AXLE_X, CY, AXLE_Z),
            origin=wr_origin,
            axis="y",
            parent="chassis",
            limits=(-360.0, 360.0),
            export_normals=True,
            export_emissive=False,
            export_materials=True,
        ),
    ]

    rig_path = art.write_rig_manifest(out_dir, parts_meta, (W, L, H))

    # Export 4-phase spinning wheel atlas & enrich rig.json with facing, attachments, wheelPhases
    wheel_phases = export_wheel_phase_sheets(art, out_dir)
    rig = json.loads(rig_path.read_text(encoding="utf-8"))
    cx, cy, cz = rig["center"]
    rig["facing"] = "+x"
    rig["attachments"] = {
        "muffler": {
            "part": "chassis",
            "local": list(MUFFLER_ATTACH),
            "world": [
                round(MUFFLER_ATTACH[0] - cx, 3),
                round(MUFFLER_ATTACH[1] - cy, 3),
                round(MUFFLER_ATTACH[2] - cz, 3),
            ],
            "dir": [-1.0, 0.18, 0.15],
            "bike2dRef": [1, 38],
        }
    }
    rig["wheelPhases"] = wheel_phases
    rig_path.write_text(json.dumps(rig, indent=2) + "\n", encoding="utf-8")

    # Run articulate.py --check --atlas --preview
    cmd = [
        sys.executable,
        str(art_path),
        str(rig_path),
        "--check",
        "--atlas",
        "--preview",
        str(preview_path),
    ]
    print("Running:", " ".join(cmd))
    res = subprocess.run(cmd, check=False, text=True, capture_output=True)
    if res.stdout:
        print(res.stdout.strip())
    if res.stderr:
        print(res.stderr.strip(), file=sys.stderr)
    if res.returncode != 0:
        raise SystemExit(res.returncode)

    # Assert sheet.width % slice_count === 0 for every exported strip & atlas
    rig_final = json.loads(rig_path.read_text(encoding="utf-8"))
    for p in rig_final["parts"]:
        h = int(p["h"])
        for key in ("slices", "normals", "emissive", "materials"):
            fn = p.get(key)
            if not fn:
                continue
            with Image.open(out_dir / fn) as im:
                assert im.width % h == 0, f"{fn}: width {im.width} % {h} != 0"
                assert im.width == int(p["w"]) * h, f"{fn}: width {im.width} != {p['w']}*{h}"
    # Check packed wheel_phases sheets (all wheel phases share same slice count)
    wh = wheel_phases["wheels"]["wheel_f"]["phases"][0]["h"]
    for key in ("slices", "normals", "materials"):
        with Image.open(out_dir / wheel_phases[key]) as im:
            assert im.width % wh == 0, f"{wheel_phases[key]}: width {im.width} % {wh} != 0"
    # Check main atlas width % chassis slice count
    ch_h = rig_final["parts"][0]["h"]
    for key in ("slices", "normals", "emissive", "materials"):
        fn = rig_final["atlas"].get(key)
        if fn:
            with Image.open(out_dir / fn) as im:
                assert im.width % ch_h == 0, f"{fn}: width {im.width} % {ch_h} != 0"

    return rig_final


def main() -> None:
    art, art_path = load_articulate()
    print(f"Using articulate from: {art_path}")

    rig_rider = export_aerox_variant(art, art_path, OUT_DIR, PREVIEW_PATH, include_rider=True)
    rig_empty = export_aerox_variant(art, art_path, OUT_DIR_EMPTY, PREVIEW_PATH_EMPTY, include_rider=False)

    # Verify pixel-exact swap invariance between rider and riderless Aerox rigs
    assert rig_rider["bounds"] == rig_empty["bounds"], "bounds mismatch between aerox and aerox-empty"
    assert rig_rider["center"] == rig_empty["center"], "center mismatch between aerox and aerox-empty"
    assert rig_rider["attachments"] == rig_empty["attachments"], "attachments mismatch"
    assert rig_empty["parts"][0].get("emissive") == "chassis_emissive.png", "aerox-empty missing emissive strip"
    assert rig_empty["parts"][0]["voxels"] < rig_rider["parts"][0]["voxels"], "aerox-empty should have fewer voxels than aerox"
    for idx in (1, 2):
        for field in ("name", "w", "l", "h", "offset", "pivot", "axis"):
            assert rig_rider["parts"][idx][field] == rig_empty["parts"][idx][field], (
                f"wheel part[{idx}].{field} mismatch"
            )

    print("Aerox (+rider & empty) build & assertions OK.")


if __name__ == "__main__":
    main()
