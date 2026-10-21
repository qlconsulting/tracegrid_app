import { directProviderAuth, keylessProvider, providerDefinition, providerSecretAliases } from '../provider-catalog';
import type { Credential } from '../runtime/contracts';
import { directProviderConnection } from '../runtime/direct-provider-transport';
import type { RuntimeState } from '../runtime/persistence-types';
import { extractTaskText } from './source-handoff';

/**
 * Owner-governed Tool Exhaustion rule. See docs/governance/tool-exhaustion-lock.md.
 * Pure selection logic; the Conductor workflow applies it in task preparation and collection.
 */
export const TOOL_EXHAUSTION_NAME = 'Tool exhaustion';
export const TOOL_EXHAUSTION_RULE = `${TOOL_EXHAUSTION_NAME}: a tool selected for the mission that cannot be called on this run, whether its credential is missing, its provider or transport fails, it times out, authorization blocks it, or its contract rejects the arguments, never stops the mission. The task moves to another accessible tool that can perform it, without repeating an uncertain call, and the intelligence is reported as not collected only when no accessible tool meeting the task's requirement remains. Approval gates, mission tool containment, the source scope and evidence validation still apply. Base tools are a starting point. A successful base result does not stop the run. Subsequent tools the mission commander deems relevant are still attempted. Exhaustion and no findings still allow those relevant follow-on tools. They are not the only reason to continue.`;
/** Tools tried for one task, including the planned tool, before its intelligence is reported as not collected. */
export const TOOL_EXHAUSTION_ATTEMPTS = 6;

export type ExhaustionTask = { agentId: string; toolId: string; task: string; sources: readonly string[]; duty?: string; sourceRef?: string };
export type ExhaustionTool = { id: string; agentIds: readonly string[]; providerId?: string; name?: string; category?: string; sources?: readonly string[]; effect?: string };
export type ExhaustionAttempt = { toolId: string; agentId: string; reason: string };
export type CredentialReady = (state: Pick<RuntimeState, 'tools' | 'connections'>, toolId: string) => boolean;

/**
 * Whether this runtime can resolve a tool's credential, mirroring TeableCredentialVault.resolve without its network
 * grant check. Connection tokens and managed connections are resolved by their provider and are left to the call.
 */
export function runtimeCredentialReady(env: Readonly<Record<string, string | undefined>> = process.env): CredentialReady {
  const present = (name: string) => Boolean(env[name]?.trim());
  return (state, toolId) => {
    const tool = state.tools.find(item => item.id === toolId);
    const connection = state.connections.find(item => item.id === tool?.connectionId);
    if (!connection) return true;
    let credential: Credential;
    try { credential = directProviderConnection(connection).credential; } catch { return false; }
    if (credential.kind === 'worker') {
      if (keylessProvider(credential.provider)) return true;
      const auth = directProviderAuth(credential.provider);
      if (!auth || !providerDefinition(credential.provider)?.credentialKey) return false;
      return Boolean(auth.optional) || providerSecretAliases(credential.provider).some(present);
    }
    if (credential.kind === 'oauth') return Boolean(credential.encryptedToken) && present('MCP_TOKEN_VAULT_KEY');
    if (credential.kind === 'secret') return present(credential.alias);
    return true;
  };
}

type Schema = { properties?: Record<string, { type?: string | string[]; enum?: unknown[]; minimum?: number; maximum?: number; minItems?: number }>; required?: string[] };
const URL_FIELD = /^(?:urls?|links?|page_?urls?|target_?urls?|website|site_?url|start_?urls?)$/i;
const QUERY_FIELD = /^(?:q|query|queries|search|search_?query|keywords?|terms?|topic|prompt|question)$/i;
const schemaOf = (value: unknown): Schema => (value && typeof value === 'object' ? value : {}) as Schema;
const firstType = (type: string | string[] | undefined) => Array.isArray(type) ? type[0] : type;

/** A tool can perform a task unless its contract requires a page address the task does not carry. */
export function canPerform(task: Pick<ExhaustionTask, 'sourceRef'>, inputSchema: unknown) {
  return !(schemaOf(inputSchema).required ?? []).some(name => URL_FIELD.test(name)) || Boolean(task.sourceRef);
}

