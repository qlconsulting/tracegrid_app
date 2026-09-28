import spec from './doctrinal-capabilities.json';
import doctrineIndex from './doctrine-index.json';
import { featureScopeId, isAbstractMcpCategory, type AbstractMcpCategory } from './categories';

/** The intake as the Mission Conductor form holds it. Feature scopes accept the owner's names or the form's ids. */
export type IntakeState = { raw_text_prompt: string; ui_feature_scopes: string[]; ui_collection_focus: string[] };

type TermSpec = { term: string; weight: number };
type AliasSpec = { alias: string; term: string; weight?: number };
type CapabilitySpec = {
  id: string; label: string; mandated: boolean; anchor: string; scopes: string[]; categories: string[];
  terms: TermSpec[]; aliases: AliasSpec[]; cues: Record<string, string[]>;
};
type Citation = { publication: string; page: number; excerpt?: string };
type IndexEntry = { capability: string; citations: Citation[]; definition?: { publication: string; page: number; text: string } };

const SPEC = spec as unknown as {
  thresholds: { infer: number; heavy: number; alias: number }; negations: string[]; clauseBreaks: string[];
  capabilities: CapabilitySpec[]; collectionFocus: Record<string, string[]>;
};
const INDEX = doctrineIndex as unknown as { publications: { id: string; title: string; edition: string }[]; terms: Record<string, IndexEntry> };
export const DOCTRINAL_CAPABILITIES: readonly CapabilitySpec[] = SPEC.capabilities;

export type DoctrinalMatch = { phrase: string; term: string; via: 'term' | 'alias'; weight: number; citation?: Citation };
export type DoctrinalIntent = {
  capability: string; label: string; mandated: boolean; score: number; heavy: boolean;
  sources: ('text' | 'ui_scope')[]; matches: DoctrinalMatch[];
  grounding: { term: string; citations: Citation[]; definition?: IndexEntry['definition'] };
};
export type CategoryResolution = { category: AbstractMcpCategory; priority: 'primary' | 'secondary'; reasons: string[]; capabilities: string[] };
export type GatewayResult = {
  intents: DoctrinalIntent[];
  categories: CategoryResolution[];
  excluded: { category: AbstractMcpCategory; reason: string }[];
  heavyText: boolean;
  notes: string[];
};

// ── Text ─────────────────────────────────────────────────────────

const KEEP = new Set(['news', 'ais', 'gps', 'ops', 'isis', 'sms', 'dns', 'analysis', 'series', 'species', 'status', 'bias', 'always', 'across', 'this', 'its', 'has',
  'was', 'is', 'us', 'yes', 'less', 'unless', 'focus', 'census', 'plus', 'basis', 'crisis', 'thesis', 'campus', 'corpus', 'bonus', 'virus', 'chaos', 'lens', 'pmesii']);

function stem(word: string): string {
  if (word.length <= 3 || KEEP.has(word)) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(ches|shes|sses|xes|zes)$/.test(word)) return word.slice(0, -2);
  if (/(ss|us|is)$/.test(word)) return word;
  return word.endsWith('s') ? word.slice(0, -1) : word;
}

