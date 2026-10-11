import { createHash } from 'node:crypto';
import { agentContract, unauthorizedSources } from '../agent-contracts';
import { SOURCE_LABELS } from '../gridlock/source-scope';
import { sourceIds, type SourceId } from '../source-governance';
import type { MissionPlan } from './contracts';

export const COLLECTION_TASK_CAP = 8;
const COLLECTORS: Record<string, string> = { a3: 'Browser Collector', a4: 'Signal Monitor', a5: 'Entity Discovery', a7: 'Entity Research' };
export const collectorLabel = (agentId: string) => COLLECTORS[agentId] ?? 'Collection agent';

const UNASSIGNED_SOCIAL: readonly SourceId[] = ['facebook', 'x', 'bluesky', 'snapchat', 'pinterest', 'twitch'];
const BROAD_SOCIAL: readonly SourceId[] = ['mastodon', 'weibo', 'vk'];
const PRIVATE = new Set<string>(unauthorizedSources);

export type GapRefinement = { id: string; gap: string; proposal: string };
type Scope = { mode?: string; sources?: readonly string[] } | null | undefined;
const idFor = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);
const label = (id: SourceId) => SOURCE_LABELS[id] ?? id;
const names = (ids: readonly SourceId[]) => ids.map(label).join(', ');

function mentions(text: string, phrase: string) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i').test(text);
}

/** Source labels and common names named in owner or Conductor text. Short names match whole words only. */
export function sourcesNamed(text: string): SourceId[] {
  const found: SourceId[] = [];
  const labels = sourceIds.map(id => ({ id, name: SOURCE_LABELS[id] })).sort((left, right) => right.name.length - left.name.length);
  for (const item of labels) if (mentions(text, item.name) && !found.includes(item.id)) found.push(item.id);
  const aliases: Record<string, SourceId> = { twitter: 'x', tweet: 'x', tweets: 'x', fb: 'facebook', instagram: 'instagram', bsky: 'bluesky' };
  for (const word of text.toLowerCase().split(/[^a-z0-9]+/)) {
    const id = aliases[word] ?? (sourceIds.find(item => item === word) as SourceId | undefined);
    if (id && !found.includes(id)) found.push(id);
  }
  return found;
}

const assignable = (id: SourceId) => id !== 'line' && !PRIVATE.has(id);
const inScope = (id: SourceId, scope: Scope) => !scope || scope.mode !== 'selected' || (scope.sources ?? []).includes(id);

function pushGap(plan: MissionPlan, note: string) {
  const text = note.replace(/\s+/g, ' ').trim().slice(0, 2000);
  if (text && !plan.gaps.includes(text) && plan.gaps.length < 50) plan.gaps.push(text);
}

function proposalFor(gap: string): string {
  const text = gap.toLowerCase();
  const parts: string[] = [];
  if (/facebook|bluesky|snapchat|pinterest|twitch/.test(text) || mentions(gap, 'X') || /\btwitter\b/.test(text)) {
    if (/unassigned|not assigned|no source|no route|no connected|missing/.test(text)) parts.push('Facebook, X, Bluesky, Snapchat, Pinterest, and Twitch stay on the existing Signal Monitor task when that task is already within the eight. A catalog route that already lists the platform can collect it. If none lists it, it cannot be collected and will be disclosed. No ninth task and no new provider.');
  }
  if (/\bline\b/.test(text)) parts.push('LINE has no source route in the current catalog. It cannot be collected and will be disclosed. No address and no new provider are added.');
  if (/mastodon|weibo/.test(text) || mentions(gap, 'VK')) {
    if (/broad/.test(text)) parts.push('Mastodon, Weibo, and VK stay on the existing Browser Collector or Signal Monitor task through the broad web collector already in the catalog. Only public pages are in reach. No new provider is added.');
  }
  if (/eight tasks|8 tasks|eight-task|task cap/.test(text)) parts.push('Do not add a ninth task. Sources that fit an existing collector stay on that task. Anything that does not fit is disclosed and is not collected.');
  if (/recovery/.test(text) && /not executed|considered|not run|before acceptance/.test(text)) parts.push('Recovery stays unexecuted until this plan is accepted. After acceptance, a failed call may use another accessible catalog route. An uncertain external operation is not replayed.');
  if (parts.length) return parts.join(' ');
  if (/^gridlock tool coverage/i.test(gap) || /beyond|not run because|no connected|refused/.test(text)) return 'No further route is added. This limit will be disclosed. No new provider is added.';
  return 'No alternate route in the current catalog fits this gap within the eight-task cap. It will be disclosed. No new provider is added.';
}

function publicGap(gap: string) {
  if (/^GRIDLOCK tool coverage/i.test(gap)) return 'Some collection routes are beyond the current assignment.';
  return gap.replace(/^GRIDLOCK source coverage\s*[:·]\s*/i, 'Source coverage: ').replace(/\bGRIDLOCK\b/gi, 'mission routing').replace(/https?:\/\/\S+/g, 'a referenced source');
}

