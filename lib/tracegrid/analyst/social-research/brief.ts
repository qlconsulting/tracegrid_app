/*
 * The research service's finished brief, read into one shape TraceGrid can audit and format. The service documents the
 * fields it added (evidence, claims, researchQuality, deepResearch, creative) but not the brief's other fields, so those
 * are read by kind: text, lists and small objects become findings under their own headings, and service internals
 * (collectors, scores, billing, models, workspace and CRM details) are left out. Nothing is invented: a value that is not
 * text is not turned into a statement, and evidence without a public address is not kept, since it cannot be checked.
 */

export type BriefEvidence = {
  /** S1, S2 …: the ids the report cites. */
  id: string;
  url: string; title: string; publisher: string; date?: string; excerpt: string;
  /** A post on a social platform: it settles nothing on its own. */
  social: boolean;
  /**
   * Who collected it: the research brief (the Social Research API), the Research agent (a7: Tavily, Brave, Exa), the
   * Browser Collector (a3), the Signal Monitor (a4: SocialCrawl and Scrape Creators), or a direct page read TraceGrid
   * made for a Collect URL run that nothing else returned.
   */
  origin: EvidenceOrigin;
  /** A public image the source itself carries (a page's lead image, a post's photo). Shown only when media is asked for. */
  imageUrl?: string;
  /** Media the Artifact Extraction agent (a8) pulled from the source, as public links; shown or listed only when asked for. */
  media?: { images: string[]; videos: string[]; audio: string[] };
};
export type EvidenceOrigin = 'research' | 'entity-research' | 'browser-collector' | 'signal-monitor' | 'supplemental';
/** The id prefix each origin's evidence carries, so citations never collide across lanes: the brief's S#, a7's R#, the web's W#, posts P#. */
export const ORIGIN_PREFIX: Record<EvidenceOrigin, string> = { research: 'S', 'entity-research': 'R', 'browser-collector': 'W', 'signal-monitor': 'P', supplemental: 'P' };
export const ORIGIN_LABEL: Record<EvidenceOrigin, string> = { research: 'Research brief', 'entity-research': 'Research agent (a7)', 'browser-collector': 'Browser Collector (a3)', 'signal-monitor': 'Signal Monitor (a4)', supplemental: 'Direct page read' };
/** A citation token: one or two capitals and a number, as every lane's evidence ids are written. */
export const CITE = /\[([A-Z]{1,2}\d{1,3})\]/g;
export type ClaimStatus = 'supported' | 'disputed' | 'unverified';
export type BriefClaim = { id: string; text: string; status: ClaimStatus; evidenceIds: string[]; quotes: string[] };
export type BriefFinding = { id: string; section: string; text: string; evidenceIds: string[] };
export type BriefCreative = { id: string; kind: string; text: string };
export type Brief = {
  summary: string;
  findings: BriefFinding[];
  evidence: BriefEvidence[];
  claims: BriefClaim[];
  quality: { mode: string; coverage: string; limitations: string[] };
  followUps: string[];
  gaps: string[];
  creative: BriefCreative[];
  creativeStatus: 'none' | 'complete' | 'unavailable';
};