function tokens(text: string): string[] {
  return text.toLowerCase()
    .replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, ' ')
    .replace(/'s\b/g, '').replace(/[^a-z0-9&'\s-]/g, ' ').replace(/[-']/g, ' ')
    .split(/\s+/).filter(Boolean).map(stem);
}

function clauses(text: string): string[][] {
  const breaks = new Set(SPEC.clauseBreaks);
  const found: string[][] = [];
  for (const sentence of text.split(/[.;!?\n:]+/)) {
    let current: string[] = [];
    for (const token of tokens(sentence)) {
      if (breaks.has(token)) { if (current.length) found.push(current); current = []; continue; }
      current.push(token);
    }
    if (current.length) found.push(current);
  }
  return found;
}

/** One insertion, deletion, substitution or adjacent transposition apart. */
function oneEditApart(left: string, right: string): boolean {
  if (left === right || Math.abs(left.length - right.length) > 1) return false;
  if (left.length === right.length) {
    const diff = [...left].map((char, index) => char === right[index] ? -1 : index).filter(index => index >= 0);
    return diff.length === 1 || (diff.length === 2 && diff[1] === diff[0] + 1 && left[diff[0]] === right[diff[1]] && left[diff[1]] === right[diff[0]]);
  }
  const [short, long] = left.length < right.length ? [left, right] : [right, left];
  for (let index = 0; index < long.length; index += 1) if (long.slice(0, index) + long.slice(index + 1) === short) return true;
  return false;
}

// ── Phrase index ─────────────────────────────────────────────────

type Entry = { words: string[]; kind: 'term' | 'alias' | 'cue' | 'negation'; capability?: string; category?: string; term?: string; weight: number; phrase: string };

const ENTRIES: Entry[] = [];
for (const capability of SPEC.capabilities) {
  for (const item of capability.terms) ENTRIES.push({ words: tokens(item.term), kind: 'term', capability: capability.id, term: item.term, weight: item.weight, phrase: item.term });
  for (const item of capability.aliases) ENTRIES.push({ words: tokens(item.alias), kind: 'alias', capability: capability.id, term: item.term, weight: item.weight ?? SPEC.thresholds.alias, phrase: item.alias });
  for (const [category, cues] of Object.entries(capability.cues)) {
    for (const cue of cues) ENTRIES.push({ words: tokens(cue), kind: 'cue', capability: capability.id, category, weight: 0, phrase: cue });
  }
}
for (const negation of SPEC.negations) ENTRIES.push({ words: tokens(negation), kind: 'negation', weight: 0, phrase: negation });
const BY_FIRST = new Map<string, Entry[]>();
for (const entry of ENTRIES) {
  if (!entry.words.length) continue;
  BY_FIRST.set(entry.words[0], [...(BY_FIRST.get(entry.words[0]) ?? []), entry]);
}
for (const options of BY_FIRST.values()) options.sort((left, right) => right.words.length - left.words.length);
const VOCABULARY = [...new Set(ENTRIES.flatMap(entry => entry.words))];
const NEGATION_REACH = 8;

function corrected(token: string): string {
  if (token.length < 6 || BY_FIRST.has(token) || VOCABULARY.includes(token)) return token;
  const near = VOCABULARY.filter(word => word.length >= 5 && word[0] === token[0] && oneEditApart(word, token));
  return near.length === 1 ? near[0] : token;
}

function citationsFor(term: string): Citation[] {
  return INDEX.terms[term]?.citations ?? [];
}

function preferJp20(citations: Citation[]): Citation[] {
  return [...citations].sort((left, right) => Number(right.publication === 'JP-2-0') - Number(left.publication === 'JP-2-0'));
}

// ── Parsing ──────────────────────────────────────────────────────

type Parsed = {
  matches: Map<string, DoctrinalMatch[]>; negatedCapabilities: Set<string>;
  cueHits: Map<string, Set<string>>; negatedCues: Map<string, string>;
};

export function parseDoctrine(text: string): Parsed {
  const parsed: Parsed = { matches: new Map(), negatedCapabilities: new Set(), cueHits: new Map(), negatedCues: new Map() };
  for (const raw of clauses(text)) {
    const words = raw.map(corrected);
    let negatedUntil = -1;
    const claimed: boolean[] = new Array(words.length).fill(false);
    for (let index = 0; index < words.length; index += 1) {
      const options = BY_FIRST.get(words[index]) ?? [];
      const here = options.filter(entry => entry.words.every((word, offset) => words[index + offset] === word));
      const negation = here.find(entry => entry.kind === 'negation');
      if (negation) { negatedUntil = index + negation.words.length + NEGATION_REACH; continue; }
      const negated = index <= negatedUntil;
      for (const entry of here) {
        if (entry.kind === 'cue') {
          const key = entry.category!;
          if (negated) parsed.negatedCues.set(key, entry.phrase);
          else parsed.cueHits.set(key, new Set([...(parsed.cueHits.get(key) ?? []), entry.phrase]));
        }
      }
      const doctrinal = here.filter(entry => entry.kind === 'term' || entry.kind === 'alias');
      if (!doctrinal.length || claimed[index]) continue;
      const longest = doctrinal[0].words.length;
      // One match per capability for a span: a cited term wins over an alias that reads the same once stemmed.
      const perCapability = new Map<string, Entry>();
      for (const entry of doctrinal.filter(item => item.words.length === longest)) {
        const held = perCapability.get(entry.capability!);
        if (!held || (held.kind === 'alias' && entry.kind === 'term')) perCapability.set(entry.capability!, entry);
      }
      for (const entry of perCapability.values()) {
        if (negated) { parsed.negatedCapabilities.add(entry.capability!); continue; }
        const list = parsed.matches.get(entry.capability!) ?? [];
        if (!list.some(match => match.phrase === entry.phrase)) {
          const citation = preferJp20(citationsFor(entry.term!))[0];
          list.push({ phrase: entry.phrase, term: entry.term!, via: entry.kind as 'term' | 'alias', weight: entry.weight, citation: citation && { publication: citation.publication, page: citation.page } });
          parsed.matches.set(entry.capability!, list);
        }
      }
      for (let offset = 0; offset < longest; offset += 1) claimed[index + offset] = true;
    }
  }
  return parsed;
}

// ── Resolution ───────────────────────────────────────────────────

function grounding(capability: CapabilitySpec, matches: DoctrinalMatch[]): DoctrinalIntent['grounding'] {
  const anchor = INDEX.terms[capability.anchor];
  const definition = anchor?.definition ?? matches.map(match => INDEX.terms[match.term]?.definition).find(Boolean);
  return { term: capability.anchor, citations: preferJp20(anchor?.citations ?? []).slice(0, 3).map(({ publication, page }) => ({ publication, page })), definition };
}

/** Intake → doctrinal capabilities → Abstract MCP Categories. Deterministic; never reads a tool or server. */
export function resolveIntake(intake: IntakeState): GatewayResult {
  const parsed = parseDoctrine(intake.raw_text_prompt ?? '');
  const scopes = new Set((intake.ui_feature_scopes ?? []).map(featureScopeId));
  const focus = (intake.ui_collection_focus ?? []).filter(value => value in SPEC.collectionFocus);
  const intents: DoctrinalIntent[] = [];
  const notes: string[] = [];
  const textCategories = new Map<AbstractMcpCategory, { reasons: string[]; capabilities: string[]; score: number }>();
  const uiCategories = new Map<AbstractMcpCategory, { reasons: string[]; capabilities: string[] }>();

  for (const capability of SPEC.capabilities) {
    const matches = parsed.matches.get(capability.id) ?? [];
    const score = Math.round(matches.reduce((sum, match) => sum + match.weight, 0) * 100) / 100;
    const fromText = score >= SPEC.thresholds.infer;
    const scoped = capability.scopes.filter(scope => scopes.has(scope));
    const fromScope = scoped.length > 0 && !parsed.negatedCapabilities.has(capability.id);
    if (!fromText && !fromScope) continue;
    intents.push({
      capability: capability.id, label: capability.label, mandated: capability.mandated, score, heavy: score >= SPEC.thresholds.heavy,
      sources: [...(fromText ? ['text' as const] : []), ...(fromScope ? ['ui_scope' as const] : [])], matches, grounding: grounding(capability, matches),
    });
    const categories = capability.categories.filter(isAbstractMcpCategory);
    if (fromText) {
      const cued = categories.filter(category => parsed.cueHits.has(category) && (capability.cues[category] ?? []).length);
      const chosen = cued.length ? cued : categories;
      for (const category of chosen) {
        const record = textCategories.get(category) ?? { reasons: [], capabilities: [], score: 0 };
        const cues = [...(parsed.cueHits.get(category) ?? [])].filter(cue => (capability.cues[category] ?? []).includes(cue));
        record.reasons.push(`${capability.id} from text (${matches.map(match => match.phrase).join(', ')})${cues.length ? `; cue: ${cues.join(', ')}` : ''}`);
        record.capabilities.push(capability.id);
        record.score = Math.max(record.score, score);
        textCategories.set(category, record);
      }
    }
    if (fromScope) {
      for (const category of categories) {
        const record = uiCategories.get(category) ?? { reasons: [], capabilities: [] };
        record.reasons.push(`UI feature scope ${scoped.join(', ')} → ${capability.id}`);
        record.capabilities.push(capability.id);
        uiCategories.set(category, record);
      }
    }
  }
  for (const value of focus) {
    for (const category of SPEC.collectionFocus[value].filter(isAbstractMcpCategory)) {
      const record = uiCategories.get(category) ?? { reasons: [], capabilities: [] };
      record.reasons.push(`UI collection focus ${value}`);
      uiCategories.set(category, record);
    }
  }

  const excluded: GatewayResult['excluded'] = [];
  for (const [category, cue] of parsed.negatedCues) {
    if (isAbstractMcpCategory(category) && !textCategories.get(category)?.reasons.some(reason => reason.includes('cue:'))) {
      excluded.push({ category, reason: `text excludes it ("${cue}")` });
    }
  }
  const excludedSet = new Set(excluded.map(item => item.category));
  const heavyText = intents.some(intent => intent.sources.includes('text') && intent.heavy);
  const uiEmpty = scopes.size === 0 && focus.length === 0;
  const categories: CategoryResolution[] = [];
  const textFirst = [...textCategories.entries()].filter(([category]) => !excludedSet.has(category)).sort((left, right) => right[1].score - left[1].score);
  for (const [category, record] of textFirst) {
    const ui = uiCategories.get(category);
    categories.push({ category, priority: 'primary', reasons: [...record.reasons, ...(ui?.reasons ?? [])], capabilities: [...new Set([...record.capabilities, ...(ui?.capabilities ?? [])])] });
  }
  for (const [category, record] of uiCategories) {
    if (textCategories.has(category) || excludedSet.has(category)) continue;
    categories.push({ category, priority: textCategories.size ? 'secondary' : 'primary', reasons: record.reasons, capabilities: record.capabilities });
  }
  if (textCategories.size && uiEmpty) notes.push(`Text inferred ${textFirst.map(([category]) => category).join(', ')} with no UI selection.`);
  const conflicting = [...uiCategories.keys()].filter(category => !textCategories.has(category) && !excludedSet.has(category));
  if (textCategories.size && conflicting.length && heavyText) {
    notes.push(`Doctrinal text takes priority over the UI toggles: ${textFirst.map(([category]) => category).join(', ')} lead; ${conflicting.join(', ')} kept as secondary.`);
  }
  for (const item of excluded) notes.push(`${item.category} excluded: ${item.reason}${uiCategories.has(item.category) ? ', overriding the UI selection' : ''}.`);
  if (!categories.length) notes.push('No doctrinal capability or UI selection resolved; ask the operator what to collect.');
  intents.sort((left, right) => Number(right.sources.includes('text')) - Number(left.sources.includes('text')) || right.score - left.score);
  return { intents, categories, excluded, heavyText, notes };
}

export function publicationTitle(id: string): string {
  return INDEX.publications.find(publication => publication.id === id)?.title ?? id;
}
