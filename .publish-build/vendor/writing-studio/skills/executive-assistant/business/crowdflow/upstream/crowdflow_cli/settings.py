"""User-tunable pipeline settings, read from `config.json` files.

This is the file that controls *how* a run is cast and simulated: how many
personas, how creative the model is allowed to be, how the realism budget is
set, how many personas run in parallel. Everything in it is optional.

Resolution, highest to lowest:

    1. the file named by `--settings PATH` or the `CROWDFLOW_SETTINGS` env var
    2. `./config.json` in the current directory
    3. `<user config dir>/config.json`
    4. built-in defaults (below)

Invalid values are skipped with a warning. `crowdflow init` scaffolds a fully
commented-free copy of DEFAULT_SETTINGS to edit.
"""

from __future__ import annotations

import copy
import json
import os
from functools import lru_cache
from pathlib import Path

from .config import user_config_dir

ALLOWED_AXES = {
    "budget", "incumbent", "authority", "burned", "unaware", "channel",
    "timing", "fit",
}

DEFAULT_SETTINGS = {
    "brief": {
        "temperature": 0.6,
        "max_tokens": 4000,
        "repair_attempts": 5,
    },
    "personas": {
        "count": 9,
        "temperature": 1.0,
        "max_tokens": 8000,
        "attention_range": [0.2, 0.6],
        "axes": [
            "budget", "incumbent", "authority", "burned", "unaware",
            "channel", "timing", "fit",
        ],
    },
    "simulation": {
        "temperature": 0.9,
        "max_tokens": 6000,
        "parallel": 1,
    },
    "realism": {
        "email": {"open": [0.20, 0.50], "reply": [0.00, 0.15]},
        "dm": {"open": [0.45, 0.90], "reply": [0.02, 0.25]},
    },
    "runs_dir": "runs",
}


class Settings:
    """Validated, merged settings plus which sections the user actually set."""

    def __init__(self, data: dict, present: frozenset[str],
                 warnings: list[str]):
        self.data = data
        self.present = present
        self.warnings = warnings

    def get(self, section: str, key: str, default=None):
        sec = self.data.get(section)
        if isinstance(sec, dict):
            return sec.get(key, default)
        return default

    def has(self, section: str) -> bool:
        return section in self.present


# --- validation --------------------------------------------------------------


def _clamp_int(value, lo: int, hi: int, warnings: list[str], section: str, key: str):
    try:
        v = int(value)
    except (TypeError, ValueError):
        warnings.append(f"config.json: {section}.{key} must be an integer")
        return None
    if v < lo or v > hi:
        warnings.append(f"config.json: {section}.{key} is {v}, clamped to "
                        f"[{lo}, {hi}]")
    return max(lo, min(hi, v))


def _clamp_float(value, lo: float, hi: float, warnings: list[str],
                 section: str, key: str):
    try:
        v = float(value)
    except (TypeError, ValueError):
        warnings.append(f"config.json: {section}.{key} must be a number 0-2")
        return None
    if v < lo or v > hi:
        warnings.append(f"config.json: {section}.{key} is {v}, clamped to "
                        f"[{lo}, {hi}]")
    return max(lo, min(hi, v))


def _clamp_range(value, lo: float, hi: float):
    try:
        vals = [float(x) for x in value]
        if len(vals) != 2:
            return None
        return [max(lo, min(hi, min(vals))), max(lo, min(hi, max(vals)))]
    except (TypeError, ValueError):
        return None


def _sanitize_key(section: str, key: str, value, warnings: list[str]) -> dict:
    if key == "temperature":
        v = _clamp_float(value, 0.0, 2.0, warnings, section, key)
        if v is None:
            return {}
        return {key: v}
    if key in ("max_tokens", "count", "repair_attempts", "parallel"):
        bounds = {"max_tokens": (100, 200000), "count": (1, 40),
                  "repair_attempts": (1, 10), "parallel": (1, 64)}
        v = _clamp_int(value, *bounds[key], warnings, section, key)
        if v is None:
            return {}
        return {key: v}
    if key in ("open", "reply", "attention_range"):
        v = _clamp_range(value, 0.0, 1.0)
        if v is None:
            warnings.append(f"config.json: {section}.{key} must be [low, high] in 0-1")
            return {}
        return {key: v}
    if key == "axes":
        if (not isinstance(value, list) or not value or
                not all(isinstance(a, str) and a in ALLOWED_AXES for a in value)):
            warnings.append(f"config.json: {section}.{key} must be a non-empty list "
                            f"from {sorted(ALLOWED_AXES)}")
            return {}
        return {key: list(value)}
    warnings.append(f"config.json: unknown setting \"{section}.{key}\" - ignored")
    return {}


def _sanitize_section(section: str, value, warnings: list[str]) -> dict:
    if not isinstance(value, dict):
        warnings.append(f"config.json: section \"{section}\" must be an object")
        return {}
    out: dict = {}
    for key, val in value.items():
        out.update(_sanitize_key(section, key, val, warnings))
    return out


def _apply_file(path: Path, data: dict, present: set, warnings: list[str]) -> None:
    try:
        text = path.read_text(encoding="utf-8-sig")
    except OSError as exc:
        warnings.append(f"could not read {path}: {exc}")
        return
    try:
        obj = json.loads(text)
    except ValueError as exc:
        warnings.append(f"{path} is not valid JSON: {exc}")
        return
    if not isinstance(obj, dict):
        warnings.append(f"{path} must be a JSON object")
        return

    for key, value in obj.items():
        if key == "runs_dir":
            if isinstance(value, str) and value.strip():
                present.add("runs_dir")
                data["runs_dir"] = value.strip()
            else:
                warnings.append("config.json: runs_dir must be a non-empty string")
            continue
        if key == "realism":
            if not isinstance(value, dict):
                warnings.append("config.json: section \"realism\" must be an object")
                continue
            present.add("realism")
            for mode, rates in value.items():
                if mode not in ("email", "dm"):
                    warnings.append(f"config.json: unknown realism channel "
                                    f"\"{mode}\" - ignored")
                    continue
                data["realism"][mode].update(
                    _sanitize_section(f"realism.{mode}", rates, warnings))
            continue
        if key not in DEFAULT_SETTINGS:
            warnings.append(f"config.json: unknown section \"{key}\" - ignored")
            continue
        present.add(key)
        data[key].update(_sanitize_section(key, value, warnings))


# --- loading -----------------------------------------------------------------


def settings_files(explicit: str | None = None) -> list[Path]:
    files = [user_config_dir() / "config.json", Path.cwd() / "config.json"]
    if explicit:
        files.append(Path(explicit))
    return files


@lru_cache(maxsize=8)
def load_settings(explicit: str | None = None) -> Settings:
    """Load and merge settings. `explicit` is a --settings/CROWDFLOW_SETTINGS path."""
    data = copy.deepcopy(DEFAULT_SETTINGS)
    present: set[str] = set()
    warnings: list[str] = []
    for path in settings_files(explicit):
        if path.exists():
            _apply_file(path, data, present, warnings)
    return Settings(data, frozenset(present), warnings)


def schema_text() -> str:
    """JSON template for `crowdflow init`, with each setting at its default."""
    return json.dumps(DEFAULT_SETTINGS, indent=2) + "\n"
