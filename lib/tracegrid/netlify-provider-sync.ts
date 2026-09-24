import type { NetlifyEnvironmentMetadata, NetlifySource } from './netlify-settings';

const scopes = ['builds', 'functions', 'runtime'] as const;

/** Names only. A variable counts when Netlify has set it for the saved context, including secrets that stay on Netlify. */
export async function collectNetlifyProviderKeys(source: NetlifySource, metadata: (source: NetlifySource) => Promise<NetlifyEnvironmentMetadata>) {
  const keys = new Set<string>();
  let sharedVariablesAvailable = true;
  for (const scope of scopes) {
    const result = await metadata({ ...source, scope });
    if (!result.sharedVariablesAvailable) sharedVariablesAvailable = false;
    for (const variable of result.variables) if (variable.availability !== 'not-set') keys.add(variable.key);
  }
  return { keys: [...keys].sort(), sharedVariablesAvailable };
}
