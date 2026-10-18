import 'server-only';
import type Anthropic from '@anthropic-ai/sdk';
import type { AgentBrain } from './agents/governance';
import { providerReasoningClient } from './agents/provider-clients';

/**
 * Non-agent ("system") model routing. The owner's policy (2026-10-18): the Teable AI proxy is the default system AI
 * for every app feature, with named exceptions routed to a specific provider, and the Teable AI proxy is the logged
 * backup for every feature whose primary is not already Teable.
 *
 * Agent reasoning is governed separately by each agent's encoded brain (lib/tracegrid/agents/governance.ts). This map
 * is for app features (Analyst tools, Writing Studio, Grid, etc.), not agents.
 */
export type Feature =
  | 'information-domain'   // Information Domain Analysis -> Claude
  | 'entity-search'       // Entity Research -> Grok
  | 'social-research'     // Social Research -> Grok
  | 'writing-studio'      // Writing Studio -> Claude
  | 'grid-news'           // Grid news summarization -> Grok
  | 'grid-media'          // Grid image/video/audio studio -> Gemini (already native)
  | 'intake'              // Mission Intake / system default
  | 'system';             // Any other non-agent system call -> Teable default

/** The owner-assigned primary provider for each feature. Unlisted features default to the Teable proxy. */
const FEATURE_BRAIN: Record<Feature, AgentBrain> = {
  'information-domain': 'anthropic',
  'entity-search': 'xai',
  'social-research': 'xai',
  'writing-studio': 'anthropic',
  'grid-news': 'xai',
  'grid-media': 'google',
  'intake': 'teable',
  'system': 'teable',
};

export function featureBrain(feature: Feature): AgentBrain {
  return FEATURE_BRAIN[feature] ?? 'teable';
}

export type FeatureClient = { client: Anthropic; model: string; provider: AgentBrain; fallback: boolean };

/** How a feature run reports which provider served it, so a logged Teable backup is never invisible. */
export type FeatureServed = (served: { feature: Feature; provider: AgentBrain; model: string; fallback: boolean }) => void;

/**
 * The client for a feature's primary provider. The caller runs the request; if the primary is not Teable and the
 * request fails, the caller retries through the Teable backup with `featureTeableBackup` and records the fallback.
 * A missing key for the primary provider throws here (fail loud) unless the caller applies the backup.
 */
export async function featurePrimaryClient(feature: Feature, signal?: AbortSignal): Promise<FeatureClient> {
  const provider = featureBrain(feature);
  const { client, model } = await providerReasoningClient(provider, signal);
  return { client, model, provider, fallback: false };
}

/** The Teable-proxy backup client for a feature whose primary is not Teable. */
export async function featureTeableBackup(signal?: AbortSignal): Promise<FeatureClient> {
  const { client, model } = await providerReasoningClient('teable', signal);
  return { client, model, provider: 'teable', fallback: true };
}

/**
 * Run `call` against the feature's primary provider; on failure, when the primary is not Teable and Teable is
 * configured, run it once more against the Teable backup and report the fallback through `served`. The primary error
 * is re-thrown when no backup applies, preserving the fail-loud default. The retry is a fresh call; callers must only
 * pass idempotent reads/generations (every current feature call is a single stateless model turn).
 */
export async function withFeatureModel<T>(
  feature: Feature,
  run: (chosen: FeatureClient) => Promise<T>,
  options?: { signal?: AbortSignal; served?: FeatureServed },
): Promise<T> {
  const primary = await featurePrimaryClient(feature, options?.signal).catch(error => ({ error } as const));
  if (!('error' in primary)) {
    try {
      const result = await run(primary);
      options?.served?.({ feature, provider: primary.provider, model: primary.model, fallback: false });
      return result;
    } catch (error) {
      if (primary.provider === 'teable' || !process.env.TEABLE_AI_API_BASE_URL?.trim()) throw error;
      // fall through to the Teable backup
    }
  } else if (featureBrain(feature) === 'teable' || !process.env.TEABLE_AI_API_BASE_URL?.trim()) {
    throw primary.error;
  }
  const backup = await featureTeableBackup(options?.signal);
  const result = await run(backup);
  options?.served?.({ feature, provider: backup.provider, model: backup.model, fallback: true });
  return result;
}
