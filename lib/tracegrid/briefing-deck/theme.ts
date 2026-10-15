import 'server-only';
import type { PageSize } from '@/lib/tracegrid/report-pdf';
import { FOOTER_MARK_PNG, GLOBE_CENTER, GLOBE_LIMB_PATH, GLOBE_RADIUS, GLOBE_SPHERE_PATH, INTER_WOFF, LOCKUP_MARK_PNG, LOCKUP_WORD_PNG, TILE_PNG } from './assets';
import { clamp, wrap, type Font } from './measure';

/*
 * The TraceGrid briefing deck template: the page, the palette, the type, the brand marks and the four masters (title
 * page, content slide, section divider, closing slide). Locked: see docs/governance/briefing-deck-lock.md. Only
 * Quintin can approve a change. The design is his Laos brief's slide masters in TraceGrid colors, with no gold:
 * the TraceGrid globe in one place on every slide (full on the title page, faded behind the content elsewhere), the
 * TraceGrid logo on every slide, and OBSERVE. ANALYZE. UNDERSTAND. Under each slide, a 22 px strip carries the
 * document ID and where to verify it (the issuing path's page note).
 */

export const SLIDE = { width: 1280, height: 720, strip: 22 } as const;
export const DECK_PAGE: PageSize = { widthMm: (SLIDE.width * 25.4) / 96, heightMm: ((SLIDE.height + SLIDE.strip) * 25.4) / 96 };

export const COLORS = {
  deep: '#2e1065', brand: '#7429c6', brandHigh: '#8430d8', brandLow: '#5b21b6', violet: '#8b5cf6', lavender: '#ede9fe',
  tile: '#f3effb', panel: '#f8f6fc', line: '#d9d3e6', rule: '#e6e1ef', ink: '#1f1d2b', grey: '#5b5670', muted: '#8a8696',
  /** The CUI color: the CUI cover sheet and labels are purple; #502B85 is the usual digital banner color. */
  cui: '#502b85',
} as const;
/** Chart series, in order. */
export const SERIES = ['#2e1065', '#7429c6', '#b794f4', '#ddd6fe', '#6d28d9', '#4c1d95'] as const;
/** The globe sits here on every slide: where the title page puts it. */
export const GLOBE = { x: 1018, y: 378, r: 244, fade: 0.16 } as const;
/** Where content goes on a content slide, and the line under it. */
export const CONTENT = { x: 24, y: 106, width: 1234, height: 487, gap: 16 } as const;
export const NOTES = { x: 24, y: 604, width: 1234 } as const;
export const FONT = `'TG Inter', 'Segoe UI', Arial, sans-serif`;

export const esc = (value: string) => value.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
export const px = (value: number) => `${Math.round(value * 10) / 10}px`;

