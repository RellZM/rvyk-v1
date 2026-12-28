"""Minimal vendored subset of sprite-stacking's views_to_slices.py (compute_normals, thin_runs).

Used as fallback when C:\\Users\\Afrel\\.agents\\skills\\sprite-stacking\\scripts is not readable.
"""
from __future__ import annotations

import numpy as np


def thin_runs(vol: np.ndarray, min_run: int = 3) -> list[tuple[int, int]]:
    """Slice ranges holding a part with no 2x2 block for at least min_run slices in a row."""
    thin = []
    for s in vol[..., 3] > 0:
        b = s[:-1, :-1] & s[1:, :-1] & s[:-1, 1:] & s[1:, 1:]
        block = np.zeros_like(s)
        for dy in (0, 1):
            for dx in (0, 1):
                block[dy : dy + b.shape[0], dx : dx + b.shape[1]] |= b
        seen, found = np.zeros_like(s), False
        for y0, x0 in zip(*np.nonzero(s)):
            if seen[y0, x0] or found:
                continue
            stack, seen[y0, x0], solid = [(y0, x0)], True, False
            while stack:
                y, x = stack.pop()
                solid |= bool(block[y, x])
                for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                    if 0 <= yy < s.shape[0] and 0 <= xx < s.shape[1] and s[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True
                        stack.append((yy, xx))
            found = not solid
        thin.append(found)
    runs, start = [], None
    for z, t in enumerate(thin + [False]):
        if t and start is None:
            start = z
        elif not t and start is not None:
            if z - start >= min_run:
                runs.append((start, z - 1))
            start = None
    return runs


def compute_normals(vol: np.ndarray) -> np.ndarray:
    """Estimate crisp outward 3D unit normals per occupied voxel, packed as RGBA uint8."""
    occ = (vol[..., 3] > 0).astype(np.float32)
    p = np.pad(occ, 1, mode="constant", constant_values=0.0)

    def smooth_x(a: np.ndarray) -> np.ndarray:
        return a[:, :, :-2] + 2.0 * a[:, :, 1:-1] + a[:, :, 2:]

    def smooth_y(a: np.ndarray) -> np.ndarray:
        return a[:, :-2, :] + 2.0 * a[:, 1:-1, :] + a[:, 2:, :]

    def smooth_z(a: np.ndarray) -> np.ndarray:
        return a[:-2, :, :] + 2.0 * a[1:-1, :, :] + a[2:, :, :]

    snz = smooth_x(smooth_y(p[:-2, :, :] - p[2:, :, :]))
    sny = smooth_x(smooth_z(p[:, :-2, :] - p[:, 2:, :]))
    snx = smooth_y(smooth_z(p[:, :, :-2] - p[:, :, 2:]))

    gnz = p[:-2, 1:-1, 1:-1] - p[2:, 1:-1, 1:-1]
    gny = p[1:-1, :-2, 1:-1] - p[1:-1, 2:, 1:-1]
    gnx = p[1:-1, 1:-1, :-2] - p[1:-1, 1:-1, 2:]

    nx = snx * 0.125 + gnx * 0.75
    ny = sny * 0.125 + gny * 0.75
    nz = snz * 0.125 + gnz * 0.75

    mag = np.sqrt(nx * nx + ny * ny + nz * nz)
    zero = mag < 1e-4
    if zero.any():
        open_x = (p[1:-1, 1:-1, :-2] == 0) & (p[1:-1, 1:-1, 2:] == 0)
        open_y = (p[1:-1, :-2, 1:-1] == 0) & (p[1:-1, 2:, 1:-1] == 0)
        open_z = (p[:-2, 1:-1, 1:-1] == 0) & (p[2:, 1:-1, 1:-1] == 0)
        nx = np.where(zero & open_x & ~open_z, 0.7071, nx)
        ny = np.where(zero & open_y & ~open_x & ~open_z, 0.7071, ny)
        nz = np.where(zero, np.where((open_x | open_y) & ~open_z, 0.7071, 1.0), nz)
        mag = np.sqrt(nx * nx + ny * ny + nz * nz)
        mag = np.where(mag < 1e-5, 1.0, mag)
    nx /= mag
    ny /= mag
    nz /= mag

    out = np.zeros_like(vol)
    solid = vol[..., 3] > 0
    out[solid, 0] = np.clip(np.round((nx[solid] * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out[solid, 1] = np.clip(np.round((ny[solid] * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out[solid, 2] = np.clip(np.round((nz[solid] * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out[solid, 3] = 255
    return out
