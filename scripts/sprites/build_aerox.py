#!/usr/bin/env python3
"""Build Hero Articulated Multi-Part 3D Yamaha Aerox (+ Rider and Empty) sprite-stack rigs for rv-yk.

Native nose axis: +x (facing right), matching BIKE (72x53) in components/hero/pixels.ts.
Parts in rig.json:
  - chassis : (optional rider + helmet + visor) + blue/purple fairing + stripes + brown seat + right muffler + emissive lights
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
RAMP_SEAT = ((87, 68, 48), (122, 104, 70), (168, 146, 104))     # #574430 -> #7a6846 -> #a89268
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

    # 1. LOWER MECHANICAL CHASSIS / UNDERBELLY / FOOTBOARD / CVT CASE (x=12..54, z=6..21)
    def underbelly_prof(u: float):
        x = 12.0 + u * 42.0
        if x < 18:
            t = (x - 12.0) / 6.0
            return (3.8 + 1.8 * t, 9.0 - 2.5 * t, 19.0)
        if x < 44:
            return (5.8, 6.0, 20.0)
        t = (x - 44.0) / 10.0
        return (5.8 - 2.0 * t, 6.0 + 5.5 * t, 20.0)

    before = vol.occ.copy()
    vol.loft(underbelly_prof, 12, 54, axis="x", center=CY, col=RAMP_DARK[1], material=art.MAT_MATTE)
    paint_new(before, G_DARK)

    # Metallic silver CVT cover on left side (-y) and subtle engine ribs
    paint_box(16, 31, 6, 7, 9, 14, G_METAL, material=art.MAT_SATIN)

    # 2. SCULPTED SPORT BODY FAIRING (REAR PURPLE TAIL -> MID/FRONT ROYAL BLUE COWL)
    # Single continuous loft along x=3..69 to preserve clean streamlined taper (no mid-span flare)
    def body_prof(u: float):
        x = 3.0 + u * 66.0
        if x < 14.0:
            # Sleek sharp Aerox rear tail
            t = (x - 3.0) / 11.0
            hw = 2.6 + 3.4 * (t ** 0.75)
            zb = 25.0 - 5.0 * t
            zt = 29.0 + 1.5 * t
            return (hw, zb, zt, 0.30, 0.28)
        if x < 34.0:
            # Rear side cowl tapering cleanly into rider hip section so thighs sit proud
            t = (x - 14.0) / 20.0
            hw = 5.6 + 0.6 * math.sin(t * math.pi * 0.6)
            zb = 20.0 - 2.0 * t
            zt = 30.5 - 3.0 * t
            return (hw, zb, zt, 0.22, 0.25)
        if x < 50.0:
            # Slimmer mid-section (carved below into open footboard leg bays + central spine tunnel)
            t = (x - 34.0) / 16.0
            hw = 6.1 - 0.2 * t
            zb = 18.0 - 3.0 * t
            zt = 27.5 + 4.5 * t
            return (hw, zb, zt, 0.20, 0.22)
        # Aggressive forward-swept Aerox front cowl & V-nose beak (trim width so knees & shoes show at +90 deg)
        t = (x - 50.0) / 19.0
        hw = 5.9 * (1.0 - 0.69 * (t ** 1.35))
        zb = 17.5 + 5.5 * (t ** 1.15)
        zt = 32.0 - 7.0 * (t ** 1.25)
        return (max(1.8, hw), zb, zt, 0.24, 0.30)

    before = vol.occ.copy()
    vol.loft(body_prof, 3, 69, axis="x", center=CY, col=RAMP_BLUE[1], material=art.MAT_SATIN)
    # Split body material into Rear Purple (x <= 28, diagonal seam) and Front Royal Blue (x > 28)
    zz, yy, xx = np.mgrid[0:H, 0:L, 0:W]
    body_new = vol.occ & ~before
    rear_mask = body_new & ((xx <= 22) | ((xx <= 33) & (zz >= 20 + (xx - 22) * 0.75)))
    blue_mask = body_new & ~rear_mask
    gid[rear_mask] = G_REAR
    gid[blue_mask] = G_BLUE
    vol.rgb[rear_mask] = RAMP_REAR[1]
    vol.rgb[blue_mask] = RAMP_BLUE[1]

    # Sculpt authentic Aerox open footboard leg bays (x=35..49, z=14..29) so legs & sneakers read cleanly
    vol.box(35, 49, CY - 8.0, CY + 8.0, 14, 29, fill=False)
    gid[~vol.occ] = 0
    # Lower footboard deck & side step platform right beneath rider sneakers (z=10..13)
    paint_box(35, 49, CY - 7.2, CY + 7.2, 10, 13, G_DARK, material=art.MAT_MATTE)
    # Subtle royal-blue lower fairing sill bridging rear cowl to front nose along footboard outer edge
    for side in (-1.0, 1.0):
        sy0 = CY + side * 6.2
        sy1 = CY + side * 7.2
        paint_box(35, 49, min(sy0, sy1), max(sy0, sy1), 10, 11, G_BLUE, material=art.MAT_SATIN)
    # Central sporty Aerox backbone spine tunnel between left & right legs (x=35..50, y=CY+-2.6)
    paint_box(35, 50, CY - 2.6, CY + 2.6, 14, 22, G_DARK, material=art.MAT_MATTE)
    paint_box(38, 50, CY - 1.6, CY + 1.6, 22, 23, G_BLUE, material=art.MAT_SATIN)

    # 3. CARVE HOLLOW WHEEL WELLS (prevents tire clipping at all angles + steers cleanly)
    # Carve full transverse width around both axles so motorcycle tires sit cleanly inside hollow arches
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
    # Sync gid on carved liner voxels
    gid[~vol.occ] = 0

    # Front aero fender hugging above the front tire (x=52..65, z=17..20)
    for x in range(52, 65):
        dx = x - FRONT_AXLE_X
        z_arch = AXLE_Z + math.sqrt(max(1.0, (WHEEL_RADIUS + 2.0) ** 2 - dx * dx * 0.75))
        zf = int(round(z_arch))
        if 16 <= zf <= 21:
            paint_box(x, x, CY - 3.0, CY + 3.0, zf, zf + 1, G_BLUE, material=art.MAT_SATIN)

    # 4. BOLD RED/ORANGE RACING STRIPES + SIDE INTAKE VENTS ON EXISTING FAIRING SURFACE
    # Diagonal rear-to-mid racing stripe (matches R in BIKE)
    stripe_rear = (
        vol.occ
        & (xx >= 6) & (xx <= 35)
        & (np.abs(yy - CY) >= 3.2)
        & (np.abs((zz - 25.5) + (xx - 8.0) * 0.14) <= 1.25)
    )
    # Forward-angled shark-gill racing slash on blue front fairing (x=50..59, z=19..28)
    stripe_front = (
        vol.occ
        & (xx >= 50) & (xx <= 59)
        & (np.abs(yy - CY) >= 3.4)
        & (np.abs((zz - 19.0) - (xx - 50.0) * 0.85) <= 1.15)
    )
    stripe_mask = stripe_rear | stripe_front
    gid[stripe_mask] = G_STRIPE
    vol.rgb[stripe_mask] = RAMP_STRIPE[1]
    vol.mat[stripe_mask] = art.MAT_SATIN

    # Recessed dark radiator side intakes on lower front blue cheeks (x=55..62, z=18..21)
    intake = vol.occ & (xx >= 55) & (xx <= 62) & (zz >= 18) & (zz <= 21) & (np.abs(yy - CY) >= 3.5)
    gid[intake] = G_DARK
    vol.rgb[intake] = RAMP_DARK[0]
    vol.mat[intake] = art.MAT_MATTE

    # 5. STEPPED TWO-TIER SPORT SEAT (dark rear pillion + warm brown rider saddle)
    # Rear pillion pad (x=10..23, z=28..32)
    before = vol.occ.copy()
    vol.rrect_prism(10, 23, CY - 4.2, CY + 4.2, 28, 32, r=2.0, col=RAMP_DARK[1], taper_top=1.0, material=art.MAT_MATTE)
    paint_new(before, G_DARK)
    # Warm brown stitched rider saddle (x=22..40, z=25..31 — clearly readable behind rider's hips)
    before = vol.occ.copy()
    vol.rrect_prism(22, 40, CY - 4.6, CY + 4.6, 25, 31, r=2.0, col=RAMP_SEAT[1], taper_top=1.0, material=art.MAT_MATTE)
    paint_new(before, G_SEAT)

    # 6. FRONT TELESCOPIC FORKS, REAR SWINGARM, TWIN SHOCKS & AXLE HUB PINS
    # Front fork legs (y = CY +- 3.6, flanking 5-wide front tire y=10..14 cleanly with bold chrome gleam)
    for side in (-1.0, 1.0):
        fy = CY + side * 3.6
        before = vol.occ.copy()
        vol.tapered_limb((FRONT_AXLE_X, fy, AXLE_Z), (52.5, fy, 30.0), 1.2, 1.25, RAMP_METAL[1], material=art.MAT_CHROME)
        paint_new(before, G_METAL)
        # Rear swingarm + twin angled rear shocks (y = CY +- 4.5, flanking 7-wide rear tire y=9..15 cleanly)
        ry = CY + side * 4.5
        before = vol.occ.copy()
        vol.tapered_limb((REAR_AXLE_X, ry, AXLE_Z), (26.0, ry, 11.5), 1.1, 1.25, RAMP_DARK[1], material=art.MAT_MATTE)
        paint_new(before, G_DARK)
        before = vol.occ.copy()
        vol.tapered_limb(
            (REAR_AXLE_X + 1.0, ry, AXLE_Z + 2.0),
            (20.0, ry, 23.0),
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

    # 7. HANDLEBARS, DASHBOARD CLUSTER & SMOKED SPORT WINDSHIELD
    # Steering head + cockpit cowl
    paint_box(49, 56, CY - 3.5, CY + 3.5, 29, 34, G_BLUE, material=art.MAT_SATIN)
    # Smoked tinted sport windshield (V/v in BIKE: x=54..59, z=33..38)
    for step in range(6):
        wx = 58 - step * 0.7
        wz = 33 + step
        paint_box(wx - 1.0, wx + 0.5, CY - 3.2 + step * 0.25, CY + 3.2 - step * 0.25, wz, wz, G_VISOR, material=art.MAT_GLASS)
    # Wide symmetric handlebars + rubber grips (y = CY +- 9.5)
    before = vol.occ.copy()
    vol.tapered_limb((51.5, CY - 9.5, 35.0), (52.5, CY, 34.5), 1.1, 1.15, RAMP_DARK[1], material=art.MAT_MATTE)
    vol.tapered_limb((52.5, CY, 34.5), (51.5, CY + 9.5, 35.0), 1.15, 1.1, RAMP_DARK[1], material=art.MAT_MATTE)
    paint_new(before, G_DARK)
    # Sleek sport mirrors on 2px stalks (compact profile, >= 2px wide so zero thin_part blinking)
    for side in (-1.0, 1.0):
        my = CY + side * 7.8
        paint_box(51, 52, my - 0.6, my + 0.6, 36, 38, G_DARK, material=art.MAT_MATTE)
        paint_box(50, 52, my - 1.2, my + 1.2, 38, 39, G_DARK, material=art.MAT_SATIN)

    # 8. UPSWEPT RIGHT-SIDE MUFFLER (y = CY+5 .. CY+7, nozzle tip at MUFFLER_ATTACH = (1, 18, 14.5))
    before = vol.occ.copy()
    # Exhaust header pipe from engine right side to canister
    vol.tapered_limb((24.0, CY + 5.0, 9.0), (14.0, CY + 5.8, 11.5), 1.2, 1.4, RAMP_DARK[1], material=art.MAT_SATIN)
    # Angled sport muffler canister
    vol.tapered_limb((14.0, CY + 5.8, 11.5), (3.0, CY + 6.0, 14.5), 1.85, 2.0, RAMP_DARK[1], material=art.MAT_SATIN)
    paint_new(before, G_DARK)
    # Brushed metal exhaust end-cap & tip at x=1..3, y=17..19, z=14..16 (matches SS at (1, 38) in BIKE!)
    before = vol.occ.copy()
    vol.tapered_limb((3.2, CY + 6.0, 14.5), (1.0, CY + 6.0, 14.5), 1.75, 1.55, RAMP_METAL[1], material=art.MAT_CHROME)
    paint_new(before, G_METAL)
    # Dark recessed exhaust opening right at nozzle center (1, 18, 14.5)
    vol.set(1, int(CY + 6), 14, RAMP_DARK[0], material=art.MAT_MATTE)
    vol.set(1, int(CY + 6), 15, RAMP_DARK[0], material=art.MAT_MATTE)
    gid[14:16, int(CY + 6), 1] = G_DARK

    # 9. RIDER: FULL-FACE WHITE HELMET + PURPLE STRIPE + VISOR + PURPLE JACKET + LEGS + SNEAKERS
    if include_rider:
        # Rider torso (purple hoodie/jacket leaning dynamically forward into wind)
        for i in range(13):
            t = i / 12.0
            tx = 33.5 + t * 5.8
            tz = 29.0 + t * 11.2
            rx = 3.6 + 0.8 * math.sin(t * math.pi)
            ry = 4.6 + 1.1 * math.sin(t * math.pi)
            before = vol.occ.copy()
            vol.ellipsoid(tx, CY, tz, rx, ry, 2.1, RAMP_JACKET[1], material=art.MAT_MATTE)
            paint_new(before, G_JACKET)

        # Rider arms reaching from shoulders to handlebar grips
        for side in (-1.0, 1.0):
            before = vol.occ.copy()
            sh_pt = (39.0, CY + side * 4.8, 38.2)
            el_pt = (44.5, CY + side * 6.4, 35.8)
            gr_pt = (51.0, CY + side * 7.8, 35.2)
            vol.tapered_limb(sh_pt, el_pt, 1.9, 1.7, RAMP_JACKET[1], material=art.MAT_MATTE)
            vol.tapered_limb(el_pt, gr_pt, 1.7, 1.45, RAMP_JACKET[1], material=art.MAT_MATTE)
            paint_new(before, G_JACKET)
            # Dark riding gloves on grips
            before = vol.occ.copy()
            vol.ellipsoid(51.2, CY + side * 8.0, 35.2, 1.6, 1.6, 1.5, RAMP_DARK[1], material=art.MAT_MATTE)
            paint_new(before, G_DARK)

        # Rider legs (contrasting slate-denim pants) + crisp off-white sneakers with purple accent planted on footboards
        # Seated pelvis/waist anchor connecting jacket hem to thighs cleanly
        paint_box(33, 37, CY - 4.8, CY + 4.8, 27, 29, G_PANTS, material=art.MAT_MATTE)
        for side in (-1.0, 1.0):
            hip = (35.5, CY + side * 4.9, 28.0)
            knee = (45.2, CY + side * 6.8, 23.6)
            ankle = (43.8, CY + side * 6.4, 16.5)
            before = vol.occ.copy()
            # Thigh resting over brown saddle, extending forward & slightly outward
            vol.tapered_limb(hip, knee, 2.35, 2.1, RAMP_PANTS[1], material=art.MAT_MATTE)
            # Sculpted bent knee joint bulb (reads clearly from side & front +90 deg)
            vol.ellipsoid(knee[0] + 0.3, knee[1] + side * 0.15, knee[2], 2.15, 2.05, 2.05, RAMP_PANTS[1], material=art.MAT_MATTE)
            # Calf / shin descending firmly into footboard bay
            vol.tapered_limb(knee, ankle, 2.05, 1.65, RAMP_PANTS[1], material=art.MAT_MATTE)
            paint_new(before, G_PANTS)

            # Crisp off-white sneakers planted squarely on footboard deck (z=13..17, clear of wheel_f well)
            sy = CY + side * 6.5
            # Dark grip rubber outsole touching footboard at z=13
            paint_box(41.5, 48.5, sy - 1.55, sy + 1.55, 13, 13, G_DARK, material=art.MAT_MATTE)
            # Main off-white sneaker upper & collar (z=14..16)
            paint_box(41.5, 48.0, sy - 1.65, sy + 1.65, 14, 16, G_SHOE, material=art.MAT_MATTE)
            # Forward tapered toe box (x=47..49, z=14..15)
            paint_box(47.0, 49.0, sy - 1.3, sy + 1.3, 14, 15, G_SHOE, material=art.MAT_MATTE)
            # Ankle collar / sneaker tongue meeting pant cuff cleanly
            paint_box(42.0, 45.2, sy - 1.5, sy + 1.5, 16, 17, G_SHOE, material=art.MAT_MATTE)
            # Crisp purple midsole stripe & heel tab accent (#6a00ff matching jacket & helmet)
            outer_y = sy + side * 1.65
            paint_box(42.5, 46.5, min(outer_y - side * 0.4, outer_y), max(outer_y - side * 0.4, outer_y), 14, 14, G_JACKET, material=art.MAT_SATIN)
            paint_box(41.5, 42.3, sy - 1.45, sy + 1.45, 14, 15, G_JACKET, material=art.MAT_SATIN)

        # Neck collar
        paint_box(36, 39, CY - 2.2, CY + 2.2, 40, 42, G_DARK, material=art.MAT_MATTE)

        # Full-face White Helmet (x=32..42, z=41..51)
        before = vol.occ.copy()
        vol.ellipsoid(37.2, CY, 46.2, 5.2, 4.6, 4.9, RAMP_HELM[1], material=art.MAT_SATIN)
        # Slight sporty rear helmet aero spoiler
        vol.box(31, 33, CY - 2.4, CY + 2.4, 46, 48, col=RAMP_HELM[1], material=art.MAT_SATIN)
        paint_new(before, G_HELM)

        # Purple helmet racing stripes (h in BIKE: center mohawk stripe + side accents)
        helm_vox = vol.occ & (gid == G_HELM)
        helm_stripe = helm_vox & (
            ((np.abs(yy - CY) <= 1.2) & (zz >= 47) & (xx <= 39))
            | ((np.abs(yy - CY) >= 3.2) & (xx >= 34) & (xx <= 37) & (zz >= 45) & (zz <= 48))
        )
        gid[helm_stripe] = G_JACKET
        vol.rgb[helm_stripe] = RAMP_JACKET[1]

        # Bold wrap-around dark tinted visor on front of helmet (x >= 38, z = 44..48)
        visor_mask = helm_vox & (xx >= 38) & (zz >= 44) & (zz <= 48) & (np.abs(yy - CY) <= 4.1)
        gid[visor_mask] = G_VISOR
        vol.rgb[visor_mask] = RAMP_VISOR[1]
        vol.mat[visor_mask] = art.MAT_GLASS

    # 10. EMISSIVE LIGHTS (headlight #f4f6ff, sein #ffb020, taillight #ff2a3c)
    # Apply 3-tone hue-shifted ramp shading first (skips emissives)
    apply_ramp_shading(vol, gid, ramps)

    # Add crisp blue-violet specular reflection pixel band on helmet visor & windshield
    visor_spec = (gid == G_VISOR) & vol.occ & (
        ((zz == 47) & (xx >= 41) & (yy >= CY - 2) & (yy <= CY + 1))
        | ((zz == 36) & (xx >= 56) & (yy >= CY - 2) & (yy <= CY))
    )
    vol.rgb[visor_spec] = RAMP_VISOR[2]

    # Add crisp sky-blue fairing crease highlight along top nose & cowl shoulder (#56b4ff)
    blue_ridge = (gid == G_BLUE) & vol.occ & (xx >= 50) & (xx <= 66) & (zz >= 26) & (np.abs(yy - CY) <= 4.5)
    top_b = np.zeros_like(vol.occ)
    top_b[:-1] = ~vol.occ[1:]
    vol.rgb[blue_ridge & top_b] = RAMP_BLUE[2]

    # Now stamp EMISSIVE lamps cleanly on the outer shell so dark mode lights them up!
    # Dual aggressive V-shaped LED Headlights (#f4f6ff) on front cowl (x=63..68, z=22..27)
    for side in (-1.0, 1.0):
        for step in range(5):
            hx = 64 + step
            hz = 26 - step // 2
            hy0 = CY + side * (1.8 + (4 - step) * 0.45)
            for dy in (-0.6, 0.6):
                yi = int(round(hy0 + dy))
                for dz in (0, 1):
                    if 0 <= hx < W and 0 <= yi < L and 0 <= hz + dz < H and vol.occ[hz + dz, yi, hx]:
                        vol.set(hx, yi, hz + dz, EMI_HEADLIGHT, emissive=True, material=art.MAT_GLASS)
        # Ensure front beak tip has glowing headlight face even where tapered
        vol.box(65, 68, CY + side * 2.0 - 0.5, CY + side * 2.0 + 0.5, 23, 25, col=EMI_HEADLIGHT, emissive=True, material=art.MAT_GLASS)

    # Amber turn signals / sein (#ffb020) on lower front cheeks (matches Y at x=66..67, z=21 in BIKE)
    for side in (-1.0, 1.0):
        sy = int(round(CY + side * 3.8))
        vol.box(64, 66, sy, sy + (1 if side > 0 else -1), 20, 21, col=EMI_SEIN, emissive=True, material=art.MAT_GLASS)

    # Sharp red LED Taillight (#ff2a3c) at rear tail tip (matches r at x=2..3, z=28..29 in BIKE)
    vol.box(2, 4, CY - 2.0, CY + 2.0, 27, 29, col=EMI_TAILLIGHT, emissive=True, material=art.MAT_GLASS)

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
