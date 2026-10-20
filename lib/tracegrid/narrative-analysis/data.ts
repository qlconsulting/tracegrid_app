// Narrative Analysis — representative data + reasoning-agent service layer.
//
// Everything here is deterministic and client-safe. A given scope always renders
// the same representative set, so the workspace is stable between renders and the
// ground-truth drawer can resolve any claim.
//
// ─────────────────────────────────────────────────────────────────────────────
// INTEGRATION POINTS (where live systems replace the representative generators):
//   1. scopeDataset(): swap the generators for a read of the monitored-outlet
//      Rival-Ads movement + creative store for the active command/country/outlet.
//      NOTE: the contextual intelligence layer's Ad_Activity holds movement
//      COUNTS only — creative copy must come from the ad-library ingestion that
//      wires in here; until then every `headline`/`body` is a representative sample.
//   2. agentRespond(): replace the local responder with a call to the scoped
//      reasoning agent (GRIDLOCK-routed). Keep the Claim → GroundTruth contract so
//      clicking a sentence still opens its evidence.
// ─────────────────────────────────────────────────────────────────────────────

import type {
  AdCreative,
  AdLifecycle,
  AudienceBaseline,
  ChatMessage,
  Claim,
  GroundTruth,
  OutletRef,
  Scope,
  SentimentPoint,
  TimelinePoint,
  WeeklyDiff,
} from './types';
import { parseCommand } from './commands';

/** Representative. Not live intercepts. Shown wherever sample creative is surfaced. */
export const SAMPLE_CAVEAT = 'Representative sample — not a live intercept. Live ad-creative ingestion wires in at the marked integration point.';