type ObjectValue = Record<string, unknown>;
const object = (value: unknown): ObjectValue => value && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : {};
const str = (value: unknown) => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, ' ').trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : typeof value === 'string' && value.trim() ? [value] : [];
const clip = (value: string, max: number) => { const text = value.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(); return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`; };
const pick = (item: ObjectValue, keys: readonly string[]) => { for (const key of keys) { const value = str(item[key]); if (value) return value; } return ''; };

/** A key as a heading: "keyAudienceSignals" and "key_audience_signals" become "Key audience signals". */
export function humanize(key: string) {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : '';
}

const SOCIAL_HOST = /(?:^|\.)(?:x\.com|twitter\.com|facebook\.com|fb\.watch|instagram\.com|threads\.net|tiktok\.com|youtube\.com|youtu\.be|reddit\.com|redd\.it|linkedin\.com|pinterest\.[a-z.]+|pin\.it|bsky\.app|t\.me|telegram\.me|truthsocial\.com|rumble\.com|twitch\.tv|snapchat\.com|vk\.com|weibo\.com|douyin\.com|bilibili\.com|kwai\.com|mastodon\.social)$/i;
/** A public http(s) link with no credentials or port, or ''. */
export function httpLink(value: string) {
  try {
    const url = new URL(value.trim());
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port || !url.hostname.includes('.')) return '';
    return url.href;
  } catch { return ''; }
}
export const isSocialUrl = (value: string) => { try { return SOCIAL_HOST.test(new URL(value).hostname); } catch { return false; } };
/** One form for an address, so the same page linked two ways compares equal: no www, scheme, hash, tracking or trailing slash. */
export function sameAddress(value: string) {
  try {
    const url = new URL(value.trim()), host = url.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./, '');
    const keep = ['v', 'id', 'story_fbid', 'fbid', 'p'].flatMap(name => url.searchParams.has(name) ? [`${name}=${url.searchParams.get(name)}`] : []);
    return `${host}${url.pathname.replace(/\/+$/, '').toLowerCase()}${keep.length ? `?${keep.join('&')}` : ''}`;
  } catch { return ''; }
}
/** Links written into prose become their host, so the report's only links are its cited sources. */
export const stripLinks = (text: string) => text.replace(/\bhttps?:\/\/[^\s)\]>"']+/gi, match => { try { return new URL(match).hostname.replace(/^www\./, ''); } catch { return ''; } });

function isoDate(value: string) {
  if (!value) return undefined;
  const number = Number(value);
  const time = /^\d{9,13}$/.test(value) ? number * (number < 1e12 ? 1000 : 1) : /^\d{4}-\d{2}-\d{2}/.test(value) ? Date.parse(value) : NaN;
  return Number.isFinite(time) && time > 0 && time <= 8.64e15 ? new Date(time).toISOString() : undefined;
}

/** Fields the service uses for its own workings, never findings. */
const INTERNAL_KEY = /(?:^(?:id|jobid|job|state|status|analysisstatus|analysiserror|billing|createdat|updatedat|startedat|finishedat|completedat|version|schemaversion|query|platform|limit|depth|pollurl|url|mode|type|kind|meta|metadata|raw|debug|trace|requestid|score|scores|confidence|language|locale)$)|collector|provider|engine|searxng|token|credit|billing|usage|latency|duration|cost|model|tenant|workspace|crm|internal/i;
const KNOWN = new Set(['evidence', 'claims', 'researchquality', 'deepresearch', 'creative']);
const SUMMARY_KEY = /summary|overview|brief|abstract|tl.?dr|headline|bottom.?line|synopsis|executive|takeaway|conclusion/i;
const TITLE_KEYS = ['title', 'name', 'label', 'topic', 'theme', 'trend', 'insight', 'angle', 'finding', 'point', 'headline', 'signal', 'narrative', 'hook', 'hypothesis', 'caption', 'copy', 'script', 'message'] as const;
const DETAIL_KEYS = ['description', 'detail', 'details', 'summary', 'text', 'explanation', 'why', 'rationale', 'analysis', 'insight', 'implication', 'evidence'] as const;

/** One line for a small object: its title and its detail, else up to three of its text values. */
function lineOf(item: ObjectValue): string {
  const title = pick(item, TITLE_KEYS), detail = pick(item, DETAIL_KEYS);
  if (title && detail && detail !== title) return `${title}: ${detail}`;
  if (title || detail) return title || detail;
  return Object.entries(item).filter(([key, value]) => !INTERNAL_KEY.test(key) && typeof value === 'string' && value.trim()).slice(0, 3).map(([key, value]) => `${humanize(key)}: ${str(value)}`).join('; ');
}

/** Tokens an item cites its evidence by: ids, numbers, or objects carrying an id. */
function refsOf(value: unknown): string[] {
  if (typeof value === 'string') return value.split(/[,;\s]+/).map(part => part.trim()).filter(Boolean);
  if (typeof value === 'number') return [String(value)];
  if (Array.isArray(value)) return value.flatMap(entry => typeof entry === 'object' && entry ? refsOf(object(entry).id ?? object(entry).evidenceId ?? object(entry).ref ?? object(entry).number) : refsOf(entry)).slice(0, 40);
  return [];
}
const citedBy = (item: ObjectValue) => refsOf(item.evidenceIds ?? item.evidenceId ?? item.evidence ?? item.sourceIds ?? item.sources ?? item.citations ?? item.references ?? item.refs);

function statusOf(value: string): ClaimStatus {
  const text = value.toLowerCase();
  if (/unsupport|not[\s-]*support|no[\s-]*support|unverif|unconfirm|unclear|unknown|insufficient|partial|mixed/.test(text)) return 'unverified';
  if (/disput|contradict|refut|false|contest|conflict|debunk/.test(text)) return 'disputed';
  if (/support|verif|confirm|corroborat/.test(text)) return 'supported';
  return 'unverified';
}

const CREATIVE_KINDS: readonly [RegExp, string][] = [
  [/^hooks?$/i, 'Hook'], [/platform.?copy|^copy$|captions?|post.?copy/i, 'Platform copy'], [/carousel|slides?/i, 'Carousel slide'],
  [/shot.?lists?|video/i, 'Video shot list'], [/hypothes|tests?$/i, 'Test hypothesis'],
];

/** Reads the service's analysis. Pure: the same analysis always reads the same way. */
export function readBrief(analysis: Record<string, unknown> | null | undefined): Brief {
  let root = object(analysis);
  // A brief nested once under its own key is read from there.
  const keys = Object.keys(root);
  if (keys.length === 1 && ['brief', 'result', 'report', 'analysis'].includes(keys[0].toLowerCase()) && Object.keys(object(root[keys[0]])).length) root = object(root[keys[0]]);

  // Evidence first: the ids every claim and finding cites.
  const evidence: BriefEvidence[] = [], byRef = new Map<string, string>(), byNumber = new Map<number, string>(), seen = new Map<string, string>();
  list(root.evidence).slice(0, 150).forEach((raw, index) => {
    const item = object(raw);
    const url = httpLink(pick(item, ['url', 'sourceUrl', 'source_url', 'link', 'href', 'permalink']));
    const ownId = str(item.id ?? item.evidenceId ?? item.number ?? item.index);
    const remember = (id: string) => {
      if (ownId) byRef.set(ownId, id);
      const number = /^\D{0,10}?(\d{1,3})$/.exec(ownId)?.[1];
      if (number && !byNumber.has(Number(number))) byNumber.set(Number(number), id);
      if (!byNumber.has(index + 1)) byNumber.set(index + 1, id);
    };
    if (!url) return;
    const same = sameAddress(url), known = seen.get(same);
    if (known) { remember(known); return; }
    const host = new URL(url).hostname.replace(/^www\./, '');
    const id = `S${evidence.length + 1}`;
    seen.set(same, id);
    remember(id);
    evidence.push({
      id, url,
      title: clip(stripLinks(pick(item, ['title', 'name', 'headline', 'sourceTitle'])) || host, 300),
      publisher: clip(pick(item, ['publisher', 'source', 'sourceName', 'site', 'siteName', 'author', 'channel', 'account', 'domain']) || host, 160),
      ...(isoDate(pick(item, ['publishedAt', 'published_at', 'date', 'publishedDate', 'postedAt', 'createdAt', 'created_at', 'timestamp'])) ? { date: isoDate(pick(item, ['publishedAt', 'published_at', 'date', 'publishedDate', 'postedAt', 'createdAt', 'created_at', 'timestamp'])) } : {}),
      excerpt: clip(stripLinks(pick(item, ['excerpt', 'snippet', 'quote', 'text', 'content', 'summary', 'description'])), 1500),
      social: isSocialUrl(url), origin: 'research',
    });
  });
  const resolve = (token: string): string | undefined => {
    const clean = token.replace(/^[[(#]+|[\])]+$/g, '').trim();
    if (byRef.has(clean)) return byRef.get(clean);
    const number = /^(?:e|s|ev|evidence|source|src|ref|r)?[\s#_.-]*(\d{1,3})$/i.exec(clean)?.[1];
    return number ? byNumber.get(Number(number)) : undefined;
  };
  const ids = (tokens: string[]) => [...new Set(tokens.map(resolve).filter((id): id is string => Boolean(id)))];
  /** Inline citations in the service's text become the report's ids; a citation to nothing kept is dropped. */
  const cite = (text: string, found: string[]) => stripLinks(text).replace(/\[([^\]\n]{1,40})\]/g, (match, inner: string) => {
    const tokens = inner.split(/[,;]|\band\b/).map(part => part.trim()).filter(Boolean);
    const resolved = tokens.map(resolve);
    if (resolved.length && resolved.every(Boolean)) { found.push(...resolved as string[]); return (resolved as string[]).map(id => `[${id}]`).join(''); }
    return /\d/.test(inner) ? '' : match;
  }).replace(/[ \t]{2,}/g, ' ').trim();

  const claims: BriefClaim[] = [];
  for (const raw of list(root.claims).slice(0, 60)) {
    const item = typeof raw === 'string' ? { claim: raw } : object(raw);
    const found: string[] = [];
    const text = clip(cite(pick(item, ['claim', 'text', 'statement', 'summary', 'title']), found), 1200);
    if (text.length < 8) continue;
    const quotes = list(item.quotations ?? item.quotes ?? item.quote ?? item.excerpts).map(quote => typeof quote === 'string' ? str(quote) : pick(object(quote), ['text', 'quote', 'excerpt'])).filter(Boolean).map(quote => clip(stripLinks(quote), 600)).slice(0, 4);
    claims.push({ id: `C${claims.length + 1}`, text, status: statusOf(pick(item, ['status', 'label', 'verdict', 'support', 'assessment', 'verification'])), evidenceIds: [...new Set([...ids(citedBy(item)), ...found])], quotes });
  }

  const quality = object(root.researchQuality);
  const described = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? str(value)
    : Object.entries(object(value)).filter(([key, entry]) => !INTERNAL_KEY.test(key) && (typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean')).slice(0, 6).map(([key, entry]) => `${humanize(key)}: ${String(entry)}`).join('; ');
  const deep = object(root.deepResearch);
  const followUps = list(deep.followUpSearches ?? deep.searches ?? deep.followUps ?? deep.queries).map(entry => typeof entry === 'string' ? str(entry) : pick(object(entry), ['query', 'search', 'q', 'text'])).filter(Boolean).map(entry => clip(stripLinks(entry), 300)).slice(0, 6);
  const gaps = [...list(deep.remainingGaps ?? deep.gaps ?? deep.openQuestions ?? deep.unresolved), ...list(root.gaps ?? root.remainingGaps)]
    .map(entry => typeof entry === 'string' ? str(entry) : pick(object(entry), ['gap', 'question', 'text', 'description'])).filter(Boolean).map(entry => clip(stripLinks(entry), 600));

  const creativeRoot = object(root.creative);
  const creative: BriefCreative[] = [];
  for (const [key, value] of Object.entries(creativeRoot)) {
    const kind = CREATIVE_KINDS.find(([pattern]) => pattern.test(key))?.[1];
    if (!kind) continue;
    const entries = Array.isArray(value) ? value : value && typeof value === 'object' ? Object.entries(object(value)).map(([name, entry]) => typeof entry === 'string' ? `${humanize(name)}: ${entry}` : entry) : list(value);
    for (const entry of entries.slice(0, 8)) {
      const item = object(entry);
      const shots = list(item.shots ?? item.scenes).map(shot => typeof shot === 'string' ? str(shot) : lineOf(object(shot))).filter(Boolean);
      const text = typeof entry === 'string' ? str(entry) : [lineOf(item), shots.length ? shots.join(' / ') : ''].filter(Boolean).join(' — ');
      if (text) creative.push({ id: `K${creative.length + 1}`, kind, text: clip(stripLinks(text), 900) });
    }
  }
  const creativeStatus = /unavailable/i.test(str(creativeRoot.status)) ? 'unavailable' : creative.length ? 'complete' : 'none';

  // Everything else the brief holds: its summary, then its own sections, in the order the service wrote them.
  let summary = '';
  const findings: BriefFinding[] = [];
  const add = (section: string, raw: string, cites: string[] = []) => {
    if (findings.length >= 40 || findings.filter(finding => finding.section === section).length >= 12) return;
    const found: string[] = [];
    const text = clip(cite(raw, found), 1200);
    if (text.length >= 3) findings.push({ id: `F${findings.length + 1}`, section, text, evidenceIds: [...new Set([...ids(cites), ...found])] });
  };
  const read = (section: string, value: unknown, depth: number) => {
    if (typeof value === 'string') add(section, str(value));
    else if (Array.isArray(value)) for (const entry of value.slice(0, 12)) { if (typeof entry === 'string') add(section, str(entry)); else if (entry && typeof entry === 'object') add(section, lineOf(object(entry)), citedBy(object(entry))); }
    else if (value && typeof value === 'object' && depth < 1) for (const [key, entry] of Object.entries(object(value)).slice(0, 12)) {
      if (INTERNAL_KEY.test(key)) continue;
      if (typeof entry === 'string') add(section, `${humanize(key)}: ${str(entry)}`);
      else read(`${section} · ${humanize(key)}`, entry, depth + 1);
    }
  };
  for (const [key, value] of Object.entries(root).slice(0, 24)) {
    if (KNOWN.has(key.toLowerCase()) || INTERNAL_KEY.test(key) || /^gaps$|^remaininggaps$/i.test(key)) continue;
    if (!summary && typeof value === 'string' && SUMMARY_KEY.test(key) && str(value).length >= 20) { const found: string[] = []; summary = clip(cite(str(value), found), 4000); continue; }
    read(humanize(key), value, 0);
  }

  return {
    summary, findings, evidence, claims,
    quality: { mode: clip(described(quality.mode), 200), coverage: clip(described(quality.coverage), 600), limitations: list(quality.limitations).map(str).filter(Boolean).map(entry => clip(stripLinks(entry), 600)).slice(0, 10) },
    followUps, gaps: [...new Set(gaps)].slice(0, 12), creative, creativeStatus,
  };
}

/** Everything the brief's sources say: what the report's figures are checked against. Quotations count only as part of their source. */
export const evidenceCorpus = (brief: Pick<Brief, 'evidence'>) => brief.evidence.map(item => `${item.title}\n${item.publisher}\n${item.excerpt}`).join('\n');
