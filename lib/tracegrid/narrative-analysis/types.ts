// Narrative Analysis — typed models for the Analyst Workspace engine.
//
// These shapes are the contract the UI renders against. Representative data is
// generated locally today (see ./data). The INTEGRATION POINT markers in that
// file are where live Rival-Ads / media-monitoring reads and the reasoning
// agent wire in. Ad_Activity in the contextual intelligence layer stores
// movement counts only (no stored creative copy), so creative text shown here
// is always a representative sample until live ingestion is connected.

/** The six geographic combatant commands with a published country focus. Mirrors COMBATANT_COMMANDS. */
export type CommandId =
  | 'USAFRICOM'
  | 'USCENTCOM'
  | 'USEUCOM'
  | 'USINDOPACOM'
  | 'USNORTHCOM'
  | 'USSOUTHCOM';

export type OutletRef = { outlet: string; domain: string; homepage: string; country: string };
export type CountryNode = { country: string; region: string; outlets: OutletRef[] };
/** One command node: its theater subtitle, its countries and their monitored outlets. */
export type CocomNode = { command: CommandId; theater: string; countries: CountryNode[]; outletCount: number };

/** The active scope — the single source of truth the feed and the agent chat both read. */
export type Scope = { command: CommandId; country: string | null; outlet: string | null };

export type AdLifecycle = 'Started' | 'Scaling' | 'Stopped';

/** A monitored ad-creative asset mapped to a command/locality. `headline`/`body` are word-for-word copy (representative). */
export type AdCreative = {
  id: string;
  outlet: string;
  country: string;
  command: CommandId;
  lifecycle: AdLifecycle;
  hook: string;
  headline: string;
  body: string;
  firstSeen: string;
  lastSeen: string;
  reachBand: string;
  placements: number;
  groundTruthId: string;
};

export type WeeklyDiffKind = 'new-hook' | 'discontinued' | 'scaled';
/** A structural week-over-week account movement the monitor flagged. */
export type WeeklyDiff = {
  id: string;
  kind: WeeklyDiffKind;
  outlet: string;
  summary: string;
  detectedAt: string;
  delta: string;
  groundTruthId: string;
};

/** Quantitative audience baseline for the active scope. Scores are 0–100. */
export type AudienceBaseline = {
  narrativeVulnerability: number;
  publicCredibility: number;
  monitoredOutlets: number;
  activeCampaigns: number;
  weeklyChange: number;
};

export type SentimentPoint = { label: string; score: number }; // score in [-1, 1]
export type TimelinePoint = { week: string; placements: number; note?: string };

export type GroundTruthKind = 'creative' | 'timeline' | 'sentiment';
/** The evidence behind a claim, revealed in the ground-truth side-drawer. */
export type GroundTruth = {
  id: string;
  kind: GroundTruthKind;
  title: string;
  outlet: string;
  country: string;
  capturedAt: string;
  sourceUrl: string;
  caveat: string;
  note: string;
  creative?: AdCreative;
  timeline?: TimelinePoint[];
  sentiment?: SentimentPoint[];
};

/** An analytical sentence the agent asserts; clicking it opens its ground truth. */
export type Claim = { id: string; text: string; groundTruthId: string };

export type ChatRole = 'user' | 'agent';
export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  claims?: Claim[];
  command?: string;
};