/** Arguments built only from the mission's own words, used when generated arguments fail the tool's contract. */
export function deterministicArguments(inputSchema: unknown, task: Pick<ExhaustionTask, 'sourceRef'>, query: string): Record<string, unknown> | undefined {
  const schema = schemaOf(inputSchema), properties = schema.properties ?? {}, required = schema.required ?? [];
  const text = query.trim().slice(0, 300);
  if (!text) return undefined;
  const args: Record<string, unknown> = {};
  for (const name of required) {
    const property = properties[name] ?? {}, type = firstType(property.type);
    if (URL_FIELD.test(name)) {
      if (!task.sourceRef) return undefined;
      args[name] = type === 'array' ? [task.sourceRef] : task.sourceRef;
    } else if (QUERY_FIELD.test(name)) args[name] = type === 'array' ? [text] : text;
    else if (Array.isArray(property.enum) && property.enum.length) args[name] = property.enum[0];
    else if (type === 'integer' || type === 'number') args[name] = Math.min(Math.max(10, property.minimum ?? 1), property.maximum ?? 10);
    else return undefined;
  }
  if (!required.some(name => QUERY_FIELD.test(name))) {
    const optional = Object.keys(properties).find(name => QUERY_FIELD.test(name) && firstType(properties[name].type) === 'string');
    if (optional) args[optional] = text;
    else if (!required.length) return undefined;
  }
  return args;
}

/**
 * The next tool to try for a task, best first: the same agent before another started collector, a tool whose contract
 * fits the task as written, a different server before one that already failed, then source fit, the failed tool's
 * category, and read-only before unknown effect.
 */
export function exhaustionCandidates(input: {
  task: ExhaustionTask;
  tools: readonly ExhaustionTool[];
  attempts: readonly ExhaustionAttempt[];
  agents: readonly string[];
  serverOf: (toolId: string) => string;
  usable: (tool: ExhaustionTool, agentId: string) => boolean;
  fits?: (tool: ExhaustionTool) => boolean;
}): { tool: ExhaustionTool; agentId: string }[] {
  const tried = new Set(input.attempts.map(item => item.toolId));
  const failedServers = new Set(input.attempts.map(item => input.serverOf(item.toolId)));
  const failed = input.tools.find(tool => tool.id === input.task.toolId);
  const overlap = (tool: ExhaustionTool) => (tool.sources ?? []).filter(source => input.task.sources.includes(source)).length;
  const scored = input.tools.flatMap(tool => {
    if (tried.has(tool.id) || tool.id === input.task.toolId) return [];
    const holder = tool.agentIds.includes(input.task.agentId) ? input.task.agentId : input.agents.find(agentId => tool.agentIds.includes(agentId));
    if (!holder || !input.usable(tool, holder)) return [];
    if (holder !== input.task.agentId && tool.sources?.length && !overlap(tool)) return [];
    return [{ tool, agentId: holder, score: [Number(holder === input.task.agentId), Number(input.fits?.(tool) ?? true), Number(!failedServers.has(input.serverOf(tool.id))), overlap(tool), Number(Boolean(failed?.category) && tool.category === failed?.category), Number(tool.effect === 'read')] }];
  });
  return scored.sort((left, right) => {
    for (let index = 0; index < left.score.length; index++) if (left.score[index] !== right.score[index]) return right.score[index] - left.score[index];
    return 0;
  }).map(({ tool, agentId }) => ({ tool, agentId }));
}

/** What could not be collected, with every tool tried and why. */
export function exhaustionGap(task: Pick<ExhaustionTask, 'task' | 'sources' | 'sourceRef'>, attempts: readonly ExhaustionAttempt[], toolName: (toolId: string) => string, continuing = false) {
  const tried = attempts.map(item => `${toolName(item.toolId)} (${item.reason.replace(/\s+/g, ' ').slice(0, 160)})`).join('; ');
  const outcome = continuing ? 'The collector’s remaining planned tools continue this collection.' : task.sourceRef ? 'No other tool that tool exhaustion may use could read this source in this run.' : 'No other accessible tool can perform this task in this run.';
  // A replica is named by its source alone: its task text is the same for every source. Other text that reads one source is kept.
  const text = task.task.replace(/\s+/g, ' ').slice(0, 300);
  const replica = task.sourceRef !== undefined && [false, true].some(fromPage => task.task === extractTaskText(task.sourceRef!, fromPage));
  const subject = !task.sourceRef ? text : replica ? `${task.sourceRef}.` : `${task.sourceRef}: ${text}`;
  return `Not collected: ${subject} Sources: ${task.sources.join(', ') || 'none listed'}. Tried ${attempts.length} accessible tool${attempts.length === 1 ? '' : 's'}: ${tried}. ${outcome}`.slice(0, 2000);
}
