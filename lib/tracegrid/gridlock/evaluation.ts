import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import capabilities from '../../../data/routing/capabilities.json';
import { vectorCache } from './semantic';
import taxonomy from './tool-taxonomy.json';
import { isAbstractMcpCategory, type AbstractMcpCategory } from './categories';
import type { GatewayResult, IntakeState } from './gateway';

/** A routing benchmark row as the mission router's generator writes it. */
export type BenchmarkRow = {
  id: string; condition: string; expected: string[];
  intake: {
    name?: string; description?: string; draft?: string; deliverable?: string; messages?: unknown[]; cues?: [string, string][];
    keywords?: string[]; targets?: [string, string][]; focus?: string[]; features?: string[];
  };
};

const CLUSTERS = (taxonomy as unknown as { clusters: Record<string, string> }).clusters;
const LABEL_CATEGORY = new Map<string, AbstractMcpCategory>();
for (const capability of (capabilities as unknown as { capabilities: { id: string; domain: string }[] }).capabilities) {
  const category = CLUSTERS[capability.domain];
  if (isAbstractMcpCategory(category)) LABEL_CATEGORY.set(capability.id, category);
}

/** A benchmark label's category comes from its registry domain, the same cluster map the Mission Tool Map migration uses. */
export function expectedCategories(labels: readonly string[]): AbstractMcpCategory[] {
  return [...new Set(labels.map(label => LABEL_CATEGORY.get(label)).filter((category): category is AbstractMcpCategory => Boolean(category)))];
}

/** The intake as the planner builds it: the mission wording, cues, keywords and targets; attachments stay out. */
export function benchmarkIntake(row: BenchmarkRow): IntakeState {
  const { intake } = row;
  const messages = (intake.messages ?? []).map(message => typeof message === 'string' ? message : typeof message === 'object' && message && 'content' in message ? String((message as { content: unknown }).content) : '');
  const text = [intake.name, intake.description, intake.draft, intake.deliverable, ...messages, ...(intake.cues ?? []).map(cue => cue[1]), ...(intake.keywords ?? []), ...(intake.targets ?? []).map(target => target[1])]
    .filter(value => typeof value === 'string' && value.trim()).join('\n');
  return { raw_text_prompt: text, ui_feature_scopes: [...(intake.features ?? [])], ui_collection_focus: [...(intake.focus ?? [])] };
}

export type Score = { rows: number; exact: number; top: number; covered: number; none: number; extra: number };
const empty = (): Score => ({ rows: 0, exact: 0, top: 0, covered: 0, none: 0, extra: 0 });

/**
 * exact: the primary categories are exactly the expected ones. top: the first primary category is expected.
 * covered: every expected category is bound (primary or secondary). none: nothing resolved. extra: bound categories not expected.
 */
export function scoreRow(result: GatewayResult, expected: readonly AbstractMcpCategory[], score: Score = empty()): Score {
  const primary = result.categories.filter(entry => entry.priority === 'primary').map(entry => entry.category);
  const bound = new Set(result.categories.map(entry => entry.category));
  const wanted = new Set(expected);
  score.rows += 1;
  if (primary.length === wanted.size && primary.every(category => wanted.has(category))) score.exact += 1;
  if (primary.length && wanted.has(primary[0])) score.top += 1;
  if (expected.every(category => bound.has(category))) score.covered += 1;
  if (!result.categories.length) score.none += 1;
  score.extra += [...bound].filter(category => !wanted.has(category)).length;
  return score;
}

export function evaluate(rows: readonly BenchmarkRow[], resolve: (intake: IntakeState) => GatewayResult) {
  const overall = empty();
  const byCondition = new Map<string, Score>();
  for (const row of rows) {
    const expected = expectedCategories(row.expected);
    if (!expected.length) continue;
    const result = resolve(benchmarkIntake(row));
    scoreRow(result, expected, overall);
    scoreRow(result, expected, byCondition.get(row.condition) ?? byCondition.set(row.condition, empty()).get(row.condition)!);
  }
  return { overall, byCondition };
}

const percent = (part: number, whole: number) => `${whole ? ((100 * part) / whole).toFixed(1) : '0.0'}%`;

/** Keeps the scripts' embeddings between runs (text, then the vector as base64 float32, one per line). */
export async function withEmbeddingCache<T>(path: string, run: () => Promise<T>): Promise<T> {
  const cache = vectorCache();
  if (existsSync(path)) {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const tab = line.lastIndexOf('\t');
      if (tab > 0) cache.set(line.slice(0, tab), new Float32Array(new Uint8Array(Buffer.from(line.slice(tab + 1), 'base64')).buffer));
    }
  }
  const result = await run();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, [...cache.entries()].filter(([text]) => !text.includes('\n') && !text.includes('\t'))
    .map(([text, vector]) => `${text}\t${Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength).toString('base64')}`).join('\n'));
  return result;
}

export function scoreTable(title: string, report: ReturnType<typeof evaluate>): string {
  const lines = [`### ${title}`, '', '| Condition | Rows | Exact primary | First primary correct | Expected bound | Nothing resolved | Extra categories per intake |', '|---|---|---|---|---|---|---|'];
  const row = (name: string, score: Score) => lines.push(`| ${name} | ${score.rows} | ${percent(score.exact, score.rows)} | ${percent(score.top, score.rows)} | ${percent(score.covered, score.rows)} | ${percent(score.none, score.rows)} | ${(score.extra / Math.max(1, score.rows)).toFixed(2)} |`);
  for (const [condition, score] of [...report.byCondition.entries()].sort()) row(condition, score);
  row('**all**', report.overall);
  return lines.join('\n');
}
