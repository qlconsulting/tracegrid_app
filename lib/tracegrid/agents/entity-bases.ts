import { callCreatorLookupTool } from './creatorlookup-tools';
import { callTracetifyTool, fanTracetifyCalls, type TracetifyCallInput, type TracetifyMcpClient } from './tracetify-tools';

export { fanTracetifyCalls };

/*
 * One entity base call. Owner decisions, 2026-10-16: the LocalTry MCP is retired (LocalTry is used only as the encoded
 * Social Research API), and the a5 LeadOcean REST base is folded into the system-embedded people/business path
 * (`lib/tracegrid/analyst/people-business`, run by the system at intake and at the start of execution), so neither is
 * an agent base any more. The entity agents keep Tracetify (a5 and a7) and CreatorLookup (a5 only).
 */
export async function callEntityBase(input: {
  agentId: 'a5' | 'a7';
  tracetify?: TracetifyCallInput & { client: TracetifyMcpClient };
  creatorLookup?: { name?: string; arguments: Record<string, unknown>; client: { callTool: (call: { name: string; arguments: Record<string, unknown> }) => Promise<unknown> } };
}) {
  const selected = [input.tracetify, input.creatorLookup].filter(Boolean);
  if (selected.length !== 1) throw new Error('One sub-agent makes one entity base call.');
  if (input.creatorLookup && input.agentId !== 'a5') throw new Error('Entity Research does not use CreatorLookup.');
  if (input.tracetify) {
    const { client, ...call } = input.tracetify;
    return { kind: 'tracetify' as const, result: await callTracetifyTool({ ...call, agentId: input.agentId }, client) };
  }
  const creator = input.creatorLookup!;
  const { client, ...call } = creator;
  return { kind: 'creatorlookup' as const, result: await callCreatorLookupTool({ ...call, agentId: input.agentId }, client) };
}
