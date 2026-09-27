import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { agentContracts, unauthorizedSources } from '../agent-contracts';
import type { Mission } from '../intelligence-types';
import { PROVIDERS } from '../provider-catalog';
import { RuntimeFailure } from '../runtime/contracts';
import { sourceIds } from '../source-governance';
import { coherentCue, coherentSpan } from './coherence';
import { descriptorKeys } from './contracts';
import { distinctive, sourceAlignsWithMission } from './mission-anchor';
import { unknownDetail } from './prefill';
import { executionRequestText } from './qualification';
import { stripSuggestionLabels } from './suggestion-labels';

/**
 * Owner-locked Axiom Forge optimize formula. See docs/governance/axiom-forge-optimize-lock.md.
 * Only repository owner Quintin may approve a change to this file.
 */
export const OPTIMIZATION_FORMULA = 'axiom-forge-optimize/2';
/** Same fourteen steps as the locked agentic loop. Kept here so the intake page does not load the execution package. */
export const OPTIMIZATION_LOOP = [
  'Read the assigned mission task', 'Load governing context', 'Review prior performance',
  'Define the task boundary', 'Form an execution plan', 'Select tools and conduits',
  'Execute the assigned task', 'Evaluate the result', 'Check gaps and contradictions',
  'Recover or extend only within authorization', 'Determine task status',
  'Perform the AxiomForge self-check', 'Complete the structured handoff', 'Record learning and remain available',
] as const;
export const OPTIMIZATION_DIRECTIVE = 'missionConstraints.intake.optimization is the owner-locked Axiom Forge optimization for this run. TraceGrid regenerated it on the server from the current mission with the approved formula. The Planning Agent and Mission Conductor plan with its endstate, lanes, tools, sources and loop bindings, and Axiom Forge curates each assigned agent with its lane line. It restates the mission inside the existing scope. It adds no source, tool grant or scope, it does not replace the locked foundation, and it is not evidence.';
const BRIEF_LIMIT = 4000;

export type OptimizationCatalog = {
  contracts: readonly { id: string; lane: string; sources: readonly string[]; focus: readonly string[] }[];
  providers: readonly { id: string; name: string; kind: 'mcp' | 'api'; agentIds: readonly string[] }[];
  sources: readonly string[];
  privateSources: readonly string[];
  collectors: readonly string[];
  doctrineTools: Readonly<Record<string, { primary: string; backup: string; exception?: string }>>;
};
export type OptimizationOptions = { connectedMcp?: readonly string[]; catalog?: OptimizationCatalog };
export type Optimization = { formula: string; endstate: string; brief: string };

const liveCatalog: OptimizationCatalog = {
  contracts: agentContracts,
  providers: PROVIDERS,
  sources: sourceIds,
  privateSources: unauthorizedSources,
  collectors: ['a3', 'a4', 'a5', 'a7'],
  doctrineTools: { a3: { primary: 'rtrvr-mcp', backup: 'notte-mcp', exception: 'or when the page needs a proxy or is hard to navigate' } },
};

const squash = (value: string) => value.replace(/\s+/g, ' ').trim();
const period = (value: string) => /[.!?]$/.test(value) ? value : `${value}.`;
const titled = (key: string) => `${key[0].toUpperCase()}${key.slice(1)}`;

function cut(value: string, limit: number) {
  const text = squash(value);
  if (text.length <= limit) return text;
  const head = text.slice(0, limit);
  const space = head.lastIndexOf(' ');
  return (space > limit * 0.6 ? head.slice(0, space) : head).replace(/[,;:\s]+$/, '');
}

function series(items: readonly string[]) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function firstSentence(value: string) {
  const text = squash(value);
  const sentence = text.split(/(?<=[.!?])\s+/)[0] ?? '';
  return sentence.length >= 10 ? sentence : text;
}

/** The request the run itself uses. The formula never reads a Teable table. */
function requestOf(mission: Mission) {
  return stripSuggestionLabels(executionRequestText(mission));
}

function eligibilityOf(request: string): { ok: true } | { ok: false; reason: string } {
  if (request.length < 10) return { ok: false, reason: 'Write the mission objective first. Axiom Forge optimize works from at least ten characters of your own request.' };
  if (!coherentSpan(request)) return { ok: false, reason: 'Rewrite the objective as a clear request first. Axiom Forge optimize only works from a request that can start a run.' };
  return { ok: true };
}

