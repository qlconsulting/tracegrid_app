import { readFileSync } from 'node:fs';
import { PROVIDERS, providerApiTools, selectProviderTools } from '../lib/tracegrid/provider-catalog';
import { providerAppToolBlocked } from '../lib/tracegrid/result-access';

export const TOOL_CATALOG_PATH = 'data/routing/tool-catalog.json';
export const ROUTING_PROVIDERS_PATH = 'data/routing/app-providers.json';

type ListedTool = { name: string; description?: string; effect?: string };
type Parameter = { name: string; type?: string; enum?: string[] };
type Effect = 'read' | 'write' | 'unknown';

function effect(value: string | undefined): Effect {
  return value === 'read' || value === 'write' ? value : 'unknown';
}

function parameters(schema: unknown): Parameter[] {
  const properties = (schema as { properties?: Record<string, { type?: unknown; enum?: unknown }> })?.properties ?? {};
  return Object.entries(properties).map(([name, property]) => ({
    name,
    ...(typeof property?.type === 'string' ? { type: property.type } : {}),
    ...(Array.isArray(property?.enum) ? { enum: property.enum.filter((value): value is string => typeof value === 'string') } : {}),
  }));
}

/**
 * What TraceGrid itself exposes from each connected provider, computed with the app's own rules so routing data
 * cannot drift from them: reviewed REST contracts for API providers, and for MCP providers the documented tools that
 * survive selectProviderTools (allow lists, Press Ranger's single search) and the provider-app block.
 */
export function routingProviders(catalog: Record<string, { tools?: ListedTool[] }> = JSON.parse(readFileSync(TOOL_CATALOG_PATH, 'utf8')).servers) {
  return {
    note: 'Generated from lib/tracegrid/provider-catalog.ts by scripts/export-routing-providers.ts; do not edit. MCP tool lists are the documented tools in tool-catalog.json that the app would expose; tools the app withholds are listed as withheld.',
    providers: PROVIDERS.map(provider => {
      const base = { id: provider.id, name: provider.name, kind: provider.kind, description: provider.description, agentIds: [...provider.agentIds],
        ...(provider.allowedRemoteNames ? { allowedRemoteNames: [...provider.allowedRemoteNames] } : {}) };
      if (provider.kind === 'api') {
        return { ...base, toolList: true, tools: providerApiTools(provider.id).map(tool => ({ name: tool.remoteName, title: tool.title, effect: tool.effect,
          available: tool.available !== false && !providerAppToolBlocked(provider.id, tool.remoteName, tool.title), parameters: parameters(tool.inputSchema) })) };
      }
      const listed = catalog[provider.id]?.tools ?? [];
      if (!listed.length) return { ...base, toolList: false, tools: [] };
      let kept: ReturnType<typeof selectProviderTools>;
      try {
        kept = selectProviderTools(provider.id, listed.map(tool => ({ remoteName: tool.name, title: tool.name, effect: effect(tool.effect), approvedForHarmlessTest: false, detail: tool.description ?? '' })));
      } catch {
        kept = [];
      }
      const exposed = new Map(kept.map(tool => [tool.remoteName, tool]));
      return { ...base, toolList: true, documented: listed.length,
        tools: listed.flatMap(tool => {
          const app = exposed.get(tool.name);
          return app ? [{ name: tool.name, title: app.title, effect: app.effect,
            available: app.available !== false && !providerAppToolBlocked(provider.id, tool.name, `${tool.name} ${tool.description ?? ''}`) }] : [];
        }),
        withheld: listed.filter(tool => !exposed.has(tool.name)).map(tool => tool.name) };
    }),
  };
}
