import registryData from './mcp-registry.json';
import { providerDefinition } from './provider-catalog';

export type RegistryStatus = 'catalog' | 'planned' | 'blocked';
/** An optional credential raises a free tier's limits; without it the server still connects. */
export type RegistryAuth = { header: string; prefix: string; env: string[]; oauth?: boolean; optional?: boolean };
export type RegistryAgent = { id: string; lane: string; role: string; summary: string };
export type RegistryDomain = { id: string; name: string; primaryAgents: string[]; eligibleAgents: string[]; focus: string[]; sources: string[]; signals: string[] };
export type RegistryServer = {
  id: string; name: string; domain: string; agents: string[]; status: RegistryStatus; summary: string; envPrefix: string;
  providerId?: string; endpoint?: string; transport?: string; auth?: RegistryAuth; public?: boolean; allowedTools?: string[];
  identifier?: string; homepage?: string; intake?: boolean; keywords?: string[]; cost?: string; blockedReason?: string;
};
export type McpRegistry = {
  version: number; rule: string; conductor: string; planner: string; inheritance: Record<string, string>;
  budgets: { intake: Record<string, number>; run: Record<string, number>; missionServers: number; minRelevance: number };
  agents: RegistryAgent[]; domains: RegistryDomain[]; servers: RegistryServer[];
};

/**
 * Registry of every MCP server TraceGrid can route: the catalog servers the app connects today and the servers
 * waiting for an endpoint. The Python Mission Conductor router in src/mission_router reads the same file.
 */
export const MCP_REGISTRY = registryData as McpRegistry;

const servers = new Map(MCP_REGISTRY.servers.map(server => [server.id, server]));
const domains = new Map(MCP_REGISTRY.domains.map(domain => [domain.id, domain]));

export function registryServer(scope?: string): RegistryServer | undefined {
  return scope ? servers.get(scope) : undefined;
}

export function registryDomain(id: string): RegistryDomain | undefined {
  return domains.get(id);
}

export function registryBlocked(scope: string): boolean {
  return servers.get(scope)?.status === 'blocked';
}

/** Every registry server speaks MCP. Catalog API providers do not. */
export function registryMcp(scope: string): boolean {
  return servers.has(scope) || providerDefinition(scope)?.kind === 'mcp';
}

/** Agents registered for a scope's domain: the catalog listing for a TraceGrid provider, otherwise the registry listing. A blocked server has none. */
export function candidateAgentIds(scope: string): readonly string[] | undefined {
  const catalog = providerDefinition(scope);
  if (catalog) return catalog.agentIds;
  const server = servers.get(scope);
  if (!server) return undefined;
  return server.status === 'blocked' ? [] : server.agents;
}