export function optimizationEligibility(mission: Mission) {
  return eligibilityOf(requestOf(mission));
}

/** Enabled MCP connections that passed their last check. Matches the runtime availability rule. */
export function connectedMcpProviders(connections: readonly { kind: string; enabled: boolean; health: string; lastCheckedAt?: string | null; providerId?: string }[]): string[] {
  return [...new Set(connections.filter(item => item.kind === 'mcp' && item.enabled && item.health === 'Connected' && item.lastCheckedAt && item.providerId).map(item => item.providerId as string))];
}

/** Public sources this mission already covers. A selected scope stays selected and a full scope stays full. Private channels are never listed. */
export function optimizationSources(mission: Mission, catalog: OptimizationCatalog = liveCatalog): string[] {
  const hidden = new Set(catalog.privateSources);
  if (mission.sourceScope?.mode === 'selected') {
    const chosen = new Set<string>(mission.sourceScope.sources);
    return catalog.sources.filter(id => chosen.has(id) && !hidden.has(id));
  }
  const collectors = catalog.contracts.filter(contract => catalog.collectors.includes(contract.id));
  const collectable = new Set(collectors.flatMap(contract => [...contract.sources]));
  const preferred = focusSources(mission, catalog);
  const open = catalog.sources.filter(id => !hidden.has(id) && collectable.has(id));
  return [...open.filter(id => preferred.has(id)), ...open.filter(id => !preferred.has(id))];
}

function focusSources(mission: Mission, catalog: OptimizationCatalog) {
  const focus = new Set<string>(mission.focus ?? []);
  return new Set(catalog.contracts.filter(contract => catalog.collectors.includes(contract.id) && contract.focus.some(item => focus.has(item))).flatMap(contract => [...contract.sources]));
}

/** Typed cues first, then the Mission Conductor's grounded analysis. Unknown or incoherent cues do not count. */
function cuesOf(mission: Mission) {
  const cues = {} as Record<typeof descriptorKeys[number], string>;
  for (const key of descriptorKeys) {
    const typed = mission.intake?.details?.[key]?.trim() ?? '';
    const analysed = mission.intake?.qualification?.descriptors?.[key]?.value?.trim() ?? '';
    cues[key] = squash([typed, analysed].find(value => value.length >= 3 && !unknownDetail.test(value) && coherentCue(value)) ?? '');
  }
  return cues;
}

/** The Mission Conductor's grounded objective first, then the user's own words in the order the run reads them. */
function objectiveOf(mission: Mission, request: string) {
  const analysed = squash(mission.intake?.qualification?.objective ?? '');
  if (analysed.length >= 10 && coherentSpan(analysed)) return analysed;
  const typed = [stripSuggestionLabels(mission.description ?? ''), mission.intake?.draft ?? '', ...(mission.intake?.messages ?? []).filter(message => message.role === 'user').map(message => message.content)];
  for (const text of typed.map(squash)) if (text.length >= 10 && coherentSpan(text)) return firstSentence(text);
  return firstSentence(request);
}

function endstateOf(objective: string, purpose: string) {
  const goal = period(cut(objective, 400));
  const why = cut(purpose, 160);
  return why && !goal.toLowerCase().includes(why.toLowerCase()) ? `${goal} Purpose: ${period(why)}` : goal;
}

const taskVerbs = new Set(['prepare', 'identify', 'find', 'write', 'draft', 'summarize', 'check', 'report', 'include']);

function subjectOf(mission: Mission, objective: string, cues: Record<typeof descriptorKeys[number], string>) {
  const name = squash(stripSuggestionLabels(mission.name ?? ''));
  if (name.length >= 3 && !/^(?:untitled|mission|new mission|draft)$/i.test(name)) return cut(name, 120);
  if (cues.who || cues.what) return cut([cues.who, cues.what].filter(Boolean).join(' '), 120);
  const marks = distinctive(objective).filter(mark => !taskVerbs.has(mark)).slice(0, 5);
  return marks.length ? marks.join(' ') : 'the stated mission';
}

