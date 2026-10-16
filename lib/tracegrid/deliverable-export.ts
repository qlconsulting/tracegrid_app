import 'server-only';
import { createHash } from 'node:crypto';
import type { ConductorRun } from './conductor/contracts';
import type { Briefing } from './intelligence-types';
import { deliverableLabel, type DeliverableFormat, type FormattedReport, type ReportVisual } from './deliverables';
import { pairedHeadings } from './deliverable-structure';
import { TRACEGRID_SIGNATURE_DATA_URI } from './report-logo';
import { INTER_WOFF } from './briefing-deck/assets';
import { width as interWidth } from './briefing-deck/measure';

/*
 * TraceGrid Report Standard renderer. Server-only: the layout, styling and assembly rules never ship in the
 * browser bundle. The client receives finished markup for one report and shows it in a closed shadow root.
 *
 * Fixed frame: header (eyebrow with the open-source reference, inquiry title, a line with the date, status and focus,
 * TraceGrid signature), executive summary, numbered section cards, sources and reporting notes, and a footer on every
 * page. Everything inside the frame adapts to the report: any number of sections, optional headlines, and only the
 * visuals it carries.
 * Charts are drawn from the report's own numbers, which validation has already matched to collected evidence.
 *
 * Outputs: `html` (style + markup for the viewer and print), `text` (the body with no TraceGrid branding, to paste
 * beneath an organization's own header), a document ID derived from the content, and a filename.
 */

export type ReportSource = {
  readonly id: string;
  readonly url?: string;
  readonly publisher?: string;
  readonly date?: string;
  readonly title?: string;
  readonly excerpt?: string;
  readonly status?: string;
  readonly imageUrl?: string;
};
export type RenderedReport = { html: string; text: string; filename: string; documentId: string; title: string; revision: string };
type MissionResult = NonNullable<ConductorRun['result']>;
type DocSection = { readonly title: string; readonly headline?: string; readonly content: string; readonly evidenceIds: readonly string[]; readonly visuals: readonly ReportVisual[] };
type DocModel = {
  readonly label: string;
  /** What this report delivers for its reader; the deliverable label stands in for reports saved before it existed. */
  readonly deliverableName?: string;
  readonly format?: DeliverableFormat;
  readonly title: string;
  readonly focus?: string;
  readonly bottomLine?: string;
  readonly confidence?: { readonly level: string; readonly basis: string };
  readonly sections: readonly DocSection[];
  readonly gaps: readonly string[];
  readonly sources: ReadonlyMap<string, ReportSource>;
  readonly generatedAt?: string;
  readonly statusLabel?: string;
  readonly bulletLines: boolean;
};

/** The one provenance line every document TraceGrid generates carries, in its sources and reporting notes. */
const PROVENANCE = 'Open-source assessment prepared with TraceGrid from collected publicly and commercially available information. Not an official government product.';

/* ---------- class tokens and stylesheet ---------- */

const tokenNames = ['doc', 'hdr', 'htxt', 'eye', 'h1', 'focus', 'sig', 'card', 'sum', 'sumH', 'bl', 'conf', 'secH', 'grid2', 'split', 'asd', 'bglayer', 'p', 'ul', 'ol', 'note', 'callout', 'tblw', 'tbl', 'fig', 'figT', 'cap', 'bchart', 'blab', 'btrack', 'bgrid', 'bfill', 'bneg', 'bval', 'bvalN', 'baxis', 'btick', 'lchart', 'legend', 'sw', 'metrics', 'metric', 'mv', 'ml', 'tl', 'tld', 'tlt', 'img', 'imgph', 'src', 'srcL', 'gapH', 'rep', 'muted', 'sr', 'sup', 'cite'] as const;
type Token = typeof tokenNames[number];
/** Markup is assembled with placeholder tokens; each document then gets its own class names (documentTokens). */
const K = Object.fromEntries(tokenNames.map(name => [name, `\u0001${name}\u0001`])) as Record<Token, string>;
const PLACEHOLDER = /\u0001([A-Za-z0-9]+)\u0001/g;
function documentTokens(documentId: string) {
  const tokens = new Map<string, string>(), used = new Set<string>();
  for (const name of tokenNames) {
    let token = '', round = 0;
    do token = `t${createHash('sha256').update(`tracegrid-report-standard/2:${documentId}:${name}:${round++}`).digest('hex').slice(0, 8)}`; while (used.has(token));
    used.add(token); tokens.set(name, token);
  }
  return (markup: string) => markup.replace(PLACEHOLDER, (match, name: string) => tokens.get(name) ?? match);
}

const INK = '#1f1d2b', INK2 = '#3f3c52', MUTED = '#5b5870', HEAD = '#2e1065', ACCENT = '#6d28d9', LINE = '#e6e2f0', TINT = '#f3effc';
/** Validated categorical order (dataviz validator, light surface); a single series always uses the first hue. */
const SERIES = ['#6d28d9', '#0f8f7e', '#d97706', '#db2777'] as const;

/**
 * The report is set in Inter, embedded: the briefing deck's Latin subset (SIL Open Font License 1.1,
 * docs/licenses/inter-OFL.txt). The printer has no Inter of its own and would otherwise set the report in its fallback.
 */
