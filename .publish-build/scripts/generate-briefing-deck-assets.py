#!/usr/bin/env python3
"""Generates lib/tracegrid/briefing-deck/assets.ts, the embedded assets of the TraceGrid briefing deck template.

The output is governed by docs/governance/briefing-deck-lock.md: regenerating it changes a locked file, which only
Quintin can approve. Inputs:
  - public/writing-studio-globe.svg: the globe of the Workspace Assistant chat (its two paths, drawn uncropped).
  - public/tracegrid-logo.png: the TraceGrid logo, cut into the mark and the wordmark (black matte removed, and a
    light-background version with the white parts set in ink #1F1D2B).
  - public/tracegrid-mark.png: the TG tile.
  - Inter (SIL Open Font License 1.1), static weights 400-900, subset to Latin and saved as WOFF, with the advance
    widths the template measures text with. Pass the folder holding Inter-Regular.otf ... Inter-Black.otf.

Usage: python3 scripts/generate-briefing-deck-assets.py /usr/share/fonts/opentype/inter
Needs Pillow, NumPy and fontTools.
"""
import base64, io, re, sys
from pathlib import Path

import numpy as np
from PIL import Image
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'lib/tracegrid/briefing-deck/assets.ts'
INK = np.array([0x1F, 0x1D, 0x2B]) / 255
UNICODES = ('U+0020-007E,U+00A0-024F,U+0259,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+1E00-1EFF,'
            'U+2010-2027,U+2030-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215')
