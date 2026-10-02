"""Configuration for the Crowdflow CLI.

Resolution order, highest to lowest:

    command-line flags > process environment variables > `.env` in the current
    directory > user config file (`crowdflow configure`) > built-in defaults.

`configure` writes the user config file (platform-appropriate, git-ignored);
`--local` writes `./.env` instead. The API key is never stored in source.
"""

from __future__ import annotations

import os
import sys
from dataclasses import dataclass
from pathlib import Path

ENV_VARS = {
    "api_key": "CROWDFLOW_API_KEY",
    "base_url": "CROWDFLOW_BASE_URL",
    "model": "CROWDFLOW_MODEL",
}

DEFAULTS = {
    "base_url": "https://api.deepseek.com/v1",
    "model": "deepseek-chat",
}

PACKAGE_DIR = Path(__file__).resolve().parent


def user_config_dir() -> Path:
    """Platform-appropriate directory for crowdflow's own config and log files."""
    if sys.platform == "win32":
        base = os.environ.get("APPDATA")
        if base:
            return Path(base) / "crowdflow"
        return Path.home() / "AppData" / "Roaming" / "crowdflow"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "crowdflow"
    base = os.environ.get("XDG_CONFIG_HOME")
    if base:
        return Path(base) / "crowdflow"
    return Path.home() / ".config" / "crowdflow"


def user_config_file() -> Path:
    """Where `crowdflow configure` stores the key. Override with CROWDFLOW_CONFIG."""
    override = os.environ.get("CROWDFLOW_CONFIG")
    if override:
        return Path(override)
    return user_config_dir() / "config"


def log_file() -> Path:
    """Where debug and error logs accumulate."""
    return user_config_dir() / "logs" / "crowdflow.log"


def _parse_dotenv(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.exists():
        return out
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return out
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        if "=" not in line:
            continue
        key, _, value = line.partition("=")
        out[key.strip()] = value.strip().strip('"').strip("'")
    return out


def dotenv_files() -> list[Path]:
    candidates = [Path.cwd() / ".env", PACKAGE_DIR / ".env"]
    return [p for p in dict.fromkeys(candidates) if p.exists()]


def resolve(overrides: dict[str, str] | None = None) -> dict[str, str]:
    """The effective config as plain strings, for printing or reuse."""
    merged: dict[str, str] = {}
    cfg_file = user_config_file()
    if cfg_file.exists():
        merged.update(_parse_dotenv(cfg_file))
    for path in dotenv_files():
        merged.update(_parse_dotenv(path))
    cfg = dict(DEFAULTS)
    cfg["api_key"] = ""
    for field, env in ENV_VARS.items():
        if os.environ.get(env):
            cfg[field] = os.environ[env]
        elif merged.get(env):
            cfg[field] = merged[env]
    for field, value in (overrides or {}).items():
        if value:
            cfg[field] = value
    return cfg


def write_config(values: dict[str, str], path: Path | None = None,
                 local: bool = False) -> Path:
    """Persist one or more settings (keys are ENV_VARS names). Returns the file."""
    target = path or (Path.cwd() / ".env" if local else user_config_file())
    existing = _parse_dotenv(target)
    for field, value in values.items():
        if value:
            existing[ENV_VARS[field]] = value
    lines = [f"{k}={v}" for k, v in existing.items()]
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")
    return target


def clear_config(path: Path | None = None, local: bool = False) -> Path:
    """Remove every stored crowdflow setting. Returns the file (maybe now absent)."""
    target = path or (Path.cwd() / ".env" if local else user_config_file())
    if target.exists():
        existing = _parse_dotenv(target)
        for env in ENV_VARS.values():
            existing.pop(env, None)
        if existing:
            target.write_text("\n".join(f"{k}={v}" for k, v in existing.items()) + "\n",
                              encoding="utf-8")
        else:
            target.unlink(missing_ok=True)
    return target


def config_source() -> str:
    """Where the resolved api_key actually came from (for `crowdflow config`)."""
    if os.environ.get(ENV_VARS["api_key"]):
        return "environment"
    if (Path.cwd() / ".env").exists():
        return "./.env"
    if user_config_file().exists():
        return str(user_config_file())
    return "defaults"


@dataclass
class Config:
    api_key: str
    base_url: str
    model: str

    @classmethod
    def from_env(cls, overrides: dict[str, str] | None = None) -> "Config":
        cfg = resolve(overrides)
        return cls(cfg["api_key"], cfg["base_url"], cfg["model"])

    def masked_key(self) -> str:
        if not self.api_key:
            return ""
        if len(self.api_key) <= 8:
            return "***"
        return self.api_key[:3] + "****" + self.api_key[-4:]
