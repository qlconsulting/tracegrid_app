"""Terminal styling for the Crowdflow CLI.

Auto-disables ANSI colour when stdout/stderr are piped, when NO_COLOR,
CLICOLOR=0 or TERM=dumb is set, or when the console cannot render it. On
Windows we enable VT processing (or use colorama) so colours work in
PowerShell/cmd and Windows Terminal alike. Override with `--color`.

Also provides the house style: boxed headers, section rules, ok/err/warn
badges, and a stderr spinner for long model calls. Box/arrow glyphs fall
back to plain ASCII on consoles that cannot print them.
"""

from __future__ import annotations

import os
import re
import sys
import threading
import time
from typing import Iterable

RESET = "\x1b[0m"
BOLD = "\x1b[1m"
DIM = "\x1b[2m"
UNDERLINE = "\x1b[4m"
FG = {
    "black": "\x1b[30m", "red": "\x1b[31m", "green": "\x1b[32m",
    "yellow": "\x1b[33m", "blue": "\x1b[34m", "magenta": "\x1b[35m",
    "cyan": "\x1b[36m", "gray": "\x1b[90m",
}

_COLOR = "auto"
_enabled = False
_unicode = False


# --- init / detection --------------------------------------------------------


def _enable_win32() -> bool:
    if sys.platform != "win32":
        return True
    try:
        import colorama  # type: ignore
        colorama.init()
        return True
    except ImportError:
        pass
    try:
        import ctypes  # noqa: PLC0415
        kernel = ctypes.windll.kernel32
        for stream in (sys.stdout, sys.stderr):
            handle = kernel.GetStdHandle(-11 if stream is sys.stdout else -12)
            mode = ctypes.c_uint32()
            if kernel.GetConsoleMode(handle, ctypes.byref(mode)):
                kernel.SetConsoleMode(handle, mode.value | 0x0004)
        return True
    except Exception:
        return False


def _supports_unicode() -> bool:
    try:
        enc = (sys.stdout.encoding or "").lower()
    except Exception:
        enc = ""
    return enc in ("utf-8", "utf8", "cp65001")


def _compute() -> bool:
    if _COLOR == "never":
        return False
    if _COLOR == "always":
        return _enable_win32()
    if os.environ.get("NO_COLOR"):
        return False
    if os.environ.get("CLICOLOR") == "0":
        return False
    if os.environ.get("TERM") == "dumb":
        return False
    try:
        if not (sys.stdout.isatty() and sys.stderr.isatty()):
            return False
    except Exception:
        return False
    return _enable_win32()


def init(color: str = "auto") -> None:
    """(Re)initialize style state. `color` is one of auto|always|never."""
    global _COLOR, _enabled, _unicode
    _COLOR = color or "auto"
    _enabled = _compute()
    _unicode = _enabled and _supports_unicode()


def glyph(unicode_char: str, ascii_char: str) -> str:
    return unicode_char if _unicode else ascii_char


def dot() -> str:
    """A small separator that degrades to a dash on non-unicode consoles."""
    return glyph("\u00b7", "-")


# --- low-level ---------------------------------------------------------------


def colored(text: str, color: str, *, bold: bool = False, dim: bool = False,
            underline: bool = False) -> str:
    if not _enabled:
        return text
    code = (BOLD if bold else "") + (DIM if dim else "") + \
        (UNDERLINE if underline else "") + FG.get(color, "")
    return f"{code}{text}{RESET}"


def _visible_len(text: str) -> int:
    return len(re.sub(r"\x1b\[[0-9;]*m", "", text))


# --- badges ------------------------------------------------------------------


def ok(text: str) -> str:
    return colored(glyph("\u2714", "OK") + " ", "green", bold=True) + text


def err(text: str) -> str:
    return colored(glyph("\u2718", "X") + " ", "red", bold=True) + text


def warn(text: str) -> str:
    return colored(glyph("\u26a0", "!") + " ", "yellow", bold=True) + text


def step(text: str) -> str:
    return colored(glyph("\u2192", "->") + " ", "cyan", bold=True) + text


def info(text: str) -> str:
    return colored(glyph("\u2022", "-") + " ", "gray", bold=True) + text


# --- layout ------------------------------------------------------------------


def title(text: str, color: str = "cyan") -> str:
    edge = glyph("\u2550", "=") * 4
    return colored(f"{edge} {text} {edge}", color, bold=True)


def section(text: str, color: str = "cyan", width: int = 64) -> str:
    t = f" {text} "
    pad = max(0, width - len(t))
    sep = glyph("\u2500", "-")
    return colored(sep * (pad // 2) + t + sep * (pad - pad // 2), color, bold=True)


def rule(color: str = "gray", width: int = 64) -> str:
    return colored(glyph("\u2500", "-") * width, color, dim=True)


def box(lines: str | Iterable[str], title: str | None = None,
        color: str = "cyan", width: int = 64) -> str:
    """Render a fixed-width box of (possibly already styled) lines."""
    if isinstance(lines, str):
        lines = [lines]
    chars = {
        "tl": glyph("\u250c", "+"), "tr": glyph("\u2510", "+"),
        "bl": glyph("\u2514", "+"), "br": glyph("\u2518", "+"),
        "h": glyph("\u2500", "-"), "v": glyph("\u2502", "|"),
    }
    inner = max(0, width - 2)
    if title:
        head = f" {title} "
        head = chars["tl"] + colored(head, color, bold=True) + \
            chars["h"] * max(0, inner - _visible_len(head)) + chars["tr"]
    else:
        head = chars["tl"] + chars["h"] * inner + chars["tr"]
    rows = [head]
    for line in lines:
        text = str(line)
        rows.append(chars["v"] + text + " " * max(0, inner - _visible_len(text))
                    + chars["v"])
    rows.append(chars["bl"] + chars["h"] * inner + chars["br"])
    return "\n".join(rows)


class Spinner:
    """Minimal stderr spinner for long single calls. No-op off a terminal."""

    def __init__(self, label: str = "", width: int = 64):
        self.label = label
        self._frames = ("\u280b\u2819\u2839\u2838\u283c\u2834\u2826\u2827\u2807\u280f"
                        if _unicode else "-\\|/")
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self._active = bool(sys.stderr.isatty())

    def __enter__(self) -> "Spinner":
        if self._active:
            self._thread = threading.Thread(target=self._run, daemon=True)
            self._thread.start()
        return self

    def _run(self) -> None:
        start = time.time()
        i = 0
        while not self._stop.is_set():
            frame = self._frames[i % len(self._frames)]
            elapsed = int(time.time() - start)
            sys.stderr.write(f"\r {frame} {self.label}  ({elapsed}s)   ")
            sys.stderr.flush()
            i += 1
            self._stop.wait(0.1)

    def __exit__(self, *exc) -> None:
        if self._active:
            self._stop.set()
            if self._thread:
                self._thread.join(timeout=0.5)
            sys.stderr.write("\r" + " " * 72 + "\r")
            sys.stderr.flush()


init()
