"""Load sprite-stacking's articulate module (skill path first, local _vendor fallback)."""
from __future__ import annotations

import importlib.util
import os
import sys
from pathlib import Path

SKILL_SCRIPTS = Path(
    os.environ.get("SPRITE_STACKING_SCRIPTS", r"C:\Users\Afrel\.agents\skills\sprite-stacking\scripts")
)
VENDOR_DIR = Path(__file__).resolve().parent / "_vendor"


def load_articulate():
    for folder in (SKILL_SCRIPTS, VENDOR_DIR):
        target = folder / "articulate.py"
        try:
            if not target.is_file():
                continue
            target.read_bytes()[:1]  # verify readable inside sandbox
        except OSError:
            continue
        sdir = str(folder)
        if sdir not in sys.path:
            sys.path.insert(0, sdir)
        spec = importlib.util.spec_from_file_location("articulate", target)
        mod = importlib.util.module_from_spec(spec)
        assert spec and spec.loader
        spec.loader.exec_module(mod)
        return mod, target
    raise RuntimeError(f"Could not load articulate.py from {SKILL_SCRIPTS} or {VENDOR_DIR}")
