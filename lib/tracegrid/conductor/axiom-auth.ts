import 'server-only';
import { RuntimeFailure } from '../runtime/contracts';

/** This app-granted key is used only for the direct AxiomForge request headers. */
export function axiomAuthentication(key=process.env.AXIOM_FORGE_API_KEY) {
  const value=key?.trim();
  if(!value||/[\r\n]/.test(value))throw new RuntimeFailure('authentication_required','The granted AxiomForge API key is not loaded in this runtime. Refresh the managed Preview environment.',503);
  return {key:value,headers:{Authorization:`Bearer ${value}`}};
}
