import { callCreatorLookupTool } from './creatorlookup-tools';
import { callLeadOcean, type LeadOceanTransport } from './leadocean-base';
import { callLocalTryTool } from './localtry-tools';
import { callTracetifyTool, fanTracetifyCalls, type TracetifyCallInput, type TracetifyMcpClient } from './tracetify-tools';

export { fanTracetifyCalls };

/** One base call. a7 never receives the LeadOcean client. */
export async function callEntityBase(input: {
  agentId: 'a5' | 'a7';
  leadOcean?: { path: string; query?: Record<string, string | number | boolean>; apiKey?: string; asked?: boolean; count?: boolean; transport: LeadOceanTransport };
  tracetify?: TracetifyCallInput & { client: TracetifyMcpClient };
  localTry?: { query: string; platform?: string; approved?: boolean; client: { callTool: (call: { name: string; arguments: Record<string, unknown> }) => Promise<unknown> } };
  creatorLookup?: { name?: string; arguments: Record<string, unknown>; client: { callTool: (call: { name: string; arguments: Record<string, unknown> }) => Promise<unknown> } };
}) {
  const selected = [input.leadOcean, input.tracetify, input.localTry, input.creatorLookup].filter(Boolean);
  if (selected.length !== 1) throw new Error('One sub-agent makes one entity base call.');
  if (input.agentId === 'a7' && input.leadOcean) throw new Error('Entity Research does not use the LeadOcean REST client.');
  if (input.creatorLookup && input.agentId !== 'a5') throw new Error('Entity Research does not use CreatorLookup.');
  if (input.leadOcean) return { kind: 'leadocean' as const, result: await callLeadOcean({ ...input.leadOcean, agentId: input.agentId }) };
  if (input.tracetify) {
    const { client, ...call } = input.tracetify;
    return { kind: 'tracetify' as const, result: await callTracetifyTool({ ...call, agentId: input.agentId }, client) };
  }
  if (input.localTry) {
    const local = input.localTry;
    return { kind: 'localtry' as const, result: await callLocalTryTool({ agentId: input.agentId, query: local.query, platform: local.platform, approved: local.approved }, local.client) };
  }
  const creator = input.creatorLookup!;
  const { client, ...call } = creator;
  return { kind: 'creatorlookup' as const, result: await callCreatorLookupTool({ ...call, agentId: input.agentId }, client) };
}
