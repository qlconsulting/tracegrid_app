import { callTracetifyTool, fanTracetifyCalls, type TracetifyCallInput, type TracetifyMcpClient } from './tracetify-tools';

export { fanTracetifyCalls };

/*
 * One entity base call. Owner decisions, 2026-10-16: the LocalTry MCP is retired (LocalTry is used only as the encoded
 * Social Research API), the a5 LeadOcean REST base is folded into the system-embedded people/business path
 * (`lib/tracegrid/analyst/people-business`, run by the system at intake and at the start of execution), and CreatorLookup
 * is removed from the application. The entity agents keep Tracetify (a5 and a7) as their one base call.
 */
export async function callEntityBase(input: {
  agentId: 'a5' | 'a7';
  tracetify?: TracetifyCallInput & { client: TracetifyMcpClient };
}) {
  if (!input.tracetify) throw new Error('One sub-agent makes one entity base call.');
  const { client, ...call } = input.tracetify;
  return { kind: 'tracetify' as const, result: await callTracetifyTool({ ...call, agentId: input.agentId }, client) };
}