/** The sphere of public/writing-studio-globe.svg drawn at the template's globe position. */
export function globe(stroke: string, opacity: number, strokeWidth: number, limb?: string): string {
  const k = GLOBE.r / GLOBE_RADIUS, tx = GLOBE.x - GLOBE_CENTER.x * k, ty = GLOBE.y - GLOBE_CENTER.y * k;
  const limbPath = limb
    ? `<defs><radialGradient id="${limb}f" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(298.542 248.772) rotate(-132.571) scale(228.667 229.067)"><stop stop-color="${COLORS.violet}"/><stop offset="1" stop-color="${COLORS.violet}" stop-opacity="0"/></radialGradient>`
      + `<radialGradient id="${limb}s" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(236.37 188.573) rotate(-113.962) scale(136.073 280.182)"><stop stop-color="#c4b5fd"/><stop offset="1" stop-color="#c4b5fd" stop-opacity="0"/></radialGradient></defs>`
      + `<path d="${GLOBE_LIMB_PATH}" fill="url(#${limb}f)" fill-opacity=".10" stroke="url(#${limb}s)" stroke-width="2" vector-effect="non-scaling-stroke"/>`
    : '';
  return `<g data-globe transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${k.toFixed(5)})"><use href="#tg-sphere" stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="${strokeWidth}"/>${limbPath}</g>`;
}
/** Drawn once per document; every slide's globe refers to it. */
export const GLOBE_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><path id="tg-sphere" d="${GLOBE_SPHERE_PATH}" fill="none" vector-effect="non-scaling-stroke"/></defs></svg>`;

const fontFaces = (Object.entries(INTER_WOFF) as [string, string][])
  .map(([weight, src]) => `@font-face{font-family:'TG Inter';font-style:normal;font-weight:${weight};font-display:block;src:url(${src}) format('woff')}`).join('');

export const CSS = `${fontFaces}
@page{size:${SLIDE.width}px ${SLIDE.height + SLIDE.strip}px;margin:0 0 ${SLIDE.strip}px}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff}
body{font-family:${FONT};color:${COLORS.ink};-webkit-print-color-adjust:exact;print-color-adjust:exact;font-kerning:normal}
.page{position:relative;width:${SLIDE.width}px;height:${SLIDE.height}px;overflow:hidden;break-after:page;page-break-after:always;background:#fff}
.page:last-child{break-after:auto;page-break-after:auto}
.abs{position:absolute}
svg.layer{position:absolute;left:0;top:0;width:${SLIDE.width}px;height:${SLIDE.height}px}
.cui{position:absolute;left:590px;width:100px;height:21px;background:${COLORS.cui};color:#fff;font:700 12px/21px ${FONT};text-align:center;letter-spacing:.12em;z-index:30}
.cui.top{top:0}.cui.bottom{top:699px}
.cover .bar{left:0;top:90px;width:33px;height:403px;background:linear-gradient(${COLORS.brandHigh},${COLORS.brand} 55%,${COLORS.brandLow})}
.cover .lockup{left:90px;top:94px;height:77px;display:flex;align-items:center;gap:16px}
.cover .lockup .mark{height:77px}.cover .lockup .word{height:27px}
.cover .titles{left:90px;top:184px;width:740px}
.cover h1{font-weight:800;line-height:1.06;letter-spacing:-.015em;color:${COLORS.ink}}
.cover .sub{font:600 26px/1.2 ${FONT};letter-spacing:.02em;text-transform:uppercase;color:#3d3a4b;margin-top:16px}
.cover .date{font:500 16px/1.3 ${FONT};color:${COLORS.grey};margin-top:12px}
.cover .tile{left:1210px;top:14px;width:56px;height:56px;border-radius:10px;border:1.5px solid ${COLORS.brand};z-index:5}
.cover .mlabel{left:59px;top:652px;font:700 10.5px/1 ${FONT};color:${COLORS.ink}}
.cover .mbox{left:59px;top:668px;width:384px;height:27px;border:1px dashed #8a8696;font:600 15px/25px ${FONT};color:${COLORS.cui};padding-left:13px;letter-spacing:.01em}
.cover .tagline{left:566px;top:666px;font:500 16px/1 ${FONT};letter-spacing:.09em;color:${COLORS.grey}}
.stitle{left:27px;top:33px;width:820px;height:50px;font-weight:700;line-height:50px;color:#fff;letter-spacing:-.005em;white-space:nowrap;overflow:hidden;z-index:4}
.flag{left:1152px;top:0;width:128px;height:85px;z-index:4;box-shadow:0 0 0 1px rgba(0,0,0,.06)}
.flag svg{display:block;width:128px;height:85px}
.foot-org{left:14px;top:686px;height:34px;display:flex;align-items:center;gap:9px;z-index:4}
.foot-org .m{display:block;width:28px;height:28px;background:url(${FOOTER_MARK_PNG}) center/contain no-repeat}.foot-org span{font:700 11px/1 ${FONT};letter-spacing:.2em;color:#fff}
.foot-motto{left:268px;top:690px;height:30px;display:flex;align-items:center;font:600 9px/1 ${FONT};letter-spacing:.14em;color:#fff;z-index:4}
.pnum{left:1150px;top:690px;width:60px;height:30px;font:500 12px/30px ${FONT};color:${COLORS.grey};text-align:right}
.foot-tile{left:1222px;top:688px;width:30px;height:30px;border-radius:6px;border:1px solid ${COLORS.brand};background:#000 url(${TILE_PNG}) center/cover no-repeat}
.notes{left:${NOTES.x}px;top:${NOTES.y}px;width:${NOTES.width}px;font:400 10.5px/1.45 ${FONT};color:${COLORS.grey}}
.notes b{color:${COLORS.deep}}
.dtitle{left:0;width:${SLIDE.width}px;text-align:center;font-weight:900;line-height:1;letter-spacing:.04em;color:${COLORS.deep}}
.dsub{left:0;top:410px;width:${SLIDE.width}px;text-align:center;font:600 22px/1 ${FONT};letter-spacing:.12em;color:${COLORS.grey}}
.cell{position:absolute}
.card{position:absolute;border:1px solid ${COLORS.line};border-radius:6px;background:rgba(255,255,255,.93);overflow:hidden}
.h3{font:800 12px/1 ${FONT};letter-spacing:.16em;color:${COLORS.deep};text-transform:uppercase;white-space:nowrap;overflow:hidden}
.li{position:absolute;color:${COLORS.ink}}
.li i{position:absolute;left:0;width:5px;height:5px;border-radius:50%;background:${COLORS.brand}}
.cite{font-weight:700;font-size:.62em;color:${COLORS.brand};vertical-align:.55em;line-height:0;margin-left:1px}
.colh{position:absolute;left:0;right:0;top:0;height:33px;padding:0 14px;font:800 12px/33px ${FONT};letter-spacing:.16em;text-transform:uppercase;color:#fff;border-radius:6px 6px 0 0;white-space:nowrap;overflow:hidden}
.conf{position:absolute;font:700 10px/1 ${FONT};letter-spacing:.12em;text-transform:uppercase;padding:6px 9px;border-radius:999px;white-space:nowrap}
.conf.high{background:${COLORS.deep};color:#fff}.conf.moderate{background:${COLORS.brand};color:#fff}.conf.low{border:1px solid #8a8696;color:${COLORS.ink}}
.conf.none{border:1px dashed #b7b1c4;color:${COLORS.muted}}
.agenda{position:absolute;left:64px;top:126px;width:1150px;display:grid;grid-auto-flow:column;gap:26px 56px}
.ag{display:flex;gap:16px;align-items:flex-start}
.ag .n{flex:none;width:40px;height:40px;border-radius:50%;background:${COLORS.deep};color:#fff;font:800 17px/40px ${FONT};text-align:center}
.ag .t{font:700 21px/1.2 ${FONT};color:${COLORS.ink};padding-top:7px}.ag .s{font:500 13px/1.45 ${FONT};color:${COLORS.grey};margin-top:4px}
.src{position:absolute;font:400 11.5px/1.5 ${FONT};color:${COLORS.ink}}
.src b{position:absolute;left:0;color:${COLORS.brand};font-weight:700}
.src .u{display:block;color:${COLORS.muted};font-size:10px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sn{position:absolute;left:${CONTENT.x}px;width:${CONTENT.width}px}
.sn h4{font:800 12.5px/1.3 ${FONT};color:${COLORS.deep};margin-bottom:4px}.sn p{font:400 12.5px/1.5 ${FONT};color:${COLORS.ink}}
table th{background:${COLORS.deep};color:#fff;font:700 11.5px/1 ${FONT};letter-spacing:.1em;text-transform:uppercase;text-align:left;padding:11px 14px;height:34px;overflow:hidden;white-space:nowrap}
table td{padding:9px 14px;border-bottom:1px solid ${COLORS.rule};vertical-align:top;overflow-wrap:anywhere}
.chip{display:inline-block;font:700 10px/1 ${FONT};letter-spacing:.08em;padding:5px 7px;border-radius:4px;background:${COLORS.lavender};color:${COLORS.deep};margin:0 4px 4px 0}
`;

export const banners = (marked: boolean) => marked ? '<div class="cui top">CUI</div><div class="cui bottom">CUI</div>' : '';

/** A single line of text no wider than `max`: the largest size in `sizes` that fits, else the smallest, cut with an ellipsis. */
export function fitLine(text: string, max: number, sizes: readonly number[], font: Omit<Font, 'size'>): { text: string; size: number } {
  for (const size of sizes) if (wrap(text, max, { ...font, size }).length === 1) return { text, size };
  const size = sizes[sizes.length - 1];
  return { text: clamp(text, max, { ...font, size }, 1), size };
}

export type Marking = 'none' | 'cui';

/** The title page. */
export function coverSlide(title: string, subtitle: string, date: string, marking: Marking): string {
  const rows = (size: number) => wrap(title, 740, { size, weight: 800, spacing: -0.015 }).length;
  const fit = [54, 44].find(size => rows(size) === 1) ?? [54, 44, 38].find(size => rows(size) <= 2) ?? 38;
  const shown = clamp(title, 740, { size: fit, weight: 800, spacing: -0.015 }, 3);
  const marked = marking === 'cui';
  const art = `<svg class="layer" viewBox="0 0 ${SLIDE.width} ${SLIDE.height}" style="z-index:1">`
    + `<defs><clipPath id="cv"><circle cx="1248" cy="338" r="370"/></clipPath><radialGradient id="sh" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${COLORS.deep}" stop-opacity=".22"/><stop offset="1" stop-color="${COLORS.deep}" stop-opacity="0"/></radialGradient></defs>`
    + `<circle cx="1248" cy="338" r="370" fill="${COLORS.deep}"/><ellipse cx="1004" cy="640" rx="215" ry="12" fill="url(#sh)"/>`
    + globe(COLORS.violet, 0.62, 1.15) + `<g clip-path="url(#cv)">${globe(COLORS.lavender, 0.9, 1.15, 'cg')}</g></svg>`;
  return `<section class="page cover" data-slide="cover">${banners(marked)}<div class="abs bar"></div>`
    + `<div class="abs lockup"><img class="mark" src="${LOCKUP_MARK_PNG}" alt=""><img class="word" src="${LOCKUP_WORD_PNG}" alt="TraceGrid"></div>`
    + `<div class="abs titles"><h1 style="font-size:${fit}px">${esc(shown)}</h1><p class="sub">${esc(subtitle)}</p><p class="date">${esc(date)}</p></div>`
    + `${art}<img class="abs tile" data-logo src="${TILE_PNG}" alt="">`
    + (marked ? '<p class="abs mlabel">Overall marking of this brief is</p><div class="abs mbox">CONTROLLED UNCLASSIFIED INFORMATION</div>' : '')
    + '<p class="abs tagline">OBSERVE. ANALYZE. UNDERSTAND.</p></section>';
}

/** The faded globe every slide but the title page carries, in the title page's place. */
export const backdrop = () => `<svg class="layer" viewBox="0 0 ${SLIDE.width} ${SLIDE.height}" style="z-index:0">${globe(COLORS.violet, GLOBE.fade, 1.15)}</svg>`;

/** Title band, footer and markings of every slide but the title page. `flag` is vetted SVG markup. */
export function chrome(page: number, marking: Marking, title?: string, flag?: string): string {
  const shapes = `<svg class="layer" viewBox="0 0 ${SLIDE.width} ${SLIDE.height}" style="z-index:3">`
    + `<polygon points="610,34 1013,34 970,77 610,80" fill="${COLORS.brand}"/><polygon points="0,26 913,26 847,85 0,87" fill="${COLORS.deep}"/>`
    + `<polygon points="236,689 540,689 568,720 236,720" fill="${COLORS.brand}"/><polygon points="0,685 250,685 263,720 0,720" fill="${COLORS.deep}"/></svg>`;
  const heading = title ? fitLine(title, 812, [33, 29, 26], { weight: 700, spacing: -0.005 }) : null;
  return banners(marking === 'cui') + shapes
    + (heading ? `<div class="abs stitle" style="font-size:${heading.size}px">${esc(heading.text)}</div>` : '')
    + (flag ? `<div class="abs flag">${flag}</div>` : '')
    + '<div class="abs foot-org" data-logo><i class="m"></i><span>TRACEGRID</span></div>'
    + '<div class="abs foot-motto">OBSERVE. ANALYZE. UNDERSTAND.</div>'
    + `<div class="abs pnum">${page}</div><div class="abs foot-tile" data-logo></div>`;
}

/** A section divider, and the closing slide, which shares its look. */
export function dividerSlide(word: string, page: number, marking: Marking, sub?: string, kind = 'divider'): string {
  const fit = fitLine(word.toUpperCase(), 1180, [72, 60, 50, 42], { weight: 900, spacing: 0.04 });
  return `<section class="page" data-slide="${kind}">${backdrop()}${chrome(page, marking)}`
    + `<div class="abs dtitle" style="top:${358 - fit.size / 2}px;font-size:${fit.size}px">${esc(fit.text)}</div>`
    + (sub ? `<div class="abs dsub">${esc(sub)}</div>` : '') + '</section>';
}