function toolPlan(agentId: string, catalog: OptimizationCatalog, connected: Set<string> | null) {
  const listed = catalog.providers.filter(provider => provider.kind === 'mcp' && provider.agentIds.includes(agentId));
  const usable = connected ? listed.filter(provider => connected.has(provider.id)) : listed;
  let first = usable[0] ?? null;
  let backup = usable[1] ?? null;
  let exception = '';
  const doctrine = catalog.doctrineTools[agentId];
  if (doctrine) {
    const primary = usable.find(provider => provider.id === doctrine.primary) ?? null;
    const named = usable.find(provider => provider.id === doctrine.backup) ?? null;
    if (primary) {
      first = primary;
      backup = named ?? usable.find(provider => provider.id !== primary.id) ?? null;
      exception = named && doctrine.exception ? doctrine.exception : '';
    } else if (named) {
      first = named;
      backup = usable.find(provider => provider.id !== named.id) ?? null;
    }
  }
  return { first, backup, exception };
}

function toolLine(lane: string, plan: ReturnType<typeof toolPlan>, known: boolean) {
  if (!plan.first) return `No ${known ? 'connected ' : ''}MCP tool is listed for ${lane}. The Mission Conductor may task a connected MCP tool after plan acceptance or record the gap.`;
  const second = plan.backup ? `Use ${plan.backup.name} only after ${plan.first.name} fails${plan.exception ? `, ${plan.exception}` : ''}.` : 'After a failure, the second run uses a different reviewed tool for this agent.';
  return `Use ${plan.first.name} first. ${second}`;
}

/** Build the brief. Returns null when the request cannot start a run, so nothing is optimized. */
export function buildOptimization(mission: Mission, options: OptimizationOptions = {}): Optimization | null {
  const request = requestOf(mission);
  if (!eligibilityOf(request).ok) return null;
  const catalog = options.catalog ?? liveCatalog;
  const connected = options.connectedMcp ? new Set(options.connectedMcp) : null;
  const cues = cuesOf(mission);
  const objective = objectiveOf(mission, request);
  const endstate = endstateOf(objective, cues.why);
  const subject = subjectOf(mission, objective, cues);
  const inScope = optimizationSources(mission, catalog);
  const scoped = new Set(inScope);
  const lines: { text: string; order: number; rank: number }[] = [];
  const add = (text: string, order: number, rank = 0) => { if (text) lines.push({ text, order, rank }); };

  add(`Endstate: ${endstate}`, 1);
  add(`Mission Conductor and Planning Agent: plan every lane below toward this endstate for ${subject}. Every connected MCP tool and built-in skill stays available to both. Axiom Forge curates each assigned agent inside its standing contract, and the locked foundation stays in force.`, 2);
  const collectors = catalog.contracts.filter(contract => catalog.collectors.includes(contract.id));
  for (const contract of collectors) {
    const covered = inScope.filter(id => contract.sources.includes(id));
    if (!covered.length) continue;
    add(`Curate ${contract.lane}: search ${covered.join(', ')}. ${toolLine(contract.lane, toolPlan(contract.id, catalog, connected), Boolean(connected))}`, 3);
  }
  const shared = inScope.filter(id => collectors.filter(contract => contract.sources.includes(id)).length > 1);
  if (shared.length) add(`If a lane still loses a source after its retry, the Mission Conductor may re-task that source to another lane above whose contract lists it: ${shared.join(', ')}.`, 3.5);
  const analysts = catalog.contracts.filter(contract => !catalog.collectors.includes(contract.id) && contract.sources.some(id => scoped.has(id))).map(contract => contract.lane);
  if (analysts.length) add(`Curate ${series(analysts)} only if the plan selects ${analysts.length > 1 ? 'them' : 'it'}. ${analysts.length > 1 ? 'They work' : 'It works'} from validated sources and ${analysts.length > 1 ? 'do' : 'does'} not run a separate search.`, 4, 2);
  if (mission.sourceScope?.mode === 'selected') {
    add(inScope.length ? `Search only these public sources: ${inScope.join(', ')}.` : 'No public source is selected, so collection waits for a public source. Private channels stay unassigned.', 5);
    const gaps = inScope.filter(id => !collectors.some(contract => contract.sources.includes(id)));
    if (gaps.length) add(`${series(gaps)} ${gaps.length > 1 ? 'have' : 'has'} no designed collector and ${gaps.length > 1 ? 'are' : 'is'} recorded as a gap.`, 6, 1);
  } else {
    add(`Search every public source category in scope: ${inScope.join(', ')}.`, 5);
    const preferred = focusSources(mission, catalog);
    const first = inScope.filter(id => preferred.has(id));
    if (first.length && first.length < inScope.length) add(`Start with ${first.join(', ')}.`, 6, 3);
  }
  add('Do not switch tools while the listed tool works. After a failure, do not repeat the failed tool.', 7);
  add(inScope.length ? 'Apply GRIDICON to every validated public quotation. Private channels stay unassigned and unscored.' : 'GRIDICON stays off because no public source is in scope. Private channels stay unassigned and unscored.', 8);
  const missing = mission.intake?.qualification ? [...mission.intake.qualification.missing] : descriptorKeys.filter(key => !cues[key]);
  const gapClause = missing.length ? `name the missing ${series(missing.map(titled))} cue${missing.length > 1 ? 's' : ''} instead of guessing` : 'name any gap instead of guessing';
  add(`Run the fourteen-step agentic loop in order: ${OPTIMIZATION_LOOP.join('; ')}. At Define the task boundary, keep to the sources above. At Select tools and conduits, use the listed tool. At Evaluate the result, test each return against the endstate. At Check gaps and contradictions, ${gapClause}. At Perform the AxiomForge self-check, confirm each return serves ${subject}.`, 9);
  const context = squash([mission.supportingMaterial ?? '', mission.contentSource?.text ?? ''].join(' '));
  if (context) add(sourceAlignsWithMission(context, request) ? 'Supporting context shares the mission subject and may tailor search terms.' : 'Supporting context does not share the mission subject. It stays attached as a reference and does not set scope, expertise, or search terms.', 10, 1);
  const cueList = descriptorKeys.filter(key => cues[key]).map(key => `${titled(key)}: ${cut(cues[key], 160)}`);
  if (cueList.length) add(`Keep these cues: ${cueList.join('; ')}.`, 11, 4);

  const kept = new Set(lines.filter(line => line.rank === 0));
  let used = [...kept].reduce((total, line) => total + line.text.length + 1, 0);
  for (const line of lines.filter(item => item.rank > 0).sort((left, right) => left.rank - right.rank)) {
    if (used + line.text.length + 1 > BRIEF_LIMIT) continue;
    kept.add(line);
    used += line.text.length + 1;
  }
  const brief = lines.filter(line => kept.has(line)).sort((left, right) => left.order - right.order).map(line => line.text).join(' ');
  return { formula: OPTIMIZATION_FORMULA, endstate, brief: brief.length > BRIEF_LIMIT ? cut(brief, BRIEF_LIMIT) : brief };
}

