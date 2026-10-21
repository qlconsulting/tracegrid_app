import 'server-only';
import { RuntimeFailure } from '../runtime/contracts';
import { createSafeTransport } from '../runtime/network';

/** This app-granted key is used only for the direct AxiomForge request headers. */
export function axiomAuthentication(key=process.env.AXIOM_FORGE_API_KEY) {
  const value=key?.trim();
  if(!value||/[\r\n]/.test(value))throw new RuntimeFailure('authentication_required','The granted AxiomForge API key is not loaded in this runtime. Refresh the managed Preview environment.',503);
  return {key:value,headers:{Authorization:`Bearer ${value}`}};
}

export function createAxiomTransport(endpoint:string,key:string,timeoutMs:number,factory= createSafeTransport) {
  // Guarded transports intentionally discard per-request Authorization headers.
  // Supply the credential through the destination-bound constructor instead.
  return factory(endpoint,[new URL(endpoint).origin],axiomAuthentication(key).headers,timeoutMs);
}