const FONTS = ([400, 600, 700] as const).map(weight => `@font-face{font-family:"TraceGrid Inter";src:url(${INTER_WOFF[weight]}) format("woff");font-weight:${weight};font-style:normal}`).join('');
const STYLE = `${FONTS}
:host{all:initial;display:block}
.doc{box-sizing:border-box;font-family:"TraceGrid Inter",Inter,"Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;color:${INK};background:#f5f4fa;padding:20px;border-radius:16px;font-size:16px;line-height:1.5;text-align:left;-webkit-font-smoothing:antialiased;overflow-wrap:break-word}
.doc *{box-sizing:border-box}
.hdr{position:relative;overflow:hidden;border:1px solid #5b21b6;border-radius:12px;background:linear-gradient(135deg,#22153c,#0b0b10);color:#f5f3ff;padding:26px 30px}
.eye{margin:0 0 8px;color:#bed7f1;font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;padding-right:84px}
.h1{margin:0 0 7px;color:#f5f3ff;font-size:31px;line-height:1.15;font-weight:700;padding-right:84px}
.focus{margin:0;color:#e4defa;font-size:12px;line-height:1.5;padding-right:84px}
.sig{position:absolute;right:28px;top:50%;transform:translateY(-50%);width:60px;height:auto;opacity:.4;filter:saturate(.5) drop-shadow(0 1px 1px rgba(0,0,0,.7));pointer-events:none;user-select:none}
.card{margin-top:16px;padding:21px 25px;border-radius:11px;background:#fff;border:1px solid ${LINE};box-shadow:0 3px 12px rgba(46,16,101,.06)}
.sum{background:${TINT};border-left:5px solid ${ACCENT}}
.sumH{margin:0 0 11px;color:${HEAD};font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase}
.bl{margin:0 0 10px;font-size:16px;line-height:1.5}
.bl:last-child,.conf:last-child{margin-bottom:0}
.conf{margin:0;color:${MUTED};font-size:11px;line-height:1.5}
.secH{margin:0 0 11px;color:${HEAD};font-size:17px;line-height:1.3;font-weight:700;letter-spacing:-.25px}
.grid2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}
.split{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:24px;align-items:center}
.asd{container-type:inline-size;display:flex;flex-direction:column;gap:16px;min-width:0}
.asd>.fig{margin:0}
.p{margin:0 0 10px}
.ul,.ol{margin:0 0 10px;padding-left:19px}
.ul li,.ol li{margin-bottom:8px}
.p:last-child,.ul:last-child,.ol:last-child,.ul li:last-child,.ol li:last-child{margin-bottom:0}
.note{margin-top:13px;padding-top:11px;border-top:1px solid ${LINE};font-size:12px}
.callout{margin:0 0 14px;padding:13px 15px;background:${TINT};border-left:4px solid ${ACCENT}}
.callout .p{margin:0}
.tblw{overflow-x:auto;margin:0 0 12px}
.tbl{width:100%;border-collapse:collapse;font-size:12px;line-height:1.5}
.tbl th{padding:9px 10px;background:${HEAD};color:#fff;text-align:left;font-weight:600;vertical-align:bottom}
.tbl td{padding:10px;vertical-align:top;border-bottom:1px solid ${LINE}}
.tbl tbody tr:nth-child(even) td{background:#f8f6fd}
.fig{margin:0 0 12px;min-width:0}
.fig:last-child{margin-bottom:0}
.figT{margin:0 0 7px;color:${HEAD};font-size:13px;font-weight:700;line-height:1.35}
.cap{margin-top:6px;color:${MUTED};font-size:10px;line-height:1.45}
.bchart{display:grid;grid-template-columns:minmax(64px,34%) minmax(0,1fr);column-gap:12px;row-gap:0;width:100%}
.bglayer{grid-column:2;position:relative;margin-right:46px;pointer-events:none}
.bgrid{position:absolute;top:0;bottom:0;width:0;border-left:1px solid ${LINE}}
.blab{grid-column:1;align-self:center;color:${INK2};font-size:13px;line-height:1.25;text-align:right}
.btrack{grid-column:2;position:relative;margin-right:46px;min-height:40px}
.bfill{position:absolute;top:50%;height:clamp(18px,58%,46px);transform:translateY(-50%);background:${SERIES[0]};border-radius:0 4px 4px 0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bneg{border-radius:4px 0 0 4px}
.bval{position:absolute;top:50%;transform:translateY(-50%);margin-left:6px;color:${INK2};font-size:12px;white-space:nowrap}
.bvalN{transform:translate(-100%,-50%);margin-left:-6px}
.baxis{grid-column:2;position:relative;height:22px;margin-right:46px}
.btick{position:absolute;top:6px;transform:translateX(-50%);color:${MUTED};font-size:12px;line-height:14px;white-space:nowrap}
@container (max-width:340px){.bchart{grid-template-columns:minmax(52px,40%) minmax(0,1fr);column-gap:8px}.blab{font-size:11px}.bval,.btick{font-size:10px}.btrack,.bglayer,.baxis{margin-right:36px}}
.lchart svg{display:block;width:100%;height:auto;overflow:visible}
.legend{display:flex;flex-wrap:wrap;gap:4px 16px;margin:0 0 6px;color:${INK2};font-size:12px}
.legend span{display:inline-flex;align-items:center;gap:6px}
.sw{display:inline-block;width:10px;height:10px;border-radius:2px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:0 0 12px}
.metric{padding:12px 14px;border:1px solid ${LINE};border-radius:9px;background:#fbfaff}
.mv{display:block;color:${HEAD};font-size:22px;font-weight:700;line-height:1.2}
.ml{display:block;margin-top:3px;color:${MUTED};font-size:12px;line-height:1.35}
.tl{list-style:none;margin:0 0 12px;padding:0 0 0 16px;border-left:2px solid ${LINE}}
.tl li{position:relative;margin:0 0 10px}
.tl li:before{content:"";position:absolute;left:-22px;top:7px;width:10px;height:10px;border-radius:50%;background:${ACCENT};box-shadow:0 0 0 2px #fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.tld{display:block;color:${HEAD};font-size:12px;font-weight:700}
.tlt{display:block}
.img{display:block;width:auto;max-width:100%;height:auto;max-height:600px;margin:0 auto;border-radius:8px;border:1px solid ${LINE};background:#f8f6fd}
.asd .img{max-height:320px}
.imgph{display:flex;align-items:center;justify-content:center;min-height:160px;padding:22px 16px;border:1px dashed #cfc8e3;border-radius:8px;color:${MUTED};font-size:12px;text-align:center}
.src{font-size:11px;line-height:1.5}
.srcL{margin:0 0 12px;padding-left:20px}
.srcL li{margin-bottom:6px}
.gapH{margin:14px 0 6px;color:${HEAD};font-size:13px;font-weight:700}
.rep{margin:12px 0 0;color:${MUTED};font-size:11px;line-height:1.5}
.muted{color:${MUTED}}
.sup{font-size:10px;line-height:0;vertical-align:super}
.cite,.doc a{color:#5b21b6;text-decoration:underline;text-underline-offset:2px}
.sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:660px){.doc{padding:12px}.hdr{padding:23px 20px}.h1{font-size:27px;padding-right:56px}.eye,.focus{padding-right:56px}.sig{width:44px;right:14px}.card{padding:19px}.grid2,.split{grid-template-columns:1fr;gap:0}.split{gap:14px}.tbl th,.tbl td{padding:8px}}
@media print{.doc{background:#fff;padding:0;border-radius:0}.card{box-shadow:none;-webkit-box-decoration-break:clone;box-decoration-break:clone}.tblw{overflow:visible}.hdr,.sum,.callout,.tbl th{-webkit-print-color-adjust:exact;print-color-adjust:exact}.grid2,.hdr,.callout,.metric,.bchart,.lchart svg,.img,.imgph,.tbl tr,.tl li,.srcL li{break-inside:avoid-page}.secH,.figT,.gapH,.sumH,.p:has(+.tblw),.p:has(+.fig){break-after:avoid-page}.p,.ul li,.ol li{orphans:3;widows:3}.img{max-height:3.25in}}
@page{size:Letter;margin:.55in .5in}`;

const css = STYLE.replace(/\.([a-zA-Z][a-zA-Z0-9]*)(?=[\s{,:.>)\[])/g, (match, name: string) => (name in K ? `.${K[name as Token]}` : match))
  .replace(/\n/g, '').replace(/\s*([{};,>])\s*/g, '$1').replace(/;}/g, '}');
const c = (...names: Token[]) => names.map(name => K[name]).join(' ');

/* ---------- small helpers ---------- */

