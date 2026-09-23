import 'server-only';
import { netlifyClient } from './netlify-client';
import { durableStore } from './runtime/bootstrap';
import { RuntimeFailure, type Identity } from './runtime/contracts';

/** Use only inside reviewed server-side provider integrations; never place the value in AI prompts or API responses. */
export async function readStratSightWorkerVariable(key: string, actor: Identity): Promise<string> {
  const source = await durableStore.netlifySource(actor);
  if (!source) throw new RuntimeFailure('not_configured', 'Select the StratSight Netlify site under Admin › Integrations first.', 409);
  return netlifyClient.readVariable(source, key);
}