const FIXTURE_CATALOG: OptimizationCatalog = {
  contracts: [
    { id: 'c1', lane: 'Page lane', sources: ['web', 'us-media'], focus: ['News'] },
    { id: 'c2', lane: 'Social lane', sources: ['x', 'tiktok'], focus: ['Social Media'] },
    { id: 'c3', lane: 'Record lane', sources: ['academic', 'us-government', 'web'], focus: ['Academic', 'Government'] },
    { id: 'c4', lane: 'Tone lane', sources: ['x', 'tiktok'], focus: ['Social Media'] },
    { id: 'c5', lane: 'Planning lane', sources: [], focus: [] },
  ],
  providers: [
    { id: 'p1', name: 'Alpha MCP', kind: 'mcp', agentIds: ['c1'] },
    { id: 'p2', name: 'Beta MCP', kind: 'mcp', agentIds: ['c1', 'c2'] },
    { id: 'p3', name: 'Gamma API', kind: 'api', agentIds: ['c2'] },
    { id: 'p4', name: 'Delta MCP', kind: 'mcp', agentIds: ['c2', 'c3'] },
    { id: 'p5', name: 'Echo MCP', kind: 'mcp', agentIds: ['c4'] },
  ],
  sources: ['x', 'tiktok', 'telegram', 'whatsapp', 'us-media', 'academic', 'web', 'us-government'],
  privateSources: ['telegram', 'whatsapp'],
  collectors: ['c1', 'c2', 'c3'],
  doctrineTools: { c1: { primary: 'p1', backup: 'p2', exception: 'or when the page needs a proxy' } },
};

const fixture = (overrides: Partial<Mission>): Mission => ({ name: 'Northwind Labs', description: 'Assess the ferry maintenance report for Northwind Labs in Seattle so Jordan Hale can plan the route.', priority: 'Medium', startDate: '', endDate: '', focus: [], confidence: 80, ...overrides });

