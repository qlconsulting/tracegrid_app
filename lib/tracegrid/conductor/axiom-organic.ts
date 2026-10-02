import 'server-only';
import { generateAi, isAiConfigured } from '../../../axiom-forge/app/api/ai/generation';
import { RuntimeFailure } from '../runtime/contracts';

/** In-process generators TraceGrid may call. Everything else in axiom-forge/ stays dark. */
export const ORGANIC_AXIOM_GREENLIGHT = Object.freeze({
  prompt: Object.freeze({ action: 'final' as const, mode: 'prompt' as const, module: 'axiom-forge/app/api/ai/generation.ts' }),
  agent: Object.freeze({ action: 'final' as const, mode: 'agent' as const, module: 'axiom-forge/app/api/ai/generation.ts' }),
});

/** Copied Axiom Forge surfaces TraceGrid must not invoke. */
export const ORGANIC_AXIOM_DARK = Object.freeze([
  'axiom-forge/app/api/beacon/route.ts',
  'axiom-forge/app/api/ai/route.ts',
  'axiom-forge/app/api/agents/specifications/route.ts',
  'action:section',
  'action:analysis',
  'action:reverse',
] as const);

const MAX_ORGANIC_BYTES = 220_000;

export type OrganicAxiomMode = 'prompt' | 'agent';

export function organicAxiomConfigured() {
  return isAiConfigured();
}

export function assertOrganicAxiomRequest(action: string, mode: string): asserts mode is OrganicAxiomMode {
  if (action === 'final' && (mode === 'prompt' || mode === 'agent')) return;
  throw new RuntimeFailure(
    'permission_denied',
    'Axiom Forge is organic in TraceGrid for the prompt generator and the agent generator only.',
    403,
  );
}

export async function runOrganicAxiom(action: string, mode: string, state: unknown, budget: { signal?: AbortSignal; timeoutMs?: number; maxTokens?: number } = {}) {
  assertOrganicAxiomRequest(action, mode);
  if (!organicAxiomConfigured()) {
    throw new RuntimeFailure('not_configured', 'Teable-credit AI is not configured for the organic Axiom Forge generators.', 503);
  }
  let generated: { data: unknown; model: string };
  try {
    generated = await generateAi({ action: 'final', mode, state }, budget);
  } catch (error) {
    if (error instanceof Error && /intelligence rejected its credential/.test(error.message)) throw new RuntimeFailure('not_configured', 'TraceGrid intelligence rejected its credential. No generation was started.', 401);
    if (budget.signal?.aborted || error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name)) throw new RuntimeFailure('timeout', 'Agent preparation exceeded its deadline or was interrupted. Its outcome is unconfirmed; no automatic retry was made.', 504);
    if (error instanceof Error && error.message === 'AI_OUTPUT_INCOMPLETE') throw new RuntimeFailure('provider_error', 'Agent preparation returned an incomplete result. No automatic retry was made.', 502);
    throw new RuntimeFailure('provider_error', 'Organic Axiom Forge generation failed. No remote Axiom Forge request was made.', 502);
  }
  if (JSON.stringify(generated).length > MAX_ORGANIC_BYTES) {
    throw new RuntimeFailure('provider_error', 'Organic Axiom Forge returned an oversized result. No remote Axiom Forge request was made.', 502);
  }
  return generated;
}