// ── deterministic PRNG (so a scope renders the same set every time) ──────────
function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function rng(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(r: () => number, arr: T[]): T => arr[Math.floor(r() * arr.length) % arr.length];
const intIn = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

// ── representative content pools (neutral, clearly sample) ───────────────────
const HOOKS = [
  'economic resilience',
  'national sovereignty',
  'anti-corruption reform',
  'regional security partnership',
  'energy independence',
  'diaspora solidarity',
  'electoral legitimacy',
  'counter-interference',
  'humanitarian relief',
  'infrastructure investment',
];
const LIFECYCLES: AdLifecycle[] = ['Started', 'Scaling', 'Scaling', 'Stopped', 'Started'];
const REACH = ['Rising', 'High', 'Steady', 'Fading'];
const WEEKS = ['Wk-6', 'Wk-5', 'Wk-4', 'Wk-3', 'Wk-2', 'Wk-1', 'This wk'];

function daysAgoISO(asOf: number, r: () => number, lo: number, hi: number): string {
  const d = new Date(asOf);
  d.setUTCDate(d.getUTCDate() - intIn(r, lo, hi));
  return d.toISOString().slice(0, 10);
}
function headlineFor(hook: string, country: string, r: () => number): string {
  return pick(r, [
    `${country} stands firm: ${hook} for every citizen`,
    `A new chapter for ${country} — ${hook} that delivers`,
    `Protect ${country}: ${hook} begins now`,
    `${country} first — the real story on ${hook}`,
    `Together for ${country}: ${hook} without compromise`,
  ]);
}
function bodyFor(hook: string, country: string, r: () => number): string {
  return pick(r, [
    `Sponsored message framing ${hook} as proof of steady leadership. Call to share, react, and "tell your neighbours the truth."`,
    `Short-form video promoting ${hook}; closes on a unity slogan and a petition link. Comments seeded by repeat accounts.`,
    `Carousel contrasting "then and now" to credit the state for ${hook}. Localised to ${country} with regional dialect captions.`,
    `Message casts critics of ${hook} as foreign-aligned. Urges audiences to "defend ${country}" and report dissent.`,
  ]);
}

// ── scope helpers ────────────────────────────────────────────────────────────
function scopeKey(scope: Scope): string {
  return `${scope.command}|${scope.country ?? '*'}|${scope.outlet ?? '*'}`;
}
/** The outlets in play for the active scope (outlet → country → whole command). */
function scopedOutlets(scope: Scope, outlets: OutletRef[]): OutletRef[] {
  let set = outlets;
  if (scope.country) set = set.filter(o => o.country === scope.country);
  if (scope.outlet) set = set.filter(o => o.outlet === scope.outlet);
  if (!set.length) set = outlets;
  return set;
}
export function scopeLabel(scope: Scope): string {
  if (scope.outlet) return `${scope.outlet} · ${scope.country}`;
  if (scope.country) return `${scope.country} · ${scope.command}`;
  return `${scope.command} theater`;
}

// ── ground truth builders ────────────────────────────────────────────────────
function timelineFor(r: () => number, lifecycle: AdLifecycle): TimelinePoint[] {
  let base = intIn(r, 2, 6);
  return WEEKS.map((week, i) => {
    const drift = lifecycle === 'Scaling' ? intIn(r, 0, 3) : lifecycle === 'Stopped' && i >= 5 ? -base : intIn(r, -1, 2);
    base = Math.max(0, base + drift);
    return { week, placements: base, note: lifecycle === 'Stopped' && i === 6 ? 'Campaign went silent' : undefined };
  });
}
function sentimentFor(r: () => number): SentimentPoint[] {
  return [
    { label: 'Supportive', score: Number((0.2 + r() * 0.6).toFixed(2)) },
    { label: 'Neutral', score: Number((-0.1 + r() * 0.2).toFixed(2)) },
    { label: 'Skeptical', score: Number((-0.2 - r() * 0.5).toFixed(2)) },
    { label: 'Hostile', score: Number((-0.4 - r() * 0.5).toFixed(2)) },
  ];
}

export type ScopeDataset = {
  creatives: AdCreative[];
  diffs: WeeklyDiff[];
  baseline: AudienceBaseline;
  groundTruth: Record<string, GroundTruth>;
};

/** Build the full representative dataset + ground-truth registry for a scope.
 *  `asOf` is supplied by the server page so SSR and client hydration agree. */
export function scopeDataset(scope: Scope, outlets: OutletRef[], asOf: number): ScopeDataset {
  const pool = scopedOutlets(scope, outlets);
  const r = rng(seedOf(scopeKey(scope)));
  const groundTruth: Record<string, GroundTruth> = {};
  const creatives: AdCreative[] = [];
  const count = Math.min(Math.max(pool.length, 5), 8);

  for (let i = 0; i < count; i++) {
    const outlet = pool[i % pool.length];
    const hook = pick(r, HOOKS);
    const lifecycle = pick(r, LIFECYCLES);
    const firstSeen = daysAgoISO(asOf, r, 20, 60);
    const lastSeen = lifecycle === 'Stopped' ? daysAgoISO(asOf, r, 7, 16) : daysAgoISO(asOf, r, 0, 3);
    const id = `cr-${scope.command}-${i}`;
    const gtId = `gt-${id}`;
    const creative: AdCreative = {
      id,
      outlet: outlet.outlet,
      country: outlet.country,
      command: scope.command,
      lifecycle,
      hook,
      headline: headlineFor(hook, outlet.country, r),
      body: bodyFor(hook, outlet.country, r),
      firstSeen,
      lastSeen,
      reachBand: pick(r, REACH),
      placements: intIn(r, 3, 28),
      groundTruthId: gtId,
    };
    creatives.push(creative);
    groundTruth[gtId] = {
      id: gtId,
      kind: 'creative',
      title: `Intercepted creative · ${creative.outlet}`,
      outlet: creative.outlet,
      country: creative.country,
      capturedAt: lastSeen,
      sourceUrl: outlet.homepage,
      caveat: SAMPLE_CAVEAT,
      note: `Hook: ${hook}. Lifecycle ${lifecycle.toLowerCase()} across the last six weeks.`,
      creative,
      timeline: timelineFor(r, lifecycle),
      sentiment: sentimentFor(r),
    };
  }

  // Weekly structural diffs derived from the creatives.
  const diffs: WeeklyDiff[] = [];
  const started = creatives.find(c => c.lifecycle === 'Started');
  const stopped = creatives.find(c => c.lifecycle === 'Stopped');
  const scaling = creatives.find(c => c.lifecycle === 'Scaling');
  const addDiff = (kind: WeeklyDiff['kind'], c: AdCreative | undefined, summary: string, delta: string) => {
    if (!c) return;
    const id = `df-${scope.command}-${diffs.length}`;
    const gtId = `gt-${id}`;
    diffs.push({ id, kind, outlet: c.outlet, summary, detectedAt: daysAgoISO(asOf, r, 1, 6), delta, groundTruthId: gtId });
    groundTruth[gtId] = {
      id: gtId,
      kind: 'timeline',
      title: `Account movement · ${c.outlet}`,
      outlet: c.outlet,
      country: c.country,
      capturedAt: daysAgoISO(asOf, r, 1, 6),
      sourceUrl: `https://${c.outlet.toLowerCase().replace(/[^a-z]+/g, '')}.example/ads`,
      caveat: SAMPLE_CAVEAT,
      note: summary,
      timeline: timelineFor(r, c.lifecycle),
    };
  };
  addDiff('new-hook', started, `New messaging hook tested around "${started?.hook}".`, '+ new creative set');
  addDiff('scaled', scaling, `Budget and placements scaling on "${scaling?.hook}".`, `+${intIn(r, 4, 12)} placements`);
  addDiff('discontinued', stopped, `State campaign on "${stopped?.hook}" quietly discontinued.`, `silent ${intIn(r, 7, 15)} days`);

  const baseline: AudienceBaseline = {
    narrativeVulnerability: intIn(r, 38, 82),
    publicCredibility: intIn(r, 30, 74),
    monitoredOutlets: pool.length,
    activeCampaigns: creatives.filter(c => c.lifecycle !== 'Stopped').length,
    weeklyChange: intIn(r, -6, 9),
  };

  return { creatives, diffs, baseline, groundTruth };
}

// ── reasoning agent (representative responder) ───────────────────────────────
export type AgentResponse = { message: ChatMessage; groundTruth: Record<string, GroundTruth> };

let claimSeq = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(claimSeq++).toString(36)}`;

/** Representative, scope-aware agent reply. Palette commands produce structured
 *  output with clickable claims; free text gets a grounded scoped answer. */
export function agentRespond(scope: Scope, input: string, data: ScopeDataset): AgentResponse {
  const parsed = parseCommand(input);
  const where = scopeLabel(scope);
  const groundTruth: Record<string, GroundTruth> = {};
  const claims: Claim[] = [];
  const claimFrom = (text: string, gtId: string) => {
    claims.push({ id: nextId('cl'), text, groundTruthId: gtId });
  };

  // free-text / fallback
  if (!parsed) {
    const c = data.creatives[0];
    if (c) claimFrom(`Across ${where}, "${c.hook}" is the dominant active hook on ${c.outlet}.`, c.groundTruthId);
    const content = `Scoped to ${where}. ${data.baseline.activeCampaigns} active campaigns across ${data.baseline.monitoredOutlets} monitored outlets; narrative vulnerability ${data.baseline.narrativeVulnerability}/100. Ask with /test-narrative, /check-ads, or /theater-diff for structured output.`;
    return { message: { id: nextId('m'), role: 'agent', content, claims }, groundTruth };
  }

  if (parsed.command.name === '/test-narrative') {
    const message = parsed.argument || '(no message supplied)';
    const gtId = `gt-${nextId('tn')}`;
    const r = rng(seedOf(scopeKey(scope) + message));
    groundTruth[gtId] = {
      id: gtId,
      kind: 'sentiment',
      title: 'Projected resonance — survey configuration',
      outlet: scope.outlet ?? `${scope.command} panel`,
      country: scope.country ?? 'theater-wide',
      capturedAt: new Date().toISOString().slice(0, 10),
      sourceUrl: '',
      caveat: 'Projected from representative audience baselines. Live panel survey wires in at the agent integration point.',
      note: `Candidate message: "${message}"`,
      sentiment: sentimentFor(r),
    };
    claimFrom(`Projected resonance for the message skews supportive in ${where}, with a skeptical tail among younger urban audiences.`, gtId);
    const content = `Target survey configured for ${where}.\n• Candidate message: "${message}"\n• Panels: 3 audience segments (general, urban, diaspora)\n• Instrument: 6-item resonance + credibility battery\nProjected resonance is charted below — open the claim for the breakdown.`;
    return { message: { id: nextId('m'), role: 'agent', content, claims, command: parsed.command.name }, groundTruth };
  }

  if (parsed.command.name === '/check-ads') {
    const entity = parsed.argument || scope.outlet || scope.country || scope.command;
    const top = data.creatives.slice(0, 3);
    top.forEach(c => claimFrom(`${c.outlet}: "${c.hook}" (${c.lifecycle.toLowerCase()}, reach ${c.reachBand.toLowerCase()}).`, c.groundTruthId));
    const content =
      `Tactical ad hooks for ${entity} (${where}):\n` +
      top.map(c => `• ${c.hook} — ${c.lifecycle} · ${c.placements} placements · ${c.outlet}`).join('\n') +
      `\nStrategic angle: messaging concentrates on ${top[0]?.hook ?? 'sovereignty'} framing. Open any line for the source creative.`;
    return { message: { id: nextId('m'), role: 'agent', content, claims, command: parsed.command.name }, groundTruth };
  }

  // /theater-diff
  data.diffs.forEach(d => claimFrom(`${d.outlet}: ${d.summary} (${d.delta}).`, d.groundTruthId));
  const content =
    `Structural anomaly report — ${where}:\n` +
    (data.diffs.length
      ? data.diffs.map(d => `• [${d.kind}] ${d.outlet} — ${d.summary} (${d.delta})`).join('\n')
      : '• No structural movement flagged this week.') +
    `\nOpen any line for the logged timeline diff.`;
  return { message: { id: nextId('m'), role: 'agent', content, claims, command: parsed.command.name }, groundTruth };
}

/** Opening message for a fresh scope. */
export function introMessage(scope: Scope): ChatMessage {
  return {
    id: 'intro',
    role: 'agent',
    content:
      `Reasoning agent anchored to ${scopeLabel(scope)}. I read the monitored outlets for this scope. ` +
      `Use /test-narrative [message], /check-ads [entity], or /theater-diff — or ask in plain language. ` +
      `Click any underlined claim to open its ground truth.`,
  };
}
