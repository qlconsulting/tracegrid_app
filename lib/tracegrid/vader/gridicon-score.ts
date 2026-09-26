import { polarityScores, registerLexiconEntries, type VaderPolarity } from './score';
import {
  GRIDICON_COVERED_LANGUAGES,
  GRIDICON_ENTRIES,
  GRIDICON_FRAMEWORK_CATEGORIES,
  type GridiconEntry,
} from './gridicon-lexicon';

// Merge the frozen GRIDICON lexicon into the shared VADER lexicon exactly
// once, at module load.  English overlaps (``propaganda``) are pinned to
// VADER's own value inside gridicon_production_lexicon.json so this merge is
// non-destructive for the English scoring path.
registerLexiconEntries(GRIDICON_ENTRIES.map(entry => ({ token: entry.token, valence: entry.valence })));

/**
 * GRIDICON scorer.  Ports the sandbox convergence engine into TypeScript so
 * TraceGrid can attach a validated quotation's polarity, framework category,
 * and confidence to its handoff record.  This module is a measurement.  It is
 * not evidence, not intent, not truth.
 */

const TOKEN_PATTERN = /[A-Za-z\u0080-\uFFFF][A-Za-z'\u0080-\uFFFF-]*/g;

type ByLangToken = Map<string, GridiconEntry>;

const byLanguageToken: Map<string, ByLangToken> = new Map();
for (const entry of GRIDICON_ENTRIES) {
  const slot = byLanguageToken.get(entry.language) ?? new Map<string, GridiconEntry>();
  slot.set(entry.token.toLowerCase(), entry);
  byLanguageToken.set(entry.language, slot);
}

export type GridiconFrameworkCategory = typeof GRIDICON_FRAMEWORK_CATEGORIES[number];

export type GridiconScore = {
  valid: true;
  language: string;
  polarity: VaderPolarity;
  framework_category: GridiconFrameworkCategory | 'neutral';
  framework_scores: Record<string, number>;
  confidence: number;
  activated_tokens: readonly string[];
  cross_cultural_group: {
    bucket: string;
    peer_languages: readonly string[];
  } | null;
};

export type GridiconEmpty = {
  valid: false;
  language: string;
  reason: 'empty' | 'unsupported_language';
};

export type GridiconResult = GridiconScore | GridiconEmpty;

function coveredLanguage(language: string): boolean {
  return GRIDICON_COVERED_LANGUAGES.includes(language) || language === 'eng';
}

function bucketFor(entry: GridiconEntry): string | null {
  if (entry.role !== 'content') return null;
  if (entry.category === 'neutral') {
    if (entry.valence > 0.5) return 'neutral_positive';
    if (entry.valence < -0.5) return 'neutral_negative';
    return null;
  }
  return entry.category;
}

function polarityWithGridicon(text: string, language: string): { polarity: VaderPolarity; activated: readonly GridiconEntry[] } {
  const slot = byLanguageToken.get(language);
  const activated: GridiconEntry[] = [];
  const lowered = text.toLowerCase();
  if (slot) {
    for (const [token, entry] of slot.entries()) {
      if (lowered.includes(token)) activated.push(entry);
    }
  }
  const polarity = polarityScores(text);
  return { polarity, activated };
}

function frameworkScore(activated: readonly GridiconEntry[]): { scores: Record<string, number>; category: GridiconFrameworkCategory | 'neutral'; confidence: number } {
  const scores: Record<string, number> = {};
  for (const category of GRIDICON_FRAMEWORK_CATEGORIES) scores[category] = 0;
  for (const entry of activated) {
    const weight = Math.max(Math.abs(entry.valence), 0.5);
    scores[entry.category] = (scores[entry.category] ?? 0) + weight;
  }
  const ranked = (Object.entries(scores) as Array<[GridiconFrameworkCategory | 'neutral', number]>).sort(
    (a, b) => b[1] - a[1] || GRIDICON_FRAMEWORK_CATEGORIES.indexOf(a[0]) - GRIDICON_FRAMEWORK_CATEGORIES.indexOf(b[0]),
  );
  const [topCategory, topScore] = ranked[0] ?? (['neutral', 0] as [GridiconFrameworkCategory | 'neutral', number]);
  const secondScore = ranked[1]?.[1] ?? 0;
  const confidence = topScore > 0 ? Math.max(0, Math.min(1, (topScore - secondScore) / topScore)) : 0;
  const category = topScore > 0 ? topCategory : 'neutral';
  return { scores, category, confidence };
}

function crossCulturalGroup(bucket: string | null): { bucket: string; peer_languages: readonly string[] } | null {
  if (!bucket) return null;
  const peers = new Set<string>();
  for (const entry of GRIDICON_ENTRIES) {
    if (bucketFor(entry) === bucket) peers.add(entry.language);
  }
  return { bucket, peer_languages: Array.from(peers).sort() };
}

export function scoreWithGridicon(text: string, language: string = 'eng'): GridiconResult {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return { valid: false, language, reason: 'empty' };
  }
  if (!coveredLanguage(language)) {
    return { valid: false, language, reason: 'unsupported_language' };
  }
  const { polarity, activated } = polarityWithGridicon(text, language);
  const framework = frameworkScore(activated);
  const winnerBucket = framework.category === 'neutral'
    ? null
    : activated.find(entry => entry.category === framework.category) ?? null;
  const group = crossCulturalGroup(winnerBucket ? bucketFor(winnerBucket) : null);
  return {
    valid: true,
    language,
    polarity,
    framework_category: framework.category,
    framework_scores: framework.scores,
    confidence: Number(framework.confidence.toFixed(6)),
    activated_tokens: activated.map(entry => entry.token),
    cross_cultural_group: group,
  };
}
