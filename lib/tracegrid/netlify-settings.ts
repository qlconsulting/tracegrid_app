import { z } from 'zod';

export const STRATSIGHT_NETLIFY_SITE_NAME = 'strats-sight';

export const netlifySourceSchema = z.object({
  siteId: z.string().uuid(),
  context: z.enum(['production', 'deploy-preview', 'branch-deploy', 'dev', 'dev-server']),
  scope: z.enum(['functions', 'runtime', 'builds']),
}).strict();
export type NetlifySource = z.infer<typeof netlifySourceSchema>;
export type NetlifySite = { id: string; name: string; accountId: string };
export type NetlifyVariableMetadata = {
  key: string;
  source: 'site' | 'shared';
  scopes: string[];
  contexts: string[];
  availability: 'available' | 'netlify-only' | 'not-set';
};
export type NetlifyEnvironmentMetadata = { site: NetlifySite; variables: NetlifyVariableMetadata[]; sharedVariablesAvailable: boolean };
