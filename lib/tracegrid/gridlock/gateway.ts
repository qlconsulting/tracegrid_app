import spec from './doctrinal-capabilities.json';
import doctrineIndex from './doctrine-index.json';
import realWords from './real-words.json';
import semanticAnchorData from './semantic-anchors.json';
import toolTaxonomy from './tool-taxonomy.json';
import routingCapabilities from '../../../data/routing/capabilities.json';
import { abstractMcpCategories, featureScopeId, isAbstractMcpCategory, type AbstractMcpCategory } from './categories';
import { phoneticCorrection, phoneticIndex, type Correction } from './fuzzy';
import { stem, tokens, words } from './text';
import { vectorIndex, type VectorDoc, type VectorIndex } from './vector';

/** The intake as the Mission Conductor form holds it. Feature scopes accept the owner's names or the form's ids. */
/** `ui_source_scope` holds the Source Scope inputs the owner selected. The gateway does not read it; the Mission Tool Map binding does. */
export type IntakeState = { raw_text_prompt: string; ui_feature_scopes: string[]; ui_collection_focus: string[]; ui_source_scope?: string[] };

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
  capabilities: CapabilitySpec[]; collectionFocus: Record<string, string[]>; coverage: { capability: string };
  hybrid: { weights: { vector: number; lexicon: number; ui: number }; infer: number; vectorFloor: number; vectorCeiling: number; relative: number };
  semantic: { vectorFloor: number; vectorCeiling: number; relative: number };
  candidates: { count: number; minimumText: number };
};
const INDEX = doctrineIndex as unknown as { publications: { id: string; title: string; edition: string }[]; terms: Record<string, IndexEntry> };
export const DOCTRINAL_CAPABILITIES: readonly CapabilitySpec[] = SPEC.capabilities;

export type DoctrinalMatch = { phrase: string; term: string; via: 'term' | 'alias'; weight: number; citation?: Citation };
export type DoctrinalIntent = {
  capability: string; label: string; mandated: boolean; score: number; heavy: boolean;
  sources: ('text' | 'ui_scope' | 'history')[]; matches: DoctrinalMatch[];
  grounding: { term: string; citations: Citation[]; definition?: IndexEntry['definition'] };
};
export type CategoryResolution = { category: AbstractMcpCategory; priority: 'primary' | 'secondary'; reasons: string[]; capabilities: string[] };
export type GatewayResult = {
  intents: DoctrinalIntent[];
  categories: CategoryResolution[];
  excluded: { category: AbstractMcpCategory; reason: string }[];
  heavyText: boolean;
  notes: string[];
  inherited?: { missions: number; categories: { category: AbstractMcpCategory; weight: number }[] };
  /** Layer 2's scores for every category with any evidence, strongest first. */
  scores?: CategoryScore[];
};
export type CategoryScore = { category: AbstractMcpCategory; vector: number; lexicon: number; ui: number; final: number };
/** Text describing a category's tools, read from the Mission Tool Map. Layer 2 compares the prompt with it. */
export type ProfileRow = { category: AbstractMcpCategory; text: string };
/** A category's best semantic match for a text: the cosine and the anchor that produced it. */
export type SemanticMatch = { score: number; text: string };
export type GatewayOptions = {
  profiles?: readonly ProfileRow[];
  /** Layer 2's semantic similarities for an intake's text, computed beforehand by the local model (semantic.ts). */
  semantic?: (text: string) => ReadonlyMap<AbstractMcpCategory, SemanticMatch> | undefined;
};

// ── Text ─────────────────────────────────────────────────────────

