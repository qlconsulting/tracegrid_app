import type { InformationSource, JudgmentBasis } from './contract';
import { isPost } from './social';

/** Per-run limits beside the time ceiling. Reaching one is reported like the ceiling, never as exhausted sources. */
export const MAX_ROUNDS = 8;
export const READS_PER_ROUND = 10;
export const SEARCHES_PER_ROUND = 4;
/** Full texts one analysis call can take in alongside the other sources. */
export const MAX_READS = 40;
export const MAX_SEARCHES = 16;
/** Sources the analysis rounds may hold; the expert-context check has its own room beyond this. */
export const MAX_SOURCES = 90;

/** Source ids in what the model wrote: "S3", "s3", "[S3]" or "S3, S4" all read as ids. */
export function sourceIdsIn(values: readonly string[]): string[] {
  return [...new Set(values.flatMap(value => [...value.matchAll(/\bS\s*0*(\d{1,3})\b/gi)].map(match => `S${Number(match[1])}`)))];
}

/** Searches compare without case, punctuation or spacing, so a reworded copy of a query already run is not run again. */
export const normalizeQuery = (query: string) => query.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Keys for work a round window cut off: it may have been sent, so it is not repeated, but nothing proves it was exhausted. */
export const cutRead = (id: string) => `read:${id}`;
export const cutSearch = (query: string) => `search:${normalizeQuery(query)}`;

/** A judgment as the model returned it; every field is optional because the repo compiles with strict off. */
export type RoundJudgment = { confidence?: 'low' | 'moderate' | 'high'; support?: 'reporting' | 'expert-context'; sourceIds?: string[]; evidenceNeeded?: { read?: string[]; search?: string[] } };
export type ReadingState = { sources: readonly InformationSource[]; searched: ReadonlySet<string>; cut: ReadonlySet<string>; reads: number; searches: number };
export type Work = {
  /** Source ids to read in full this round, in judgment order. */
  reads: string[];
  /** New searches to run this round. */
  searches: string[];
  /** Whether each judgment still has anything to read or search, before the per-round and per-run limits, including work a window cut off. */
  pending: boolean[];
  /** A per-round or per-run limit left some of that work for later. */
  limited: boolean;
};

/**
 * A judgment is settled at high confidence only when it rests on reporting, a source it cites was read in full and that
 * text was in the analysis that produced it (`analysed`: the ids whose full text that analysis call received, social
 * posts excepted). Expert context is never settled at high.
 */
export function settled(judgment: RoundJudgment, analysed: ReadonlySet<string>) {
  return judgment.confidence === 'high' && judgment.support !== 'expert-context' && sourceIdsIn(judgment.sourceIds ?? []).some(id => analysed.has(id));
}

/**
 * What the next round reads and searches for the judgments not yet settled: the sources each asked to read, plus the
 * web and news sources it cites that are not read yet (social posts are read only when asked for), and its new searches.
 * A source tried once, read or not, is not tried again; a search run once is not run again.
 */
export function planWork(judgments: readonly RoundJudgment[], state: ReadingState, analysed: ReadonlySet<string>): Work {
  const byId = new Map(state.sources.map(source => [source.id, source]));
  const unread = (id: string) => byId.has(id) && !byId.get(id)!.read;
  const reads: string[] = [], searches: string[] = [], queued = new Set<string>();
  const pending = judgments.map(judgment => {
    if (settled(judgment, analysed)) return false;
    const asked = sourceIdsIn(judgment.evidenceNeeded?.read ?? []);
    const cited = sourceIdsIn(judgment.sourceIds ?? []).filter(id => byId.has(id) && !isPost(byId.get(id)!));
    const toRead = [...new Set([...asked.filter(unread), ...cited.filter(unread)])];
    const queries = (judgment.evidenceNeeded?.search ?? []).map(query => query.replace(/\s+/g, ' ').trim()).filter(query => query.length >= 3);
    // Filter what already ran before taking three, so a fourth new search is not lost behind repeats.
    const toSearch = queries.filter(query => !state.searched.has(normalizeQuery(query))).slice(0, 3);
    const wasCut = [...asked, ...cited].some(id => state.cut.has(cutRead(id))) || queries.some(query => state.cut.has(cutSearch(query)));
    for (const id of toRead) if (!reads.includes(id)) reads.push(id);
    for (const query of toSearch) if (!queued.has(normalizeQuery(query))) { queued.add(normalizeQuery(query)); searches.push(query); }
    return toRead.length > 0 || toSearch.length > 0 || wasCut;
  });
  const readRoom = Math.max(0, Math.min(READS_PER_ROUND, MAX_READS - state.reads));
  // Searches add sources, so none run once the source list is full.
  const searchRoom = state.sources.length < MAX_SOURCES ? Math.max(0, Math.min(SEARCHES_PER_ROUND, MAX_SEARCHES - state.searches)) : 0;
  return { reads: reads.slice(0, readRoom), searches: searches.slice(0, searchRoom), pending, limited: reads.length > readRoom || searches.length > searchRoom };
}

/** Why a judgment ends where it does, given whether it still had work and why the run stopped. */
export function basisFor(judgment: RoundJudgment, pending: boolean, stop: JudgmentBasis, analysed: ReadonlySet<string>): JudgmentBasis {
  if (settled(judgment, analysed)) return 'met';
  if (stop === 'incomplete') return 'incomplete';
  return pending ? 'ceiling' : 'exhausted';
}

/** Run a list of tasks with at most `limit` in flight; results keep the input order. */
export async function pool<T, R>(items: readonly T[], limit: number, task: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => { while (next < items.length) { const index = next++; results[index] = await task(items[index], index); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