// Control characters never reach the markup, so content can never imitate a class placeholder.
const escapeHtml = (value: string) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
export function httpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2000) return undefined;
  try { const url = new URL(value.trim()); return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined; } catch { return undefined; }
}
const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
function prettyUrl(url: string) {
  try {
    const parsed = new URL(url);
    let path = parsed.pathname.replace(/\/$/, '');
    try { path = decodeURIComponent(path); } catch { /* keep the encoded path */ }
    const value = `${parsed.hostname.replace(/^www\./, '')}${path}`;
    return value.length > 78 ? `${value.slice(0, 77)}…` : value;
  } catch { return url; }
}
const IMAGE_URL = /^https?:\/\/[^\s"'<>]+\.(?:png|jpe?g|gif|webp|avif)(?:[?#][^\s"'<>]*)?$/i;
export const imageUrlOf = (url?: string) => (url && IMAGE_URL.test(url) ? url : undefined);
const excerptOf = (text?: string) => { const value = (text ?? '').replace(/\s+/g, ' ').trim(); return value ? (value.length > 160 ? `${value.slice(0, 159)}…` : value) : undefined; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function longDate(value?: string) {
  if (!value) return undefined;
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value.trim());
  if (!iso) return value.trim() || undefined;
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
function formatNumber(value: number, unit?: string) {
  const text = value.toLocaleString('en-US', { maximumFractionDigits: 6 });
  if (!unit) return text;
  if (unit === '%') return `${text}%`;
  if (/^[$€£¥]$/.test(unit)) return value < 0 ? `-${unit}${text.slice(1)}` : `${unit}${text}`;
  return `${text} ${unit}`;
}
function niceTicks(low: number, high: number, count = 4): number[] {
  if (!Number.isFinite(low) || !Number.isFinite(high)) return [0, 1];
  if (low === high) { high = low === 0 ? 1 : low + Math.abs(low) * 0.5; if (low > 0) low = 0; }
  const raw = (high - low) / count, magnitude = 10 ** Math.floor(Math.log10(raw)), normalized = raw / magnitude;
  const step = (normalized < 1.5 ? 1 : normalized < 3 ? 2 : normalized < 7 ? 5 : 10) * magnitude;
  const start = Math.floor(low / step + 1e-9) * step, end = Math.ceil(high / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let tick = start; tick <= end + step / 2 && ticks.length < 14; tick += step) ticks.push(Number(tick.toPrecision(12)));
  return ticks.length > 1 ? ticks : [start, start + step];
}
const slug = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, '');
const normalized = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

/* ---------- long runs in tables ---------- */

/**
 * The width a table may fill on the printed page, in CSS px, on the narrower of the two papers a document is printed on:
 * A4 (CustomJS) with .5in side margins leaves 697px (US Letter, Browser Run, leaves 720px). A section card takes 52px of
 * padding and border, and two cards that share a row (.grid2) split the rest after their 16px gap. Beside a section's
 * text (.split) a table has the second of two columns, 1.15fr and 1fr, after their 24px gap.
 */
const PRINT_WIDTH = { card: 645, half: 288 } as const;
const besideText = (width: number) => Math.floor((width - 24) / 2.15);
/**
 * A table is as wide as its longest runs of characters that cannot break, and in print one wider than its column is
 * cut off. A run is measured in the embedded Inter at its boldest table weight (12px text, bold, with the deck's
 * allowance for kerning). CELL_PX is a cell's padding; no run is broken into pieces narrower than MIN_PX.
 */
const CELL_PX = 20, MIN_PX = 48;
const TABLE_FONT = { size: 12, weight: 700 } as const;
const charPx = (character: string) => interWidth(character, TABLE_FONT);
const GRAPHEMES = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('en', { granularity: 'grapheme' }) : null;
const graphemes = (value: string) => (GRAPHEMES ? Array.from(GRAPHEMES.segment(value), part => part.segment) : Array.from(value));
/** Scripts the browser already breaks between characters; a run of them is left as it is. */
const WRAPS_WITHIN = /([\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]+)/u;
const MARK = /^[/.\-_?&=#@:;,|\\+~]$/, DIGIT = /^\p{Nd}/u, LOWER = /^\p{Ll}/u, UPPER = /^\p{Lu}/u;
/**
 * How good a place between two characters is to break a long run: after a mark such as / . - _, then before one or at
 * a camel-case hump, then between letters; beside a digit only when nothing else is left, so a number stays whole.
 */
function breakRank(before: string, after: string) {
  if (DIGIT.test(before) || DIGIT.test(after)) return 0;
  if (MARK.test(before)) return MARK.test(after) ? 0 : 3;
  return MARK.test(after) || (LOWER.test(before) && UPPER.test(after)) ? 2 : 1;
}
/** A run broken into pieces at most `limit` px wide, each ending at the best place in the second half of its stretch. */
function runPieces(characters: readonly string[], limit: number) {
  const pieces: string[] = [];
  for (let start = 0; start < characters.length;) {
    let end = start, width = 0;
    while (end < characters.length && width + charPx(characters[end]) <= limit) width += charPx(characters[end++]);
    if (end === characters.length) { pieces.push(characters.slice(start).join('')); break; }
    end = Math.max(end, start + 1);
    let best = end, rank = -1;
    for (let at = end; at >= Math.max(start + 1, start + Math.ceil((end - start) / 2)); at--) {
      const value = breakRank(characters[at - 1], characters[at]);
      if (value > rank) { rank = value; best = at; }
    }
    pieces.push(characters.slice(start, best).join(''));
    start = best;
  }
  return pieces;
}
/** Where the browser already breaks a run: after a hyphen or dash that comes before a letter ("foreign-" "policy"). */
const AFTER_DASH = /(?<=[-\u2010\u2013\u2014])(?=\p{L})/u;
/** The parts of a run of text that cannot break: split where the browser breaks it already. */
const unbroken = (run: string) => run.split(WRAPS_WITHIN).filter((_, index) => index % 2 === 0).flatMap(part => part.split(AFTER_DASH));
const runPx = (run: string) => interWidth(run, TABLE_FONT);
/** An ordinary word, with the punctuation that wraps or ends it. A table breaks one only when nothing else lets it fit. */
const PLAIN_WORD = /^[("“‘'[]?[\p{L}\p{M}’']+[-\u2010\u2013\u2014)"”’'.,;:!?\]]*$/u;
/** The widest run, in px, a table cell keeps whole: one cap for ordinary words, one for links, handles, tags and codes. */
type Limits = { readonly word: number; readonly other: number };
const UNLIMITED: Limits = { word: Infinity, other: Infinity };
/**
 * Escaped text in which each run wider than its cap may break between its pieces. A break is a <wbr> opportunity,
 * not a character, so the text a reader copies is unchanged, and a run breaks only where it meets its column's edge.
 */
function breakable(value: string, limits: Limits) {
  if (!Number.isFinite(limits.word) && !Number.isFinite(limits.other)) return escapeHtml(value);
  const piece = (text: string) => {
    const limit = PLAIN_WORD.test(text) ? limits.word : limits.other;
    return runPx(text) > limit ? runPieces(graphemes(text), limit).map(escapeHtml).join('<wbr>') : escapeHtml(text);
  };
  const part = (text: string, index: number) => (index % 2 === 0 ? text.split(AFTER_DASH).map(piece).join('') : escapeHtml(text));
  return value.split(/(\s+)/).map(run => (/^\s/.test(run) ? escapeHtml(run) : run.split(WRAPS_WITHIN).map(part).join(''))).join('');
}
/** The widest ordinary word and the widest other run in a text, in px. */
const runsOf = (text: string) => text.split(/\s+/).flatMap(unbroken).reduce((widest, run) => {
  const key = PLAIN_WORD.test(run) ? 'word' : 'other';
  return { ...widest, [key]: Math.max(widest[key], runPx(run)) };
}, { word: 0, other: 0 });
/**
 * The caps that let a table fit `width`: none when it fits as written. Otherwise links, handles, tags and codes give
 * way first, all at the same width, so ordinary words stay whole; only a table that cannot fit even then caps its
 * widest runs of every kind (tableLimit).
 */
function tableLimits(columns: readonly { word: number; other: number }[], width: number): Limits {
  const budget = width - columns.length * CELL_PX;
  const fits = (other: number) => columns.reduce((total, column) => total + Math.max(column.word, Math.min(column.other, other)), 0) <= budget;
  const widest = Math.max(0, ...columns.map(column => column.other));
  if (fits(widest)) return UNLIMITED;
  if (fits(MIN_PX)) {
    let low = MIN_PX, high = widest;
    for (let step = 0; step < 24; step++) { const middle = (low + high) / 2; if (fits(middle)) low = middle; else high = middle; }
    return { word: Infinity, other: Math.floor(low) };
  }
  const limit = tableLimit(columns.map(column => Math.max(column.word, column.other)), width);
  return { word: limit, other: limit };
}
/**
 * The widest run, in px, a table may keep whole so that it fits `width`: unlimited when the table fits as it is;
 * otherwise only the columns with the widest runs are capped, all at the same width, so a column that fits is laid
 * out as before.
 */
function tableLimit(runs: readonly number[], width: number) {
  const budget = width - runs.length * CELL_PX, sorted = [...runs].sort((a, b) => a - b);
  let kept = 0;
  for (let index = 0; index < sorted.length; index++) {
    const capped = sorted.length - index;
    if (kept + sorted[index] * capped > budget) return Math.max(MIN_PX, (budget - kept) / capped);
    kept += sorted[index];
  }
  return Infinity;
}

/* ---------- citations and inline text ---------- */

class Citations {
  private readonly numbers = new Map<string, number>();
  constructor(private readonly known: ReadonlyMap<string, ReportSource>, private readonly cited: ReadonlySet<string>) {}
  /** IDs a report may cite: its evidence records and every ID it listed. */
  citable(id: string) { return this.known.has(id) || this.cited.has(id); }
  number(id: string) { let value = this.numbers.get(id); if (value === undefined) { value = this.numbers.size + 1; this.numbers.set(id, value); } return value; }
  numbered(id: string) { return this.numbers.get(id); }
  order() { return [...this.numbers.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id); }
}

type InlinePart = { kind: 'text'; value: string } | { kind: 'bold'; value: string } | { kind: 'under'; value: string } | { kind: 'cite'; ids: string[] };
const INLINE = /\*\*([^*\n](?:[^*\n]|\*(?!\*))*?)\*\*|\[([^[\]\n]{1,2400})\]/g;
const INLINE_UNDERLINE = /\*\*([^*\n](?:[^*\n]|\*(?!\*))*?)\*\*|\[([^[\]\n]{1,2400})\]|(?<![\w/])_([^_\n]{1,200}?)_(?![\w/])/g;
const bracketIds = (inner: string) => inner.split(/[,;]\s*|\s+/).map(id => id.trim()).filter(Boolean);
function inlineParts(text: string, citations: Citations, underline: boolean): InlinePart[] {
  const parts: InlinePart[] = [];
  let last = 0;
  for (const match of text.matchAll(underline ? INLINE_UNDERLINE : INLINE)) {
    const index = match.index ?? 0;
    let part: InlinePart | null = null;
    if (match[1] !== undefined) part = { kind: 'bold', value: match[1] };
    else if (match[2] !== undefined) {
      const ids = bracketIds(match[2]);
      if (ids.length && ids.every(id => citations.citable(id))) part = { kind: 'cite', ids };
    } else if (match[3] !== undefined && underline) part = { kind: 'under', value: match[3] };
    if (!part) continue;
    if (index > last) parts.push({ kind: 'text', value: text.slice(last, index) });
    const previous = parts.at(-1);
    if (part.kind === 'cite' && previous?.kind === 'cite') previous.ids.push(...part.ids);
    else if (part.kind === 'cite' && previous?.kind === 'text' && !previous.value.trim() && parts.at(-2)?.kind === 'cite') { parts.pop(); (parts.at(-1) as { ids: string[] }).ids.push(...part.ids); }
    else parts.push(part);
    last = index + match[0].length;
  }
  if (last < text.length) parts.push({ kind: 'text', value: text.slice(last) });
  return parts;
}
function supHtml(ids: readonly string[], citations: Citations) {
  const unique = [...new Set(ids)];
  if (!unique.length) return '';
  return `<sup class="${c('sup')}">${unique.map(id => { const n = citations.number(id); return `<a class="${c('cite')}" href="#tg-s${n}">[${n}]</a>`; }).join('')}</sup>`;
}
/** Markup for one line of report text; in a table, `limit` holds the widest runs, in px, it keeps whole (breakable). */
function inlineHtml(text: string, citations: Citations, used: Set<string>, underline = false, limit: Limits = UNLIMITED): string {
  return inlineParts(text, citations, underline).map(part => {
    if (part.kind === 'text') return breakable(part.value, limit);
    if (part.kind === 'bold') return `<strong>${inlineHtml(part.value, citations, used, underline, limit)}</strong>`;
    if (part.kind === 'under') return `<u>${breakable(part.value, limit)}</u>`;
    part.ids.forEach(id => used.add(id));
    return supHtml(part.ids, citations);
  }).join('').replace(/\s+(<sup )/g, ' $1');
}
/** The text of a line as printed, for measuring its runs: each citation is a short mark that stays with the word before it. */
function visibleText(text: string, citations: Citations): string {
  return inlineParts(text, citations, false).map(part => (part.kind === 'cite' ? part.ids.map(() => '[00]').join(' ') : part.kind === 'bold' ? visibleText(part.value, citations) : part.value)).join('');
}
function inlineText(text: string, citations: Citations, used: Set<string>, underline = false): string {
  return inlineParts(text, citations, underline).map(part => {
    if (part.kind === 'text') return part.value;
    if (part.kind === 'bold') return inlineText(part.value, citations, used, underline);
    if (part.kind === 'under') return `_${part.value}_`;
    part.ids.forEach(id => used.add(id));
    return [...new Set(part.ids)].map(id => `[${citations.number(id)}]`).join('');
  }).join('');
}

/* ---------- content blocks ---------- */

type Block = { kind: 'p'; text: string } | { kind: 'ul' | 'ol'; items: string[] };
function contentBlocks(content: string, bulletLines: boolean): Block[] {
  const blocks: Block[] = [];
  for (const raw of content.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const last = blocks.at(-1);
    const bullet = /^(?:[-•*▪●–])\s+(.+)$/.exec(line);
    const ordered = /^\(?\d{1,3}[.)]\s+(.+)$/.exec(line);
    if (bullet || (bulletLines && !ordered && !/^\*\*[^*]+\*\*:?$/.test(line))) {
      const item = bullet ? bullet[1] : line;
      if (last?.kind === 'ul') last.items.push(item); else blocks.push({ kind: 'ul', items: [item] });
    } else if (ordered) {
      if (last?.kind === 'ol') last.items.push(ordered[1]); else blocks.push({ kind: 'ol', items: [ordered[1]] });
    } else if (/^\s{2,}/.test(raw) && last && last.kind !== 'p') last.items[last.items.length - 1] += ` ${line}`;
    else blocks.push({ kind: 'p', text: line });
  }
  return blocks;
}

/* ---------- visuals ---------- */

const defaultPlacement: Record<ReportVisual['type'], 'before' | 'after' | 'aside'> = { callout: 'before', metrics: 'before', table: 'after', timeline: 'after', line: 'after', bar: 'aside', image: 'aside' };
const placementOf = (visual: ReportVisual) => visual.placement ?? defaultPlacement[visual.type];
const visualIds = (visual: ReportVisual) => [...(visual.evidenceIds ?? []), ...(visual.evidenceId ? [visual.evidenceId] : [])];

function caption(visual: ReportVisual, citations: Citations, used: Set<string>) {
  const ids = visualIds(visual).filter(id => citations.citable(id));
  ids.forEach(id => used.add(id));
  const text = visual.caption ? inlineHtml(visual.caption, citations, used) : '';
  if (!text && !ids.length) return '';
  return `<figcaption class="${c('cap')}">${text || (ids.length > 1 ? 'Sources' : 'Source')}${ids.length ? ` ${supHtml(ids, citations)}` : ''}</figcaption>`;
}
const figTitle = (visual: ReportVisual, citations: Citations, used: Set<string>) => (visual.title ? `<h3 class="${c('figT')}">${inlineHtml(visual.title, citations, used)}</h3>` : '');
function srTable(columns: readonly string[], rows: readonly (readonly string[])[]) {
  return `<table class="${c('sr')}"><thead><tr>${columns.map(column => `<th scope="col">${escapeHtml(column)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map((cell, index) => (index ? `<td>${escapeHtml(cell)}</td>` : `<th scope="row">${escapeHtml(cell)}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;
}

function barChart(visual: ReportVisual, citations: Citations, used: Set<string>) {
  const bars = visual.bars ?? [];
  const values = bars.map(bar => bar.value);
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 3);
  const low = ticks[0], high = ticks[ticks.length - 1], span = high - low || 1;
  const at = (value: number) => ((value - low) / span) * 100;
  const zero = at(0), count = bars.length;
  const rows = bars.map((bar, index) => {
    const start = Math.min(zero, at(bar.value)), width = Math.abs(at(bar.value) - zero), negative = bar.value < 0, row = index + 1;
    const label = formatNumber(bar.value, visual.unit);
    const value = negative
      ? `<span class="${c('bval', 'bvalN')}" style="left:${start.toFixed(3)}%">${escapeHtml(label)}</span>`
      : `<span class="${c('bval')}" style="left:${(start + width).toFixed(3)}%">${escapeHtml(label)}</span>`;
    return `<div class="${c('blab')}" style="grid-row:${row}">${escapeHtml(bar.label)}</div><div class="${c('btrack')}" style="grid-row:${row}"><span class="${c('bfill')}${negative ? ` ${K.bneg}` : ''}" style="left:${start.toFixed(3)}%;width:${Math.max(width, 0.4).toFixed(3)}%" title="${escapeHtml(`${bar.label}: ${label}`)}"></span>${value}</div>`;
  }).join('');
  const grid = `<div class="${c('bglayer')}" style="grid-row:1 / span ${count}">${ticks.map(tick => `<span class="${c('bgrid')}" style="left:${at(tick).toFixed(3)}%"></span>`).join('')}</div>`;
  const axis = `<div class="${c('baxis')}" style="grid-row:${count + 1}">${ticks.map(tick => `<span class="${c('btick')}" style="left:${at(tick).toFixed(3)}%">${escapeHtml(formatNumber(tick, visual.unit === '%' || /^[$€£¥]$/.test(visual.unit ?? '') ? visual.unit : undefined))}</span>`).join('')}</div>`;
  const summary = `${visual.title ?? 'Chart'}: ${bars.map(bar => `${bar.label} ${formatNumber(bar.value, visual.unit)}`).join('; ')}`;
  // Rows share whatever height the chart is given (beside text it stretches to the text), capped so bars stay a sensible size.
  const sizing = `grid-template-rows:repeat(${count},minmax(40px,1fr)) auto;max-height:${count * 104 + 30}px`;
  return `<figure class="${c('fig')}">${figTitle(visual, citations, used)}<div class="${c('bchart')}" role="img" aria-label="${escapeHtml(summary)}" style="${sizing}">${grid}${rows}${axis}</div>${srTable(['Item', visual.unit ? `Value (${visual.unit})` : 'Value'], bars.map(bar => [bar.label, formatNumber(bar.value, visual.unit)]))}${caption(visual, citations, used)}</figure>`;
}

function lineChart(visual: ReportVisual, citations: Citations, used: Set<string>, aside: boolean) {
  const categories = visual.categories ?? [], series = (visual.series ?? []).slice(0, SERIES.length);
  const all = series.flatMap(item => item.values);
  const ticks = niceTicks(Math.min(...all), Math.max(...all));
  const low = ticks[0], high = ticks[ticks.length - 1], span = high - low || 1;
  const width = aside ? 480 : 860, height = aside ? 280 : 300, top = 14, bottom = 34, left = 54, type = aside ? 12 : 11;
  const ends = series.map(item => ({ name: item.name, value: item.values[item.values.length - 1] }));
  const plotHeight = height - top - bottom;
  const y = (value: number) => top + (1 - (value - low) / span) * plotHeight;
  const endY = ends.map(end => y(end.value)).sort((a, b) => a - b);
  const endLabels = series.length > 1 && endY.every((value, index) => index === 0 || value - endY[index - 1] >= 14);
  const right = endLabels ? 118 : 18;
  const x = (index: number) => left + (categories.length > 1 ? (index * (width - left - right)) / (categories.length - 1) : 0);
  const grid = ticks.map(tick => `<line x1="${left}" x2="${width - right}" y1="${y(tick).toFixed(2)}" y2="${y(tick).toFixed(2)}" stroke="${LINE}" stroke-width="1"/><text x="${left - 8}" y="${(y(tick) + 4).toFixed(2)}" text-anchor="end" font-size="${type}" fill="${MUTED}">${escapeHtml(formatNumber(tick, visual.unit === '%' || /^[$€£¥]$/.test(visual.unit ?? '') ? visual.unit : undefined))}</text>`).join('');
  const shown = new Set<number>([categories.length - 1]);
  const step = categories.length <= 8 ? 1 : Math.ceil((categories.length - 1) / 7);
  for (let index = 0; index < categories.length - 1; index += step) if (step === 1 || categories.length - 1 - index >= step / 2) shown.add(index);
  const labels = categories.map((category, index) => shown.has(index)
    ? `<text x="${x(index).toFixed(2)}" y="${height - 12}" text-anchor="${index === 0 ? 'start' : index === categories.length - 1 ? 'end' : 'middle'}" font-size="${type}" fill="${MUTED}">${escapeHtml(category)}</text>` : '').join('');
  const markers = categories.length <= 24;
  const paths = series.map((item, seriesIndex) => {
    const color = SERIES[seriesIndex];
    const d = item.values.map((value, index) => `${index ? 'L' : 'M'}${x(index).toFixed(2)} ${y(value).toFixed(2)}`).join(' ');
    const dots = markers ? item.values.map((value, index) => `<circle cx="${x(index).toFixed(2)}" cy="${y(value).toFixed(2)}" r="4" fill="${color}" stroke="#fff" stroke-width="2"><title>${escapeHtml(`${item.name} — ${categories[index]}: ${formatNumber(value, visual.unit)}`)}</title></circle>`).join('') : '';
    return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
  }).join('');
  const endText = endLabels ? series.map(item => `<text x="${(x(categories.length - 1) + 10).toFixed(2)}" y="${(y(item.values[item.values.length - 1]) + 4).toFixed(2)}" font-size="${type}" fill="${INK2}">${escapeHtml(item.name.length > 18 ? `${item.name.slice(0, 17)}…` : item.name)}</text>`).join('') : '';
  const legend = series.length > 1 ? `<div class="${c('legend')}">${series.map((item, index) => `<span><i class="${c('sw')}" style="background:${SERIES[index]}"></i>${escapeHtml(item.name)}</span>`).join('')}</div>` : '';
  const summary = `${visual.title ?? 'Chart'}: ${series.map(item => `${item.name} from ${formatNumber(item.values[0], visual.unit)} (${categories[0]}) to ${formatNumber(item.values[item.values.length - 1], visual.unit)} (${categories[categories.length - 1]})`).join('; ')}`;
  const svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(summary)}" xmlns="http://www.w3.org/2000/svg">${grid}${labels}${paths}${endText}</svg>`;
  return `<figure class="${c('fig', 'lchart')}">${figTitle(visual, citations, used)}${legend}${svg}${srTable(['Period', ...series.map(item => item.name)], categories.map((category, index) => [category, ...series.map(item => formatNumber(item.values[index], visual.unit))]))}${caption(visual, citations, used)}</figure>`;
}

/** A table laid out to fit `width` when printed: a run too wide for that is given places to break (tableLimits). */
function tableVisual(visual: ReportVisual, citations: Citations, used: Set<string>, width: number) {
  const columns = visual.columns ?? [], rows = visual.rows ?? [];
  const count = Math.max(columns.length, ...rows.map(row => row.length));
  const limit = tableLimits(Array.from({ length: count }, (_, index) => [columns[index] ?? '', ...rows.map(row => visibleText(row[index] ?? '', citations))].map(runsOf).reduce((widest, runs) => ({ word: Math.max(widest.word, runs.word), other: Math.max(widest.other, runs.other) }), { word: 0, other: 0 })), width);
  const cell = (value: string, first: boolean) => {
    const lines = value.split(/\n+/).map(line => line.trim()).filter(Boolean);
    if (!first || lines.length < 2) return lines.map(line => inlineHtml(line, citations, used, false, limit)).join('<br>');
    return `<strong>${inlineHtml(lines[0], citations, used, false, limit)}</strong><br>${lines.slice(1).map(line => inlineHtml(line, citations, used, false, limit)).join('<br>')}`;
  };
  const table = `<div class="${c('tblw')}"><table class="${c('tbl')}"><thead><tr>${columns.map(column => `<th scope="col">${breakable(column, limit)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map((value, index) => `<td>${cell(value, index === 0)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  return visual.title || visual.caption || visual.evidenceIds?.length ? `<figure class="${c('fig')}">${figTitle(visual, citations, used)}${table}${caption(visual, citations, used)}</figure>` : table;
}

/** One visual; `width` is the printed width it is laid out in (PRINT_WIDTH, or besideText of it for an aside). */
function visualHtml(visual: ReportVisual, citations: Citations, used: Set<string>, sources: ReadonlyMap<string, ReportSource>, width: number, aside = false): string {
  switch (visual.type) {
    case 'callout': return `<div class="${c('callout')}"><p class="${c('p')}"><strong>${escapeHtml(visual.label ?? 'Note')}:</strong> ${inlineHtml(visual.text ?? '', citations, used)}</p></div>`;
    case 'table': return tableVisual(visual, citations, used, width);
    case 'bar': return barChart(visual, citations, used);
    case 'line': return lineChart(visual, citations, used, aside);
    case 'metrics': return `<figure class="${c('fig')}">${figTitle(visual, citations, used)}<div class="${c('metrics')}">${(visual.items ?? []).map(item => `<div class="${c('metric')}"><span class="${c('mv')}">${escapeHtml(item.value ?? '')}</span><span class="${c('ml')}">${inlineHtml(item.label ?? '', citations, used)}</span></div>`).join('')}</div>${caption(visual, citations, used)}</figure>`;
    case 'timeline': return `<figure class="${c('fig')}">${figTitle(visual, citations, used)}<ol class="${c('tl')}">${(visual.items ?? []).map(item => `<li><span class="${c('tld')}">${escapeHtml(item.date ?? '')}</span><span class="${c('tlt')}">${inlineHtml(item.text ?? '', citations, used)}</span></li>`).join('')}</ol>${caption(visual, citations, used)}</figure>`;
    case 'image': {
      const source = visual.evidenceId ? sources.get(visual.evidenceId) : undefined;
      const image = httpUrl(source?.imageUrl);
      const body = image
        ? `<img class="${c('img')}" src="${escapeHtml(image)}" alt="${escapeHtml(visual.caption ?? visual.title ?? 'Collected image')}" loading="lazy" referrerpolicy="no-referrer">`
        : `<div class="${c('imgph')}">The image is held in the cited evidence record. Open the source to view it.</div>`;
      return `<figure class="${c('fig')}">${figTitle(visual, citations, used)}${body}${caption(visual, citations, used)}</figure>`;
    }
  }
}

function visualText(visual: ReportVisual, citations: Citations, used: Set<string>): string[] {
  const cite = () => { const ids = visualIds(visual).filter(id => citations.citable(id)); ids.forEach(id => used.add(id)); return ids.map(id => `[${citations.number(id)}]`).join(''); };
  const note = () => [visual.caption ? inlineText(visual.caption, citations, used) : '', cite()].filter(Boolean).join(' ');
  const head = (kind: string) => `${kind}${visual.title ? ` — ${inlineText(visual.title, citations, used)}` : ''}`;
  switch (visual.type) {
    case 'callout': return [`${visual.label ?? 'Note'}: ${inlineText(visual.text ?? '', citations, used)}`];
    case 'table': return [head('Table'), (visual.columns ?? []).join(' | '), ...(visual.rows ?? []).map(row => row.map(value => inlineText(value.replace(/\s*\n+\s*/g, ' — '), citations, used)).join(' | ')), note()].filter(Boolean);
    case 'bar': return [head('Figure'), ...(visual.bars ?? []).map(bar => `${bar.label}: ${formatNumber(bar.value, visual.unit)}`), note()].filter(Boolean);
    case 'line': return [head('Figure'), ...(visual.categories ?? []).map((category, index) => `${category}: ${(visual.series ?? []).map(item => `${item.name} ${formatNumber(item.values[index], visual.unit)}`).join('; ')}`), note()].filter(Boolean);
    case 'metrics': return [head('Key figures'), ...(visual.items ?? []).map(item => `${inlineText(item.label ?? '', citations, used)}: ${item.value ?? ''}`), note()].filter(Boolean);
    case 'timeline': return [head('Timeline'), ...(visual.items ?? []).map(item => `${item.date ?? ''} — ${inlineText(item.text ?? '', citations, used)}`), note()].filter(Boolean);
    case 'image': return [`${head('Image')}${visual.caption ? `: ${inlineText(visual.caption, citations, used)}` : ''} ${cite()}`.trim()];
  }
}

/* ---------- sections ---------- */

function contentHtml(section: DocSection, citations: Citations, model: DocModel, noteStyle: boolean) {
  const used = new Set<string>();
  const blocks = contentBlocks(section.content, model.bulletLines);
  const underline = model.format === 'Talking Points';
  const rendered = blocks.map(block => block.kind === 'p'
    ? { open: `<p class="${c('p')}">`, body: inlineHtml(block.text, citations, used, underline), close: '</p>' }
    : { open: `<${block.kind} class="${c(block.kind)}">`, body: block.items.map(item => `<li>${inlineHtml(item, citations, used, underline)}</li>`).join(''), close: `</${block.kind}>` });
  return { used, finish(extraIds: readonly string[]) {
    const rest = extraIds.filter(id => !used.has(id) && citations.citable(id));
    if (rest.length) {
      rest.forEach(id => used.add(id));
      const sup = supHtml(rest, citations);
      const last = rendered.at(-1);
      if (last) last.body = last.body.replace(/(<\/li>)?$/, match => ` ${sup}${match}`);
      else rendered.push({ open: `<p class="${c('p')}">`, body: sup, close: '</p>' });
    }
    const html = rendered.map(block => `${block.open}${block.body}${block.close}`).join('');
    return noteStyle ? `<div class="${c('note')}">${html}</div>` : html;
  } };
}

/** Evidence a section's visuals cite, by list or inline, so the section text does not repeat it. */
function visualCitations(section: DocSection, citations: Citations) {
  const ids = new Set<string>();
  for (const visual of section.visuals) {
    visualIds(visual).forEach(id => ids.add(id));
    const texts = [visual.title, visual.label, visual.text, visual.caption, ...(visual.rows ?? []).flat(), ...(visual.items ?? []).flatMap(item => [item.label, item.text])];
    for (const text of texts) for (const match of (text ?? '').matchAll(/\[([^[\]\n]{1,2400})\]/g)) { const found = bracketIds(match[1]); if (found.every(id => citations.citable(id))) found.forEach(id => ids.add(id)); }
  }
  return ids;
}
/** The longest section text a chart or image sits beside; beside longer text it would squeeze the text into half the page. */
const BESIDE_TEXT = 900;
const placed = (section: DocSection) => {
  const beside = section.content.length <= BESIDE_TEXT;
  return {
    before: section.visuals.filter(visual => placementOf(visual) === 'before'),
    aside: beside ? section.visuals.filter(visual => placementOf(visual) === 'aside') : [],
    after: section.visuals.filter(visual => placementOf(visual) === 'after' || (!beside && placementOf(visual) === 'aside')),
  };
};

/** One section card; `half` when it shares its row with the next (.grid2). */
function sectionHtml(section: DocSection, index: number, citations: Citations, model: DocModel, half = false) {
  const used = new Set<string>();
  const { before, aside, after } = placed(section);
  const inVisuals = visualCitations(section, citations);
  const width = half ? PRINT_WIDTH.half : PRINT_WIDTH.card;
  const heading = `<h2 class="${c('secH')}">${String(index + 1).padStart(2, '0')} / ${escapeHtml(section.title)}${section.headline ? ` — ${escapeHtml(section.headline)}` : ''}</h2>`;
  const beforeHtml = before.map(visual => visualHtml(visual, citations, used, model.sources, width)).join('');
  const content = contentHtml(section, citations, model, !aside.length && before.at(-1)?.type === 'table');
  const body = content.finish(section.evidenceIds.filter(id => !inVisuals.has(id)));
  const asideHtml = aside.map(visual => visualHtml(visual, citations, used, model.sources, besideText(width), true)).join('');
  const afterHtml = after.map(visual => visualHtml(visual, citations, used, model.sources, width)).join('');
  const middle = aside.length ? `<div class="${c('split')}"><div>${body}</div><div class="${c('asd')}">${asideHtml}</div></div>` : body;
  return `<section class="${c('card')}">${heading}${beforeHtml}${middle}${afterHtml}</section>`;
}

function sectionText(section: DocSection, index: number, citations: Citations, model: DocModel) {
  const used = new Set<string>();
  const underline = model.format === 'Talking Points';
  const { before, aside, after } = placed(section);
  const inVisuals = visualCitations(section, citations);
  const lines = [`${index + 1}. ${section.title}${section.headline ? ` — ${section.headline}` : ''}.`];
  for (const visual of before) lines.push(...visualText(visual, citations, used));
  const contentUsed = new Set<string>(), contentLines: string[] = [];
  let letter = 0;
  for (const block of contentBlocks(section.content, model.bulletLines)) {
    if (block.kind === 'p') contentLines.push(inlineText(block.text, citations, contentUsed, underline));
    else block.items.forEach((entry, at) => contentLines.push(`${block.kind === 'ul' ? `${String.fromCharCode(97 + (letter++ % 26))}.` : `(${at + 1})`} ${inlineText(entry, citations, contentUsed, underline)}`));
  }
  const rest = section.evidenceIds.filter(id => !contentUsed.has(id) && !inVisuals.has(id) && citations.citable(id));
  if (rest.length) { if (!contentLines.length) contentLines.push(''); contentLines[contentLines.length - 1] = `${contentLines[contentLines.length - 1]} ${rest.map(id => `[${citations.number(id)}]`).join('')}`.trim(); }
  lines.push(...contentLines);
  for (const visual of [...aside, ...after]) lines.push(...visualText(visual, citations, used));
  return lines.join('\n');
}

/* ---------- document ---------- */

function sourceItem(id: string, n: number, source: ReportSource | undefined) {
  if (!source) return `<li id="tg-s${n}"><strong>Collected evidence:</strong> <span class="${c('muted')}">record details are not available in this view.</span></li>`;
  const lead = [source.publisher || (source.url ? hostOf(source.url) : 'Collected evidence'), longDate(source.date)].filter(Boolean).join(' — ');
  const url = httpUrl(source.url);
  const link = url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.title || prettyUrl(url))}</a>` : escapeHtml(source.excerpt ?? 'Collected record without a public link.');
  const stop = /[.…]<\/a>$|[.…]$/.test(link) ? '' : '.';
  return `<li id="tg-s${n}"><strong>${escapeHtml(lead)}:</strong> ${link}${stop}${source.status ? ` <span class="${c('muted')}">${escapeHtml(source.status)}.</span>` : ''}</li>`;
}
function sourceText(n: number, source: ReportSource | undefined) {
  if (!source) return `[${n}] Collected evidence; record details are not available in this view.`;
  const lead = [source.publisher || (source.url ? hostOf(source.url) : 'Collected evidence'), longDate(source.date)].filter(Boolean).join(', ');
  const url = httpUrl(source.url);
  return `[${n}] ${lead}. ${url ? `${source.title ? `${source.title}. ` : ''}${url}` : source.excerpt ?? 'Collected record without a public link.'}${source.status ? ` (${source.status})` : ''}`;
}

function digest(model: DocModel) {
  const canonical = JSON.stringify({ label: model.label, deliverableName: model.deliverableName, title: model.title, focus: model.focus, bottomLine: model.bottomLine, confidence: model.confidence, sections: model.sections, gaps: model.gaps, generatedAt: model.generatedAt, sources: [...model.sources.values()] });
  const hex = createHash('sha256').update(canonical).digest('hex').toUpperCase();
  return `TG-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

function renderModel(model: DocModel, revision: string): RenderedReport {
  const cited = new Set(model.sections.flatMap(section => [...section.evidenceIds, ...section.visuals.flatMap(visualIds)]));
  const citations = new Citations(model.sources, cited);
  const documentId = digest(model);
  const generated = model.generatedAt ? new Date(model.generatedAt) : undefined;
  const dateText = generated && !Number.isNaN(generated.getTime()) ? longDate(generated.toISOString()) ?? '' : '';
  const year = generated && !Number.isNaN(generated.getTime()) ? generated.getUTCFullYear() : new Date().getUTCFullYear();

  const summaryUsed = new Set<string>();
  const summary = model.bottomLine || model.confidence
    ? `<section class="${c('card', 'sum')}"><h2 class="${c('sumH')}">Executive summary</h2>${model.bottomLine ? model.bottomLine.split(/\n{2,}|\n/).map(line => line.trim()).filter(Boolean).map((line, index) => `<p class="${c('bl')}">${index ? '' : '<strong>Bottom line:</strong> '}${inlineHtml(line, citations, summaryUsed)}</p>`).join('') : ''}${model.confidence ? `<p class="${c('conf')}"><strong>Confidence:</strong> ${escapeHtml(model.confidence.level)}. ${inlineHtml(model.confidence.basis, citations, summaryUsed)}</p>` : ''}</section>`
    : '';

  const pairs = model.format ? new Set([...pairedHeadings(model.format)].map(normalized)) : new Set<string>();
  const cards: string[] = [];
  for (let index = 0; index < model.sections.length; index++) {
    const section = model.sections[index], next = model.sections[index + 1];
    if (next && pairs.has(normalized(section.title)) && pairs.has(normalized(next.title))) {
      cards.push(`<div class="${c('grid2')}">${sectionHtml(section, index, citations, model, true)}${sectionHtml(next, index + 1, citations, model, true)}</div>`);
      index++;
    } else cards.push(sectionHtml(section, index, citations, model));
  }

  const order = citations.order();
  const gaps = model.gaps.length ? `<h3 class="${c('gapH')}">Gaps and limitations</h3><ul class="${c('ul')}">${model.gaps.map(gap => `<li>${escapeHtml(gap)}</li>`).join('')}</ul>` : '';
  const sourcesCard = `<section class="${c('card', 'src')}"><h2 class="${c('secH')}">Sources &amp; reporting notes</h2>${order.length ? `<ol class="${c('srcL')}">${order.map((id, index) => sourceItem(id, index + 1, model.sources.get(id))).join('')}</ol>` : `<p class="${c('p', 'muted')}">No collected source is cited in this report.</p>`}${gaps}<p class="${c('rep')}">${dateText ? `Reporting cutoff: ${escapeHtml(dateText)}. ` : ''}${escapeHtml(PROVENANCE)}</p></section>`;

  const headerLine = [dateText, model.statusLabel, model.focus].filter(Boolean).join(' | ');
  const header = `<header class="${c('hdr')}"><div class="${c('htxt')}"><p class="${c('eye')}">TraceGrid | ${escapeHtml(model.deliverableName || model.label)} • Open-source assessment</p><h1 class="${c('h1')}">${escapeHtml(model.title)}</h1>${headerLine ? `<p class="${c('focus')}">${escapeHtml(headerLine)}</p>` : ''}</div><img class="${c('sig')}" src="${TRACEGRID_SIGNATURE_DATA_URI}" alt="" aria-hidden="true" draggable="false"></header>`;
  // The footer runs on every page: the issuing path prints these two lines, with the document ID and where to verify it,
  // in the foot of each page (report-pdf.ts, pageNote).
  const pageFooter = [model.title, model.deliverableName || model.label, dateText].filter(Boolean).join(' • ').toUpperCase();
  const pageMark = `TraceGrid Report Standard © ${year} TraceGrid · Proprietary presentation format`;
  const html = documentTokens(documentId)(`<style>${css}</style><article class="${c('doc')}" lang="en" data-document="${documentId}" data-page-footer="${escapeHtml(pageFooter)}" data-page-mark="${escapeHtml(pageMark)}">${header}<main>${summary}${cards.join('')}${sourcesCard}</main></article>`);

  const textUsed = new Set<string>();
  const textParts = [
    model.bottomLine ? `BOTTOM LINE: ${inlineText(model.bottomLine.replace(/\s*\n+\s*/g, ' '), citations, textUsed)}` : '',
    model.confidence ? `CONFIDENCE: ${model.confidence.level}. ${inlineText(model.confidence.basis, citations, textUsed)}` : '',
    ...model.sections.map((section, index) => sectionText(section, index, citations, model)),
    model.gaps.length ? `GAPS AND LIMITATIONS\n${model.gaps.map(gap => `- ${gap}`).join('\n')}` : '',
    citations.order().length ? `SOURCES\n${citations.order().map((id, index) => sourceText(index + 1, model.sources.get(id))).join('\n')}` : '',
  ].filter(Boolean);
  const filename = `${[slug(model.title), slug(model.deliverableName || model.label)].filter(Boolean).join('-') || 'report'}-tracegrid`;
  return { html, text: textParts.join('\n\n'), filename, documentId, title: model.title, revision };
}

/* ---------- adapters ---------- */

const sourceMap = (sources: readonly ReportSource[]) => new Map(sources.map(source => [source.id, source]));
function formattedModel(report: FormattedReport, input: { inquiry?: string; summary?: string; generatedAt?: string; statusLabel?: string; gaps?: readonly string[]; sources: readonly ReportSource[] }): DocModel {
  const label = deliverableLabel(report.format);
  return {
    label, format: report.format, deliverableName: report.deliverableName?.trim() || undefined,
    title: report.title?.trim() || input.inquiry?.trim() || label,
    // Reports saved before the standard carried no bottom line; their consolidated summary takes its place.
    focus: report.focus, bottomLine: report.bottomLine || input.summary, confidence: report.confidence ? { level: report.confidence.level, basis: report.confidence.basis } : undefined,
    sections: report.sections.map(section => ({ title: section.title, headline: section.headline, content: section.content, evidenceIds: section.evidenceIds, visuals: section.visuals ?? [] })),
    gaps: [...(input.gaps ?? [])], sources: sourceMap(input.sources), generatedAt: input.generatedAt, statusLabel: input.statusLabel,
    bulletLines: report.format === 'Talking Points',
  };
}

/** Sources from a mission result's evidence records. */
export function resultSources(evidence: MissionResult['evidence']): ReportSource[] {
  return evidence.map(item => {
    const url = httpUrl(item.sourceUrl), governance = item.governance;
    const status = governance ? [governance.validationStatus !== 'Not Reviewed' ? governance.validationStatus : '', governance.sourceWeight !== 'Unknown' ? `${governance.sourceWeight} source weight` : ''].filter(Boolean).join(' · ') : '';
    const textImage = /https?:\/\/[^\s"'<>]+\.(?:png|jpe?g|gif|webp|avif)(?:\?[^\s"'<>]*)?/i.exec(item.text ?? '')?.[0];
    return { id: item.id, url, publisher: governance?.publisher || undefined, date: governance?.publicationDate || governance?.eventDate || undefined, excerpt: url ? undefined : excerptOf(item.text), status: status || undefined, imageUrl: imageUrlOf(url) ?? httpUrl(textImage) };
  });
}

export function renderMissionResult(result: MissionResult, context: { name?: string; statusLabel?: string; revision: string }): RenderedReport {
  const sources = resultSources(result.evidence);
  if (result.formattedReport) return renderModel(formattedModel(result.formattedReport, { inquiry: context.name, summary: result.summary, generatedAt: result.generatedAt, statusLabel: context.statusLabel, gaps: result.gaps, sources }), context.revision);
  return renderModel({
    label: 'Intelligence Report', title: context.name?.trim() || 'Mission intelligence', bottomLine: result.summary,
    sections: result.sections.map(section => ({ title: section.title, content: section.content, evidenceIds: section.evidenceIds, visuals: [] })),
    gaps: result.gaps, sources: sourceMap(sources), generatedAt: result.generatedAt, statusLabel: context.statusLabel,
    bulletLines: false,
  }, context.revision);
}

export function renderWorkspaceBriefing(briefing: { result: Briefing; generatedAt: string }, sources: readonly ReportSource[], context: { statusLabel?: string; revision: string }): RenderedReport {
  const report = briefing.result;
  if (report.formattedReport) return renderModel(formattedModel(report.formattedReport, { inquiry: report.title, summary: report.summary, generatedAt: briefing.generatedAt, statusLabel: context.statusLabel, gaps: report.gaps, sources }), context.revision);
  return renderModel({
    label: 'Intelligence Briefing', title: report.title, bottomLine: report.summary,
    sections: [
      { title: 'Key findings', content: report.findings.map(finding => `- **${finding.assessment}:** ${finding.claim}${finding.evidenceIds.length ? ` [${finding.evidenceIds.join('][')}]` : ''}`).join('\n'), evidenceIds: report.findings.flatMap(finding => finding.evidenceIds), visuals: [] },
      { title: 'Risk assessment', content: report.riskAssessment, evidenceIds: [], visuals: [] },
      { title: 'Recommended actions', content: report.recommendedActions.map((action, index) => `${index + 1}. ${action}`).join('\n'), evidenceIds: [], visuals: [] },
    ],
    gaps: report.gaps, sources: sourceMap(sources), generatedAt: briefing.generatedAt, statusLabel: context.statusLabel,
    bulletLines: false,
  }, context.revision);
}

/** A complete, self-contained print document for one rendered report. */
export function printDocument(rendered: Pick<RenderedReport, 'html' | 'filename'>) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="generator" content="TraceGrid Report Standard"><title>${escapeHtml(rendered.filename)}</title></head><body style="margin:0;background:#fff">${rendered.html}</body></html>`;
}