/** Clauses as stemmed tokens, each with the unstemmed words they came from. */
function clauses(text: string): { tokens: string[]; words: string[] }[] {
  const breaks = new Set(SPEC.clauseBreaks);
  const found: { tokens: string[]; words: string[] }[] = [];
  for (const sentence of text.split(/[.;!?\n:]+/)) {
    let current = { tokens: [] as string[], words: [] as string[] };
    for (const word of words(sentence)) {
      const token = stem(word);
      if (breaks.has(token)) { if (current.tokens.length) found.push(current); current = { tokens: [], words: [] }; continue; }
      current.tokens.push(token);
      current.words.push(word);
    }
    if (current.tokens.length) found.push(current);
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
const VOCABULARY_SET = new Set(VOCABULARY);
const TERM_WORDS = phoneticIndex(SPEC.capabilities.flatMap(capability => capability.terms.flatMap(item => tokens(item.term))));
// English words that a correction would otherwise turn into doctrine ("warming", "influenza"). Built offline from a
// dictionary by scripts/gridlock-real-words.ts.
const REAL_WORDS = new Set((realWords as { words: string[] }).words);
const NEGATION_REACH = 8;

/** The words GRIDLOCK reads, lowercased and stemmed as the doctrine index is. */
export function normalizedWords(text: string): string[] {
  return tokens(text);
}

/**
 * A misspelled word: one edit from exactly one vocabulary word (six letters or more, same first letter), or, as Layer 3,
 * a phonetic match to a word of the 85 doctrinal terms.
 */
export function spellingCorrection(token: string): Correction | undefined {
  if (token.length < 5 || BY_FIRST.has(token) || VOCABULARY_SET.has(token)) return undefined;
  if (token.length >= 6) {
    const near = VOCABULARY.filter(word => word.length >= 5 && word[0] === token[0] && oneEditApart(word, token));
    if (near.length === 1) return { word: near[0], distance: 1, rule: 'edit' };
  }
  return phoneticCorrection(token, TERM_WORDS);
}

type Spelling = { from: string; to: string; rule: Correction['rule'] };

function corrected(token: string, spelled: Spelling[]): string {
  if (REAL_WORDS.has(token)) return token;
  const correction = spellingCorrection(token);
  if (correction && !spelled.some(item => item.from === token)) spelled.push({ from: token, to: correction.word, rule: correction.rule });
  return correction?.word ?? token;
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
  cueHits: Map<string, Set<string>>; negatedCues: Map<string, string>; spelled: Spelling[];
  /** Each clause's corrected words outside negated spans: what the lexical fallback compares. */
  affirmed: string[][];
  /** Each clause's own words outside negated spans, as the semantic model reads them. */
  affirmedText: string[];
};

export function parseDoctrine(text: string): Parsed {
  const parsed: Parsed = { matches: new Map(), negatedCapabilities: new Set(), cueHits: new Map(), negatedCues: new Map(), spelled: [], affirmed: [], affirmedText: [] };
  for (const clause of clauses(text)) {
    const words = clause.tokens.map(token => corrected(token, parsed.spelled));
    const affirmed: string[] = [];
    const plain: string[] = [];
    parsed.affirmed.push(affirmed);
    let negatedUntil = -1;
    const claimed: boolean[] = new Array(words.length).fill(false);
    for (let index = 0; index < words.length; index += 1) {
      const options = BY_FIRST.get(words[index]) ?? [];
      const here = options.filter(entry => entry.words.every((word, offset) => words[index + offset] === word));
      const negation = here.find(entry => entry.kind === 'negation');
      if (negation) { negatedUntil = index + negation.words.length + NEGATION_REACH; continue; }
      const negated = index <= negatedUntil;
      if (!negated) { affirmed.push(words[index]); plain.push(clause.words[index]); }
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
    if (plain.length) parsed.affirmedText.push(plain.join(' '));
  }
  return parsed;
}

/** The texts the semantic model compares for an intake: each clause's words outside negated spans. */
export function semanticUnits(text: string): string[] {
  return [...new Set(parseDoctrine(text).affirmedText)];
}

// ── Resolution ───────────────────────────────────────────────────

function grounding(capability: CapabilitySpec, matches: DoctrinalMatch[]): DoctrinalIntent['grounding'] {
  const anchor = INDEX.terms[capability.anchor];
  const definition = anchor?.definition ?? matches.map(match => INDEX.terms[match.term]?.definition).find(Boolean);
  return { term: capability.anchor, citations: preferJp20(anchor?.citations ?? []).slice(0, 3).map(({ publication, page }) => ({ publication, page })), definition };
}

// ── Layer 2: hybrid score ────────────────────────────────────────

// Each capability's cited terms and aliases describe all of its categories; its cues describe the category they select.
const DOCTRINE_DOCS: VectorDoc[] = SPEC.capabilities.flatMap(capability => capability.categories.filter(isAbstractMcpCategory).map(category => ({
  category, text: [INDEX.terms[capability.anchor]?.definition?.text, ...capability.terms.map(item => item.term), ...capability.aliases.map(item => item.alias), ...(capability.cues[category] ?? [])].filter(Boolean).join('. '),
})));
const withProfiles = new WeakMap<readonly ProfileRow[], VectorDoc[]>();
function vectorsFor(profiles?: readonly ProfileRow[]): VectorIndex {
  if (!profiles?.length) return vectorIndex(DOCTRINE_DOCS);
  let docs = withProfiles.get(profiles);
  if (!docs) { docs = [...DOCTRINE_DOCS, ...profiles]; withProfiles.set(profiles, docs); }
  return vectorIndex(docs);
}
const round = (value: number) => Math.round(value * 1000) / 1000;

/** How far the prompt sits from a category's closest text, rescaled so the floor is 0 and the ceiling 1. */
function vectorScore(similarity: number, scale: { vectorFloor: number; vectorCeiling: number }): number {
  return Math.min(1, Math.max(0, (similarity - scale.vectorFloor) / (scale.vectorCeiling - scale.vectorFloor)));
}

const OWNER_ANCHORS: ProfileRow[] = Object.entries((semanticAnchorData as unknown as { anchors: Record<string, string[]> }).anchors)
  .flatMap(([category, phrases]) => isAbstractMcpCategory(category) ? phrases.map(text => ({ category, text })) : []);

const CLUSTERS = (toolTaxonomy as unknown as { clusters: Record<string, string> }).clusters;
// The routing capability vocabulary (data/routing/capabilities.json): each capability's label, description, seed phrases
// and paraphrases, under the category of its registry cluster. heldout-paraphrases.json is never an anchor.
const CAPABILITY_ANCHORS: ProfileRow[] = (routingCapabilities as unknown as { capabilities: { domain: string; label: string; description: string; seeds: string[]; paraphrases?: string[] }[] }).capabilities
  .flatMap(capability => {
    const category = CLUSTERS[capability.domain];
    return isAbstractMcpCategory(category) ? [capability.label, capability.description, ...capability.seeds, ...(capability.paraphrases ?? [])].map(text => ({ category, text })) : [];
  });

/**
 * The semantic anchor space: the owner's everyday phrasings and the routing capability vocabulary. Doctrine already
 * scores through the lexicon weight, and doctrinal phrases or tool names that stand for several categories blur the
 * space: on the tuning benchmark, adding them lowered the model's first-choice accuracy by two to five points.
 */
export function semanticAnchors(): ProfileRow[] {
  const seen = new Set<string>();
  return [...OWNER_ANCHORS, ...CAPABILITY_ANCHORS].filter(anchor => {
    const key = `${anchor.category}\u0000${anchor.text.trim().toLowerCase()}`;
    return anchor.text.trim().length > 1 && !seen.has(key) && Boolean(seen.add(key));
  });
}

/**
 * Intake → doctrinal capabilities → Abstract MCP Categories. Deterministic; never reads a tool or server.
 *
 * Every category is scored as Final = 0.5·V + 0.3·L + 0.2·U: V is the semantic similarity (all-MiniLM-L6-v2, passed in
 * as `options.semantic`) between the prompt's clauses and the category's anchors, or, without the model, the lexical
 * similarity to its doctrine and Mission Tool Map texts; L is its doctrinal lexicon weight (a capability at the heavy
 * threshold scores 1) and U the operator's toggles. The text part (0.5·V + 0.3·L) reaching 0.15, the weight of one cited
 * doctrinal term, infers the category from the text. A doctrinal match always infers its categories; a category found
 * only by similarity must also come within the relative margin of the strongest text category. UI toggles alone keep
 * their earlier role.
 */
export function resolveIntake(intake: IntakeState, options: GatewayOptions = {}): GatewayResult {
  const text = intake.raw_text_prompt ?? '';
  const parsed = parseDoctrine(text);
  const scopes = new Set((intake.ui_feature_scopes ?? []).map(featureScopeId));
  const focus = (intake.ui_collection_focus ?? []).filter(value => value in SPEC.collectionFocus);
  const { weights, infer } = SPEC.hybrid;
  const intents: DoctrinalIntent[] = [];
  const notes: string[] = [];
  const lexicon = new Map<AbstractMcpCategory, { reasons: string[]; capabilities: string[]; weight: number; inferred: boolean }>();
  const uiCategories = new Map<AbstractMcpCategory, { reasons: string[]; capabilities: string[] }>();

  for (const capability of SPEC.capabilities) {
    const matches = parsed.matches.get(capability.id) ?? [];
    const score = Math.round(matches.reduce((sum, match) => sum + match.weight, 0) * 100) / 100;
    const fromText = score >= SPEC.thresholds.infer;
    const scoped = capability.scopes.filter(scope => scopes.has(scope));
    const fromScope = scoped.length > 0 && !parsed.negatedCapabilities.has(capability.id);
    const categories = capability.categories.filter(isAbstractMcpCategory);
    if (score > 0) {
      const cued = categories.filter(category => parsed.cueHits.has(category) && (capability.cues[category] ?? []).length);
      for (const category of cued.length ? cued : categories) {
        const record = lexicon.get(category) ?? { reasons: [], capabilities: [], weight: 0, inferred: false };
        const cues = [...(parsed.cueHits.get(category) ?? [])].filter(cue => (capability.cues[category] ?? []).includes(cue));
        record.reasons.push(`${capability.id} from text (${matches.map(match => match.phrase).join(', ')})${cues.length ? `; cue: ${cues.join(', ')}` : ''}`);
        record.capabilities.push(capability.id);
        record.weight = Math.max(record.weight, Math.min(1, score / SPEC.thresholds.heavy));
        record.inferred ||= fromText;
        lexicon.set(category, record);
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
    if (!fromText && !fromScope) continue;
    intents.push({
      capability: capability.id, label: capability.label, mandated: capability.mandated, score, heavy: score >= SPEC.thresholds.heavy,
      sources: [...(fromText ? ['text' as const] : []), ...(fromScope ? ['ui_scope' as const] : [])], matches, grounding: grounding(capability, matches),
    });
  }
  for (const value of focus) {
    for (const category of SPEC.collectionFocus[value].filter(isAbstractMcpCategory)) {
      const record = uiCategories.get(category) ?? { reasons: [], capabilities: [] };
      record.reasons.push(`UI collection focus ${value}`);
      uiCategories.set(category, record);
    }
  }

  // The local model's similarities when they were computed; the lexical vector space stands in when the model is absent.
  const semantic = options.semantic?.(text);
  const similar = semantic ?? vectorsFor(options.profiles).similarities(parsed.affirmed.flat().join(' '));
  const scale = semantic ? SPEC.semantic : SPEC.hybrid;
  const { relative } = scale;
  const scores: CategoryScore[] = abstractMcpCategories.map(category => {
    const vector = vectorScore(similar.get(category)?.score ?? 0, scale);
    const lexical = lexicon.get(category)?.weight ?? 0;
    const ui = uiCategories.has(category) ? 1 : 0;
    return { category, vector: round(vector), lexicon: round(lexical), ui, final: round(weights.vector * vector + weights.lexicon * lexical + weights.ui * ui) };
  });
  const textPart = (score: CategoryScore) => round(score.final - weights.ui * score.ui);
  const excluded: GatewayResult['excluded'] = [];
  for (const [category, cue] of parsed.negatedCues) {
    if (isAbstractMcpCategory(category) && !lexicon.get(category)?.reasons.some(reason => reason.includes('cue:'))) {
      excluded.push({ category, reason: `text excludes it ("${cue}")` });
    }
  }
  const excludedSet = new Set(excluded.map(item => item.category));
  const eligible = scores.filter(score => !excludedSet.has(score.category));
  const strongest = Math.max(0, ...eligible.filter(score => lexicon.get(score.category)?.inferred || textPart(score) >= infer).map(textPart));
  const fromText = eligible.filter(score => lexicon.get(score.category)?.inferred || (textPart(score) >= infer && textPart(score) >= relative * strongest))
    .sort((left, right) => right.final - left.final || abstractMcpCategories.indexOf(left.category) - abstractMcpCategories.indexOf(right.category));
  const textSet = new Set(fromText.map(score => score.category));
  const heavyText = intents.some(intent => intent.sources.includes('text') && intent.heavy);
  const uiEmpty = scopes.size === 0 && focus.length === 0;
  // Doctrine leads the toggles. Without a doctrinal match, a toggle (0.2) outweighs any similarity weaker than it.
  const doctrine = fromText.some(score => lexicon.get(score.category)?.inferred);
  const toggled = [...uiCategories.keys()].some(category => !excludedSet.has(category));
  const leads = new Set(fromText.filter(score => doctrine || !toggled || textPart(score) > weights.ui).map(score => score.category));
  const categories: CategoryResolution[] = [];
  for (const score of fromText) {
    const record = lexicon.get(score.category);
    const match = similar.get(score.category);
    const semantic = !record?.inferred && match ? [`semantic match ${round(match.score)} to "${match.text.slice(0, 80)}"`] : [];
    const ui = uiCategories.get(score.category);
    categories.push({ category: score.category, priority: leads.has(score.category) || ui ? 'primary' : 'secondary', reasons: [...(record?.inferred ? record.reasons : []), ...semantic, ...(ui?.reasons ?? [])],
      capabilities: [...new Set([...(record?.inferred ? record.capabilities : []), ...(ui?.capabilities ?? [])])] });
  }
  for (const [category, record] of uiCategories) {
    if (textSet.has(category) || excludedSet.has(category)) continue;
    categories.push({ category, priority: doctrine ? 'secondary' : 'primary', reasons: record.reasons, capabilities: record.capabilities });
  }
  categories.sort((left, right) => Number(right.priority === 'primary') - Number(left.priority === 'primary'));
  if (textSet.size && uiEmpty) notes.push(`Text inferred ${fromText.map(score => score.category).join(', ')} with no UI selection.`);
  const conflicting = [...uiCategories.keys()].filter(category => !textSet.has(category) && !excludedSet.has(category));
  if (textSet.size && conflicting.length && heavyText) {
    notes.push(`Doctrinal text takes priority over the UI toggles: ${fromText.map(score => score.category).join(', ')} lead; ${conflicting.join(', ')} kept as secondary.`);
  }
  for (const item of excluded) notes.push(`${item.category} excluded: ${item.reason}${uiCategories.has(item.category) ? ', overriding the UI selection' : ''}.`);
  if (parsed.spelled.length) notes.push(`Spelling: read ${parsed.spelled.map(item => `"${item.from}" as "${item.to}" (${item.rule})`).join(', ')}.`);
  if (!categories.length) notes.push('No doctrinal capability or UI selection resolved; ask the operator what to collect.');
  intents.sort((left, right) => Number(right.sources.includes('text')) - Number(left.sources.includes('text')) || right.score - left.score);
  return { intents, categories, excluded, heavyText, notes, scores: scores.filter(score => score.final > 0).sort((left, right) => right.final - left.final) };
}

/** The next categories by text evidence after those resolved, for the planner to bind as candidates. */
export function candidateCategories(result: GatewayResult): AbstractMcpCategory[] {
  const taken = new Set([...result.categories.map(entry => entry.category), ...result.excluded.map(entry => entry.category)]);
  return (result.scores ?? []).filter(score => !taken.has(score.category) && score.final - SPEC.hybrid.weights.ui * score.ui >= SPEC.candidates.minimumText)
    .slice(0, SPEC.candidates.count).map(score => score.category);
}

/** The categories of the doctrine's covering discipline, bound when a resolved category has no connected server. */
export function coverageCategories(): AbstractMcpCategory[] {
  return (SPEC.capabilities.find(capability => capability.id === SPEC.coverage.capability)?.categories ?? []).filter(isAbstractMcpCategory);
}

export function publicationTitle(id: string): string {
  return INDEX.publications.find(publication => publication.id === id)?.title ?? id;
}

// ── Layer 1: workspace history ───────────────────────────────────

/** A mission from the same workspace. Its categories are resolved again from its intake when they were not kept. */
export type WorkspaceMission = IntakeState & { categories?: readonly Pick<CategoryResolution, 'category' | 'priority'>[] };

const HISTORY_DEPTH = 3;
const RECENCY = [0.5, 0.3, 0.2];
const INHERIT_PRIMARY = 0.5;
const INHERIT_SECONDARY = 0.2;
const SHORTHAND_WORDS = 8;
const ANAPHORA = /\b(it|that|this|these|them|those|same|again|usual|previous|last one|rerun|re-run|redo|repeat|continue|resume)\b/i;
const FILLER = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'for', 'on', 'in', 'at', 'by', 'with', 'please', 'pl', 'plz', 'can', 'you', 'we', 'i', 'me', 'our', 'my', 'just', 'now', 'run', 'do', 'check', 'go', 'get', 'it', 'that', 'this']);

/** A prompt too short or too referential to route on its own: "Run it", "Check the tags", "same again for Niger". */
export function shorthandPrompt(text: string): boolean {
  const words = tokens(text).filter(word => !FILLER.has(word));
  return words.length <= SHORTHAND_WORDS || ANAPHORA.test(text);
}

/**
 * Layer 1. A shorthand or zero-context prompt that names no strong doctrinal capability inherits the category context of
 * the last three workspace missions, newest weighted most (0.5, 0.3, 0.2; a secondary category counts half). A category
 * reaching 0.5 becomes a primary routing vector and one reaching 0.2 a secondary one. The current prompt's exclusions
 * still apply, and a detailed prompt is never overridden by history.
 */
export function resolveIntakeWithHistory(intake: IntakeState, recentWorkspaceHistory?: readonly WorkspaceMission[] | null, options: GatewayOptions = {}): GatewayResult {
  const current = resolveIntake(intake, options);
  const history = (recentWorkspaceHistory ?? []).slice(0, HISTORY_DEPTH);
  if (!history.length || !shorthandPrompt(intake.raw_text_prompt ?? '') || current.heavyText) return current;
  const weights = new Map<AbstractMcpCategory, number>();
  const capabilities = new Map<string, DoctrinalIntent>();
  history.forEach((mission, index) => {
    const resolved = mission.categories ? undefined : resolveIntake(mission, options);
    for (const entry of mission.categories ?? resolved!.categories) {
      weights.set(entry.category, (weights.get(entry.category) ?? 0) + RECENCY[index] * (entry.priority === 'primary' ? 1 : 0.5));
    }
    for (const intent of resolved?.intents ?? []) if (!capabilities.has(intent.capability)) capabilities.set(intent.capability, intent);
  });
  const excluded = new Set(current.excluded.map(entry => entry.category));
  const inherited = [...weights.entries()].map(([category, weight]) => [category, Math.round(weight * 100) / 100] as const)
    .filter(([category, weight]) => weight >= INHERIT_SECONDARY && !excluded.has(category))
    .sort((left, right) => right[1] - left[1] || abstractOrder(left[0]) - abstractOrder(right[0]));
  if (!inherited.length) return current;
  const textCategories = new Set(current.categories.filter(entry => entry.reasons.some(reason => reason.includes('from text'))).map(entry => entry.category));
  const merged = new Map<AbstractMcpCategory, CategoryResolution>();
  for (const [category, weight] of inherited) {
    const own = current.categories.find(entry => entry.category === category);
    merged.set(category, {
      category, priority: weight >= INHERIT_PRIMARY || textCategories.has(category) ? 'primary' : 'secondary',
      reasons: [`inherited from the last ${history.length} workspace mission${history.length > 1 ? 's' : ''} (weight ${weight})`, ...(own?.reasons ?? [])],
      capabilities: [...new Set([...(own?.capabilities ?? []), ...[...capabilities.values()].filter(intent => DOCTRINAL_CAPABILITIES.find(item => item.id === intent.capability)?.categories.includes(category)).map(intent => intent.capability)])],
    });
  }
  const leads = [...merged.values()].some(entry => entry.priority === 'primary');
  for (const entry of current.categories) {
    if (merged.has(entry.category)) continue;
    merged.set(entry.category, { ...entry, priority: textCategories.has(entry.category) || !leads ? entry.priority : 'secondary' });
  }
  const categories = [...merged.values()].sort((left, right) => Number(right.priority === 'primary') - Number(left.priority === 'primary'));
  const intents = [...current.intents];
  for (const intent of capabilities.values()) {
    if (!intents.some(item => item.capability === intent.capability)) intents.push({ ...intent, sources: ['history'], matches: [] });
  }
  const lead = inherited.filter(([, weight]) => weight >= INHERIT_PRIMARY).map(([category]) => category);
  return {
    ...current, intents, categories,
    inherited: { missions: history.length, categories: inherited.map(([category, weight]) => ({ category, weight })) },
    notes: [`Shorthand prompt: inherited ${lead.length ? lead.join(', ') : 'secondary context'} from the last ${history.length} workspace mission${history.length > 1 ? 's' : ''}.`,
      ...current.notes.filter(note => !note.startsWith('No doctrinal capability'))],
  };
}

function abstractOrder(category: AbstractMcpCategory): number {
  return abstractMcpCategories.indexOf(category);
}