const FIXTURES: { mission: Mission; connectedMcp?: string[] }[] = [
  { mission: fixture({ focus: ['News'], sourceScope: { mode: 'selected', sources: ['web', 'telegram', 'x'], explicit: true }, supportingMaterial: 'Northwind Labs reported that the ferry maintenance report changed in Seattle.', intake: { axiomEnabled: false, details: { who: 'Jordan Hale', what: 'ferry maintenance', where: 'Seattle', why: 'plan the route' } } }), connectedMcp: ['p1', 'p2', 'p4'] },
  { mission: fixture({ name: '', focus: ['Social Media'], supportingMaterial: 'Zephyrine Quarry reports that granite shipments resumed after the storm.', intake: { axiomEnabled: false, qualification: { descriptors: { who: { value: 'Casey Nguyen', quote: 'Casey Nguyen', origin: 'request' }, what: null, when: null, where: { value: 'Chicago', quote: 'Chicago', origin: 'request' }, why: null }, objective: 'Determine whether the transit contract settlement for Cedar Trial in Chicago changed.', objectiveQuote: 'Determine whether the transit contract settlement', answer: '', ready: false, count: 2, missing: ['what', 'when', 'why'], clarifications: [] } } }), connectedMcp: ['p2'] },
  { mission: fixture({ sourceScope: { mode: 'selected', sources: ['telegram', 'whatsapp'], explicit: true } }) },
  { mission: fixture({ name: 'Mission', focus: ['Academic', 'Government'], intake: { axiomEnabled: false, details: { who: `${'Harbor Clinic '.repeat(20)}`.trim(), why: 'protect patients' } } }), connectedMcp: [] },
  { mission: fixture({ description: 'zxqv blorf quimzy trevak plomt' }) },
  { mission: fixture({ description: 'Check it.' }) },
];

export function optimizationFingerprint(): string {
  const outputs = FIXTURES.map(item => buildOptimization(item.mission, { catalog: FIXTURE_CATALOG, connectedMcp: item.connectedMcp }));
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([OPTIMIZATION_FORMULA, OPTIMIZATION_LOOP, OPTIMIZATION_DIRECTIVE, BRIEF_LIMIT, outputs]))));
}

/** Changing the formula changes this fingerprint. Updating it requires the owner's written approval. */
export const OPTIMIZATION_FINGERPRINT = '4336820f30963db63966de21adf5c1d430461d5a28c09a7fade8a650994466e7';
let verified: boolean | null = null;

export function verifyOptimizationFormula() {
  if (verified === null) verified = optimizationFingerprint() === OPTIMIZATION_FINGERPRINT;
  return verified;
}

function assertOptimizationIntegrity() {
  if (!verifyOptimizationFormula()) throw new RuntimeFailure('not_configured', 'Axiom Forge optimize failed its integrity check. Restore the owner-approved release, or remove the optimization to run without it.', 503);
}

/** Adds the brief to intake.optimization. The description, context, and every other field stay exactly as written. */
export function optimizeMission(mission: Mission, options: OptimizationOptions = {}): Mission {
  assertOptimizationIntegrity();
  const optimization = buildOptimization(mission, options);
  if (!optimization) return mission;
  const current = mission.intake?.optimization;
  if (current?.formula === optimization.formula && current.endstate === optimization.endstate && current.brief === optimization.brief) return mission;
  return { ...mission, intake: { ...mission.intake, axiomEnabled: mission.intake?.axiomEnabled ?? false, optimization } };
}

export function clearOptimization(mission: Mission): Mission {
  if (!mission.intake?.optimization) return mission;
  const { optimization: _removed, ...intake } = mission.intake;
  return { ...mission, intake };
}

/** Server copy. A client-supplied brief is never trusted: an opted-in mission is rebuilt with the locked formula or loses the optimization. */
export function refreshOptimization(mission: Mission, connectedMcp?: readonly string[]): Mission {
  if (!mission.intake?.optimization) return mission;
  return optimizeMission(clearOptimization(mission), { connectedMcp });
}

export function optimizationDirective(mission?: Mission) {
  return mission?.intake?.optimization ? OPTIMIZATION_DIRECTIVE : '';
}