/** One proposed resolution for each coverage gap the Conductor recorded, plus selected sources the eight-task proposal does not already carry. */
export function collectionRefinements(plan: Pick<MissionPlan, 'tasks' | 'gaps'> | undefined, scope?: Scope): GapRefinement[] {
  if (!plan) return [];
  const skipped = (gap: string) => /^(?:Conductor (?:adopted|departed)|Refinement applied:|Scope clarification:|Disclosed:)/.test(gap);
  const toolLines = plan.gaps.filter(gap => /^GRIDLOCK tool coverage/i.test(gap));
  const items: GapRefinement[] = plan.gaps.filter(gap => !skipped(gap) && !toolLines.includes(gap)).map(gap => ({ id: idFor(gap), gap: publicGap(gap), proposal: proposalFor(gap) }));
  if (toolLines.length) items.push({ id: 'tool-capacity', gap: 'Some collection routes are beyond the current assignment.', proposal: 'No further route is added. This limit will be disclosed. No new provider is added.' });
  const covered = (text: string) => items.some(item => text.split(', ').every(part => item.gap.includes(part) || item.proposal.includes(part)));
  const tasked = new Set(plan.tasks.filter(task => !task.coverage).flatMap(task => task.sources));
  const selected = scope?.mode === 'selected' ? (scope.sources ?? []).filter((id): id is SourceId => (sourceIds as readonly string[]).includes(id)) : [];
  const missing = selected.filter(id => !tasked.has(id));
  const social = missing.filter(id => UNASSIGNED_SOCIAL.includes(id));
  if (social.length && !covered(names(social))) items.push({ id: 'unassigned-social', gap: `${names(social)} are not on a collection task.`, proposal: proposalFor(`${names(social)} are unassigned.`) });
  if (missing.includes('line') && !items.some(item => /\bLINE\b/.test(item.gap))) items.push({ id: 'no-route-line', gap: 'LINE has no source route.', proposal: proposalFor('LINE has no source route.') });
  const broad = missing.filter(id => BROAD_SOCIAL.includes(id));
  const broadOnCoverageOnly = BROAD_SOCIAL.filter(id => selected.includes(id) && !tasked.has(id) && plan.tasks.some(task => task.coverage && task.sources.includes(id)));
  const broadGaps = [...new Set([...broad, ...broadOnCoverageOnly])];
  if (broadGaps.length && !items.some(item => /Mastodon|Weibo|VK/.test(item.gap))) items.push({ id: 'broad-social', gap: `${names(broadGaps)} are only in broad discovery.`, proposal: proposalFor(`${names(broadGaps)} have only broad discovery.`) });
  if (plan.tasks.filter(task => !task.coverage).length >= COLLECTION_TASK_CAP && missing.length && !items.some(item => /ninth task/.test(item.proposal))) items.push({ id: 'eight-task', gap: 'The proposal already has eight collection tasks.', proposal: proposalFor('The plan already has eight tasks.') });
  return items;
}

/** Apply one approved refinement. Sources fold onto an existing collector. No task is added, and LINE is never assigned. */
export function applyRefinement(plan: MissionPlan, refinement: GapRefinement, scope?: Scope): MissionPlan {
  const next = structuredClone(plan);
  pushGap(next, `Refinement applied: ${refinement.proposal}`);
  if (!/stay on the existing|broad web collector/.test(refinement.proposal)) return next;
  for (const source of sourcesNamed(`${refinement.gap} ${refinement.proposal}`)) {
    if (!assignable(source) || !inScope(source, scope)) continue;
    const task = next.tasks.find(item => !item.coverage && agentContract(item.agentId).sources.includes(source) && item.sources.length < 32);
    if (task && !task.sources.includes(source)) task.sources.push(source);
  }
  return next;
}

export type ClarificationUpdate = { plan: MissionPlan; sources?: SourceId[]; note: string };

/** Update the accepted plan from the owner's scope clarification. Started collection is not rewritten. */
export function applyClarification(plan: MissionPlan, scope: Scope, message: string, collectionStarted: boolean): ClarificationUpdate {
  const note = `Scope clarification: ${message}`.slice(0, 2000);
  const next = structuredClone(plan);
  if (collectionStarted) {
    pushGap(next, `${note} Collection already started, so existing external operations were not replayed.`.slice(0, 2000));
    return { plan: next, note };
  }
  const mentioned = sourcesNamed(message);
  const blocked = mentioned.filter(id => !assignable(id));
  const keep = mentioned.filter(assignable);
  if (blocked.length) pushGap(next, `Disclosed: ${names(blocked)} cannot be collected with the current catalog and will stay disclosed.`);
  if (!keep.length) {
    pushGap(next, note);
    return { plan: next, note };
  }
  const narrow = /\b(only|just|narrow|limit|drop|exclude|without|remove)\b/i.test(message);
  if (narrow) {
    const trimmed = next.tasks.map(task => task.sources.filter(id => keep.includes(id)));
    if (trimmed.some(sources => sources.length === 0)) {
      pushGap(next, `${note} The clarification does not cover every collector already in this plan, so those tasks continue and the clarification is disclosed.`.slice(0, 2000));
      return { plan: next, note };
    }
    next.tasks.forEach((task, index) => { task.sources = trimmed[index]; });
    pushGap(next, note);
    return { plan: next, sources: [...new Set(trimmed.flat())], note };
  }
  const added: SourceId[] = [];
  for (const source of keep) {
    const task = next.tasks.find(item => !item.coverage && agentContract(item.agentId).sources.includes(source) && item.sources.length < 32);
    if (!task) {
      pushGap(next, `Disclosed: ${label(source)} has no collector inside the eight-task proposal, so it will be disclosed. No ninth task was added.`);
      continue;
    }
    if (!task.sources.includes(source)) { task.sources.push(source); added.push(source); }
  }
  pushGap(next, note);
  if (scope?.mode === 'selected' && added.length) return { plan: next, sources: [...new Set([...(scope.sources ?? []).filter((id): id is SourceId => (sourceIds as readonly string[]).includes(id)), ...added])], note };
  return { plan: next, note };
}