WEIGHTS = {400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black'}


def codepoints():
    out = []
    for part in UNICODES.split(','):
        lo, _, hi = part[2:].partition('-')
        out.extend(range(int(lo, 16), int(hi or lo, 16) + 1))
    return out


def png_b64(img: Image.Image) -> str:
    buf = io.BytesIO(); img.save(buf, 'PNG', optimize=True)
    return base64.b64encode(buf.getvalue()).decode()


def logo_parts():
    im = np.asarray(Image.open(ROOT / 'public/tracegrid-logo.png').convert('RGB')).astype(float) / 255
    corners = np.concatenate([im[:20, :20].reshape(-1, 3), im[:20, -20:].reshape(-1, 3), im[-20:, :20].reshape(-1, 3), im[-20:, -20:].reshape(-1, 3)])
    matte = np.median(corners, axis=0)
    light = np.clip((im - matte) / (1 - matte), 0, 1)
    alpha = light.max(axis=2); alpha = np.where(alpha < 0.035, 0, alpha)
    color = np.divide(light, alpha[..., None], out=np.zeros_like(light), where=alpha[..., None] > 0)
    rgba = np.dstack([color, alpha])

    def crop(r0, r1):
        sub = alpha[r0:r1 + 1]
        cols = np.where(sub.max(axis=0) > 0.08)[0]; rows = np.where(sub.max(axis=1) > 0.08)[0]
        return rgba[r0 + rows.min():r0 + rows.max() + 1, cols.min():cols.max() + 1]

    # Rows of the stacked logo: the mark (globe and TG), then the wordmark, then the line.
    profile = (alpha > 0.25).sum(axis=1)
    runs, start = [], None
    for y, count in enumerate(profile):
        if count and start is None: start = y
        if not count and start is not None: runs.append((start, y - 1)); start = None
    runs = [r for r in runs if r[1] - r[0] > 4]
    mark_rows = (runs[0][0], max(r[1] for r in runs if r[1] < runs[-2][0]))
    word_rows = runs[-2]

    def on_light(part):
        rgb = part[..., :3]; sat = rgb.max(axis=2) - rgb.min(axis=2)
        t = np.clip((0.40 - sat) / 0.25, 0, 1)[..., None]
        out = part.copy(); out[..., :3] = rgb * (1 - t) + INK * t
        return out

    def image(part, height):
        img = Image.fromarray((np.clip(part, 0, 1) * 255).round().astype('uint8'), 'RGBA')
        return img.resize((round(img.width * height / img.height), height), Image.LANCZOS)

    mark, word = crop(*mark_rows), crop(*word_rows)
    return {
        'LOCKUP_MARK': image(on_light(mark), 240),
        'LOCKUP_WORD': image(on_light(word), 84),
        'FOOTER_MARK': image(mark, 96),
    }


def fonts():
    folder = Path(sys.argv[1])
    cps = codepoints()
    woff, widths = {}, {}
    for weight, name in WEIGHTS.items():
        src = folder / f'Inter-{name}.otf'
        font = TTFont(src)
        cmap, hmtx, upm = font.getBestCmap(), font['hmtx'], font['head'].unitsPerEm
        assert upm == 2048, upm
        widths[weight] = [hmtx[cmap[cp]][0] if cp in cmap else 0 for cp in cps]
        options = subset.Options(); options.flavor = 'woff'; options.layout_features = ['kern', 'liga', 'calt', 'tnum', 'case']
        sub = subset.Subsetter(options); sub.populate(unicodes=cps)
        font = TTFont(src); sub.subset(font)
        buf = io.BytesIO(); font.flavor = 'woff'; font.save(buf)
        woff[weight] = base64.b64encode(buf.getvalue()).decode()
    return cps, woff, widths


def runs_of(cps):
    out, start, prev = [], None, None
    for cp in cps:
        if start is None: start = prev = cp; continue
        if cp == prev + 1: prev = cp; continue
        out.append((start, prev)); start = prev = cp
    out.append((start, prev))
    return out


def main():
    svg = (ROOT / 'public/writing-studio-globe.svg').read_text()
    paths = re.findall(r'<path[^>]*\sd="([^"]+)"', svg)
    assert len(paths) == 2, 'the globe has its sphere and its limb'
    logos = logo_parts()
    tile = Image.open(ROOT / 'public/tracegrid-mark.png').convert('RGB').resize((128, 128), Image.LANCZOS)
    cps, woff, widths = fonts()
    b36 = lambda n: np.base_repr(n, 36).lower().rjust(3, '0')
    lines = [
        '// Generated by scripts/generate-briefing-deck-assets.py. Do not edit: the TraceGrid briefing deck template is locked',
        '// (docs/governance/briefing-deck-lock.md), and only Quintin can approve a change.',
        '//',
        '// The globe is public/writing-studio-globe.svg, the Workspace Assistant’s globe: path 0 is the full wireframe',
        '// sphere (center 533.8, 524.3; radius 496.4 in its own units), path 1 its upper-left limb. The logo parts are cut',
        '// from public/tracegrid-logo.png; the tile is public/tracegrid-mark.png. Inter is copyright 2016-2023 The Inter',
        '// Project Authors and is used under the SIL Open Font License 1.1 (docs/licenses/inter-OFL.txt), subset to Latin.',
        "import 'server-only';",
        '',
        f'export const GLOBE_SPHERE_PATH = "{paths[0]}";',
        f'export const GLOBE_LIMB_PATH = "{paths[1]}";',
        'export const GLOBE_CENTER = { x: 533.8, y: 524.3 } as const, GLOBE_RADIUS = 496.4;',
        '',
    ]
    for key, img in logos.items():
        lines.append(f'/** {img.width} x {img.height} px. */')
        lines.append(f'export const {key}_PNG = "data:image/png;base64,{png_b64(img)}";')
        lines.append(f'export const {key}_SIZE = {{ width: {img.width}, height: {img.height} }} as const;')
    lines.append('/** 128 x 128 px. */')
    lines.append(f'export const TILE_PNG = "data:image/png;base64,{png_b64(tile)}";')
    lines.append('')
    lines.append('/** Inter, WOFF, by weight. */')
    lines.append('export const INTER_WOFF: Record<400 | 500 | 600 | 700 | 800 | 900, string> = {')
    for weight in WEIGHTS: lines.append(f'  {weight}: "data:font/woff;base64,{woff[weight]}",')
    lines.append('};')
    lines.append('')
    lines.append('/** Code point runs the advance tables cover, in order. */')
    lines.append(f'export const INTER_RUNS: readonly (readonly [number, number])[] = {[list(r) for r in runs_of(cps)]};')
    lines.append('/** Advance widths in units of 2048 per em, three base-36 digits each, in INTER_RUNS order; 0 where Inter has no glyph. */')
    lines.append('export const INTER_ADVANCES: Record<400 | 500 | 600 | 700 | 800 | 900, string> = {')
    for weight in WEIGHTS: lines.append(f'  {weight}: "{"".join(b36(w) for w in widths[weight])}",')
    lines.append('};')
    lines.append('export const INTER_UNITS_PER_EM = 2048;')
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text('\n'.join(lines) + '\n')
    print(OUT, OUT.stat().st_size)


if __name__ == '__main__':
    main()
